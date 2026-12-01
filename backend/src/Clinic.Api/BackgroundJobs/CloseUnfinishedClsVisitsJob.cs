using Clinic.Api.Services;

namespace Clinic.Api.BackgroundJobs;

/// <summary>
/// Sang ngày mới: đóng các lượt khám hôm trước còn "Chờ KQ CLS" (người bệnh không quay lại gặp bác sĩ) để không treo mãi.
/// Chạy mỗi 10 phút; nghiệp vụ nằm ở <see cref="ClsLabService.CloseUnfinishedVisits"/>.
/// </summary>
public class CloseUnfinishedClsVisitsJob(IServiceScopeFactory scopes, ILogger<CloseUnfinishedClsVisitsJob> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(10));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                var n = await scope.ServiceProvider.GetRequiredService<ClsLabService>().CloseUnfinishedVisits();
                if (n > 0) logger.LogInformation("Đã đóng {Count} lượt khám còn chờ kết quả CLS của ngày trước", n);
            }
            catch (Exception ex) { logger.LogError(ex, "CloseUnfinishedClsVisitsJob lỗi"); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
