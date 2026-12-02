using Clinic.Api.Common;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Data;

/// <summary>
/// Dữ liệu demo (không phải bệnh nhân thật — SRS 2.2). Chạy mỗi lần khởi động, idempotent:
/// - Lần đầu: tạo cấu hình, chuyên khoa, bác sĩ, tài khoản, bệnh nhân, dịch vụ CLS.
/// - Mọi lần: bổ sung lịch trực + ngưỡng cho 7 ngày tới nếu còn thiếu, để demo luôn có buổi để đặt.
/// Mật khẩu: nhân viên "clinic@2026", bệnh nhân "123456".
/// </summary>
public static class DbSeeder
{
    public const string StaffPassword = "clinic@2026";
    public const string PatientPassword = "123456";

    public static async Task SeedAsync(ClinicDbContext db, IClock clock)
    {
        await SeedSettings(db);
        if (!await db.Users.AnyAsync())
        {
            await SeedMasterData(db, clock);
        }
        await EnsureSchedule(db, clock.Today);
        await EnsureClsTechs(db, clock);
        await EnrichDemoPatients(db);
        await db.SaveChangesAsync();
    }

    /// <summary>
    /// Môi trường thật (không seed dữ liệu demo): tạo bảng cấu hình mặc định và tài khoản quản trị đầu tiên
    /// từ cấu hình Clinic:InitialAdmin (đặt qua biến môi trường). Chỉ chạy khi chưa có tài khoản quản trị nào.
    /// </summary>
    public static async Task EnsureInitialAdminAsync(ClinicDbContext db, ClinicOptions.InitialAdminOptions? admin, IClock clock, ILogger logger)
    {
        await SeedSettings(db);
        await db.SaveChangesAsync();
        if (await db.Users.AnyAsync(u => u.Role == UserRole.Admin)) return;

        if (admin is null || string.IsNullOrWhiteSpace(admin.Phone) || admin.Password.Length < 8)
        {
            logger.LogWarning("Chưa có tài khoản quản trị. Đặt Clinic__InitialAdmin__Phone và Clinic__InitialAdmin__Password (≥ 8 ký tự) rồi khởi động lại.");
            return;
        }
        db.Users.Add(new User
        {
            Phone = AuthService.NormalizePhone(admin.Phone), FullName = admin.FullName, Role = UserRole.Admin,
            PasswordHash = AuthService.HashPassword(admin.Password), CreatedAt = clock.Now,
        });
        await db.SaveChangesAsync();
        logger.LogInformation("Đã tạo tài khoản quản trị đầu tiên. Xóa biến môi trường mật khẩu sau khi đăng nhập và đổi mật khẩu.");
    }

