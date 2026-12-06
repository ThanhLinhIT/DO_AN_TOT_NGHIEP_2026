using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Clinic.Tests;

/// <summary>Bộ dịch vụ dựng cho một DbContext (mỗi thao tác đồng thời cần DbContext riêng).</summary>
public class Stack
{
    public ClinicDbContext Db { get; }
    public FakeClock Clock { get; }
    public FakeNotifier Notifier { get; } = new();
    public PushQueue Push { get; } = new();
    public BookingService Booking { get; }
    public QueueService Queue { get; }
    public CheckinService Checkin { get; }
    public NotificationService Notify { get; }
    public SettingsService Settings { get; }
    public ExamService Exam { get; }
    public FileService Files { get; }
    public ClsLabService Lab { get; }
    public PatientService Patient { get; }
    public PatientRecordService Records { get; }

    public Stack(FakeClock? clock = null)
    {
        Db = DbFixture.CreateContext();
        Clock = clock ?? new FakeClock();
        var st = T.SessionTime(Clock);
        Settings = new SettingsService(Db);
        Notify = new NotificationService(Db, Notifier, Push, Clock, NullLogger<NotificationService>.Instance);
        Booking = new BookingService(Db, Clock, st, Settings, Notify);
        Queue = new QueueService(Db, Clock, st, Settings, Notify);
        Checkin = new CheckinService(Db, Clock, st, Queue, Notify, Settings, Booking);
        Exam = new ExamService(Db, Clock, Queue, Notify);
        Files = new FileService(Db, Clock, Settings);
        Lab = new ClsLabService(Db, Clock, Queue, Files, Notify);
        Records = new PatientRecordService(Db, Clock);
        Patient = new PatientService(Db, Clock, st, Queue, Exam, Records, Settings);
    }
}

[Collection("db")]
public class QueueTests
{
    private static readonly DateOnly Day = new(2026, 9, 15);

