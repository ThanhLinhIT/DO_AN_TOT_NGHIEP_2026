using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Tests;

/// <summary>
/// Chức năng quầy / bác sĩ bổ sung đợt 28/10: đối tượng ưu tiên, danh sách đã check-in, cờ "quá giờ nhận",
/// hủy lịch hộ, đặt lại mật khẩu bệnh nhân, khám nốt hàng đợi sau giờ buổi.
/// </summary>
[Collection("db")]
public class CounterFeatureTests
{
    private static readonly DateOnly Day = new(2026, 11, 10);
    private static DateTime At(int h, int m) => Day.ToDateTime(new TimeOnly(h, m));

    /// <summary>Một khoa, một bác sĩ trực sáng, n lịch hẹn số 1..n (dự kiến 07:30, 07:40, …).</summary>
    private static async Task<(Stack s, Doctor doctor, List<AppointmentDto> appts)> Setup(int n, DateOnly? day = null)
    {
        var d = day ?? Day;
        var s = new Stack { Clock = { Now = d.ToDateTime(new TimeOnly(6, 0)) } };
        var spec = await T.Specialty(s.Db);
        var doctor = await T.Doctor(s.Db, spec, d, Session.Morning);
        doctor.Room = "Phòng 102";
        await T.Quota(s.Db, spec, d, Session.Morning, 20);
        var appts = new List<AppointmentDto>();
        for (var i = 0; i < n; i++)
            appts.Add(await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(spec.Id, d, Session.Morning)));
        return (s, doctor, appts);
    }

    [Fact] // E2: người ưu tiên xếp trước người không ưu tiên; bỏ ưu tiên thì về đúng chỗ theo mốc QueuedAt
    public async Task Priority_patient_goes_to_front_and_back()
    {
        var (s, doctor, a) = await Setup(3);
        s.Clock.Now = At(7, 31);
        var r = new List<CheckinResult>();
        foreach (var x in a) r.Add(await s.Checkin.Checkin(new CheckinRequest(x.QrToken, null)));

        var marked = await s.Checkin.SetPriority(r[2].VisitId, "Người từ đủ 75 tuổi");
        Assert.Equal((true, "Người từ đủ 75 tuổi", (int?)0), (marked.IsPriority, marked.PriorityReason, marked.Ahead));
        var q = await s.Queue.Snapshot(doctor.Id, Day, Session.Morning);
        Assert.Equal([3, 1, 2], q.Waiting.Select(v => v.QueueNumber));
        Assert.True(q.Waiting[0].IsPriority);
        Assert.Equal(1, (await s.Patient.Current(r[0].PatientId))!.PeopleAhead);

        await s.Checkin.SetPriority(r[2].VisitId, null);
        Assert.Equal([1, 2, 3], (await s.Queue.Snapshot(doctor.Id, Day, Session.Morning)).Waiting.Select(v => v.QueueNumber));

        await s.Checkin.SetPriority(r[1].VisitId, "Phụ nữ có thai");
        var called = (await s.Queue.CallNext(doctor.Id)).Called!;
        Assert.Equal(2, called.QueueNumber);
        var ex = await Assert.ThrowsAsync<AppException>(() => s.Checkin.SetPriority(called.Id, "Trẻ em dưới 6 tuổi"));
        Assert.Equal(ErrorCode.PriorityInvalid, ex.Code);
    }

    [Fact] // W2 + A4/A5: danh sách đã check-in của buổi (mọi quầy), có phòng, số người phía trước, giờ khám ước tính
    public async Task Checked_in_list_has_room_and_estimate()
    {
        var (s, doctor, a) = await Setup(2, Day.AddDays(1));
        var day = Day.AddDays(1);
        s.Clock.Now = day.ToDateTime(new TimeOnly(7, 31));
        await s.Checkin.Checkin(new CheckinRequest(a[0].QrToken, null));
        s.Clock.Now = day.ToDateTime(new TimeOnly(7, 32));
        var second = await s.Checkin.Checkin(new CheckinRequest(a[1].QrToken, null));
        Assert.Equal(("Phòng 102", (int?)1, s.Clock.Now.AddMinutes(10)), (second.DoctorRoom, second.Ahead, second.EstimatedAt));

        var list = await s.Checkin.CheckedIn(day, Session.Morning);
        Assert.Equal([2, 1], list.Where(x => x.DoctorId == doctor.Id).Select(x => x.QueueNumber));
        Assert.All(list, x => Assert.Equal(VisitStatus.Waiting, x.Status));
    }

    [Fact] // A4: số người phía trước trong danh sách đã check-in tính riêng theo hàng từng bác sĩ, khớp với app bệnh nhân
    public async Task Checked_in_list_counts_people_ahead_per_doctor()
    {
        var day = Day.AddDays(7);
        var (s, doctor, a) = await Setup(5, day);
        await T.Doctor(s.Db, doctor.Specialty, day, Session.Morning);
        s.Clock.Now = day.ToDateTime(new TimeOnly(7, 31));
        foreach (var x in a) await s.Checkin.Checkin(new CheckinRequest(x.QrToken, null));
        await s.Queue.CallNext(doctor.Id); // bác sĩ này đang có người "Đã gọi" → người chờ của bác sĩ này cộng thêm 1

        var list = await s.Checkin.CheckedIn(day, Session.Morning);
        var waiting = list.Where(x => x.Status == VisitStatus.Waiting).ToList();
        Assert.Equal(4, waiting.Count);
        foreach (var x in waiting)
            Assert.Equal((await s.Patient.Current(x.PatientId))!.PeopleAhead, x.Ahead);
        Assert.All(list.Where(x => x.Status != VisitStatus.Waiting), x => Assert.Null(x.Ahead));
    }

    [Fact] // A2: lịch đã quá giờ hẹn và đã vào khoảng ngừng nhận cuối buổi → cờ LateClosed (khớp với lỗi khi check-in)
    public async Task Pending_flags_late_appointments_that_counter_will_refuse()
    {
        var (s, _, a) = await Setup(1, Day.AddDays(2));
        var day = Day.AddDays(2);
        s.Clock.Now = day.ToDateTime(new TimeOnly(10, 0));
        var row = (await s.Checkin.Pending(day, Session.Morning)).Single(x => x.Id == a[0].Id);
        Assert.False(row.LateClosed);
        Assert.Equal(row.ExpectedAt.AddMinutes(5), row.KeepSlotUntil); // hạn giữ chỗ = giờ hẹn + 5 phút cho phép trễ

        s.Clock.Now = day.ToDateTime(new TimeOnly(11, 5));
        Assert.True((await s.Checkin.Pending(day, Session.Morning)).Single(x => x.Id == a[0].Id).LateClosed);
        var ex = await Assert.ThrowsAsync<AppException>(() => s.Checkin.Checkin(new CheckinRequest(a[0].QrToken, null)));
        Assert.Equal(ErrorCode.LateCheckinClosed, ex.Code);
    }

    [Fact] // A1: quét QR của lịch chưa xác định khoa → lỗi kèm id lịch hẹn để web mở hộp thoại chọn khoa
    public async Task Specialty_required_error_carries_appointment_id()
    {
        var day = Day.AddDays(3);
        var s = new Stack { Clock = { Now = day.ToDateTime(new TimeOnly(6, 0)) } };
        var spec = await T.Specialty(s.Db);
        await T.Doctor(s.Db, spec, day, Session.Morning);
        var a = await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(null, day, Session.Morning, "Đau đầu, chóng mặt 3 ngày"));

        s.Clock.Now = day.ToDateTime(new TimeOnly(7, 35));
        var ex = await Assert.ThrowsAsync<AppException>(() => s.Checkin.Checkin(new CheckinRequest(a.QrToken, null)));
        Assert.Equal(ErrorCode.SpecialtyRequired, ex.Code);
        Assert.Contains($"appointmentId = {a.Id}", ex.Data!.ToString());
    }

    [Fact] // E7/W9: hết giờ buổi vẫn gọi được người đã check-in; hàng đợi trống thì báo ngoài giờ
    public async Task Doctor_can_finish_queue_after_session_ends()
    {
        var (s, doctor, a) = await Setup(2, Day.AddDays(4));
        var day = Day.AddDays(4);
        s.Clock.Now = day.ToDateTime(new TimeOnly(10, 50)); // trước khoảng ngừng nhận người trễ (11:00)
        foreach (var x in a) await s.Checkin.Checkin(new CheckinRequest(x.QrToken, null));

        s.Clock.Now = day.ToDateTime(new TimeOnly(11, 40));
        var q = await s.Queue.CallNext(doctor.Id);
        Assert.Equal((Session.Morning, true), (q.Session, q.SessionEnded));
        await s.Queue.ConfirmArrived(doctor.Id, q.Called!.Id);
        await s.Exam.Complete(doctor.Id, q.Called.Id, new ExamRequest("Ho", "Viêm họng", "Viêm họng cấp", null, null, null, null));
        var q2 = await s.Queue.CallNext(doctor.Id);
        await s.Queue.MarkAbsent(doctor.Id, q2.Called!.Id);
        await s.Queue.CallNext(doctor.Id);
        await s.Queue.MarkAbsent(doctor.Id, (await s.Queue.Snapshot(doctor.Id, day, Session.Morning)).Called!.Id); // bỏ lượt

        var ex = await Assert.ThrowsAsync<AppException>(() => s.Queue.CallNext(doctor.Id));
        Assert.Equal(ErrorCode.InvalidState, ex.Code);
        Assert.Contains("Ngoài giờ khám", ex.Message);
    }

    [Fact] // W3: quầy hủy hộ lịch chưa check-in, ghi lý do, báo bệnh nhân; lịch đã check-in thì không hủy được
    public async Task Reception_cancels_booked_appointment_with_reason()
    {
        var (s, _, a) = await Setup(2, Day.AddDays(5));
        await s.Booking.CancelByStaff(a[0].Id, "Bệnh nhân gọi điện báo bận");

        var appt = await s.Db.Appointments.AsNoTracking().FirstAsync(x => x.Id == a[0].Id);
        Assert.Equal((AppointmentStatus.Cancelled, "Bệnh nhân gọi điện báo bận"), (appt.Status, appt.CancelReason));
        Assert.Contains(s.Db.Notifications.Where(n => n.PatientId == appt.PatientId), n => n.Type == NotificationType.AppointmentCancelled && n.AppointmentId == appt.Id);

        s.Clock.Now = Day.AddDays(5).ToDateTime(new TimeOnly(7, 31));
        await s.Checkin.Checkin(new CheckinRequest(a[1].QrToken, null));
        var ex = await Assert.ThrowsAsync<AppException>(() => s.Booking.CancelByStaff(a[1].Id, "Nhầm"));
        Assert.Equal(ErrorCode.InvalidState, ex.Code);
    }

    [Fact] // W3: quầy hủy hộ đúng lúc quầy khác check-in cùng lịch → chỉ một bên thắng, không có lịch "Đã hủy" mà vẫn có lượt khám
    public async Task Staff_cancel_racing_checkin_keeps_appointment_and_visit_consistent()
    {
        var day = Day.AddDays(6);
        var (s, _, a) = await Setup(10, day);

        // Mỗi thao tác một Stack (một DbContext) như hai quầy riêng; bên thua nhận lỗi nghiệp vụ (đã check-in / đã hủy)
        Task Counter(Func<Stack, Task> act) => Task.Run(async () =>
        {
            var st = new Stack { Clock = { Now = day.ToDateTime(new TimeOnly(7, 31)) } };
            try { await act(st); } catch (AppException) { }
        });
        await Task.WhenAll(a.SelectMany(x => new[]
        {
            Counter(st => st.Checkin.Checkin(new CheckinRequest(x.QrToken, null))),
            Counter(st => st.Booking.CancelByStaff(x.Id, "Bệnh nhân gọi điện báo bận")),
        }));

        var ids = a.Select(x => x.Id).ToList();
        var rows = await s.Db.Appointments.AsNoTracking().Where(x => ids.Contains(x.Id))
            .Select(x => new { x.Status, HasVisit = x.Visit != null }).ToListAsync();
        Assert.All(rows, r => Assert.Equal(r.Status == AppointmentStatus.CheckedIn, r.HasVisit));
        Assert.All(rows, r => Assert.Contains(r.Status, new[] { AppointmentStatus.CheckedIn, AppointmentStatus.Cancelled }));
    }

    [Fact] // M1: mật khẩu tạm đúng quy tắc mật khẩu bệnh nhân và đăng nhập được
    public async Task Reset_password_gives_valid_temporary_password()
    {
        var s = new Stack();
        var p = await T.Patient(s.Db);
        var r = await s.Records.ResetPassword(p.Id);

        Assert.Matches(PasswordRule.Pattern, r.Password);
        var user = await s.Db.Users.AsNoTracking().FirstAsync(u => u.Id == p.UserId);
        Assert.NotEqual(PasswordVerificationResult.Failed, new PasswordHasher<User>().VerifyHashedPassword(user, user.PasswordHash, r.Password));
    }
}
