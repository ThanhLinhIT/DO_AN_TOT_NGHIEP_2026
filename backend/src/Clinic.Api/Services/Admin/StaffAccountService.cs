using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace Clinic.Api.Services.Admin;

/// <summary>QT-01: tạo, sửa, khóa tài khoản nhân viên tiếp nhận, bác sĩ và kỹ thuật viên cận lâm sàng.</summary>
public class StaffAccountService(ClinicDbContext db, IClock clock, IMemoryCache cache)
{
    public async Task<List<StaffAccountDto>> List()
        => (await db.Users.Where(u => u.Role == UserRole.Reception || u.Role == UserRole.Doctor || u.Role == UserRole.ClsTech)
            .Include(u => u.Doctor).ThenInclude(d => d!.Specialty)
            .OrderBy(u => u.Role).ThenBy(u => u.FullName).ToListAsync())
           .Select(ToDto).ToList();

    public async Task<StaffAccountDto> Create(CreateStaffAccountRequest req)
    {
        if (req.Role is not (UserRole.Reception or UserRole.Doctor or UserRole.ClsTech))
            throw new AppException(ErrorCode.Validation, "Chỉ tạo được tài khoản Nhân viên tiếp nhận, Bác sĩ hoặc Kỹ thuật viên CLS");
        var phone = AuthService.NormalizePhone(req.Phone);
        if (await db.Users.AnyAsync(u => u.Phone == phone))
            throw new AppException(ErrorCode.PhoneExists, "Số điện thoại đã được dùng cho tài khoản khác"); // FR-QT-02

        var user = new User
        {
            Phone = phone, FullName = req.FullName.Trim(), Role = req.Role, CreatedAt = clock.Now,
            PasswordHash = AuthService.HashPassword(req.Password),
        };
        if (req.Role == UserRole.Doctor)
            user.Doctor = await FreeDoctor(req.DoctorId);
        if (req.Role == UserRole.ClsTech)
            user.ClsGroup = await ValidGroup(req.ClsGroup);
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return ToDto(await Load(user.Id));
    }

    public async Task<StaffAccountDto> Update(int id, UpdateStaffAccountRequest req)
    {
        var user = await Load(id);
        var phone = AuthService.NormalizePhone(req.Phone);
        if (await db.Users.AnyAsync(u => u.Phone == phone && u.Id != id))
            throw new AppException(ErrorCode.PhoneExists, "Số điện thoại đã được dùng cho tài khoản khác");

        user.Phone = phone;
        user.FullName = req.FullName.Trim();
        if (req.NewPassword != null) user.PasswordHash = AuthService.HashPassword(req.NewPassword);
        if (user.Role == UserRole.Doctor && req.DoctorId != user.Doctor?.Id)
        {
            var doctor = await FreeDoctor(req.DoctorId, exceptUserId: id);
            if (user.Doctor != null) user.Doctor.UserId = null;
            doctor.UserId = id;
        }
        if (user.Role == UserRole.ClsTech)
            user.ClsGroup = await ValidGroup(req.ClsGroup);
        await db.SaveChangesAsync();
        return ToDto(await Load(id));
    }

    /// <summary>FR-QT-01: khóa/mở khóa. Khóa không ảnh hưởng hàng đợi hiện tại của bác sĩ.</summary>
    public async Task<StaffAccountDto> SetActive(int id, bool active)
    {
        var user = await Load(id);
        user.IsActive = active;
        await db.SaveChangesAsync();
        cache.Remove(SecuritySetup.ActiveCacheKey(id)); // token của tài khoản bị khóa hết hiệu lực ngay ở request kế tiếp
        return ToDto(user);
    }

    private async Task<User> Load(int id)
        => await db.Users.Include(u => u.Doctor).ThenInclude(d => d!.Specialty)
               .FirstOrDefaultAsync(u => u.Id == id && u.Role != UserRole.Patient && u.Role != UserRole.Admin)
           ?? throw AppException.NotFound("tài khoản nhân viên");

    /// <summary>Hồ sơ bác sĩ chưa gắn tài khoản nào khác.</summary>
    private async Task<Doctor> FreeDoctor(int? doctorId, int? exceptUserId = null)
    {
        if (doctorId == null) throw new AppException(ErrorCode.Validation, "Tài khoản bác sĩ phải liên kết với một hồ sơ bác sĩ");
        var doctor = await db.Doctors.FindAsync(doctorId.Value) ?? throw AppException.NotFound("hồ sơ bác sĩ");
        if (doctor.UserId != null && doctor.UserId != exceptUserId)
            throw new AppException(ErrorCode.Validation, "Hồ sơ bác sĩ này đã có tài khoản");
        return doctor;
    }

    /// <summary>Nhóm phòng CLS phải trùng một nhóm trong danh mục dịch vụ CLS (Xét nghiệm / Chẩn đoán hình ảnh / Thăm dò chức năng…).</summary>
    private async Task<string> ValidGroup(string? group)
    {
        var g = group?.Trim();
        if (string.IsNullOrEmpty(g)) throw new AppException(ErrorCode.Validation, "Tài khoản kỹ thuật viên phải chọn nhóm phòng cận lâm sàng");
        return await db.ClsServices.Where(x => x.Group == g).Select(x => x.Group).FirstOrDefaultAsync()
               ?? throw new AppException(ErrorCode.Validation, $"Nhóm \"{g}\" không có trong danh mục dịch vụ cận lâm sàng");
    }

    public static StaffAccountDto ToDto(User u)
        => new(u.Id, u.Phone, u.FullName, u.Role, u.IsActive, u.Doctor?.Id, u.Doctor?.Code, u.Doctor?.Specialty?.Name, u.CreatedAt, u.ClsGroup);
}
