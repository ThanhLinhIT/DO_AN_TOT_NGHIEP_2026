using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// BS-02 + QT-02 (chuyển hàng đợi): mọi thao tác đổi trạng thái lượt khám trong hàng đợi.
/// Quy tắc: BR-05 (cân bằng tải), BR-07, BR-08, BR-09, BR-12. Mỗi thao tác: đổi trạng thái → SaveChanges →
/// đẩy realtime (QueueChanged cho bác sĩ, VisitChanged + thông báo cho bệnh nhân) → xét "sắp đến lượt".
/// </summary>
public class QueueService(ClinicDbContext db, IClock clock, SessionTime sessionTime, SettingsService settings, NotificationService notify)
{
    // =====================================================================
    // Snapshot hàng đợi
    // =====================================================================

    /// <summary>Hàng đợi của một bác sĩ trong buổi. Không truyền buổi → buổi hiện tại (hoặc buổi gần nhất có lượt khám hôm nay).</summary>
    public async Task<DoctorQueueDto> Snapshot(int doctorId, DateOnly? date = null, Session? session = null)
    {
        var doctor = await db.Doctors.Include(d => d.Specialty).FirstOrDefaultAsync(d => d.Id == doctorId) ?? throw AppException.NotFound("bác sĩ");
        var day = date ?? clock.Today;
        var ses = session ?? sessionTime.CurrentSession() ?? await LatestSessionWithVisits(doctorId, day);

        var visits = ses == null ? [] : await db.Visits.WithDetails()
            .Where(v => v.DoctorId == doctorId && v.Date == day && v.Session == ses).InQueueOrder().ToListAsync();
        var onLeave = ses != null && await db.Shifts.AnyAsync(s => s.DoctorId == doctorId && s.Date == day && s.Session == ses && s.IsOnLeave);
        var today = clock.Today;
        var ended = ses is { } se && sessionTime.HasEnded(day, se);
        var peersWaiting = ses == null ? 0 : await db.Visits.CountAsync(v => v.Date == day && v.Session == ses && v.Status == VisitStatus.Waiting
            && v.DoctorId != doctorId && v.Doctor.SpecialtyId == doctor.SpecialtyId && !v.ReturnedFromCls);

        return new DoctorQueueDto(
            doctor.Id, doctor.Code, doctor.FullName, doctor.Specialty.Name, day, ses, onLeave,
            visits.Where(v => v.Status == VisitStatus.Examining).Select(v => VisitMapper.ToItem(v, today)).FirstOrDefault(),
            visits.Where(v => v.Status == VisitStatus.Called).Select(v => VisitMapper.ToItem(v, today)).FirstOrDefault(),
            visits.Where(v => v.Status == VisitStatus.Waiting).Select(v => VisitMapper.ToItem(v, today)).ToList(),
            visits.Where(v => v.Status == VisitStatus.WaitingCls).OrderBy(v => v.ClsOrderedAt).Select(v => VisitMapper.ToItem(v, today)).ToList(),
            visits.Where(v => v.Status is VisitStatus.Done or VisitStatus.Skipped).OrderByDescending(v => v.CompletedAt ?? v.QueuedAt).Select(v => VisitMapper.ToItem(v, today)).ToList(),
            await settings.NearTurnThreshold(), await settings.AbsentLimit(), doctor.Room, ended, peersWaiting);
    }

    private async Task<Session?> LatestSessionWithVisits(int doctorId, DateOnly day)
        => await db.Visits.Where(v => v.DoctorId == doctorId && v.Date == day).OrderByDescending(v => v.Session).Select(v => (Session?)v.Session).FirstOrDefaultAsync();

