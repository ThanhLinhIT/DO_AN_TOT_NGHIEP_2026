using System.Security.Cryptography;
using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services.Admin;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>BN-03: xem buổi còn nhận, đặt lịch (BR-01, BR-02), xem và hủy lịch hẹn.</summary>
public class BookingService(ClinicDbContext db, IClock clock, SessionTime sessionTime)
{
    /// <summary>Tình trạng từng buổi của một chuyên khoa trong N ngày kể từ <paramref name="from"/> (FR-BN-05).</summary>
    public async Task<List<SlotDto>> Availability(int specialtyId, DateOnly from, int days)
    {
        days = Math.Clamp(days, 1, 31);
        var to = from.AddDays(days - 1);
        var quotas = await db.SessionQuotas.Where(q => q.SpecialtyId == specialtyId && q.Date >= from && q.Date <= to).ToListAsync();
        var shiftSlots = await db.Shifts.Where(s => s.Doctor.SpecialtyId == specialtyId && s.Date >= from && s.Date <= to && !s.IsOnLeave)
            .Select(s => new { s.Date, s.Session }).Distinct().ToListAsync();
        var booked = await ShiftService.Occupying(db.Appointments).Where(a => a.SpecialtyId == specialtyId && a.Date >= from && a.Date <= to)
            .GroupBy(a => new { a.Date, a.Session }).Select(g => new { g.Key.Date, g.Key.Session, Count = g.Count() }).ToListAsync();

        var result = new List<SlotDto>();
        for (var d = from; d <= to; d = d.AddDays(1))
            foreach (var s in new[] { Session.Morning, Session.Afternoon })
            {
                var quota = quotas.FirstOrDefault(q => q.Date == d && q.Session == s);
                var hasShift = shiftSlots.Any(x => x.Date == d && x.Session == s);
                var count = booked.FirstOrDefault(b => b.Date == d && b.Session == s)?.Count ?? 0;
                var status = !hasShift || quota == null ? SlotAvailability.NoShift
                    : sessionTime.HasEnded(d, s) ? SlotAvailability.Past
                    : count >= quota.MaxBookings ? SlotAvailability.Full
                    : SlotAvailability.Open;
                var (start, end) = sessionTime.Window(s);
                result.Add(new SlotDto(d, s, status, quota?.MaxBookings, count, Math.Max(0, (quota?.MaxBookings ?? 0) - count),
                    $"{start.ToString("HH:mm")} – {end.ToString("HH:mm")}"));
            }
        return result;
    }

    /// <summary>
    /// Tạo lịch hẹn "Đã đặt lịch" + mã QR. Kiểm tra BR-01 và BR-02 trong một transaction Serializable
    /// (SRS 11.1: nhiều người đặt cùng lúc khi buổi gần đầy vẫn không vượt ngưỡng).
    /// </summary>
    public Task<AppointmentDto> Book(int patientId, BookRequest req) => Tx.Serializable(db, async () =>
    {
        if (sessionTime.HasEnded(req.Date, req.Session))
            throw new AppException(ErrorCode.PastSession, "Buổi khám này đã kết thúc, vui lòng chọn buổi khác");

        var quota = await db.SessionQuotas.FirstOrDefaultAsync(q => q.SpecialtyId == req.SpecialtyId && q.Date == req.Date && q.Session == req.Session);
        var hasShift = await db.Shifts.AnyAsync(s => s.Doctor.SpecialtyId == req.SpecialtyId && s.Date == req.Date && s.Session == req.Session && !s.IsOnLeave);
        if (quota == null || !hasShift)
            throw new AppException(ErrorCode.NoShift, "Buổi này chưa có lịch trực, chưa nhận đặt lịch");

        // BR-01: mỗi bệnh nhân giữ tối đa 1 lịch hẹn "Đã đặt lịch" cho mỗi chuyên khoa
        if (await db.Appointments.AnyAsync(a => a.PatientId == patientId && a.SpecialtyId == req.SpecialtyId && a.Status == AppointmentStatus.Booked))
            throw new AppException(ErrorCode.DuplicateBooking, "Bạn đang có một lịch hẹn chưa check-in ở chuyên khoa này");

        // BR-02: không vượt ngưỡng ước lượng — đếm và ghi trong cùng transaction
        var occupied = await ShiftService.Occupying(db.Appointments)
            .CountAsync(a => a.SpecialtyId == req.SpecialtyId && a.Date == req.Date && a.Session == req.Session);
        if (occupied >= quota.MaxBookings)
            throw new AppException(ErrorCode.QuotaFull, "Buổi này đã đủ ngưỡng đặt lịch, vui lòng chọn buổi khác");

        var seq = await db.Appointments.CountAsync(a => a.Date == req.Date) + 1;
        var appt = new Appointment
        {
            Code = $"LH{req.Date:yyMMdd}{seq:D4}",
            PatientId = patientId, SpecialtyId = req.SpecialtyId, Date = req.Date, Session = req.Session,
            Status = AppointmentStatus.Booked,
            QrToken = RandomNumberGenerator.GetHexString(32, lowercase: true),
            CreatedAt = clock.Now,
        };
        db.Appointments.Add(appt);
        await db.SaveChangesAsync();
        return await Get(patientId, appt.Id);
    });

    /// <summary>Lịch hẹn của bệnh nhân, mới nhất trước (BR-13: chỉ của chính mình).</summary>
    public async Task<List<AppointmentDto>> List(int patientId)
    {
        var list = await Query().Where(a => a.PatientId == patientId)
            .OrderByDescending(a => a.Date).ThenByDescending(a => a.Session).ThenByDescending(a => a.Id).ToListAsync();
        return list.Select(ToDto).ToList();
    }

    public async Task<AppointmentDto> Get(int patientId, int id)
    {
        var a = await Query().FirstOrDefaultAsync(a => a.Id == id && a.PatientId == patientId) ?? throw AppException.NotFound("lịch hẹn");
        return ToDto(a);
    }

    /// <summary>FR-BN-08: chỉ hủy khi còn "Đã đặt lịch"; mã QR mất hiệu lực.</summary>
    public async Task<AppointmentDto> Cancel(int patientId, int id)
    {
        var appt = await db.Appointments.FirstOrDefaultAsync(a => a.Id == id && a.PatientId == patientId) ?? throw AppException.NotFound("lịch hẹn");
        if (appt.Status != AppointmentStatus.Booked)
            throw new AppException(ErrorCode.InvalidState, "Chỉ hủy được lịch hẹn đang ở trạng thái Đã đặt lịch");
        appt.Status = AppointmentStatus.Cancelled;
        appt.CancelledAt = clock.Now;
        await db.SaveChangesAsync();
        return await Get(patientId, id);
    }

    private IQueryable<Appointment> Query() => db.Appointments.AsNoTracking().Include(a => a.Specialty).Include(a => a.Visit).ThenInclude(v => v!.Doctor);

    public AppointmentDto ToDto(Appointment a) => new(
        a.Id, a.Code, a.SpecialtyId, a.Specialty.Name, a.Date, a.Session, sessionTime.LabelWithTime(a.Session),
        a.Status, a.Status == AppointmentStatus.Booked ? a.QrToken : null, a.CreatedAt, a.CheckedInAt,
        a.Visit?.Id, a.Visit?.QueueNumber, a.Visit?.Doctor.FullName, a.Visit?.Status);
}
