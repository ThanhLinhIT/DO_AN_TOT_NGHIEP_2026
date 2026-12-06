using System.ComponentModel.DataAnnotations;
using Clinic.Api.Models;

namespace Clinic.Api.Dtos;

// ---------- TN-02: Check-in ----------
/// <summary>Quét QR gửi <c>Token</c>; nhập tay gửi <c>Code</c> (LH…). Chỉ cần một trong hai.</summary>
public record CheckinRequest(string? Token, string? Code);

/// <summary>Khoa để lễ tân chọn khi phân / đổi khoa: số bác sĩ đang trực và số lịch đã đặt / hạn mức của buổi hiện tại.</summary>
public record ReceptionSpecialtyDto(int Id, string Name, int DoctorsOnDuty, int Booked, int? MaxBookings);

/// <summary>"Chọn khoa & check-in" / "Đổi khoa" tại quầy.</summary>
public record CheckinToSpecialtyRequest([Required] int SpecialtyId);

public record CheckinResult(
    int VisitId, int QueueNumber, int DoctorId, string DoctorCode, string DoctorName, string? DoctorTitle, string SpecialtyName,
    string PatientName, int? PatientAge, Gender? PatientGender, string? AllergyNote, string AppointmentCode,
    /// <summary>Giải thích cân bằng tải để nhân viên/ giám khảo thấy quy tắc BR-05.</summary>
    string AssignmentReason,
    int PatientId, string PatientCode,
    /// <summary>Giờ dự kiến của số đặt lịch, mốc ưu tiên được gán (QueuedAt), có đến trễ quá ngưỡng không.</summary>
    DateTime ExpectedAt, DateTime PriorityAt, bool ArrivedLate,
    /// <summary>Khoa do lễ tân chọn / đổi; <c>Warning</c>: nhận vượt hạn mức của khoa.</summary>
    bool AssignedAtCounter, string? Warning,
    /// <summary>Phòng khám của bác sĩ, trạng thái lượt khám, giờ check-in (giờ máy chủ).</summary>
    string? DoctorRoom, VisitStatus Status, DateTime CheckedInAt,
    /// <summary>Lúc đang chờ: số người phía trước trong hàng bác sĩ và giờ khám ước tính (= bây giờ + phía trước × thời gian khám TB).</summary>
    int? Ahead, DateTime? EstimatedAt,
    bool IsPriority, string? PriorityReason,
    /// <summary>Lịch đăng ký khám tại quầy: phiếu in hướng dẫn theo dõi bằng màn hình / loa thay cho ứng dụng.</summary>
    AppointmentSource Source = AppointmentSource.App);

/// <summary>Lịch hẹn "Đã đặt lịch" của buổi hiện tại — tiện bấm nhanh khi demo (UI-04).</summary>
/// <param name="SpecialtyId">null = chưa xác định khoa (lễ tân chọn khoa khi check-in, xem <see cref="SymptomNote"/>).</param>
public record PendingAppointmentDto(int Id, string Code, string PatientName, string? Phone, int? SpecialtyId, string SpecialtyName, DateOnly Date, Session Session,
    int PatientId, string PatientCode, int? PatientAge, Gender? PatientGender, int BookingNo, DateTime ExpectedAt, string? SymptomNote,
    /// <summary>Đã quá giờ hẹn và đã vào khoảng cuối buổi ngừng nhận người đến trễ — check-in sẽ bị từ chối.</summary>
    bool LateClosed,
    /// <summary>Hạn giữ chỗ = giờ hẹn + số phút cho phép trễ; check-in sau mốc này thì xếp theo giờ check-in.</summary>
    DateTime KeepSlotUntil,
    AppointmentSource Source = AppointmentSource.App);

/// <summary>Đánh dấu / bỏ đánh dấu đối tượng ưu tiên. <c>Reason</c> null hoặc rỗng = bỏ ưu tiên.</summary>
public record SetPriorityRequest([MaxLength(100)] string? Reason);

/// <summary>Quầy hủy lịch hộ bệnh nhân (bệnh nhân gọi điện báo không đến).</summary>
public record StaffCancelRequest([Required(ErrorMessage = "Nhập lý do hủy lịch"), MaxLength(300)] string Reason);

