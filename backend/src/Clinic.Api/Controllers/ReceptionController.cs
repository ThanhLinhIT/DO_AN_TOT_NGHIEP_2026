using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers;

/// <summary>TN-02: Check-in & cấp số.</summary>
[ApiController]
[Route("api/reception")]
[Authorize(Roles = "Reception,Admin")]
public class ReceptionController(CheckinService checkin) : ControllerBase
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
}
