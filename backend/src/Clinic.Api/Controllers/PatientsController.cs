using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers;

/// <summary>Quản lý hồ sơ bệnh nhân phía nhân viên (tiếp nhận, bác sĩ, quản trị): tra cứu, xem, cập nhật, lịch sử khám.</summary>
[ApiController]
[Route("api/patients")]
[Authorize(Roles = "Reception,Doctor,Admin")]
public class PatientsController(PatientRecordService records, ExamService exam, BookingService booking) : ControllerBase
{
    /// <summary>Tra cứu theo họ tên (có/không dấu), SĐT, mã BN hoặc số CCCD.</summary>
    [HttpGet]
    public Task<List<PatientSearchItemDto>> Search([FromQuery] string? q, [FromQuery] int take = 30) => records.Search(q, take);

    /// <summary>Hồ sơ bệnh nhân. Chỉ số đo gần nhất (chiều cao, cân nặng, BMI) là sinh hiệu → chỉ bác sĩ thấy.</summary>
    [HttpGet("{id:int}")]
    public async Task<PatientRecordDto> Get(int id)
    {
        var dto = await records.Get(id);
        return User.IsInRole("Doctor") ? dto : dto with { LatestBody = null };
    }

    /// <summary>Cập nhật hồ sơ tại quầy / trong lúc khám (hành chính, liên hệ khẩn cấp, dị ứng, tiền sử).</summary>
    [HttpPut("{id:int}")]
    public async Task<PatientRecordDto> Save(int id, SavePatientRequest req)
    {
        var dto = await records.Save(id, req);
        return User.IsInRole("Doctor") ? dto : dto with { LatestBody = null };
    }

    /// <summary>Đặt lại mật khẩu tạm cho bệnh nhân quên mật khẩu (tiếp nhận / quản trị, sau khi đối chiếu giấy tờ).</summary>
    [HttpPost("{id:int}/reset-password")]
    [Authorize(Roles = "Reception,Admin")]
    public Task<ResetPasswordResult> ResetPassword(int id) => records.ResetPassword(id);

    /// <summary>
    /// Lịch hẹn của bệnh nhân (mới nhất trước) — quầy xem, in lại phiếu hẹn, hủy hộ lịch chưa check-in
    /// (người bệnh không dùng ứng dụng gọi điện báo không đến, làm mất phiếu hẹn).
    /// </summary>
    [HttpGet("{id:int}/appointments")]
    [Authorize(Roles = "Reception,Admin")]
    public Task<List<AppointmentDto>> Appointments(int id) => booking.List(id);

    /// <summary>
    /// Các lượt khám đã hoàn tất, mới nhất trước. Bảo mật thông tin y tế: chỉ bác sĩ thấy chẩn đoán/kết luận;
    /// tiếp nhận và quản trị chỉ thấy thông tin hành chính của lượt khám (ngày, chuyên khoa, bác sĩ).
    /// </summary>
    [HttpGet("{id:int}/visits")]
    public async Task<List<VisitHistoryItemDto>> Visits(int id)
    {
        var list = await exam.PatientHistory(id);
        return User.IsInRole("Doctor") ? list : list.Select(v => v with { Diagnosis = null, Conclusion = null }).ToList();
    }

    /// <summary>Chi tiết một lượt khám của bệnh nhân (chỉ đọc): sinh hiệu, chẩn đoán, kết luận, đơn thuốc, file CLS.</summary>
    [HttpGet("{id:int}/visits/{visitId:int}")]
    [Authorize(Roles = "Doctor")]
    public Task<VisitDetailDto> Visit(int id, int visitId) => exam.GetFromRecord(id, visitId);
}
