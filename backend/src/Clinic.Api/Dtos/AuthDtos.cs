using System.ComponentModel.DataAnnotations;
using Clinic.Api.Models;

namespace Clinic.Api.Dtos;

public record LoginRequest(
    [Required(ErrorMessage = "Nhập số điện thoại")] string Phone,
    [Required(ErrorMessage = "Nhập mật khẩu")] string Password);

public record RegisterRequest(
    [Required, RegularExpression(@"^0\d{9}$", ErrorMessage = "Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0")] string Phone,
    [Required, RegularExpression(PasswordRule.Pattern, ErrorMessage = PasswordRule.Message)] string Password,
    /// <summary>Không bắt buộc: app bệnh nhân chỉ gửi SĐT + mật khẩu, họ tên khai ở bước hồ sơ ngay sau đó.</summary>
    [MaxLength(120)] string? FullName = null);

/// <summary>Mật khẩu tài khoản bệnh nhân (giống quy tắc hiển thị trên app):
/// 6–20 ký tự, có chữ hoa, chữ thường, số, ký tự đặc biệt; không khoảng trắng / dấu tiếng Việt.</summary>
public static class PasswordRule
{
    public const string Pattern = @"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])[!-~]{6,20}$";
    public const string Message = "Mật khẩu dài 6–20 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt, không có khoảng trắng hoặc dấu tiếng Việt";
}

/// <summary>Đổi mật khẩu của chính tài khoản đang đăng nhập. Quy tắc mật khẩu mới kiểm theo vai trò trong AuthService.</summary>
public record ChangePasswordRequest(
    [Required(ErrorMessage = "Nhập mật khẩu hiện tại")] string CurrentPassword,
    [Required(ErrorMessage = "Nhập mật khẩu mới"), MaxLength(100)] string NewPassword);

public record AuthResponse(string Token, DateTime ExpiresAt, MeResponse User);

public record MeResponse(int UserId, string Phone, string FullName, UserRole Role, int? PatientId, int? DoctorId, string? SpecialtyName, string? ClsGroup = null);
