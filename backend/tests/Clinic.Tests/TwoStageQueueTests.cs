using Clinic.Api.BackgroundJobs;
using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;

namespace Clinic.Tests;

/// <summary>
/// Hàng đợi hai giai đoạn: đặt lịch có số + giờ dự kiến (giai đoạn 1) → check-in vào hàng đợi bác sĩ theo mốc ưu tiên (giai đoạn 2).
/// Cấu hình mặc định: khám TB 10 phút, có mặt trước 5 phút, cho phép trễ 5 phút; buổi sáng bắt đầu 07:30.
/// </summary>
[Collection("db")]
public class TwoStageQueueTests
{
    private static readonly DateOnly Day = new(2026, 9, 15);
    private static DateTime At(int h, int m) => Day.ToDateTime(new TimeOnly(h, m));

    private static async Task<(Specialty spec, List<Doctor> doctors, List<AppointmentDto> appts, List<int> patientIds)> Booked(Stack s, int doctorCount, int patientCount)
    {
        var spec = await T.Specialty(s.Db);
        var doctors = new List<Doctor>();
        for (var i = 0; i < doctorCount; i++) doctors.Add(await T.Doctor(s.Db, spec, Day, Session.Morning));
        await T.Quota(s.Db, spec, Day, Session.Morning, 50);
        var appts = new List<AppointmentDto>();
        var pids = new List<int>();
        for (var i = 0; i < patientCount; i++)
        {
            var p = await T.Patient(s.Db, $"BN {i + 1}");
            pids.Add(p.Id);
            appts.Add(await s.Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning)));
        }
        return (spec, doctors, appts, pids);
    }

    private static Task<CheckinResult> CheckinAt(Stack s, AppointmentDto a, DateTime at)
    {
        s.Clock.Now = at;
        return s.Checkin.Checkin(new CheckinRequest(a.QrToken, null));
    }

    [Fact] // Số đặt lịch tăng dần theo chuyên khoa-buổi; giờ dự kiến = 07:30 + (số − 1) ÷ số BS × 10'
    public async Task Booking_assigns_number_and_expected_time()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (_, _, one, _) = await Booked(s, 1, 3);
        Assert.Equal(new[] { 1, 2, 3 }, one.Select(a => a.BookingNo));
        Assert.Equal(new[] { At(7, 30), At(7, 40), At(7, 50) }, one.Select(a => a.ExpectedAt));
        Assert.Equal((At(7, 25), At(7, 35)), (one[0].ArriveAt, one[0].KeepSlotUntil));

        var (_, _, two, _) = await Booked(s, 2, 3); // chuyên khoa khác, 2 bác sĩ → dãy số riêng, giờ dày gấp đôi
        Assert.Equal(new[] { 1, 2, 3 }, two.Select(a => a.BookingNo));
        Assert.Equal(new[] { At(7, 30), At(7, 35), At(7, 40) }, two.Select(a => a.ExpectedAt));
    }

    [Fact] // Đặt khi buổi đang diễn ra: giờ dự kiến theo công thức đã qua → lấy giờ đặt (làm tròn lên phút)
    public async Task Booking_during_session_never_gets_expected_time_in_the_past()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (spec, _, _, _) = await Booked(s, 1, 3);            // số 1–3: 07:30 / 07:40 / 07:50
        s.Clock.Now = At(8, 20).AddSeconds(5);
        var p = await T.Patient(s.Db);
        var a = await s.Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning)); // công thức: 08:00
        Assert.Equal(4, a.BookingNo);
        Assert.Equal(At(8, 21), a.ExpectedAt);
    }

    [Fact] // Hủy không cấp lại số: người đặt sau nhận số tiếp theo, giờ của người khác không đổi
    public async Task Cancelled_number_is_not_reused()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (spec, _, appts, pids) = await Booked(s, 1, 2);
        await s.Booking.Cancel(pids[1], appts[1].Id);
        var p = await T.Patient(s.Db);
        var next = await s.Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning));
        Assert.Equal(3, next.BookingNo);
        Assert.Equal(At(7, 50), next.ExpectedAt);
    }

    [Fact] // 8 người đặt đồng thời → 8 số khác nhau, liền nhau
    public async Task Concurrent_booking_numbers_are_unique()
    {
        var setup = new Stack();
        var spec = await T.Specialty(setup.Db);
        await T.Doctor(setup.Db, spec, Day, Session.Morning);
        await T.Quota(setup.Db, spec, Day, Session.Morning, 50);
        var patients = new List<Patient>();
        for (var i = 0; i < 8; i++) patients.Add(await T.Patient(setup.Db));

        var nos = await Task.WhenAll(patients.Select(p => Task.Run(async () =>
            (await new Stack().Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning))).BookingNo)));
        Assert.Equal(Enumerable.Range(1, 8), nos.Order());
    }

    [Fact] // Mốc xếp hàng = max(giờ dự kiến, giờ check-in). 1 BS, dự kiến 07:30/07:40/07:50/08:00.
    // Số 2 đến sớm (07:31) không vượt; số 1 trễ đến 07:52 → sau số 2, 3, trước số 4 → gọi 2 → 3 → 1 → 4
    public async Task Queue_order_is_later_of_expected_and_checkin_time()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (_, doctors, a, _) = await Booked(s, 1, 4);
        var d = doctors[0].Id;

        var r2 = await CheckinAt(s, a[1], At(7, 31));
        var r3 = await CheckinAt(s, a[2], At(7, 50));   // đúng giờ
        var r4 = await CheckinAt(s, a[3], At(7, 51));
        var r1 = await CheckinAt(s, a[0], At(7, 52));   // trễ 22'

        Assert.Equal((2, At(7, 40), false), (r2.QueueNumber, r2.PriorityAt, r2.ArrivedLate));
        Assert.Equal((3, At(7, 50), false), (r3.QueueNumber, r3.PriorityAt, r3.ArrivedLate));
        Assert.Equal((4, At(8, 0), false), (r4.QueueNumber, r4.PriorityAt, r4.ArrivedLate));
        Assert.Equal((1, At(7, 52), true), (r1.QueueNumber, r1.PriorityAt, r1.ArrivedLate));

        var q = await s.Queue.Snapshot(d, Day, Session.Morning);
        Assert.Equal(new[] { 2, 3, 1, 4 }, q.Waiting.Select(v => v.QueueNumber));

        var called = new List<int>();
        for (var i = 0; i < 4; i++)
        {
            q = await s.Queue.CallNext(d);
            called.Add(q.Called!.QueueNumber);
            q = await s.Queue.ConfirmArrived(d, q.Called.Id);
            var v = s.Db.Visits.Single(x => x.Id == q.Examining!.Id); v.Status = VisitStatus.Done; v.CompletedAt = s.Clock.Now; s.Db.SaveChanges();
        }
        Assert.Equal(new[] { 2, 3, 1, 4 }, called);
    }

    [Fact] // Cho phép trễ 5 phút: hẹn 07:30, check-in 07:35 vẫn giữ mốc 07:30; check-in 07:36 tính trễ, mốc = giờ check-in
    public async Task Checkin_within_grace_keeps_appointment_time()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (_, _, a, _) = await Booked(s, 2, 3);              // hẹn 07:30 / 07:35 / 07:40

        var onTime = await CheckinAt(s, a[0], At(7, 35));     // trễ đúng 5'
        Assert.Equal((At(7, 30), false), (onTime.PriorityAt, onTime.ArrivedLate));

        var late = await CheckinAt(s, a[1], At(7, 41));       // hẹn 07:35, trễ 6'
        Assert.Equal((At(7, 41), true), (late.PriorityAt, late.ArrivedLate));
    }

    [Fact] // Trễ và đã vào 30 phút cuối buổi (sáng từ 11:00) → từ chối; người đúng giờ có giờ dự kiến trong khoảng đó vẫn nhận
    public async Task Late_checkin_is_refused_near_session_end()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (spec, _, a, _) = await Booked(s, 1, 1);           // số 1: 07:30
        var late = await Assert.ThrowsAsync<AppException>(() => CheckinAt(s, a[0], At(11, 10)));
        Assert.Equal(ErrorCode.LateCheckinClosed, late.Code);

        s.Clock.Now = At(11, 2);
        var p = await T.Patient(s.Db);
        var onTime = await s.Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning)); // dự kiến 11:02
        var r = await CheckinAt(s, onTime, At(11, 2));
        Assert.False(r.ArrivedLate);
    }

    [Fact] // Câu báo lỗi: trước giờ mở quầy → giờ mở buổi; khác ngày → buổi + ngày của lịch
    public async Task Wrong_session_messages_say_when_to_come()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (_, _, a, _) = await Booked(s, 1, 1);
        var early = await Assert.ThrowsAsync<AppException>(() => CheckinAt(s, a[0], At(7, 20)));
        Assert.Equal(ErrorCode.QrWrongSession, early.Code);
        Assert.Contains("buổi sáng từ 07:30", early.Message);

        var otherDay = await Assert.ThrowsAsync<AppException>(() => CheckinAt(s, a[0], At(8, 0).AddDays(-1)));
        Assert.Contains("buổi sáng ngày 15/09/2026", otherDay.Message);
    }

    [Fact] // Sau check-in: giờ khám ước tính = bây giờ + người phía trước trong hàng bác sĩ × 10'
    public async Task Current_visit_estimates_exam_time()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (_, _, a, pids) = await Booked(s, 1, 3);
        foreach (var x in a) await CheckinAt(s, x, At(7, 30));
        s.Clock.Now = At(7, 35);
        var v = await s.Patient.Current(pids[2]);
        Assert.Equal((2, At(7, 55)), (v!.PeopleAhead, v.EstimatedExamAt));
    }

    [Fact] // Nhắc giờ có mặt trước 30': giờ có mặt 07:25 / 07:35 / 07:45; mỗi lịch nhắc một lần, lịch đã hủy không nhắc
    public async Task Arrival_reminder_is_sent_once_before_arrive_time()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (_, _, a, pids) = await Booked(s, 1, 3);
        await s.Booking.Cancel(pids[1], a[1].Id);
        // CSDL test dùng chung → chỉ đếm thông báo của bệnh nhân trong test
        async Task<int[]> Run(DateTime at)
        {
            s.Clock.Now = at;
            await ArrivalReminderJob.RunOnce(s.Db, s.Settings, s.Notify, s.Clock);
            return pids.Select(id => s.Db.Notifications.Count(x => x.PatientId == id && x.Type == NotificationType.ArrivalReminder)).ToArray();
        }

        Assert.Equal(new[] { 1, 0, 0 }, await Run(At(6, 55)));  // số 1 (07:25)
        Assert.Equal(new[] { 1, 0, 0 }, await Run(At(6, 56)));
        Assert.Equal(new[] { 1, 0, 1 }, await Run(At(7, 20)));  // số 3 (07:45); số 2 đã hủy
        var n = s.Db.Notifications.Where(x => x.PatientId == pids[0] && x.Type == NotificationType.ArrivalReminder).ToList();
        Assert.Contains("lúc 07:25", Assert.Single(n).Body);
    }

    [Fact] // Bác sĩ gọi sớm: chỉ xếp người đã có mặt; người chưa đến (số 1, 2) không chặn hàng
    public async Task Absent_bookings_do_not_block_the_doctor()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (_, doctors, a, _) = await Booked(s, 1, 3);
        await CheckinAt(s, a[2], At(7, 31));
        var q = await s.Queue.CallNext(doctors[0].Id);
        Assert.Equal(3, q.Called!.QueueNumber);
    }

    [Fact] // BR-08 cuối hàng: vắng mặt xếp sau cả người đến sớm đang giữ chỗ ở giờ dự kiến phía sau
    public async Task Absent_goes_behind_early_arrivals()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (_, doctors, a, _) = await Booked(s, 1, 3);
        var d = doctors[0].Id;
        foreach (var x in a) await CheckinAt(s, x, At(7, 30)); // mốc 07:30 / 07:40 / 07:50
        var q = await s.Queue.CallNext(d);
        s.Clock.Now = At(7, 32);
        q = await s.Queue.MarkAbsent(d, q.Called!.Id);
        Assert.Equal(new[] { 2, 3, 1 }, q.Waiting.Select(v => v.QueueNumber));
    }

    [Fact] // Theo dõi hàng đợi 1: số người phía trước chưa khám, số đang gọi; hủy / check-in / gọi số → đẩy BookingQueueChanged
    public async Task Progress_tracks_people_ahead_and_pushes_changes()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var (_, doctors, a, pids) = await Booked(s, 1, 4);
        var d = doctors[0].Id;

        var p = await s.Booking.Progress(pids[3], a[3].Id);
        Assert.Equal((4, 3, 0, (int?)null), (p.BookingNo, p.AheadNotDone, p.AheadCheckedIn, p.NowServingNo));
        Assert.Equal(At(8, 0), p.ExpectedAt);
        Assert.Equal((At(7, 55), At(8, 5)), (p.ArriveAt, p.KeepSlotUntil));

        await s.Booking.Cancel(pids[1], a[1].Id);                   // số 2 hủy
        Assert.Contains(s.Notifier.BookingQueueChanges, x => x.patientId == pids[3]);
        Assert.DoesNotContain(s.Notifier.BookingQueueChanges, x => x.patientId == pids[1]); // đã hủy thì không nhận

        await CheckinAt(s, a[0], At(7, 30));
        s.Notifier.BookingQueueChanges.Clear();
        await s.Queue.CallNext(d);                                  // gọi số 1
        Assert.Contains(s.Notifier.BookingQueueChanges, x => x.patientId == pids[3]);
        Assert.DoesNotContain(s.Notifier.BookingQueueChanges, x => x.patientId == pids[0]); // đã check-in → theo dõi bằng VisitChanged

        p = await s.Booking.Progress(pids[3], a[3].Id);
        Assert.Equal((2, 1, (int?)1), (p.AheadNotDone, p.AheadCheckedIn, p.NowServingNo)); // số 1 (đang gọi) + số 3 (chưa đến)

        var v1 = s.Db.Visits.Single(v => v.AppointmentId == a[0].Id); v1.Status = VisitStatus.Done; s.Db.SaveChanges();
        p = await s.Booking.Progress(pids[3], a[3].Id);
        Assert.Equal(1, p.AheadNotDone);

        // Không xem được lịch hẹn của người khác (BR-13)
        var ex = await Assert.ThrowsAsync<AppException>(() => s.Booking.Progress(pids[0], a[3].Id));
        Assert.Equal(ErrorCode.NotFound, ex.Code);
    }
}
