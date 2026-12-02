using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Hubs;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Clinic.Tests;

/// <summary>
/// Đồng hồ điều khiển được trong test. Mặc định 07:30 — đầu buổi sáng: check-in hợp lệ và mọi người check-in ngay
/// đều "đến trước giờ dự kiến" nên hàng đợi bác sĩ xếp đúng theo số đặt lịch.
/// </summary>
public class FakeClock : IClock
{
    public DateTime Now { get; set; } = new(2026, 9, 15, 7, 30, 0);
}

/// <summary>Ghi lại sự kiện realtime thay vì gửi qua SignalR.</summary>
public class FakeNotifier : IRealtimeNotifier
{
    public List<int> QueueChangedDoctors { get; } = [];
    public List<(int patientId, object payload)> VisitChanges { get; } = [];
    public List<(int patientId, object payload)> Notifications { get; } = [];
    public List<(int patientId, object payload)> BookingQueueChanges { get; } = [];
    public List<string> ClsQueueChangedGroups { get; } = [];
    public Task QueueChanged(int doctorId) { QueueChangedDoctors.Add(doctorId); return Task.CompletedTask; }
    public Task VisitChanged(int patientId, object payload) { VisitChanges.Add((patientId, payload)); return Task.CompletedTask; }
    public Task NotifyPatient(int patientId, object notification) { Notifications.Add((patientId, notification)); return Task.CompletedTask; }
    public Task BookingQueueChanged(int patientId, object payload) { lock (BookingQueueChanges) BookingQueueChanges.Add((patientId, payload)); return Task.CompletedTask; }
    public Task ClsQueueChanged(string group) { lock (ClsQueueChangedGroups) ClsQueueChangedGroups.Add(group); return Task.CompletedTask; }
    public List<object> CallAnnouncements { get; } = [];
    public Task CallAnnounced(object payload) { lock (CallAnnouncements) CallAnnouncements.Add(payload); return Task.CompletedTask; }
}

/// <summary>CurrentUser giả lập từ claims (kiểm tra phân quyền trong service không cần HTTP).</summary>
public static class FakeUser
{
    public static CurrentUser Patient(int patientId, int userId = 0) => Build(UserRole.Patient, userId, (ClaimNames.PatientId, patientId.ToString()));
    public static CurrentUser Doctor(int doctorId, int userId = 0) => Build(UserRole.Doctor, userId, (ClaimNames.DoctorId, doctorId.ToString()));
    public static CurrentUser ClsTech(int userId) => Build(UserRole.ClsTech, userId);

    private static CurrentUser Build(UserRole role, int userId, params (string type, string value)[] extra)
    {
        var claims = new List<System.Security.Claims.Claim>
        {
            new(ClaimNames.UserId, userId.ToString()),
            new(System.Security.Claims.ClaimTypes.Role, role.ToString()),
        };
        claims.AddRange(extra.Select(e => new System.Security.Claims.Claim(e.type, e.value)));
        var ctx = new Microsoft.AspNetCore.Http.DefaultHttpContext
        {
            User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(claims, "test")),
        };
        return new CurrentUser(new Microsoft.AspNetCore.Http.HttpContextAccessor { HttpContext = ctx });
    }
}

/// <summary>
/// Một CSDL SQL Server thật cho cả bộ test (ClinicQueue_Test), tạo lại từ đầu mỗi lần chạy.
/// Dùng DB thật vì các ca đồng thời (TV-01/02/03) phụ thuộc vào transaction + unique index của SQL Server.
/// </summary>
public class DbFixture : IDisposable
{
    // CI (GitHub Actions) chạy SQL Server trong container → truyền chuỗi kết nối qua biến môi trường TEST_DB
    public static readonly string ConnectionString = Environment.GetEnvironmentVariable("TEST_DB") is { Length: > 0 } cs ? cs
        : "Server=localhost\\SQLEXPRESS01;Database=ClinicQueue_Test;Trusted_Connection=True;TrustServerCertificate=True";

