using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Clinic.Api.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers;

/// <summary>BN-03: Đặt lịch khám & quản lý lịch hẹn (dành cho bệnh nhân).</summary>
[ApiController]
[Route("api/booking")]
[Authorize(Roles = "Patient")]
public class BookingController(BookingService booking, MasterDataService master, CurrentUser me) : ControllerBase
{
    /// <summary>Chuyên khoa đang nhận khám.</summary>
    [HttpGet("specialties")]
    public Task<List<SpecialtyDto>> Specialties() => master.Specialties(onlyActive: true);

    /// <summary>Tình trạng còn nhận / đã đầy của từng buổi (mặc định 7 ngày từ hôm nay).</summary>
    [HttpGet("availability")]
    public Task<List<SlotDto>> Availability([FromQuery] int? specialtyId, [FromQuery] DateOnly? from, [FromQuery] int days = 7)
        => booking.Availability(specialtyId, from ?? DateOnly.FromDateTime(DateTime.Now), days);

    [HttpPost("appointments")]
    public Task<AppointmentDto> Book(BookRequest req) => booking.Book(me.RequirePatientId(), req);

    [HttpGet("appointments")]
    public Task<List<AppointmentDto>> List() => booking.List(me.RequirePatientId());

    [HttpGet("appointments/{id:int}")]
    public Task<AppointmentDto> Get(int id) => booking.Get(me.RequirePatientId(), id);

    /// <summary>Tiến độ hàng đợi đặt lịch: số của tôi, đang gọi tới số mấy, còn bao nhiêu người phía trước, giờ nên đến.</summary>
    [HttpGet("appointments/{id:int}/progress")]
    public Task<BookingProgressDto> Progress(int id) => booking.Progress(me.RequirePatientId(), id);

    [HttpPost("appointments/{id:int}/cancel")]
    public Task<AppointmentDto> Cancel(int id) => booking.Cancel(me.RequirePatientId(), id);
}
