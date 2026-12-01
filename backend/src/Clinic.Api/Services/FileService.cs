using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// File kết quả CLS (PDF/JPG/PNG ≤ MaxFileMb — NFR-08). Nội dung lưu trong CSDL (bảng ClsFileContents, varbinary) cùng
/// giao dịch với metadata (ClsFiles): sao lưu CSDL là đủ, không có file mồ côi trên đĩa. Khi xem, API trả base64.
/// Người tải lên là kỹ thuật viên CLS (<see cref="ClsLabService"/>); bác sĩ và bệnh nhân chỉ xem.
/// </summary>
public class FileService(ClinicDbContext db, IClock clock, SettingsService settings)
{
    private static readonly Dictionary<string, string> AllowedTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = "application/pdf",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".png"] = "image/png",
    };

    /// <summary>
    /// Kiểm tra loại + dung lượng + chữ ký nội dung rồi thêm file vào lượt khám (chưa SaveChanges — nơi gọi lưu cùng nghiệp vụ).
    /// </summary>
    public async Task<ClsFile> Build(int visitId, int? orderId, int userId, string fileName, long length, Stream content)
    {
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
            VisitId = visitId, ClsOrderId = orderId, FileName = Path.GetFileName(fileName), ContentType = contentType,
            SizeBytes = data.Length, UploadedAt = clock.Now, UploadedByUserId = userId,
            Content = new ClsFileContent { Data = data },
        };
        db.ClsFiles.Add(f);
        return f;
    }

    /// <summary>
    /// Xem file (nội dung base64): bệnh nhân chỉ file của lượt khám mình (BR-13); bác sĩ file của lượt mình phụ trách
    /// hoặc của bệnh nhân mình đang khám; KTV file của lượt có chỉ định thuộc nhóm phòng mình;
    /// admin/tiếp nhận không có quyền xem nội dung y khoa.
    /// </summary>
    public async Task<ClsFileContentDto> Open(CurrentUser me, int fileId)
    {
        var f = await db.ClsFiles.AsNoTracking().Include(x => x.Visit).FirstOrDefaultAsync(x => x.Id == fileId) ?? throw AppException.NotFound("file");
        var allowed = me.Role switch
        {
            UserRole.Patient => f.Visit.PatientId == me.PatientId,
            UserRole.Doctor => f.Visit.DoctorId == me.DoctorId || await db.Visits.AnyAsync(x => x.PatientId == f.Visit.PatientId && x.DoctorId == me.DoctorId),
            UserRole.ClsTech => await db.Users.Where(u => u.Id == me.UserId).Select(u => u.ClsGroup).FirstOrDefaultAsync() is { } g
                                && await db.ClsOrders.AnyAsync(o => o.VisitId == f.VisitId && o.ClsService.Group == g),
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
