using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// Phía bệnh nhân: hồ sơ (BN-02), hành trình khám hôm nay (BN-05), lịch sử (BN-06).
/// Mọi query đều lọc theo PatientId của người đăng nhập (BR-13) — bệnh nhân A không thấy/không thao tác được lượt của B (TC-SEC-01).
/// </summary>
public class PatientService(ClinicDbContext db, IClock clock, SessionTime sessionTime, QueueService queue, ExamService exam, PatientRecordService records, SettingsService settings)
{
    // ---------- Hồ sơ ----------

    public Task<PatientRecordDto> Profile(int patientId) => records.Get(patientId);

    public Task<PatientRecordDto> UpdateProfile(int patientId, SavePatientRequest req) => records.Save(patientId, req);

    // ---------- Hành trình hôm nay ----------

    /// <summary>
    /// Lượt khám hôm nay của bệnh nhân (ưu tiên lượt chưa kết thúc; nếu đã Hoàn tất/Bỏ lượt vẫn trả về để app hiển thị kết quả).
    /// null = hôm nay chưa check-in.
    /// </summary>
    public async Task<PatientVisitDto?> Current(int patientId)
    {
        var today = clock.Today;
        var mine = await db.Visits.WithDetails().Where(v => v.PatientId == patientId && v.Date == today).ToListAsync();
        var v = mine.Where(x => x.Status is not (VisitStatus.Done or VisitStatus.Skipped)).OrderByDescending(x => x.CheckedInAt).FirstOrDefault()
             ?? mine.OrderByDescending(x => x.CheckedInAt).FirstOrDefault();
        return v == null ? null : await ToPatientVisit(v);
    }

    public async Task<PatientVisitDto> ToPatientVisit(Visit v)
    {
        // Tình hình phòng khám của bác sĩ được phân: số đang phục vụ + hàng đợi hiện tại
        var room = await db.Visits.AsNoTracking()
            .Where(x => x.DoctorId == v.DoctorId && x.Date == v.Date && x.Session == v.Session
                        && (x.Status == VisitStatus.Waiting || x.Status == VisitStatus.Called || x.Status == VisitStatus.Examining))
            .Select(x => new { x.Id, x.Status, x.QueueNumber, x.QueuedAt, x.IsPriority }).ToListAsync();
        var serving = room.FirstOrDefault(x => x.Status == VisitStatus.Examining) ?? room.FirstOrDefault(x => x.Status == VisitStatus.Called);
        // Cùng thứ tự với VisitMapper.InQueueOrder
        var waiting = room.Where(x => x.Status == VisitStatus.Waiting)
            .OrderByDescending(x => x.IsPriority).ThenBy(x => x.QueuedAt).ThenBy(x => x.QueueNumber).ThenBy(x => x.Id).ToList();
        // Số người phía trước + giờ dự kiến vào khám: cùng cách tính với phiếu check-in (QueueService.WaitingEstimates)
        WaitingEstimate? est = null;
        if (v.Status == VisitStatus.Waiting)
            (await queue.WaitingEstimates(v.Date, v.Session, v.DoctorId)).TryGetValue(v.Id, out est);
        int? ahead = est?.Ahead;
        return new PatientVisitDto(
            v.Id, v.QueueNumber, v.Status, v.Date, v.Session, sessionTime.LabelWithTime(v.Session),
            v.DoctorId, v.Doctor.FullName, v.Doctor.Title, v.Doctor.Specialty.Name,
            serving?.QueueNumber, ahead, waiting.Count, v.AbsentCount, v.ReturnedFromCls,
            v.ClsSlipNo, v.ClsOrderedAt, v.ClsOrders.OrderBy(o => o.Id).Select(VisitMapper.ToOrder).ToList(),
            v.CheckedInAt, v.CalledAt, v.StartedAt, v.CompletedAt,
            await settings.NearTurnThreshold(), await settings.AbsentLimit(),
            est?.EstimatedAt,
            v.Doctor.Room, v.Status == VisitStatus.Done ? v.Exam?.Diagnosis ?? v.Exam?.Conclusion : null,
            v.Appointment?.Code,
            v.ClsOrders.Any(o => !o.Status.IsFinal()) ? v.Appointment?.QrToken : null);
    }

    // ---------- Lịch sử ----------

    public Task<List<VisitHistoryItemDto>> History(int patientId) => exam.PatientHistory(patientId);

    /// <summary>Chi tiết một lượt khám của chính mình (kết luận, đơn thuốc, file CLS, tái khám — FR-BN-16).</summary>
    public async Task<VisitDetailDto> Detail(int patientId, int visitId)
    {
        var v = await LoadOwn(patientId, visitId);
        return await exam.ToDetail(v);
    }

    private async Task<Visit> LoadOwn(int patientId, int visitId)
        => await db.Visits.WithDetails().FirstOrDefaultAsync(v => v.Id == visitId && v.PatientId == patientId)
           ?? throw AppException.NotFound("lượt khám");
}
