using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;

namespace Clinic.Tests;

/// <summary>
/// Lịch hẹn "Chưa xác định khoa": bắt buộc mô tả triệu chứng, số riêng từ 501 rải 10 phút/số, tối đa 10 lịch/buổi,
/// mỗi bệnh nhân 1 lịch loại này chưa check-in; quầy chọn khoa rồi mới check-in.
/// </summary>
[Collection("db")]
public class UndeterminedSpecialtyTests
{
    // Ngày riêng: hạn mức 10 lịch/buổi tính trên toàn hệ thống, không lẫn với lịch của test khác
    private static readonly DateOnly Day = new(2026, 9, 22);
    private static DateTime At(int h, int m) => Day.ToDateTime(new TimeOnly(h, m));
    private const string Note = "Đau đầu, chóng mặt 3 ngày";

    private static Task<AppointmentDto> BookUndetermined(Stack s, int patientId, string? note = Note)
        => s.Booking.Book(patientId, new BookRequest(null, Day, Session.Morning, note));

    [Fact]
    public async Task Undetermined_booking_gets_500_series_number_and_spread_times()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var spec = await T.Specialty(s.Db);
        await T.Doctor(s.Db, spec, Day, Session.Morning);

        var a1 = await BookUndetermined(s, (await T.Patient(s.Db)).Id);
        var a2 = await BookUndetermined(s, (await T.Patient(s.Db)).Id);
        Assert.Equal((501, At(7, 30), At(7, 25)), (a1.BookingNo, a1.ExpectedAt, a1.ArriveAt));
        Assert.Equal((502, At(7, 40), At(7, 35)), (a2.BookingNo, a2.ExpectedAt, a2.ArriveAt));
        Assert.Equal((null, BookingService.UndeterminedName, Note), (a1.SpecialtyId, a1.SpecialtyName, a1.SymptomNote));

