using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Microsoft.Extensions.Options;

namespace Clinic.Tests;

[Collection("db")]
public class AuthTests
{
    private static AuthService Service(Clinic.Api.Data.ClinicDbContext db)
        => new(db, Options.Create(new JwtOptions { Issuer = "t", Audience = "t", Key = new string('k', 40), ExpireHours = 1 }), new FakeClock());

    [Fact] // FR-BN-01
    public async Task Register_then_login_ok_and_duplicate_phone_rejected()
    {
        using var db = DbFixture.CreateContext();
        var svc = Service(db);
        var phone = T.NextPhone();

        var res = await svc.RegisterPatient(new RegisterRequest(phone, "123456", "Nguyễn Văn A"));
        Assert.Equal(Clinic.Api.Models.UserRole.Patient, res.User.Role);
        Assert.NotNull(res.User.PatientId);

        var login = await svc.Login(new LoginRequest(phone, "123456"));
        Assert.False(string.IsNullOrEmpty(login.Token));

        var ex = await Assert.ThrowsAsync<AppException>(() => svc.RegisterPatient(new RegisterRequest(phone, "123456", "B")));
        Assert.Equal(ErrorCode.PhoneExists, ex.Code);
    }

    [Fact] // FR-BN-02
    public async Task Wrong_password_rejected()
    {
        using var db = DbFixture.CreateContext();
        var svc = Service(db);
        var phone = T.NextPhone();
        await svc.RegisterPatient(new RegisterRequest(phone, "123456", "A"));
        var ex = await Assert.ThrowsAsync<AppException>(() => svc.Login(new LoginRequest(phone, "sai-mat-khau")));
        Assert.Equal(ErrorCode.InvalidCredentials, ex.Code);
    }

    [Fact] // FR-QT-01: tài khoản khóa không đăng nhập được dù đúng mật khẩu
    public async Task Locked_account_rejected()
    {
        using var db = DbFixture.CreateContext();
        var svc = Service(db);
        var phone = T.NextPhone();
        await svc.RegisterPatient(new RegisterRequest(phone, "123456", "A"));
        var user = db.Users.Single(u => u.Phone == phone);
        user.IsActive = false;
        await db.SaveChangesAsync();

        var ex = await Assert.ThrowsAsync<AppException>(() => svc.Login(new LoginRequest(phone, "123456")));
        Assert.Equal(ErrorCode.AccountLocked, ex.Code);
    }
}
