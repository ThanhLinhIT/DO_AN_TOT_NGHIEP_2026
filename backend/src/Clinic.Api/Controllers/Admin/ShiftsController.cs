using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers.Admin;

/// <summary>QT-02: Lịch trực & ngưỡng ước lượng theo buổi.</summary>
[ApiController]
[Route("api/admin/shifts")]
[Authorize(Roles = "Admin")]
public class ShiftsController(ShiftService svc, IClock clock) : ControllerBase
{
    /// <summary>Lưới lịch trực trong khoảng ngày (mặc định 7 ngày từ hôm nay).</summary>
    [HttpGet]
    public Task<List<ShiftCellDto>> Grid([FromQuery] DateOnly? from, [FromQuery] DateOnly? to)
    {
        var f = from ?? clock.Today;
        return svc.Grid(f, to ?? f.AddDays(6));
    }

    [HttpPut] public Task<ShiftCellDto> Save(SaveShiftCellRequest req) => svc.Save(req);

    [HttpDelete]
    public async Task<IActionResult> Delete([FromQuery] int specialtyId, [FromQuery] DateOnly date, [FromQuery] Session session)
    {
        await svc.Delete(specialtyId, date, session);
        return NoContent();
    }
}