    /// <summary>
    /// BR-05: trong các bác sĩ đang trực (không nghỉ đột xuất) của chuyên khoa, chọn bác sĩ mà người mới dự kiến được khám sớm nhất:
    /// <c>giờ bác sĩ rảnh + số người đang chờ × thời gian khám TB</c>. Giờ bác sĩ rảnh: không có ai → bây giờ; đã gọi (chưa vào phòng)
    /// → bây giờ + thời gian khám TB; đang khám → giờ bắt đầu khám + thời gian khám TB (không sớm hơn bây giờ).
    /// Bằng nhau → ít người chờ hơn → bác sĩ đang rảnh → mã nhỏ hơn. Nhờ đó hai bác sĩ cùng có một người đang khám thì người mới
    /// vào bác sĩ sắp khám xong, không vào bác sĩ vừa bắt đầu khám. Cùng cách tính với giờ dự kiến vào khám (<see cref="WaitingEstimates"/>).
    /// Phải gọi bên trong transaction Serializable để hai lần check-in đồng thời không cùng chọn một bác sĩ vì đọc số liệu cũ.
    /// </summary>
    public async Task<(Doctor doctor, string reason)?> PickLeastLoadedDoctor(int specialtyId, DateOnly date, Session session, int? excludeDoctorId = null)
    {
        // Một truy vấn: bác sĩ đang trực kèm số người chờ và lượt đang phục vụ (subquery theo IX_Visits_Queue)
        var rows = await db.Shifts
            .Where(s => s.Date == date && s.Session == session && !s.IsOnLeave && s.Doctor.IsActive && s.Doctor.SpecialtyId == specialtyId && s.DoctorId != excludeDoctorId)
            .Select(s => new
            {
                s.Doctor,
                Waiting = db.Visits.Count(v => v.DoctorId == s.DoctorId && v.Date == date && v.Session == session && v.Status == VisitStatus.Waiting),
                Serving = db.Visits.Where(v => v.DoctorId == s.DoctorId && v.Date == date && v.Session == session
                                               && (v.Status == VisitStatus.Called || v.Status == VisitStatus.Examining))
                    .Select(v => new { v.Status, v.StartedAt }).FirstOrDefault(),
            })
            .ToListAsync();
        if (rows.Count == 0) return null;

        var avg = await settings.AvgExamMinutes();
        var now = clock.Now;
        var options = rows.Select(x =>
        {
            var free = x.Serving == null ? now
                : x.Serving.Status == VisitStatus.Called || x.Serving.StartedAt is not { } started ? now.AddMinutes(avg)
                : started.AddMinutes(avg) > now ? started.AddMinutes(avg) : now;
            return (x.Doctor, x.Waiting, Busy: x.Serving != null, Start: free.AddMinutes(x.Waiting * avg));
        }).OrderBy(x => x.Start).ThenBy(x => x.Waiting).ThenBy(x => x.Busy).ThenBy(x => x.Doctor.Id).ToList();
        var picked = options[0];
        var state = picked.Busy ? $"đang khám, {picked.Waiting} người chờ" : $"đang rảnh, {picked.Waiting} người chờ";
        var reason = options.Count > 1
            ? $"BS {picked.Doctor.Code} dự kiến khám được sớm nhất (~{picked.Start:HH:mm}; {state})."
            : $"BS {picked.Doctor.Code} là bác sĩ duy nhất đang trực ({state}).";
        return (picked.Doctor, reason);
    }

    /// <summary>
    /// Mốc ưu tiên "cuối hàng" (BR-08 vắng mặt, quay lại sau CLS): sau mọi người đang chờ — kể cả người đến sớm đang giữ
    /// chỗ ở giờ dự kiến phía sau thời điểm hiện tại. Người check-in sau vẫn xếp theo mốc của họ.
    /// </summary>
    private async Task<DateTime> EndOfQueue(Visit v)
    {
        var last = await db.Visits
            .Where(x => x.DoctorId == v.DoctorId && x.Date == v.Date && x.Session == v.Session && x.Status == VisitStatus.Waiting && x.Id != v.Id)
            .MaxAsync(x => (DateTime?)x.QueuedAt);
        var now = clock.Now;
        return last is { } l && l >= now ? l.AddSeconds(1) : now;
    }

    // =====================================================================
    // Sau mỗi thay đổi: đẩy realtime + xét "sắp đến lượt"
    // =====================================================================

    /// <summary>
    /// FR-BN-11: khi số người phía trước ≤ ngưỡng, gửi "Sắp đến lượt" đúng một lần cho mỗi lượt khám.
    /// Số người phía trước = số lượt "Đang chờ" đứng trước + 1 nếu đang có lượt "Đã gọi" (chưa vào phòng).
    /// </summary>
    public async Task AfterQueueChanged(int doctorId, DateOnly date, Session session)
    {
        await notify.PushQueueChanged(doctorId);
        // Tiến độ chuyên khoa đổi → người đã đặt lịch chưa đến cập nhật "đang gọi tới số", "còn bao nhiêu người"
        var specialtyId = await db.Doctors.Where(d => d.Id == doctorId).Select(d => d.SpecialtyId).FirstAsync();
        await notify.PushBookingQueueChanged(specialtyId, date, session);
        // Bác sĩ cùng khoa có thể nhận người từ hàng này khi hàng của họ trống (BR-05b) → cập nhật số người chờ của khoa
        var peers = await db.Shifts.Where(s => s.Date == date && s.Session == session && s.Doctor.SpecialtyId == specialtyId && s.DoctorId != doctorId)
            .Select(s => s.DoctorId).ToListAsync();
        foreach (var peer in peers) await notify.PushQueueChanged(peer);

        var threshold = await settings.NearTurnThreshold();
        var visits = await db.Visits.Include(v => v.Doctor)
            .Where(v => v.DoctorId == doctorId && v.Date == date && v.Session == session && (v.Status == VisitStatus.Waiting || v.Status == VisitStatus.Called))
            .InQueueOrder().ToListAsync();
        var calledAhead = visits.Any(v => v.Status == VisitStatus.Called) ? 1 : 0;
        var waiting = visits.Where(v => v.Status == VisitStatus.Waiting).ToList();

        // Đánh dấu "đã báo sắp đến lượt" cho cả nhóm trong một lần ghi, trước khi gửi — lỗi giữa chừng không gửi trùng
        var nearTurn = waiting
            .Select((v, i) => (Visit: v, Ahead: i + calledAhead))
            .Where(x => x.Ahead <= threshold && !x.Visit.NearTurnNotified)
            .ToList();
        foreach (var (v, _) in nearTurn) v.NearTurnNotified = true;
        if (nearTurn.Count > 0) await db.SaveChangesAsync();

        // Mọi lượt đang chờ đều được báo vị trí mới
        foreach (var v in waiting) await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        foreach (var (v, ahead) in nearTurn)
        {
            await notify.Send(v.PatientId, NotificationType.NearTurn, "Sắp đến lượt khám của bạn",
                ahead == 0 ? $"Bạn là người tiếp theo — vui lòng có mặt tại phòng khám của BS. {v.Doctor.FullName}."
                           : $"Còn {ahead} người phía trước — vui lòng có mặt tại khu khám của BS. {v.Doctor.FullName}.", v.Id);
        }
    }

