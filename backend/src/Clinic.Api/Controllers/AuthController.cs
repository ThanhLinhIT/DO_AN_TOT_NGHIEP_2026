using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Clinic.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(AuthService auth, CurrentUser me) : ControllerBase
{
    /// <summary>Đăng nhập cho mọi vai trò (BN-01, TN-01, BS-01, QT).</summary>
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(SecuritySetup.AuthRateLimit)]
    public Task<AuthResponse> Login(LoginRequest req) => auth.Login(req);

    /// <summary>Đăng ký tài khoản bệnh nhân (BN-01).</summary>
    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting(SecuritySetup.AuthRateLimit)]
    public Task<AuthResponse> Register(RegisterRequest req) => auth.RegisterPatient(req);

    /// <summary>Đổi mật khẩu của tài khoản đang đăng nhập (app bệnh nhân, web nhân viên).</summary>
    [HttpPost("change-password")]
    [Authorize]
    [EnableRateLimiting(SecuritySetup.AuthRateLimit)]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest req)
    {
        await auth.ChangePassword(me.UserId, req);
        return NoContent();
    }

    [HttpGet("me")]
    [Authorize]
    public Task<MeResponse> Me() => auth.Me(me.UserId);
}
