using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>Map Visit → DTO và query chuẩn có đủ Include (dùng chung cho hàng đợi bác sĩ, admin, bệnh nhân).</summary>
public static class VisitMapper
{
    public static IQueryable<Visit> WithDetails(this IQueryable<Visit> q) => q
        .Include(v => v.Patient).ThenInclude(p => p.User)
        .Include(v => v.Appointment)
        .Include(v => v.Doctor).ThenInclude(d => d.Specialty)
        .Include(v => v.ClsOrders).ThenInclude(o => o.ClsService)
        .Include(v => v.ClsOrders).ThenInclude(o => o.PerformedBy)
        .Include(v => v.ClsFiles)
        .Include(v => v.Exam);

    /// <summary>
    /// Thứ tự trong hàng đợi: đối tượng ưu tiên trước (Luật KB,CB), rồi theo mốc QueuedAt, hòa → số nhỏ hơn, rồi Id (BR-06, BR-12).
    /// </summary>
    public static IOrderedQueryable<Visit> InQueueOrder(this IQueryable<Visit> q)
        => q.OrderByDescending(v => v.IsPriority).ThenBy(v => v.QueuedAt).ThenBy(v => v.QueueNumber).ThenBy(v => v.Id);

    public static int? Age(Patient p, DateOnly today)
    {
        if (p.DateOfBirth is not { } dob) return null;
        var age = today.Year - dob.Year;
        if (today < dob.AddYears(age)) age--;
        return age;
    }

    public static VisitItemDto ToItem(Visit v, DateOnly today) => new(
        v.Id, v.QueueNumber, v.Status, v.PatientId, v.Patient.FullName, Age(v.Patient, today), v.Patient.Gender, v.Patient.AllergyNote,
        v.CheckedInAt, v.QueuedAt, v.CalledAt, v.StartedAt, v.CompletedAt,
        v.AbsentCount, v.ReturnedFromCls, v.NearTurnNotified, v.ClsSlipNo, v.ClsOrderedAt,
        v.ClsOrders.OrderBy(o => o.Id).Select(ToOrder).ToList(), v.ClsFiles.Count, v.ArrivedLate, v.Appointment.ExpectedAt,
        v.Appointment.AssignedAtCounter, v.Appointment.SymptomNote, v.IsPriority, v.PriorityReason);

    public static ClsOrderDto ToOrder(ClsOrder o)
        => new(o.Id, o.ClsServiceId, o.ClsService.Code, o.ClsService.Name, o.ClsService.Group, o.ClsService.Place, o.Note,
            o.Status, o.OrderedAt, o.StartedAt, o.CompletedAt, o.ResultNote, o.PerformedBy?.FullName);

    /// <summary>Chỉ định đã kết thúc (có kết quả hoặc không thực hiện) — trạng thái cuối, không đổi được nữa.</summary>
    public static bool IsFinal(this ClsOrderStatus s) => s is ClsOrderStatus.Done or ClsOrderStatus.NotPerformed;

    public static ClsFileDto ToFile(ClsFile f) => new(f.Id, f.FileName, f.ContentType, f.SizeBytes, f.UploadedAt, f.ClsOrderId);

    public static ExamDto? ToExam(ExamRecord? e) => e == null ? null
        : new(e.Symptoms, e.Diagnosis, e.Conclusion, e.Advice, e.Prescription, e.RecheckDate, e.RecheckNote, e.UpdatedAt,
            e.Pulse, e.Temperature, e.BpSystolic, e.BpDiastolic, e.RespiratoryRate, e.SpO2, e.WeightKg, e.HeightCm, Bmi(e.WeightKg, e.HeightCm));

    /// <summary>BMI = cân nặng (kg) / chiều cao (m)², làm tròn 1 chữ số.</summary>
    public static decimal? Bmi(decimal? kg, decimal? cm)
        => kg is > 0 && cm is > 0 ? Math.Round(kg.Value / (cm.Value / 100m * (cm.Value / 100m)), 1) : null;

    /// <summary>Lượt khám đầy đủ (cần query qua <see cref="WithDetails"/>).</summary>
    public static VisitDetailDto ToDetail(Visit v, DateOnly today) => new(
        v.Id, v.QueueNumber, v.Status, v.Date, v.Session,
        v.PatientId, PatientRecordService.CodeOf(v.PatientId), v.Patient.FullName, Age(v.Patient, today), v.Patient.Gender, v.Patient.AllergyNote, PatientRecordService.PhoneOf(v.Patient.User?.Phone),
        v.DoctorId, v.Doctor.Code, v.Doctor.FullName, v.Doctor.Title, v.Doctor.Specialty.Name,
        v.CheckedInAt, v.CalledAt, v.StartedAt, v.CompletedAt,
        v.AbsentCount, v.ReturnedFromCls, v.ClsSlipNo, v.ClsOrderedAt,
        v.ClsOrders.OrderBy(o => o.Id).Select(ToOrder).ToList(),
        v.ClsFiles.OrderBy(f => f.Id).Select(ToFile).ToList(),
        ToExam(v.Exam), v.Appointment?.SymptomNote, v.Doctor.Room, v.IsPriority ? v.PriorityReason : null, v.Appointment?.Code);

    public static VisitHistoryItemDto ToHistoryItem(Visit v) => new(
        v.Id, v.Date, v.Session, v.Doctor.FullName, v.Doctor.Specialty.Name, v.Status,
        v.Exam?.Diagnosis, v.Exam?.Conclusion, v.Exam?.RecheckDate, v.ClsOrders.Count, v.ClsFiles.Count, v.CompletedAt,
        v.QueueNumber, v.PatientId, v.Patient.FullName,
        v.Exam?.Prescription?.Split('\n').Count(l => !string.IsNullOrWhiteSpace(l)) ?? 0);

    public static string No(int queueNumber) => queueNumber.ToString("D2");
}
