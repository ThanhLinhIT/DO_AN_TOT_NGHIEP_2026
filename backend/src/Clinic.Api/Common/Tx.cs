using System.Data;
using Clinic.Api.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Common;

/// <summary>
/// Chạy một khối nghiệp vụ trong transaction Serializable và tự thử lại khi SQL Server báo deadlock (1205)
/// hoặc lỗi cập nhật đồng thời. Dùng cho các bước đọc-rồi-ghi phải nhất quán: kiểm tra ngưỡng (BR-02),
/// phân bác sĩ (BR-05), gọi bệnh nhân (BR-09), chuyển hàng đợi (BR-12).
/// </summary>
public static class Tx
{
    private const int MaxAttempts = 6;

    public static async Task<T> Serializable<T>(ClinicDbContext db, Func<Task<T>> body)
    {
        for (var attempt = 1; ; attempt++)
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
            try
            {
                var result = await body();
                await tx.CommitAsync();
                return result;
            }
            catch (Exception ex) when (attempt < MaxAttempts && IsRetryable(ex))
            {
                await tx.RollbackAsync();
                db.ChangeTracker.Clear();
                await Task.Delay(Random.Shared.Next(10, 40) * attempt); // lùi ngẫu nhiên để các giao dịch không va lại cùng lúc
            }
            catch
            {
                // Lỗi nghiệp vụ: transaction rollback → bỏ các thay đổi còn trong bộ nhớ để lần đọc sau khớp CSDL
                db.ChangeTracker.Clear();
                throw;
            }
        }
    }

    public static Task Serializable(ClinicDbContext db, Func<Task> body)
        => Serializable(db, async () => { await body(); return 0; });

    private static bool IsRetryable(Exception ex)
    {
        // SqlException có thể bị bọc nhiều lớp (InvalidOperationException → DbUpdateException → SqlException)
        for (var e = ex; e != null; e = e.InnerException)
        {
            if (e is DbUpdateConcurrencyException) return true;
            if (e is SqlException { Number: 1205 or 3960 }) return true; // 1205 deadlock; 3960 snapshot conflict
        }
        return false;
    }
}
