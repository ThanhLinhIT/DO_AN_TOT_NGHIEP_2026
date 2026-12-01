using System.Text;
using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Clinic.Api.Services.Admin;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace Clinic.Tests;

/// <summary>
/// Luồng kỹ thuật viên cận lâm sàng: tiếp nhận bằng mã QR, trả kết quả theo từng chỉ định, tự đưa người bệnh về hàng đợi,
/// phân quyền theo nhóm phòng, kết quả đã trả không sửa / xóa, bổ sung không giới hạn thời gian.
/// </summary>
[Collection("db")]
public class ClsLabTests
{
    private static readonly DateOnly Day = new(2026, 9, 15);
    private static readonly byte[] Pdf = Encoding.UTF8.GetBytes("%PDF-1.4 ket qua");
    private static readonly byte[] Jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10];

    private sealed record Scenario(int DoctorId, int VisitId, int PatientId, string QrToken, string Code, List<int> OtherVisits,
        string LabGroup, string EcgGroup, ClsService Lab, ClsService Ecg);

    /// <summary>
    /// 1 bác sĩ, <paramref name="patients"/> người bệnh đã check-in; người đầu đang khám và được chỉ định 2 dịch vụ ở 2 phòng
    /// (xét nghiệm + thăm dò chức năng). Nhóm phòng đặt tên ngẫu nhiên để các test chạy song song không lẫn danh sách chờ.
    /// </summary>
    private static async Task<Scenario> Ordered(Stack s, int patients = 2)
    {
        var spec = await T.Specialty(s.Db);
        var d = await T.Doctor(s.Db, spec, Day, Session.Morning, withAccount: true);
        await T.Quota(s.Db, spec, Day, Session.Morning, 50);
        var visits = new List<int>();
        AppointmentDto? first = null;
        for (var i = 0; i < patients; i++)
        {
            var p = await T.Patient(s.Db, $"BN {i + 1}");
            var a = await s.Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning));
            first ??= a;
            visits.Add((await s.Checkin.Checkin(new CheckinRequest(a.QrToken, null))).VisitId);
            s.Clock.Now = s.Clock.Now.AddMinutes(1);
        }
        var q = await s.Queue.CallNext(d.Id);
        await s.Queue.ConfirmArrived(d.Id, q.Called!.Id);

        var tag = Guid.NewGuid().ToString("N")[..6];
        var lab = await T.ClsService(s.Db, "Xét nghiệm " + tag, "Mỡ máu");
        var ecg = await T.ClsService(s.Db, "Thăm dò " + tag, "Điện tâm đồ");
        await s.Queue.OrderCls(d.Id, visits[0], [new ClsOrderRequest(lab.Id, null), new ClsOrderRequest(ecg.Id, "Đau ngực")]);
        var v = s.Db.Visits.Single(x => x.Id == visits[0]);
        return new Scenario(d.Id, v.Id, v.PatientId, first!.QrToken, first.Code, visits.Skip(1).ToList(), lab.Group, ecg.Group, lab, ecg);
    }

    private static int OrderOf(Stack s, int visitId, ClsService svc) => s.Db.ClsOrders.Single(o => o.VisitId == visitId && o.ClsServiceId == svc.Id).Id;

    [Fact] // Luồng chuẩn: quét mã → tiếp nhận → trả kết quả từng phòng → đủ kết quả thì tự về cuối hàng đợi bác sĩ
    public async Task Results_from_all_rooms_return_patient_to_doctor_queue()
    {
        var s = new Stack();
        var sc = await Ordered(s);
        var labTech = await T.ClsTech(s.Db, sc.LabGroup);
        var ecgTech = await T.ClsTech(s.Db, sc.EcgGroup);
        var labOrder = OrderOf(s, sc.VisitId, sc.Lab);
        var ecgOrder = OrderOf(s, sc.VisitId, sc.Ecg);
        Assert.Contains(sc.LabGroup, s.Notifier.ClsQueueChangedGroups); // phòng nhận chỉ định được báo ngay

        // Danh sách chờ của phòng xét nghiệm có người bệnh; chỉ thấy chỉ định của phòng mình
        var list = await s.Lab.Worklist(labTech.Id, Day);
        var item = Assert.Single(list.Waiting, x => x.VisitId == sc.VisitId);
        Assert.Equal(sc.Lab.Id, Assert.Single(item.Orders).ClsServiceId);
        Assert.Equal(1, item.OtherRoomsUnfinished);

        // Chưa quét mã (chưa tiếp nhận) thì không tải / trả kết quả được
        var notReceived = await Assert.ThrowsAsync<AppException>(() => s.Lab.Upload(labTech.Id, labOrder, "kq.pdf", Pdf.Length, new MemoryStream(Pdf)));
        Assert.Equal(ErrorCode.ClsNotReceived, notReceived.Code);

        // App người bệnh hiện lại mã QR (đã ẩn sau check-in) để đưa KTV quét khi còn chỉ định chưa xong
        var journey = await s.Patient.Current(sc.PatientId);
        Assert.Equal(sc.QrToken, journey!.ClsQrToken);
        Assert.Equal(sc.Code, journey.AppointmentCode);

        // Quét mã QR trên app (cùng mã check-in) → phiếu của phòng → tiếp nhận
        var found = await s.Lab.Lookup(labTech.Id, new ClsLookupRequest(sc.QrToken, null));
        Assert.Equal(sc.VisitId, found.VisitId);
        var received = await s.Lab.Receive(labTech.Id, sc.VisitId);
        Assert.Equal(ClsOrderStatus.InProgress, received.Orders[0].Status);
        Assert.NotNull(received.Orders[0].StartedAt);
        var twice = await Assert.ThrowsAsync<AppException>(() => s.Lab.Receive(labTech.Id, sc.VisitId));
        Assert.Equal(ErrorCode.InvalidState, twice.Code);

        // Trả kết quả phải có file hoặc kết quả tóm tắt
        var empty = await Assert.ThrowsAsync<AppException>(() => s.Lab.Complete(labTech.Id, labOrder, "  "));
        Assert.Equal(ErrorCode.ClsResultRequired, empty.Code);
        var file = await s.Lab.Upload(labTech.Id, labOrder, "mo-mau.pdf", Pdf.Length, new MemoryStream(Pdf));
        Assert.Equal(labOrder, file.ClsOrderId);
        var labDone = await s.Lab.Complete(labTech.Id, labOrder, "Cholesterol toàn phần 6,2 mmol/L");
        Assert.Equal(ClsOrderStatus.Done, labDone.Orders[0].Status);
        Assert.Equal("KTV Test", labDone.Orders[0].PerformedByName);

        // Còn phòng thăm dò chưa xong → người bệnh vẫn Chờ KQ CLS
        Assert.Equal(VisitStatus.WaitingCls, s.Db.Visits.Single(v => v.Id == sc.VisitId).Status);
        Assert.Contains((await s.Lab.Worklist(labTech.Id, Day)).Finished, x => x.VisitId == sc.VisitId);

        // Kết quả đã trả là chứng từ: không xóa file, không trả lại
        var locked = await Assert.ThrowsAsync<AppException>(() => s.Lab.DeleteFile(labTech.Id, file.Id));
        Assert.Equal(ErrorCode.ClsResultLocked, locked.Code);
        var again = await Assert.ThrowsAsync<AppException>(() => s.Lab.Complete(labTech.Id, labOrder, "sửa"));
        Assert.Equal(ErrorCode.ClsResultLocked, again.Code);

        // Phòng thăm dò nhập mã lịch hẹn (không quét được), trả kết quả → chỉ định cuối cùng xong → tự về hàng đợi
        await s.Lab.Lookup(ecgTech.Id, new ClsLookupRequest(null, sc.Code.ToLowerInvariant()));
        await s.Lab.Receive(ecgTech.Id, sc.VisitId);
        s.Clock.Now = s.Clock.Now.AddMinutes(20);
        await s.Lab.Upload(ecgTech.Id, ecgOrder, "ecg.jpg", Jpeg.Length, new MemoryStream(Jpeg));
        await s.Lab.Complete(ecgTech.Id, ecgOrder, null);

        var v = s.Db.Visits.Single(x => x.Id == sc.VisitId);
        Assert.Equal(VisitStatus.Waiting, v.Status);
        Assert.True(v.ReturnedFromCls);
        Assert.Contains(s.Db.Notifications, n => n.Type == NotificationType.ClsResultsReady && n.VisitId == sc.VisitId);
        var queue = await s.Queue.Snapshot(sc.DoctorId, Day, Session.Morning);
        Assert.Equal(sc.VisitId, queue.Waiting[^1].Id); // cuối hàng đợi (khám lần 2)
        Assert.Empty(queue.WaitingCls);
        Assert.Null((await s.Patient.Current(sc.PatientId))!.ClsQrToken); // đủ kết quả → không còn hiện QR

        // Bác sĩ xem kết quả theo từng chỉ định, file gắn đúng chỉ định; người bệnh xem được file
        var detail = await s.Exam.Get(sc.DoctorId, sc.VisitId);
        Assert.All(detail.ClsOrders, o => Assert.Equal(ClsOrderStatus.Done, o.Status));
        Assert.Equal(2, detail.ClsFiles.Count);
        Assert.Contains(detail.ClsFiles, f => f.ClsOrderId == ecgOrder);
        var view = await s.Files.Open(FakeUser.Patient(sc.PatientId), file.Id);
        Assert.Equal(Pdf, Convert.FromBase64String(view.Base64));
    }

    [Fact] // KTV chỉ thao tác trong nhóm phòng của mình; chưa gán nhóm thì không làm việc được
    public async Task Technician_limited_to_own_room_group()
    {
        var s = new Stack();
        var sc = await Ordered(s);
        var labTech = await T.ClsTech(s.Db, sc.LabGroup);
        var otherTech = await T.ClsTech(s.Db, "Phòng khác " + Guid.NewGuid().ToString("N")[..6]);
        var noGroup = await T.ClsTech(s.Db, null);
        var ecgOrder = OrderOf(s, sc.VisitId, sc.Ecg);

        var foreign = await Assert.ThrowsAsync<AppException>(() => s.Lab.Get(otherTech.Id, sc.VisitId));
        Assert.Equal(ErrorCode.NoClsOrder, foreign.Code);
        var notMine = await Assert.ThrowsAsync<AppException>(() => s.Lab.Complete(labTech.Id, ecgOrder, "x"));
        Assert.Equal(ErrorCode.NotFound, notMine.Code);
        var unassigned = await Assert.ThrowsAsync<AppException>(() => s.Lab.Worklist(noGroup.Id, Day));
        Assert.Equal(ErrorCode.Forbidden, unassigned.Code);
        Assert.DoesNotContain((await s.Lab.Worklist(otherTech.Id, Day)).Waiting, x => x.VisitId == sc.VisitId);

        // Người bệnh chưa check-in: tra mã báo rõ lý do
        var spec = await T.Specialty(s.Db);
        await T.Doctor(s.Db, spec, Day, Session.Morning);
        await T.Quota(s.Db, spec, Day, Session.Morning, 5);
        var p = await T.Patient(s.Db);
        var booked = await s.Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning));
        var notIn = await Assert.ThrowsAsync<AppException>(() => s.Lab.Lookup(labTech.Id, new ClsLookupRequest(booked.QrToken, null)));
        Assert.Equal(ErrorCode.NoClsOrder, notIn.Code);

        // Xem file: KTV phòng có chỉ định được, KTV phòng khác không
        await s.Lab.Receive(labTech.Id, sc.VisitId);
        var f = await s.Lab.Upload(labTech.Id, OrderOf(s, sc.VisitId, sc.Lab), "kq.pdf", Pdf.Length, new MemoryStream(Pdf));
        Assert.Equal("application/pdf", (await s.Files.Open(FakeUser.ClsTech(labTech.Id), f.Id)).ContentType);
        var denied = await Assert.ThrowsAsync<AppException>(() => s.Files.Open(FakeUser.ClsTech(otherTech.Id), f.Id));
        Assert.Equal(ErrorCode.NotFound, denied.Code);
    }

    [Fact] // NFR-08: loại file, dung lượng, nội dung giả mạo; file tải nhầm xóa được khi chưa trả kết quả
    public async Task Upload_file_rules()
    {
        var s = new Stack();
        var sc = await Ordered(s, 1);
        var tech = await T.ClsTech(s.Db, sc.LabGroup);
        var order = OrderOf(s, sc.VisitId, sc.Lab);
        await s.Lab.Receive(tech.Id, sc.VisitId);

        var badType = await Assert.ThrowsAsync<AppException>(() => s.Lab.Upload(tech.Id, order, "ketqua.exe", Pdf.Length, new MemoryStream(Pdf)));
        Assert.Equal(ErrorCode.FileType, badType.Code);
        var tooBig = await Assert.ThrowsAsync<AppException>(() => s.Lab.Upload(tech.Id, order, "ketqua.pdf", 11L * 1024 * 1024, new MemoryStream(Pdf)));
        Assert.Equal(ErrorCode.FileTooLarge, tooBig.Code);
        // Đổi tên file HTML thành .png → bị chặn theo nội dung (chống XSS qua file tải lên)
        var html = Encoding.UTF8.GetBytes("<html><script>alert(1)</script></html>");
        var spoofed = await Assert.ThrowsAsync<AppException>(() => s.Lab.Upload(tech.Id, order, "anh.png", html.Length, new MemoryStream(html)));
        Assert.Equal(ErrorCode.FileType, spoofed.Code);

        var wrong = await s.Lab.Upload(tech.Id, order, "nham.pdf", Pdf.Length, new MemoryStream(Pdf));
        await s.Lab.DeleteFile(tech.Id, wrong.Id); // còn đang thực hiện → xóa được
        Assert.Empty((await s.Lab.Get(tech.Id, sc.VisitId)).Files);
    }

    [Fact] // Không thực hiện (kèm lý do) cũng kết thúc chỉ định; kết quả trả muộn sau khi bác sĩ kết luận vẫn nhận, không giới hạn ngày
    public async Task Not_performed_and_late_results_without_deadline()
    {
        var s = new Stack();
        var sc = await Ordered(s, 1);
        var labTech = await T.ClsTech(s.Db, sc.LabGroup);
        var ecgTech = await T.ClsTech(s.Db, sc.EcgGroup);
        var labOrder = OrderOf(s, sc.VisitId, sc.Lab);
        var ecgOrder = OrderOf(s, sc.VisitId, sc.Ecg);

        // Người bệnh từ chối đo điện tâm đồ: phải có lý do
        var noReason = await Assert.ThrowsAsync<AppException>(() => s.Lab.Skip(ecgTech.Id, ecgOrder, " "));
        Assert.Equal(ErrorCode.Validation, noReason.Code);
        var skipped = await s.Lab.Skip(ecgTech.Id, ecgOrder, "Người bệnh từ chối");
        Assert.Equal(ClsOrderStatus.NotPerformed, skipped.Orders[0].Status);
        Assert.Equal(VisitStatus.WaitingCls, s.Db.Visits.Single(v => v.Id == sc.VisitId).Status); // xét nghiệm chưa xong

        // Xét nghiệm đã lấy mẫu nhưng kết quả trả muộn: bác sĩ gọi người bệnh về trước (dự phòng) và kết luận
        await s.Lab.Receive(labTech.Id, sc.VisitId);
        await s.Queue.ReturnFromClsByDoctor(sc.DoctorId, sc.VisitId);
        var q = await s.Queue.CallNext(sc.DoctorId);
        await s.Queue.ConfirmArrived(sc.DoctorId, q.Called!.Id);
        await s.Exam.Complete(sc.DoctorId, sc.VisitId, new ExamRequest("Đau ngực", "Theo dõi rối loạn mỡ máu", "Chờ kết quả mỡ máu", null, null, null, null));

        // 30 ngày sau vẫn trả được kết quả (không còn hạn bổ sung) → người bệnh được báo
        s.Clock.Now = s.Clock.Now.AddDays(30);
        await s.Lab.Upload(labTech.Id, labOrder, "mo-mau.pdf", Pdf.Length, new MemoryStream(Pdf));
        await s.Lab.Complete(labTech.Id, labOrder, "LDL 4,1 mmol/L");
        Assert.Equal(VisitStatus.Done, s.Db.Visits.Single(v => v.Id == sc.VisitId).Status);
        Assert.Contains(s.Db.Notifications, n => n.Type == NotificationType.ClsFileAdded && n.VisitId == sc.VisitId);
        Assert.DoesNotContain(s.Db.Notifications, n => n.Type == NotificationType.ClsResultsReady && n.VisitId == sc.VisitId);

        // Bổ sung thêm file cho kết quả đã trả: được, và lại báo người bệnh
        var before = s.Db.Notifications.Count(n => n.VisitId == sc.VisitId && n.Type == NotificationType.ClsFileAdded);
        await s.Lab.Upload(labTech.Id, labOrder, "mo-mau-trang-2.jpg", Jpeg.Length, new MemoryStream(Jpeg));
        Assert.Equal(before + 1, s.Db.Notifications.Count(n => n.VisitId == sc.VisitId && n.Type == NotificationType.ClsFileAdded));
        var notPerformed = await Assert.ThrowsAsync<AppException>(() => s.Lab.Upload(ecgTech.Id, ecgOrder, "ecg.jpg", Jpeg.Length, new MemoryStream(Jpeg)));
        Assert.Equal(ErrorCode.ClsResultLocked, notPerformed.Code);
    }

    [Fact] // Quản trị tạo tài khoản KTV: bắt buộc nhóm phòng có trong danh mục dịch vụ CLS
    public async Task Admin_creates_technician_with_valid_group()
    {
        var s = new Stack();
        var svc = await T.ClsService(s.Db, "Chẩn đoán hình ảnh " + Guid.NewGuid().ToString("N")[..6]);
        var accounts = new StaffAccountService(s.Db, s.Clock, new MemoryCache(new MemoryCacheOptions()));

        var missing = await Assert.ThrowsAsync<AppException>(() => accounts.Create(new CreateStaffAccountRequest(T.NextPhone(), "KTV A", UserRole.ClsTech, null, "matkhau123")));
        Assert.Equal(ErrorCode.Validation, missing.Code);
        var unknown = await Assert.ThrowsAsync<AppException>(() => accounts.Create(new CreateStaffAccountRequest(T.NextPhone(), "KTV A", UserRole.ClsTech, null, "matkhau123", "Không có")));
        Assert.Equal(ErrorCode.Validation, unknown.Code);

        var ok = await accounts.Create(new CreateStaffAccountRequest(T.NextPhone(), "KTV A", UserRole.ClsTech, null, "matkhau123", svc.Group));
        Assert.Equal(UserRole.ClsTech, ok.Role);
        Assert.Equal(svc.Group, ok.ClsGroup);
        Assert.Contains(await accounts.List(), a => a.Id == ok.Id);
    }

    // ---------- Tình huống biên: hết buổi, bác sĩ nghỉ, người bệnh bỏ về ----------

    private static readonly DateTime Afternoon = Day.ToDateTime(new TimeOnly(14, 0));

    private static async Task AddShift(Stack s, int doctorId, Session session)
    {
        s.Db.Shifts.Add(new Shift { DoctorId = doctorId, Date = Day, Session = session });
        await s.Db.SaveChangesAsync();
    }

    /// <summary>Hai phòng trả kết quả cho mọi chỉ định của lượt khám.</summary>
    private static async Task CompleteAll(Stack s, Scenario sc)
    {
        foreach (var (group, svc) in new[] { (sc.LabGroup, sc.Lab), (sc.EcgGroup, sc.Ecg) })
        {
            var tech = await T.ClsTech(s.Db, group);
            await s.Lab.Receive(tech.Id, sc.VisitId);
            await s.Lab.Complete(tech.Id, OrderOf(s, sc.VisitId, svc), "Bình thường");
        }
    }

    private static Specialty SpecialtyOf(Stack s, int doctorId) => s.Db.Doctors.Include(d => d.Specialty).Single(d => d.Id == doctorId).Specialty;

    [Fact] // Kết quả về khi đã sang buổi chiều: bác sĩ chỉ định trực chiều → hàng đợi buổi chiều của bác sĩ, gọi được
    public async Task Results_after_session_change_go_to_current_session()
    {
        var s = new Stack();
        var sc = await Ordered(s, 1);
        await AddShift(s, sc.DoctorId, Session.Afternoon);

        s.Clock.Now = Afternoon;
        await CompleteAll(s, sc);

        var v = s.Db.Visits.Single(x => x.Id == sc.VisitId);
        Assert.Equal((VisitStatus.Waiting, Session.Afternoon, sc.DoctorId), (v.Status, v.Session, v.DoctorId));
        var called = await s.Queue.CallNext(sc.DoctorId);
        Assert.Equal(sc.VisitId, called.Called!.Id);
    }

    [Fact] // Sang buổi chiều mà bác sĩ chỉ định không trực → bác sĩ cùng chuyên khoa đang trực khám lần 2
    public async Task Results_go_to_colleague_when_ordering_doctor_off_duty()
    {
        var s = new Stack();
        var sc = await Ordered(s, 1);
        var colleague = await T.Doctor(s.Db, SpecialtyOf(s, sc.DoctorId), Day, Session.Afternoon);

        s.Clock.Now = Afternoon;
        await CompleteAll(s, sc);

        var v = s.Db.Visits.Single(x => x.Id == sc.VisitId);
        Assert.Equal((VisitStatus.Waiting, Session.Afternoon, colleague.Id), (v.Status, v.Session, v.DoctorId));
        var notice = s.Db.Notifications.Single(n => n.VisitId == sc.VisitId && n.Type == NotificationType.ClsResultsReady);
        Assert.StartsWith("Bác sĩ chỉ định không trực buổi này", notice.Body);
    }

    [Fact] // Không còn bác sĩ trực: giữ "Chờ KQ CLS"; sang ngày mới thì đóng lượt, chỉ định chưa làm ghi Không thực hiện
    public async Task Unfinished_visits_are_closed_next_day()
    {
        var s = new Stack();
        var sc = await Ordered(s, 1);
        var labTech = await T.ClsTech(s.Db, sc.LabGroup);
        var ecgTech = await T.ClsTech(s.Db, sc.EcgGroup);
        var labOrder = OrderOf(s, sc.VisitId, sc.Lab);
        var ecgOrder = OrderOf(s, sc.VisitId, sc.Ecg);

        // Hết ngày: xét nghiệm đã lấy mẫu (chờ kết quả), điện tâm đồ người bệnh chưa đến làm
        await s.Lab.Receive(labTech.Id, sc.VisitId);
        await s.Lab.CloseUnfinishedVisits();
        Assert.Equal(VisitStatus.WaitingCls, s.Db.Visits.Single(x => x.Id == sc.VisitId).Status); // trong ngày thì chưa đóng

        // CSDL test dùng chung: có thể đóng thêm lượt dở của test khác, nên chỉ kiểm tra lượt của mình
        s.Clock.Now = Day.AddDays(1).ToDateTime(new TimeOnly(0, 10));
        Assert.True(await s.Lab.CloseUnfinishedVisits() >= 1);

        var v = s.Db.Visits.Include(x => x.ClsOrders).Single(x => x.Id == sc.VisitId);
        Assert.Equal(VisitStatus.Skipped, v.Status);
        Assert.Equal(ClsOrderStatus.InProgress, v.ClsOrders.Single(o => o.Id == labOrder).Status);
        Assert.Equal(ClsOrderStatus.NotPerformed, v.ClsOrders.Single(o => o.Id == ecgOrder).Status);
        Assert.Contains(s.Db.Notifications, n => n.VisitId == sc.VisitId && n.Type == NotificationType.Skipped);

        // KTV vẫn trả được kết quả mẫu đã lấy → người bệnh được báo, lượt khám không mở lại
        await s.Lab.Complete(labTech.Id, labOrder, "Glucose 5,4 mmol/L");
        Assert.Equal(VisitStatus.Skipped, s.Db.Visits.Single(x => x.Id == sc.VisitId).Status);
        Assert.Contains(s.Db.Notifications, n => n.VisitId == sc.VisitId && n.Type == NotificationType.ClsFileAdded);
        var reopen = await Assert.ThrowsAsync<AppException>(() => s.Lab.Receive(ecgTech.Id, sc.VisitId));
        Assert.Equal(ErrorCode.InvalidState, reopen.Code);
    }

    [Fact] // Sang buổi chiều, không bác sĩ nào của chuyên khoa trực → không xếp vào hàng đợi không ai gọi
    public async Task No_doctor_on_duty_keeps_visit_waiting_cls()
    {
        var s = new Stack();
        var sc = await Ordered(s, 1);

        s.Clock.Now = Afternoon;
        await CompleteAll(s, sc);

        Assert.Equal(VisitStatus.WaitingCls, s.Db.Visits.Single(x => x.Id == sc.VisitId).Status);
        var notice = s.Db.Notifications.Single(n => n.VisitId == sc.VisitId && n.Type == NotificationType.ClsResultsReady);
        Assert.Contains("đặt lịch tái khám", notice.Body);
    }

    [Fact] // Bác sĩ nghỉ đột xuất: người đang làm CLS chuyển theo, có kết quả thì khám lần 2 với bác sĩ nhận
    public async Task Transfer_moves_patients_doing_cls()
    {
        var s = new Stack();
        var sc = await Ordered(s, 1);
        var receiver = await T.Doctor(s.Db, SpecialtyOf(s, sc.DoctorId), Day, Session.Morning);

        var moved = await s.Queue.Transfer(sc.DoctorId, Day, Session.Morning);
        Assert.Contains(moved.Moves, m => m.VisitId == sc.VisitId && m.ToDoctorId == receiver.Id);

        await CompleteAll(s, sc);
        var v = s.Db.Visits.Single(x => x.Id == sc.VisitId);
        Assert.Equal((VisitStatus.Waiting, receiver.Id), (v.Status, v.DoctorId));
    }

    [Fact] // Mọi chỉ định đều không thực hiện: vẫn về hàng đợi, thông báo không nói "đọc kết quả"
    public async Task All_not_performed_message_does_not_mention_results()
    {
        var s = new Stack();
        var sc = await Ordered(s, 1);
        await s.Lab.Skip((await T.ClsTech(s.Db, sc.LabGroup)).Id, OrderOf(s, sc.VisitId, sc.Lab), "Chưa nhịn ăn");
        await s.Lab.Skip((await T.ClsTech(s.Db, sc.EcgGroup)).Id, OrderOf(s, sc.VisitId, sc.Ecg), "Máy bảo trì");

        Assert.Equal(VisitStatus.Waiting, s.Db.Visits.Single(x => x.Id == sc.VisitId).Status);
        var notice = s.Db.Notifications.Single(n => n.VisitId == sc.VisitId && n.Type == NotificationType.ClsResultsReady);
        Assert.Contains("không thực hiện được", notice.Body);
        Assert.DoesNotContain("đọc kết quả", notice.Body);
    }
}
