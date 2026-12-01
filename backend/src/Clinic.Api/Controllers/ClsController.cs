using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers;

/// <summary>
/// KTV cận lâm sàng: danh sách chờ của phòng, tiếp nhận người bệnh bằng mã QR / mã lịch hẹn, tải file và trả kết quả.
/// Mọi thao tác giới hạn trong nhóm phòng của tài khoản (ClsLabService).
/// </summary>
[ApiController]
[Route("api/cls")]
[Authorize(Roles = "ClsTech")]
public class ClsController(ClsLabService lab, CurrentUser me) : ControllerBase
{
    /// <summary>Danh sách làm việc trong ngày (client gọi lại khi nhận sự kiện ClsQueueChanged).</summary>
    [HttpGet("worklist")]
    public Task<ClsWorklistDto> Worklist([FromQuery] DateOnly? date) => lab.Worklist(me.UserId, date);

    /// <summary>Quét mã QR (token) hoặc nhập mã lịch hẹn → phiếu chỉ định của phòng.</summary>
    [HttpPost("lookup")]
    public Task<ClsVisitDto> Lookup(ClsLookupRequest req) => lab.Lookup(me.UserId, req);

    [HttpGet("visits/{id:int}")]
    public Task<ClsVisitDto> Get(int id) => lab.Get(me.UserId, id);

    /// <summary>Tiếp nhận người bệnh: các chỉ định "Chờ thực hiện" của phòng → "Đang thực hiện".</summary>
    [HttpPost("visits/{id:int}/receive")]
    public Task<ClsVisitDto> Receive(int id) => lab.Receive(me.UserId, id);

    /// <summary>Tải file kết quả cho một chỉ định (multipart/form-data, field "file"). PDF/JPG/PNG ≤ MaxFileMb.</summary>
    [HttpPost("orders/{id:int}/files")]
    [RequestSizeLimit(64 * 1024 * 1024)]
    public async Task<ClsFileDto> Upload(int id, IFormFile file)
    {
        await using var stream = file.OpenReadStream();
        return await lab.Upload(me.UserId, id, file.FileName, file.Length, stream);
    }

    /// <summary>Xóa file tải nhầm (chỉ khi chỉ định còn đang thực hiện).</summary>
    [HttpDelete("files/{id:int}")]
    public async Task<IActionResult> DeleteFile(int id)
    {
        await lab.DeleteFile(me.UserId, id);
        return NoContent();
    }

    /// <summary>Trả kết quả (cần file hoặc kết quả tóm tắt). Chỉ định cuối cùng xong → người bệnh tự về hàng đợi bác sĩ.</summary>
    [HttpPost("orders/{id:int}/complete")]
    public Task<ClsVisitDto> Complete(int id, ClsCompleteRequest req) => lab.Complete(me.UserId, id, req.ResultNote);

    /// <summary>Không thực hiện được chỉ định (kèm lý do).</summary>
    [HttpPost("orders/{id:int}/skip")]
    public Task<ClsVisitDto> Skip(int id, ClsSkipRequest req) => lab.Skip(me.UserId, id, req.Reason);
}
