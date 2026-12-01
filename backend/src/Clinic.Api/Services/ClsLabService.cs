using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// Phân hệ kỹ thuật viên cận lâm sàng — bước 3 của quy trình khám ngoại trú (QĐ 1313/QĐ-BYT):
/// người bệnh mang chỉ định đến nơi thực hiện → KTV tiếp nhận (quét mã QR / nhập mã lịch hẹn) → thực hiện →
/// trả kết quả về cho bác sĩ chỉ định. Quy tắc:
/// <list type="bullet">
/// <item>KTV chỉ thấy và thao tác chỉ định thuộc nhóm phòng của mình (<see cref="User.ClsGroup"/>).</item>
/// <item>Chỉ định: Chờ thực hiện → Đang thực hiện (đã tiếp nhận) → Đã có kết quả | Không thực hiện (kèm lý do).</item>
/// <item>Trả kết quả phải có file hoặc kết quả tóm tắt. Kết quả đã trả là chứng từ: không sửa, không xóa file, chỉ bổ sung file.</item>
/// <item>Khi mọi chỉ định của lượt khám đã kết thúc, người bệnh tự vào cuối hàng đợi khám lần 2 của buổi đang diễn ra
/// (bác sĩ chỉ định nếu đang trực, không thì bác sĩ cùng chuyên khoa — <see cref="QueueService.MarkReturnedFromCls"/>).</item>
/// <item>Cuối ngày, lượt khám còn chờ CLS được đóng (<see cref="CloseUnfinishedVisits"/>).</item>
/// <item>Kết quả trả sau khi bác sĩ đã hoàn tất lượt khám (xét nghiệm trả muộn) vẫn được nhận và báo cho người bệnh.</item>
/// </list>
/// </summary>
public class ClsLabService(ClinicDbContext db, IClock clock, QueueService queue, FileService files, NotificationService notify)
{
    // =====================================================================
    // Xem
    // =====================================================================

    /// <summary>Nhóm phòng của KTV đang đăng nhập; chưa được gán thì không làm việc được.</summary>
    public async Task<string> GroupOf(int userId)
        => await db.Users.Where(u => u.Id == userId && u.Role == UserRole.ClsTech).Select(u => u.ClsGroup).FirstOrDefaultAsync()
           ?? throw AppException.Forbidden("Tài khoản kỹ thuật viên chưa được gán nhóm phòng cận lâm sàng — liên hệ quản trị viên");

    /// <summary>
    /// Danh sách làm việc của phòng trong ngày: người bệnh còn chỉ định chưa xong (đang thực hiện lên đầu, rồi theo giờ chỉ định),
    /// và người đã kết thúc mọi chỉ định của phòng trong ngày. Chỉ định đang thực hiện từ ngày trước (kết quả trả muộn) vẫn hiện.
    /// </summary>
    public async Task<ClsWorklistDto> Worklist(int userId, DateOnly? date)
    {
        var group = await GroupOf(userId);
        var day = date ?? clock.Today;
        var from = day.ToDateTime(TimeOnly.MinValue);
        var to = from.AddDays(1);
        var visits = await db.Visits.WithDetails()
            .Where(v => v.ClsOrders.Any(o => o.ClsService.Group == group
                && (v.Date == day || o.Status == ClsOrderStatus.InProgress || (o.CompletedAt >= from && o.CompletedAt < to))))
            .ToListAsync();

        var items = visits.Select(v => (Visit: v, Mine: Mine(v, group))).ToList();
        var waiting = items.Where(x => x.Mine.Any(o => !o.Status.IsFinal()))
            .OrderByDescending(x => x.Mine.Any(o => o.Status == ClsOrderStatus.InProgress))
            .ThenBy(x => x.Mine.Min(o => o.OrderedAt)).ThenBy(x => x.Visit.Id)
            .Select(x => ToDto(x.Visit, group)).ToList();
        var finished = items.Where(x => x.Mine.All(o => o.Status.IsFinal()) && x.Mine.Max(o => o.CompletedAt) >= from)
            .OrderByDescending(x => x.Mine.Max(o => o.CompletedAt))
            .Select(x => ToDto(x.Visit, group)).ToList();
        return new ClsWorklistDto(group, day, waiting, finished);
    }