    public DbFixture()
    {
        using var db = CreateContext();
        db.Database.EnsureDeleted();
        db.Database.Migrate();
        foreach (var (k, v) in SettingKeys.Defaults) db.SystemSettings.Add(new SystemSetting { Key = k, Value = v });
        db.SaveChanges();
    }

    public static ClinicDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ClinicDbContext>().UseSqlServer(ConnectionString).Options);

    public void Dispose() { }
}

[CollectionDefinition("db")]
public class DbCollection : ICollectionFixture<DbFixture> { }

/// <summary>Tiện ích tạo dữ liệu + service cho từng test. Mỗi test tự tạo dữ liệu riêng (SĐT/tên khác nhau) để chạy song song được.</summary>
public static class T
{
    private static int _seq = 1000;
    public static string NextPhone() => "09" + Interlocked.Increment(ref _seq).ToString("D8");

    public static ClinicOptions Options() => new()
    {
        Sessions = new()
        {
            ["Morning"] = new() { Start = "07:30", End = "11:30" },
            ["Afternoon"] = new() { Start = "13:30", End = "17:00" },
        },
        UploadDir = Path.Combine(Path.GetTempPath(), "clinic-test-uploads"),
    };

    public static SessionTime SessionTime(FakeClock clock) => new(Microsoft.Extensions.Options.Options.Create(Options()), clock);

    public static async Task<Specialty> Specialty(ClinicDbContext db, string? name = null)
    {
        var s = new Specialty { Name = name ?? "Khoa " + Guid.NewGuid().ToString("N")[..8] };
        db.Specialties.Add(s);
        await db.SaveChangesAsync();
        return s;
    }

    public static async Task<Doctor> Doctor(ClinicDbContext db, Specialty spec, DateOnly date, Session session, bool withAccount = false)
    {
        var d = new Doctor { Code = "T" + Guid.NewGuid().ToString("N")[..6], FullName = "BS Test", Specialty = spec };
        if (withAccount) d.User = new User { Phone = NextPhone(), FullName = d.FullName, Role = UserRole.Doctor, PasswordHash = AuthService.HashPassword("x") };
        d.Shifts.Add(new Shift { Date = date, Session = session });
        db.Doctors.Add(d);
        await db.SaveChangesAsync();
        return d;
    }

    public static async Task<Patient> Patient(ClinicDbContext db, string? name = null)
    {
        var u = new User { Phone = NextPhone(), FullName = name ?? "BN Test", Role = UserRole.Patient, PasswordHash = AuthService.HashPassword("123456") };
        u.Patient = new Patient { FullName = u.FullName };
        db.Users.Add(u);
        await db.SaveChangesAsync();
        return u.Patient;
    }

    /// <summary>Tài khoản kỹ thuật viên CLS thuộc nhóm phòng <paramref name="group"/> (null = chưa gán nhóm).</summary>
    public static async Task<User> ClsTech(ClinicDbContext db, string? group)
    {
        var u = new User { Phone = NextPhone(), FullName = "KTV Test", Role = UserRole.ClsTech, ClsGroup = group, PasswordHash = AuthService.HashPassword("x") };
        db.Users.Add(u);
        await db.SaveChangesAsync();
        return u;
    }

    /// <summary>Dịch vụ CLS với mã ngẫu nhiên trong nhóm <paramref name="group"/>.</summary>
    public static async Task<ClsService> ClsService(ClinicDbContext db, string group, string name = "Dịch vụ CLS")
    {
        var svc = new ClsService { Code = "T" + Guid.NewGuid().ToString("N")[..6], Name = name, Group = group, Place = "Tầng 1" };
        db.ClsServices.Add(svc);
        await db.SaveChangesAsync();
        return svc;
    }

    public static async Task<SessionQuota> Quota(ClinicDbContext db, Specialty spec, DateOnly date, Session session, int max)
    {
        var q = new SessionQuota { Specialty = spec, Date = date, Session = session, MaxBookings = max };
        db.SessionQuotas.Add(q);
        await db.SaveChangesAsync();
        return q;
    }
}
