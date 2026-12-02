using System.ComponentModel.DataAnnotations;
using Clinic.Api.Models;

namespace Clinic.Api.Dtos;

// ---------- QT-01: Tài khoản nhân viên ----------
public record StaffAccountDto(int Id, string Phone, string FullName, UserRole Role, bool IsActive, int? DoctorId, string? DoctorCode, string? SpecialtyName, DateTime CreatedAt,
    /// <summary>Nhóm phòng CLS của kỹ thuật viên (Role = ClsTech).</summary>
    string? ClsGroup = null);

public record CreateStaffAccountRequest(
    [Required, RegularExpression(@"^0\d{9}$", ErrorMessage = "Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0")] string Phone,
    [Required, MaxLength(120, ErrorMessage = "Họ tên tối đa 120 ký tự")] string FullName,
    [Required] UserRole Role,
    /// <summary>Bắt buộc khi Role = Doctor: hồ sơ bác sĩ được liên kết.</summary>
    int? DoctorId,
    // Không có mật khẩu mặc định: quản trị viên đặt mật khẩu riêng cho từng tài khoản
    [Required(ErrorMessage = "Nhập mật khẩu ban đầu"), MinLength(8, ErrorMessage = "Mật khẩu tối thiểu 8 ký tự")] string Password,
    /// <summary>Bắt buộc khi Role = ClsTech: nhóm phòng CLS phụ trách (trùng nhóm của danh mục dịch vụ CLS).</summary>
    [MaxLength(60)] string? ClsGroup = null);

public record UpdateStaffAccountRequest(
    [Required, RegularExpression(@"^0\d{9}$", ErrorMessage = "Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0")] string Phone,
    [Required, MaxLength(120)] string FullName,
    int? DoctorId,
    [MinLength(8, ErrorMessage = "Mật khẩu tối thiểu 8 ký tự")] string? NewPassword,
    [MaxLength(60)] string? ClsGroup = null);

// ---------- QT-02: Chuyên khoa ----------
public record SpecialtyDto(int Id, string Name, string? Description, bool IsActive, int ActiveDoctorCount);
public record SaveSpecialtyRequest([Required, MaxLength(100)] string Name, [MaxLength(300)] string? Description, bool IsActive = true);

// ---------- QT-02: Bác sĩ ----------
public record DoctorDto(int Id, string Code, string FullName, string? Title, int SpecialtyId, string SpecialtyName, bool IsActive, int? UserId, string? Phone, string? Room);
public record SaveDoctorRequest([Required, MaxLength(120)] string FullName, [MaxLength(60)] string? Title, [Required] int SpecialtyId, bool IsActive = true, [MaxLength(60)] string? Room = null);

// ---------- Dịch vụ CLS ----------
public record ClsServiceDto(int Id, string Code, string Name, string Group, string? Place, bool IsActive);
public record SaveClsServiceRequest([Required, MaxLength(10)] string Code, [Required, MaxLength(150)] string Name, [Required, MaxLength(60)] string Group, [MaxLength(150)] string? Place, bool IsActive = true);

// ---------- QT-02: Lịch trực & ngưỡng ----------
/// <summary>Một ô trong lưới lịch trực: chuyên khoa × ngày × buổi.</summary>
public record ShiftCellDto(int SpecialtyId, DateOnly Date, Session Session, List<ShiftDoctorDto> Doctors, int? MaxBookings, int BookedCount);
public record ShiftDoctorDto(int DoctorId, string Code, string FullName, bool IsOnLeave);
public record SaveShiftCellRequest(
    [Required] int SpecialtyId, [Required] DateOnly Date, [Required] Session Session,
    [Required] List<int> DoctorIds,
    [Range(1, 499, ErrorMessage = "Ngưỡng phải từ 1 đến 499 (số từ 501 dành cho lịch chưa xác định khoa)")] int MaxBookings);
