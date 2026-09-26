using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers;

/// <summary>BN-02/05/06: hồ sơ, hành trình khám hôm nay, lịch sử, thông báo. Mọi dữ liệu thuộc về bệnh nhân đang đăng nhập (BR-13).</summary>
[ApiController]
[Route("api/patient")]
[Authorize(Roles = "Patient")]
public class PatientController(PatientService patient, NotificationService notify, CurrentUser me) : ControllerBase
{
    [HttpGet("profile")]
    public Task<PatientRecordDto> Profile() => patient.Profile(me.RequirePatientId());

    [HttpPut("profile")]
    public Task<PatientRecordDto> UpdateProfile(SavePatientRequest req) => patient.UpdateProfile(me.RequirePatientId(), req);

    /// <summary>Lượt khám hôm nay (số của mình, số đang khám, số người phía trước). 204 nếu chưa check-in.</summary>
    [HttpGet("visits/current")]
    public async Task<ActionResult<PatientVisitDto>> Current()
    {
        var v = await patient.Current(me.RequirePatientId());
        return v == null ? NoContent() : Ok(v);
    }

    /// <summary>Lịch sử các lượt khám đã hoàn tất, mới nhất trước.</summary>
    [HttpGet("visits")]
    public Task<List<VisitHistoryItemDto>> History() => patient.History(me.RequirePatientId());

    [HttpGet("visits/{id:int}")]
    public Task<VisitDetailDto> Detail(int id) => patient.Detail(me.RequirePatientId(), id);

    /// <summary>"Tôi đã có kết quả CLS" → quay lại hàng đợi.</summary>
    [HttpPost("visits/{id:int}/cls-returned")]
    public Task<PatientVisitDto> ClsReturned(int id) => patient.ClsReturned(me.RequirePatientId(), id);

    [HttpGet("notifications")]
    public Task<List<NotificationDto>> Notifications([FromQuery] int take = 50) => notify.List(me.RequirePatientId(), take);

    [HttpPut("notifications/{id:int}/read")]
    public async Task<IActionResult> MarkRead(int id)
    {
        await notify.MarkRead(me.RequirePatientId(), id);
        return NoContent();
    }

    [HttpPut("notifications/read-all")]
    public async Task<IActionResult> MarkAllRead()
    {
        await notify.MarkAllRead(me.RequirePatientId());
        return NoContent();
    }
}
