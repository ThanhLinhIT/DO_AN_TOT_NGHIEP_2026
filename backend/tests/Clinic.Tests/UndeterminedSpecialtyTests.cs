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
}