    /// <summary>Chuyên khoa + N bác sĩ trực sáng + ngưỡng + M bệnh nhân đã đặt lịch. Trả về (spec, doctors, appointments).</summary>
    private static async Task<(Specialty spec, List<Doctor> doctors, List<AppointmentDto> appts)> Scenario(Stack s, int doctorCount, int patientCount, int quota = 50)
    {
        var spec = await T.Specialty(s.Db);
        var doctors = new List<Doctor>();
        for (var i = 0; i < doctorCount; i++) doctors.Add(await T.Doctor(s.Db, spec, Day, Session.Morning));
        await T.Quota(s.Db, spec, Day, Session.Morning, quota);
        var appts = new List<AppointmentDto>();
        for (var i = 0; i < patientCount; i++)
        {
            var p = await T.Patient(s.Db, $"BN {i + 1}");
            appts.Add(await s.Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning)));
        }
        return (spec, doctors, appts);
    }

    [Fact] // TC-CI-01 + BR-03: mã đã dùng / sai buổi / đã hủy → lỗi riêng biệt
    public async Task Checkin_rejects_used_wrong_session_and_cancelled_codes()
    {
        var s = new Stack();
        var (_, _, appts) = await Scenario(s, 1, 3);

        var ok = await s.Checkin.Checkin(new CheckinRequest(appts[0].QrToken, null));
        Assert.Equal(1, ok.QueueNumber);
        var used = await Assert.ThrowsAsync<AppException>(() => s.Checkin.Checkin(new CheckinRequest(appts[0].QrToken, null)));
        Assert.Equal(ErrorCode.QrUsed, used.Code);

        // nhập tay bằng mã LH… cũng được (FR-TN-02)
        var byCode = await s.Checkin.Checkin(new CheckinRequest(null, appts[1].Code.ToLower()));
        Assert.Equal(2, byCode.QueueNumber);

        s.Clock.Now = new DateTime(2026, 9, 15, 14, 0, 0); // buổi chiều
        var wrong = await Assert.ThrowsAsync<AppException>(() => s.Checkin.Checkin(new CheckinRequest(appts[2].QrToken, null)));
        Assert.Equal(ErrorCode.QrExpired, wrong.Code); // buổi sáng đã kết thúc

        s.Clock.Now = new FakeClock().Now;
        await s.Booking.Cancel(s.Db.Appointments.Single(a => a.Id == appts[2].Id).PatientId, appts[2].Id);
        var cancelled = await Assert.ThrowsAsync<AppException>(() => s.Checkin.Checkin(new CheckinRequest(null, appts[2].Code)));
        Assert.Equal(ErrorCode.QrCancelled, cancelled.Code);

        var notFound = await Assert.ThrowsAsync<AppException>(() => s.Checkin.Checkin(new CheckinRequest("khong-ton-tai", null)));
        Assert.Equal(ErrorCode.QrNotFound, notFound.Code);
    }

    [Fact] // BR-05 + BR-06: cân bằng tải, hòa → Id nhỏ hơn; số thứ tự = số đặt lịch (không đánh lại theo bác sĩ)
    public async Task Checkin_assigns_least_loaded_doctor_with_id_tiebreak()
    {
        var s = new Stack();
        var (_, doctors, appts) = await Scenario(s, 2, 4);
        var d1 = doctors[0].Id; var d2 = doctors[1].Id;

        var r1 = await s.Checkin.Checkin(new CheckinRequest(appts[0].QrToken, null));
        var r2 = await s.Checkin.Checkin(new CheckinRequest(appts[1].QrToken, null));
        var r3 = await s.Checkin.Checkin(new CheckinRequest(appts[2].QrToken, null));
        Assert.Equal(d1, r1.DoctorId); Assert.Equal(1, r1.QueueNumber);  // 0-0 hòa → Id nhỏ
        Assert.Equal(d2, r2.DoctorId); Assert.Equal(2, r2.QueueNumber);  // 1-0 → d2, vẫn giữ số đặt lịch 2
        Assert.Equal(d1, r3.DoctorId); Assert.Equal(3, r3.QueueNumber);  // 1-1 hòa → d1

        // Bác sĩ 1 gọi số 1 → d1 đang bận: 1 chờ + 1 đang gọi = 2; d2 rảnh: 1 chờ = 1 → người tiếp theo sang d2
        await s.Queue.CallNext(d1);
        var r4 = await s.Checkin.Checkin(new CheckinRequest(appts[3].QrToken, null));
        Assert.Equal(d2, r4.DoctorId);
    }

    [Fact] // BR-05: bác sĩ đang khám được tính thêm một người → người mới check-in vào bác sĩ đang rảnh, không chờ bác sĩ bận
    public async Task Checkin_prefers_idle_doctor_over_busy_one()
    {
        var s = new Stack();
        var (_, doctors, appts) = await Scenario(s, 2, 2);
        var d1 = doctors[0].Id; var d2 = doctors[1].Id;

        var r1 = await s.Checkin.Checkin(new CheckinRequest(appts[0].QrToken, null));
        Assert.Equal(d1, r1.DoctorId);
        var q = await s.Queue.CallNext(d1);
        await s.Queue.ConfirmArrived(d1, q.Called!.Id);              // d1 đang khám số 1, không ai chờ

        var r2 = await s.Checkin.Checkin(new CheckinRequest(appts[1].QrToken, null));
        Assert.Equal((d2, 0, s.Clock.Now), (r2.DoctorId, r2.Ahead, r2.EstimatedAt)); // d2 rảnh → vào khám ngay
    }

    [Fact] // BR-05: hai bác sĩ cùng đang khám một người → người mới vào bác sĩ sắp khám xong, không vào bác sĩ vừa bắt đầu khám
    public async Task Checkin_prefers_doctor_who_finishes_sooner()
    {
        var s = new Stack();
        var (_, doctors, appts) = await Scenario(s, 2, 3);
        var d1 = doctors[0].Id; var d2 = doctors[1].Id;
        var t0 = s.Clock.Now;

        var r1 = await s.Checkin.Checkin(new CheckinRequest(appts[0].QrToken, null));
        Assert.Equal(d1, r1.DoctorId);
        await s.Queue.ConfirmArrived(d1, (await s.Queue.CallNext(d1)).Called!.Id);   // d1 khám từ t0
        s.Clock.Now = t0.AddMinutes(7);
        var r2 = await s.Checkin.Checkin(new CheckinRequest(appts[1].QrToken, null));
        Assert.Equal(d2, r2.DoctorId);
        await s.Queue.ConfirmArrived(d2, (await s.Queue.CallNext(d2)).Called!.Id);   // d2 khám từ t0 + 7'

        s.Clock.Now = t0.AddMinutes(8);  // cả hai đều đang khám, không ai chờ: d1 rảnh ~t0+10', d2 rảnh ~t0+17'
        var r3 = await s.Checkin.Checkin(new CheckinRequest(appts[2].QrToken, null));
        Assert.Equal((d1, t0.AddMinutes(10)), (r3.DoctorId, r3.EstimatedAt));
    }

    [Fact] // BR-05b: hàng của bác sĩ trống → "Gọi số tiếp theo" nhận người đứng đầu hàng của bác sĩ cùng khoa, giữ nguyên số
    public async Task CallNext_takes_head_of_peer_queue_when_own_queue_is_empty()
    {
        var s = new Stack();
        var (_, doctors, appts) = await Scenario(s, 2, 4);
        var d1 = doctors[0].Id; var d2 = doctors[1].Id;
        var rs = new List<CheckinResult>();
        foreach (var a in appts) rs.Add(await s.Checkin.Checkin(new CheckinRequest(a.QrToken, null)));
        // d1: số 1, 3 — d2: số 2, 4. d1 gọi số 1, d2 gọi số 2
        await s.Queue.ConfirmArrived(d1, (await s.Queue.CallNext(d1)).Called!.Id);
        var no2 = (await s.Queue.ConfirmArrived(d2, (await s.Queue.CallNext(d2)).Called!.Id)).Examining!.Id;
        Assert.Equal(1, (await s.Queue.Snapshot(d1)).PeersWaiting);

        // d2 khám nhanh, gọi tiếp số 4 rồi khám xong; hàng d2 trống trong khi số 3 vẫn chờ d1 đang khám lâu
        s.Clock.Now = s.Clock.Now.AddMinutes(4);
        await s.Exam.Complete(d2, no2, new ExamRequest("Ho", "Viêm họng", "Viêm họng cấp", null, null, null, null));
        var q2 = await s.Queue.CallNext(d2);
        var no4 = q2.Called!;
        await s.Exam.Complete(d2, (await s.Queue.ConfirmArrived(d2, no4.Id)).Examining!.Id,
            new ExamRequest("Ho", "Viêm họng", "Viêm họng cấp", null, null, null, null));
        // Người quay lại sau cận lâm sàng không bị bác sĩ khác nhận: kết quả do bác sĩ đã chỉ định kết luận
        await s.Db.Visits.Where(v => v.Id == rs[2].VisitId).ExecuteUpdateAsync(x => x.SetProperty(v => v.ReturnedFromCls, true));
        Assert.Equal(0, (await s.Queue.Snapshot(d2)).PeersWaiting);
        await Assert.ThrowsAsync<AppException>(() => s.Queue.CallNext(d2));
        await s.Db.Visits.Where(v => v.Id == rs[2].VisitId).ExecuteUpdateAsync(x => x.SetProperty(v => v.ReturnedFromCls, false));

        var afterTake = await s.Queue.CallNext(d2);
        Assert.Equal(rs[2].VisitId, afterTake.Called!.Id);            // nhận số 3 từ hàng d1
        Assert.Empty((await s.Queue.Snapshot(d1)).Waiting);
        var visit = await s.Db.Visits.AsNoTracking().FirstAsync(v => v.Id == rs[2].VisitId);
        Assert.Equal((d2, rs[2].QueueNumber), (visit.DoctorId, visit.QueueNumber));
        Assert.Contains(s.Db.Notifications, n => n.Type == NotificationType.Called && n.VisitId == rs[2].VisitId && n.Body.Contains("khám sớm hơn"));
    }

    [Fact] // Giờ dự kiến vào khám tính cả người đang khám dở: bác sĩ bắt đầu khám lúc T → rảnh khoảng T + 10'
    public async Task Estimate_counts_the_patient_being_examined()
    {
        var s = new Stack();
        var (_, doctors, appts) = await Scenario(s, 1, 2);
        var d1 = doctors[0].Id;

        await s.Checkin.Checkin(new CheckinRequest(appts[0].QrToken, null));
        var q = await s.Queue.CallNext(d1);
        await s.Queue.ConfirmArrived(d1, q.Called!.Id);              // bắt đầu khám số 1
        var started = s.Clock.Now;
        s.Clock.Now = started.AddMinutes(3);

        var r2 = await s.Checkin.Checkin(new CheckinRequest(appts[1].QrToken, null));
        Assert.Equal((0, started.AddMinutes(10)), (r2.Ahead, r2.EstimatedAt)); // không ai chờ trước, nhưng phải đợi số 1 khám xong
    }

    [Fact] // TC-CI-02 / TV-02 + TV-03: 10 check-in đồng thời, 2 bác sĩ → lệch ≤ 1; cùng một mã 2 lần → 1 thành công
    public async Task Concurrent_checkins_balance_load_and_qr_used_once()
    {
        var setup = new Stack();
        var (_, doctors, appts) = await Scenario(setup, 2, 10);

        var tasks = appts.Select(a => Task.Run(async () =>
        {
            var st = new Stack();
            try { return (await st.Checkin.Checkin(new CheckinRequest(a.QrToken, null))).DoctorId.ToString(); }
            catch (AppException ex) { return ex.Code; }
        }));
        var results = await Task.WhenAll(tasks);
        var n1 = results.Count(r => r == doctors[0].Id.ToString());
        var n2 = results.Count(r => r == doctors[1].Id.ToString());
        Assert.Equal(10, n1 + n2);
        Assert.True(Math.Abs(n1 - n2) <= 1, $"lệch tải: {n1} vs {n2}");

        // TV-03: quét lại cùng lúc 2 lần một mã đã dùng + một mã mới quét 2 lần song song
        var p = await T.Patient(setup.Db);
        var fresh = await setup.Booking.Book(p.Id, new BookRequest(setup.Db.Specialties.Single(x => x.Id == appts[0].SpecialtyId).Id, Day, Session.Morning));
        var dup = await Task.WhenAll(Enumerable.Range(0, 3).Select(_ => Task.Run(async () =>
        {
            var st = new Stack();
            try { await st.Checkin.Checkin(new CheckinRequest(fresh.QrToken, null)); return "ok"; }
            catch (AppException ex) { return ex.Code; }
            catch (Microsoft.EntityFrameworkCore.DbUpdateException) { return "unique"; }
        })));
        Assert.Equal(1, dup.Count(r => r == "ok"));
    }

    [Fact] // TC-Q-01 (BR-09), BR-07, TC-Q-02 (BR-08), thông báo sắp đến lượt (FR-BN-11), đã gọi (FR-BN-12)
    public async Task Call_confirm_absent_flow()
    {
        var s = new Stack();
        var (_, doctors, appts) = await Scenario(s, 1, 4);
        var d = doctors[0].Id;
        foreach (var a in appts) await s.Checkin.Checkin(new CheckinRequest(a.QrToken, null));

        // Ngưỡng sắp đến lượt = 2: số 1 (0 người trước), 2 (1), 3 (2) được báo; số 4 (3 người trước) chưa
        var patientIds = appts.Select(a => s.Db.Appointments.Single(x => x.Id == a.Id).PatientId).ToList();
        var near = s.Db.Notifications.Where(n => n.Type == NotificationType.NearTurn && patientIds.Contains(n.PatientId)).ToList();
        Assert.Equal(3, near.Count);

        var q = await s.Queue.CallNext(d);
        Assert.NotNull(q.Called); Assert.Equal(1, q.Called!.QueueNumber);
        Assert.Contains(s.Db.Notifications, n => n.Type == NotificationType.Called && n.VisitId == q.Called.Id);

        var busy = await Assert.ThrowsAsync<AppException>(() => s.Queue.CallNext(d));
        Assert.Equal(ErrorCode.AlreadyCalling, busy.Code); // TC-Q-01

        // Vắng mặt lần 1 → về cuối hàng đợi (QueuedAt = now, nên đồng hồ phải trôi so với lúc check-in)
        s.Clock.Now = s.Clock.Now.AddMinutes(1);
        q = await s.Queue.MarkAbsent(d, q.Called.Id);
        Assert.Null(q.Called);
        Assert.Equal(new[] { 2, 3, 4, 1 }, q.Waiting.Select(v => v.QueueNumber).ToArray());
        Assert.Equal(1, q.Waiting.Last().AbsentCount);
        Assert.Contains(s.Db.Notifications, n => n.Type == NotificationType.Absent);

        // Số 2 được gọi và xác nhận vào khám (BR-07)
        q = await s.Queue.CallNext(d);
        Assert.Equal(2, q.Called!.QueueNumber);
        q = await s.Queue.ConfirmArrived(d, q.Called.Id);
        Assert.Equal(2, q.Examining!.QueueNumber);
        Assert.Null(q.Called);
        // Không có đường nào Đang chờ → Đang khám (FR-BS-04): xác nhận lượt đang chờ bị từ chối
        var bad = await Assert.ThrowsAsync<AppException>(() => s.Queue.ConfirmArrived(d, q.Waiting[0].Id));
        Assert.Equal(ErrorCode.InvalidState, bad.Code);

        // Hoàn tất giả lập (ExamService làm ở task sau) rồi gọi lại số 1 → vắng lần 2 → Bỏ lượt (TC-Q-02)
        var ex = s.Db.Visits.Single(v => v.Id == q.Examining.Id); ex.Status = VisitStatus.Done; ex.CompletedAt = s.Clock.Now; s.Db.SaveChanges();
        await s.Queue.CallNext(d); q = await s.Queue.ConfirmArrived(d, (await s.Queue.Snapshot(d, Day, Session.Morning)).Called!.Id); // số 3 vào khám
        var v3 = s.Db.Visits.Single(v => v.Id == q.Examining!.Id); v3.Status = VisitStatus.Done; s.Db.SaveChanges();
        q = await s.Queue.CallNext(d); Assert.Equal(4, q.Called!.QueueNumber);
        v3 = s.Db.Visits.Single(v => v.Id == q.Called.Id); v3.Status = VisitStatus.Done; s.Db.SaveChanges();
        q = await s.Queue.CallNext(d); Assert.Equal(1, q.Called!.QueueNumber);
        q = await s.Queue.MarkAbsent(d, q.Called.Id);
        Assert.Contains(q.Finished, v => v.QueueNumber == 1 && v.Status == VisitStatus.Skipped);
        Assert.Contains(s.Db.Notifications, n => n.Type == NotificationType.Skipped);
    }

    [Fact] // Luồng CLS: Đang khám → Chờ KQ CLS → quay lại cuối hàng đợi (ReturnedFromCls)
    public async Task Cls_order_and_return_flow()
    {
        var s = new Stack();
        var (_, doctors, appts) = await Scenario(s, 1, 2);
        var d = doctors[0].Id;
        var svc = new ClsService { Code = "T" + Guid.NewGuid().ToString("N")[..5], Name = "Siêu âm", Group = "CĐHA", Place = "Tầng 2" };
        s.Db.ClsServices.Add(svc); await s.Db.SaveChangesAsync();
        foreach (var a in appts) await s.Checkin.Checkin(new CheckinRequest(a.QrToken, null));

        var q = await s.Queue.CallNext(d);
        q = await s.Queue.ConfirmArrived(d, q.Called!.Id);
        var v1 = q.Examining!.Id;
        var notYet = await Assert.ThrowsAsync<AppException>(() => s.Queue.OrderCls(d, q.Waiting[0].Id, [new ClsOrderRequest(svc.Id, null)]));
        Assert.Equal(ErrorCode.InvalidState, notYet.Code);

        q = await s.Queue.OrderCls(d, v1, [new ClsOrderRequest(svc.Id, "Khảo sát túi mật")]);
        Assert.Null(q.Examining);
        Assert.Single(q.WaitingCls);
        Assert.StartsWith("PCD260915-", q.WaitingCls[0].ClsSlipNo);
        Assert.Contains(s.Db.Notifications, n => n.Type == NotificationType.ClsOrdered);

        // Bác sĩ gọi người tiếp theo trong lúc BN đi làm CLS
        q = await s.Queue.CallNext(d); Assert.Equal(2, q.Called!.QueueNumber);
        // BN quay lại → cuối hàng đợi, đánh dấu khám lần 2
        q = await s.Queue.ReturnFromClsByDoctor(d, v1);
        Assert.Empty(q.WaitingCls);
        Assert.Single(q.Waiting);
        Assert.True(q.Waiting[0].ReturnedFromCls);
        Assert.Equal(1, q.Waiting[0].QueueNumber);
    }

    [Fact] // TC-ADM-01: chuyển hàng đợi giữ thứ tự check-in gốc; TC-ADM-02: không còn bác sĩ → không chuyển
    public async Task Transfer_queue_when_doctor_leaves()
    {
        var s = new Stack();
        var (spec, doctors, appts) = await Scenario(s, 3, 6);
        var (d1, d2, d3) = (doctors[0].Id, doctors[1].Id, doctors[2].Id);
        var results = new List<CheckinResult>();
        foreach (var a in appts) { results.Add(await s.Checkin.Checkin(new CheckinRequest(a.QrToken, null))); s.Clock.Now = s.Clock.Now.AddMinutes(5); }
        // phân vòng: d1,d2,d3,d1,d2,d3 → mỗi bác sĩ 2 người
        Assert.All(doctors, d => Assert.Equal(2, results.Count(r => r.DoctorId == d.Id)));

        var res = await s.Queue.Transfer(d1, Day, Session.Morning);
        Assert.Equal(2, res.Moved);
        Assert.True(s.Db.Shifts.Single(x => x.DoctorId == d1 && x.Date == Day).IsOnLeave);
        Assert.Empty((await s.Queue.Snapshot(d1, Day, Session.Morning)).Waiting);

        // Người check-in sớm nhất (lượt đầu của d1) sau khi chuyển vẫn đứng đầu hàng đợi bác sĩ nhận
        // Giữ nguyên số đặt lịch khi chuyển bác sĩ
        Assert.All(res.Moves, m => Assert.Equal(results.Single(r => r.VisitId == m.VisitId).QueueNumber, m.QueueNumber));
        var firstMove = res.Moves[0];
        var receiver = await s.Queue.Snapshot(firstMove.ToDoctorId, Day, Session.Morning);
        Assert.Equal(firstMove.VisitId, receiver.Waiting[0].Id);
        Assert.Equal(3, receiver.Waiting.Count);
        Assert.Contains(s.Db.Notifications, n => n.Type == NotificationType.QueueTransferred);
        Assert.Equal(2, res.Moves.Select(m => m.ToDoctorId).Distinct().Count()); // chia đều cho d2, d3

        // Check-in mới không vào bác sĩ đã nghỉ
        var p = await T.Patient(s.Db);
        var extra = await s.Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning));
        var r = await s.Checkin.Checkin(new CheckinRequest(extra.QrToken, null));
        Assert.NotEqual(d1, r.DoctorId);

        // TC-ADM-02: d2, d3 đều nghỉ → chuyển của d2 thất bại, không đổi gì
        await s.Queue.SetOnLeave(d3, Day, Session.Morning, true);
        var before = (await s.Queue.Snapshot(d2, Day, Session.Morning)).Waiting.Count;
        var fail = await Assert.ThrowsAsync<AppException>(() => s.Queue.Transfer(d2, Day, Session.Morning));
        Assert.Equal(ErrorCode.NoReceiverDoctor, fail.Code);
        s.Db.ChangeTracker.Clear();
        Assert.Equal(before, (await s.Queue.Snapshot(d2, Day, Session.Morning)).Waiting.Count);
        Assert.False(s.Db.Shifts.Single(x => x.DoctorId == d2 && x.Date == Day).IsOnLeave); // rollback
    }

    [Fact] // FR-BS-02 / BR-13: bác sĩ A không thao tác được lượt của bác sĩ B
    public async Task Doctor_cannot_touch_other_doctors_visit()
    {
        var s = new Stack();
        var (_, doctors, appts) = await Scenario(s, 2, 2);
        await s.Checkin.Checkin(new CheckinRequest(appts[0].QrToken, null)); // → d1
        await s.Checkin.Checkin(new CheckinRequest(appts[1].QrToken, null)); // → d2
        var q1 = await s.Queue.CallNext(doctors[0].Id);
        var ex = await Assert.ThrowsAsync<AppException>(() => s.Queue.ConfirmArrived(doctors[1].Id, q1.Called!.Id));
        Assert.Equal(ErrorCode.NotFound, ex.Code);
    }

    [Fact]
    public async Task CallNext_ignores_active_visit_left_over_from_previous_session()
    {
        var s = new Stack();
        var (_, doctors, appts) = await Scenario(s, 1, 2);
        var d = doctors[0].Id;
        foreach (var a in appts) await s.Checkin.Checkin(new CheckinRequest(a.QrToken, null));

        // Số 1 vào khám rồi bị bỏ dở: dời sang hôm trước để mô phỏng lượt chưa ai đóng từ buổi cũ
        var q = await s.Queue.CallNext(d);
        q = await s.Queue.ConfirmArrived(d, q.Called!.Id);
        var stale = s.Db.Visits.Single(v => v.Id == q.Examining!.Id);
        stale.Date = Day.AddDays(-1);
        await s.Db.SaveChangesAsync();

        // Buổi hiện tại không có ai đang khám → được gọi số tiếp theo (không ALREADY_CALLING, không trùng index)
        q = await s.Queue.CallNext(d);
        Assert.Equal(2, q.Called!.QueueNumber);
    }

    [Fact] // Một thiết bị chỉ nhận thông báo của tài khoản đăng nhập sau cùng
    public async Task RegisterPushToken_moves_token_from_previous_account_on_same_device()
    {
        var s = new Stack();
        var a = await T.Patient(s.Db, "BN A");
        var b = await T.Patient(s.Db, "BN B");
        var token = "fcm-" + Guid.NewGuid().ToString("N");

        await s.Notify.RegisterPushToken(a.Id, token);
        await s.Notify.RegisterPushToken(b.Id, token);

        string? TokenOf(int id) => s.Db.Patients.AsNoTracking().Where(p => p.Id == id).Select(p => p.FcmToken).Single();
        Assert.Null(TokenOf(a.Id));
        Assert.Equal(token, TokenOf(b.Id));

        await s.Notify.ClearPushToken(b.Id);
        Assert.Null(TokenOf(b.Id));
    }

    [Fact] // Thông báo mới vừa đẩy SignalR vừa xếp hàng gửi FCM
    public async Task Send_enqueues_push_notification()
    {
        var s = new Stack();
        var p = await T.Patient(s.Db);
        var dto = await s.Notify.Send(p.Id, NotificationType.Called, "Đến lượt bạn", "Mời vào phòng khám");

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(2));
        await foreach (var (patientId, n) in s.Push.ReadAll(cts.Token))
        {
            Assert.Equal(p.Id, patientId);
            Assert.Equal(dto.Id, n.Id);
            return;
        }
    }
}
