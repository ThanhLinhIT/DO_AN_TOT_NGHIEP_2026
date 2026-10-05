using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.BackgroundJobs;

/// <summary>
/// FR-BN-17: nhắc tái khám trước hạn <c>RecheckReminderDays</c> ngày. Mỗi lượt khám chỉ nhắc một lần (cờ <c>RecheckReminded</c>).
/// Chạy mỗi 30 phút (ngày đổi là bắt được). Logic đặt trong <see cref="RunOnce"/> để test gọi trực tiếp.
/// </summary>
public class RecheckReminderJob(IServiceScopeFactory scopes, ILogger<RecheckReminderJob> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(30));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                var sp = scope.ServiceProvider;
                var n = await RunOnce(sp.GetRequiredService<ClinicDbContext>(), sp.GetRequiredService<SettingsService>(),
                                      sp.GetRequiredService<NotificationService>(), sp.GetRequiredService<IClock>());
                if (n > 0) logger.LogInformation("Đã gửi {Count} thông báo nhắc tái khám", n);
            }
            catch (Exception ex) { logger.LogError(ex, "RecheckReminderJob lỗi"); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>Trả về số thông báo đã tạo.</summary>
    public static async Task<int> RunOnce(ClinicDbContext db, SettingsService settings, NotificationService notify, IClock clock)
    {
        var days = await settings.RecheckReminderDays();
        var today = clock.Today;
        var limit = today.AddDays(days);
        var due = await db.ExamRecords.Include(e => e.Visit).ThenInclude(v => v.Doctor).ThenInclude(d => d.Specialty)
            .Where(e => !e.RecheckReminded && e.RecheckDate != null && e.RecheckDate <= limit && e.RecheckDate >= today
                        && e.Visit.Status == VisitStatus.Done)
            .ToListAsync();

        // Đánh dấu cả nhóm trong một lần ghi, trước khi gửi — lỗi giữa chừng không gửi trùng
        foreach (var e in due) e.RecheckReminded = true;
        if (due.Count > 0) await db.SaveChangesAsync();

        foreach (var e in due)
        {
            var v = e.Visit;
            var when = e.RecheckDate == today ? "hôm nay" : $"ngày {e.RecheckDate:dd/MM/yyyy}";
            await notify.Send(v.PatientId, NotificationType.RecheckReminder, "Nhắc lịch tái khám",
                $"Bạn có hẹn tái khám {when} — {v.Doctor.Specialty.Name}, BS. {v.Doctor.FullName}." +
                (string.IsNullOrWhiteSpace(e.RecheckNote) ? "" : $" Lưu ý: {e.RecheckNote}") + " Hãy đặt lịch trên app để giữ chỗ.", v.Id);
        }
        return due.Count;
    }
}
