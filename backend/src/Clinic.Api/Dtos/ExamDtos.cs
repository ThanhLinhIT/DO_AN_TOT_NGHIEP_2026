using System.ComponentModel.DataAnnotations;
using Clinic.Api.Models;

namespace Clinic.Api.Dtos;

// ---------- BS-03: Khám bệnh ----------
/// <summary>Nội dung khám — lưu nháp nhiều lần khi Đang khám / Chờ KQ CLS; khóa sau Hoàn tất (BR-10).</summary>
public record ExamRequest(
    [MaxLength(2000)] string? Symptoms,
    [MaxLength(1000)] string? Diagnosis,
    [MaxLength(2000)] string? Conclusion,
    [MaxLength(2000)] string? Advice,
    [MaxLength(4000)] string? Prescription,
    DateOnly? RecheckDate,
    [MaxLength(300)] string? RecheckNote,
    // Sinh hiệu (tùy chọn) — ngưỡng chặn lỗi nhập liệu, không phải ngưỡng lâm sàng
    [Range(20, 250, ErrorMessage = "Mạch phải trong khoảng 20–250 lần/phút")] int? Pulse = null,
    [Range(30.0, 45.0, ErrorMessage = "Nhiệt độ phải trong khoảng 30–45 °C")] decimal? Temperature = null,
    [Range(50, 300, ErrorMessage = "Huyết áp tâm thu phải trong khoảng 50–300 mmHg")] int? BpSystolic = null,
    [Range(20, 200, ErrorMessage = "Huyết áp tâm trương phải trong khoảng 20–200 mmHg")] int? BpDiastolic = null,
    [Range(5, 80, ErrorMessage = "Nhịp thở phải trong khoảng 5–80 lần/phút")] int? RespiratoryRate = null,
    [Range(50, 100, ErrorMessage = "SpO2 phải trong khoảng 50–100 %")] int? SpO2 = null,
    [Range(0.5, 400.0, ErrorMessage = "Cân nặng phải trong khoảng 0,5–400 kg")] decimal? WeightKg = null,
    [Range(30.0, 250.0, ErrorMessage = "Chiều cao phải trong khoảng 30–250 cm")] decimal? HeightCm = null);

public record ExamDto(
    string? Symptoms, string? Diagnosis, string? Conclusion, string? Advice, string? Prescription,
    DateOnly? RecheckDate, string? RecheckNote, DateTime UpdatedAt,
    int? Pulse, decimal? Temperature, int? BpSystolic, int? BpDiastolic, int? RespiratoryRate, int? SpO2,
    decimal? WeightKg, decimal? HeightCm, decimal? Bmi);

/// <summary>Metadata file kết quả CLS; <c>ClsOrderId</c> = chỉ định mà file là kết quả (null với file bản cũ).</summary>
public record ClsFileDto(int Id, string FileName, string ContentType, long SizeBytes, DateTime UploadedAt, int? ClsOrderId = null);

/// <summary>Nội dung file để xem trên giao diện: base64 của byte gốc, ContentType đã chuẩn hoá (PDF/JPG/PNG).</summary>
public record ClsFileContentDto(int Id, string FileName, string ContentType, long SizeBytes, string Base64);

/// <summary>Lượt khám đầy đủ: thông tin hàng đợi + nội dung khám + file CLS. Dùng cho màn khám của bác sĩ và lịch sử.</summary>
public record VisitDetailDto(
    int Id, int QueueNumber, VisitStatus Status, DateOnly Date, Session Session,
    int PatientId, string PatientCode, string PatientName, int? PatientAge, Gender? PatientGender, string? AllergyNote, string? PatientPhone,
    int DoctorId, string DoctorCode, string DoctorName, string? DoctorTitle, string SpecialtyName,
    DateTime CheckedInAt, DateTime? CalledAt, DateTime? StartedAt, DateTime? CompletedAt,
    int AbsentCount, bool ReturnedFromCls, string? ClsSlipNo, DateTime? ClsOrderedAt,
    List<ClsOrderDto> ClsOrders, List<ClsFileDto> ClsFiles, ExamDto? Exam,
    /// <summary>Triệu chứng bệnh nhân ghi khi đặt lịch; phòng khám của bác sĩ; đối tượng ưu tiên.</summary>
    string? SymptomNote = null, string? DoctorRoom = null, string? PriorityReason = null,
    /// <summary>Mã lịch hẹn (LH… / TQ…) — in trên phiếu chỉ định để kỹ thuật viên nhập khi người bệnh không có ứng dụng.</summary>
    string? AppointmentCode = null);

/// <summary>Một dòng trong lịch sử khám (bác sĩ xem lịch sử bệnh nhân / bệnh nhân xem của mình).</summary>
public record VisitHistoryItemDto(
    int Id, DateOnly Date, Session Session, string DoctorName, string SpecialtyName, VisitStatus Status,
    string? Diagnosis, string? Conclusion, DateOnly? RecheckDate, int ClsOrderCount, int ClsFileCount, DateTime? CompletedAt,
    int QueueNumber, int PatientId, string PatientName,
    /// <summary>Số dòng thuốc trong đơn (mỗi thuốc một dòng) — app hiện "Đơn thuốc N loại".</summary>
    int MedicineCount = 0);
