using System.Linq.Expressions;
using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services.Admin;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// TN-02: check-in bằng mã QR (token) hoặc nhập tay (mã LH… / TQ…). Kiểm tra BR-03, phân bác sĩ BR-05, chuyển bệnh nhân từ
/// hàng đợi đặt lịch sang hàng đợi bác sĩ (giữ số đặt lịch, gán mốc ưu tiên) — tất cả trong một transaction Serializable
/// (SRS 11.1: check-in đồng thời không lệch tải, một mã không dùng được hai lần).
/// Lễ tân có thể chọn khoa (lịch chưa xác định khoa) hoặc đổi khoa (bệnh nhân chọn nhầm) ngay trong lần check-in đó.
/// </summary>
public class CheckinService(ClinicDbContext db, IClock clock, SessionTime sessionTime, QueueService queue, NotificationService notify,
    SettingsService settings, BookingService booking)
{
    public Task<CheckinResult> Checkin(CheckinRequest req)
    {
        var token = req.Token?.Trim();
        var code = req.Code?.Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(token) && string.IsNullOrEmpty(code))
            throw new AppException(ErrorCode.Validation, "Cần quét mã QR hoặc nhập mã lịch hẹn");
        return Admit(a => token != null ? a.QrToken == token : a.Code == code, null);
    }

    /// <summary>
    /// "Chọn khoa & check-in" / "Đổi khoa": gán khoa <paramref name="specialtyId"/> cho lịch hẹn rồi check-in luôn.
    /// Lịch chưa xác định khoa giữ số 50x và được nhận vượt hạn mức (kèm cảnh báo); đổi khoa nhầm thì cấp số mới ở khoa đích.
    /// </summary>
    public Task<CheckinResult> CheckinToSpecialty(int appointmentId, int specialtyId) => Admit(a => a.Id == appointmentId, specialtyId);

    private async Task<CheckinResult> Admit(Expression<Func<Appointment, bool>> find, int? toSpecialtyId)
    {
        var today = clock.Today;
        var current = sessionTime.CurrentSession();
        var grace = await settings.LateGraceMinutes();
        var cutoff = await settings.LateCheckinCutoffMinutes();

        var (visit, reason, fromSpecialty, from, warning) = await Tx.Serializable<(Visit, string, int?, string, string?)>(db, async () =>
        {
            var appt = await db.Appointments.Include(a => a.Patient).Include(a => a.Specialty).FirstOrDefaultAsync(find)
                ?? throw new AppException(ErrorCode.QrNotFound, "Mã QR không hợp lệ — không tìm thấy lịch hẹn tương ứng");

            // BR-03: một lần, đúng buổi, còn hiệu lực
            switch (appt.Status)
            {
                case AppointmentStatus.CheckedIn:
                    throw new AppException(ErrorCode.QrUsed, $"Mã QR đã được dùng — lịch hẹn đã check-in lúc {appt.CheckedInAt:HH:mm} ngày {appt.CheckedInAt:dd/MM}");
                case AppointmentStatus.Cancelled:
                    throw new AppException(ErrorCode.QrCancelled, "Lịch hẹn này đã bị bệnh nhân hủy");
                case AppointmentStatus.Expired:
                    throw new AppException(ErrorCode.QrExpired, "Lịch hẹn đã hết hạn do không check-in trong buổi đã đăng ký");
            }
            var label = sessionTime.Label(appt.Session).ToLower();
            if (sessionTime.HasEnded(appt.Date, appt.Session))
                throw new AppException(ErrorCode.QrExpired, $"Buổi {label} {appt.Date:dd/MM/yyyy} đã kết thúc — mã hết hiệu lực");
            if (appt.Date != today)
                throw new AppException(ErrorCode.QrWrongSession,
                    $"Lịch hẹn thuộc buổi {label} ngày {appt.Date:dd/MM/yyyy} — chỉ check-in được trong buổi đó");
            if (appt.Session != current) // cùng ngày, buổi của lịch chưa bắt đầu (đã kết thúc thì bị chặn ở trên)
                throw new AppException(ErrorCode.QrWrongSession,
                    $"Quầy nhận check-in buổi {label} từ {sessionTime.Window(appt.Session).Start:HH:mm} (lịch hẹn buổi {label} hôm nay)");

            var fromId = appt.SpecialtyId;
            var fromName = BookingService.SpecialtyNameOf(appt);
            string? warn = null;
            if (toSpecialtyId is int to && to != appt.SpecialtyId) warn = await MoveToSpecialty(appt, to);
            if (appt.SpecialtyId is not int specialtyId || appt.Specialty == null)
                throw new AppException(ErrorCode.SpecialtyRequired, "Lịch hẹn chưa xác định khoa — chọn khoa cho bệnh nhân rồi check-in",
                    data: new { appointmentId = appt.Id, code = appt.Code });

            // Trễ và đã vào N phút cuối buổi → không nhận; người đúng giờ có giờ dự kiến trong khoảng này vẫn được nhận.
            // Đổi khoa nhầm: bệnh nhân đang có mặt, số mới cấp ngay lúc này → không tính trễ
            var now = clock.Now;
            var renumbered = fromId != null && appt.SpecialtyId != fromId;
            var late = !renumbered && now > appt.ExpectedAt.AddMinutes(grace);
            var end = sessionTime.EndOf(appt.Date, appt.Session);
            if (late && now >= end.AddMinutes(-cutoff))
                throw new AppException(ErrorCode.LateCheckinClosed,
                    $"Đã quá giờ hẹn {appt.ExpectedAt:HH:mm} và còn dưới {cutoff} phút là hết buổi {label} ({end:HH:mm}) — quầy ngừng nhận. Vui lòng đặt lịch buổi khác");

            // BR-05: phân bác sĩ ít người chờ nhất, dựa trên lịch trực tại thời điểm check-in
            var (doctor, why) = await queue.PickLeastLoadedDoctor(specialtyId, appt.Date, appt.Session)
                ?? throw new AppException(ErrorCode.NoDoctorOnDuty, $"Chuyên khoa {appt.Specialty.Name} hiện không có bác sĩ nào đang trực buổi này");

            // BR-06: giữ số đặt lịch. Mốc xếp hàng = max(giờ dự kiến, giờ check-in): đến sớm không vượt số trước,
            // đến trễ (quá LateGraceMinutes, mặc định 5 phút) xếp theo giờ check-in
            var v = new Visit
            {
                AppointmentId = appt.Id, PatientId = appt.PatientId, DoctorId = doctor.Id,
                Date = appt.Date, Session = appt.Session,
                QueueNumber = appt.BookingNo,
                Status = VisitStatus.Waiting, CheckedInAt = now, QueuedAt = late ? now : appt.ExpectedAt, ArrivedLate = late,
            };
            appt.Status = AppointmentStatus.CheckedIn;
            appt.CheckedInAt = now;
            db.Visits.Add(v);
            await db.SaveChangesAsync();
            v.Appointment = appt; v.Patient = appt.Patient; v.Doctor = doctor;
            return (v, why, fromId, fromName, warn);
        });

        // Sau commit: app bệnh nhân chuyển sang màn theo dõi, web bác sĩ thấy hàng đợi mới, xét "sắp đến lượt"
        var a = visit.Appointment;
        if (fromSpecialty != a.SpecialtyId)
        {
            await notify.Send(visit.PatientId, NotificationType.SpecialtyChanged,
                fromSpecialty == null ? $"Đã phân khoa {a.Specialty!.Name}" : $"Lịch hẹn đã chuyển sang khoa {a.Specialty!.Name}",
                (fromSpecialty == null
                    ? $"Quầy tiếp nhận đã phân bạn vào khoa {a.Specialty.Name}."
                    : $"Lịch hẹn {a.Code} đã chuyển từ khoa {from} sang khoa {a.Specialty.Name}.")
                + $" Số thứ tự của bạn: {a.BookingNo:D3}.", visit.Id, a.Id);
            await notify.PushBookingQueueChanged(fromSpecialty, a.Date, a.Session); // người phía sau ở khoa cũ bớt một người
        }
        await notify.PushVisitChanged(visit.PatientId, visit.Id, visit.Status);
        await queue.AfterQueueChanged(visit.DoctorId, visit.Date, visit.Session);

        return await ToResult(visit, reason, warning);
    }

    /// <summary>Phiếu số thứ tự của một lượt khám (cần Appointment.Specialty, Patient, Doctor đã nạp).</summary>
    private async Task<CheckinResult> ToResult(Visit visit, string reason, string? warning)
    {
        var ahead = await queue.AheadInSession(visit.Date, visit.Session, visit.DoctorId);
        return ToResult(visit, reason, warning, ahead, await settings.AvgExamMinutes());
    }

    /// <param name="aheadByVisit">Số người phía trước theo lượt, từ <see cref="QueueService.AheadInSession"/>.</param>
    /// <param name="avgExamMinutes">Thời gian khám trung bình để ước tính giờ khám.</param>
    private CheckinResult ToResult(Visit visit, string reason, string? warning, Dictionary<int, int> aheadByVisit, int avgExamMinutes)
    {
        var a = visit.Appointment;
        var d = visit.Doctor;
        var p = visit.Patient;
        int? ahead = aheadByVisit.TryGetValue(visit.Id, out var n) ? n : null;
        DateTime? estimated = ahead is { } k ? clock.Now.AddMinutes(k * avgExamMinutes) : null;
        return new CheckinResult(visit.Id, visit.QueueNumber, d.Id, d.Code, d.FullName, d.Title, a.Specialty!.Name,
            p.FullName, VisitMapper.Age(p, clock.Today), p.Gender, p.AllergyNote, a.Code, reason,
            p.Id, PatientRecordService.CodeOf(p.Id), a.ExpectedAt, visit.QueuedAt, visit.ArrivedLate, a.AssignedAtCounter, warning,
            d.Room, visit.Status, visit.CheckedInAt, ahead, estimated, visit.IsPriority, visit.PriorityReason, a.Source);
    }

    /// <summary>
    /// Các lượt đã check-in của buổi (mọi quầy), mới nhất trước — tab "Đã check-in" và in lại phiếu.
    /// Mặc định buổi hiện tại; ngoài giờ → buổi gần nhất hôm nay có lượt khám.
    /// </summary>
    public async Task<List<CheckinResult>> CheckedIn(DateOnly? date, Session? session)
    {
        var d = date ?? clock.Today;
        var s = session ?? sessionTime.CurrentSession()
            ?? await db.Visits.Where(v => v.Date == d).OrderByDescending(v => v.Session).Select(v => (Session?)v.Session).FirstOrDefaultAsync();
        if (s == null) return [];
        var visits = await db.Visits.AsNoTracking()
            .Include(v => v.Appointment).ThenInclude(a => a.Specialty)
            .Include(v => v.Patient).Include(v => v.Doctor)
            .Where(v => v.Date == d && v.Session == s)
            .OrderByDescending(v => v.CheckedInAt).ThenByDescending(v => v.Id)
            .ToListAsync();
        // Số người phía trước và thời gian khám TB lấy một lần cho cả buổi, không truy vấn lại theo từng lượt
        var ahead = await queue.AheadInSession(d, s.Value);
        var avgExamMinutes = await settings.AvgExamMinutes();
        return visits.Select(v => ToResult(v, "", null, ahead, avgExamMinutes)).ToList();
    }

    /// <summary>Đánh dấu / bỏ ưu tiên rồi trả phiếu mới (thứ tự, số người phía trước thay đổi).</summary>
    public async Task<CheckinResult> SetPriority(int visitId, string? reason)
    {
        await queue.SetPriority(visitId, reason);
        var v = await db.Visits.AsNoTracking()
            .Include(x => x.Appointment).ThenInclude(a => a.Specialty)
            .Include(x => x.Patient).Include(x => x.Doctor)
            .FirstAsync(x => x.Id == visitId);
        return await ToResult(v, "", null);
    }

    /// <summary>
    /// Gán khoa đích cho lịch hẹn (trong transaction của check-in). Kiểm tra BR-01 ở khoa đích và hạn mức buổi:
    /// lịch chưa xác định khoa được nhận vượt hạn mức (trả cảnh báo); đổi khoa nhầm phải còn chỗ và nhận số mới ở cuối dãy khoa đích.
    /// </summary>
    private async Task<string?> MoveToSpecialty(Appointment appt, int to)
    {
        var spec = await db.Specialties.FirstOrDefaultAsync(s => s.Id == to && s.IsActive) ?? throw AppException.NotFound("chuyên khoa");
        if (await db.Appointments.AnyAsync(a => a.Id != appt.Id && a.PatientId == appt.PatientId && a.SpecialtyId == to && a.Status == AppointmentStatus.Booked))
            throw new AppException(ErrorCode.DuplicateBooking, $"Bệnh nhân đã có một lịch hẹn khác chưa check-in ở khoa {spec.Name}");

        var max = (await db.SessionQuotas.FirstOrDefaultAsync(q => q.SpecialtyId == to && q.Date == appt.Date && q.Session == appt.Session))?.MaxBookings ?? 0;
        var occupied = await ShiftService.Occupying(db.Appointments).CountAsync(a => a.SpecialtyId == to && a.Date == appt.Date && a.Session == appt.Session);
        string? warning = null;
        if (occupied >= max)
        {
            if (appt.SpecialtyId != null)
                throw new AppException(ErrorCode.QuotaFull, $"Khoa {spec.Name} đã đủ ngưỡng buổi này ({occupied}/{max}), không đổi sang được");
            warning = $"Khoa {spec.Name} đã đủ ngưỡng buổi này ({occupied}/{max}) — đã nhận vượt hạn mức";
        }

        if (appt.SpecialtyId != null)
        {
            appt.BookingNo = await booking.NextBookingNo(to, appt.Date, appt.Session);
            appt.ExpectedAt = await booking.ExpectedAtFor(to, appt.Date, appt.Session, appt.BookingNo);
        }
        appt.SpecialtyId = to;
        appt.Specialty = spec;
        appt.AssignedAtCounter = true;
        return warning;
    }

    /// <summary>Khoa đang hoạt động kèm tình hình buổi hiện tại (rỗng ngoài giờ khám) — cho hộp thoại chọn / đổi khoa.</summary>
    public async Task<List<ReceptionSpecialtyDto>> Specialties()
    {
        if (sessionTime.CurrentSession() is not { } s) return [];
        var d = clock.Today;
        return await db.Specialties.AsNoTracking().Where(x => x.IsActive).OrderBy(x => x.Name)
            .Select(x => new ReceptionSpecialtyDto(x.Id, x.Name,
                db.Shifts.Count(sh => sh.Doctor.SpecialtyId == x.Id && sh.Date == d && sh.Session == s && !sh.IsOnLeave && sh.Doctor.IsActive),
                db.Appointments.Count(a => a.SpecialtyId == x.Id && a.Date == d && a.Session == s
                    && (a.Status == AppointmentStatus.Booked || a.Status == AppointmentStatus.CheckedIn)),
                db.SessionQuotas.Where(q => q.SpecialtyId == x.Id && q.Date == d && q.Session == s).Select(q => (int?)q.MaxBookings).FirstOrDefault()))
            .ToListAsync();
    }

    /// <summary>Lịch hẹn "Đã đặt lịch" của một buổi (mặc định buổi hiện tại) — danh sách chờ check-in.</summary>
    public async Task<List<PendingAppointmentDto>> Pending(DateOnly? date, Session? session)
    {
        var d = date ?? clock.Today;
        var s = session ?? sessionTime.CurrentSession();
        if (s == null) return [];
        var rows = await db.Appointments.AsNoTracking().Include(a => a.Patient).ThenInclude(p => p.User).Include(a => a.Specialty)
            .Where(a => a.Date == d && a.Session == s && a.Status == AppointmentStatus.Booked)
            .OrderBy(a => a.SpecialtyId).ThenBy(a => a.BookingNo)
            .ToListAsync();
        var today = clock.Today;
        var now = clock.Now;
        var grace = await settings.LateGraceMinutes();
        // Cùng quy tắc với Admit: trễ và đã vào N phút cuối buổi → quầy không nhận
        var closeFrom = sessionTime.EndOf(d, s.Value).AddMinutes(-await settings.LateCheckinCutoffMinutes());
        return rows.Select(a => new PendingAppointmentDto(a.Id, a.Code, a.Patient.FullName, PatientRecordService.PhoneOf(a.Patient.User.Phone), a.SpecialtyId, BookingService.SpecialtyNameOf(a), a.Date, a.Session,
            a.PatientId, PatientRecordService.CodeOf(a.PatientId), VisitMapper.Age(a.Patient, today), a.Patient.Gender, a.BookingNo, a.ExpectedAt,
            a.SymptomNote, now > a.ExpectedAt.AddMinutes(grace) && now >= closeFrom, a.Source)).ToList();
    }
}
