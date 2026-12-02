using System.ComponentModel.DataAnnotations;
using Clinic.Api.Models;

namespace Clinic.Api.Dtos;

/// <summary>Tình trạng nhận đặt lịch của một buổi (UI-01).</summary>
public enum SlotAvailability { Open, Full, NoShift, Past }

/// <param name="Time">Khung giờ của buổi theo cấu hình, ví dụ "07:30 – 11:30".</param>
public record SlotDto(DateOnly Date, Session Session, SlotAvailability Status, int? MaxBookings, int Booked, int Remaining, string Time);

/// <param name="SpecialtyId">null = "Chưa xác định khoa" — khi đó bắt buộc <paramref name="SymptomNote"/>.</param>
public record BookRequest(int? SpecialtyId, [Required] DateOnly Date, [Required] Session Session,
    [MaxLength(500, ErrorMessage = "Mô tả triệu chứng tối đa 500 ký tự")] string? SymptomNote = null);

public record AppointmentDto(
    int Id, string Code, int? SpecialtyId, string SpecialtyName, DateOnly Date, Session Session, string SessionTime,
    AppointmentStatus Status, string? QrToken, DateTime CreatedAt, DateTime? CheckedInAt,
    /// <summary>Có sau khi check-in: số thứ tự và bác sĩ được phân.</summary>
    int? VisitId, int? QueueNumber, string? DoctorName, VisitStatus? VisitStatus,
    /// <summary>
    /// Số đặt lịch (giữ đến khi khám); giờ dự kiến (nội bộ, app không hiện trước check-in); giờ nên có mặt tại quầy
    /// (= giờ dự kiến − ArriveBeforeMinutes); check-in sau <c>KeepSlotUntil</c> (= giờ dự kiến + LateGraceMinutes) thì xếp theo giờ check-in.
    /// </summary>
    int BookingNo, DateTime ExpectedAt, DateTime ArriveAt, DateTime KeepSlotUntil, string? SymptomNote,
    /// <summary>Đặt trên ứng dụng hay đăng ký khám tại quầy.</summary>
    AppointmentSource Source = AppointmentSource.App);

/// <summary>
/// Theo dõi hàng đợi đặt lịch (giai đoạn 1) của một lịch hẹn: số của tôi so với tiến độ chuyên khoa trong buổi.
/// </summary>
/// <param name="NowServingNo">Số vừa được gọi gần nhất trong chuyên khoa-buổi (null = chưa gọi ai).</param>
/// <param name="AheadNotDone">Số người có số nhỏ hơn mà chưa khám xong (đã đặt chưa đến + đã check-in đang chờ/đã gọi/đang khám/chờ CLS).</param>
/// <param name="AheadCheckedIn">Trong số đó, bao nhiêu người đã có mặt.</param>
/// <param name="EstimatedCallAt">Ước lượng giờ được gọi theo tiến độ thực tế (không sớm hơn giờ dự kiến).</param>
public record BookingProgressDto(
    int AppointmentId, AppointmentStatus Status, int? SpecialtyId, string SpecialtyName, DateOnly Date, Session Session, string SessionTime,
    int BookingNo, DateTime ExpectedAt, DateTime ArriveAt, DateTime KeepSlotUntil, int? NowServingNo, int AheadNotDone, int AheadCheckedIn,
    int DoctorsOnDuty, DateTime EstimatedCallAt, bool IsToday, int? VisitId);
