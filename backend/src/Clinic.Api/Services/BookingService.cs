using System.Linq.Expressions;
using System.Security.Cryptography;
using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services.Admin;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// BN-03: xem buổi còn nhận, đặt lịch (BR-01, BR-02), xem và hủy lịch hẹn; hàng đợi đặt lịch (giai đoạn 1):
/// cấp số đặt lịch + giờ dự kiến, theo dõi tiến độ chuyên khoa trong buổi.
/// </summary>
public class BookingService(ClinicDbContext db, IClock clock, SessionTime sessionTime, SettingsService settings, NotificationService notify)
{
    /// <summary>Tên hiển thị của lịch hẹn chưa xác định khoa.</summary>
    public const string UndeterminedName = "Chưa xác định khoa";
    /// <summary>Lịch chưa xác định khoa: tối đa 10 lịch mỗi buổi, số riêng từ 501 (không trùng số của khoa khi vào hàng bác sĩ).</summary>
    public const int UndeterminedMax = 10;
    public const int UndeterminedNoBase = 500;
    public const int MinSymptomLength = 10;

    public static string SpecialtyNameOf(Appointment a) => a.Specialty?.Name ?? UndeterminedName;

    /// <summary>
    /// Tình trạng từng buổi của một chuyên khoa trong N ngày kể từ <paramref name="from"/> (FR-BN-05).
    /// <paramref name="specialtyId"/> = null: lịch chưa xác định khoa — buổi nào có bác sĩ trực là nhận, hạn mức <see cref="UndeterminedMax"/>.
    /// </summary>
    public async Task<List<SlotDto>> Availability(int? specialtyId, DateOnly from, int days)
    {
        days = Math.Clamp(days, 1, 31);
        var to = from.AddDays(days - 1);
        var quotas = specialtyId == null ? []
            : await db.SessionQuotas.Where(q => q.SpecialtyId == specialtyId && q.Date >= from && q.Date <= to).ToListAsync();
        var shiftSlots = await db.Shifts.Where(s => (specialtyId == null || s.Doctor.SpecialtyId == specialtyId) && s.Date >= from && s.Date <= to && !s.IsOnLeave)
            .Select(s => new { s.Date, s.Session }).Distinct().ToListAsync();
        var booked = await ShiftService.Occupying(db.Appointments).Where(a => a.SpecialtyId == specialtyId && a.Date >= from && a.Date <= to)
            .GroupBy(a => new { a.Date, a.Session }).Select(g => new { g.Key.Date, g.Key.Session, Count = g.Count() }).ToListAsync();

        var result = new List<SlotDto>();
        for (var d = from; d <= to; d = d.AddDays(1))
            foreach (var s in new[] { Session.Morning, Session.Afternoon })
            {
                var max = specialtyId == null ? UndeterminedMax : quotas.FirstOrDefault(q => q.Date == d && q.Session == s)?.MaxBookings;
                var hasShift = shiftSlots.Any(x => x.Date == d && x.Session == s);
                var count = booked.FirstOrDefault(b => b.Date == d && b.Session == s)?.Count ?? 0;
                var status = !hasShift || max == null ? SlotAvailability.NoShift
                    : sessionTime.HasEnded(d, s) ? SlotAvailability.Past
                    : count >= max ? SlotAvailability.Full
                    : SlotAvailability.Open;
                var (start, end) = sessionTime.Window(s);
                result.Add(new SlotDto(d, s, status, max, count, Math.Max(0, (max ?? 0) - count),
                    $"{start.ToString("HH:mm")} – {end.ToString("HH:mm")}"));
            }
        return result;
    }

