using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// Hồ sơ bệnh nhân (mini-HIS): tra cứu, xem, cập nhật hành chính + tiền sử.
/// Dùng chung cho bệnh nhân tự sửa (app) và nhân viên (tiếp nhận / bác sĩ / quản trị).
/// </summary>
public class PatientRecordService(ClinicDbContext db, IClock clock)
{
    /// <summary>Mã bệnh nhân hiển thị, suy ra từ Id (không cần cột riêng): BN000123.</summary>
    public static string CodeOf(int patientId) => $"BN{patientId:D6}";

    private static readonly HashSet<string> BloodTypes = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

    public async Task<PatientRecordDto> Get(int patientId)
    {
        var p = await db.Patients.AsNoTracking().Include(x => x.User).FirstOrDefaultAsync(x => x.Id == patientId)
                ?? throw AppException.NotFound("hồ sơ bệnh nhân");
        var visits = db.Visits.Where(v => v.PatientId == patientId && v.Status == VisitStatus.Done);
        var count = await visits.CountAsync();
        var last = await visits.OrderByDescending(v => v.Date).Select(v => (DateOnly?)v.Date).FirstOrDefaultAsync();
        var body = await visits
            .Where(v => v.Exam != null && (v.Exam.HeightCm != null || v.Exam.WeightKg != null))
            .OrderByDescending(v => v.Date).ThenByDescending(v => v.Id)
            .Select(v => new { v.Date, v.Exam!.HeightCm, v.Exam.WeightKg })
            .FirstOrDefaultAsync();
        var latest = body == null ? null
            : new BodyMeasurementDto(body.HeightCm, body.WeightKg, VisitMapper.Bmi(body.WeightKg, body.HeightCm), body.Date);
        return ToRecord(p, count, last) with { LatestBody = latest };
    }

    /// <summary>
    /// Tra cứu theo họ tên (không dấu cũng được nhờ collation), SĐT, mã BN hoặc CCCD.
    /// Chuỗi rỗng → bệnh nhân cập nhật gần nhất.
    /// </summary>
    public async Task<List<PatientSearchItemDto>> Search(string? q, int take = 30)
    {
        take = Math.Clamp(take, 1, 100);
        var query = db.Patients.AsNoTracking().Include(p => p.User).AsQueryable();
        var kw = (q ?? "").Trim();
        if (kw.Length > 0)
        {
            var digits = new string(kw.Where(char.IsDigit).ToArray());
            int? idFromCode = kw.StartsWith("BN", StringComparison.OrdinalIgnoreCase) && int.TryParse(kw[2..], out var n) ? n : null;
            query = query.Where(p =>
                EF.Functions.Collate(p.FullName, "Latin1_General_CI_AI").Contains(kw)
                || (digits.Length >= 3 && p.User.Phone.Contains(digits))
                || (digits.Length >= 3 && p.IdentityNumber != null && p.IdentityNumber.Contains(digits))
                || (idFromCode != null && p.Id == idFromCode));
        }

        var list = await query
            .OrderByDescending(p => p.UpdatedAt ?? p.User.CreatedAt).ThenBy(p => p.FullName)
            .Take(take)
            .Select(p => new
            {
                P = p,
                p.User.Phone,
                Count = p.Visits.Count(v => v.Status == VisitStatus.Done),
                Last = p.Visits.Where(v => v.Status == VisitStatus.Done).OrderByDescending(v => v.Date).Select(v => (DateOnly?)v.Date).FirstOrDefault(),
            })
            .ToListAsync();

        var today = clock.Today;
        return list.Select(x => new PatientSearchItemDto(
            x.P.Id, CodeOf(x.P.Id), x.P.FullName, x.P.DateOfBirth, VisitMapper.Age(x.P, today), x.P.Gender, x.Phone,
            x.P.IdentityNumber, x.P.AllergyNote, x.Last, x.Count)).ToList();
    }

