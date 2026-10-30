using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Clinic.Api.Controllers;

/// <summary>Thông tin dùng chung cho mọi vai trò: giờ máy chủ, khung buổi khám, tên cơ sở.</summary>
[ApiController]
[Route("api/system")]
[Authorize]
public class SystemController(IClock clock, SessionTime sessionTime, IOptions<ClinicOptions> options) : ControllerBase
{
    [HttpGet("clock")]
    public ClockDto Clock()
    {
        var sessions = new[] { Session.Morning, Session.Afternoon }.Select(s =>
        {
            var (start, end) = sessionTime.Window(s);
            return new SessionWindowDto(s, sessionTime.Label(s), start.ToString("HH:mm"), end.ToString("HH:mm"));
        }).ToList();
        return new ClockDto(clock.Now, clock.Today, sessionTime.CurrentSession(), sessions, options.Value.Name);
    }
}
