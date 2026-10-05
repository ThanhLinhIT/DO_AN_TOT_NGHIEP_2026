using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Data;

/// <summary>
/// Chuyển file KQ CLS tải lên từ phiên bản cũ (lưu trên đĩa, Clinic:UploadDir) vào CSDL.
/// Chạy lúc khởi động, idempotent: chỉ xử lý dòng còn StoredName; chuyển xong đặt StoredName = null.
/// File trên đĩa được giữ lại — xóa thủ công sau khi đã kiểm tra và sao lưu CSDL.
/// </summary>
public static class LegacyFileImporter
{
    public static async Task ImportAsync(ClinicDbContext db, string uploadDir, ILogger logger)
    {
        var pending = await db.ClsFiles.Where(f => f.StoredName != null && f.Content == null).ToListAsync();
        if (pending.Count == 0) return;

        var dir = Path.IsPathRooted(uploadDir) ? uploadDir : Path.Combine(AppContext.BaseDirectory, uploadDir);
        var imported = 0;
        foreach (var f in pending)
        {
            var path = Path.Combine(dir, Path.GetFileName(f.StoredName!)); // GetFileName: chặn path traversal từ dữ liệu cũ
            if (!File.Exists(path))
            {
                logger.LogWarning("Không tìm thấy file cũ {Path} của ClsFile {Id} — giữ nguyên để xử lý thủ công", path, f.Id);
                continue;
            }
            f.Content = new ClsFileContent { Data = await File.ReadAllBytesAsync(path) };
            f.ContentType = FileService.SafeContentType(f.FileName); // bỏ ContentType client gửi ở bản cũ
            f.StoredName = null;
            await db.SaveChangesAsync(); // từng file một: file lớn không dồn hết vào một giao dịch
            imported++;
        }
        logger.LogInformation("Đã chuyển {Imported}/{Total} file KQ CLS từ {Dir} vào CSDL", imported, pending.Count, dir);
    }
}
