namespace Clinic.Api.Models;

/// <summary>Vai trò người dùng (PRD 4.1 + bệnh nhân).</summary>
public enum UserRole { Admin = 1, Reception = 2, Doctor = 3, Patient = 4 }

/// <summary>Buổi làm việc trong ngày (PRD 1.6).</summary>
public enum Session { Morning = 1, Afternoon = 2 }

/// <summary>Trạng thái lịch hẹn (PRD 5.1): Đã đặt lịch → Đã check-in / Đã hủy / Hết hạn chưa đến.</summary>
public enum AppointmentStatus { Booked = 1, CheckedIn = 2, Cancelled = 3, Expired = 4 }

/// <summary>
/// Trạng thái lượt khám (PRD 5.1 + luồng CLS của prototype):
/// Đang chờ → Đã gọi → Đang khám → (Chờ KQ CLS → Đang chờ) → Hoàn tất; Bỏ lượt khi vắng mặt đủ số lần.
/// </summary>
public enum VisitStatus { Waiting = 1, Called = 2, Examining = 3, WaitingCls = 4, Done = 5, Skipped = 6 }

/// <summary>Loại thông báo (PRD mục 8 + CLS).</summary>
public enum NotificationType
{
    NearTurn = 1, Called = 2, Absent = 3, Skipped = 4, RecheckReminder = 5,
    ClsOrdered = 6, ClsFileAdded = 7, QueueTransferred = 8, Completed = 9, ArrivalReminder = 10, SpecialtyChanged = 11,
    AppointmentCancelled = 12
}

public enum Gender { Male = 1, Female = 2, Other = 3 }