    /// <summary>
    /// Tạo lịch hẹn "Đã đặt lịch" + mã QR. Kiểm tra BR-01 và BR-02 trong một transaction Serializable
    /// (SRS 11.1: nhiều người đặt cùng lúc khi buổi gần đầy vẫn không vượt ngưỡng).
    /// Không chọn khoa (<c>SpecialtyId = null</c>): bắt buộc mô tả triệu chứng, số riêng từ 501, tối đa <see cref="UndeterminedMax"/> lịch/buổi.
    /// <para>
    /// Đăng ký khám tại quầy (<paramref name="source"/> = Counter): cùng hạn mức, cùng dãy số (số liền sau người đăng ký cuối cùng),
    /// cùng công thức giờ dự kiến như đặt trên ứng dụng — chỉ khác mã TQ… và thêm hai điều kiện: phải chọn khoa;
    /// buổi đang diễn ra thì không nhận trong N phút cuối buổi và giờ dự kiến phải còn trong buổi (khoa còn khám kịp).
    /// </para>
    /// </summary>
    public Task<AppointmentDto> Book(int patientId, BookRequest req, AppointmentSource source = AppointmentSource.App) => Tx.Serializable(db, async () =>
    {
        if (sessionTime.HasEnded(req.Date, req.Session))
            throw new AppException(ErrorCode.PastSession, "Buổi khám này đã kết thúc, vui lòng chọn buổi khác");

        var counter = source == AppointmentSource.Counter;
        var who = counter ? "Người bệnh" : "Bạn";
        if (counter && req.SpecialtyId == null)
            throw new AppException(ErrorCode.Validation, "Chọn chuyên khoa khám cho người bệnh");
        if (counter && sessionTime.CurrentSession() == req.Session && req.Date == clock.Today)
        {
            var cutoff = await settings.LateCheckinCutoffMinutes();
            var end = sessionTime.EndOf(req.Date, req.Session);
            if (clock.Now >= end.AddMinutes(-cutoff))
                throw new AppException(ErrorCode.QuotaFull,
                    $"Còn dưới {cutoff} phút là hết buổi {sessionTime.Label(req.Session).ToLower()} ({end:HH:mm}) — không nhận thêm, vui lòng đăng ký buổi khác");
        }

        var undetermined = req.SpecialtyId == null;
        var note = string.IsNullOrWhiteSpace(req.SymptomNote) ? null : req.SymptomNote.Trim();
        if (undetermined && (note?.Length ?? 0) < MinSymptomLength)
            throw new AppException(ErrorCode.Validation, $"Mô tả triệu chứng ít nhất {MinSymptomLength} ký tự để quầy tiếp nhận chọn khoa phù hợp");

        var max = undetermined ? UndeterminedMax
            : (await db.SessionQuotas.FirstOrDefaultAsync(q => q.SpecialtyId == req.SpecialtyId && q.Date == req.Date && q.Session == req.Session))?.MaxBookings;
        var hasShift = await db.Shifts.AnyAsync(s => (undetermined || s.Doctor.SpecialtyId == req.SpecialtyId) && s.Date == req.Date && s.Session == req.Session && !s.IsOnLeave);
        if (max == null || !hasShift)
            throw new AppException(ErrorCode.NoShift, "Buổi này chưa có lịch trực, chưa nhận đặt lịch");

        // BR-01: mỗi bệnh nhân giữ tối đa 1 lịch hẹn "Đã đặt lịch" cho mỗi chuyên khoa (và 1 lịch chưa xác định khoa)
        if (await db.Appointments.AnyAsync(a => a.PatientId == patientId && a.SpecialtyId == req.SpecialtyId && a.Status == AppointmentStatus.Booked))
            throw new AppException(ErrorCode.DuplicateBooking, undetermined
                ? $"{who} đang có một lịch hẹn chưa xác định khoa chưa check-in"
                : $"{who} đang có một lịch hẹn chưa check-in ở chuyên khoa này");

        // E6: mỗi buổi chỉ một lịch còn hiệu lực — hai khoa cùng buổi thì bệnh nhân nằm hai hàng, có thể bị gọi hai phòng cùng lúc
        var sameSession = await ShiftService.Occupying(db.Appointments).Include(a => a.Specialty)
            .FirstOrDefaultAsync(a => a.PatientId == patientId && a.Date == req.Date && a.Session == req.Session);
        if (sameSession != null)
            throw new AppException(ErrorCode.DuplicateBooking,
                $"{who} đã có lịch khám {SpecialtyNameOf(sameSession)} buổi {sessionTime.Label(req.Session).ToLower()} {req.Date:dd/MM}. " +
                "Mỗi buổi chỉ đặt được một khoa, vui lòng chọn buổi khác");

        // BR-02: không vượt ngưỡng ước lượng — đếm và ghi trong cùng transaction
        var occupied = await ShiftService.Occupying(db.Appointments)
            .CountAsync(a => a.SpecialtyId == req.SpecialtyId && a.Date == req.Date && a.Session == req.Session);
        if (occupied >= max)
            throw new AppException(ErrorCode.QuotaFull, "Buổi này đã đủ ngưỡng đặt lịch, vui lòng chọn buổi khác");

        var seq = await db.Appointments.CountAsync(a => a.Date == req.Date) + 1;
        var bookingNo = await NextBookingNo(req.SpecialtyId, req.Date, req.Session);
        var expectedAt = await ExpectedAtFor(req.SpecialtyId, req.Date, req.Session, bookingNo);
        // Quầy: giờ dự kiến rơi ra ngoài buổi = các bác sĩ trực không khám kịp số này trong buổi → đăng ký buổi khác
        if (counter && expectedAt >= sessionTime.EndOf(req.Date, req.Session))
            throw new AppException(ErrorCode.QuotaFull,
                $"Khoa không còn khám kịp trong buổi này (số {bookingNo:D2} dự kiến {expectedAt:HH:mm}, buổi kết thúc {sessionTime.EndOf(req.Date, req.Session):HH:mm}) — vui lòng đăng ký buổi khác");
        var appt = new Appointment
        {
            Code = $"{(counter ? "TQ" : "LH")}{req.Date:yyMMdd}{seq:D4}",
            Source = source,
            BookingNo = bookingNo,
            ExpectedAt = expectedAt,
            SymptomNote = note,
            PatientId = patientId, SpecialtyId = req.SpecialtyId, Date = req.Date, Session = req.Session,
            Status = AppointmentStatus.Booked,
            QrToken = RandomNumberGenerator.GetHexString(32, lowercase: true),
            CreatedAt = clock.Now,
        };
        db.Appointments.Add(appt);
        await db.SaveChangesAsync();
        return await Get(patientId, appt.Id);
    });