    // =====================================================================
    // BS-02: gọi / xác nhận / vắng mặt
    // =====================================================================

    /// <summary>Gọi bệnh nhân tiếp theo (BR-09: chỉ khi không có lượt Đã gọi/Đang khám).</summary>
    public async Task<DoctorQueueDto> CallNext(int doctorId)
    {
        var (date, session) = await ServingSlot(doctorId);
        var called = await Tx.Serializable(db, async () =>
        {
            // Chỉ xét buổi hiện tại — lượt bỏ dở của buổi trước (không ai đóng) không được chặn hàng đợi hôm nay
            if (await db.Visits.AnyAsync(x => x.DoctorId == doctorId && x.Date == date && x.Session == session
                    && (x.Status == VisitStatus.Called || x.Status == VisitStatus.Examining)))
                throw new AppException(ErrorCode.AlreadyCalling, "Đang có bệnh nhân đã gọi hoặc đang khám — hãy xử lý xong trước khi gọi tiếp");
            var next = await db.Visits.Include(x => x.Doctor).ThenInclude(d => d.Specialty)
                .Where(x => x.DoctorId == doctorId && x.Date == date && x.Session == session && x.Status == VisitStatus.Waiting)
                .InQueueOrder().FirstOrDefaultAsync();
            int? takenFrom = null;
            if (next == null)
            {
                // BR-05b: hàng của mình trống → nhận người đứng đầu (theo cùng thứ tự BR-06) trong hàng của các bác sĩ cùng khoa
                // đang trực, để không có cảnh bác sĩ ngồi không trong khi bác sĩ bên cạnh còn người chờ.
                // Không nhận người quay lại sau cận lâm sàng: kết quả phải do bác sĩ đã chỉ định đọc và kết luận.
                var me = await db.Doctors.FirstAsync(d => d.Id == doctorId);
                next = await db.Visits.Include(x => x.Doctor).ThenInclude(d => d.Specialty)
                    .Where(x => x.Date == date && x.Session == session && x.Status == VisitStatus.Waiting && x.DoctorId != doctorId
                                && x.Doctor.SpecialtyId == me.SpecialtyId && !x.ReturnedFromCls)
                    .InQueueOrder().FirstOrDefaultAsync()
                    ?? throw new AppException(ErrorCode.InvalidState, "Hàng đợi trống, không có bệnh nhân để gọi");
                takenFrom = next.DoctorId;
                next.DoctorId = doctorId;
                next.Doctor = me;
            }
            next.Status = VisitStatus.Called;
            next.CalledAt = clock.Now;
            await db.SaveChangesAsync();
            return (Visit: next, TakenFrom: takenFrom);
        });
        var (v, takenFrom) = called;
        if (takenFrom is { } fromId) await db.Entry(v).Reference(x => x.Doctor).LoadAsync();

        await notify.Send(v.PatientId, NotificationType.Called, "Đến lượt bạn, mời vào phòng khám",
            (takenFrom != null ? "Bác sĩ khác cùng khoa đang rảnh nên mời bạn khám sớm hơn. " : "")
            + $"Số {VisitMapper.No(v.QueueNumber)} · BS. {v.Doctor.FullName}{(v.Doctor.Room is { } r ? " · " + r : "")}. Vui lòng vào phòng khám ngay.", v.Id);
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        await notify.PushCallAnnounced(v, recall: false);
        await AfterQueueChanged(doctorId, date, session);
        if (takenFrom is { } from) await AfterQueueChanged(from, date, session);
        return await Snapshot(doctorId, date, session);
    }

    /// <summary>
    /// Gọi lại người đã gọi mà chưa vào phòng: màn hình sảnh chờ đọc loa lần nữa, app nhận lại thông báo "Đến lượt".
    /// Không đổi trạng thái / thứ tự; chưa tính vắng mặt (bác sĩ bấm "Vắng mặt" riêng).
    /// </summary>
    public async Task<DoctorQueueDto> Recall(int doctorId, int visitId)
    {
        var v = await LoadOwn(doctorId, visitId);
        Require(v, VisitStatus.Called, "Chỉ gọi lại được bệnh nhân đang ở trạng thái Đã gọi");
        await notify.Send(v.PatientId, NotificationType.Called, "Mời bạn vào phòng khám",
            $"Số {VisitMapper.No(v.QueueNumber)} được gọi lại · BS. {v.Doctor.FullName}{(v.Doctor.Room is { } r ? " · " + r : "")}. Vui lòng vào phòng khám ngay.", v.Id);
        await notify.PushCallAnnounced(v, recall: true);
        return await Snapshot(doctorId, v.Date, v.Session);
    }

