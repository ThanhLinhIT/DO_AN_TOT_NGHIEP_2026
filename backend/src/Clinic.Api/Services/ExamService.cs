using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// BS-03: nhập nội dung khám, hoàn tất lượt khám (BR-10), lịch sử khám.
/// Lưu nháp được nhiều lần khi Đang khám / Chờ KQ CLS; sau Hoàn tất mọi chỉnh sửa bị từ chối (EXAM_LOCKED).
/// </summary>
public class ExamService(ClinicDbContext db, IClock clock, SettingsService settings, QueueService queue, NotificationService notify)
{
    /// <summary>Chi tiết lượt khám của bác sĩ đang đăng nhập (FR-BS-02: không xem được lượt của bác sĩ khác).</summary>
    public async Task<VisitDetailDto> Get(int doctorId, int visitId)
        => await ToDetail(await LoadOwnFull(doctorId, visitId));

    /// <summary>Lưu nháp nội dung khám. Cho phép khi Đang khám hoặc Chờ KQ CLS (bác sĩ ghi trước triệu chứng/chẩn đoán sơ bộ).</summary>
    public async Task<VisitDetailDto> Save(int doctorId, int visitId, ExamRequest req)
    {
        var v = await LoadOwnFull(doctorId, visitId);
        EnsureEditable(v);
        Apply(v, req);
        await db.SaveChangesAsync();
        return await ToDetail(v);
    }

    /// <summary>
    /// BR-10: hoàn tất lượt khám. Chỉ khi Đang khám; kết luận bắt buộc (TC-EX-01). Nội dung gửi kèm (nếu có) được lưu trước khi khóa.
    /// Sau khi Hoàn tất: thông báo bệnh nhân, đẩy VisitChanged + QueueChanged (bác sĩ rảnh để gọi người tiếp theo).
    /// </summary>
    public async Task<VisitDetailDto> Complete(int doctorId, int visitId, ExamRequest? req)
    {
        var v = await LoadOwnFull(doctorId, visitId);
        EnsureEditable(v);
        if (v.Status != VisitStatus.Examining)
            throw new AppException(ErrorCode.InvalidState, "Chỉ hoàn tất được khi bệnh nhân đang khám — nếu đang chờ kết quả CLS, hãy gọi lại bệnh nhân sau khi có kết quả");
        if (req != null) Apply(v, req);
        var exam = v.Exam;
        if (exam == null || string.IsNullOrWhiteSpace(exam.Conclusion))
            throw new AppException(ErrorCode.ConclusionRequired, "Kết luận khám là bắt buộc trước khi hoàn tất");
        if (exam.RecheckDate is { } rd && rd <= clock.Today)
            throw new AppException(ErrorCode.Validation, "Ngày tái khám phải sau hôm nay");

        v.Status = VisitStatus.Done;
        v.CompletedAt = clock.Now;
        await db.SaveChangesAsync();

        await notify.Send(v.PatientId, NotificationType.Completed, "Lượt khám đã hoàn tất",
            $"BS. {v.Doctor.FullName} đã kết luận: {Truncate(exam.Conclusion.Trim().TrimEnd('.'), 120)}. Xem chi tiết kết luận, đơn thuốc và lời dặn trong Lịch sử khám.", v.Id);
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        await queue.AfterQueueChanged(v.DoctorId, v.Date, v.Session);
        return await ToDetail(v);
    }

    /// <summary>Các lượt Hoàn tất / Bỏ lượt của bác sĩ trong ngày (mặc định hôm nay), mới nhất trước.</summary>
    public async Task<List<VisitHistoryItemDto>> RecentDone(int doctorId, DateOnly? date)
    {
        var day = date ?? clock.Today;
        var list = await db.Visits.WithDetails()
            .Where(v => v.DoctorId == doctorId && v.Date == day && (v.Status == VisitStatus.Done || v.Status == VisitStatus.Skipped))
            .OrderByDescending(v => v.CompletedAt).ThenByDescending(v => v.Id).ToListAsync();
        return list.Select(VisitMapper.ToHistoryItem).ToList();
    }

    /// <summary>BS-04: các lượt Hoàn tất của bác sĩ còn trong hạn đính kèm bổ sung file KQ CLS (BR-11), mới nhất trước.</summary>
    public async Task<List<VisitHistoryItemDto>> Attachable(int doctorId)
    {
        var days = await settings.ClsAttachDays();
        var since = clock.Now.AddDays(-days);
        var list = await db.Visits.WithDetails()
            .Where(v => v.DoctorId == doctorId && v.Status == VisitStatus.Done && v.CompletedAt >= since)
            .OrderByDescending(v => v.CompletedAt).ThenByDescending(v => v.Id).ToListAsync();
        return list.Select(v => VisitMapper.ToHistoryItem(v, v.CompletedAt!.Value.AddDays(days))).ToList();
    }

