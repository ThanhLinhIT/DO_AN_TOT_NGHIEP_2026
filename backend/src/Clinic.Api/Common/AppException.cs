namespace Clinic.Api.Common;

/// <summary>Mã lỗi nghiệp vụ trả về cho client (docs/02-ky-thuat/dac-ta-api.md mục 3).</summary>
public static class ErrorCode
{
    public const string Validation = "VALIDATION";
    public const string NotFound = "NOT_FOUND";
    public const string Forbidden = "FORBIDDEN";
    public const string Conflict = "CONFLICT";

    // Auth / tài khoản
    public const string PhoneExists = "PHONE_EXISTS";
    public const string InvalidCredentials = "INVALID_CREDENTIALS";
    public const string AccountLocked = "ACCOUNT_LOCKED";
    public const string WrongPassword = "WRONG_PASSWORD";
    public const string WeakPassword = "WEAK_PASSWORD";
    public const string TooManyRequests = "TOO_MANY_REQUESTS";

    // Đặt lịch
    public const string QuotaFull = "QUOTA_FULL";
    public const string DuplicateBooking = "DUPLICATE_BOOKING";
    public const string NoShift = "NO_SHIFT";
    public const string PastSession = "PAST_SESSION";

    // Check-in
    public const string QrNotFound = "QR_NOT_FOUND";
    public const string QrUsed = "QR_USED";
    public const string QrWrongSession = "QR_WRONG_SESSION";
    public const string QrExpired = "QR_EXPIRED";
    public const string QrCancelled = "QR_CANCELLED";
    public const string NoDoctorOnDuty = "NO_DOCTOR_ON_DUTY";
    public const string LateCheckinClosed = "LATE_CHECKIN_CLOSED";
    public const string SpecialtyRequired = "SPECIALTY_REQUIRED";

    // Đăng ký khám tại quầy
    public const string PatientExists = "PATIENT_EXISTS";         // CCCD đã có hồ sơ (data.patientId)
    public const string PossibleDuplicate = "POSSIBLE_DUPLICATE"; // trùng họ tên + ngày sinh, cần nhân viên xác nhận (data.matches)
    public const string PriorityInvalid = "PRIORITY_INVALID";

    // Hàng đợi / khám
    public const string AlreadyCalling = "ALREADY_CALLING";
    public const string InvalidState = "INVALID_STATE";
    public const string ConclusionRequired = "CONCLUSION_REQUIRED";
    public const string ExamLocked = "EXAM_LOCKED";
    public const string FileType = "FILE_TYPE";
    public const string FileTooLarge = "FILE_TOO_LARGE";

    // Cận lâm sàng (KTV)
    public const string NoClsOrder = "NO_CLS_ORDER";           // người bệnh không có chỉ định thuộc phòng của KTV
    public const string ClsNotReceived = "CLS_NOT_RECEIVED";   // chưa tiếp nhận người bệnh (chưa quét mã) mà tải / trả kết quả
    public const string ClsResultRequired = "CLS_RESULT_REQUIRED";
    public const string ClsResultLocked = "CLS_RESULT_LOCKED"; // kết quả đã trả: không sửa / xóa, chỉ bổ sung file

    // Quản trị
    public const string ShiftConflict = "SHIFT_CONFLICT";
    public const string QuotaBelowBooked = "QUOTA_BELOW_BOOKED";
    public const string NoReceiverDoctor = "NO_RECEIVER_DOCTOR";
}

/// <summary>
/// Lỗi nghiệp vụ có mã. Service ném ra, <see cref="ErrorHandlingMiddleware"/> đổi thành JSON { code, message }.
/// Mặc định HTTP 400; NotFound → 404, Forbidden → 403, Conflict → 409.
/// <c>Data</c> (tùy chọn) đi kèm trong JSON để client xử lý tiếp, ví dụ id lịch hẹn cần chọn khoa.
/// </summary>
public class AppException(string code, string message, int statusCode = 400, object? data = null) : Exception(message)
{
    public string Code { get; } = code;
    public int StatusCode { get; } = statusCode;
    public new object? Data { get; } = data;

    public static AppException NotFound(string what) => new(ErrorCode.NotFound, $"Không tìm thấy {what}", 404);
    public static AppException Forbidden(string message = "Bạn không có quyền thực hiện thao tác này") => new(ErrorCode.Forbidden, message, 403);
    public static AppException Conflict(string message) => new(ErrorCode.Conflict, message, 409);
}
