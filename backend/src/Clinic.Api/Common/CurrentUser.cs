using System.Security.Claims;
using Clinic.Api.Models;

namespace Clinic.Api.Common;

/// <summary>Tên claim tự định nghĩa trong JWT.</summary>
public static class ClaimNames
{
    public const string UserId = "uid";
    public const string PatientId = "pid";
    public const string DoctorId = "did";
}

/// <summary>
/// Đọc thông tin người dùng hiện tại từ JWT. Mọi service phía bệnh nhân phải lọc theo <see cref="PatientId"/>
/// và phía bác sĩ theo <see cref="DoctorId"/> (BR-13).
/// </summary>
public class CurrentUser(IHttpContextAccessor accessor)
{
    private ClaimsPrincipal? Principal => accessor.HttpContext?.User;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated == true;
    public int UserId => int.Parse(Principal?.FindFirstValue(ClaimNames.UserId) ?? "0");
    public UserRole Role => Enum.TryParse<UserRole>(Principal?.FindFirstValue(ClaimTypes.Role), out var r) ? r : default;
    public int? PatientId => int.TryParse(Principal?.FindFirstValue(ClaimNames.PatientId), out var v) ? v : null;
    public int? DoctorId => int.TryParse(Principal?.FindFirstValue(ClaimNames.DoctorId), out var v) ? v : null;

    /// <summary>PatientId bắt buộc — dùng trong API dành cho bệnh nhân.</summary>
    public int RequirePatientId() => PatientId ?? throw AppException.Forbidden("Tài khoản không phải bệnh nhân");
    /// <summary>DoctorId bắt buộc — dùng trong API dành cho bác sĩ.</summary>
    public int RequireDoctorId() => DoctorId ?? throw AppException.Forbidden("Tài khoản chưa liên kết hồ sơ bác sĩ");
}