    /// <summary>
    /// Số đặt lịch = MAX + 1 của chuyên khoa-buổi (kể cả lịch đã hủy → không cấp lại số cũ, người sau không bị đổi giờ).
    /// Lịch chưa xác định khoa có dãy 50x chung cho cả buổi — tính cả lịch đã được quầy phân vào khoa (vẫn giữ số 50x),
    /// và dãy của khoa bỏ qua các số 50x đó. Hạn mức một khoa-buổi vì vậy phải dưới 500.
    /// </summary>
    public async Task<int> NextBookingNo(int? specialtyId, DateOnly date, Session session)
    {
        var slot = db.Appointments.Where(a => a.Date == date && a.Session == session);
        slot = specialtyId == null
            ? slot.Where(a => a.BookingNo > UndeterminedNoBase)
            : slot.Where(a => a.SpecialtyId == specialtyId && a.BookingNo <= UndeterminedNoBase);
        return (await slot.MaxAsync(a => (int?)a.BookingNo) ?? (specialtyId == null ? UndeterminedNoBase : 0)) + 1;
    }

    /// <summary>
    /// Giờ dự kiến của một số: theo <see cref="ExpectedTime"/> (lịch chưa xác định khoa coi như 1 bác sĩ, tính từ số 501);
    /// đặt khi buổi đang diễn ra thì không sớm hơn lúc đặt (làm tròn lên phút).
    /// </summary>
    public async Task<DateTime> ExpectedAtFor(int? specialtyId, DateOnly date, Session session, int bookingNo)
    {
        var expected = specialtyId is int id
            ? ExpectedTime(date, session, bookingNo, await DoctorsOnDuty(id, date, session), await settings.AvgExamMinutes())
            : ExpectedTime(date, session, bookingNo - UndeterminedNoBase, 1, await settings.AvgExamMinutes());
        var now = clock.Now;
        if (expected >= now) return expected;
        var minute = new DateTime(now.Ticks - now.Ticks % TimeSpan.TicksPerMinute, now.Kind);
        return minute == now ? minute : minute.AddMinutes(1);
    }

