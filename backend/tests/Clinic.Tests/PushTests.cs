using Clinic.Api.Data;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace Clinic.Tests;

/// <summary>Ghi lại các lần gửi FCM; trả kết quả cấu hình được để giả lập token hỏng.</summary>
public class FakePushSender : IPushSender
{
    public PushResult Result { get; set; } = PushResult.Sent;
    public List<(string Token, NotificationDto Notification)> Sent { get; } = [];
    public TaskCompletionSource Done { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public Task<PushResult> Send(string token, NotificationDto n, CancellationToken ct)
    {
        Sent.Add((token, n));
        Done.TrySetResult();
        return Task.FromResult(Result);
    }
}

[Collection("db")]
public class PushTests
{
    private static async Task<(FakePushSender sender, int patientId)> Run(PushResult result, string? token)
    {
        var s = new Stack();
        var p = await T.Patient(s.Db);
        if (token != null) await s.Notify.RegisterPushToken(p.Id, token);

        var services = new ServiceCollection()
            .AddDbContext<ClinicDbContext>(o => o.UseSqlServer(DbFixture.ConnectionString))
            .BuildServiceProvider();
        var sender = new FakePushSender { Result = result };
        var job = new PushDispatchJob(s.Push, sender, services.GetRequiredService<IServiceScopeFactory>(), NullLogger<PushDispatchJob>.Instance);
        await job.StartAsync(CancellationToken.None);

        await s.Notify.Send(p.Id, NotificationType.Called, "Đến lượt bạn", "Mời vào phòng khám");
        await Task.WhenAny(sender.Done.Task, Task.Delay(TimeSpan.FromSeconds(3)));
        await Task.Delay(300); // để job kịp xoá token hỏng
        await job.StopAsync(CancellationToken.None);
        return (sender, p.Id);
    }

    private static string? TokenOf(int patientId)
    {
        using var db = DbFixture.CreateContext();
        return db.Patients.Where(p => p.Id == patientId).Select(p => p.FcmToken).Single();
    }

    [Fact]
    public async Task Dispatch_sends_to_registered_token()
    {
        var token = "fcm-" + Guid.NewGuid().ToString("N");
        var (sender, patientId) = await Run(PushResult.Sent, token);
        var (sentToken, n) = Assert.Single(sender.Sent);
        Assert.Equal(token, sentToken);
        Assert.Equal(NotificationType.Called, n.Type);
        Assert.Equal(token, TokenOf(patientId));
    }

    [Fact]
    public async Task Dispatch_clears_invalid_token()
    {
        var (sender, patientId) = await Run(PushResult.InvalidToken, "fcm-" + Guid.NewGuid().ToString("N"));
        Assert.Single(sender.Sent);
        Assert.Null(TokenOf(patientId));
    }

    [Fact]
    public async Task Dispatch_skips_patient_without_token()
    {
        var (sender, _) = await Run(PushResult.Sent, null);
        Assert.Empty(sender.Sent);
    }
}
