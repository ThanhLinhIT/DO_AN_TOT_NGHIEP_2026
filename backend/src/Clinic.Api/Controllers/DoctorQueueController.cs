using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers;

/// <summary>BS-02: Hàng đợi của tôi — gọi, xác nhận vào khám, vắng mặt, luồng CLS.</summary>
[ApiController]
[Route("api/doctor")]
[Authorize(Roles = "Doctor")]
public class DoctorQueueController(QueueService queue, CurrentUser me) : ControllerBase
{
    /// <summary>Snapshot hàng đợi (client gọi lại mỗi khi nhận sự kiện QueueChanged hoặc sau khi kết nối lại).</summary>
    [HttpGet("queue")]
    public Task<DoctorQueueDto> Queue([FromQuery] DateOnly? date, [FromQuery] Session? session) => queue.Snapshot(me.RequireDoctorId(), date, session);

    [HttpPost("queue/call-next")]
    public Task<DoctorQueueDto> CallNext() => queue.CallNext(me.RequireDoctorId());

    /// <summary>Gọi lại người đã gọi chưa vào phòng (màn hình sảnh đọc loa lần nữa).</summary>
    [HttpPost("visits/{id:int}/recall")]
    public Task<DoctorQueueDto> Recall(int id) => queue.Recall(me.RequireDoctorId(), id);

    [HttpPost("visits/{id:int}/confirm")]
    public Task<DoctorQueueDto> Confirm(int id) => queue.ConfirmArrived(me.RequireDoctorId(), id);

    [HttpPost("visits/{id:int}/absent")]
    public Task<DoctorQueueDto> Absent(int id) => queue.MarkAbsent(me.RequireDoctorId(), id);

    /// <summary>Chỉ định CLS → bệnh nhân rời hàng đợi (Chờ kết quả CLS).</summary>
    [HttpPost("visits/{id:int}/cls-orders")]
    public Task<DoctorQueueDto> OrderCls(int id, List<ClsOrderRequest> orders) => queue.OrderCls(me.RequireDoctorId(), id, orders);

    /// <summary>Dự phòng: bác sĩ đưa người bệnh về hàng đợi trước khi KTV trả đủ kết quả (bình thường hệ thống tự đưa về).</summary>
    [HttpPost("visits/{id:int}/return-to-queue")]
    public Task<DoctorQueueDto> ReturnToQueue(int id) => queue.ReturnFromClsByDoctor(me.RequireDoctorId(), id);
}

/// <summary>QT-02: xem hàng đợi các bác sĩ, đánh dấu nghỉ đột xuất, chuyển hàng đợi (PRD 6.6).</summary>
[ApiController]
[Route("api/admin")]
[Authorize(Roles = "Admin")]
public class AdminQueueController(QueueService queue, SessionTime sessionTime, IClock clock) : ControllerBase
{
    [HttpGet("queues")]
    public Task<List<AdminQueueDto>> Queues([FromQuery] int specialtyId, [FromQuery] DateOnly? date, [FromQuery] Session? session)
        => queue.QueuesBySpecialty(specialtyId, date ?? clock.Today, session ?? sessionTime.CurrentSession() ?? Session.Morning);

    public record LeaveRequest(DateOnly? Date, Session? Session, bool OnLeave = true);

    [HttpPost("doctors/{id:int}/leave")]
    public async Task<IActionResult> Leave(int id, LeaveRequest req)
    {
        await queue.SetOnLeave(id, req.Date ?? clock.Today, req.Session ?? sessionTime.CurrentSession() ?? Session.Morning, req.OnLeave);
        return NoContent();
    }

    [HttpPost("doctors/{id:int}/transfer-queue")]
    public Task<TransferResult> Transfer(int id, LeaveRequest req)
        => queue.Transfer(id, req.Date ?? clock.Today, req.Session ?? sessionTime.CurrentSession() ?? Session.Morning);
}

/// <summary>Màn hình gọi số ở sảnh chờ: mở trên TV bằng tài khoản tiếp nhận (hoặc quản trị), chỉ đọc.</summary>
[ApiController]
[Route("api/display")]
[Authorize(Roles = "Reception,Admin")]
public class DisplayController(QueueService queue) : ControllerBase
{
    /// <summary>Bảng gọi số buổi hiện tại (client tải lại khi nhận QueueChanged / CallAnnounced hoặc kết nối lại).</summary>
    [HttpGet("board")]
    public Task<DisplayBoardDto> Board() => queue.DisplayBoard();
}
