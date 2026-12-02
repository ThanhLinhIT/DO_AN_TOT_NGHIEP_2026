using System.Text;
using System.Text.Json.Serialization;
using Clinic.Api.BackgroundJobs;
using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Hubs;
using Clinic.Api.Services;
using Clinic.Api.Services.Admin;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

// ---------- Cấu hình ----------
builder.Services.Configure<ClinicOptions>(config.GetSection(ClinicOptions.SectionName));
builder.Services.Configure<JwtOptions>(config.GetSection(JwtOptions.SectionName));
var jwt = config.GetSection(JwtOptions.SectionName).Get<JwtOptions>()!;
var clinic = config.GetSection(ClinicOptions.SectionName).Get<ClinicOptions>()!;
SecuritySetup.ValidateJwtKey(jwt, builder.Environment);

// ---------- CSDL ----------
// SplitQuery: các query Include nhiều collection (ClsOrders + ClsFiles) tách thành nhiều SELECT thay vì JOIN tích Descartes
builder.Services.AddDbContext<ClinicDbContext>(o => o.UseSqlServer(config.GetConnectionString("Default"),
    sql => sql.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery)));

// ---------- Xác thực JWT (dùng cho cả REST và SignalR) ----------
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidIssuer = jwt.Issuer,
        ValidateAudience = true, ValidAudience = jwt.Audience,
        ValidateLifetime = true, ClockSkew = TimeSpan.FromMinutes(1),
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
    };
    // SignalR (WebSocket) không gửi header Authorization → nhận token qua query string access_token
    o.Events = new JwtBearerEvents
    {
        OnMessageReceived = ctx =>
        {
            var token = ctx.Request.Query["access_token"];
            if (!string.IsNullOrEmpty(token) && ctx.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                ctx.Token = token;
            return Task.CompletedTask;
        },
        // Khóa tài khoản có hiệu lực ngay, không chờ token hết hạn (FR-QT-01)
        OnTokenValidated = SecuritySetup.RejectInactiveUser,
    };
});
builder.Services.AddAuthorization();
builder.Services.AddMemoryCache();
builder.Services.AddAuthRateLimit(builder.Configuration.GetValue("Clinic:AuthRateLimitPerMinute", 20));

// ---------- MVC / JSON / Swagger ----------
builder.Services.AddControllers().AddJsonOptions(o =>
{
    o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()); // enum trả về dạng chữ: "Waiting", "Morning"
    o.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
    o.JsonSerializerOptions.Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping; // tiếng Việt đọc được khi debug
});
builder.Services.Configure<ApiBehaviorOptions>(o =>
{
    // Lỗi validate model → cùng định dạng { code, message } như AppException
    o.InvalidModelStateResponseFactory = ctx =>
    {
        // Lỗi đọc JSON (khóa "$..." — sai kiểu ngày/buổi, JSON hỏng) chỉ có câu tiếng Anh của bộ phân tích → thay bằng câu chung
        var badJson = ctx.ModelState.Any(kv => kv.Key.StartsWith('$') && kv.Value!.Errors.Count > 0);
        var msg = badJson ? "Dữ liệu gửi lên không đúng định dạng, vui lòng kiểm tra lại"
            : ctx.ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).FirstOrDefault() ?? "Dữ liệu không hợp lệ";
        return new BadRequestObjectResult(new { code = ErrorCode.Validation, message = msg });
    };
});
builder.Services.AddSignalR()
    // Payload realtime dùng cùng quy ước với REST: enum dạng chữ ("Called", "Waiting").
    .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(o =>
{
    o.SwaggerDoc("v1", new OpenApiInfo { Title = "Clinic Queue API", Version = "v1" });
    o.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        In = ParameterLocation.Header, Name = "Authorization", Type = SecuritySchemeType.Http, Scheme = "bearer", BearerFormat = "JWT",
        Description = "Dán token nhận được từ /api/auth/login"
    });
    o.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        { new OpenApiSecurityScheme { Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" } }, Array.Empty<string>() }
    });
});
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(clinic.Cors).AllowAnyHeader().AllowAnyMethod().AllowCredentials()));

