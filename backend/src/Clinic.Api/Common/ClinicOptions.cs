using Clinic.Api.Models;
using Microsoft.Extensions.Options;

namespace Clinic.Api.Common;

/// <summary>Cấu hình mục "Clinic" trong appsettings.json.</summary>
public class ClinicOptions
{
    public const string SectionName = "Clinic";

    /// <summary>Tên cơ sở in trên phiếu số thứ tự, phiếu khám.</summary>
    public string Name { get; set; } = "Phòng khám đa khoa";
    public Dictionary<string, SessionWindow> Sessions { get; set; } = new();
    /// <summary>
    /// Thư mục file KQ CLS của phiên bản cũ (lưu trên đĩa). File mới lưu trong CSDL; thư mục này chỉ được đọc
    /// lúc khởi động để chuyển file cũ vào CSDL (LegacyFileImporter).
    /// </summary>
    public string UploadDir { get; set; } = "App_Data/uploads";
    /// <summary>Tạo dữ liệu demo (mật khẩu công khai). Mặc định tắt; chỉ bật trong appsettings.Development / appsettings.json.</summary>
    public bool SeedDemoData { get; set; }
    /// <summary>Tài khoản quản trị đầu tiên khi triển khai thật (không seed demo).</summary>
    public InitialAdminOptions? InitialAdmin { get; set; }
    /// <summary>Giả lập thời điểm hiện tại khi demo (ví dụ "2026-09-15T08:00"). null = giờ thật.</summary>
    public DateTime? DemoNow { get; set; }
    public string[] Cors { get; set; } = [];

    public class InitialAdminOptions
    {
        public string Phone { get; set; } = "";
        public string FullName { get; set; } = "Quản trị viên";
        public string Password { get; set; } = "";
    }

    public class SessionWindow
    {
        public string Start { get; set; } = "07:30";
        public string End { get; set; } = "11:30";
    }
}

/// <summary>Cấu hình mục "Jwt".</summary>
public class JwtOptions
{
    public const string SectionName = "Jwt";
    public string Issuer { get; set; } = "";
    public string Audience { get; set; } = "";
    public string Key { get; set; } = "";
    public int ExpireHours { get; set; } = 12;
}

/// <summary>
/// Nguồn thời gian duy nhất của hệ thống (giờ địa phương). Có thể cố định qua Clinic:DemoNow để demo ngoài giờ,
/// và test có thể thay bằng implementation riêng.
/// </summary>
public interface IClock
{
    DateTime Now { get; }
    DateOnly Today => DateOnly.FromDateTime(Now);
}

public class SystemClock(IOptions<ClinicOptions> options) : IClock
{
    // Nếu DemoNow được đặt: giữ phần ngày/giờ demo nhưng vẫn chạy tiếp theo thời gian thật kể từ lúc khởi động
    private readonly TimeSpan _offset = options.Value.DemoNow is { } d ? d - DateTime.Now : TimeSpan.Zero;
    // Kind = Unspecified để JSON không kèm "+07:00" — đồng nhất với giá trị đọc lại từ SQL Server (datetime2 không có múi giờ)
    public DateTime Now => DateTime.SpecifyKind(DateTime.Now + _offset, DateTimeKind.Unspecified);
}

/// <summary>Tiện ích về buổi khám: buổi hiện tại, giờ bắt đầu/kết thúc, buổi đã qua chưa (BR-03, BR-04).</summary>
public class SessionTime(IOptions<ClinicOptions> options, IClock clock)
{
    private readonly ClinicOptions _opt = options.Value;

    public (TimeOnly Start, TimeOnly End) Window(Session s)
    {
        var w = _opt.Sessions[s.ToString()];
        return (TimeOnly.Parse(w.Start), TimeOnly.Parse(w.End));
    }

    public string Label(Session s) => s == Session.Morning ? "Sáng" : "Chiều";

    /// <summary>Ví dụ "Sáng · 07:30 – 11:30".</summary>
    public string LabelWithTime(Session s)
    {
        var (start, end) = Window(s);
        return $"{Label(s)} · {start.ToString("HH:mm")} – {end.ToString("HH:mm")}";
    }

    /// <summary>Buổi đang diễn ra tại thời điểm hiện tại. Trước giờ bắt đầu buổi sáng / giữa trưa / sau giờ chiều → null.</summary>
    public Session? CurrentSession()
    {
        var t = TimeOnly.FromDateTime(clock.Now);
        foreach (var s in new[] { Session.Morning, Session.Afternoon })
        {
            var (start, end) = Window(s);
            if (t >= start && t < end) return s;
        }
        return null;
    }

    /// <summary>Buổi đã kết thúc (đã qua giờ End) hay chưa.</summary>
    public bool HasEnded(DateOnly date, Session s)
    {
        var (_, end) = Window(s);
        return date.ToDateTime(end) <= clock.Now;
    }

    public DateTime StartOf(DateOnly date, Session s) => date.ToDateTime(Window(s).Start);
    public DateTime EndOf(DateOnly date, Session s) => date.ToDateTime(Window(s).End);
}
