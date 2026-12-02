using System.Security.Claims;
using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Hubs;

/// <summary>
/// Hub đồng bộ thời gian thực (/hubs/queue). Client KHÔNG tự chọn group — server gán theo claims trong JWT
/// nên bệnh nhân chỉ nhận sự kiện của chính mình, bác sĩ chỉ nhận hàng đợi của mình (BR-13),
/// kỹ thuật viên CLS chỉ nhận danh sách chờ của nhóm phòng mình.
/// </summary>
[Authorize]
public class QueueHub(ClinicDbContext db) : Hub
{
    public static string DoctorGroup(int doctorId) => $"doctor-{doctorId}";
    public static string PatientGroup(int patientId) => $"patient-{patientId}";
    public const string StaffGroup = "staff";
    public static string ClsGroup(string group) => $"cls-{group}";

    public override async Task OnConnectedAsync()
    {
        var user = Context.User!;
        var role = user.FindFirstValue(ClaimTypes.Role);
        var patientId = user.FindFirstValue(ClaimNames.PatientId);
        var doctorId = user.FindFirstValue(ClaimNames.DoctorId);

        if (role == nameof(UserRole.Patient) && patientId != null)
            await Groups.AddToGroupAsync(Context.ConnectionId, PatientGroup(int.Parse(patientId)));
        else if (role == nameof(UserRole.Doctor) && doctorId != null)
            await Groups.AddToGroupAsync(Context.ConnectionId, DoctorGroup(int.Parse(doctorId)));
        else if (role is nameof(UserRole.Reception) or nameof(UserRole.Admin))
            await Groups.AddToGroupAsync(Context.ConnectionId, StaffGroup);
        else if (role == nameof(UserRole.ClsTech) && int.TryParse(user.FindFirstValue(ClaimNames.UserId), out var uid))
        {
            // Đọc nhóm phòng từ CSDL (không từ token) để quản trị đổi nhóm là áp dụng ở lần kết nối sau
            var group = await db.Users.Where(u => u.Id == uid).Select(u => u.ClsGroup).FirstOrDefaultAsync();
            if (group != null) await Groups.AddToGroupAsync(Context.ConnectionId, ClsGroup(group));
        }

        await base.OnConnectedAsync();
    }
}

/// <summary>Tên sự kiện server → client. Dùng chung với web/mobile.</summary>
public static class HubEvents
{
    /// <summary>Hàng đợi của một bác sĩ thay đổi → client gọi lại GET /api/doctor/queue (hoặc admin/queues).</summary>
    public const string QueueChanged = "QueueChanged";
    /// <summary>Lượt khám / lịch hẹn của bệnh nhân thay đổi → client gọi lại GET /api/patient/visits/current.</summary>
    public const string VisitChanged = "VisitChanged";
    /// <summary>
    /// Hàng đợi đặt lịch của chuyên khoa-buổi thay đổi (check-in, gọi số, hủy…) → app gọi lại
    /// GET /api/booking/appointments/{appointmentId}/progress. Chỉ gửi cho bệnh nhân còn lịch "Đã đặt lịch" ở buổi đó.
    /// </summary>
    public const string BookingQueueChanged = "BookingQueueChanged";
    /// <summary>Có thông báo mới cho bệnh nhân (kèm nội dung).</summary>
    public const string Notification = "Notification";
    /// <summary>Danh sách chờ của một nhóm phòng CLS thay đổi → web KTV gọi lại GET /api/cls/worklist.</summary>
    public const string ClsQueueChanged = "ClsQueueChanged";
    /// <summary>
    /// Bác sĩ vừa gọi (hoặc gọi lại) một số → màn hình gọi số ở sảnh chờ hiện số + phòng và đọc loa.
    /// Gửi cho nhóm nhân viên (tiếp nhận / quản trị) — màn hình sảnh đăng nhập bằng tài khoản tiếp nhận.
    /// </summary>
    public const string CallAnnounced = "CallAnnounced";
}

/// <summary>Lớp mỏng bọc IHubContext để service gọi mà không phụ thuộc SignalR trực tiếp (test dễ mock).</summary>
public interface IRealtimeNotifier
{
    Task QueueChanged(int doctorId);
    Task VisitChanged(int patientId, object payload);
    Task NotifyPatient(int patientId, object notification);
    Task BookingQueueChanged(int patientId, object payload);
    Task ClsQueueChanged(string group);
    Task CallAnnounced(object payload);
}

public class RealtimeNotifier(IHubContext<QueueHub> hub) : IRealtimeNotifier
{
    public async Task QueueChanged(int doctorId)
    {
        await hub.Clients.Group(QueueHub.DoctorGroup(doctorId)).SendAsync(HubEvents.QueueChanged, new { doctorId });
        await hub.Clients.Group(QueueHub.StaffGroup).SendAsync(HubEvents.QueueChanged, new { doctorId });
    }

    public Task VisitChanged(int patientId, object payload)
        => hub.Clients.Group(QueueHub.PatientGroup(patientId)).SendAsync(HubEvents.VisitChanged, payload);

    public Task NotifyPatient(int patientId, object notification)
        => hub.Clients.Group(QueueHub.PatientGroup(patientId)).SendAsync(HubEvents.Notification, notification);

    public Task BookingQueueChanged(int patientId, object payload)
        => hub.Clients.Group(QueueHub.PatientGroup(patientId)).SendAsync(HubEvents.BookingQueueChanged, payload);

    public Task ClsQueueChanged(string group)
        => hub.Clients.Group(QueueHub.ClsGroup(group)).SendAsync(HubEvents.ClsQueueChanged, new { group });

    public Task CallAnnounced(object payload)
        => hub.Clients.Group(QueueHub.StaffGroup).SendAsync(HubEvents.CallAnnounced, payload);
}