    /// <summary>Giờ dự kiến = giờ bắt đầu buổi + (số − 1) ÷ số bác sĩ trực × thời gian khám TB (làm tròn xuống phút).</summary>
    public DateTime ExpectedTime(DateOnly date, Session session, int bookingNo, int doctors, int avgMinutes)
        => sessionTime.StartOf(date, session).AddMinutes((bookingNo - 1) * avgMinutes / Math.Max(1, doctors));

    /// <summary>Số bác sĩ đang trực (không nghỉ đột xuất) của chuyên khoa trong buổi.</summary>
    public Task<int> DoctorsOnDuty(int specialtyId, DateOnly date, Session session)
        => db.Shifts.CountAsync(s => s.Doctor.SpecialtyId == specialtyId && s.Date == date && s.Session == session && !s.IsOnLeave && s.Doctor.IsActive);

    /// <summary>Lịch hẹn của bệnh nhân, mới nhất trước (BR-13: chỉ của chính mình).</summary>
    public async Task<List<AppointmentDto>> List(int patientId)
    {
        var list = await Query().Where(a => a.PatientId == patientId)
            .OrderByDescending(a => a.Date).ThenByDescending(a => a.Session).ThenByDescending(a => a.Id).ToListAsync();
        var times = await ArrivalTimes();
        return list.Select(a => ToDto(a, times)).ToList();
    }

    public async Task<AppointmentDto> Get(int patientId, int id)
    {
        var a = await Query().FirstOrDefaultAsync(a => a.Id == id && a.PatientId == patientId) ?? throw AppException.NotFound("lịch hẹn");
        return ToDto(a, await ArrivalTimes());
    }

    /// <summary>
    /// Tiến độ hàng đợi đặt lịch của một lịch hẹn (app bệnh nhân theo dõi trước khi đến phòng khám).
    /// Người phía trước = số nhỏ hơn và chưa khám xong; người đã hủy / hết hạn / đã khám xong / bỏ lượt không tính.
    /// </summary>
    public async Task<BookingProgressDto> Progress(int patientId, int id)
    {
        var a = await Query().FirstOrDefaultAsync(a => a.Id == id && a.PatientId == patientId) ?? throw AppException.NotFound("lịch hẹn");
        var slot = db.Appointments.Where(x => x.SpecialtyId == a.SpecialtyId && x.Date == a.Date && x.Session == a.Session);

        var ahead = await slot.Where(x => x.BookingNo < a.BookingNo
                && (x.Status == AppointmentStatus.Booked
                    || (x.Status == AppointmentStatus.CheckedIn && x.Visit != null
                        && x.Visit.Status != VisitStatus.Done && x.Visit.Status != VisitStatus.Skipped)))
            .Select(x => x.Status).ToListAsync();
        var nowServing = await slot.Where(x => x.Visit != null && x.Visit.CalledAt != null)
            .OrderByDescending(x => x.Visit!.CalledAt).Select(x => (int?)x.Visit!.QueueNumber).FirstOrDefaultAsync();

        var doctors = a.SpecialtyId is int sid ? await DoctorsOnDuty(sid, a.Date, a.Session) : 1;
        var avg = await settings.AvgExamMinutes();
        var (before, grace) = await ArrivalTimes();
        // Ước lượng theo tiến độ thật: từ bây giờ (hoặc giờ bắt đầu buổi nếu chưa tới) + người phía trước chia đều cho bác sĩ đang trực
        var start = sessionTime.StartOf(a.Date, a.Session);
        var from = clock.Now > start ? clock.Now : start;
        var estimate = from.AddMinutes(ahead.Count * avg / Math.Max(1, doctors));
        if (estimate < a.ExpectedAt) estimate = a.ExpectedAt;

        return new BookingProgressDto(a.Id, a.Status, a.SpecialtyId, SpecialtyNameOf(a), a.Date, a.Session, sessionTime.LabelWithTime(a.Session),
            a.BookingNo, a.ExpectedAt, a.ExpectedAt.AddMinutes(-before), a.ExpectedAt.AddMinutes(grace), nowServing, ahead.Count, ahead.Count(x => x == AppointmentStatus.CheckedIn),
            doctors, estimate, a.Date == clock.Today, a.Visit?.Id);
    }