    // =====================================================================
    // Màn hình gọi số ở sảnh chờ
    // =====================================================================

    /// <summary>
    /// Bảng gọi số của buổi hiện tại: mỗi bác sĩ đang trực một ô (số đang gọi / đang khám, vài số tiếp theo, số người chờ)
    /// và các lần gọi gần nhất; kèm danh sách chờ cho màn hình cửa phòng. Họ tên người bệnh chỉ hiện dạng rút gọn (MaskName).
    /// </summary>
    public async Task<DisplayBoardDto> DisplayBoard(int nextCount = 3, int recentCount = 6, int queueCount = 10)
    {
        var day = clock.Today;
        var ses = sessionTime.CurrentSession() ?? await db.Visits.Where(v => v.Date == day
                && (v.Status == VisitStatus.Waiting || v.Status == VisitStatus.Called || v.Status == VisitStatus.Examining))
            .OrderByDescending(v => v.Session).Select(v => (Session?)v.Session).FirstOrDefaultAsync();
        if (ses is not { } session) return new DisplayBoardDto(day, null, [], []);

        var doctors = await db.Doctors.Include(d => d.Specialty)
            .Where(d => d.IsActive && d.Shifts.Any(s => s.Date == day && s.Session == session && !s.IsOnLeave))
            .OrderBy(d => d.Specialty.Name).ThenBy(d => d.Room).ThenBy(d => d.Id).ToListAsync();
        var visits = await db.Visits.Include(v => v.Patient).Where(v => v.Date == day && v.Session == session
                && (v.Status == VisitStatus.Waiting || v.Status == VisitStatus.Called || v.Status == VisitStatus.Examining))
            .InQueueOrder().ToListAsync();

        var rooms = doctors.Select(d =>
        {
            var mine = visits.Where(v => v.DoctorId == d.Id).ToList();
            var current = mine.FirstOrDefault(v => v.Status == VisitStatus.Called) ?? mine.FirstOrDefault(v => v.Status == VisitStatus.Examining);
            var waiting = mine.Where(v => v.Status == VisitStatus.Waiting).ToList();
            return new DisplayRoomDto(d.Id, d.FullName, d.Specialty.Name, d.Room,
                current?.QueueNumber, current?.Status, current?.CalledAt,
                waiting.Take(nextCount).Select(v => v.QueueNumber).ToList(), waiting.Count,
                current is null ? null : MaskName(current.Patient.FullName),
                waiting.Take(queueCount).Select(v => new DisplayQueueItemDto(v.QueueNumber, MaskName(v.Patient.FullName))).ToList());
        }).ToList();

        var recent = await db.Visits.Where(v => v.Date == day && v.Session == session && v.CalledAt != null)
            .OrderByDescending(v => v.CalledAt).Take(recentCount)
            .Select(v => new DisplayCallDto(v.Id, v.QueueNumber, v.DoctorId, v.Doctor.FullName, v.Doctor.Room, v.CalledAt!.Value))
            .ToListAsync();
        return new DisplayBoardDto(day, session, rooms, recent);
    }

    /// <summary>
    /// Rút gọn họ tên cho màn hình công khai: giữ họ và tên gọi, tên đệm viết tắt.
    /// "Nguyễn Thị Thanh Thủy" → "Nguyễn T. T. Thủy"; "Trần Văn Hải" → "Trần V. Hải"; tên hai chữ giữ nguyên.
    /// </summary>
    public static string MaskName(string fullName)
    {
        var w = fullName.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (w.Length <= 2) return string.Join(' ', w);
        return string.Join(' ', new[] { w[0] }.Concat(w[1..^1].Select(x => x[..1].ToUpperInvariant() + ".")).Append(w[^1]));
    }

    /// <summary>BR-07: xác nhận bệnh nhân có mặt trong phòng: Đã gọi → Đang khám.</summary>
    public async Task<DoctorQueueDto> ConfirmArrived(int doctorId, int visitId)
    {
        var v = await LoadOwn(doctorId, visitId);
        Require(v, VisitStatus.Called, "Chỉ xác nhận vào khám được với bệnh nhân đang ở trạng thái Đã gọi");
        v.Status = VisitStatus.Examining;
        v.StartedAt = clock.Now;
        await db.SaveChangesAsync();
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        await AfterQueueChanged(doctorId, v.Date, v.Session);
        return await Snapshot(doctorId, v.Date, v.Session);
    }

