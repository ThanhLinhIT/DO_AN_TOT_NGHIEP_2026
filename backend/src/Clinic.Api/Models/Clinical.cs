namespace Clinic.Api.Models;

/// <summary>
/// Lịch hẹn (BN-03) — hàng đợi giai đoạn 1 (theo chuyên khoa + ngày + buổi). Đặt thành công là có ngay số đặt lịch
/// và giờ dự kiến; bệnh nhân giữ số này đến khi khám. Hàng đợi bác sĩ (giai đoạn 2) chỉ gồm người đã check-in.
/// </summary>
public class Appointment
{
    public int Id { get; set; }
    /// <summary>Mã hiển thị cho bệnh nhân / nhập tay, ví dụ LH2609150031.</summary>
    public string Code { get; set; } = "";
    public int PatientId { get; set; }
    public Patient Patient { get; set; } = null!;
    /// <summary>null = "Chưa xác định khoa": bệnh nhân mô tả triệu chứng, lễ tân chọn khoa khi check-in.</summary>
    public int? SpecialtyId { get; set; }
    public Specialty? Specialty { get; set; }
    /// <summary>Triệu chứng bệnh nhân mô tả khi đặt lịch (bắt buộc với lịch chưa xác định khoa).</summary>
    public string? SymptomNote { get; set; }
    /// <summary>Khoa do lễ tân chọn / đổi tại quầy (hiện nhãn "Phân khoa tại quầy" ở màn bác sĩ).</summary>
    public bool AssignedAtCounter { get; set; }
    /// <summary>Đặt trên ứng dụng (mã LH…) hay đăng ký khám tại quầy (mã TQ…). Cùng hạn mức, cùng dãy số, cùng hàng đợi.</summary>
    public AppointmentSource Source { get; set; } = AppointmentSource.App;
    public DateOnly Date { get; set; }
    public Session Session { get; set; }
    /// <summary>Số đặt lịch: tăng dần trong (chuyên khoa, ngày, buổi), không dùng lại số của lịch đã hủy. Thành số thứ tự khi khám.</summary>
    public int BookingNo { get; set; }
    /// <summary>Giờ dự kiến = giờ bắt đầu buổi + (số − 1) ÷ số bác sĩ trực × thời gian khám TB. Mốc giữ chỗ khi check-in.</summary>
    public DateTime ExpectedAt { get; set; }
    public AppointmentStatus Status { get; set; } = AppointmentStatus.Booked;
    /// <summary>Nội dung mã QR — khó đoán, duy nhất, dùng một lần (BR-03).</summary>
    public string QrToken { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.Now;
    public DateTime? CheckedInAt { get; set; }
    public DateTime? CancelledAt { get; set; }
    /// <summary>Lý do khi quầy tiếp nhận hủy hộ (bệnh nhân gọi điện báo); null = bệnh nhân tự hủy trên app.</summary>
    public string? CancelReason { get; set; }
    public DateTime? ExpiredAt { get; set; }
    /// <summary>Đã đẩy tin nhắc giờ có mặt (ArrivalReminderJob) — mỗi lịch nhắc một lần.</summary>
    public bool ArrivalReminded { get; set; }

    public Visit? Visit { get; set; }
}

/// <summary>Lượt khám — tạo khi check-in; số thứ tự = số đặt lịch của lịch hẹn (BR-06), giữ nguyên kể cả khi chuyển bác sĩ.</summary>
public class Visit
{
    public int Id { get; set; }
    public int AppointmentId { get; set; }
    public Appointment Appointment { get; set; } = null!;
    public int PatientId { get; set; }
    public Patient Patient { get; set; } = null!;
    public int DoctorId { get; set; }
    public Doctor Doctor { get; set; } = null!;
    public DateOnly Date { get; set; }
    public Session Session { get; set; }
    public int QueueNumber { get; set; }
    public VisitStatus Status { get; set; } = VisitStatus.Waiting;
    /// <summary>Số lần vắng mặt trong buổi (BR-08).</summary>
    public int AbsentCount { get; set; }
    public DateTime CheckedInAt { get; set; }
    /// <summary>Check-in sau giờ dự kiến + thời gian cho phép trễ → mất chỗ giữ, xếp theo giờ có mặt.</summary>
    public bool ArrivedLate { get; set; }
    /// <summary>
    /// Mốc ưu tiên — khóa sắp thứ tự trong hàng đợi. Lúc check-in: = giờ dự kiến nếu đến trước hoặc trễ trong ngưỡng,
    /// = giờ check-in nếu trễ quá ngưỡng. Vắng mặt / quay lại sau CLS → cuối hàng.
    /// </summary>
    public DateTime QueuedAt { get; set; }
    public DateTime? CalledAt { get; set; }
    public DateTime? StartedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    /// <summary>Đã đi làm CLS và quay lại hàng đợi (khám lần 2).</summary>
    public bool ReturnedFromCls { get; set; }
    public string? ClsSlipNo { get; set; }
    public DateTime? ClsOrderedAt { get; set; }
    /// <summary>Đã gửi thông báo "Sắp đến lượt" (gửi đúng một lần — FR-BN-11).</summary>
    public bool NearTurnNotified { get; set; }
    /// <summary>
    /// Đối tượng ưu tiên theo Luật Khám bệnh, chữa bệnh (trẻ dưới 6 tuổi, người từ đủ 75 tuổi, người khuyết tật nặng,
    /// phụ nữ có thai, người có công) — lễ tân đánh dấu; xếp trước mọi người không ưu tiên, trong nhóm vẫn theo mốc QueuedAt.
    /// </summary>
    public bool IsPriority { get; set; }
    public string? PriorityReason { get; set; }