    /// <summary>Hồ sơ hành chính + tiền sử cho bệnh nhân demo (chỉ điền khi còn trống — không ghi đè dữ liệu người dùng đã sửa).</summary>
    private static async Task EnrichDemoPatients(ClinicDbContext db)
    {
        var demo = new Dictionary<string, (string addr, string cccd, string job, string blood, string ecName, string ecPhone, string ecRel, string? history, string? family)>
        {
            ["0912345678"] = ("25 Nguyễn Trãi, P. Bến Thành, Q.1, TP.HCM", "079081001234", "Kế toán", "O+", "Trần Thị Mai", "0912000001", "Vợ", "Viêm dạ dày (2024). Tăng huyết áp độ 1, đang dùng Amlodipin 5mg.", "Bố: đái tháo đường type 2"),
            ["0901234567"] = ("118 Lê Văn Sỹ, P.10, Q. Phú Nhuận, TP.HCM", "079170002345", "Hưu trí", "A+", "Lê Văn Tâm", "0901000002", "Con trai", "Đái tháo đường type 2 (10 năm), đang dùng Metformin.", null),
            ["0923456789"] = ("42 Hoàng Diệu, P.12, Q.4, TP.HCM", "079188003456", "Giáo viên", "B+", "Phạm Văn Long", "0923000003", "Chồng", null, "Mẹ: sỏi túi mật"),
            ["0934567890"] = ("9 Trần Hưng Đạo, P. Cầu Kho, Q.1, TP.HCM", "079074004567", "Kinh doanh", "AB+", "Phạm Thị Hạnh", "0934000004", "Vợ", "Gout (2020). Mổ ruột thừa (2005).", null),
            ["0945678901"] = ("77 Cách Mạng Tháng 8, P.6, Q.3, TP.HCM", "079197005678", "Nhân viên văn phòng", "O-", "Hoàng Văn Nam", "0945000005", "Bố", null, null),
            ["0956789012"] = ("15 Phan Đăng Lưu, P.3, Q. Bình Thạnh, TP.HCM", "079065006789", "Hưu trí", "A-", "Đỗ Thị Lan", "0956000006", "Vợ", "Tăng huyết áp độ 2, suy tim NYHA II.", "Anh trai: nhồi máu cơ tim"),
            ["0967890123"] = ("200 Nguyễn Thị Minh Khai, P.6, Q.3, TP.HCM", "079192007890", "Dược sĩ", "B-", "Vũ Văn Hùng", "0967000007", "Chồng", null, null),
            ["0978901234"] = ("31 Võ Văn Tần, P.6, Q.3, TP.HCM", "079219008901", "Học sinh", "O+", "Bùi Thị Thu", "0978000008", "Mẹ", "Hen phế quản nhẹ, dùng Ventolin khi lên cơn.", null),
            ["0989012345"] = ("56 Lý Thường Kiệt, P.7, Q.10, TP.HCM", "079078009012", "Kỹ sư xây dựng", "A+", "Ngô Thị Hoa", "0989000009", "Vợ", "Rối loạn mỡ máu.", null),
            ["0990123456"] = ("8 Nguyễn Văn Cừ, P.2, Q.5, TP.HCM", "079185000123", "Nội trợ", "AB-", "Dương Văn Bình", "0990000010", "Chồng", null, null),
        };
        var phones = demo.Keys.ToList();
        var list = await db.Patients.Include(p => p.User).Where(p => phones.Contains(p.User.Phone) && p.Address == null).ToListAsync();
        foreach (var p in list)
        {
            var d = demo[p.User.Phone];
            p.Address = d.addr;
            if (!await db.Patients.AnyAsync(x => x.IdentityNumber == d.cccd)) p.IdentityNumber = d.cccd;
            p.Occupation = d.job;
            p.BloodType = d.blood;
            p.EmergencyContactName = d.ecName;
            p.EmergencyContactPhone = d.ecPhone;
            p.EmergencyContactRelation = d.ecRel;
            p.MedicalHistory ??= d.history;
            p.FamilyHistory ??= d.family;
        }
    }

    private static async Task SeedSettings(ClinicDbContext db)
    {
        var existing = await db.SystemSettings.Select(s => s.Key).ToListAsync();
        foreach (var (key, value) in SettingKeys.Defaults)
            if (!existing.Contains(key)) db.SystemSettings.Add(new SystemSetting { Key = key, Value = value });
        await db.SaveChangesAsync();
    }