    /// <summary>BR-08: không có mặt lần 1 → cuối hàng đợi; lần thứ AbsentLimit → Bỏ lượt.</summary>
    public async Task<DoctorQueueDto> MarkAbsent(int doctorId, int visitId)
    {
        var v = await LoadOwn(doctorId, visitId);
        Require(v, VisitStatus.Called, "Chỉ đánh dấu vắng mặt được với bệnh nhân đang ở trạng thái Đã gọi");
        var limit = await settings.AbsentLimit();
        v.AbsentCount++;
        v.CalledAt = null;
        if (v.AbsentCount >= limit)
        {
            v.Status = VisitStatus.Skipped;
            v.CompletedAt = clock.Now;
            await db.SaveChangesAsync();
            await notify.Send(v.PatientId, NotificationType.Skipped, "Lượt khám của bạn đã bị bỏ",
                $"Bạn vắng mặt {v.AbsentCount} lần trong buổi nên lượt khám số {VisitMapper.No(v.QueueNumber)} không được gọi lại. Vui lòng liên hệ quầy tiếp nhận.", v.Id);
        }
        else
        {
            v.Status = VisitStatus.Waiting;
            v.QueuedAt = await EndOfQueue(v);  // xuống cuối hàng đợi
            v.NearTurnNotified = false;        // sẽ được báo lại khi sắp đến lượt
            await db.SaveChangesAsync();
            await notify.Send(v.PatientId, NotificationType.Absent, $"Bạn đã vắng mặt lần {v.AbsentCount}",
                $"Lượt khám số {VisitMapper.No(v.QueueNumber)} quay về cuối hàng đợi. Vắng mặt lần nữa sẽ bị bỏ lượt.", v.Id);
        }
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        await AfterQueueChanged(doctorId, v.Date, v.Session);
        return await Snapshot(doctorId, v.Date, v.Session);
    }

    // =====================================================================
    // Luồng CLS: chỉ định → chờ kết quả → quay lại hàng đợi
    // =====================================================================

    /// <summary>Đang khám → Chờ kết quả CLS: lưu chỉ định, sinh số phiếu, bệnh nhân rời hàng đợi để đi làm CLS.</summary>
    public async Task<DoctorQueueDto> OrderCls(int doctorId, int visitId, List<ClsOrderRequest> orders)
    {
        var v = await LoadOwn(doctorId, visitId);
        Require(v, VisitStatus.Examining, "Chỉ chỉ định CLS khi bệnh nhân đang khám");
        if (v.ReturnedFromCls) throw new AppException(ErrorCode.InvalidState, "Bệnh nhân đã đi làm CLS và quay lại — hãy nhập kết luận để hoàn tất");
        if (orders.Count == 0) throw new AppException(ErrorCode.Validation, "Chọn ít nhất một dịch vụ cận lâm sàng");

        var ids = orders.Select(o => o.ClsServiceId).Distinct().ToList();
        var services = await db.ClsServices.Where(s => ids.Contains(s.Id) && s.IsActive).ToListAsync();
        if (services.Count != ids.Count) throw AppException.NotFound("dịch vụ CLS");

        foreach (var o in orders.DistinctBy(o => o.ClsServiceId))
            db.ClsOrders.Add(new ClsOrder { VisitId = v.Id, ClsServiceId = o.ClsServiceId, Note = o.Note, OrderedAt = clock.Now });
        v.Status = VisitStatus.WaitingCls;
        v.ClsSlipNo ??= $"PCD{v.Date:yyMMdd}-{v.QueueNumber:D3}";
        v.ClsOrderedAt = clock.Now;
        await db.SaveChangesAsync();

        var names = string.Join(", ", services.Select(s => s.Name));
        await notify.Send(v.PatientId, NotificationType.ClsOrdered, "Bạn có chỉ định cận lâm sàng",
            $"{names}. Đến nơi thực hiện ghi trên app và đưa mã QR cho kỹ thuật viên. Khi đủ kết quả, hệ thống tự đưa bạn về hàng đợi của bác sĩ.", v.Id);
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        foreach (var group in services.Select(s => s.Group).Distinct()) await notify.PushClsQueueChanged(group);
        await AfterQueueChanged(doctorId, v.Date, v.Session);
        return await Snapshot(doctorId, v.Date, v.Session);
    }

    /// <summary>
    /// Đủ kết quả CLS → đưa người bệnh vào hàng đợi khám lần 2 (cuối hàng). Chỉ đổi trạng thái, chưa lưu, để gộp vào
    /// transaction của nơi gọi (KTV trả kết quả cuối cùng); sau khi lưu gọi <see cref="AfterReturnedFromCls"/>.
    /// Trả về null khi hôm nay không còn bác sĩ nào của chuyên khoa trực để khám lần 2 — lượt khám giữ "Chờ KQ CLS"
    /// và được đóng cuối ngày (<see cref="ClsLabService.CloseUnfinishedVisits"/>).
    /// </summary>
    public async Task<ClsReturn?> MarkReturnedFromCls(Visit v)
    {
        Require(v, VisitStatus.WaitingCls, "Lượt khám không ở trạng thái Chờ kết quả CLS");
        var target = await ReturnTarget(v);
        if (target is not { } t) return null;
        return await PutBackInQueue(v, t.Doctor, t.Session);
    }

    /// <summary>
    /// Hàng đợi khám lần 2: buổi đang diễn ra hôm nay (kết quả về khi đã sang buổi sau thì sang hàng đợi buổi sau;
    /// giờ nghỉ / sau giờ thì giữ buổi chỉ định để bác sĩ khám nốt). Ưu tiên bác sĩ chỉ định nếu đang trực buổi đó,
    /// không thì bác sĩ cùng chuyên khoa ít người chờ nhất (BR-05). Ngày đã qua → không còn hàng đợi để quay lại.
    /// </summary>
    private async Task<(Doctor Doctor, Session Session)?> ReturnTarget(Visit v)
    {
        if (v.Date != clock.Today) return null;
        var session = sessionTime.CurrentSession() is { } now && now > v.Session ? now : v.Session;
        if (await IsOnDuty(v.DoctorId, v.Date, session)) return (v.Doctor, session);
        var other = await PickLeastLoadedDoctor(v.Doctor.SpecialtyId, v.Date, session, excludeDoctorId: v.DoctorId);
        return other is { } o ? (o.doctor, session) : null;
    }

