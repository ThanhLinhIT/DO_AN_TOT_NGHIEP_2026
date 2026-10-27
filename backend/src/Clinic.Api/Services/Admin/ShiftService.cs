using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services.Admin;

/// <summary>
/// QT-02: lịch trực theo buổi + ngưỡng ước lượng. Một "ô" = chuyên khoa × ngày × buổi gồm danh sách bác sĩ trực và ngưỡng.
/// Ngưỡng là số mềm do quản trị viên nhập, chỉnh được cả trong ngày (FR-QT-04).
/// </summary>
public class ShiftService(ClinicDbContext db)
{
    /// <summary>Số lịch hẹn đang chiếm chỗ của một buổi: Đã đặt lịch + Đã check-in (huỷ / hết hạn được trả chỗ).</summary>
    public static IQueryable<Appointment> Occupying(IQueryable<Appointment> q)
        => q.Where(a => a.Status == AppointmentStatus.Booked || a.Status == AppointmentStatus.CheckedIn);

    public async Task<List<ShiftCellDto>> Grid(DateOnly from, DateOnly to)
    {
        if (to < from || to.DayNumber - from.DayNumber > 31)
            throw new AppException(ErrorCode.Validation, "Khoảng ngày không hợp lệ (tối đa 31 ngày)");

        var shifts = await db.Shifts.Include(s => s.Doctor).Where(s => s.Date >= from && s.Date <= to).ToListAsync();
        var quotas = await db.SessionQuotas.Where(q => q.Date >= from && q.Date <= to).ToListAsync();
        // Lịch chưa xác định khoa không thuộc ô nào của ma trận lịch trực
        var booked = await Occupying(db.Appointments).Where(a => a.SpecialtyId != null && a.Date >= from && a.Date <= to)
            .GroupBy(a => new { SpecialtyId = a.SpecialtyId!.Value, a.Date, a.Session })
            .Select(g => new { g.Key, Count = g.Count() }).ToListAsync();

        var keys = shifts.Select(s => (s.Doctor.SpecialtyId, s.Date, s.Session))
            .Concat(quotas.Select(q => (q.SpecialtyId, q.Date, q.Session)))
            .Concat(booked.Select(b => (b.Key.SpecialtyId, b.Key.Date, b.Key.Session)))
            .Distinct();

        return keys.Select(k => new ShiftCellDto(
                k.Item1, k.Date, k.Session,
                shifts.Where(s => s.Doctor.SpecialtyId == k.Item1 && s.Date == k.Date && s.Session == k.Session)
                      .OrderBy(s => s.DoctorId).Select(s => new ShiftDoctorDto(s.DoctorId, s.Doctor.Code, s.Doctor.FullName, s.IsOnLeave)).ToList(),
                quotas.FirstOrDefault(q => q.SpecialtyId == k.Item1 && q.Date == k.Date && q.Session == k.Session)?.MaxBookings,
                booked.FirstOrDefault(b => b.Key.SpecialtyId == k.Item1 && b.Key.Date == k.Date && b.Key.Session == k.Session)?.Count ?? 0))
            .OrderBy(c => c.Date).ThenBy(c => c.Session).ThenBy(c => c.SpecialtyId).ToList();
    }

    /// <summary>Lưu một ô: thay danh sách bác sĩ trực và ngưỡng.</summary>
    public async Task<ShiftCellDto> Save(SaveShiftCellRequest req)
    {
        var doctors = await db.Doctors.Where(d => req.DoctorIds.Contains(d.Id)).ToListAsync();
        if (doctors.Count != req.DoctorIds.Distinct().Count()) throw AppException.NotFound("bác sĩ");
        if (doctors.Any(d => d.SpecialtyId != req.SpecialtyId || !d.IsActive))
            throw new AppException(ErrorCode.Validation, "Chỉ xếp được bác sĩ đang công tác thuộc đúng chuyên khoa");
        if (doctors.Count == 0) throw new AppException(ErrorCode.Validation, "Buổi trực phải có ít nhất một bác sĩ");

        var bookedCount = await Occupying(db.Appointments)
            .CountAsync(a => a.SpecialtyId == req.SpecialtyId && a.Date == req.Date && a.Session == req.Session);
        // FR-QT-04: hạ ngưỡng không được thấp hơn số đã nhận — lịch hẹn đã có không bị huỷ
        if (req.MaxBookings < bookedCount)
            throw new AppException(ErrorCode.QuotaBelowBooked, $"Ngưỡng không được nhỏ hơn số lượt đã đặt ({bookedCount})");

        var existing = await db.Shifts.Include(s => s.Doctor)
            .Where(s => s.Date == req.Date && s.Session == req.Session && s.Doctor.SpecialtyId == req.SpecialtyId).ToListAsync();

        // Bỏ bác sĩ khỏi buổi trực: chặn nếu bác sĩ đó đã có lượt khám trong buổi
        foreach (var s in existing.Where(s => !req.DoctorIds.Contains(s.DoctorId)))
        {
            if (await db.Visits.AnyAsync(v => v.DoctorId == s.DoctorId && v.Date == req.Date && v.Session == req.Session))
                throw new AppException(ErrorCode.Validation, $"BS. {s.Doctor.FullName} đã có lượt khám trong buổi này, không thể bỏ khỏi lịch trực");
            db.Shifts.Remove(s);
        }
        foreach (var id in req.DoctorIds.Distinct().Where(id => existing.All(s => s.DoctorId != id)))
            db.Shifts.Add(new Shift { DoctorId = id, Date = req.Date, Session = req.Session });

        var quota = await db.SessionQuotas.FirstOrDefaultAsync(q => q.SpecialtyId == req.SpecialtyId && q.Date == req.Date && q.Session == req.Session);
        if (quota == null) db.SessionQuotas.Add(new SessionQuota { SpecialtyId = req.SpecialtyId, Date = req.Date, Session = req.Session, MaxBookings = req.MaxBookings });
        else quota.MaxBookings = req.MaxBookings;

        await db.SaveChangesAsync();
        return (await Grid(req.Date, req.Date)).First(c => c.SpecialtyId == req.SpecialtyId && c.Session == req.Session);
    }

    /// <summary>Xóa buổi trực (chỉ khi chưa có lịch hẹn nào chiếm chỗ).</summary>
    public async Task Delete(int specialtyId, DateOnly date, Session session)
    {
        if (await Occupying(db.Appointments).AnyAsync(a => a.SpecialtyId == specialtyId && a.Date == date && a.Session == session))
            throw new AppException(ErrorCode.Validation, "Buổi này đã có lịch hẹn, không thể xóa lịch trực");
        var shifts = await db.Shifts.Where(s => s.Date == date && s.Session == session && s.Doctor.SpecialtyId == specialtyId).ToListAsync();
        db.Shifts.RemoveRange(shifts);
        var quota = await db.SessionQuotas.FirstOrDefaultAsync(q => q.SpecialtyId == specialtyId && q.Date == date && q.Session == session);
        if (quota != null) db.SessionQuotas.Remove(quota);
        await db.SaveChangesAsync();
    }
}