    public async Task<PatientRecordDto> Save(int patientId, SavePatientRequest req)
    {
        var p = await db.Patients.Include(x => x.User).FirstOrDefaultAsync(x => x.Id == patientId)
                ?? throw AppException.NotFound("hồ sơ bệnh nhân");

        if (req.DateOfBirth is { } dob && (dob > clock.Today || dob < clock.Today.AddYears(-130)))
            throw new AppException(ErrorCode.Validation, "Ngày sinh không hợp lệ");
        var blood = Clean(req.BloodType)?.ToUpperInvariant();
        if (blood != null && !BloodTypes.Contains(blood))
            throw new AppException(ErrorCode.Validation, "Nhóm máu không hợp lệ");
        var cccd = Clean(req.IdentityNumber);
        if (cccd != null && await db.Patients.AnyAsync(x => x.IdentityNumber == cccd && x.Id != patientId))
            throw new AppException(ErrorCode.Conflict, "Số CCCD này đã thuộc về hồ sơ bệnh nhân khác — kiểm tra lại để tránh trùng hồ sơ", 409);

        p.FullName = p.User.FullName = req.FullName.Trim();
        p.DateOfBirth = req.DateOfBirth;
        p.Gender = req.Gender;
        p.Address = Clean(req.Address);
        p.IdentityNumber = cccd;
        p.Occupation = Clean(req.Occupation);
        p.BloodType = blood;
        p.EmergencyContactName = Clean(req.EmergencyContactName);
        p.EmergencyContactPhone = Clean(req.EmergencyContactPhone);
        p.EmergencyContactRelation = Clean(req.EmergencyContactRelation);
        p.AllergyNote = Clean(req.AllergyNote);
        p.MedicalHistory = Clean(req.MedicalHistory);
        p.FamilyHistory = Clean(req.FamilyHistory);
        p.UpdatedAt = clock.Now;
        await db.SaveChangesAsync();
        return await Get(patientId);
    }

    /// <summary>
    /// Bệnh nhân quên mật khẩu, đến quầy (đã đối chiếu giấy tờ): đặt mật khẩu tạm ngẫu nhiên theo quy tắc mật khẩu bệnh nhân,
    /// trả về một lần để nhân viên đọc cho bệnh nhân; bệnh nhân đăng nhập rồi đổi lại trên app.
    /// </summary>
    public async Task<ResetPasswordResult> ResetPassword(int patientId)
    {
        var p = await db.Patients.Include(x => x.User).FirstOrDefaultAsync(x => x.Id == patientId)
                ?? throw AppException.NotFound("hồ sơ bệnh nhân");
        var password = TempPassword();
        p.User.PasswordHash = AuthService.HashPassword(password);
        await db.SaveChangesAsync();
        return new ResetPasswordResult(password);
    }

    /// <summary>Dạng "Mk#4827": dễ đọc qua lời nói, đủ chữ hoa, chữ thường, số, ký tự đặc biệt (PasswordRule). Bỏ các chữ dễ nhầm (I, l, O, o).</summary>
    private static string TempPassword()
    {
        const string upper = "ABCDEFGHJKLMNPQRSTUVWXYZ", lower = "abcdefghjkmnpqrstuvwxyz";
        static int R(int min, int max) => System.Security.Cryptography.RandomNumberGenerator.GetInt32(min, max);
        return $"{upper[R(0, upper.Length)]}{lower[R(0, lower.Length)]}#{R(1000, 10000)}";
    }

    public PatientRecordDto ToRecord(Patient p, int visitCount, DateOnly? lastVisit) => new(
        p.Id, CodeOf(p.Id), p.User.Phone, p.FullName, p.DateOfBirth, VisitMapper.Age(p, clock.Today), p.Gender,
        p.Address, p.IdentityNumber, p.Occupation, p.BloodType, p.EmergencyContactName, p.EmergencyContactPhone, p.EmergencyContactRelation,
        p.AllergyNote, p.MedicalHistory, p.FamilyHistory, p.User.CreatedAt, p.UpdatedAt, visitCount, lastVisit);

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
}