    /// <summary>
    /// Tiếp nhận tại phòng: quét mã QR trên app người bệnh (cùng mã dùng khi check-in) hoặc nhập mã lịch hẹn → phiếu chỉ định
    /// của phòng mình. Không giới hạn ngày để bổ sung kết quả trả muộn.
    /// </summary>
    public async Task<ClsVisitDto> Lookup(int userId, ClsLookupRequest req)
    {
        var token = req.Token?.Trim();
        var code = req.Code?.Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(token) && string.IsNullOrEmpty(code))
            throw new AppException(ErrorCode.Validation, "Cần quét mã QR hoặc nhập mã lịch hẹn của người bệnh");
        var appt = await db.Appointments.Include(a => a.Visit)
                       .FirstOrDefaultAsync(a => !string.IsNullOrEmpty(token) ? a.QrToken == token : a.Code == code)
                   ?? throw new AppException(ErrorCode.QrNotFound, "Không tìm thấy lịch hẹn ứng với mã này");
        if (appt.Visit == null)
            throw new AppException(ErrorCode.NoClsOrder, "Người bệnh chưa check-in khám bệnh nên chưa có chỉ định cận lâm sàng");
        return await Get(userId, appt.Visit.Id);
    }

    public async Task<ClsVisitDto> Get(int userId, int visitId)
    {
        var group = await GroupOf(userId);
        var v = await db.Visits.WithDetails().FirstOrDefaultAsync(x => x.Id == visitId) ?? throw AppException.NotFound("lượt khám");
        if (Mine(v, group).Count == 0)
            throw new AppException(ErrorCode.NoClsOrder, $"Người bệnh không có chỉ định nào thuộc phòng {group}");
        return ToDto(v, group);
    }

    // =====================================================================
    // Thực hiện
    // =====================================================================

    /// <summary>
    /// Tiếp nhận người bệnh (sau khi quét mã — người bệnh có mặt): mọi chỉ định "Chờ thực hiện" của phòng chuyển "Đang thực hiện".
    /// Một lần lấy mẫu dùng chung cho nhiều xét nghiệm nên tiếp nhận theo người bệnh, không theo từng chỉ định.
    /// </summary>
    public async Task<ClsVisitDto> Receive(int userId, int visitId)
    {
        var group = await GroupOf(userId);
        var v = await Tx.Serializable(db, async () =>
        {
            var v = await db.Visits.Include(x => x.ClsOrders).ThenInclude(o => o.ClsService).FirstOrDefaultAsync(x => x.Id == visitId)
                    ?? throw AppException.NotFound("lượt khám");
            var mine = Mine(v, group);
            if (mine.Count == 0) throw new AppException(ErrorCode.NoClsOrder, $"Người bệnh không có chỉ định nào thuộc phòng {group}");
            if (v.Status == VisitStatus.Skipped) throw new AppException(ErrorCode.InvalidState, "Lượt khám đã bị bỏ — không tiếp nhận cận lâm sàng");
            var pending = mine.Where(o => o.Status == ClsOrderStatus.Pending).ToList();
            if (pending.Count == 0)
                throw new AppException(ErrorCode.InvalidState, mine.Any(o => o.Status == ClsOrderStatus.InProgress)
                    ? "Người bệnh đã được tiếp nhận, đang thực hiện"
                    : "Các chỉ định của phòng đã kết thúc — chỉ bổ sung được file kết quả");
            foreach (var o in pending)
            {
                o.Status = ClsOrderStatus.InProgress;
                o.StartedAt = clock.Now;
                o.PerformedByUserId = userId;
            }
            await db.SaveChangesAsync();
            return v;
        });
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        await notify.PushQueueChanged(v.DoctorId);
        await notify.PushClsQueueChanged(group);
        return await Get(userId, visitId);
    }

    /// <summary>
    /// Tải file kết quả cho một chỉ định đã tiếp nhận. Chỉ định đã có kết quả vẫn nhận thêm file (bổ sung, không giới hạn thời gian)
    /// và người bệnh được báo.
    /// </summary>
    public async Task<ClsFileDto> Upload(int userId, int orderId, string fileName, long length, Stream content)
    {
        var group = await GroupOf(userId);
        var o = await LoadMine(orderId, group);
        switch (o.Status)
        {
            case ClsOrderStatus.Pending:
                throw new AppException(ErrorCode.ClsNotReceived, "Chưa tiếp nhận người bệnh — quét mã QR của người bệnh trước khi tải kết quả");
            case ClsOrderStatus.NotPerformed:
                throw new AppException(ErrorCode.ClsResultLocked, "Chỉ định đã ghi nhận không thực hiện — không tải kết quả được");
        }
        var f = await files.Build(o.VisitId, o.Id, userId, fileName, length, content);
        await db.SaveChangesAsync(); // metadata + nội dung trong cùng một giao dịch

        var v = o.Visit;
        if (o.Status == ClsOrderStatus.Done)
            await notify.Send(v.PatientId, NotificationType.ClsFileAdded, "Có kết quả cận lâm sàng bổ sung",
                $"{o.ClsService.Name}: kỹ thuật viên vừa bổ sung file \"{f.FileName}\" cho lượt khám ngày {v.Date:dd/MM/yyyy}.", v.Id);
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        await notify.PushQueueChanged(v.DoctorId);
        return VisitMapper.ToFile(f);
    }

    /// <summary>Xóa file tải nhầm — chỉ khi chỉ định còn đang thực hiện. Đã trả kết quả thì file là chứng từ, không xóa.</summary>
    public async Task DeleteFile(int userId, int fileId)
    {
        var group = await GroupOf(userId);
        var f = await db.ClsFiles.Include(x => x.Visit).Include(x => x.ClsOrder).ThenInclude(o => o!.ClsService)
                    .FirstOrDefaultAsync(x => x.Id == fileId && x.ClsOrder != null && x.ClsOrder.ClsService.Group == group)
                ?? throw AppException.NotFound("file kết quả thuộc phòng của bạn");
        if (f.ClsOrder!.Status != ClsOrderStatus.InProgress)
            throw new AppException(ErrorCode.ClsResultLocked, "Kết quả đã trả là chứng từ y khoa — không xóa được, chỉ bổ sung file");
        db.ClsFiles.Remove(f);
        await db.SaveChangesAsync();
        await notify.PushVisitChanged(f.Visit.PatientId, f.VisitId, f.Visit.Status);
        await notify.PushQueueChanged(f.Visit.DoctorId);
    }

    /// <summary>Trả kết quả một chỉ định: phải có file hoặc kết quả tóm tắt. Sau đó khóa (chỉ bổ sung file).</summary>
    public async Task<ClsVisitDto> Complete(int userId, int orderId, string? resultNote)
    {
        var group = await GroupOf(userId);
        var note = Clean(resultNote);
        var done = await Tx.Serializable(db, async () =>
        {
            var o = await LoadMine(orderId, group);
            if (o.Status == ClsOrderStatus.Pending)
                throw new AppException(ErrorCode.ClsNotReceived, "Chưa tiếp nhận người bệnh — quét mã QR của người bệnh trước khi trả kết quả");
            if (o.Status.IsFinal())
                throw new AppException(ErrorCode.ClsResultLocked, "Chỉ định đã kết thúc — không trả lại được; muốn bổ sung hãy tải thêm file");
            if (note == null && !await db.ClsFiles.AnyAsync(f => f.ClsOrderId == o.Id))
                throw new AppException(ErrorCode.ClsResultRequired, "Tải file kết quả hoặc ghi kết quả tóm tắt trước khi trả kết quả");
            o.Status = ClsOrderStatus.Done;
            o.ResultNote = note;
            return await Finish(o, userId);
        });
        await AfterFinish(done, group);
        return await Get(userId, done.Order.VisitId);
    }

    /// <summary>Ghi nhận không thực hiện được chỉ định (người bệnh từ chối, chống chỉ định, máy hỏng…) — bắt buộc lý do.</summary>
    public async Task<ClsVisitDto> Skip(int userId, int orderId, string reason)
    {
        var group = await GroupOf(userId);
        var why = Clean(reason) ?? throw new AppException(ErrorCode.Validation, "Nhập lý do không thực hiện");
        var done = await Tx.Serializable(db, async () =>
        {
            var o = await LoadMine(orderId, group);
            if (o.Status.IsFinal())
                throw new AppException(ErrorCode.ClsResultLocked, "Chỉ định đã kết thúc — không đổi được");
            o.Status = ClsOrderStatus.NotPerformed;
            o.ResultNote = why;
            return await Finish(o, userId);
        });
        await AfterFinish(done, group);
        return await Get(userId, done.Order.VisitId);
    }

    // =====================================================================
    // Helpers
    // =====================================================================

    /// <summary>Lượt khám sau khi một chỉ định vừa kết thúc.</summary>
    private enum VisitOutcome
    {
        /// <summary>Còn chỉ định khác chưa có kết quả.</summary>
        StillOpen,
        /// <summary>Đủ kết quả → đã vào hàng đợi khám lần 2.</summary>
        BackInQueue,
        /// <summary>Đủ kết quả nhưng hôm nay không còn bác sĩ của chuyên khoa trực → chờ đóng cuối ngày.</summary>
        NoDoctorToday,
        /// <summary>Lượt khám đã rời trạng thái chờ CLS (bác sĩ gọi lại sớm, đã kết luận hoặc đã đóng) — kết quả trả muộn.</summary>
        LateResult,
    }

    private sealed record Finished(ClsOrder Order, VisitOutcome Outcome, ClsReturn? Return);

    /// <summary>
    /// Trong transaction: đóng chỉ định; nếu đó là chỉ định cuối cùng và người bệnh còn "Chờ KQ CLS" thì đưa vào hàng đợi
    /// khám lần 2 — hai KTV trả kết quả cuối cùng cùng lúc cũng chỉ đưa vào một lần.
    /// </summary>
    private async Task<Finished> Finish(ClsOrder o, int userId)
    {
        o.CompletedAt = clock.Now;
        o.StartedAt ??= clock.Now;
        o.PerformedByUserId = userId;
        var v = o.Visit;
        var othersOpen = await db.ClsOrders.AnyAsync(x => x.VisitId == o.VisitId && x.Id != o.Id
            && (x.Status == ClsOrderStatus.Pending || x.Status == ClsOrderStatus.InProgress));

        Finished result;
        if (othersOpen) result = new(o, VisitOutcome.StillOpen, null);
        else if (v.Status != VisitStatus.WaitingCls) result = new(o, VisitOutcome.LateResult, null);
        else
        {
            var ret = await queue.MarkReturnedFromCls(v);
            result = new(o, ret == null ? VisitOutcome.NoDoctorToday : VisitOutcome.BackInQueue, ret);
        }
        await db.SaveChangesAsync();
        return result;
    }

    private async Task AfterFinish(Finished done, string group)
    {
        var o = done.Order;
        var v = o.Visit;
        switch (done.Outcome)
        {
            case VisitOutcome.BackInQueue:
                await notify.Send(v.PatientId, NotificationType.ClsResultsReady, "Đã xong các chỉ định cận lâm sàng",
                    await BackInQueueMessage(v, done.Return!), v.Id);
                await queue.AfterReturnedFromCls(v, done.Return!);
                break;
            case VisitOutcome.NoDoctorToday:
                await notify.Send(v.PatientId, NotificationType.ClsResultsReady, "Đã xong các chỉ định cận lâm sàng",
                    $"Hôm nay không còn bác sĩ {v.Doctor.Specialty.Name} trực để đọc kết quả. Kết quả đã được lưu — vui lòng đặt lịch tái khám.", v.Id);
                await PushVisitAndQueue(v);
                break;
            case VisitOutcome.LateResult when o.Status == ClsOrderStatus.Done && v.Status is VisitStatus.Done or VisitStatus.Skipped:
                await notify.Send(v.PatientId, NotificationType.ClsFileAdded, "Có kết quả cận lâm sàng mới",
                    v.Status == VisitStatus.Done
                        ? $"{o.ClsService.Name} của lượt khám ngày {v.Date:dd/MM/yyyy} đã có kết quả. Xem trong Lịch sử khám."
                        : $"{o.ClsService.Name} của lượt khám ngày {v.Date:dd/MM/yyyy} đã có kết quả. Vui lòng đặt lịch tái khám để bác sĩ đọc kết quả.", v.Id);
                await PushVisitAndQueue(v);
                break;
            default:
                await PushVisitAndQueue(v);
                break;
        }
        await notify.PushClsQueueChanged(group);
    }

    /// <summary>Lời mời quay lại phòng khám: nói rõ có kết quả hay mọi chỉ định đều không thực hiện, và bác sĩ nào khám lần 2.</summary>
    private async Task<string> BackInQueueMessage(Visit v, ClsReturn ret)
    {
        var anyResult = await db.ClsOrders.AnyAsync(x => x.VisitId == v.Id && x.Status == ClsOrderStatus.Done);
        var where = $"{v.Doctor.Room ?? "phòng khám"} của BS. {v.Doctor.FullName}";
        var why = anyResult ? "bác sĩ sẽ gọi để đọc kết quả" : "các chỉ định không thực hiện được (xem lý do trên ứng dụng), bác sĩ sẽ gọi để tư vấn tiếp";
        var changed = ret.FromDoctorId != v.DoctorId ? "Bác sĩ chỉ định không trực buổi này. " : "";
        return $"{changed}Mời bạn đến {where}: bạn đã được xếp vào hàng đợi, {why}.";
    }

    private async Task PushVisitAndQueue(Visit v)
    {
        await notify.PushVisitChanged(v.PatientId, v.Id, v.Status);
        await notify.PushQueueChanged(v.DoctorId);
    }

    // =====================================================================
    // Cuối ngày
    // =====================================================================

    /// <summary>
    /// Đóng các lượt khám của ngày đã qua còn "Chờ KQ CLS" (người bệnh bỏ về, hoặc đủ kết quả khi không còn bác sĩ trực):
    /// lượt khám → Bỏ lượt; chỉ định chưa làm → Không thực hiện; chỉ định đang làm giữ nguyên để KTV vẫn trả kết quả muộn.
    /// Nội dung khám bác sĩ đã ghi và kết quả đã có được giữ lại. Trả về số lượt đã đóng.
    /// </summary>
    public async Task<int> CloseUnfinishedVisits()
    {
        var today = clock.Today;
        var visits = await db.Visits.Include(v => v.ClsOrders)
            .Where(v => v.Status == VisitStatus.WaitingCls && v.Date < today).ToListAsync();
        if (visits.Count == 0) return 0;

        foreach (var v in visits)
        {
            foreach (var o in v.ClsOrders.Where(o => o.Status == ClsOrderStatus.Pending))
            {
                o.Status = ClsOrderStatus.NotPerformed;
                o.ResultNote = "Người bệnh không đến thực hiện";
                o.CompletedAt = clock.Now;
            }
            v.Status = VisitStatus.Skipped;
            v.CompletedAt = clock.Now;
        }
        await db.SaveChangesAsync();

        foreach (var v in visits)
            await notify.Send(v.PatientId, NotificationType.Skipped, "Lượt khám chưa hoàn tất",
                $"Lượt khám ngày {v.Date:dd/MM/yyyy} đã đóng vì bạn chưa gặp lại bác sĩ sau khi làm cận lâm sàng. " +
                "Kết quả đã có vẫn được lưu — vui lòng đặt lịch tái khám để bác sĩ đọc kết quả.", v.Id);
        return visits.Count;
    }

    private async Task<ClsOrder> LoadMine(int orderId, string group)
        => await db.ClsOrders.Include(o => o.ClsService).Include(o => o.Visit).ThenInclude(v => v.Doctor).ThenInclude(d => d.Specialty)
               .FirstOrDefaultAsync(o => o.Id == orderId && o.ClsService.Group == group)
           ?? throw AppException.NotFound("chỉ định thuộc phòng của bạn");

    private static List<ClsOrder> Mine(Visit v, string group) => v.ClsOrders.Where(o => o.ClsService.Group == group).OrderBy(o => o.Id).ToList();

    private ClsVisitDto ToDto(Visit v, string group)
    {
        var mine = Mine(v, group);
        var ids = mine.Select(o => o.Id).ToHashSet();
        return new ClsVisitDto(
            v.Id, v.QueueNumber, v.Date, v.Status,
            v.PatientId, PatientRecordService.CodeOf(v.PatientId), v.Patient.FullName, VisitMapper.Age(v.Patient, clock.Today), v.Patient.Gender, v.Patient.AllergyNote,
            v.Doctor.FullName, v.Doctor.Room, v.Doctor.Specialty.Name,
            v.ClsSlipNo, v.ClsOrderedAt, v.Exam?.Diagnosis,
            mine.Select(VisitMapper.ToOrder).ToList(),
            v.ClsFiles.Where(f => f.ClsOrderId is { } id && ids.Contains(id)).OrderBy(f => f.Id).Select(VisitMapper.ToFile).ToList(),
            v.ClsOrders.Count(o => o.ClsService.Group != group && !o.Status.IsFinal()));
    }

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
}
