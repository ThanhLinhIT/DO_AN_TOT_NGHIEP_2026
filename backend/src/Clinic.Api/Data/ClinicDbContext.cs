using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Data;

/// <summary>
/// DbContext duy nhất của hệ thống. Toàn bộ quan hệ, index và ràng buộc khai báo ở đây
/// để đọc một file là nắm được sơ đồ CSDL (xem docs/02-ky-thuat/thiet-ke-co-so-du-lieu.md).
/// </summary>
public class ClinicDbContext(DbContextOptions<ClinicDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Patient> Patients => Set<Patient>();
    public DbSet<Specialty> Specialties => Set<Specialty>();
    public DbSet<Doctor> Doctors => Set<Doctor>();
    public DbSet<Shift> Shifts => Set<Shift>();
    public DbSet<SessionQuota> SessionQuotas => Set<SessionQuota>();
    public DbSet<Appointment> Appointments => Set<Appointment>();
    public DbSet<Visit> Visits => Set<Visit>();
    public DbSet<ExamRecord> ExamRecords => Set<ExamRecord>();
    public DbSet<ClsService> ClsServices => Set<ClsService>();
    public DbSet<ClsOrder> ClsOrders => Set<ClsOrder>();
    public DbSet<ClsFile> ClsFiles => Set<ClsFile>();
    public DbSet<ClsFileContent> ClsFileContents => Set<ClsFileContent>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<SystemSetting> SystemSettings => Set<SystemSetting>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        // ---------- Users / Patients / Doctors ----------
        b.Entity<User>(e =>
        {
            e.Property(x => x.Phone).HasMaxLength(20).IsRequired();
            e.Property(x => x.PasswordHash).HasMaxLength(200).IsRequired();
            e.Property(x => x.FullName).HasMaxLength(120).IsRequired();
            e.Property(x => x.ClsGroup).HasMaxLength(60);
            e.HasIndex(x => x.Phone).IsUnique().HasDatabaseName("UX_Users_Phone");
        });

        b.Entity<Patient>(e =>
        {
            e.Property(x => x.FullName).HasMaxLength(120).IsRequired();
            e.Property(x => x.AllergyNote).HasMaxLength(500);
            e.Property(x => x.FcmToken).HasMaxLength(300);
            e.Property(x => x.Address).HasMaxLength(250);
            e.Property(x => x.IdentityNumber).HasMaxLength(20);
            e.Property(x => x.Occupation).HasMaxLength(100);
            e.Property(x => x.BloodType).HasMaxLength(5);
            e.Property(x => x.EmergencyContactName).HasMaxLength(120);
            e.Property(x => x.EmergencyContactPhone).HasMaxLength(20);
            e.Property(x => x.EmergencyContactRelation).HasMaxLength(50);
            e.Property(x => x.MedicalHistory).HasMaxLength(2000);
            e.Property(x => x.FamilyHistory).HasMaxLength(1000);
            // CCCD là duy nhất khi có (tránh tạo trùng hồ sơ một người)
            e.HasIndex(x => x.IdentityNumber).IsUnique().HasFilter("[IdentityNumber] IS NOT NULL").HasDatabaseName("UX_Patients_IdentityNumber");
            e.HasIndex(x => x.FullName).HasDatabaseName("IX_Patients_FullName");
            e.HasIndex(x => x.UserId).IsUnique().HasDatabaseName("UX_Patients_UserId");
            e.HasOne(x => x.User).WithOne(u => u.Patient).HasForeignKey<Patient>(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Specialty>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100).IsRequired();
            e.Property(x => x.Description).HasMaxLength(300);
            e.HasIndex(x => x.Name).IsUnique().HasDatabaseName("UX_Specialties_Name");
        });

        b.Entity<Doctor>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(10).IsRequired();
            e.Property(x => x.FullName).HasMaxLength(120).IsRequired();
            e.Property(x => x.Title).HasMaxLength(60);
            e.Property(x => x.Room).HasMaxLength(60);
            e.HasIndex(x => x.Code).IsUnique().HasDatabaseName("UX_Doctors_Code");
            // Một tài khoản chỉ gắn với một bác sĩ (filtered vì UserId có thể null)
            e.HasIndex(x => x.UserId).IsUnique().HasFilter("[UserId] IS NOT NULL").HasDatabaseName("UX_Doctors_UserId");
            e.HasOne(x => x.Specialty).WithMany(s => s.Doctors).HasForeignKey(x => x.SpecialtyId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.User).WithOne(u => u.Doctor).HasForeignKey<Doctor>(x => x.UserId).OnDelete(DeleteBehavior.SetNull);
        });

        // ---------- Lịch trực & ngưỡng ----------
        b.Entity<Shift>(e =>
        {
            // FR-QT-03: một bác sĩ không trực trùng ngày-buổi
            e.HasIndex(x => new { x.DoctorId, x.Date, x.Session }).IsUnique().HasDatabaseName("UX_Shifts_Doctor_Date_Session");
            e.HasIndex(x => new { x.Date, x.Session }).HasDatabaseName("IX_Shifts_Date_Session");
            e.HasOne(x => x.Doctor).WithMany(d => d.Shifts).HasForeignKey(x => x.DoctorId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<SessionQuota>(e =>
        {
            e.HasIndex(x => new { x.SpecialtyId, x.Date, x.Session }).IsUnique().HasDatabaseName("UX_SessionQuotas_Specialty_Date_Session");
            e.ToTable(t => t.HasCheckConstraint("CK_SessionQuotas_MaxBookings", "[MaxBookings] > 0"));
            e.HasOne(x => x.Specialty).WithMany(s => s.Quotas).HasForeignKey(x => x.SpecialtyId).OnDelete(DeleteBehavior.Cascade);
        });

        // ---------- Lịch hẹn ----------
        b.Entity<Appointment>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(20).IsRequired();
            e.Property(x => x.QrToken).HasMaxLength(64).IsRequired();
            e.Property(x => x.SymptomNote).HasMaxLength(500);
            e.Property(x => x.CancelReason).HasMaxLength(300);
            e.HasIndex(x => x.Code).IsUnique().HasDatabaseName("UX_Appointments_Code");
            e.HasIndex(x => x.QrToken).IsUnique().HasDatabaseName("UX_Appointments_QrToken");
            e.HasIndex(x => new { x.SpecialtyId, x.Date, x.Session, x.Status }).HasDatabaseName("IX_Appointments_Slot");
            // Số đặt lịch không trùng trong một chuyên khoa-ngày-buổi (bảo vệ thêm cho MAX+1 trong transaction)
            // HasFilter(null): giữ ràng buộc cho cả dãy số 50x của lịch chưa xác định khoa (SpecialtyId NULL)
            e.HasIndex(x => new { x.SpecialtyId, x.Date, x.Session, x.BookingNo }).IsUnique().HasFilter(null).HasDatabaseName("UX_Appointments_Slot_BookingNo");
            // Danh sách chờ check-in của quầy (Status + Date + Session) và job chuyển "Hết hạn" (Status = Booked, Date <= hôm nay)
            e.HasIndex(x => new { x.Status, x.Date, x.Session }).HasDatabaseName("IX_Appointments_Status_Date");
            // BR-01: mỗi bệnh nhân giữ tối đa 1 lịch hẹn "Đã đặt lịch" cho mỗi chuyên khoa
            // (SQL Server coi các NULL là bằng nhau → cũng chỉ 1 lịch "Chưa xác định khoa")
            e.HasIndex(x => new { x.PatientId, x.SpecialtyId }).IsUnique()
                .HasFilter($"[Status] = {(int)AppointmentStatus.Booked}")
                .HasDatabaseName("UX_Appointments_Patient_Specialty_Booked");
            e.HasOne(x => x.Patient).WithMany(p => p.Appointments).HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Specialty).WithMany().HasForeignKey(x => x.SpecialtyId).OnDelete(DeleteBehavior.Restrict);
        });

        // ---------- Lượt khám ----------
        b.Entity<Visit>(e =>
        {
            e.Property(x => x.ClsSlipNo).HasMaxLength(20);
            e.Property(x => x.PriorityReason).HasMaxLength(100);
            e.HasIndex(x => x.AppointmentId).IsUnique().HasDatabaseName("UX_Visits_Appointment");
            // BR-06: số thứ tự = số đặt lịch (duy nhất theo chuyên khoa-buổi ở UX_Appointments_Slot_BookingNo), không còn dãy riêng từng bác sĩ
            // BR-09: mỗi bác sĩ tối đa một lượt "Đã gọi" hoặc "Đang khám" tại một thời điểm
            // BR-09 theo từng buổi: lượt bỏ dở của buổi trước không chặn việc gọi bệnh nhân ở buổi sau
            e.HasIndex(x => new { x.DoctorId, x.Date, x.Session }).IsUnique()
                .HasFilter($"[Status] IN ({(int)VisitStatus.Called}, {(int)VisitStatus.Examining})")
                .HasDatabaseName("UX_Visits_Doctor_Active");
            e.HasIndex(x => new { x.DoctorId, x.Date, x.Session, x.Status }).HasDatabaseName("IX_Visits_Queue");
            e.HasIndex(x => new { x.PatientId, x.Status }).HasDatabaseName("IX_Visits_Patient");
            e.HasOne(x => x.Appointment).WithOne(a => a.Visit).HasForeignKey<Visit>(x => x.AppointmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Patient).WithMany(p => p.Visits).HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Doctor).WithMany(d => d.Visits).HasForeignKey(x => x.DoctorId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<ExamRecord>(e =>
        {
            e.Property(x => x.Symptoms).HasMaxLength(2000);
            e.Property(x => x.Diagnosis).HasMaxLength(1000);
            e.Property(x => x.Conclusion).HasMaxLength(2000);
            e.Property(x => x.Advice).HasMaxLength(2000);
            e.Property(x => x.Prescription).HasMaxLength(4000);
            e.Property(x => x.RecheckNote).HasMaxLength(300);
            e.Property(x => x.Temperature).HasPrecision(4, 1);
            e.Property(x => x.WeightKg).HasPrecision(5, 1);
            e.Property(x => x.HeightCm).HasPrecision(5, 1);
            e.HasIndex(x => x.VisitId).IsUnique().HasDatabaseName("UX_ExamRecords_VisitId");
            // Job nhắc tái khám: chỉ index các phiếu có hẹn và chưa nhắc — index nhỏ, không phình theo số lượt khám
            e.HasIndex(x => x.RecheckDate).HasFilter("[RecheckDate] IS NOT NULL AND [RecheckReminded] = 0").HasDatabaseName("IX_ExamRecords_RecheckDue");
            e.HasOne(x => x.Visit).WithOne(v => v.Exam).HasForeignKey<ExamRecord>(x => x.VisitId).OnDelete(DeleteBehavior.Cascade);
        });

        // ---------- CLS ----------
        b.Entity<ClsService>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(10).IsRequired();
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.Property(x => x.Group).HasMaxLength(60).IsRequired();
            e.Property(x => x.Place).HasMaxLength(150);
            e.HasIndex(x => x.Code).IsUnique().HasDatabaseName("UX_ClsServices_Code");
        });

        b.Entity<ClsOrder>(e =>
        {
            e.Property(x => x.Note).HasMaxLength(300);
            e.Property(x => x.ResultNote).HasMaxLength(1000);
            e.HasIndex(x => new { x.VisitId, x.ClsServiceId }).IsUnique().HasDatabaseName("UX_ClsOrders_Visit_Service");
            // Danh sách chờ của phòng CLS: lọc theo trạng thái, xếp theo giờ chỉ định
            e.HasIndex(x => new { x.Status, x.OrderedAt }).HasDatabaseName("IX_ClsOrders_Worklist");
            e.HasOne(x => x.PerformedBy).WithMany().HasForeignKey(x => x.PerformedByUserId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Visit).WithMany(v => v.ClsOrders).HasForeignKey(x => x.VisitId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.ClsService).WithMany().HasForeignKey(x => x.ClsServiceId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<ClsFile>(e =>
        {
            e.Property(x => x.FileName).HasMaxLength(255).IsRequired();
            e.Property(x => x.StoredName).HasMaxLength(80);
            e.Property(x => x.ContentType).HasMaxLength(100).IsRequired();
            e.HasIndex(x => x.VisitId).HasDatabaseName("IX_ClsFiles_Visit");
            e.HasOne(x => x.Visit).WithMany(v => v.ClsFiles).HasForeignKey(x => x.VisitId).OnDelete(DeleteBehavior.Cascade);
            // Xóa theo lượt khám đã cascade qua VisitId; SQL Server không cho hai đường cascade → không cascade ở đây
            e.HasOne(x => x.ClsOrder).WithMany(o => o.Files).HasForeignKey(x => x.ClsOrderId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UploadedByUserId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<ClsFileContent>(e =>
        {
            e.HasKey(x => x.ClsFileId);
            e.Property(x => x.Data).IsRequired(); // varbinary(max)
            e.HasOne(x => x.File).WithOne(f => f.Content).HasForeignKey<ClsFileContent>(x => x.ClsFileId).OnDelete(DeleteBehavior.Cascade);
        });

        // ---------- Thông báo & cấu hình ----------
        b.Entity<Notification>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(150).IsRequired();
            e.Property(x => x.Body).HasMaxLength(500).IsRequired();
            e.HasIndex(x => new { x.PatientId, x.CreatedAt }).IsDescending(false, true).HasDatabaseName("IX_Notifications_Patient_CreatedAt");
            e.HasOne(x => x.Patient).WithMany(p => p.Notifications).HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Visit>().WithMany().HasForeignKey(x => x.VisitId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne<Appointment>().WithMany().HasForeignKey(x => x.AppointmentId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<SystemSetting>(e =>
        {
            e.HasKey(x => x.Key);
            e.Property(x => x.Key).HasMaxLength(50);
            e.Property(x => x.Value).HasMaxLength(200).IsRequired();
        });
    }
}
