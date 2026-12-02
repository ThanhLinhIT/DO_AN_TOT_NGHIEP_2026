namespace Clinic.Api.Models;

/// <summary>Tài khoản đăng nhập chung cho 4 vai trò. Đăng nhập bằng số điện thoại.</summary>
public class User
{
    public int Id { get; set; }
    public string Phone { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string FullName { get; set; } = "";
    public UserRole Role { get; set; }
    /// <summary>false = bị khóa, không đăng nhập được (FR-QT-01).</summary>
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.Now;
    /// <summary>
    /// Chỉ với kỹ thuật viên CLS: nhóm phòng phụ trách, trùng <see cref="ClsService.Group"/>
    /// (Xét nghiệm / Chẩn đoán hình ảnh / Thăm dò chức năng). KTV chỉ thấy và thao tác chỉ định thuộc nhóm này.
    /// </summary>
    public string? ClsGroup { get; set; }

    public Patient? Patient { get; set; }
    public Doctor? Doctor { get; set; }
}

/// <summary>Hồ sơ bệnh nhân (BN-02). Mỗi bệnh nhân gắn đúng một tài khoản.</summary>
public class Patient
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    public string FullName { get; set; } = "";
    public DateOnly? DateOfBirth { get; set; }
    public Gender? Gender { get; set; }
    public string? AllergyNote { get; set; }

    // ----- Hành chính (hồ sơ ngoại trú) -----
    public string? Address { get; set; }
    /// <summary>Số CCCD / định danh cá nhân (12 số).</summary>
    public string? IdentityNumber { get; set; }
    public string? Occupation { get; set; }
    /// <summary>Nhóm máu: A+, A-, B+, B-, AB+, AB-, O+, O-.</summary>
    public string? BloodType { get; set; }
    public string? EmergencyContactName { get; set; }
    public string? EmergencyContactPhone { get; set; }
    public string? EmergencyContactRelation { get; set; }

    // ----- Tiền sử -----
    /// <summary>Tiền sử bệnh bản thân (bệnh mạn tính, phẫu thuật, thuốc đang dùng…).</summary>
    public string? MedicalHistory { get; set; }
    public string? FamilyHistory { get; set; }
    public DateTime? UpdatedAt { get; set; }

    /// <summary>Token FCM của thiết bị (đẩy thông báo mobile — để dành cho Flutter).</summary>
    public string? FcmToken { get; set; }

    public ICollection<Appointment> Appointments { get; set; } = new List<Appointment>();
    public ICollection<Visit> Visits { get; set; } = new List<Visit>();
    public ICollection<Notification> Notifications { get; set; } = new List<Notification>();
}

/// <summary>Chuyên khoa (QT-02).</summary>
public class Specialty
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    /// <summary>false = ẩn khỏi app bệnh nhân.</summary>
    public bool IsActive { get; set; } = true;

    public ICollection<Doctor> Doctors { get; set; } = new List<Doctor>();
    public ICollection<SessionQuota> Quotas { get; set; } = new List<SessionQuota>();
}

/// <summary>Bác sĩ (QT-02). Mỗi bác sĩ thuộc đúng một chuyên khoa. Tie-break cân bằng tải: Id nhỏ hơn (BR-05).</summary>
public class Doctor
{
    public int Id { get; set; }
    /// <summary>Mã hiển thị, ví dụ BS01.</summary>
    public string Code { get; set; } = "";
    public string FullName { get; set; } = "";
    public string? Title { get; set; }
    public int SpecialtyId { get; set; }
    public Specialty Specialty { get; set; } = null!;
    /// <summary>Phòng khám của bác sĩ, ví dụ "Phòng 102 · Tầng 1" — app chỉ đường cho bệnh nhân.</summary>
    public string? Room { get; set; }
    /// <summary>Tài khoản đăng nhập của bác sĩ (có thể chưa tạo).</summary>
    public int? UserId { get; set; }
    public User? User { get; set; }
    /// <summary>false = tạm nghỉ, không xếp lịch trực.</summary>
    public bool IsActive { get; set; } = true;

    public ICollection<Shift> Shifts { get; set; } = new List<Shift>();
    public ICollection<Visit> Visits { get; set; } = new List<Visit>();
}

/// <summary>Lịch trực: bác sĩ nào trực ngày nào, buổi nào (QT-02). Unique (DoctorId, Date, Session).</summary>
public class Shift
{
    public int Id { get; set; }
    public int DoctorId { get; set; }
    public Doctor Doctor { get; set; } = null!;
    public DateOnly Date { get; set; }
    public Session Session { get; set; }
    /// <summary>Bác sĩ nghỉ đột xuất giữa buổi (PRD 6.6) — không nhận thêm bệnh nhân khi check-in.</summary>
    public bool IsOnLeave { get; set; }
}

/// <summary>Ngưỡng ước lượng số lượt đặt lịch tối đa của một buổi theo chuyên khoa (BR-02). Quản trị viên nhập tay.</summary>
public class SessionQuota
{
    public int Id { get; set; }
    public int SpecialtyId { get; set; }
    public Specialty Specialty { get; set; } = null!;
    public DateOnly Date { get; set; }
    public Session Session { get; set; }
    public int MaxBookings { get; set; }
}

/// <summary>Tham số vận hành do quản trị viên cấu hình (QT-02). Key-value để thêm tham số không cần migration.</summary>
public class SystemSetting
{
    public string Key { get; set; } = "";
    public string Value { get; set; } = "";
}

/// <summary>Tên các khóa cấu hình + giá trị mặc định.</summary>
public static class SettingKeys
{
    public const string NearTurnThreshold = "NearTurnThreshold";   // PRD: mặc định 2
    public const string AbsentLimit = "AbsentLimit";               // BR-08: lần 2 → bỏ lượt
    public const string MaxFileMb = "MaxFileMb";                   // NFR-08: 10MB
    public const string RecheckReminderDays = "RecheckReminderDays";
    public const string AvgExamMinutes = "AvgExamMinutes";         // giờ dự kiến của số đặt lịch
    public const string LateGraceMinutes = "LateGraceMinutes";     // trễ trong ngưỡng vẫn xếp theo giờ dự kiến
    public const string ArriveBeforeMinutes = "ArriveBeforeMinutes";           // giờ có mặt = giờ dự kiến − N phút
    public const string ArrivalReminderMinutes = "ArrivalReminderMinutes";     // đẩy tin nhắc trước giờ có mặt
    public const string LateCheckinCutoffMinutes = "LateCheckinCutoffMinutes"; // N phút cuối buổi không nhận người đến trễ

    public static readonly Dictionary<string, string> Defaults = new()
    {
        [NearTurnThreshold] = "2",
        [AbsentLimit] = "2",
        [MaxFileMb] = "10",
        [RecheckReminderDays] = "1",
        [AvgExamMinutes] = "10",
        [LateGraceMinutes] = "0",
        [ArriveBeforeMinutes] = "5",
        [ArrivalReminderMinutes] = "30",
        [LateCheckinCutoffMinutes] = "30",
    };
}
