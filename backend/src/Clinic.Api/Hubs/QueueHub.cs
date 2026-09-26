using System.Security.Claims;
using Clinic.Api.Common;
using Clinic.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace Clinic.Api.Hubs;

/// <summary>
/// Hub đồng bộ thời gian thực (/hubs/queue). Client KHÔNG tự chọn group — server gán theo claims trong JWT
/// nên bệnh nhân chỉ nhận sự kiện của chính mình, bác sĩ chỉ nhận hàng đợi của mình (BR-13).
/// </summary>
[Authorize]
public class QueueHub : Hub
{
    public static string DoctorGroup(int doctorId) => $"doctor-{doctorId}";
    public static string PatientGroup(int patientId) => $"patient-{patientId}";
    public const string StaffGroup = "staff";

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
    /// <summary>Có thông báo mới cho bệnh nhân (kèm nội dung).</summary>
    public const string Notification = "Notification";
}

/// <summary>Lớp mỏng bọc IHubContext để service gọi mà không phụ thuộc SignalR trực tiếp (test dễ mock).</summary>
public interface IRealtimeNotifier
{
    Task QueueChanged(int doctorId);
    Task VisitChanged(int patientId, object payload);
    Task NotifyPatient(int patientId, object notification);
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
}