// ---------- BS-02: Hàng đợi ----------
public record VisitItemDto(
    int Id, int QueueNumber, VisitStatus Status, int PatientId, string PatientName, int? PatientAge, Gender? PatientGender, string? AllergyNote,
    DateTime CheckedInAt, DateTime QueuedAt, DateTime? CalledAt, DateTime? StartedAt, DateTime? CompletedAt,
    int AbsentCount, bool ReturnedFromCls, bool NearTurnNotified, string? ClsSlipNo, DateTime? ClsOrderedAt,
    List<ClsOrderDto> ClsOrders, int ClsFileCount, bool ArrivedLate, DateTime ExpectedAt,
    /// <summary>Khoa do lễ tân chọn tại quầy (nhãn "Phân khoa tại quầy") và triệu chứng bệnh nhân ghi khi đặt lịch.</summary>
    bool AssignedAtCounter, string? SymptomNote,
    bool IsPriority, string? PriorityReason);

/// <summary>
/// Một chỉ định CLS kèm tình trạng thực hiện: <c>Status</c>, giờ KTV tiếp nhận / trả kết quả, kết quả tóm tắt
/// (hoặc lý do không thực hiện), tên KTV. Các trường thêm có giá trị mặc định để client cũ vẫn đọc được.
/// </summary>
public record ClsOrderDto(int Id, int ClsServiceId, string Code, string Name, string Group, string? Place, string? Note,
    ClsOrderStatus Status = ClsOrderStatus.Pending, DateTime? OrderedAt = null, DateTime? StartedAt = null, DateTime? CompletedAt = null,
    string? ResultNote = null, string? PerformedByName = null);

/// <summary>Snapshot toàn bộ hàng đợi của một bác sĩ trong buổi (client vẽ lại toàn bộ khi nhận QueueChanged).</summary>
public record DoctorQueueDto(
    int DoctorId, string DoctorCode, string DoctorName, string SpecialtyName, DateOnly Date, Session? Session, bool IsOnLeave,
    VisitItemDto? Examining, VisitItemDto? Called, List<VisitItemDto> Waiting, List<VisitItemDto> WaitingCls, List<VisitItemDto> Finished,
    int NearTurnThreshold, int AbsentLimit, string? DoctorRoom = null,
    /// <summary>Buổi đã hết giờ nhưng bác sĩ vẫn đang khám nốt hàng đợi của buổi đó.</summary>
    bool SessionEnded = false,
    /// <summary>Số người đang chờ ở hàng các bác sĩ cùng khoa: hàng của mình trống thì "Gọi số tiếp theo" nhận người đứng đầu trong số này (BR-05b); không tính người quay lại sau cận lâm sàng.</summary>
    int PeersWaiting = 0);

// ---------- QT-02: Chuyển hàng đợi ----------
/// <summary>Hàng đợi một bác sĩ ở màn chuyển hàng đợi; <paramref name="ClsCount"/> = số người đang làm CLS (cũng được chuyển khi bác sĩ nghỉ).</summary>
public record AdminQueueDto(int DoctorId, string DoctorCode, string DoctorName, bool IsOnLeave, bool OnDuty, List<VisitItemDto> Waiting,
    int ExaminingCount, int ClsCount, int DoneCount);
public record TransferResult(int FromDoctorId, int Moved, List<TransferMove> Moves);
public record TransferMove(int VisitId, int QueueNumber, string PatientName, int ToDoctorId, string ToDoctorName);

// ---------- Màn hình gọi số ở sảnh chờ ----------
/// <summary>Một ô trên màn hình sảnh: số đang gọi / đang khám của bác sĩ, các số tiếp theo, số người còn chờ.</summary>
public record DisplayRoomDto(int DoctorId, string DoctorName, string SpecialtyName, string? Room,
    int? CurrentNumber, VisitStatus? CurrentStatus, DateTime? CalledAt, List<int> Next, int WaitingCount,
    string? CurrentName, List<DisplayQueueItemDto> Queue);
/// <summary>Một người trong danh sách chờ trên màn hình cửa phòng — họ tên đã rút gọn (Nguyễn T. T. Thủy).</summary>
public record DisplayQueueItemDto(int QueueNumber, string Name);
public record DisplayCallDto(int VisitId, int QueueNumber, int DoctorId, string DoctorName, string? Room, DateTime CalledAt);
public record DisplayBoardDto(DateOnly Date, Session? Session, List<DisplayRoomDto> Rooms, List<DisplayCallDto> RecentCalls);