// ---------- Dịch vụ ứng dụng ----------
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<CurrentUser>();
builder.Services.AddSingleton<IClock, SystemClock>();
builder.Services.AddSingleton<SessionTime>();
builder.Services.AddScoped<IRealtimeNotifier, RealtimeNotifier>();
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<SettingsService>();
builder.Services.AddScoped<StaffAccountService>();
builder.Services.AddScoped<MasterDataService>();
builder.Services.AddScoped<ShiftService>();
builder.Services.AddScoped<BookingService>();
builder.Services.AddScoped<NotificationService>();
// Thông báo đẩy FCM: chỉ bật khi file khoá Firebase:CredentialsPath tồn tại, nếu không hệ thống chỉ dùng SignalR
// (đường dẫn tương đối tính từ thư mục ứng dụng, giống UploadDir)
builder.Services.Configure<FirebaseOptions>(o =>
{
    config.GetSection(FirebaseOptions.SectionName).Bind(o);
    if (!string.IsNullOrWhiteSpace(o.CredentialsPath))
        o.CredentialsPath = Path.Combine(builder.Environment.ContentRootPath, o.CredentialsPath);
});
builder.Services.AddSingleton<PushQueue>();
var firebaseKey = config[$"{FirebaseOptions.SectionName}:CredentialsPath"];
if (!string.IsNullOrWhiteSpace(firebaseKey) && File.Exists(Path.Combine(builder.Environment.ContentRootPath, firebaseKey)))
    builder.Services.AddSingleton<IPushSender, FcmPushSender>();
else
    builder.Services.AddSingleton<IPushSender, NullPushSender>();
builder.Services.AddHostedService<PushDispatchJob>();
builder.Services.AddScoped<QueueService>();
builder.Services.AddScoped<CheckinService>();
builder.Services.AddScoped<ExamService>();
builder.Services.AddScoped<FileService>();
builder.Services.AddScoped<ClsLabService>();
builder.Services.AddScoped<PatientRecordService>();
builder.Services.AddScoped<PatientService>();
builder.Services.AddHostedService<ExpireAppointmentsJob>();
builder.Services.AddHostedService<CloseUnfinishedClsVisitsJob>();
builder.Services.AddHostedService<RecheckReminderJob>();
builder.Services.AddHostedService<ArrivalReminderJob>();

var app = builder.Build();

// ---------- Khởi tạo CSDL: áp dụng migration + seed ----------
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ClinicDbContext>();
    await db.Database.MigrateAsync();
    // File KQ CLS của bản cũ (lưu trên đĩa) → chuyển vào CSDL; không còn file cũ thì không làm gì
    await LegacyFileImporter.ImportAsync(db, clinic.UploadDir, app.Logger);
    if (clinic.SeedDemoData)
    {
        // Dữ liệu mẫu có mật khẩu công khai — không được bật trên môi trường thật
        if (!app.Environment.IsDevelopment())
            app.Logger.LogWarning("Clinic:SeedDemoData đang bật ngoài môi trường Development — tài khoản mẫu có mật khẩu công khai.");
        await DbSeeder.SeedAsync(db, scope.ServiceProvider.GetRequiredService<IClock>());
    }
    else
    {
        await DbSeeder.EnsureInitialAdminAsync(db, clinic.InitialAdmin, scope.ServiceProvider.GetRequiredService<IClock>(), app.Logger);
    }
}

// ---------- Pipeline ----------
// Chạy sau reverse proxy (IIS / Nginx): lấy IP thật của máy trạm cho giới hạn đăng nhập và scheme https
// Trong Docker proxy (Caddy) là container khác, không phải loopback → bỏ danh sách mặc định để header được chấp nhận.
// An toàn vì cổng của API không mở ra ngoài, mọi request đều đi qua proxy.
var forwarded = new ForwardedHeadersOptions { ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto };
forwarded.KnownNetworks.Clear();
forwarded.KnownProxies.Clear();
app.UseForwardedHeaders(forwarded);
app.UseMiddleware<ErrorHandlingMiddleware>();
app.UseSecurityHeaders();
if (app.Environment.IsDevelopment())
{
    // Swagger chỉ mở khi phát triển — môi trường thật không công khai danh sách API
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHsts();
}
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHub<QueueHub>("/hubs/queue");
// Kiểm tra sống cho Docker healthcheck / pipeline deploy / UptimeRobot: 200 khi kết nối được CSDL, 503 khi không
app.MapGet("/health", async (ClinicDbContext db, CancellationToken ct) =>
    await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ok" }) : Results.StatusCode(StatusCodes.Status503ServiceUnavailable));

app.Run();

public partial class Program { } // cho WebApplicationFactory trong test