    private Task<bool> IsOnDuty(int doctorId, DateOnly date, Session session)
        => db.Shifts.AnyAsync(s => s.DoctorId == doctorId && s.Date == date && s.Session == session && !s.IsOnLeave);

    private async Task<ClsReturn> PutBackInQueue(Visit v, Doctor doctor, Session session)
    {
        var from = new ClsReturn(v.DoctorId);
        v.Doctor = doctor;
        v.Session = session;
        v.Status = VisitStatus.Waiting;
        v.ReturnedFromCls = true;
        v.QueuedAt = await EndOfQueue(v);
        v.NearTurnNotified = false;
        return from;
    }

    /// <summary>Sau khi lượt khám đã quay lại hàng đợi: báo app bệnh nhân + cập nhật hàng đợi bác sĩ (cả bác sĩ chỉ định nếu đã đổi).</summary>
    public async Task AfterReturnedFromCls(Visit v, ClsReturn ret)
    {
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        await AfterQueueChanged(v.DoctorId, v.Date, v.Session);
        if (ret.FromDoctorId != v.DoctorId) await notify.PushQueueChanged(ret.FromDoctorId);
    }

    /// <summary>
    /// Dự phòng của bác sĩ: đưa người bệnh về hàng đợi của mình (buổi đang khám) trước khi KTV trả đủ kết quả, ví dụ người bệnh
    /// quay lại phòng khám hỏi. Bình thường hệ thống tự đưa về khi chỉ định cuối cùng có kết quả (<see cref="ClsLabService"/>).
    /// </summary>
    public async Task<DoctorQueueDto> ReturnFromClsByDoctor(int doctorId, int visitId)
    {
        var v = await LoadOwn(doctorId, visitId);
        Require(v, VisitStatus.WaitingCls, "Lượt khám không ở trạng thái Chờ kết quả CLS");
        var (_, session) = await ServingSlot(doctorId);
        var ret = await PutBackInQueue(v, v.Doctor, session);
        await db.SaveChangesAsync();
        await AfterReturnedFromCls(v, ret);
        return await Snapshot(doctorId, v.Date, v.Session);
    }

    // =====================================================================
    // QT-02: bác sĩ nghỉ đột xuất & chuyển hàng đợi (PRD 6.6, BR-12)
    // =====================================================================

    /// <summary>Hàng đợi tất cả bác sĩ của một chuyên khoa trong buổi (màn Chuyển hàng đợi).</summary>
    public async Task<List<AdminQueueDto>> QueuesBySpecialty(int specialtyId, DateOnly date, Session session)
    {
        var doctors = await db.Doctors.Where(d => d.SpecialtyId == specialtyId && d.IsActive).OrderBy(d => d.Id).ToListAsync();
        var shifts = await db.Shifts.Where(s => s.Date == date && s.Session == session && s.Doctor.SpecialtyId == specialtyId).ToListAsync();
        var visits = await db.Visits.WithDetails().Where(v => v.Date == date && v.Session == session && v.Doctor.SpecialtyId == specialtyId).InQueueOrder().ToListAsync();
        var today = clock.Today;
        return doctors.Select(d =>
        {
            var shift = shifts.FirstOrDefault(s => s.DoctorId == d.Id);
            var mine = visits.Where(v => v.DoctorId == d.Id).ToList();
            return new AdminQueueDto(d.Id, d.Code, d.FullName, shift?.IsOnLeave ?? false, shift != null,
                mine.Where(v => v.Status == VisitStatus.Waiting).Select(v => VisitMapper.ToItem(v, today)).ToList(),
                mine.Count(v => v.Status is VisitStatus.Called or VisitStatus.Examining),
                mine.Count(v => v.Status == VisitStatus.WaitingCls),
                mine.Count(v => v.Status == VisitStatus.Done));
        }).Where(q => q.OnDuty || q.Waiting.Count > 0 || q.ClsCount > 0).ToList();
    }

    /// <summary>Đánh dấu bác sĩ nghỉ (hoặc trở lại) trong phần còn lại của buổi. Nghỉ = không nhận thêm bệnh nhân khi check-in.</summary>
    public async Task SetOnLeave(int doctorId, DateOnly date, Session session, bool onLeave)
    {
        var shift = await db.Shifts.FirstOrDefaultAsync(s => s.DoctorId == doctorId && s.Date == date && s.Session == session)
            ?? throw AppException.NotFound("lịch trực của bác sĩ trong buổi này");
        shift.IsOnLeave = onLeave;
        await db.SaveChangesAsync();
        await notify.PushQueueChanged(doctorId);
    }

