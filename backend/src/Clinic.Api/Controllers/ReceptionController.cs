using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Clinic.Api.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers;

/// <summary>TN-02: Check-in & cấp số.</summary>
[ApiController]
[Route("api/reception")]
[Authorize(Roles = "Reception,Admin")]
public class ReceptionController(CheckinService checkin, BookingService booking, PatientRecordService records, MasterDataService master, IClock clock) : ControllerBase
{
    /// <summary>Quét QR (token) hoặc nhập tay (code). Trả về số thứ tự + bác sĩ được phân, hoặc lỗi kèm lý do cụ thể.</summary>
    [HttpPost("checkin")]
    public Task<CheckinResult> Checkin(CheckinRequest req) => checkin.Checkin(req);

    /// <summary>Chọn khoa (lịch chưa xác định khoa) hoặc đổi khoa (bệnh nhân chọn nhầm) rồi check-in luôn.</summary>
    [HttpPost("appointments/{id:int}/checkin")]
    public Task<CheckinResult> CheckinToSpecialty(int id, CheckinToSpecialtyRequest req) => checkin.CheckinToSpecialty(id, req.SpecialtyId);

    /// <summary>Khoa + số bác sĩ trực + đã đặt / hạn mức của buổi hiện tại (hộp thoại chọn / đổi khoa).</summary>
    [HttpGet("specialties")]
    public Task<List<ReceptionSpecialtyDto>> Specialties() => checkin.Specialties();

    /// <summary>Lịch hẹn chờ check-in của buổi (mặc định buổi hiện tại).</summary>
    [HttpGet("pending")]
    public Task<List<PendingAppointmentDto>> Pending([FromQuery] DateOnly? date, [FromQuery] Session? session) => checkin.Pending(date, session);

    /// <summary>Lượt đã check-in của buổi (mọi quầy) — xem / in lại phiếu số thứ tự.</summary>
    [HttpGet("checked-in")]
    public Task<List<CheckinResult>> CheckedIn([FromQuery] DateOnly? date, [FromQuery] Session? session) => checkin.CheckedIn(date, session);

    /// <summary>Đánh dấu / bỏ đối tượng ưu tiên (Luật KB,CB) cho lượt đang chờ.</summary>
    [HttpPost("visits/{id:int}/priority")]
    public Task<CheckinResult> Priority(int id, SetPriorityRequest req) => checkin.SetPriority(id, req.Reason);

    // ---------- Đăng ký khám tại quầy (người bệnh không đặt lịch trước) ----------

    /// <summary>Chuyên khoa đang nhận khám (bước 1 của màn đăng ký tại quầy).</summary>
    [HttpGet("booking-specialties")]
    public Task<List<SpecialtyDto>> BookingSpecialties() => master.Specialties(onlyActive: true);

    /// <summary>Số suất còn lại từng buổi của một khoa (mặc định 7 ngày từ hôm nay) — cùng dữ liệu với màn đặt lịch của ứng dụng.</summary>
    [HttpGet("availability")]
    public Task<List<SlotDto>> Availability([FromQuery] int specialtyId, [FromQuery] DateOnly? from, [FromQuery] int days = 7)
        => booking.Availability(specialtyId, from ?? clock.Today, days);

    /// <summary>Tạo hồ sơ người bệnh tại quầy (SĐT không bắt buộc); trùng SĐT / CCCD / họ tên + ngày sinh → 409 kèm hồ sơ cũ.</summary>
    [HttpPost("patients")]
    public Task<PatientRecordDto> CreatePatient(CounterPatientRequest req) => records.CreateAtCounter(req);

    /// <summary>Đăng ký khám tại quầy: cấp số liền sau người đăng ký cuối cùng của khoa-buổi, mã TQ…; check-in bằng mã này.</summary>
    [HttpPost("appointments")]
    public Task<AppointmentDto> Book(CounterBookRequest req)
        => booking.Book(req.PatientId, new BookRequest(req.SpecialtyId, req.Date, req.Session), AppointmentSource.Counter);

    /// <summary>Hủy hộ lịch hẹn chưa check-in (bệnh nhân gọi điện báo không đến).</summary>
    [HttpPost("appointments/{id:int}/cancel")]
    public async Task<IActionResult> Cancel(int id, StaffCancelRequest req)
    {
        await booking.CancelByStaff(id, req.Reason);
        return NoContent();
    }
}