    public ExamRecord? Exam { get; set; }
    public ICollection<ClsOrder> ClsOrders { get; set; } = new List<ClsOrder>();
    public ICollection<ClsFile> ClsFiles { get; set; } = new List<ClsFile>();
}

/// <summary>Nội dung khám (BS-03). Khóa chỉnh sửa sau khi lượt khám Hoàn tất (BR-10).</summary>
public class ExamRecord
{
    public int Id { get; set; }
    public int VisitId { get; set; }
    public Visit Visit { get; set; } = null!;
    // ----- Sinh hiệu -----
    /// <summary>Mạch (lần/phút).</summary>
    public int? Pulse { get; set; }
    /// <summary>Nhiệt độ (°C), 1 chữ số thập phân.</summary>
    public decimal? Temperature { get; set; }
    public int? BpSystolic { get; set; }
    public int? BpDiastolic { get; set; }
    /// <summary>Nhịp thở (lần/phút).</summary>
    public int? RespiratoryRate { get; set; }
    public int? SpO2 { get; set; }
    public decimal? WeightKg { get; set; }
    public decimal? HeightCm { get; set; }

    public string? Symptoms { get; set; }
    public string? Diagnosis { get; set; }
    public string? Conclusion { get; set; }
    public string? Advice { get; set; }
    /// <summary>Đơn thuốc dạng văn bản tự do (PRD 12).</summary>
    public string? Prescription { get; set; }
    public DateOnly? RecheckDate { get; set; }
    public string? RecheckNote { get; set; }
    /// <summary>Đã tạo thông báo nhắc tái khám chưa (tránh gửi trùng).</summary>
    public bool RecheckReminded { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.Now;
}

/// <summary>Danh mục dịch vụ cận lâm sàng bác sĩ chỉ định (luồng CLS theo prototype).</summary>
public class ClsService
{
    public int Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>Nhóm: Xét nghiệm / Chẩn đoán hình ảnh / Thăm dò chức năng.</summary>
    public string Group { get; set; } = "";
    /// <summary>Nơi thực hiện hiển thị cho bệnh nhân.</summary>
    public string? Place { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Một dịch vụ CLS được chỉ định trong lượt khám.</summary>
public class ClsOrder
{
    public int Id { get; set; }
    public int VisitId { get; set; }
    public Visit Visit { get; set; } = null!;
    public int ClsServiceId { get; set; }
    public ClsService ClsService { get; set; } = null!;
    public string? Note { get; set; }
    public DateTime OrderedAt { get; set; } = DateTime.Now;

    // ----- Thực hiện (kỹ thuật viên CLS) -----
    public ClsOrderStatus Status { get; set; } = ClsOrderStatus.Pending;
    /// <summary>Lúc KTV tiếp nhận người bệnh (quét mã) và bắt đầu thực hiện.</summary>
    public DateTime? StartedAt { get; set; }
    /// <summary>Lúc trả kết quả hoặc ghi nhận không thực hiện.</summary>
    public DateTime? CompletedAt { get; set; }
    /// <summary>Tài khoản KTV thực hiện / trả kết quả.</summary>
    public int? PerformedByUserId { get; set; }
    public User? PerformedBy { get; set; }
    /// <summary>Kết quả tóm tắt (Đã có kết quả) hoặc lý do (Không thực hiện). Khóa sau khi trả.</summary>
    public string? ResultNote { get; set; }

    public ICollection<ClsFile> Files { get; set; } = new List<ClsFile>();
}

/// <summary>File kết quả CLS do KTV tải lên cho một chỉ định. PDF/JPG/PNG ≤ 10MB (NFR-08).</summary>
public class ClsFile
{
    public int Id { get; set; }
    public int VisitId { get; set; }
    public Visit Visit { get; set; } = null!;
    /// <summary>Chỉ định mà file này là kết quả. null = file của bản cũ (bác sĩ đính kèm chung cho lượt khám).</summary>
    public int? ClsOrderId { get; set; }
    public ClsOrder? ClsOrder { get; set; }
    public string FileName { get; set; } = "";
    /// <summary>
    /// Chỉ còn ở file tải lên khi hệ thống còn lưu trên đĩa (tên GUID trong Clinic:UploadDir).
    /// LegacyFileImporter chuyển nội dung vào CSDL rồi đặt lại null.
    /// </summary>
    public string? StoredName { get; set; }
    public string ContentType { get; set; } = "";
    public long SizeBytes { get; set; }
    public DateTime UploadedAt { get; set; } = DateTime.Now;
    public int UploadedByUserId { get; set; }

    public ClsFileContent? Content { get; set; }
}

/// <summary>
/// Nội dung nhị phân của file CLS (varbinary(max)), tách bảng riêng khỏi ClsFiles:
/// hàng đợi, lịch sử khám… Include(ClsFiles) chỉ đọc metadata, không kéo theo dữ liệu lớn.
/// </summary>
public class ClsFileContent
{
    public int ClsFileId { get; set; }
    public ClsFile File { get; set; } = null!;
    public byte[] Data { get; set; } = [];
}

/// <summary>Thông báo in-app cho bệnh nhân (PRD mục 8). Đẩy qua SignalR; FCM là kênh bổ sung.</summary>
public class Notification
{
    public int Id { get; set; }
    public int PatientId { get; set; }
    public Patient Patient { get; set; } = null!;
    public NotificationType Type { get; set; }
    public string Title { get; set; } = "";
    public string Body { get; set; } = "";
    public int? VisitId { get; set; }
    public int? AppointmentId { get; set; }
    public bool IsRead { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.Now;
}