    /// <summary>Lịch sử các lượt khám Hoàn tất của một bệnh nhân, mới nhất trước (FR-BS-11 bác sĩ xem; FR-BN-15 bệnh nhân xem của mình).</summary>
    public async Task<List<VisitHistoryItemDto>> PatientHistory(int patientId, int? excludeVisitId = null)
    {
        var list = await db.Visits.WithDetails()
            .Where(v => v.PatientId == patientId && v.Status == VisitStatus.Done && v.Id != excludeVisitId)
            .OrderByDescending(v => v.CompletedAt).ThenByDescending(v => v.Id).ToListAsync();
        return list.Select(VisitMapper.ToHistoryItem).ToList();
    }

    /// <summary>Nhân viên xem chi tiết một lượt khám đã kết thúc trong hồ sơ bệnh nhân (chỉ đọc).</summary>
    public async Task<VisitDetailDto> GetFromRecord(int patientId, int visitId)
    {
        var v = await db.Visits.WithDetails().FirstOrDefaultAsync(x => x.Id == visitId && x.PatientId == patientId)
                ?? throw AppException.NotFound("lượt khám");
        return await ToDetail(v);
    }

    /// <summary>Chi tiết một lượt khám bất kỳ mà bác sĩ được xem: lượt của mình, hoặc lượt Hoàn tất của bệnh nhân mình đang khám (lịch sử).</summary>
    public async Task<VisitDetailDto> GetForDoctor(int doctorId, int visitId)
    {
        var v = await db.Visits.WithDetails().FirstOrDefaultAsync(x => x.Id == visitId) ?? throw AppException.NotFound("lượt khám");
        if (v.DoctorId != doctorId)
        {
            // Lịch sử: chỉ xem được lượt đã Hoàn tất của bệnh nhân đang có lượt với mình
            var treating = v.Status == VisitStatus.Done && await db.Visits.AnyAsync(x => x.PatientId == v.PatientId && x.DoctorId == doctorId);
            if (!treating) throw AppException.NotFound("lượt khám");
        }
        return await ToDetail(v);
    }

    /// <summary>BR-11: còn trong hạn bổ sung file CLS sau Hoàn tất. Chưa hoàn tất → luôn được.</summary>
    public async Task<bool> CanAttach(Visit v)
    {
        if (v.Status is VisitStatus.Examining or VisitStatus.WaitingCls) return true;
        if (v.Status != VisitStatus.Done || v.CompletedAt == null) return false;
        return v.CompletedAt.Value.AddDays(await settings.ClsAttachDays()) >= clock.Now;
    }

    public async Task<VisitDetailDto> ToDetail(Visit v) => VisitMapper.ToDetail(v, clock.Today, await CanAttach(v));

    // ----- helpers -----

    public async Task<Visit> LoadOwnFull(int doctorId, int visitId)
        => await db.Visits.WithDetails().FirstOrDefaultAsync(v => v.Id == visitId && v.DoctorId == doctorId)
           ?? throw AppException.NotFound("lượt khám trong hàng đợi của bạn");

    private static void EnsureEditable(Visit v)
    {
        if (v.Status is VisitStatus.Done or VisitStatus.Skipped)
            throw new AppException(ErrorCode.ExamLocked, "Lượt khám đã hoàn tất — nội dung khám không thể chỉnh sửa (BR-10)");
        if (v.Status is not (VisitStatus.Examining or VisitStatus.WaitingCls))
            throw new AppException(ErrorCode.InvalidState, "Chỉ nhập nội dung khám khi bệnh nhân đang khám hoặc đang chờ kết quả CLS");
    }

    private void Apply(Visit v, ExamRequest req)
    {
        var e = v.Exam ??= new ExamRecord { VisitId = v.Id };
        e.Symptoms = Clean(req.Symptoms);
        e.Diagnosis = Clean(req.Diagnosis);
        e.Conclusion = Clean(req.Conclusion);
        e.Advice = Clean(req.Advice);
        e.Prescription = Clean(req.Prescription);
        e.RecheckDate = req.RecheckDate;
        e.RecheckNote = Clean(req.RecheckNote);
        if (req.BpSystolic is { } sys && req.BpDiastolic is { } dia && dia >= sys)
            throw new AppException(ErrorCode.Validation, "Huyết áp tâm trương phải nhỏ hơn tâm thu");
        e.Pulse = req.Pulse;
        e.Temperature = req.Temperature is { } t ? Math.Round(t, 1) : null;
        e.BpSystolic = req.BpSystolic;
        e.BpDiastolic = req.BpDiastolic;
        e.RespiratoryRate = req.RespiratoryRate;
        e.SpO2 = req.SpO2;
        e.WeightKg = req.WeightKg is { } w ? Math.Round(w, 1) : null;
        e.HeightCm = req.HeightCm is { } h ? Math.Round(h, 1) : null;
        e.UpdatedAt = clock.Now;
    }

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    private static string Truncate(string s, int max) => s.Length <= max ? s : s[..max] + "…";
}
