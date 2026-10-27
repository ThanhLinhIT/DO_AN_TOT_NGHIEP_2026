using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// TN-02: check-in bằng mã QR (token) hoặc nhập tay (mã LH…). Kiểm tra BR-03, phân bác sĩ BR-05, chuyển bệnh nhân từ
/// hàng đợi đặt lịch sang hàng đợi bác sĩ (giữ số đặt lịch, gán mốc ưu tiên) — tất cả trong một transaction Serializable
/// (SRS 11.1: check-in đồng thời không lệch tải, một mã không dùng được hai lần).
/// </summary>
public class CheckinService(ClinicDbContext db, IClock clock, SessionTime sessionTime, QueueService queue, NotificationService notify, SettingsService settings)
{
    public async Task<CheckinResult> Checkin(CheckinRequest req)
    {
        var token = req.Token?.Trim();
        var code = req.Code?.Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(token) && string.IsNullOrEmpty(code))
            throw new AppException(ErrorCode.Validation, "Cần quét mã QR hoặc nhập mã lịch hẹn");

        var today = clock.Today;
        var current = sessionTime.CurrentSession();
        var grace = await settings.LateGraceMinutes();
        var cutoff = await settings.LateCheckinCutoffMinutes();

        var (visit, reason) = await Tx.Serializable<(Visit, string)>(db, async () =>
        {
            var appt = await db.Appointments.Include(a => a.Patient).Include(a => a.Specialty)
                .FirstOrDefaultAsync(a => token != null ? a.QrToken == token : a.Code == code)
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

            // Trễ và đã vào N phút cuối buổi → không nhận; người đúng giờ có giờ dự kiến trong khoảng này vẫn được nhận
            var now = clock.Now;
            var late = now > appt.ExpectedAt.AddMinutes(grace);
            var end = sessionTime.EndOf(appt.Date, appt.Session);
            if (late && now >= end.AddMinutes(-cutoff))
                throw new AppException(ErrorCode.LateCheckinClosed,
                    $"Đã quá giờ hẹn {appt.ExpectedAt:HH:mm} và còn dưới {cutoff} phút là hết buổi {label} ({end:HH:mm}) — quầy ngừng nhận. Vui lòng đặt lịch buổi khác");

            if (appt.SpecialtyId is not int specialtyId || appt.Specialty == null)
                throw new AppException(ErrorCode.SpecialtyRequired, "Lịch hẹn chưa xác định khoa — chọn khoa cho bệnh nhân rồi check-in");

            // BR-05: phân bác sĩ ít người chờ nhất, dựa trên lịch trực tại thời điểm check-in
            var (doctor, why) = await queue.PickLeastLoadedDoctor(specialtyId, appt.Date, appt.Session)
                ?? throw new AppException(ErrorCode.NoDoctorOnDuty, $"Chuyên khoa {appt.Specialty.Name} hiện không có bác sĩ nào đang trực buổi này");

            // BR-06: giữ số đặt lịch. Mốc xếp hàng = max(giờ dự kiến, giờ check-in): đến sớm không vượt số trước,
            // đến trễ (quá LateGraceMinutes, mặc định 0) xếp theo giờ check-in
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
            return (v, why);
        });

        // Sau commit: app bệnh nhân chuyển sang màn theo dõi, web bác sĩ thấy hàng đợi mới, xét "sắp đến lượt"
        await notify.PushVisitChanged(visit.PatientId, visit.Id, visit.Status);
        await queue.AfterQueueChanged(visit.DoctorId, visit.Date, visit.Session);

        var d = visit.Doctor;
        var p = visit.Patient;
        return new CheckinResult(visit.Id, visit.QueueNumber, d.Id, d.Code, d.FullName, d.Title, visit.Appointment.Specialty!.Name,
            p.FullName, VisitMapper.Age(p, today), p.Gender, p.AllergyNote, visit.Appointment.Code, reason,
            p.Id, PatientRecordService.CodeOf(p.Id), visit.Appointment.ExpectedAt, visit.QueuedAt, visit.ArrivedLate);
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
        return rows.Select(a => new PendingAppointmentDto(a.Id, a.Code, a.Patient.FullName, a.Patient.User.Phone, a.SpecialtyId, BookingService.SpecialtyNameOf(a), a.Date, a.Session,
            a.PatientId, PatientRecordService.CodeOf(a.PatientId), VisitMapper.Age(a.Patient, today), a.Patient.Gender, a.BookingNo, a.ExpectedAt,
            a.SymptomNote)).ToList();
    }
}
