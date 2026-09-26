using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.BackgroundJobs;

/// <summary>
/// BR-04 / FR-BN-09: hết buổi mà lịch hẹn vẫn "Đã đặt lịch" → tự chuyển "Hết hạn chưa đến", mã QR hết hiệu lực.
/// Chạy mỗi phút. Logic đặt trong <see cref="RunOnce"/> để test gọi trực tiếp.
/// </summary>
public class ExpireAppointmentsJob(IServiceScopeFactory scopes, ILogger<ExpireAppointmentsJob> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                var n = await RunOnce(scope.ServiceProvider.GetRequiredService<ClinicDbContext>(),
                                      scope.ServiceProvider.GetRequiredService<SessionTime>(),
                                      scope.ServiceProvider.GetRequiredService<IClock>());
                if (n > 0) logger.LogInformation("Đã chuyển {Count} lịch hẹn sang Hết hạn chưa đến", n);
            }
            catch (Exception ex) { logger.LogError(ex, "ExpireAppointmentsJob lỗi"); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>Trả về số lịch hẹn đã chuyển trạng thái.</summary>
    public static async Task<int> RunOnce(ClinicDbContext db, SessionTime sessionTime, IClock clock)
    {
        var today = clock.Today;
        var candidates = await db.Appointments
            .Where(a => a.Status == AppointmentStatus.Booked && a.Date <= today).ToListAsync();
        var expired = candidates.Where(a => sessionTime.HasEnded(a.Date, a.Session)).ToList();
        foreach (var a in expired)
        {
            a.Status = AppointmentStatus.Expired;
            a.ExpiredAt = clock.Now;
        }
        if (expired.Count > 0) await db.SaveChangesAsync();
        return expired.Count;
    }
}
