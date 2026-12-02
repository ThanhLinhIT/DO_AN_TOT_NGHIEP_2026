using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace Clinic.Api.Services;

/// <summary>BN-01, TN-01, BS-01: đăng ký bệnh nhân, đăng nhập theo vai trò, cấp JWT.</summary>
public class AuthService(ClinicDbContext db, IOptions<JwtOptions> jwt, IClock clock)
{
    private static readonly PasswordHasher<User> Hasher = new();
    private readonly JwtOptions _jwt = jwt.Value;

    // Hash giả để so mật khẩu khi không tìm thấy tài khoản: thời gian phản hồi như nhau,
    // không dò được số điện thoại nào đã đăng ký qua tốc độ trả lời
    private static readonly string DummyHash = Hasher.HashPassword(null!, Guid.NewGuid().ToString());

    public static string HashPassword(string password) => Hasher.HashPassword(null!, password);

    public static string NormalizePhone(string phone) => new(phone.Where(char.IsDigit).ToArray());

    /// <summary>FR-BN-01: đăng ký bằng SĐT chưa tồn tại, đăng nhập được ngay.</summary>
    public async Task<AuthResponse> RegisterPatient(RegisterRequest req)
    {
        var phone = NormalizePhone(req.Phone);
        if (await db.Users.AnyAsync(u => u.Phone == phone))
            throw new AppException(ErrorCode.PhoneExists,
                "Số điện thoại đã được đăng ký, vui lòng đăng nhập. Nếu bạn từng đăng ký khám tại quầy và chưa có mật khẩu, " +
                "vui lòng liên hệ quầy tiếp nhận để được cấp mật khẩu (mang theo CCCD)");

        var user = new User { Phone = phone, FullName = req.FullName?.Trim() ?? "", Role = UserRole.Patient, PasswordHash = HashPassword(req.Password), CreatedAt = clock.Now };
        user.Patient = new Patient { FullName = user.FullName };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return IssueToken(user, null);
    }

    /// <summary>FR-BN-02 / FR-TN-01 / FR-BS-01: xác thực SĐT + mật khẩu; tài khoản khóa bị từ chối (FR-QT-01).</summary>
    public async Task<AuthResponse> Login(LoginRequest req)
    {
        var phone = NormalizePhone(req.Phone);
        var user = await db.Users.Include(u => u.Patient).Include(u => u.Doctor).ThenInclude(d => d!.Specialty)
            .FirstOrDefaultAsync(u => u.Phone == phone);
        var passwordOk = Hasher.VerifyHashedPassword(user!, user?.PasswordHash ?? DummyHash, req.Password) != PasswordVerificationResult.Failed;
        if (user == null || !passwordOk)
            throw new AppException(ErrorCode.InvalidCredentials, "Số điện thoại hoặc mật khẩu không đúng");
        if (!user.IsActive)
            throw new AppException(ErrorCode.AccountLocked, "Tài khoản đã bị khóa, vui lòng liên hệ quản trị viên", 403);
        return IssueToken(user, user.Doctor?.Specialty?.Name);
    }

    /// <summary>Đổi mật khẩu: phải đúng mật khẩu hiện tại; bệnh nhân theo <see cref="PasswordRule"/>, nhân viên tối thiểu 8 ký tự.</summary>
    public async Task ChangePassword(int userId, ChangePasswordRequest req)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId) ?? throw AppException.NotFound("tài khoản");
        if (Hasher.VerifyHashedPassword(user, user.PasswordHash, req.CurrentPassword) == PasswordVerificationResult.Failed)
            throw new AppException(ErrorCode.WrongPassword, "Mật khẩu hiện tại không đúng");
        if (req.NewPassword == req.CurrentPassword)
            throw new AppException(ErrorCode.WeakPassword, "Mật khẩu mới phải khác mật khẩu hiện tại");
        var valid = user.Role == UserRole.Patient
            ? System.Text.RegularExpressions.Regex.IsMatch(req.NewPassword, PasswordRule.Pattern)
            : req.NewPassword.Length >= 8;
        if (!valid)
            throw new AppException(ErrorCode.WeakPassword,
                user.Role == UserRole.Patient ? PasswordRule.Message : "Mật khẩu mới phải có ít nhất 8 ký tự");
        user.PasswordHash = HashPassword(req.NewPassword);
        await db.SaveChangesAsync();
    }

    public async Task<MeResponse> Me(int userId)
    {
        var user = await db.Users.Include(u => u.Patient).Include(u => u.Doctor).ThenInclude(d => d!.Specialty)
            .FirstOrDefaultAsync(u => u.Id == userId) ?? throw AppException.NotFound("tài khoản");
        return ToMe(user, user.Doctor?.Specialty?.Name);
    }

    private AuthResponse IssueToken(User user, string? specialtyName)
    {
        var claims = new List<Claim>
        {
            new(ClaimNames.UserId, user.Id.ToString()),
            new(ClaimTypes.Name, user.FullName),
            new(ClaimTypes.Role, user.Role.ToString()),
        };
        if (user.Patient != null) claims.Add(new Claim(ClaimNames.PatientId, user.Patient.Id.ToString()));
        if (user.Doctor != null) claims.Add(new Claim(ClaimNames.DoctorId, user.Doctor.Id.ToString()));

        var expires = DateTime.UtcNow.AddHours(_jwt.ExpireHours);
        var creds = new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_jwt.Key)), SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(_jwt.Issuer, _jwt.Audience, claims, expires: expires, signingCredentials: creds);
        return new AuthResponse(new JwtSecurityTokenHandler().WriteToken(token), expires, ToMe(user, specialtyName));
    }

    private static MeResponse ToMe(User u, string? specialtyName)
        => new(u.Id, u.Phone, u.FullName, u.Role, u.Patient?.Id, u.Doctor?.Id, specialtyName, u.ClsGroup);
}
