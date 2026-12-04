using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Common;

/// <summary>Đổi mọi exception thành JSON { code, message } để frontend xử lý thống nhất.</summary>
public class ErrorHandlingMiddleware(RequestDelegate next, ILogger<ErrorHandlingMiddleware> logger)
{
    // Cùng quy ước với phản hồi thành công (Program.cs): camelCase, enum dạng chữ, bỏ trường null —
    // để "data" kèm lỗi (ví dụ danh sách hồ sơ trùng) đọc được như mọi DTO khác ở client
    internal static readonly JsonSerializerOptions JsonOpts = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
        Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() },
    };

    public async Task Invoke(HttpContext ctx)
    {
        try
        {
            await next(ctx);
        }
        catch (AppException ex)
        {
            await Write(ctx, ex.StatusCode, ex.Code, ex.Message, ex.Data);
        }
        catch (DbUpdateConcurrencyException)
        {
            await Write(ctx, 409, ErrorCode.Conflict, "Dữ liệu vừa bị thay đổi bởi thao tác khác, vui lòng tải lại.");
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            // Unique index ở DB là lớp chặn cuối cùng cho BR-01 / BR-06 / BR-09 khi có xung đột đồng thời
            logger.LogWarning(ex, "Unique constraint violation");
            await Write(ctx, 409, ErrorCode.Conflict, "Thao tác bị trùng với một thao tác khác vừa xảy ra, vui lòng thử lại.");
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Unhandled error {Method} {Path}", ctx.Request.Method, ctx.Request.Path);
            await Write(ctx, 500, "SERVER_ERROR", "Lỗi hệ thống, vui lòng thử lại sau.");
        }
    }

    private static bool IsUniqueViolation(DbUpdateException ex)
        => ex.InnerException is Microsoft.Data.SqlClient.SqlException sql && (sql.Number == 2601 || sql.Number == 2627);

    private static Task Write(HttpContext ctx, int status, string code, string message, object? data = null)
    {
        if (ctx.Response.HasStarted) return Task.CompletedTask;
        ctx.Response.StatusCode = status;
        ctx.Response.ContentType = "application/json; charset=utf-8";
        return ctx.Response.WriteAsync(JsonSerializer.Serialize(data == null ? new { code, message } : (object)new { code, message, data }, JsonOpts));
    }
}
