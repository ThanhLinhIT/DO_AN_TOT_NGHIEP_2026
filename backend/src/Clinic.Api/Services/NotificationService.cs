using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Hubs;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// Thông báo cho bệnh nhân (PRD mục 8, NFR-03): lưu bảng Notifications rồi đẩy realtime qua SignalR.
/// Gửi thông báo là chức năng hỗ trợ — lỗi đẩy realtime/FCM không được làm hỏng nghiệp vụ chính (SRS 9.2),
/// nên mọi lỗi đẩy được nuốt và ghi log.
/// </summary>
public class NotificationService(ClinicDbContext db, IRealtimeNotifier realtime, PushQueue push, IClock clock, ILogger<NotificationService> logger)
{
    /// <summary>
    /// Tạo thông báo, đẩy realtime (app đang mở) và xếp hàng gửi FCM (app chạy nền / đã tắt).
    /// Gọi SAU khi nghiệp vụ chính đã SaveChanges thành công.
    /// </summary>
    public async Task<NotificationDto> Send(int patientId, NotificationType type, string title, string body, int? visitId = null, int? appointmentId = null)
    {
        var n = new Notification { PatientId = patientId, Type = type, Title = title, Body = body, VisitId = visitId, AppointmentId = appointmentId, CreatedAt = clock.Now };
        db.Notifications.Add(n);
        await db.SaveChangesAsync();
        var dto = ToDto(n);
        try { await realtime.NotifyPatient(patientId, dto); }
        catch (Exception ex) { logger.LogWarning(ex, "Không đẩy được thông báo realtime cho bệnh nhân {PatientId}", patientId); }
        push.Enqueue(patientId, dto);
        return dto;
    }

    /// <summary>
    /// Lưu token FCM của thiết bị bệnh nhân đang dùng. Một thiết bị chỉ thuộc một tài khoản: đăng nhập tài khoản khác
    /// trên cùng máy thì gỡ token khỏi tài khoản cũ, tránh gửi thông báo của người này tới máy người kia.
    /// </summary>
    public async Task RegisterPushToken(int patientId, string token)
    {
        await db.Patients.Where(p => p.FcmToken == token && p.Id != patientId)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.FcmToken, (string?)null));
        await db.Patients.Where(p => p.Id == patientId)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.FcmToken, token));
    }

    /// <summary>Đăng xuất → thiết bị không nhận thông báo đẩy của tài khoản này nữa.</summary>
    public async Task ClearPushToken(int patientId)
        => await db.Patients.Where(p => p.Id == patientId)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.FcmToken, (string?)null));

    /// <summary>Báo cho bệnh nhân biết lượt khám / lịch hẹn của mình vừa đổi trạng thái → app gọi lại API lấy snapshot.</summary>
    public async Task PushVisitChanged(int patientId, int visitId, VisitStatus status)
    {
        try { await realtime.VisitChanged(patientId, new { visitId, status = status.ToString() }); }
        catch (Exception ex) { logger.LogWarning(ex, "Không đẩy được VisitChanged cho bệnh nhân {PatientId}", patientId); }
    }

    /// <summary>
    /// Tiến độ hàng đợi đặt lịch của chuyên khoa-buổi đổi → báo cho các bệnh nhân còn "Đã đặt lịch" ở buổi đó
    /// (người đã check-in theo dõi qua VisitChanged).
    /// </summary>
    public async Task PushBookingQueueChanged(int? specialtyId, DateOnly date, Session session)
    {
        try
        {
            var booked = await db.Appointments.AsNoTracking()
                .Where(a => a.SpecialtyId == specialtyId && a.Date == date && a.Session == session && a.Status == AppointmentStatus.Booked)
                .Select(a => new { a.Id, a.PatientId }).ToListAsync();
            foreach (var a in booked) await realtime.BookingQueueChanged(a.PatientId, new { appointmentId = a.Id });
        }
        catch (Exception ex) { logger.LogWarning(ex, "Không đẩy được BookingQueueChanged cho chuyên khoa {SpecialtyId}", specialtyId); }
    }

    /// <summary>Danh sách chờ của phòng CLS (nhóm dịch vụ) thay đổi → web KTV gọi lại GET /api/cls/worklist.</summary>
    public async Task PushClsQueueChanged(string group)
    {
        try { await realtime.ClsQueueChanged(group); }
        catch (Exception ex) { logger.LogWarning(ex, "Không đẩy được ClsQueueChanged cho nhóm {Group}", group); }
    }

    /// <summary>
    /// Màn hình gọi số ở sảnh chờ: chỉ gửi số thứ tự + phòng / bác sĩ, không gửi họ tên người bệnh.
    /// <paramref name="v"/> phải đã nạp <c>Doctor.Specialty</c>.
    /// </summary>
    public async Task PushCallAnnounced(Visit v, bool recall)
    {
        try
        {
            await realtime.CallAnnounced(new
            {
                visitId = v.Id, queueNumber = v.QueueNumber, doctorId = v.DoctorId, doctorName = v.Doctor.FullName,
                room = v.Doctor.Room, specialtyName = v.Doctor.Specialty.Name, calledAt = v.CalledAt, recall,
            });
        }
        catch (Exception ex) { logger.LogWarning(ex, "Không đẩy được CallAnnounced cho lượt khám {VisitId}", v.Id); }
    }

    public async Task PushQueueChanged(int doctorId)
    {
        try { await realtime.QueueChanged(doctorId); }
        catch (Exception ex) { logger.LogWarning(ex, "Không đẩy được QueueChanged cho bác sĩ {DoctorId}", doctorId); }
    }

    public async Task<List<NotificationDto>> List(int patientId, int take = 50)
        => (await db.Notifications.Where(n => n.PatientId == patientId).OrderByDescending(n => n.CreatedAt).ThenByDescending(n => n.Id).Take(take).ToListAsync())
            .Select(ToDto).ToList();

    public async Task MarkRead(int patientId, int id)
    {
        var n = await db.Notifications.FirstOrDefaultAsync(x => x.Id == id && x.PatientId == patientId) ?? throw AppException.NotFound("thông báo");
        n.IsRead = true;
        await db.SaveChangesAsync();
    }

    public async Task MarkAllRead(int patientId)
    {
        await db.Notifications.Where(n => n.PatientId == patientId && !n.IsRead).ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true));
    }

    public static NotificationDto ToDto(Notification n) => new(n.Id, n.Type, n.Title, n.Body, n.VisitId, n.AppointmentId, n.IsRead, n.CreatedAt);
}

public record NotificationDto(int Id, NotificationType Type, string Title, string Body, int? VisitId, int? AppointmentId, bool IsRead, DateTime CreatedAt);
