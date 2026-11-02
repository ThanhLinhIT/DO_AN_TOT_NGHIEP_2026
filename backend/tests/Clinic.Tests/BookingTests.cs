using Clinic.Api.BackgroundJobs;
using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;

namespace Clinic.Tests;

[Collection("db")]
public class BookingTests
{
    private static readonly DateOnly Day = new(2026, 9, 15);

    private static BookingService Service(Clinic.Api.Data.ClinicDbContext db, FakeClock clock) => new(db, clock, T.SessionTime(clock), new SettingsService(db),
        new NotificationService(db, new FakeNotifier(), new PushQueue(), clock, Microsoft.Extensions.Logging.Abstractions.NullLogger<NotificationService>.Instance));

    [Fact] // TC-BOOK-01 / TV-01: còn 1 chỗ, 5 bệnh nhân đặt đồng thời → đúng 1 thành công
    public async Task Concurrent_booking_never_exceeds_quota()
    {
        var clock = new FakeClock();
        using var setup = DbFixture.CreateContext();
        var spec = await T.Specialty(setup);
        await T.Doctor(setup, spec, Day, Session.Morning);
        await T.Quota(setup, spec, Day, Session.Morning, max: 3);
        var patients = new List<Patient>();
        for (var i = 0; i < 7; i++) patients.Add(await T.Patient(setup));

        // 2 người đặt trước → còn đúng 1 chỗ
        await Service(setup, clock).Book(patients[0].Id, new BookRequest(spec.Id, Day, Session.Morning));
        await Service(setup, clock).Book(patients[1].Id, new BookRequest(spec.Id, Day, Session.Morning));

        var tasks = patients.Skip(2).Select(async p =>
        {
            using var db = DbFixture.CreateContext();
            try { await Service(db, clock).Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning)); return "ok"; }
            catch (AppException ex) { return ex.Code; }
        });
        var results = await Task.WhenAll(tasks);

        Assert.Equal(1, results.Count(r => r == "ok"));
        Assert.Equal(4, results.Count(r => r == ErrorCode.QuotaFull));
        using var check = DbFixture.CreateContext();
        Assert.Equal(3, check.Appointments.Count(a => a.SpecialtyId == spec.Id && a.Status == AppointmentStatus.Booked));
    }

    [Fact] // TC-BOOK-02 / BR-01
    public async Task Second_booking_same_specialty_rejected()
    {
        var clock = new FakeClock();
        using var db = DbFixture.CreateContext();
        var spec = await T.Specialty(db);
        await T.Doctor(db, spec, Day, Session.Morning);
        await T.Doctor(db, spec, Day, Session.Afternoon);
        await T.Quota(db, spec, Day, Session.Morning, 10);
        await T.Quota(db, spec, Day, Session.Afternoon, 10);
        var p = await T.Patient(db);
        var svc = Service(db, clock);

        var first = await svc.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning));
        Assert.StartsWith("LH260915", first.Code);
        Assert.NotNull(first.QrToken);

        var ex = await Assert.ThrowsAsync<AppException>(() => svc.Book(p.Id, new BookRequest(spec.Id, Day, Session.Afternoon)));
        Assert.Equal(ErrorCode.DuplicateBooking, ex.Code);

        // hủy xong thì đặt lại được (FR-BN-08)
        var cancelled = await svc.Cancel(p.Id, first.Id);
        Assert.Equal(AppointmentStatus.Cancelled, cancelled.Status);
        Assert.Null(cancelled.QrToken);
        await svc.Book(p.Id, new BookRequest(spec.Id, Day, Session.Afternoon));
    }

    [Fact] // E6: không đặt hai khoa (kể cả "chưa xác định khoa") trong cùng một buổi; khác buổi thì được; hủy lịch cũ thì đặt lại được
    public async Task Second_specialty_in_same_session_rejected()
    {
        var clock = new FakeClock();
        using var db = DbFixture.CreateContext();
        var noi = await T.Specialty(db);
        var daLieu = await T.Specialty(db);
        foreach (var spec in new[] { noi, daLieu })
            foreach (var session in new[] { Session.Morning, Session.Afternoon })
            {
                await T.Doctor(db, spec, Day, session);
                await T.Quota(db, spec, Day, session, 10);
            }
        var p = await T.Patient(db);
        var svc = Service(db, clock);

        var first = await svc.Book(p.Id, new BookRequest(noi.Id, Day, Session.Morning));

        var otherSpecialty = await Assert.ThrowsAsync<AppException>(() => svc.Book(p.Id, new BookRequest(daLieu.Id, Day, Session.Morning)));
        Assert.Equal(ErrorCode.DuplicateBooking, otherSpecialty.Code);
        Assert.Contains(noi.Name, otherSpecialty.Message);
        var undetermined = await Assert.ThrowsAsync<AppException>(() =>
            svc.Book(p.Id, new BookRequest(null, Day, Session.Morning, "Đau bụng âm ỉ hai ngày nay")));
        Assert.Equal(ErrorCode.DuplicateBooking, undetermined.Code);

        await svc.Book(p.Id, new BookRequest(daLieu.Id, Day, Session.Afternoon)); // khác buổi → được

        await svc.Cancel(p.Id, first.Id);
        await svc.Book(p.Id, new BookRequest(noi.Id, Day, Session.Morning)); // buổi sáng trống lại → đặt được
    }

    [Fact] // FR-BN-05: buổi đầy hiển thị Full; buổi không lịch trực NoShift; buổi đã qua Past
    public async Task Availability_reflects_quota_shift_and_time()
    {
        var clock = new FakeClock { Now = new DateTime(2026, 9, 15, 12, 0, 0) }; // giữa trưa: sáng đã qua
        using var db = DbFixture.CreateContext();
        var spec = await T.Specialty(db);
        await T.Doctor(db, spec, Day, Session.Morning);
        await T.Doctor(db, spec, Day, Session.Afternoon);
        await T.Quota(db, spec, Day, Session.Morning, 5);
        await T.Quota(db, spec, Day, Session.Afternoon, 1);
        var p = await T.Patient(db);
        await Service(db, clock).Book(p.Id, new BookRequest(spec.Id, Day, Session.Afternoon));

        var slots = await Service(db, clock).Availability(spec.Id, Day, 2);
        Assert.Equal(SlotAvailability.Past, slots.Single(s => s.Date == Day && s.Session == Session.Morning).Status);
        Assert.Equal(SlotAvailability.Full, slots.Single(s => s.Date == Day && s.Session == Session.Afternoon).Status);
        Assert.Equal(SlotAvailability.NoShift, slots.Single(s => s.Date == Day.AddDays(1) && s.Session == Session.Morning).Status);
    }

    [Fact] // BR-04 / FR-BN-09: hết buổi chưa check-in → Hết hạn chưa đến
    public async Task Expire_job_marks_booked_appointments_after_session_end()
    {
        var clock = new FakeClock { Now = new DateTime(2026, 9, 15, 8, 0, 0) };
        using var db = DbFixture.CreateContext();
        var spec = await T.Specialty(db);
        await T.Doctor(db, spec, Day, Session.Morning);
        await T.Quota(db, spec, Day, Session.Morning, 5);
        var p = await T.Patient(db);
        var appt = await Service(db, clock).Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning));

        // 11:00 chưa hết buổi → chưa hết hạn
        clock.Now = new DateTime(2026, 9, 15, 11, 0, 0);
        await ExpireAppointmentsJob.RunOnce(db, T.SessionTime(clock), clock);
        Assert.Equal(AppointmentStatus.Booked, (await Service(db, clock).Get(p.Id, appt.Id)).Status);

        // 11:31 hết buổi sáng → Expired
        clock.Now = new DateTime(2026, 9, 15, 11, 31, 0);
        var n = await ExpireAppointmentsJob.RunOnce(db, T.SessionTime(clock), clock);
        Assert.True(n >= 1);
        Assert.Equal(AppointmentStatus.Expired, (await Service(db, clock).Get(p.Id, appt.Id)).Status);
    }
}