    private static async Task SeedMasterData(ClinicDbContext db, IClock clock)
    {
        var staffHash = AuthService.HashPassword(StaffPassword);
        var patientHash = AuthService.HashPassword(PatientPassword);

        // Chuyên khoa (theo prototype admin/data.jsx)
        var specs = new Dictionary<string, Specialty>
        {
            ["noi"] = new() { Name = "Nội tổng quát", Description = "Khám và điều trị bệnh nội khoa" },
            ["tim"] = new() { Name = "Tim mạch", Description = "Tầm soát, điều trị bệnh tim mạch" },
            ["nhi"] = new() { Name = "Nhi khoa", Description = "Chăm sóc sức khỏe trẻ em" },
            ["tmh"] = new() { Name = "Tai Mũi Họng", Description = "Điều trị bệnh lý tai mũi họng" },
            ["cxk"] = new() { Name = "Cơ Xương Khớp", Description = "Điều trị bệnh xương khớp" },
            ["da"] = new() { Name = "Da liễu", Description = "Điều trị bệnh về da" },
            ["tk"] = new() { Name = "Thần kinh", Description = "Khám và điều trị thần kinh", IsActive = false },
        };
        db.Specialties.AddRange(specs.Values);

        // Bác sĩ — Id tăng dần theo thứ tự thêm ⇒ tie-break cân bằng tải đúng như prototype (BS01 < BS02 …)
        (string code, string name, string spec, string title, bool active, string? phone)[] doctors =
        [
            ("BS01", "Nguyễn Văn An", "noi", "Trưởng khoa", true, "0902222111"),
            ("BS02", "Đặng Quốc Huy", "noi", "Bác sĩ CKI", true, "0902222222"),
            ("BS03", "Lê Thị Hạnh", "noi", "Bác sĩ", true, "0902222333"),
            ("BS04", "Trần Thị Bình", "tim", "Bác sĩ CKII", true, "0902222444"),
            ("BS05", "Phan Văn Khải", "tim", "Bác sĩ CKI", true, "0902222555"),
            ("BS06", "Lê Minh Cường", "nhi", "Bác sĩ CKI", true, "0902222666"),
            ("BS07", "Vũ Thị Thoa", "nhi", "Bác sĩ", true, null),
            ("BS08", "Phạm Thu Dung", "tmh", "Bác sĩ", true, "0902222888"),
            ("BS09", "Vũ Thị Giang", "cxk", "Bác sĩ CKII", false, null),
            ("BS10", "Bùi Thị Lan", "da", "Bác sĩ CKI", true, "0902223000"),
        ];
        foreach (var d in doctors)
        {
            var doc = new Doctor { Code = d.code, FullName = d.name, Title = d.title, Specialty = specs[d.spec], IsActive = d.active, Room = SeedRoom(d.code) };
            if (d.phone != null)
                doc.User = new User { Phone = d.phone, FullName = d.name, Role = UserRole.Doctor, PasswordHash = staffHash, CreatedAt = clock.Now };
            db.Doctors.Add(doc);
        }

        // Quản trị viên + nhân viên tiếp nhận
        db.Users.AddRange(
            new User { Phone = "0900000001", FullName = "Quản Trị Viên", Role = UserRole.Admin, PasswordHash = staffHash, CreatedAt = clock.Now },
            new User { Phone = "0901111222", FullName = "Nguyễn Thị Hoa", Role = UserRole.Reception, PasswordHash = staffHash, CreatedAt = clock.Now },
            new User { Phone = "0901111333", FullName = "Phạm Thị Mai", Role = UserRole.Reception, PasswordHash = staffHash, IsActive = false, CreatedAt = clock.Now });

        // Bệnh nhân mẫu
        (string name, string phone, int birthYear, Gender g, string? allergy)[] patients =
        [
            ("Trần Văn Hải", "0912345678", 1981, Gender.Male, "Dị ứng Penicillin"),
            ("Nguyễn Thị Hồng", "0901234567", 1970, Gender.Female, null),
            ("Lê Thị Kim", "0923456789", 1988, Gender.Female, null),
            ("Phạm Quang Vinh", "0934567890", 1974, Gender.Male, "Dị ứng hải sản"),
            ("Hoàng Thị Lan", "0945678901", 1997, Gender.Female, null),
            ("Đỗ Văn Sơn", "0956789012", 1965, Gender.Male, null),
            ("Vũ Thị Mai", "0967890123", 1992, Gender.Female, null),
            ("Bùi Đức Anh", "0978901234", 2019, Gender.Male, "Dị ứng sữa bò"),
            ("Ngô Thanh Tùng", "0989012345", 1978, Gender.Male, null),
            ("Dương Thị Nga", "0990123456", 1985, Gender.Female, null),
        ];
        foreach (var p in patients)
        {
            db.Users.Add(new User
            {
                Phone = p.phone, FullName = p.name, Role = UserRole.Patient, PasswordHash = patientHash, CreatedAt = clock.Now,
                Patient = new Patient { FullName = p.name, DateOfBirth = new DateOnly(p.birthYear, 3, 12), Gender = p.g, AllergyNote = p.allergy },
            });
        }

        // Danh mục dịch vụ CLS (theo prototype biz-data.jsx + nơi thực hiện)
        db.ClsServices.AddRange(
            new ClsService { Code = "XN01", Name = "Xét nghiệm máu tổng quát", Group = "Xét nghiệm", Place = "Phòng Xét nghiệm · Tầng 1" },
            new ClsService { Code = "XN02", Name = "Xét nghiệm nước tiểu", Group = "Xét nghiệm", Place = "Phòng Xét nghiệm · Tầng 1" },
            new ClsService { Code = "XN03", Name = "Đường huyết lúc đói", Group = "Xét nghiệm", Place = "Phòng Xét nghiệm · Tầng 1" },
            new ClsService { Code = "XN04", Name = "Mỡ máu (bộ lipid)", Group = "Xét nghiệm", Place = "Phòng Xét nghiệm · Tầng 1" },
            new ClsService { Code = "SA01", Name = "Siêu âm ổ bụng", Group = "Chẩn đoán hình ảnh", Place = "Phòng Siêu âm · Tầng 2" },
            new ClsService { Code = "SA02", Name = "Siêu âm tim", Group = "Chẩn đoán hình ảnh", Place = "Phòng Siêu âm · Tầng 2" },
            new ClsService { Code = "XQ01", Name = "Chụp X-quang ngực", Group = "Chẩn đoán hình ảnh", Place = "Phòng X-quang · Tầng 2" },
            new ClsService { Code = "XQ02", Name = "Chụp X-quang khớp", Group = "Chẩn đoán hình ảnh", Place = "Phòng X-quang · Tầng 2" },
            new ClsService { Code = "TD01", Name = "Điện tâm đồ (ECG)", Group = "Thăm dò chức năng", Place = "Phòng Thăm dò chức năng · Tầng 2" },
            new ClsService { Code = "TD02", Name = "Đo chức năng hô hấp", Group = "Thăm dò chức năng", Place = "Phòng Thăm dò chức năng · Tầng 2" });

        await db.SaveChangesAsync();
    }

