using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// BS-04: đính kèm kết quả CLS (PDF/JPG/PNG ≤ MaxFileMb — NFR-08).
/// Nội dung file lưu trong CSDL (bảng ClsFileContents, varbinary) cùng giao dịch với metadata (ClsFiles):
/// sao lưu CSDL là đủ, không có file mồ côi trên đĩa. Khi xem, API trả nội dung dạng base64.
/// Bổ sung sau Hoàn tất được trong ClsAttachDays ngày (BR-11) và bệnh nhân được báo (FR-BS-10).
/// </summary>
public class FileService(ClinicDbContext db, IClock clock, SettingsService settings, ExamService exam, NotificationService notify)
{
    private static readonly Dictionary<string, string> AllowedTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = "application/pdf",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".png"] = "image/png",
    };

    /// <summary>Đính kèm một file vào lượt khám của bác sĩ đang đăng nhập.</summary>
    public async Task<ClsFileDto> Attach(int doctorId, int userId, int visitId, string fileName, long length, Stream content)
    {
        var v = await exam.LoadOwnFull(doctorId, visitId);
        if (v.Status is VisitStatus.Waiting or VisitStatus.Called or VisitStatus.Skipped)
            throw new AppException(ErrorCode.InvalidState, "Chỉ đính kèm kết quả CLS cho lượt đang khám, chờ KQ CLS hoặc đã hoàn tất");
        if (!await exam.CanAttach(v))
            throw new AppException(ErrorCode.AttachExpired, $"Đã quá {await settings.ClsAttachDays()} ngày kể từ khi hoàn tất — không thể bổ sung kết quả CLS (BR-11)");

        var contentType = ContentTypeOf(fileName)
            ?? throw new AppException(ErrorCode.FileType, "Chỉ chấp nhận file PDF, JPG hoặc PNG");
        var maxBytes = await settings.MaxFileMb() * 1024L * 1024L;
        if (length <= 0) throw new AppException(ErrorCode.Validation, "File rỗng");
        if (length > maxBytes)
            throw new AppException(ErrorCode.FileTooLarge, $"File vượt quá {maxBytes / 1024 / 1024}MB");

        var data = await ReadAll(content, maxBytes);
        // Kiểm tra nội dung thật, không tin phần mở rộng hay Content-Type do client gửi:
        // file HTML đổi tên .png mà được hiển thị như HTML sẽ chạy script trên domain của hệ thống.
        if (!HasSignature(data, contentType))
            throw new AppException(ErrorCode.FileType, "Nội dung file không đúng định dạng PDF, JPG hoặc PNG");

        var f = new ClsFile
        {
            VisitId = v.Id, FileName = Path.GetFileName(fileName), ContentType = contentType,
            SizeBytes = data.Length, UploadedAt = clock.Now, UploadedByUserId = userId,
            Content = new ClsFileContent { Data = data },
        };
        db.ClsFiles.Add(f);
        await db.SaveChangesAsync(); // metadata + nội dung trong cùng một giao dịch

        // FR-BS-10: bổ sung sau khi đã hoàn tất → bệnh nhân được báo có kết quả mới
        if (v.Status == VisitStatus.Done)
            await notify.Send(v.PatientId, NotificationType.ClsFileAdded, "Có kết quả cận lâm sàng mới",
                $"BS. {v.Doctor.FullName} vừa bổ sung file \"{f.FileName}\" vào lượt khám ngày {v.Date:dd/MM/yyyy}. Xem trong Lịch sử khám.", v.Id);
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        return VisitMapper.ToFile(f);
    }

    /// <summary>Xoá file đã đính kèm (bác sĩ phụ trách lượt khám; cùng điều kiện thời hạn BR-11). Nội dung xoá theo (cascade).</summary>
    public async Task Delete(int doctorId, int fileId)
    {
        var f = await db.ClsFiles.Include(x => x.Visit).FirstOrDefaultAsync(x => x.Id == fileId && x.Visit.DoctorId == doctorId)
            ?? throw AppException.NotFound("file đính kèm");
        if (!await exam.CanAttach(f.Visit))
            throw new AppException(ErrorCode.AttachExpired, "Đã quá hạn chỉnh sửa kết quả CLS của lượt khám này (BR-11)");
        db.ClsFiles.Remove(f);
        await db.SaveChangesAsync();
        await notify.PushVisitChanged(f.Visit.PatientId, f.Visit.Id, f.Visit.Status);
    }

    /// <summary>
    /// Xem file (nội dung base64): bệnh nhân chỉ file của lượt khám mình (BR-13); bác sĩ file của lượt mình phụ trách
    /// hoặc của bệnh nhân mình đang khám; admin/tiếp nhận không có quyền xem nội dung y khoa.
    /// </summary>
    public async Task<ClsFileContentDto> Open(CurrentUser me, int fileId)
    {
        var f = await db.ClsFiles.AsNoTracking().Include(x => x.Visit).FirstOrDefaultAsync(x => x.Id == fileId) ?? throw AppException.NotFound("file");
        var allowed = me.Role switch
        {
            UserRole.Patient => f.Visit.PatientId == me.PatientId,
            UserRole.Doctor => f.Visit.DoctorId == me.DoctorId || await db.Visits.AnyAsync(x => x.PatientId == f.Visit.PatientId && x.DoctorId == me.DoctorId),
            _ => false,
        };
        if (!allowed) throw AppException.NotFound("file");

        // Chỉ đọc cột nhị phân ở đây — các truy vấn danh sách không chạm tới bảng ClsFileContents
        var data = await db.ClsFileContents.Where(c => c.ClsFileId == fileId).Select(c => c.Data).FirstOrDefaultAsync()
            ?? throw AppException.NotFound("nội dung file");
        return new ClsFileContentDto(f.Id, f.FileName, SafeContentType(f.FileName), data.LongLength, Convert.ToBase64String(data));
    }

    /// <summary>Kiểu nội dung theo đuôi file; null nếu không thuộc PDF/JPG/PNG.</summary>
    public static string? ContentTypeOf(string fileName)
        => AllowedTypes.TryGetValue(Path.GetExtension(fileName), out var type) ? type : null;

    /// <summary>Kiểu trả về khi xem: suy từ đuôi file, không dùng giá trị client từng gửi; ngoài danh sách → nhị phân.</summary>
    public static string SafeContentType(string fileName) => ContentTypeOf(fileName) ?? "application/octet-stream";

    /// <summary>Chữ ký đầu file (magic bytes) theo loại đã khai báo.</summary>
    public static bool HasSignature(ReadOnlySpan<byte> data, string contentType)
    {
        ReadOnlySpan<byte> expected = contentType switch
        {
            "application/pdf" => "%PDF-"u8,
            "image/png" => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A],
            "image/jpeg" => [0xFF, 0xD8, 0xFF],
            _ => [],
        };
        return !expected.IsEmpty && data.StartsWith(expected);
    }

    /// <summary>Đọc toàn bộ stream, chặn khi vượt giới hạn (không tin độ dài client khai báo).</summary>
    private static async Task<byte[]> ReadAll(Stream content, long maxBytes)
    {
        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await content.ReadAsync(chunk)) > 0)
        {
            if (buffer.Length + read > maxBytes)
                throw new AppException(ErrorCode.FileTooLarge, $"File vượt quá {maxBytes / 1024 / 1024}MB");
            buffer.Write(chunk, 0, read);
        }
        return buffer.ToArray();
    }
}
