using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Clinic.Api.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers;

/// <summary>BS-03: khám bệnh, hoàn tất, lịch sử. Kết quả CLS do kỹ thuật viên trả (ClsController) — bác sĩ chỉ xem.</summary>
[ApiController]
[Route("api/doctor")]
[Authorize(Roles = "Doctor")]
public class DoctorExamController(ExamService exam, MasterDataService master, CurrentUser me) : ControllerBase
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

    /// <summary>Các lượt đã Hoàn tất / Bỏ lượt trong ngày.</summary>
    [HttpGet("visits/recent-done")]
    public Task<List<VisitHistoryItemDto>> RecentDone([FromQuery] DateOnly? date) => exam.RecentDone(me.RequireDoctorId(), date);

    /// <summary>Lịch sử khám (các lượt Hoàn tất) của một bệnh nhân.</summary>
    [HttpGet("patients/{id:int}/history")]
    public Task<List<VisitHistoryItemDto>> History(int id, [FromQuery] int? excludeVisitId) => exam.PatientHistory(id, excludeVisitId);

    /// <summary>Danh mục dịch vụ CLS đang hoạt động (để chỉ định).</summary>
    [HttpGet("cls-services")]
    public Task<List<ClsServiceDto>> ClsServices() => master.ClsServices(onlyActive: true);
}

/// <summary>Xem file KQ CLS: nội dung lấy từ CSDL, trả dạng base64 — quyền kiểm tra trong FileService (bệnh nhân chỉ file của mình).</summary>
[ApiController]
[Route("api/files")]
[Authorize]
public class FilesController(FileService files, CurrentUser me) : ControllerBase
{
    [HttpGet("{id:int}")]
    public Task<ClsFileContentDto> Get(int id) => files.Open(me, id);
}
