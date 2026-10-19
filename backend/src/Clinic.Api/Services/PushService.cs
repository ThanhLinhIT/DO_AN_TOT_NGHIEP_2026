using System.Threading.Channels;
using Clinic.Api.Data;
using FirebaseAdmin;
using FirebaseAdmin.Messaging;
using Google.Apis.Auth.OAuth2;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Clinic.Api.Services;

/// <summary>Cấu hình mục "Firebase". Không đặt CredentialsPath → tắt thông báo đẩy, hệ thống vẫn chạy bình thường (chỉ còn SignalR).</summary>
public class FirebaseOptions
{
    public const string SectionName = "Firebase";
    /// <summary>Đường dẫn file khoá service account (Firebase Console → Project settings → Service accounts). Không commit file này.</summary>
    public string? CredentialsPath { get; set; }
    /// <summary>Kênh thông báo Android — trùng với kênh app tạo trong MainActivity.</summary>
    public string AndroidChannelId { get; set; } = "clinic_queue";
}

public enum PushResult { Sent, InvalidToken, Failed }

/// <summary>Kênh gửi thông báo đẩy tới một thiết bị (FCM). Tách interface để thay bằng bản giả khi test / khi chưa cấu hình.</summary>
public interface IPushSender
{
    Task<PushResult> Send(string token, NotificationDto n, CancellationToken ct);
}

/// <summary>Chưa cấu hình Firebase: không gửi gì.</summary>
public class NullPushSender : IPushSender
{
    public Task<PushResult> Send(string token, NotificationDto n, CancellationToken ct) => Task.FromResult(PushResult.Sent);
}

public class FcmPushSender : IPushSender
{
    private readonly FirebaseMessaging _messaging;
    private readonly string _channelId;
    private readonly ILogger<FcmPushSender> _logger;

    public FcmPushSender(IOptions<FirebaseOptions> options, ILogger<FcmPushSender> logger)
    {
        var opt = options.Value;
        var app = FirebaseApp.DefaultInstance ?? FirebaseApp.Create(new AppOptions
        {
            Credential = CredentialFactory.FromFile<ServiceAccountCredential>(opt.CredentialsPath!).ToGoogleCredential(),
        });
        _messaging = FirebaseMessaging.GetMessaging(app);
        _channelId = opt.AndroidChannelId;
        _logger = logger;
    }

    public async Task<PushResult> Send(string token, NotificationDto n, CancellationToken ct)
    {
        var msg = new Message
        {
            // App Flutter gửi registration token (FirebaseMessaging.getToken) — vẫn là trường Token của HTTP v1 API
#pragma warning disable CS0618
            Token = token,
#pragma warning restore CS0618
            Notification = new Notification { Title = n.Title, Body = n.Body },
            // data: app dùng khi người dùng chạm vào thông báo để mở đúng màn hình
            Data = new Dictionary<string, string>
            {
                ["notificationId"] = n.Id.ToString(),
                ["type"] = n.Type.ToString(),
                ["visitId"] = n.VisitId?.ToString() ?? "",
                ["appointmentId"] = n.AppointmentId?.ToString() ?? "",
            },
            Android = new AndroidConfig
            {
                Priority = Priority.High, // gọi số cần đến ngay, kể cả khi máy đang ở chế độ Doze
                Notification = new AndroidNotification
                {
                    ChannelId = _channelId,
                    Tag = $"n{n.Id}",
                    // Bắt buộc đặt: thư viện mặc định DateTime.MinValue → khay thông báo hiện "2032y" thay vì "vừa xong"
                    EventTimestamp = DateTime.UtcNow,
                },
            },
            // Bản web (PWA, kể cả iPhone đã "Thêm vào Màn hình chính"): service worker hiển thị; chạm → app tự điều hướng
            Webpush = new WebpushConfig
            {
                Headers = new Dictionary<string, string> { ["Urgency"] = "high" },
                Notification = new WebpushNotification
                {
                    Title = n.Title,
                    Body = n.Body,
                    Icon = "icons/Icon-192.png",
                    Tag = $"n{n.Id}",
                },
            },
        };
        try
        {
            await _messaging.SendAsync(msg, ct);
            return PushResult.Sent;
        }
        catch (FirebaseMessagingException ex) when (ex.MessagingErrorCode is MessagingErrorCode.Unregistered
                                                     or MessagingErrorCode.InvalidArgument or MessagingErrorCode.SenderIdMismatch)
        {
            _logger.LogInformation("Token FCM không còn hiệu lực ({Code})", ex.MessagingErrorCode);
            return PushResult.InvalidToken;
        }
    }
}

/// <summary>
/// Hàng chờ thông báo đẩy. NotificationService chỉ xếp hàng rồi trả về ngay — gọi FCM qua mạng không làm chậm
/// thao tác của bác sĩ / tiếp nhận, và lỗi FCM không ảnh hưởng nghiệp vụ chính (SRS 9.2).
/// </summary>
public class PushQueue
{
    private readonly Channel<(int PatientId, NotificationDto Notification)> _channel =
        Channel.CreateBounded<(int, NotificationDto)>(new BoundedChannelOptions(1000) { FullMode = BoundedChannelFullMode.DropOldest });

    public void Enqueue(int patientId, NotificationDto n) => _channel.Writer.TryWrite((patientId, n));

    public IAsyncEnumerable<(int PatientId, NotificationDto Notification)> ReadAll(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);
}

/// <summary>Lấy thông báo từ <see cref="PushQueue"/>, tra token FCM của bệnh nhân và gửi. Token hỏng → xoá để lần sau không gửi nữa.</summary>
public class PushDispatchJob(PushQueue queue, IPushSender sender, IServiceScopeFactory scopes, ILogger<PushDispatchJob> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        var enabled = sender is not NullPushSender;
        logger.LogInformation(enabled ? "Thông báo đẩy FCM: bật"
            : "Không có file khoá Firebase (Firebase:CredentialsPath) — tắt thông báo đẩy FCM, chỉ dùng SignalR.");
        await foreach (var (patientId, n) in queue.ReadAll(ct))
        {
            if (!enabled) continue;
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<ClinicDbContext>();
                var token = await db.Patients.Where(p => p.Id == patientId).Select(p => p.FcmToken).FirstOrDefaultAsync(ct);
                if (string.IsNullOrEmpty(token)) continue; // chưa cài app / chưa cho phép thông báo

                if (await sender.Send(token, n, ct) == PushResult.InvalidToken)
                    await db.Patients.Where(p => p.Id == patientId && p.FcmToken == token)
                        .ExecuteUpdateAsync(s => s.SetProperty(p => p.FcmToken, (string?)null), ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogWarning(ex, "Không gửi được thông báo đẩy cho bệnh nhân {PatientId}", patientId); }
        }
    }
}