    /// <summary>
    /// BR-12: chuyển toàn bộ lượt "Đang chờ" và "Chờ KQ CLS" của bác sĩ nghỉ sang các bác sĩ cùng chuyên khoa còn trực, theo cân bằng tải (BR-05),
    /// giữ nguyên QueuedAt (mốc ưu tiên gốc) nên tự trộn đúng thứ tự. Toàn bộ trong một transaction: lỗi giữa chừng → rollback hết.
    /// Bệnh nhân giữ nguyên số đặt lịch (BR-06: số duy nhất trong chuyên khoa-buổi nên không trùng ở bác sĩ nhận).
    /// </summary>
    public async Task<TransferResult> Transfer(int fromDoctorId, DateOnly date, Session session)
    {
        var from = await db.Doctors.FindAsync(fromDoctorId) ?? throw AppException.NotFound("bác sĩ");
        var result = await Tx.Serializable(db, async () =>
        {
            var shift = await db.Shifts.FirstOrDefaultAsync(s => s.DoctorId == fromDoctorId && s.Date == date && s.Session == session)
                ?? throw AppException.NotFound("lịch trực của bác sĩ trong buổi này");
            shift.IsOnLeave = true;

            // Người đang làm CLS cũng chuyển theo: có kết quả thì khám lần 2 với bác sĩ nhận, không quay về bác sĩ đã nghỉ
            var moving = await db.Visits.Include(v => v.Patient)
                .Where(v => v.DoctorId == fromDoctorId && v.Date == date && v.Session == session
                            && (v.Status == VisitStatus.Waiting || v.Status == VisitStatus.WaitingCls))
                .InQueueOrder().ToListAsync();
            var moves = new List<TransferMove>();
            if (moving.Count > 0)
            {
                // Không còn bác sĩ cùng khoa trực → cảnh báo, không tự chuyển (PRD 6.6)
                var probe = await PickLeastLoadedDoctor(from.SpecialtyId, date, session, excludeDoctorId: fromDoctorId)
                    ?? throw new AppException(ErrorCode.NoReceiverDoctor, "Không còn bác sĩ nào cùng chuyên khoa đang trực buổi này. Hệ thống không tự chuyển — phòng khám xử lý trực tiếp với bệnh nhân.");

                foreach (var v in moving)
                {
                    var (to, _) = (await PickLeastLoadedDoctor(from.SpecialtyId, date, session, excludeDoctorId: fromDoctorId))!.Value;
                    v.DoctorId = to.Id;
                    v.NearTurnNotified = false;
                    await db.SaveChangesAsync(); // để lần đếm tiếp theo thấy tải mới
                    moves.Add(new TransferMove(v.Id, v.QueueNumber, v.Patient.FullName, to.Id, to.FullName));
                }
            }
            await db.SaveChangesAsync();
            return new TransferResult(fromDoctorId, moves.Count, moves);
        });

        // Sau commit: báo cho bệnh nhân + các bác sĩ liên quan
        foreach (var m in result.Moves)
        {
            var v = await db.Visits.AsNoTracking().FirstAsync(x => x.Id == m.VisitId);
            await notify.Send(v.PatientId, NotificationType.QueueTransferred, "Bạn được chuyển sang bác sĩ khác",
                $"BS. {from.FullName} nghỉ đột xuất. Bạn được chuyển sang BS. {m.ToDoctorName}, vẫn giữ số {VisitMapper.No(m.QueueNumber)} và thứ tự ưu tiên.", v.Id);
            await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        }
        await notify.PushQueueChanged(fromDoctorId);
        foreach (var toId in result.Moves.Select(m => m.ToDoctorId).Distinct())
            await AfterQueueChanged(toId, date, session);
        return result;
    }

    // =====================================================================
    // Helpers
    // =====================================================================

    /// <summary>
    /// Buổi bác sĩ đang phục vụ: buổi hiện tại; hết giờ buổi mà hàng đợi hôm nay của bác sĩ vẫn còn người đã check-in
    /// (đang chờ / đã gọi / đang khám) thì khám nốt buổi đó — quầy đã ngừng check-in nên không ai vào thêm.
    /// Không còn ai → lỗi "Ngoài giờ khám".
    /// </summary>
    public async Task<(DateOnly date, Session session)> ServingSlot(int doctorId)
    {
        var today = clock.Today;
        if (sessionTime.CurrentSession() is { } s) return (today, s);
        var open = await db.Visits
            .Where(v => v.DoctorId == doctorId && v.Date == today
                        && (v.Status == VisitStatus.Waiting || v.Status == VisitStatus.Called || v.Status == VisitStatus.Examining))
            .OrderByDescending(v => v.Session).Select(v => (Session?)v.Session).FirstOrDefaultAsync();
        if (open is { } o && sessionTime.HasEnded(today, o)) return (today, o);
        var m = sessionTime.Window(Session.Morning);
        var a = sessionTime.Window(Session.Afternoon);
        throw new AppException(ErrorCode.InvalidState,
            $"Ngoài giờ khám (sáng {m.Start:HH:mm}–{m.End:HH:mm}, chiều {a.Start:HH:mm}–{a.End:HH:mm}) và không còn bệnh nhân chờ trong buổi vừa qua");
    }

