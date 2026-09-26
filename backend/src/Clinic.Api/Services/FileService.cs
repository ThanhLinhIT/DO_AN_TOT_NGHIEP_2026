using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Clinic.Api.Services;

/// <summary>
/// BS-04: đính kèm kết quả CLS (PDF/JPG/PNG ≤ MaxFileMb — NFR-08). File lưu trên đĩa dưới tên GUID, metadata trong bảng ClsFiles.
/// Bổ sung sau Hoàn tất được trong ClsAttachDays ngày (BR-11) và bệnh nhân được báo (FR-BS-10).
/// </summary>
public class FileService(ClinicDbContext db, IClock clock, IOptions<ClinicOptions> options, SettingsService settings, ExamService exam, NotificationService notify)
{
    private static readonly Dictionary<string, string> AllowedTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = "application/pdf",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".png"] = "image/png",
    };

    public string UploadDir => Path.IsPathRooted(options.Value.UploadDir) ? options.Value.UploadDir : Path.Combine(AppContext.BaseDirectory, options.Value.UploadDir);

    /// <summary>Đính kèm một file vào lượt khám của bác sĩ đang đăng nhập.</summary>
    public async Task<ClsFileDto> Attach(int doctorId, int userId, int visitId, string fileName, string? contentType, long length, Stream content)
    {
        var v = await exam.LoadOwnFull(doctorId, visitId);
        if (v.Status is VisitStatus.Waiting or VisitStatus.Called or VisitStatus.Skipped)
            throw new AppException(ErrorCode.InvalidState, "Chỉ đính kèm kết quả CLS cho lượt đang khám, chờ KQ CLS hoặc đã hoàn tất");
        if (!await exam.CanAttach(v))
            throw new AppException(ErrorCode.AttachExpired, $"Đã quá {await settings.ClsAttachDays()} ngày kể từ khi hoàn tất — không thể bổ sung kết quả CLS (BR-11)");

        var ext = Path.GetExtension(fileName);
        if (string.IsNullOrEmpty(ext) || !AllowedTypes.TryGetValue(ext, out var canonicalType))
            throw new AppException(ErrorCode.FileType, "Chỉ chấp nhận file PDF, JPG hoặc PNG");
        var maxMb = await settings.MaxFileMb();
        if (length <= 0) throw new AppException(ErrorCode.Validation, "File rỗng");
        if (length > maxMb * 1024L * 1024L)
            throw new AppException(ErrorCode.FileTooLarge, $"File vượt quá {maxMb}MB");

        Directory.CreateDirectory(UploadDir);
        var stored = Guid.NewGuid().ToString("N") + ext.ToLowerInvariant();
        await using (var fs = File.Create(Path.Combine(UploadDir, stored)))
            await content.CopyToAsync(fs);

        var f = new ClsFile
        {
            VisitId = v.Id, FileName = Path.GetFileName(fileName), StoredName = stored,
            ContentType = string.IsNullOrWhiteSpace(contentType) ? canonicalType : contentType,
            SizeBytes = length, UploadedAt = clock.Now, UploadedByUserId = userId,
        };
        db.ClsFiles.Add(f);
        await db.SaveChangesAsync();

        // FR-BS-10: bổ sung sau khi đã hoàn tất → bệnh nhân được báo có kết quả mới
        if (v.Status == VisitStatus.Done)
            await notify.Send(v.PatientId, NotificationType.ClsFileAdded, "Có kết quả cận lâm sàng mới",
                $"BS. {v.Doctor.FullName} vừa bổ sung file \"{f.FileName}\" vào lượt khám ngày {v.Date:dd/MM/yyyy}. Xem trong Lịch sử khám.", v.Id);
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        return VisitMapper.ToFile(f);
    }

    /// <summary>Xoá file đã đính kèm (bác sĩ phụ trách lượt khám; cùng điều kiện thời hạn BR-11).</summary>
    public async Task Delete(int doctorId, int fileId)
    {
        var f = await db.ClsFiles.Include(x => x.Visit).FirstOrDefaultAsync(x => x.Id == fileId && x.Visit.DoctorId == doctorId)
            ?? throw AppException.NotFound("file đính kèm");
        if (!await exam.CanAttach(f.Visit))
            throw new AppException(ErrorCode.AttachExpired, "Đã quá hạn chỉnh sửa kết quả CLS của lượt khám này (BR-11)");
        db.ClsFiles.Remove(f);
        await db.SaveChangesAsync();
        TryDeleteFromDisk(f.StoredName);
        await notify.PushVisitChanged(f.Visit.PatientId, f.Visit.Id, f.Visit.Status);
    }

    /// <summary>
    /// Tải file: bệnh nhân chỉ file của lượt khám mình (BR-13); bác sĩ file của lượt mình phụ trách hoặc của bệnh nhân mình đang khám;
    /// admin/tiếp nhận không có quyền xem nội dung y khoa.
    /// </summary>
    public async Task<(ClsFile file, string path)> Open(CurrentUser me, int fileId)
    {
        var f = await db.ClsFiles.Include(x => x.Visit).FirstOrDefaultAsync(x => x.Id == fileId) ?? throw AppException.NotFound("file");
        var allowed = me.Role switch
        {
            UserRole.Patient => f.Visit.PatientId == me.PatientId,
            UserRole.Doctor => f.Visit.DoctorId == me.DoctorId || await db.Visits.AnyAsync(x => x.PatientId == f.Visit.PatientId && x.DoctorId == me.DoctorId),
            _ => false,
        };
        if (!allowed) throw AppException.NotFound("file");
        var path = Path.Combine(UploadDir, f.StoredName);
        if (!File.Exists(path)) throw AppException.NotFound("file trên máy chủ");
        return (f, path);
    }

    private void TryDeleteFromDisk(string storedName)
    {
        try { File.Delete(Path.Combine(UploadDir, storedName)); }
        catch (IOException) { /* metadata đã xoá; file mồ côi không ảnh hưởng nghiệp vụ */ }
    }
}