    /// <summary>
    /// Kỹ thuật viên CLS mẫu, mỗi nhóm phòng một người (thêm cả vào CSDL demo đã có từ trước khi có vai trò này).
    /// Chỉ tạo khi chưa có tài khoản KTV nào và số điện thoại còn trống.
    /// </summary>
    private static async Task EnsureClsTechs(ClinicDbContext db, IClock clock)
    {
        if (await db.Users.AnyAsync(u => u.Role == UserRole.ClsTech)) return;
        (string phone, string name, string group)[] techs =
        [
            ("0903333111", "Lý Thị Thu", "Xét nghiệm"),
            ("0903333222", "Trịnh Văn Nam", "Chẩn đoán hình ảnh"),
            ("0903333333", "Mai Thị Hạnh", "Thăm dò chức năng"),
        ];
        var groups = await db.ClsServices.Select(s => s.Group).Distinct().ToListAsync();
        var hash = AuthService.HashPassword(StaffPassword);
        foreach (var t in techs)
            if (groups.Contains(t.group) && !await db.Users.AnyAsync(u => u.Phone == t.phone))
                db.Users.Add(new User { Phone = t.phone, FullName = t.name, Role = UserRole.ClsTech, ClsGroup = t.group, PasswordHash = hash, CreatedAt = clock.Now });
    }

    /// <summary>Đảm bảo 7 ngày tới (trừ Chủ nhật) mỗi chuyên khoa đang hoạt động có lịch trực + ngưỡng cho cả 2 buổi.</summary>
    private static async Task EnsureSchedule(ClinicDbContext db, DateOnly today)
    {
        var to = today.AddDays(6);
        var doctorsBySpec = await db.Doctors.Where(d => d.IsActive).GroupBy(d => d.SpecialtyId)
            .ToDictionaryAsync(g => g.Key, g => g.OrderBy(d => d.Id).Select(d => d.Id).ToList());
        var existingShifts = await db.Shifts.Where(s => s.Date >= today && s.Date <= to).Select(s => new { s.DoctorId, s.Date, s.Session }).ToListAsync();
        var existingQuotas = await db.SessionQuotas.Where(q => q.Date >= today && q.Date <= to).Select(q => new { q.SpecialtyId, q.Date, q.Session }).ToListAsync();

        for (var d = today; d <= to; d = d.AddDays(1))
        {
            if (d.DayOfWeek == DayOfWeek.Sunday) continue;
            foreach (var (specId, doctorIds) in doctorsBySpec)
            {
                foreach (var session in new[] { Session.Morning, Session.Afternoon })
                {
                    // Buổi sáng: tất cả bác sĩ trực; buổi chiều: một nửa (làm tròn lên) để có sự khác biệt khi demo
                    var onDuty = session == Session.Morning ? doctorIds : doctorIds.Take((doctorIds.Count + 1) / 2).ToList();
                    foreach (var docId in onDuty)
                        if (!existingShifts.Any(s => s.DoctorId == docId && s.Date == d && s.Session == session))
                            db.Shifts.Add(new Shift { DoctorId = docId, Date = d, Session = session });

                    if (!existingQuotas.Any(q => q.SpecialtyId == specId && q.Date == d && q.Session == session))
                        db.SessionQuotas.Add(new SessionQuota { SpecialtyId = specId, Date = d, Session = session, MaxBookings = 15 * onDuty.Count });
                }
            }
        }
    }

    /// <summary>Phòng mẫu theo mã bác sĩ: BS01–BS05 tầng 1 (101–105), BS06–BS10 tầng 2 (201–205).</summary>
    private static string SeedRoom(string code)
    {
        var n = int.Parse(code[2..]);
        var floor = (n - 1) / 5 + 1;
        return $"Phòng {floor}{(n - 1) % 5 + 1:D2} · Tầng {floor}";
    }
}
