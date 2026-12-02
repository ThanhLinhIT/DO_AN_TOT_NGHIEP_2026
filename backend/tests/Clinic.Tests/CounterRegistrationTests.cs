using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Clinic.Tests;

/// <summary>
/// Đăng ký khám tại quầy (người bệnh không đặt lịch trước): quầy tạo / tra hồ sơ, đăng ký hộ → cùng hạn mức, cùng dãy số
/// (số liền sau người đăng ký cuối cùng), cùng hàng đợi với người đặt trên ứng dụng; mã TQ…; SĐT không bắt buộc.
/// </summary>
[Collection("db")]
public class CounterRegistrationTests
{
    private static readonly DateOnly Day = new(2026, 12, 14);
    private static DateTime At(int h, int m) => Day.ToDateTime(new TimeOnly(h, m));

    private static CounterPatientRequest NewPatient(string? phone = null, string? name = null, string? cccd = null, bool confirm = false)
        => new((name ?? "Người bệnh quầy " + Guid.NewGuid().ToString("N")[..6]), new DateOnly(1950, 3, 2), Gender.Female, phone, cccd, "Hà Đông", confirm);

    /// <summary>Một khoa, một bác sĩ trực sáng, hạn mức <paramref name="quota"/>, <paramref name="appBookings"/> người đã đặt trên ứng dụng.</summary>
    private static async Task<(Stack s, Specialty spec, Doctor doctor, List<AppointmentDto> app)> Setup(int quota, int appBookings, DateOnly? day = null)
    {
        var d = day ?? Day;
        var s = new Stack { Clock = { Now = d.ToDateTime(new TimeOnly(6, 0)) } };
        var spec = await T.Specialty(s.Db);
        var doctor = await T.Doctor(s.Db, spec, d, Session.Morning);
        await T.Quota(s.Db, spec, d, Session.Morning, quota);
        var app = new List<AppointmentDto>();
        for (var i = 0; i < appBookings; i++)
            app.Add(await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(spec.Id, d, Session.Morning)));
        return (s, spec, doctor, app);
    }

    private static Task<AppointmentDto> Counter(Stack s, int patientId, Specialty spec, DateOnly day, Session session = Session.Morning)
        => s.Booking.Book(patientId, new BookRequest(spec.Id, day, session), AppointmentSource.Counter);

    [Fact] // Hồ sơ mới có SĐT: tài khoản ẩn vai trò bệnh nhân, mật khẩu ngẫu nhiên (không đăng nhập bằng mật khẩu đoán được)
    public async Task Creates_patient_with_hidden_account()
    {
        var s = new Stack();
        var phone = T.NextPhone();
        var p = await s.Records.CreateAtCounter(NewPatient(phone));
        Assert.Equal(phone, p.Phone);
        var user = await s.Db.Users.AsNoTracking().FirstAsync(u => u.Phone == phone);
        Assert.Equal(UserRole.Patient, user.Role);

        var auth = new AuthService(s.Db, Options.Create(new JwtOptions { Key = new string('k', 64), Issuer = "t", Audience = "t" }), s.Clock);
        var ex = await Assert.ThrowsAsync<AppException>(() => auth.Login(new LoginRequest(phone, "123456")));
        Assert.Equal(ErrorCode.InvalidCredentials, ex.Code);
    }

    [Fact] // Không có SĐT: tạo được hồ sơ, mọi nơi hiển thị SĐT trả null; không cấp mật khẩu app được
    public async Task Creates_patient_without_phone()
    {
        var s = new Stack();
        var p = await s.Records.CreateAtCounter(NewPatient());
        Assert.Null(p.Phone);
        var key = (await s.Db.Patients.Include(x => x.User).AsNoTracking().FirstAsync(x => x.Id == p.Id)).User.Phone;
        Assert.StartsWith("~", key);
        Assert.DoesNotContain(key, char.IsDigit);

        var found = await s.Records.Search(p.FullName);
        Assert.Null(Assert.Single(found).Phone);
        var ex = await Assert.ThrowsAsync<AppException>(() => s.Records.ResetPassword(p.Id));
        Assert.Equal(ErrorCode.Validation, ex.Code);

        // Hai người không có SĐT không đụng nhau ở ràng buộc duy nhất của SĐT
        var other = await s.Records.CreateAtCounter(NewPatient());
        Assert.NotEqual(p.Id, other.Id);
    }

    [Fact] // Chống trùng hồ sơ: SĐT, CCCD đã có → trả hồ sơ cũ; trùng họ tên + ngày sinh → hỏi lại, xác nhận thì tạo
    public async Task Prevents_duplicate_records()
    {
        var s = new Stack();
        var phone = T.NextPhone();
        var cccd = "0" + Random.Shared.NextInt64(10_000_000_000, 99_999_999_999).ToString();
        var name = "Trùng Hồ Sơ " + Guid.NewGuid().ToString("N")[..6];
        var first = await s.Records.CreateAtCounter(NewPatient(phone, name, cccd));

        var byPhone = await Assert.ThrowsAsync<AppException>(() => s.Records.CreateAtCounter(NewPatient(phone)));
        Assert.Equal((ErrorCode.PhoneExists, 409), (byPhone.Code, byPhone.StatusCode));
        var byCccd = await Assert.ThrowsAsync<AppException>(() => s.Records.CreateAtCounter(NewPatient(cccd: cccd)));
        Assert.Equal(ErrorCode.PatientExists, byCccd.Code);

        // Tên viết không dấu vẫn nhận ra trùng
        var plain = new string(name.Normalize(System.Text.NormalizationForm.FormD)
            .Where(c => System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.NonSpacingMark).ToArray());
        var byName = await Assert.ThrowsAsync<AppException>(() => s.Records.CreateAtCounter(NewPatient(name: plain)));
        Assert.Equal(ErrorCode.PossibleDuplicate, byName.Code);

        var confirmed = await s.Records.CreateAtCounter(NewPatient(name: name, confirm: true));
        Assert.NotEqual(first.Id, confirmed.Id);
    }

    [Fact] // Đăng ký tại quầy: số liền sau người đăng ký cuối cùng, mã TQ, cùng hạn mức; check-in bằng mã TQ giữ số, đứng sau người đặt trước
    public async Task Counter_booking_gets_next_number_and_joins_same_queue()
    {
        var (s, spec, doctor, app) = await Setup(quota: 10, appBookings: 3);
        var p = await s.Records.CreateAtCounter(NewPatient());
        s.Clock.Now = At(7, 31);
        var tq = await Counter(s, p.Id, spec, Day);
        Assert.Equal((4, AppointmentSource.Counter), (tq.BookingNo, tq.Source));
        Assert.StartsWith("TQ" + Day.ToString("yyMMdd"), tq.Code);
        Assert.Equal(At(8, 0), tq.ExpectedAt); // 07:30 + 3 × 10'

        // Người đặt app sau đó nhận số 5 — hai nguồn dùng chung dãy số
        var after = await s.Booking.Book((await T.Patient(s.Db)).Id, new BookRequest(spec.Id, Day, Session.Morning));
        Assert.Equal(5, after.BookingNo);
        var pending = await s.Checkin.Pending(Day, Session.Morning);
        Assert.Equal(AppointmentSource.Counter, pending.Single(x => x.Id == tq.Id).Source);
        Assert.Null(pending.Single(x => x.Id == tq.Id).Phone);

        foreach (var a in app) await s.Checkin.Checkin(new CheckinRequest(a.QrToken, null));
        var r = await s.Checkin.Checkin(new CheckinRequest(null, tq.Code.ToLower()));
        Assert.Equal((4, AppointmentSource.Counter, false), (r.QueueNumber, r.Source, r.ArrivedLate));
        Assert.Equal(At(8, 0), r.PriorityAt);
        var q = await s.Queue.Snapshot(doctor.Id, Day, Session.Morning);
        Assert.Equal([1, 2, 3, 4], q.Waiting.Select(v => v.QueueNumber));
    }

    [Fact] // Hết suất (hạn mức chung với ứng dụng) → không nhận, đăng ký buổi khác được
    public async Task Counter_booking_respects_quota_and_can_book_another_session()
    {
        var (s, spec, _, _) = await Setup(quota: 2, appBookings: 2);
        var p = await s.Records.CreateAtCounter(NewPatient());
        var full = await Assert.ThrowsAsync<AppException>(() => Counter(s, p.Id, spec, Day));
        Assert.Equal(ErrorCode.QuotaFull, full.Code);

        var tomorrow = Day.AddDays(1);
        spec = await s.Db.Specialties.FirstAsync(x => x.Id == spec.Id); // nạp lại: transaction đặt lịch đã xóa bộ theo dõi
        await T.Doctor(s.Db, spec, tomorrow, Session.Morning);
        await T.Quota(s.Db, spec, tomorrow, Session.Morning, 5);
        var next = await Counter(s, p.Id, spec, tomorrow);
        Assert.Equal((1, tomorrow), (next.BookingNo, next.Date));
    }

    [Fact] // Mỗi buổi một lịch: người bệnh đã có lịch trong buổi thì quầy không đăng ký thêm
    public async Task Counter_booking_rejects_second_booking_in_session()
    {
        var (s, spec, _, _) = await Setup(quota: 10, appBookings: 0);
        var other = await T.Specialty(s.Db);
        await T.Doctor(s.Db, other, Day, Session.Morning);
        await T.Quota(s.Db, other, Day, Session.Morning, 10);
        var p = await s.Records.CreateAtCounter(NewPatient());
        await Counter(s, p.Id, spec, Day);
        var ex = await Assert.ThrowsAsync<AppException>(() => Counter(s, p.Id, other, Day));
        Assert.Equal(ErrorCode.DuplicateBooking, ex.Code);
        Assert.StartsWith("Người bệnh", ex.Message);
    }

    [Fact] // Buổi đang diễn ra: không nhận trong 30' cuối buổi; số mới rơi ra ngoài buổi (khoa không khám kịp) cũng không nhận
    public async Task Counter_booking_blocked_near_end_or_beyond_capacity()
    {
        var (s, spec, _, _) = await Setup(quota: 40, appBookings: 24); // 1 bác sĩ × 10' → số 25 dự kiến 11:30 = hết buổi
        var p = await s.Records.CreateAtCounter(NewPatient());
        s.Clock.Now = At(8, 0);
        var beyond = await Assert.ThrowsAsync<AppException>(() => Counter(s, p.Id, spec, Day));
        Assert.Equal(ErrorCode.QuotaFull, beyond.Code);
        Assert.Contains("không còn khám kịp", beyond.Message);

        var (s2, spec2, _, _) = await Setup(quota: 10, appBookings: 0, Day.AddDays(2));
        var p2 = await s2.Records.CreateAtCounter(NewPatient());
        s2.Clock.Now = Day.AddDays(2).ToDateTime(new TimeOnly(11, 5));
        var late = await Assert.ThrowsAsync<AppException>(() => Counter(s2, p2.Id, spec2, Day.AddDays(2)));
        Assert.Contains("30 phút", late.Message);
    }

    [Fact] // Đăng ký khi buổi đang diễn ra và hàng còn trống: giờ dự kiến không sớm hơn hiện tại → check-in ngay không bị tính trễ
    public async Task Counter_booking_mid_session_is_not_late()
    {
        var (s, spec, doctor, _) = await Setup(quota: 10, appBookings: 1, Day.AddDays(3));
        var day = Day.AddDays(3);
        var p = await s.Records.CreateAtCounter(NewPatient());
        s.Clock.Now = day.ToDateTime(new TimeOnly(9, 15, 20));
        var tq = await Counter(s, p.Id, spec, day);
        Assert.Equal(day.ToDateTime(new TimeOnly(9, 16)), tq.ExpectedAt);
        var r = await s.Checkin.Checkin(new CheckinRequest(tq.QrToken, null));
        Assert.Equal((2, false), (r.QueueNumber, r.ArrivedLate));
        Assert.Equal(2, Assert.Single((await s.Queue.Snapshot(doctor.Id, day, Session.Morning)).Waiting).QueueNumber);
    }
}
