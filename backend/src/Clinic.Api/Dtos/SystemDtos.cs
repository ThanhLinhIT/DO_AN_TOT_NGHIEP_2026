using Clinic.Api.Models;

namespace Clinic.Api.Dtos;

/// <summary>Khung giờ một buổi khám theo cấu hình (Clinic:Sessions).</summary>
public record SessionWindowDto(Session Session, string Label, string Start, string End);

/// <summary>
/// Giờ máy chủ (đã tính Clinic:DemoNow) và khung buổi khám — web tính "đã qua giờ hẹn", "đã chờ", buổi hiện tại theo nguồn này
/// thay vì giờ máy trạm, nên khớp với quy tắc check-in / gọi số ở máy chủ.
/// </summary>
public record ClockDto(DateTime Now, DateOnly Today, Session? CurrentSession, List<SessionWindowDto> Sessions, string ClinicName);
