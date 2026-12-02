using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;
using Clinic.Api.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace Clinic.Api.Common;

/// <summary>
/// Các thiết lập bảo mật dùng khi triển khai thật: kiểm tra khóa JWT, chặn tài khoản đã khóa ngay lập tức,
/// giới hạn tần suất đăng nhập, header bảo mật.
/// </summary>
public static class SecuritySetup
{
    /// <summary>Tên policy giới hạn tần suất cho đăng nhập / đăng ký.</summary>
    public const string AuthRateLimit = "auth";

    // Khóa mẫu trong appsettings.json — chỉ dùng khi phát triển
    private const string SampleJwtKey = "doi-khoa-nay-truoc-khi-trien-khai-that-32-ky-tu-tro-len";
    private static readonly TimeSpan ActiveCacheTtl = TimeSpan.FromSeconds(30);

    /// <summary>
    /// Khóa ký JWT phải đủ dài (HMAC-SHA256 cần ≥ 32 byte) và không phải khóa mẫu khi chạy ngoài môi trường Development.
    /// Đặt khóa thật qua biến môi trường Jwt__Key, không ghi vào appsettings.json.
    /// </summary>
    public static void ValidateJwtKey(JwtOptions jwt, IHostEnvironment env)
    {
        if (Encoding.UTF8.GetByteCount(jwt.Key) < 32)
            throw new InvalidOperationException("Jwt:Key phải dài tối thiểu 32 byte — đặt qua biến môi trường Jwt__Key.");
        if (!env.IsDevelopment() && jwt.Key == SampleJwtKey)
            throw new InvalidOperationException("Jwt:Key đang là khóa mẫu. Đặt khóa ngẫu nhiên qua biến môi trường Jwt__Key trước khi triển khai.");
    }

    public static string ActiveCacheKey(int userId) => $"user-active:{userId}";

    /// <summary>
    /// Sự kiện OnTokenValidated: token còn hạn nhưng tài khoản đã bị khóa thì từ chối.
    /// Kết quả được nhớ 30 giây để không truy vấn DB ở mọi request; khóa/mở khóa xóa bộ nhớ đệm ngay (StaffAccountService).
    /// </summary>
    public static async Task RejectInactiveUser(TokenValidatedContext ctx)
    {
        if (!int.TryParse(ctx.Principal?.FindFirstValue(ClaimNames.UserId), out var userId))
        {
            ctx.Fail("Token không hợp lệ");
            return;
        }
        var services = ctx.HttpContext.RequestServices;
        var cache = services.GetRequiredService<IMemoryCache>();
        var active = await cache.GetOrCreateAsync(ActiveCacheKey(userId), async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = ActiveCacheTtl;
            var db = services.GetRequiredService<ClinicDbContext>();
            return await db.Users.AnyAsync(u => u.Id == userId && u.IsActive);
        });
        if (!active) ctx.Fail("Tài khoản đã bị khóa");
    }

    /// <summary>
    /// Tối đa 20 lần đăng nhập/đăng ký mỗi phút cho mỗi địa chỉ IP — chống dò mật khẩu.
    /// Chỉnh được bằng Clinic:AuthRateLimitPerMinute (môi trường kiểm thử tự động đăng nhập nhiều tài khoản từ một máy).
    /// </summary>
    public static IServiceCollection AddAuthRateLimit(this IServiceCollection services, int permitPerMinute = 20)
        => services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            o.AddPolicy(AuthRateLimit, http => RateLimitPartition.GetFixedWindowLimiter(
                http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = permitPerMinute, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            o.OnRejected = (ctx, token) =>
            {
                ctx.HttpContext.Response.ContentType = "application/json; charset=utf-8";
                return new ValueTask(ctx.HttpContext.Response.WriteAsJsonAsync(
                    new { code = ErrorCode.TooManyRequests, message = "Bạn thử đăng nhập quá nhiều lần. Vui lòng đợi 1 phút rồi thử lại." }, token));
            };
        });

    /// <summary>Header bảo mật cơ bản cho mọi phản hồi của API.</summary>
    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app)
        => app.Use(async (ctx, next) =>
        {
            var h = ctx.Response.Headers;
            h.XContentTypeOptions = "nosniff";       // trình duyệt không tự đoán lại kiểu nội dung
            h.XFrameOptions = "DENY";                // không cho nhúng vào iframe (chống clickjacking)
            h["Referrer-Policy"] = "no-referrer";
            await next();
        });
}