        var slots = await s.Booking.Availability(null, Day, 1);
        var morning = slots.Single(x => x.Session == Session.Morning);
        Assert.Equal((SlotAvailability.Open, (int?)BookingService.UndeterminedMax, 2), (morning.Status, morning.MaxBookings, morning.Booked));
    }

    [Fact]
    public async Task Undetermined_booking_requires_symptoms_and_one_per_patient()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var spec = await T.Specialty(s.Db);
        await T.Doctor(s.Db, spec, Day, Session.Afternoon);
        var p = await T.Patient(s.Db);
        Task<AppointmentDto> Book(string? note) => s.Booking.Book(p.Id, new BookRequest(null, Day, Session.Afternoon, note));

        var shortNote = await Assert.ThrowsAsync<AppException>(() => Book("đau đầu"));
        Assert.Equal(ErrorCode.Validation, shortNote.Code);

        await Book(Note);
        var dup = await Assert.ThrowsAsync<AppException>(() => Book(Note));
        Assert.Equal(ErrorCode.DuplicateBooking, dup.Code);
    }

    [Fact]
    public async Task Undetermined_booking_is_limited_per_session()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var day = Day.AddDays(1);
        var spec = await T.Specialty(s.Db);
        await T.Doctor(s.Db, spec, day, Session.Morning);
        for (var i = 0; i < BookingService.UndeterminedMax; i++)
            await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(null, day, Session.Morning, Note));

        var full = await Assert.ThrowsAsync<AppException>(async () =>
            await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(null, day, Session.Morning, Note)));
        Assert.Equal(ErrorCode.QuotaFull, full.Code);
    }

    [Fact]
    public async Task Undetermined_appointment_cannot_be_checked_in_without_specialty()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var day = Day.AddDays(2);
        var spec = await T.Specialty(s.Db);
        await T.Doctor(s.Db, spec, day, Session.Morning);
        var a = await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(null, day, Session.Morning, Note));

        s.Clock.Now = day.ToDateTime(new TimeOnly(7, 35));
        var ex = await Assert.ThrowsAsync<AppException>(() => s.Checkin.Checkin(new CheckinRequest(a.QrToken, null)));
        Assert.Equal(ErrorCode.SpecialtyRequired, ex.Code);
        Assert.Contains(await s.Checkin.Pending(day, Session.Morning), x => x.Id == a.Id && x.SymptomNote == Note);
    }

    [Fact] // Chọn khoa & check-in: giữ số 50x, xếp theo giờ dự kiến của số đó; báo app; nhãn sang màn bác sĩ
    public async Task Reception_assigns_specialty_and_checks_in_keeping_number()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var day = Day.AddDays(3);
        var spec = await T.Specialty(s.Db);
        var doctor = await T.Doctor(s.Db, spec, day, Session.Morning);
        await T.Quota(s.Db, spec, day, Session.Morning, 20);
        var p1 = await T.Patient(s.Db);
        var p2 = await T.Patient(s.Db);
        await s.Booking.Book(p1.Id, new BookRequest(null, day, Session.Morning, Note));
        var a = await s.Booking.Book(p2.Id, new BookRequest(null, day, Session.Morning, Note)); // 502, dự kiến 07:40

        s.Clock.Now = day.ToDateTime(new TimeOnly(7, 38));
        var r = await s.Checkin.CheckinToSpecialty(a.Id, spec.Id);
        Assert.Equal((502, spec.Name, day.ToDateTime(new TimeOnly(7, 40)), false, true, (string?)null),
            (r.QueueNumber, r.SpecialtyName, r.PriorityAt, r.ArrivedLate, r.AssignedAtCounter, r.Warning));
        Assert.Contains(s.Db.Notifications.Where(n => n.PatientId == p2.Id), n => n.Type == NotificationType.SpecialtyChanged);

        var item = (await s.Queue.Snapshot(doctor.Id, day, Session.Morning)).Waiting.Single();
        Assert.Equal((true, Note), (item.AssignedAtCounter, item.SymptomNote));
    }

    [Fact] // Hồi quy: số 50x đã phân vào khoa không làm lệch dãy số của khoa, và không bị cấp lại cho lịch chưa xác định khoa sau
    public async Task Assigned_50x_number_does_not_shift_specialty_or_get_reused()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var day = Day.AddDays(6);
        var spec = await T.Specialty(s.Db);
        await T.Doctor(s.Db, spec, day, Session.Morning);
        await T.Quota(s.Db, spec, day, Session.Morning, 20);
        var a = await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(null, day, Session.Morning, Note)); // 501
        s.Clock.Now = day.ToDateTime(new TimeOnly(7, 31));
        await s.Checkin.CheckinToSpecialty(a.Id, spec.Id);

        var next = await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(spec.Id, day, Session.Morning));
        var und = await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(null, day, Session.Morning, Note));
        Assert.Equal((1, 502), (next.BookingNo, und.BookingNo));
        Assert.Equal(day, DateOnly.FromDateTime(next.ExpectedAt));
    }

    [Fact] // Đổi khoa khi chọn nhầm: mã lịch giữ nguyên, cấp số mới cuối dãy khoa đích
    public async Task Reception_changes_wrong_specialty_with_new_number()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var day = Day.AddDays(4);
        var wrong = await T.Specialty(s.Db);
        var right = await T.Specialty(s.Db);
        foreach (var sp in new[] { wrong, right }) { await T.Doctor(s.Db, sp, day, Session.Morning); await T.Quota(s.Db, sp, day, Session.Morning, 20); }
        for (var i = 0; i < 2; i++) await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(right.Id, day, Session.Morning));
        var p = await T.Patient(s.Db);
        var a = await s.Booking.Book(p.Id, new BookRequest(wrong.Id, day, Session.Morning)); // số 1 khoa sai

        s.Clock.Now = day.ToDateTime(new TimeOnly(7, 31));
        var r = await s.Checkin.CheckinToSpecialty(a.Id, right.Id);
        Assert.Equal((3, a.Code, right.Name, day.ToDateTime(new TimeOnly(7, 50))), (r.QueueNumber, r.AppointmentCode, r.SpecialtyName, r.ExpectedAt));

        // Đổi khoa khi số mới đã qua giờ theo công thức (giờ hẹn = bây giờ, lệch mili-giây) → vẫn không tính trễ
        var b = await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(wrong.Id, day, Session.Morning));
        s.Clock.Now = day.ToDateTime(new TimeOnly(9, 0)).AddMilliseconds(400);
        var late = await s.Checkin.CheckinToSpecialty(b.Id, right.Id);
        Assert.Equal((4, day.ToDateTime(new TimeOnly(9, 1)), false), (late.QueueNumber, late.ExpectedAt, late.ArrivedLate));
        var n = s.Db.Notifications.Single(x => x.PatientId == p.Id && x.Type == NotificationType.SpecialtyChanged);
        Assert.Contains($"từ khoa {wrong.Name} sang khoa {right.Name}", n.Body);
    }

    [Fact] // Khoa đích đã đầy: lịch chưa xác định khoa vẫn nhận (cảnh báo); đổi khoa nhầm thì từ chối. BR-01 ở khoa đích; khoa không có BS trực
    public async Task Reception_checks_quota_duplicate_and_doctor_on_target()
    {
        var s = new Stack { Clock = { Now = At(6, 0) } };
        var day = Day.AddDays(5);
        var full = await T.Specialty(s.Db);
        var other = await T.Specialty(s.Db);
        var noDoctor = await T.Specialty(s.Db);
        await T.Doctor(s.Db, full, day, Session.Morning); await T.Quota(s.Db, full, day, Session.Morning, 1);
        await T.Doctor(s.Db, other, day, Session.Morning); await T.Quota(s.Db, other, day, Session.Morning, 20);
        var nextDay = day.AddDays(1); // BN thứ hai đặt khoa "other" ở ngày khác (cùng buổi sẽ bị chặn bởi E6)
        await T.Doctor(s.Db, other, nextDay, Session.Morning); await T.Quota(s.Db, other, nextDay, Session.Morning, 20);
        await T.Quota(s.Db, noDoctor, day, Session.Morning, 20);
        await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(full.Id, day, Session.Morning)); // khoa "full" đủ 1/1

        var p = await T.Patient(s.Db);
        var und = await s.Booking.Book(p.Id, new BookRequest(null, day, Session.Morning, Note));
        var latecomer = await T.Patient(s.Db);
        var selfBook = await Assert.ThrowsAsync<AppException>(() => s.Booking.Book(latecomer.Id, new BookRequest(full.Id, day, Session.Morning)));
        Assert.Equal(ErrorCode.QuotaFull, selfBook.Code); // đầy → BN không tự đặt được
        var wrong = await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(other.Id, day, Session.Morning));
        s.Clock.Now = day.ToDateTime(new TimeOnly(7, 30));

        var quota = await Assert.ThrowsAsync<AppException>(() => s.Checkin.CheckinToSpecialty(wrong.Id, full.Id));
        Assert.Equal(ErrorCode.QuotaFull, quota.Code);
        var nd = await Assert.ThrowsAsync<AppException>(() => s.Checkin.CheckinToSpecialty(und.Id, noDoctor.Id));
        Assert.Equal(ErrorCode.NoDoctorOnDuty, nd.Code);

        var list = await s.Checkin.Specialties();
        Assert.Equal((1, 1, (int?)1), list.Where(x => x.Id == full.Id).Select(x => (x.DoctorsOnDuty, x.Booked, x.MaxBookings)).Single());
        Assert.Equal(0, list.Single(x => x.Id == noDoctor.Id).DoctorsOnDuty);

        var ok = await s.Checkin.CheckinToSpecialty(und.Id, full.Id);
        Assert.NotNull(ok.Warning);

        var p2 = await T.Patient(s.Db);
        await s.Booking.Book(p2.Id, new BookRequest(other.Id, nextDay, Session.Morning));
        var und2 = await s.Booking.Book(p2.Id, new BookRequest(null, day, Session.Morning, Note));
        var dup = await Assert.ThrowsAsync<AppException>(() => s.Checkin.CheckinToSpecialty(und2.Id, other.Id));
        Assert.Equal(ErrorCode.DuplicateBooking, dup.Code);
    }
}
