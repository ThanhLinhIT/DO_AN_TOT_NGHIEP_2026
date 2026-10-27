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
    bool AssignedAtCounter, string? Warning);

/// <summary>Lịch hẹn "Đã đặt lịch" của buổi hiện tại — tiện bấm nhanh khi demo (UI-04).</summary>
/// <param name="SpecialtyId">null = chưa xác định khoa (lễ tân chọn khoa khi check-in, xem <see cref="SymptomNote"/>).</param>
public record PendingAppointmentDto(int Id, string Code, string PatientName, string? Phone, int? SpecialtyId, string SpecialtyName, DateOnly Date, Session Session,
    int PatientId, string PatientCode, int? PatientAge, Gender? PatientGender, int BookingNo, DateTime ExpectedAt, string? SymptomNote);

// ---------- BS-02: Hàng đợi ----------
public record VisitItemDto(
    int Id, int QueueNumber, VisitStatus Status, int PatientId, string PatientName, int? PatientAge, Gender? PatientGender, string? AllergyNote,
    DateTime CheckedInAt, DateTime QueuedAt, DateTime? CalledAt, DateTime? StartedAt, DateTime? CompletedAt,
    int AbsentCount, bool ReturnedFromCls, bool NearTurnNotified, string? ClsSlipNo, DateTime? ClsOrderedAt,
    List<ClsOrderDto> ClsOrders, int ClsFileCount, bool ArrivedLate, DateTime ExpectedAt,
    /// <summary>Khoa do lễ tân chọn tại quầy (nhãn "Phân khoa tại quầy") và triệu chứng bệnh nhân ghi khi đặt lịch.</summary>
    bool AssignedAtCounter, string? SymptomNote);

public record ClsOrderDto(int Id, int ClsServiceId, string Code, string Name, string Group, string? Place, string? Note);

/// <summary>Snapshot toàn bộ hàng đợi của một bác sĩ trong buổi (client vẽ lại toàn bộ khi nhận QueueChanged).</summary>
public record DoctorQueueDto(
    int DoctorId, string DoctorCode, string DoctorName, string SpecialtyName, DateOnly Date, Session? Session, bool IsOnLeave,
    VisitItemDto? Examining, VisitItemDto? Called, List<VisitItemDto> Waiting, List<VisitItemDto> WaitingCls, List<VisitItemDto> Finished,
    int NearTurnThreshold, int AbsentLimit);

// ---------- QT-02: Chuyển hàng đợi ----------
public record AdminQueueDto(int DoctorId, string DoctorCode, string DoctorName, bool IsOnLeave, bool OnDuty, List<VisitItemDto> Waiting, int ExaminingCount, int DoneCount);
public record TransferResult(int FromDoctorId, int Moved, List<TransferMove> Moves);
public record TransferMove(int VisitId, int QueueNumber, string PatientName, int ToDoctorId, string ToDoctorName);