    /// <summary>
    /// Với từng lượt đang chờ trong buổi (visitId → kết quả): số người phía trước và giờ dự kiến vào khám, tính trong hàng
    /// của bác sĩ được phân — như app bệnh nhân và phiếu check-in hiển thị. Lượt không còn chờ không có trong kết quả.
    /// <list type="bullet">
    /// <item>Số người phía trước = số "Đang chờ" đứng trước + 1 nếu bác sĩ đang có người "Đã gọi" (chưa vào phòng).</item>
    /// <item>Giờ dự kiến vào khám = lúc bác sĩ rảnh + số người chờ đứng trước × thời gian khám TB. Bác sĩ rảnh lúc: đang khám
    /// → giờ bắt đầu khám + thời gian khám TB (không sớm hơn bây giờ); đã gọi → bây giờ + thời gian khám TB; không ai → bây giờ.</item>
    /// </list>
    /// Ba truy vấn cho cả buổi, dùng được cho danh sách dài; <paramref name="doctorId"/> giới hạn trong một bác sĩ.
    /// </summary>
    public async Task<Dictionary<int, WaitingEstimate>> WaitingEstimates(DateOnly date, Session session, int? doctorId = null)
    {
        var inSession = db.Visits.Where(x => x.Date == date && x.Session == session && (doctorId == null || x.DoctorId == doctorId));
        var waiting = await inSession.Where(x => x.Status == VisitStatus.Waiting)
            .InQueueOrder().Select(x => new { x.Id, x.DoctorId }).ToListAsync();
        var serving = await inSession.Where(x => x.Status == VisitStatus.Called || x.Status == VisitStatus.Examining)
            .Select(x => new { x.DoctorId, x.Status, x.StartedAt }).ToListAsync();
        var avg = await settings.AvgExamMinutes();
        var now = clock.Now;

        DateTime FreeAt(int doctor)
        {
            var cur = serving.FirstOrDefault(x => x.DoctorId == doctor);
            if (cur == null) return now;
            if (cur.Status == VisitStatus.Called || cur.StartedAt is not { } started) return now.AddMinutes(avg);
            var end = started.AddMinutes(avg);
            return end > now ? end : now;
        }

        // GroupBy giữ nguyên thứ tự hàng đợi trong từng nhóm → vị trí trong nhóm = số người chờ phía trước
        return waiting.GroupBy(x => x.DoctorId).SelectMany(g =>
        {
            var calling = serving.Any(x => x.DoctorId == g.Key && x.Status == VisitStatus.Called) ? 1 : 0;
            var free = FreeAt(g.Key);
            return g.Select((x, index) => (x.Id, Est: new WaitingEstimate(index + calling, free.AddMinutes(index * avg))));
        }).ToDictionary(x => x.Id, x => x.Est);
    }

    // =====================================================================
    // Đối tượng ưu tiên (Luật Khám bệnh, chữa bệnh) — lễ tân đánh dấu sau check-in
    // =====================================================================

    /// <summary>
    /// Đánh dấu (hoặc bỏ) ưu tiên cho lượt đang chờ: xếp trước mọi người không ưu tiên của bác sĩ đó.
    /// Chỉ áp dụng khi lượt còn "Đang chờ" (đã gọi / đang khám thì không còn ý nghĩa).
    /// </summary>
    public async Task<Visit> SetPriority(int visitId, string? reason)
    {
        var v = await db.Visits.Include(x => x.Doctor).FirstOrDefaultAsync(x => x.Id == visitId) ?? throw AppException.NotFound("lượt khám");
        if (v.Date != clock.Today || v.Status != VisitStatus.Waiting)
            throw new AppException(ErrorCode.PriorityInvalid, "Chỉ đánh dấu ưu tiên được cho bệnh nhân đang chờ khám trong hôm nay");
        var r = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
        v.IsPriority = r != null;
        v.PriorityReason = r;
        await db.SaveChangesAsync();
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        await AfterQueueChanged(v.DoctorId, v.Date, v.Session);
        return v;
    }

    /// <summary>Lượt khám thuộc đúng bác sĩ đang đăng nhập (FR-BS-02: bác sĩ A không thao tác được hàng đợi bác sĩ B).</summary>
    public async Task<Visit> LoadOwn(int doctorId, int visitId)
        => await db.Visits.Include(v => v.Doctor).ThenInclude(d => d.Specialty).Include(v => v.Patient).FirstOrDefaultAsync(v => v.Id == visitId && v.DoctorId == doctorId)
           ?? throw AppException.NotFound("lượt khám trong hàng đợi của bạn");

    private static void Require(Visit v, VisitStatus expected, string message)
    {
        if (v.Status != expected) throw new AppException(ErrorCode.InvalidState, message);
    }
}

public record ClsOrderRequest(int ClsServiceId, string? Note);

/// <summary>Lượt đang chờ: số người phía trước và giờ dự kiến vào khám (xem <see cref="QueueService.WaitingEstimates"/>).</summary>
public record WaitingEstimate(int Ahead, DateTime EstimatedAt);

/// <summary>Người bệnh đã quay lại hàng đợi sau CLS; <paramref name="FromDoctorId"/> là bác sĩ chỉ định (có thể khác bác sĩ khám lần 2).</summary>
public record ClsReturn(int FromDoctorId);
