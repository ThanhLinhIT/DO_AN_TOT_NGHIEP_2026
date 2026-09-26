using System.ComponentModel.DataAnnotations;
using Clinic.Api.Models;

namespace Clinic.Api.Dtos;

public record LoginRequest(
    [Required(ErrorMessage = "Nhập số điện thoại")] string Phone,
    [Required(ErrorMessage = "Nhập mật khẩu")] string Password);

public record RegisterRequest(
    [Required, RegularExpression(@"^0\d{9}$", ErrorMessage = "Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0")] string Phone,
    [Required, MinLength(6, ErrorMessage = "Mật khẩu tối thiểu 6 ký tự")] string Password,
    [Required, MaxLength(120)] string FullName);

public record AuthResponse(string Token, DateTime ExpiresAt, MeResponse User);

public record MeResponse(int UserId, string Phone, string FullName, UserRole Role, int? PatientId, int? DoctorId, string? SpecialtyName);
