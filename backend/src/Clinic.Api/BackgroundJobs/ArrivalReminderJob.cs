using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.BackgroundJobs;

/// <summary>
/// Nhắc giờ có mặt: đẩy tin trước giờ có mặt (= giờ dự kiến − ArriveBeforeMinutes) <c>ArrivalReminderMinutes</c> phút.
/// Lịch đặt sát giờ (đã qua giờ có mặt) không nhắc. Mỗi lịch nhắc một lần (cờ <c>ArrivalReminded</c>). Chạy mỗi phút.
/// </summary>
public class ArrivalReminderJob(IServiceScopeFactory scopes, ILogger<ArrivalReminderJob> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                var sp = scope.ServiceProvider;
                var n = await RunOnce(sp.GetRequiredService<ClinicDbContext>(), sp.GetRequiredService<SettingsService>(),
                                      sp.GetRequiredService<NotificationService>(), sp.GetRequiredService<IClock>());
                if (n > 0) logger.LogInformation("Đã gửi {Count} thông báo nhắc giờ có mặt", n);
            }
            catch (Exception ex) { logger.LogError(ex, "ArrivalReminderJob lỗi"); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>Trả về số thông báo đã tạo.</summary>
    public static async Task<int> RunOnce(ClinicDbContext db, SettingsService settings, NotificationService notify, IClock clock)
    {
        var before = await settings.ArriveBeforeMinutes();
        var now = clock.Now;
        // Giờ có mặt nằm trong (bây giờ, bây giờ + N phút]  ⇔  giờ dự kiến nằm trong (now + before, now + before + N]
        var from = now.AddMinutes(before);
        var to = from.AddMinutes(await settings.ArrivalReminderMinutes());
        var due = await db.Appointments.Include(a => a.Specialty)
            .Where(a => a.Status == AppointmentStatus.Booked && !a.ArrivalReminded && a.ExpectedAt > from && a.ExpectedAt <= to)
            .ToListAsync();

        // Đánh dấu trước khi gửi — lỗi giữa chừng không gửi trùng
        foreach (var a in due) a.ArrivalReminded = true;
        if (due.Count > 0) await db.SaveChangesAsync();

        foreach (var a in due)
            await notify.Send(a.PatientId, NotificationType.ArrivalReminder, "Nhắc giờ có mặt",
                $"Số {a.BookingNo:D3} · {BookingService.SpecialtyNameOf(a)}: có mặt tại quầy tiếp nhận lúc {a.ExpectedAt.AddMinutes(-before):HH:mm}. " +
                "Đến muộn hơn sẽ được xếp theo giờ check-in.", appointmentId: a.Id);
        return due.Count;
    }
}
