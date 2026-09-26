using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Clinic.Api.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers;

/// <summary>BS-03/BS-04: khám bệnh, hoàn tất, đính kèm KQ CLS, lịch sử.</summary>
[ApiController]
[Route("api/doctor")]
[Authorize(Roles = "Doctor")]
public class DoctorExamController(ExamService exam, FileService files, MasterDataService master, CurrentUser me) : ControllerBase
{
    /// <summary>Chi tiết lượt khám (của mình, hoặc lượt Hoàn tất trong lịch sử của bệnh nhân mình đang khám).</summary>
    [HttpGet("visits/{id:int}")]
    public Task<VisitDetailDto> Get(int id) => exam.GetForDoctor(me.RequireDoctorId(), id);

    /// <summary>Lưu nháp nội dung khám (Đang khám / Chờ KQ CLS). Sau Hoàn tất → EXAM_LOCKED.</summary>
    [HttpPut("visits/{id:int}/exam")]
    public Task<VisitDetailDto> Save(int id, ExamRequest req) => exam.Save(me.RequireDoctorId(), id, req);

    /// <summary>Hoàn tất lượt khám (BR-10: kết luận bắt buộc). Có thể gửi kèm nội dung khám lần cuối.</summary>
    [HttpPost("visits/{id:int}/complete")]
    public Task<VisitDetailDto> Complete(int id, ExamRequest? req) => exam.Complete(me.RequireDoctorId(), id, req);

    /// <summary>Đính kèm file KQ CLS (multipart/form-data, field "file"). PDF/JPG/PNG ≤ MaxFileMb.</summary>
    [HttpPost("visits/{id:int}/files")]
    [RequestSizeLimit(64 * 1024 * 1024)]
    public async Task<ClsFileDto> Upload(int id, IFormFile file)
    {
        await using var stream = file.OpenReadStream();
        return await files.Attach(me.RequireDoctorId(), me.UserId, id, file.FileName, file.ContentType, file.Length, stream);
    }

    [HttpDelete("files/{id:int}")]
    public async Task<IActionResult> DeleteFile(int id)
    {
        await files.Delete(me.RequireDoctorId(), id);
        return NoContent();
    }

    /// <summary>Các lượt đã Hoàn tất / Bỏ lượt trong ngày.</summary>
    [HttpGet("visits/recent-done")]
    public Task<List<VisitHistoryItemDto>> RecentDone([FromQuery] DateOnly? date) => exam.RecentDone(me.RequireDoctorId(), date);

    /// <summary>BS-04: lượt Hoàn tất còn trong hạn đính kèm bổ sung file KQ CLS.</summary>
    [HttpGet("visits/attachable")]
    public Task<List<VisitHistoryItemDto>> Attachable() => exam.Attachable(me.RequireDoctorId());

    /// <summary>Lịch sử khám (các lượt Hoàn tất) của một bệnh nhân.</summary>
    [HttpGet("patients/{id:int}/history")]
    public Task<List<VisitHistoryItemDto>> History(int id, [FromQuery] int? excludeVisitId) => exam.PatientHistory(id, excludeVisitId);

    /// <summary>Danh mục dịch vụ CLS đang hoạt động (để chỉ định).</summary>
    [HttpGet("cls-services")]
    public Task<List<ClsServiceDto>> ClsServices() => master.ClsServices(onlyActive: true);
}

/// <summary>Tải file KQ CLS — quyền kiểm tra trong FileService (bệnh nhân chỉ file của mình).</summary>
[ApiController]
[Route("api/files")]
[Authorize]
public class FilesController(FileService files, CurrentUser me) : ControllerBase
{
    [HttpGet("{id:int}")]
    public async Task<IActionResult> Download(int id, [FromQuery] bool inline = true)
    {
        var (f, path) = await files.Open(me, id);
        var stream = System.IO.File.OpenRead(path);
        if (inline)
        {
            Response.Headers.ContentDisposition = $"inline; filename=\"{Uri.EscapeDataString(f.FileName)}\"";
            return File(stream, f.ContentType);
        }
        return File(stream, f.ContentType, f.FileName);
    }
}