    /// <summary>FR-BN-08: chỉ hủy khi còn "Đã đặt lịch"; mã QR mất hiệu lực.</summary>
    public async Task<AppointmentDto> Cancel(int patientId, int id)
    {
        var appt = await CancelBooked(a => a.Id == id && a.PatientId == patientId,
            "Chỉ hủy được lịch hẹn đang ở trạng thái Đã đặt lịch");
        // Người có số lớn hơn bớt một người phía trước
        await notify.PushBookingQueueChanged(appt.SpecialtyId, appt.Date, appt.Session);
        return await Get(patientId, id);
    }

    /// <summary>
    /// Quầy tiếp nhận hủy hộ lịch "Đã đặt lịch" (bệnh nhân gọi điện báo không đến). Ghi lý do, báo cho bệnh nhân,
    /// người có số lớn hơn bớt một người phía trước. Lịch đã check-in thì không hủy ở đây.
    /// </summary>
    public async Task CancelByStaff(int id, string reason)
    {
        var appt = await CancelBooked(a => a.Id == id,
            "Chỉ hủy được lịch hẹn đang ở trạng thái Đã đặt lịch (chưa check-in)", reason.Trim());
        await notify.Send(appt.PatientId, NotificationType.AppointmentCancelled, "Lịch hẹn của bạn đã được hủy",
            $"Quầy tiếp nhận đã hủy lịch {appt.Code} ({SpecialtyNameOf(appt)}, buổi {sessionTime.Label(appt.Session).ToLower()} {appt.Date:dd/MM/yyyy}). Lý do: {appt.CancelReason}",
            appointmentId: appt.Id);
        await notify.PushBookingQueueChanged(appt.SpecialtyId, appt.Date, appt.Session);
    }

    /// <summary>
    /// Kiểm tra còn "Đã đặt lịch" rồi chuyển sang "Đã hủy" trong cùng một transaction Serializable. Check-in
    /// (<see cref="CheckinService"/>) cũng đọc-rồi-ghi lịch hẹn trong Serializable, nên hủy và check-in cùng lúc
    /// không ghi đè nhau: bên đến sau thấy trạng thái mới và nhận lỗi; deadlock giữa hai bên được Tx tự thử lại.
    /// </summary>
    /// <param name="reason">Lý do khi quầy hủy hộ; null = bệnh nhân tự hủy.</param>
    private Task<Appointment> CancelBooked(Expression<Func<Appointment, bool>> find, string notBookedMessage, string? reason = null)
        => Tx.Serializable(db, async () =>
        {
            var appt = await db.Appointments.Include(a => a.Specialty).FirstOrDefaultAsync(find) ?? throw AppException.NotFound("lịch hẹn");
            if (appt.Status != AppointmentStatus.Booked)
                throw new AppException(ErrorCode.InvalidState, notBookedMessage);
            appt.Status = AppointmentStatus.Cancelled;
            appt.CancelledAt = clock.Now;
            appt.CancelReason = reason;
            await db.SaveChangesAsync();
            return appt;
        });

    private IQueryable<Appointment> Query() => db.Appointments.AsNoTracking().Include(a => a.Specialty).Include(a => a.Visit).ThenInclude(v => v!.Doctor);

    /// <summary>Số phút nên có mặt trước giờ dự kiến và số phút cho phép trễ (cấu hình).</summary>
    private async Task<(int Before, int Grace)> ArrivalTimes() => (await settings.ArriveBeforeMinutes(), await settings.LateGraceMinutes());

    private AppointmentDto ToDto(Appointment a, (int Before, int Grace) times) => new(
        a.Id, a.Code, a.SpecialtyId, SpecialtyNameOf(a), a.Date, a.Session, sessionTime.LabelWithTime(a.Session),
        a.Status, a.Status == AppointmentStatus.Booked ? a.QrToken : null, a.CreatedAt, a.CheckedInAt,
        a.Visit?.Id, a.Visit?.QueueNumber, a.Visit?.Doctor.FullName, a.Visit?.Status,
        a.BookingNo, a.ExpectedAt, a.ExpectedAt.AddMinutes(-times.Before), a.ExpectedAt.AddMinutes(times.Grace), a.SymptomNote, a.Source);
}
