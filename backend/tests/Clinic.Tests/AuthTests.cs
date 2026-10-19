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

    [Fact] // App bệnh nhân: đăng ký chỉ với SĐT + mật khẩu, họ tên khai ở bước hồ sơ
    public async Task Register_without_full_name_ok()
    {
        using var db = DbFixture.CreateContext();
        var svc = Service(db);
        var res = await svc.RegisterPatient(new RegisterRequest(T.NextPhone(), "123456"));
        Assert.Equal("", res.User.FullName);
        Assert.NotNull(res.User.PatientId);
    }

    [Fact] // Đổi mật khẩu: sai mật khẩu cũ / mật khẩu yếu bị từ chối; đổi xong đăng nhập bằng mật khẩu mới
    public async Task Change_password_validates_and_takes_effect()
    {
        using var db = DbFixture.CreateContext();
        var svc = Service(db);
        var phone = T.NextPhone();
        var res = await svc.RegisterPatient(new RegisterRequest(phone, "Abc@12"));

        var wrong = await Assert.ThrowsAsync<AppException>(() => svc.ChangePassword(res.User.UserId, new ChangePasswordRequest("sai", "Moi@123")));
        Assert.Equal(ErrorCode.WrongPassword, wrong.Code);
        var weak = await Assert.ThrowsAsync<AppException>(() => svc.ChangePassword(res.User.UserId, new ChangePasswordRequest("Abc@12", "abcdef")));
        Assert.Equal(ErrorCode.WeakPassword, weak.Code);

        await svc.ChangePassword(res.User.UserId, new ChangePasswordRequest("Abc@12", "Moi@123"));
        Assert.False(string.IsNullOrEmpty((await svc.Login(new LoginRequest(phone, "Moi@123"))).Token));
        var old = await Assert.ThrowsAsync<AppException>(() => svc.Login(new LoginRequest(phone, "Abc@12")));
        Assert.Equal(ErrorCode.InvalidCredentials, old.Code);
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

    [Fact] // Đăng nhập bằng SĐT chưa đăng ký → cùng mã lỗi với sai mật khẩu (không lộ SĐT nào đã có tài khoản)
    public async Task Unknown_phone_same_error_as_wrong_password()
    {
        using var db = DbFixture.CreateContext();
        var ex = await Assert.ThrowsAsync<AppException>(() => Service(db).Login(new LoginRequest(T.NextPhone(), "bat-ky")));
        Assert.Equal(ErrorCode.InvalidCredentials, ex.Code);
    }

    [Theory] // Triển khai thật: khóa JWT mẫu hoặc quá ngắn → dừng khởi động
    [InlineData("Production", "doi-khoa-nay-truoc-khi-trien-khai-that-32-ky-tu-tro-len", false)]
    [InlineData("Production", "ngan", false)]
    [InlineData("Production", "khoa-ngau-nhien-du-dai-cho-hmac-sha256-0123456789", true)]
    [InlineData("Development", "doi-khoa-nay-truoc-khi-trien-khai-that-32-ky-tu-tro-len", true)]
    public void Jwt_key_validated_at_startup(string environment, string key, bool ok)
    {
        var env = new Microsoft.Extensions.Hosting.Internal.HostingEnvironment { EnvironmentName = environment };
        var act = () => SecuritySetup.ValidateJwtKey(new JwtOptions { Key = key }, env);
        if (ok) act();
        else Assert.Throws<InvalidOperationException>(act);
    }
}
