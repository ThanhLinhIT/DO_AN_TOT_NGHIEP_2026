using System.Text;
using Clinic.Api.BackgroundJobs;
using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;

namespace Clinic.Tests;

[Collection("db")]
public class ExamTests
{
    private static readonly DateOnly Day = new(2026, 9, 15);

    /// <summary>1 bác sĩ, N bệnh nhân đã check-in (theo thứ tự), bệnh nhân đầu đã được gọi + vào khám. Trả về (doctorId, visitIds theo số thứ tự).</summary>
    private static async Task<(int doctorId, List<int> visitIds)> ExaminingScenario(Stack s, int patients = 3)
    {
        var spec = await T.Specialty(s.Db);
        var d = await T.Doctor(s.Db, spec, Day, Session.Morning, withAccount: true); // có tài khoản để ghi UploadedByUserId
        await T.Quota(s.Db, spec, Day, Session.Morning, 50);
        var ids = new List<int>();
        for (var i = 0; i < patients; i++)
        {
            var p = await T.Patient(s.Db, $"BN {i + 1}");
            var a = await s.Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning));
            ids.Add((await s.Checkin.Checkin(new CheckinRequest(a.QrToken, null))).VisitId);
            s.Clock.Now = s.Clock.Now.AddMinutes(1);
        }
        var q = await s.Queue.CallNext(d.Id);
        await s.Queue.ConfirmArrived(d.Id, q.Called!.Id);
        return (d.Id, ids);
    }

    private static SavePatientRequest Profile(string name, string? allergy = null, string? cccd = null) =>
        new(name, new DateOnly(1990, 1, 1), Gender.Male, "12 Lê Lợi, Q1, TP.HCM", cccd, "Kỹ sư", "O+",
            "Trần Thị B", "0912000111", "Vợ", allergy, "Tăng huyết áp 5 năm", null);

    [Fact] // Hồ sơ bệnh nhân: tra cứu theo tên không dấu / mã BN / CCCD; CCCD không được trùng giữa hai hồ sơ
    public async Task Patient_record_search_and_unique_identity()
    {
        var s = new Stack();
        var a = await T.Patient(s.Db, "Nguyễn Văn Hải");
        var b = await T.Patient(s.Db, "Lê Thị Kim");
        await s.Records.Save(a.Id, Profile("Nguyễn Văn Hải", cccd: "079090001234"));

        Assert.Contains(await s.Records.Search("nguyen van hai"), x => x.Id == a.Id);
        Assert.Contains(await s.Records.Search($"BN{b.Id:D6}"), x => x.Id == b.Id);
        Assert.Contains(await s.Records.Search("0001234"), x => x.Id == a.Id);

        var rec = await s.Records.Get(a.Id);
        Assert.Equal("O+", rec.BloodType);
        Assert.Equal("Tăng huyết áp 5 năm", rec.MedicalHistory);

        var ex = await Assert.ThrowsAsync<AppException>(() => s.Records.Save(b.Id, Profile("Lê Thị Kim", cccd: "079090001234")));
        Assert.Equal(ErrorCode.Conflict, ex.Code);
    }

    [Fact] // Sinh hiệu: lưu, tính BMI; huyết áp tâm trương ≥ tâm thu bị chặn
    public async Task Vitals_saved_with_bmi_and_validated()
    {
        var s = new Stack();
        var (d, ids) = await ExaminingScenario(s, 1);
        var req = Exam(null) with { Pulse = 82, Temperature = 37.46m, BpSystolic = 130, BpDiastolic = 85, SpO2 = 98, WeightKg = 70, HeightCm = 175 };
        var detail = await s.Exam.Save(d, ids[0], req);
        Assert.Equal(37.5m, detail.Exam!.Temperature);
        Assert.Equal(22.9m, detail.Exam.Bmi);

        var bad = await Assert.ThrowsAsync<AppException>(() => s.Exam.Save(d, ids[0], req with { BpDiastolic = 140 }));
        Assert.Equal(ErrorCode.Validation, bad.Code);
    }

    [Fact] // Hồ sơ sức khỏe: chiều cao/cân nặng/BMI lấy từ lượt khám hoàn tất gần nhất có đo; lượt chưa hoàn tất không tính
    public async Task Latest_body_measurement_from_last_completed_visit()
    {
        var s = new Stack();
        var (d, ids) = await ExaminingScenario(s, 1);
        var patientId = s.Db.Visits.Single(v => v.Id == ids[0]).PatientId;
        Assert.Null((await s.Records.Get(patientId)).LatestBody); // chưa khám xong lần nào

        var req = Exam("Bình thường") with { WeightKg = 70, HeightCm = 175 };
        await s.Exam.Save(d, ids[0], req);
        Assert.Null((await s.Records.Get(patientId)).LatestBody); // đang khám, chưa hoàn tất
        await s.Exam.Complete(d, ids[0], req);

        var body = (await s.Records.Get(patientId)).LatestBody;
        Assert.NotNull(body);
        Assert.Equal(175m, body.HeightCm);
        Assert.Equal(70m, body.WeightKg);
        Assert.Equal(22.9m, body.Bmi);
        Assert.Equal(Day, body.MeasuredOn);
    }

    private static ExamRequest Exam(string? conclusion, DateOnly? recheck = null)
        => new("Đau bụng", "Viêm dạ dày", conclusion, "Ăn nhẹ", "Omeprazole 20mg x 14 ngày", recheck, null);

    [Fact] // TC-EX-01: thiếu kết luận → CONCLUSION_REQUIRED; sau Hoàn tất → EXAM_LOCKED (BR-10)
    public async Task Complete_requires_conclusion_and_locks_after_done()
    {
        var s = new Stack();
        var (d, ids) = await ExaminingScenario(s);
        var v1 = ids[0];

        // Lưu nháp nhiều lần khi đang khám
        var draft = await s.Exam.Save(d, v1, Exam(null));
        Assert.Equal("Viêm dạ dày", draft.Exam!.Diagnosis);
        Assert.Null(draft.Exam.Conclusion);

        // Không được nhập nội dung khám cho lượt đang chờ
        var notExamining = await Assert.ThrowsAsync<AppException>(() => s.Exam.Save(d, ids[1], Exam("x")));
        Assert.Equal(ErrorCode.InvalidState, notExamining.Code);

        var missing = await Assert.ThrowsAsync<AppException>(() => s.Exam.Complete(d, v1, null));
        Assert.Equal(ErrorCode.ConclusionRequired, missing.Code);
        Assert.Equal(VisitStatus.Examining, s.Db.Visits.Single(v => v.Id == v1).Status);

        var done = await s.Exam.Complete(d, v1, Exam("Viêm dạ dày cấp, điều trị nội khoa", Day.AddDays(7)));
        Assert.Equal(VisitStatus.Done, done.Status);
        Assert.NotNull(done.CompletedAt);
        Assert.True(done.CanAttachFiles);
        Assert.Contains(s.Db.Notifications, n => n.Type == NotificationType.Completed && n.VisitId == v1);

        var locked = await Assert.ThrowsAsync<AppException>(() => s.Exam.Save(d, v1, Exam("sửa lại")));
        Assert.Equal(ErrorCode.ExamLocked, locked.Code);
        var lockedComplete = await Assert.ThrowsAsync<AppException>(() => s.Exam.Complete(d, v1, Exam("sửa lại")));
        Assert.Equal(ErrorCode.ExamLocked, lockedComplete.Code);

        // Bác sĩ lại gọi được người tiếp theo (phòng đã trống)
        var q = await s.Queue.CallNext(d);
        Assert.Equal(2, q.Called!.QueueNumber);
        Assert.Contains(await s.Exam.RecentDone(d, Day), h => h.Id == v1 && h.Conclusion!.StartsWith("Viêm dạ dày"));
    }

    [Fact] // TC-EX-02 + NFR-08: loại file / kích thước / quá hạn BR-11; bổ sung sau Done → thông báo (FR-BS-10)
    public async Task Attach_file_rules()
    {
        var s = new Stack();
        var (d, ids) = await ExaminingScenario(s, 1);
        var v1 = ids[0];
        var userId = s.Db.Doctors.Single(x => x.Id == d).UserId ?? 0;
        var content = Encoding.UTF8.GetBytes("%PDF-1.4 fake");
        byte[] jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10];

        var badType = await Assert.ThrowsAsync<AppException>(() => s.Files.Attach(d, userId, v1, "ketqua.exe", content.Length, new MemoryStream(content)));
        Assert.Equal(ErrorCode.FileType, badType.Code);
        var tooBig = await Assert.ThrowsAsync<AppException>(() => s.Files.Attach(d, userId, v1, "ketqua.pdf", 11L * 1024 * 1024, new MemoryStream(content)));
        Assert.Equal(ErrorCode.FileTooLarge, tooBig.Code);
        // Đổi tên file HTML thành .png → bị chặn theo nội dung (chống XSS qua file tải lên)
        var html = Encoding.UTF8.GetBytes("<html><script>alert(1)</script></html>");
        var spoofed = await Assert.ThrowsAsync<AppException>(() => s.Files.Attach(d, userId, v1, "anh.png", html.Length, new MemoryStream(html)));
        Assert.Equal(ErrorCode.FileType, spoofed.Code);

        var f1 = await s.Files.Attach(d, userId, v1, "ketqua.pdf", content.Length, new MemoryStream(content));
        Assert.Equal("application/pdf", f1.ContentType);
        Assert.Equal("ketqua.pdf", f1.FileName);
        Assert.DoesNotContain(s.Db.Notifications, n => n.Type == NotificationType.ClsFileAdded); // đang khám → không cần báo

        await s.Exam.Complete(d, v1, Exam("Bình thường"));
        // Bổ sung sau Hoàn tất, còn trong hạn 7 ngày → được + thông báo bệnh nhân
        s.Clock.Now = s.Clock.Now.AddDays(3);
        var f2 = await s.Files.Attach(d, userId, v1, "sieu-am.JPG", jpeg.Length, new MemoryStream(jpeg));
        Assert.Contains(s.Db.Notifications, n => n.Type == NotificationType.ClsFileAdded && n.VisitId == v1);
        Assert.Equal(2, (await s.Exam.Get(d, v1)).ClsFiles.Count);

        // Quá hạn → ATTACH_EXPIRED cả thêm lẫn xoá
        s.Clock.Now = s.Clock.Now.AddDays(5);
        var expired = await Assert.ThrowsAsync<AppException>(() => s.Files.Attach(d, userId, v1, "muon.png", content.Length, new MemoryStream(content)));
        Assert.Equal(ErrorCode.AttachExpired, expired.Code);
        var expiredDel = await Assert.ThrowsAsync<AppException>(() => s.Files.Delete(d, f2.Id));
        Assert.Equal(ErrorCode.AttachExpired, expiredDel.Code);
        Assert.False((await s.Exam.Get(d, v1)).CanAttachFiles);

        // Bệnh nhân chủ tải được file của mình; bệnh nhân khác thì không (BR-13)
        var owner = s.Db.Visits.Single(v => v.Id == v1).PatientId;
        var other = await T.Patient(s.Db);
        var file = await s.Files.Open(FakeUser.Patient(owner), f1.Id);
        Assert.Equal("application/pdf", file.ContentType);
        Assert.Equal(content, Convert.FromBase64String(file.Base64)); // nội dung đọc từ CSDL đúng từng byte
        var denied = await Assert.ThrowsAsync<AppException>(() => s.Files.Open(FakeUser.Patient(other.Id), f1.Id));
        Assert.Equal(ErrorCode.NotFound, denied.Code);
    }

    [Fact] // TC-SEC-01: bệnh nhân A không thao tác / không xem được lượt của B; hành trình & lịch sử của bệnh nhân
    public async Task Patient_journey_and_isolation()
    {
        var s = new Stack();
        var (d, ids) = await ExaminingScenario(s, 3);
        var (v1, v2, v3) = (ids[0], ids[1], ids[2]);
        int PatientOf(int visitId) => s.Db.Visits.Single(v => v.Id == visitId).PatientId;
        var (p1, p2, p3) = (PatientOf(v1), PatientOf(v2), PatientOf(v3));

        // Hành trình: số 1 đang khám; số 3 có 1 người phía trước (số 2)
        var cur3 = await s.Patient.Current(p3);
        Assert.NotNull(cur3);
        Assert.Equal(3, cur3!.QueueNumber);
        Assert.Equal(1, cur3.NowServingNumber);
        Assert.Equal(1, cur3.PeopleAhead);
        Assert.Equal(2, cur3.WaitingCount);

        // Bác sĩ chỉ định CLS cho số 1 → BN1 thấy Chờ KQ CLS + phiếu; BN2 không bấm "đã có kết quả" thay BN1 được
        var svc = new ClsService { Code = "T" + Guid.NewGuid().ToString("N")[..5], Name = "Xét nghiệm máu", Group = "XN", Place = "Tầng 1" };
        s.Db.ClsServices.Add(svc); await s.Db.SaveChangesAsync();
        await s.Queue.OrderCls(d, v1, [new ClsOrderRequest(svc.Id, null)]);
        var cur1 = await s.Patient.Current(p1);
        Assert.Equal(VisitStatus.WaitingCls, cur1!.Status);
        Assert.Single(cur1.ClsOrders);
        Assert.NotNull(cur1.ClsSlipNo);

        var sec = await Assert.ThrowsAsync<AppException>(() => s.Patient.ClsReturned(p2, v1));
        Assert.Equal(ErrorCode.NotFound, sec.Code);
        var secDetail = await Assert.ThrowsAsync<AppException>(() => s.Patient.Detail(p2, v1));
        Assert.Equal(ErrorCode.NotFound, secDetail.Code);
        Assert.Equal(VisitStatus.WaitingCls, s.Db.Visits.Single(v => v.Id == v1).Status); // không đổi

        // BN1 tự bấm → về cuối hàng đợi, 2 người phía trước
        s.Clock.Now = s.Clock.Now.AddMinutes(10);
        var back = await s.Patient.ClsReturned(p1, v1);
        Assert.Equal(VisitStatus.Waiting, back.Status);
        Assert.True(back.ReturnedFromCls);
        Assert.Equal(2, back.PeopleAhead);
        var again = await Assert.ThrowsAsync<AppException>(() => s.Patient.ClsReturned(p1, v1));
        Assert.Equal(ErrorCode.InvalidState, again.Code);

        // Khám xong số 2 → lịch sử của BN2 có 1 lượt kèm kết luận; BN1 lịch sử trống
        var q = await s.Queue.CallNext(d); q = await s.Queue.ConfirmArrived(d, q.Called!.Id);
        Assert.Equal(v2, q.Examining!.Id);
        await s.Exam.Complete(d, v2, Exam("Khỏe mạnh", Day.AddDays(30)));
        var hist2 = await s.Patient.History(p2);
        Assert.Single(hist2);
        Assert.Equal("Khỏe mạnh", hist2[0].Conclusion);
        Assert.Empty(await s.Patient.History(p1));
        var detail2 = await s.Patient.Detail(p2, v2);
        Assert.Equal("Omeprazole 20mg x 14 ngày", detail2.Exam!.Prescription);
        Assert.False(detail2.CanAttachFiles);
        Assert.Equal(VisitStatus.Done, (await s.Patient.Current(p2))!.Status); // vẫn xem được kết quả hôm nay

        // Bác sĩ xem lịch sử bệnh nhân đang khám
        Assert.Single(await s.Exam.PatientHistory(p2));
        Assert.Equal(v2, (await s.Exam.GetForDoctor(d, v2)).Id);

        // Hồ sơ
        var prof = await s.Patient.UpdateProfile(p1, Profile("Nguyễn Văn A", "Dị ứng penicillin"));
        Assert.Equal("Nguyễn Văn A", prof.FullName);
        Assert.Equal($"BN{p1:D6}", prof.Code);
        Assert.Equal("Nguyễn Văn A", s.Db.Users.Single(u => u.Id == s.Db.Patients.Single(p => p.Id == p1).UserId).FullName);
    }

    [Fact] // FR-BN-17: nhắc tái khám trước RecheckReminderDays ngày, không trùng
    public async Task Recheck_reminder_sent_once()
    {
        var s = new Stack();
        var (d, ids) = await ExaminingScenario(s, 1);
        var v1 = ids[0];
        var p1 = s.Db.Visits.Single(v => v.Id == v1).PatientId;
        await s.Exam.Complete(d, v1, Exam("Theo dõi", Day.AddDays(10)));

        Assert.Equal(0, await CountFor(s, p1)); // còn xa hạn
        s.Clock.Now = Day.AddDays(9).ToDateTime(new TimeOnly(8, 0)); // trước hạn 1 ngày (RecheckReminderDays = 1)
        Assert.Equal(1, await CountFor(s, p1));
        Assert.Equal(1, await CountFor(s, p1)); // chạy lại → không gửi trùng
        s.Clock.Now = s.Clock.Now.AddDays(1);   // đúng ngày tái khám
        Assert.Equal(1, await CountFor(s, p1));

        static async Task<int> CountFor(Stack s, int patientId)
        {
            await RecheckReminderJob.RunOnce(s.Db, s.Settings, s.Notify, s.Clock);
            return s.Db.Notifications.Count(n => n.PatientId == patientId && n.Type == NotificationType.RecheckReminder);
        }
    }

    [Fact] // File của bản cũ (lưu trên đĩa) được chuyển vào CSDL lúc khởi động; chạy lại không làm gì thêm
    public async Task Legacy_disk_files_imported_into_database()
    {
        var s = new Stack();
        var (d, ids) = await ExaminingScenario(s, 1);
        var userId = s.Db.Doctors.Single(x => x.Id == d).UserId ?? 0;
        var dir = Path.Combine(Path.GetTempPath(), "clinic-legacy-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        var bytes = Encoding.UTF8.GetBytes("%PDF-1.4 legacy");
        var stored = Guid.NewGuid().ToString("N") + ".pdf";
        await File.WriteAllBytesAsync(Path.Combine(dir, stored), bytes);
        var legacy = new ClsFile
        {
            VisitId = ids[0], FileName = "cu.pdf", StoredName = stored, ContentType = "text/html", // ContentType client gửi ở bản cũ
            SizeBytes = bytes.Length, UploadedAt = s.Clock.Now, UploadedByUserId = userId,
        };
        s.Db.ClsFiles.Add(legacy);
        await s.Db.SaveChangesAsync();

        await Clinic.Api.Data.LegacyFileImporter.ImportAsync(s.Db, dir, Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance);
        await Clinic.Api.Data.LegacyFileImporter.ImportAsync(s.Db, dir, Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance);

        Assert.Null(legacy.StoredName);
        Assert.Equal("application/pdf", legacy.ContentType);
        var owner = s.Db.Visits.Single(v => v.Id == ids[0]).PatientId;
        var view = await s.Files.Open(FakeUser.Patient(owner), legacy.Id);
        Assert.Equal(bytes, Convert.FromBase64String(view.Base64));
        Directory.Delete(dir, true);
    }
}
