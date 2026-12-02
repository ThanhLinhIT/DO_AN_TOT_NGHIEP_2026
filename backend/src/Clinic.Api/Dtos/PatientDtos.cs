using System.ComponentModel.DataAnnotations;
using Clinic.Api.Models;

namespace Clinic.Api.Dtos;

// ---------- Hồ sơ bệnh nhân (mini-HIS) ----------
/// <summary>Hồ sơ đầy đủ: hành chính + liên hệ khẩn cấp + tiền sử. Mã bệnh nhân dạng BN000123. BHYT/viện phí ngoài phạm vi (PRD 5.2).</summary>
public record PatientRecordDto(
    int Id, string Code, string? Phone, string FullName, DateOnly? DateOfBirth, int? Age, Gender? Gender,
    string? Address, string? IdentityNumber,
    string? Occupation, string? BloodType,
    string? EmergencyContactName, string? EmergencyContactPhone, string? EmergencyContactRelation,
    string? AllergyNote, string? MedicalHistory, string? FamilyHistory,
    DateTime CreatedAt, DateTime? UpdatedAt, int VisitCount, DateOnly? LastVisitDate,
    BodyMeasurementDto? LatestBody = null);

/// <summary>
/// Chiều cao, cân nặng, BMI lấy từ sinh hiệu của lượt khám hoàn tất gần nhất có đo (do nhân viên y tế đo, không do bệnh nhân tự khai).
/// Không lưu thành cột riêng trong hồ sơ vì các chỉ số này thay đổi theo thời gian.
/// </summary>
public record BodyMeasurementDto(decimal? HeightCm, decimal? WeightKg, decimal? Bmi, DateOnly MeasuredOn);

/// <summary>Dòng kết quả tra cứu bệnh nhân.</summary>
public record PatientSearchItemDto(
    int Id, string Code, string FullName, DateOnly? DateOfBirth, int? Age, Gender? Gender, string? Phone,
    string? IdentityNumber, string? AllergyNote, DateOnly? LastVisitDate, int VisitCount);

/// <summary>
/// Tạo hồ sơ khi đăng ký khám tại quầy. <c>Phone</c> để trống = người bệnh không có SĐT.
/// <c>ConfirmNew</c> = nhân viên đã xem các hồ sơ trùng họ tên + ngày sinh và xác nhận đây là người khác.
/// </summary>
public record CounterPatientRequest(
    [Required(ErrorMessage = "Nhập họ tên"), MaxLength(120)] string FullName,
    [Required(ErrorMessage = "Nhập ngày sinh")] DateOnly? DateOfBirth,
    [Required(ErrorMessage = "Chọn giới tính")] Gender? Gender,
    [RegularExpression(@"^0\d{9}$", ErrorMessage = "Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0")] string? Phone = null,
    [RegularExpression(@"^\d{12}$", ErrorMessage = "Số CCCD phải gồm đúng 12 chữ số")] string? IdentityNumber = null,
    [MaxLength(250)] string? Address = null,
    bool ConfirmNew = false);

/// <summary>Đăng ký khám tại quầy cho một hồ sơ đã có / vừa tạo: khoa + ngày + buổi (buổi hiện tại hoặc buổi sau).</summary>
public record CounterBookRequest([Required] int PatientId, [Required] int SpecialtyId, [Required] DateOnly Date, [Required] Session Session);

/// <summary>Cập nhật hồ sơ — dùng chung cho bệnh nhân tự sửa (app) và nhân viên sửa tại quầy.</summary>
public record SavePatientRequest(
    [Required(ErrorMessage = "Nhập họ tên"), MaxLength(120)] string FullName,
    DateOnly? DateOfBirth,
    Gender? Gender,
    [MaxLength(250)] string? Address,
    [RegularExpression(@"^\d{12}$", ErrorMessage = "Số CCCD phải gồm đúng 12 chữ số")] string? IdentityNumber,
    [MaxLength(100)] string? Occupation,
    [RegularExpression(@"^(A|B|AB|O)[+-]$", ErrorMessage = "Nhóm máu không hợp lệ")] string? BloodType,
    [MaxLength(120)] string? EmergencyContactName,
    [RegularExpression(@"^0\d{9}$", ErrorMessage = "SĐT người liên hệ phải gồm 10 chữ số, bắt đầu bằng 0")] string? EmergencyContactPhone,
    [MaxLength(50)] string? EmergencyContactRelation,
    [MaxLength(500)] string? AllergyNote,
    [MaxLength(2000)] string? MedicalHistory,
    [MaxLength(1000)] string? FamilyHistory);

// ---------- BN-05: Hành trình khám ----------
/// <summary>Màn theo dõi hàng đợi của bệnh nhân (FR-BN-10): trạng thái, số của mình, số đang khám, số người phía trước.</summary>
public record PatientVisitDto(
    int Id, int QueueNumber, VisitStatus Status, DateOnly Date, Session Session, string SessionTime,
    int DoctorId, string DoctorName, string? DoctorTitle, string SpecialtyName,
    /// <summary>Số đang được khám / được gọi tại phòng bác sĩ (null nếu phòng đang trống).</summary>
    int? NowServingNumber,
    /// <summary>Số người phía trước trong hàng đợi (chỉ có nghĩa khi Đang chờ).</summary>
    int? PeopleAhead,
    int WaitingCount, int AbsentCount, bool ReturnedFromCls,
    string? ClsSlipNo, DateTime? ClsOrderedAt, List<ClsOrderDto> ClsOrders,
    DateTime CheckedInAt, DateTime? CalledAt, DateTime? StartedAt, DateTime? CompletedAt,
    /// <summary>Ngưỡng "sắp đến lượt" và số lần vắng tối đa (cấu hình) để app hiển thị đúng như server xử lý.</summary>
    int NearTurnThreshold, int AbsentLimit,
    /// <summary>Khi Đang chờ: ước tính giờ được khám = bây giờ + người phía trước × thời gian khám TB.</summary>
    DateTime? EstimatedExamAt,
    /// <summary>Phòng khám của bác sĩ (null = chưa khai báo).</summary>
    string? Room,
    /// <summary>Chẩn đoán khi lượt đã Hoàn tất — đưa lên thẻ Trang chủ.</summary>
    string? Diagnosis,
    /// <summary>Mã lịch hẹn của lượt khám (KTV nhập tay khi không quét được QR).</summary>
    string? AppointmentCode = null,
    /// <summary>Mã QR để KTV cận lâm sàng quét tiếp nhận — chỉ trả khi còn chỉ định chưa có kết quả.</summary>
    string? ClsQrToken = null);

/// <summary>Token FCM của thiết bị bệnh nhân (đăng ký nhận thông báo đẩy).</summary>
public record PushTokenRequest([Required(ErrorMessage = "Thiếu token thiết bị"), MaxLength(300, ErrorMessage = "Token thiết bị không hợp lệ")] string Token);

/// <summary>Mật khẩu tạm do quầy đặt lại cho bệnh nhân quên mật khẩu — chỉ trả một lần để đọc / in cho bệnh nhân.</summary>
public record ResetPasswordResult(string Password);
