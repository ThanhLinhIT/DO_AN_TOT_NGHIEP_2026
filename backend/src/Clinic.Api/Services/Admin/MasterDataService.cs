using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services.Admin;

/// <summary>QT-02 (phần dữ liệu nền): chuyên khoa, bác sĩ, danh mục dịch vụ CLS.</summary>
public class MasterDataService(ClinicDbContext db)
{
    // ---------- Chuyên khoa ----------
    public async Task<List<SpecialtyDto>> Specialties(bool onlyActive = false)
        => await db.Specialties.Where(s => !onlyActive || s.IsActive).OrderBy(s => s.Id)
            .Select(s => new SpecialtyDto(s.Id, s.Name, s.Description, s.IsActive, s.Doctors.Count(d => d.IsActive)))
            .ToListAsync();

    public async Task<SpecialtyDto> CreateSpecialty(SaveSpecialtyRequest req)
    {
        await EnsureSpecialtyNameFree(req.Name, null);
        var s = new Specialty { Name = req.Name.Trim(), Description = req.Description, IsActive = req.IsActive };
        db.Specialties.Add(s);
        await db.SaveChangesAsync();
        return new SpecialtyDto(s.Id, s.Name, s.Description, s.IsActive, 0);
    }

    public async Task<SpecialtyDto> UpdateSpecialty(int id, SaveSpecialtyRequest req)
    {
        var s = await db.Specialties.FindAsync(id) ?? throw AppException.NotFound("chuyên khoa");
        await EnsureSpecialtyNameFree(req.Name, id);
        s.Name = req.Name.Trim(); s.Description = req.Description; s.IsActive = req.IsActive;
        await db.SaveChangesAsync();
        return (await Specialties()).First(x => x.Id == id);
    }

    private async Task EnsureSpecialtyNameFree(string name, int? exceptId)
    {
        if (await db.Specialties.AnyAsync(s => s.Name == name.Trim() && s.Id != exceptId))
            throw new AppException(ErrorCode.Validation, "Tên chuyên khoa đã tồn tại");
    }

    // ---------- Bác sĩ ----------
    public async Task<List<DoctorDto>> Doctors(int? specialtyId = null, bool onlyActive = false)
        => await db.Doctors.Include(d => d.Specialty).Include(d => d.User)
            .Where(d => (specialtyId == null || d.SpecialtyId == specialtyId) && (!onlyActive || d.IsActive))
            .OrderBy(d => d.Id).Select(d => ToDto(d)).ToListAsync();

    public async Task<DoctorDto> CreateDoctor(SaveDoctorRequest req)
    {
        _ = await db.Specialties.FindAsync(req.SpecialtyId) ?? throw AppException.NotFound("chuyên khoa");
        var d = new Doctor { FullName = req.FullName.Trim(), Title = req.Title, SpecialtyId = req.SpecialtyId, IsActive = req.IsActive, Room = Clean(req.Room) };
        db.Doctors.Add(d);
        await db.SaveChangesAsync();
        d.Code = "BS" + d.Id.ToString("D2"); // mã hiển thị sinh từ Id để luôn duy nhất
        await db.SaveChangesAsync();
        return (await Doctors()).First(x => x.Id == d.Id);
    }

    public async Task<DoctorDto> UpdateDoctor(int id, SaveDoctorRequest req)
    {
        var d = await db.Doctors.FindAsync(id) ?? throw AppException.NotFound("bác sĩ");
        _ = await db.Specialties.FindAsync(req.SpecialtyId) ?? throw AppException.NotFound("chuyên khoa");
        d.FullName = req.FullName.Trim(); d.Title = req.Title; d.SpecialtyId = req.SpecialtyId; d.IsActive = req.IsActive; d.Room = Clean(req.Room);
        await db.SaveChangesAsync();
        return (await Doctors()).First(x => x.Id == id);
    }

    public static DoctorDto ToDto(Doctor d)
        => new(d.Id, d.Code, d.FullName, d.Title, d.SpecialtyId, d.Specialty.Name, d.IsActive, d.UserId, d.User?.Phone, d.Room);

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    // ---------- Dịch vụ CLS ----------
    public async Task<List<ClsServiceDto>> ClsServices(bool onlyActive = false)
        => await db.ClsServices.Where(s => !onlyActive || s.IsActive).OrderBy(s => s.Group).ThenBy(s => s.Code)
            .Select(s => new ClsServiceDto(s.Id, s.Code, s.Name, s.Group, s.Place, s.IsActive)).ToListAsync();

    public async Task<ClsServiceDto> CreateClsService(SaveClsServiceRequest req)
    {
        if (await db.ClsServices.AnyAsync(s => s.Code == req.Code))
            throw new AppException(ErrorCode.Validation, "Mã dịch vụ đã tồn tại");
        var s = new ClsService { Code = req.Code.Trim().ToUpper(), Name = req.Name.Trim(), Group = req.Group.Trim(), Place = req.Place, IsActive = req.IsActive };
        db.ClsServices.Add(s);
        await db.SaveChangesAsync();
        return new ClsServiceDto(s.Id, s.Code, s.Name, s.Group, s.Place, s.IsActive);
    }

    public async Task<ClsServiceDto> UpdateClsService(int id, SaveClsServiceRequest req)
    {
        var s = await db.ClsServices.FindAsync(id) ?? throw AppException.NotFound("dịch vụ CLS");
        if (await db.ClsServices.AnyAsync(x => x.Code == req.Code && x.Id != id))
            throw new AppException(ErrorCode.Validation, "Mã dịch vụ đã tồn tại");
        s.Code = req.Code.Trim().ToUpper(); s.Name = req.Name.Trim(); s.Group = req.Group.Trim(); s.Place = req.Place; s.IsActive = req.IsActive;
        await db.SaveChangesAsync();
        return new ClsServiceDto(s.Id, s.Code, s.Name, s.Group, s.Place, s.IsActive);
    }
}
