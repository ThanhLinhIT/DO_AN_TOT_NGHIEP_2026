using Clinic.Api.Common;
using Clinic.Api.Dtos;
using Clinic.Api.Models;

namespace Clinic.Tests;

/// <summary>Màn hình gọi số ở sảnh chờ: bảng theo bác sĩ, sự kiện đọc loa, gọi lại.</summary>
[Collection("db")]
public class DisplayBoardTests
{
    // Ngày riêng để bảng (tính trên toàn phòng khám) không lẫn dữ liệu của test khác
    private static readonly DateOnly Day = new(2026, 11, 20);

    [Fact]
    public async Task Board_shows_called_and_next_numbers_without_patient_names_and_recall_announces_again()
    {
        var s = new Stack(new FakeClock { Now = Day.ToDateTime(new TimeOnly(7, 30)) });
        var spec = await T.Specialty(s.Db);
        var doc = await T.Doctor(s.Db, spec, Day, Session.Morning);
        doc.Room = "Phòng 105 · Tầng 1"; await s.Db.SaveChangesAsync();
        await T.Quota(s.Db, spec, Day, Session.Morning, 50);
        var appts = new List<AppointmentDto>();
        for (var i = 0; i < 5; i++)
        {
            var p = await T.Patient(s.Db, $"Nguyễn Văn {i + 1}");
            appts.Add(await s.Booking.Book(p.Id, new BookRequest(spec.Id, Day, Session.Morning)));
        }
        foreach (var a in appts) await s.Checkin.Checkin(new CheckinRequest(a.QrToken, null));

        var q = await s.Queue.CallNext(doc.Id);
        var called = q.Called!;
        Assert.Single(s.Notifier.CallAnnouncements);

        var board = await s.Queue.DisplayBoard();
        Assert.Equal(Session.Morning, board.Session);
        var room = Assert.Single(board.Rooms, r => r.DoctorId == doc.Id);
        Assert.Equal(1, room.CurrentNumber);
        Assert.Equal(VisitStatus.Called, room.CurrentStatus);
        Assert.Equal(new[] { 2, 3, 4 }, room.Next);
        Assert.Equal(4, room.WaitingCount);
        Assert.Equal("Phòng 105 · Tầng 1", room.Room);
        Assert.Contains(board.RecentCalls, c => c.VisitId == called.Id && c.QueueNumber == 1);
        // Màn hình cửa phòng: danh sách chờ đúng thứ tự gọi, họ tên đã rút gọn — không lộ họ tên đầy đủ ra hành lang
        Assert.Equal(new[] { 2, 3, 4, 5 }, room.Queue.Select(x => x.QueueNumber));
        Assert.Equal("Nguyễn V. 2", room.Queue[0].Name);
        Assert.Equal("Nguyễn V. 1", room.CurrentName);
        Assert.DoesNotContain("Nguyễn Văn", System.Text.Json.JsonSerializer.Serialize(board));

        // Gọi lại: đọc loa lần nữa + thông báo app lần nữa, không đổi trạng thái
        var calledNotes = s.Db.Notifications.Count(n => n.VisitId == called.Id && n.Type == NotificationType.Called);
        q = await s.Queue.Recall(doc.Id, called.Id);
        Assert.Equal(called.Id, q.Called!.Id);
        Assert.Equal(2, s.Notifier.CallAnnouncements.Count);
        Assert.Equal(calledNotes + 1, s.Db.Notifications.Count(n => n.VisitId == called.Id && n.Type == NotificationType.Called));

        // Đã vào khám thì không gọi lại được; ô vẫn hiện số đang khám
        q = await s.Queue.ConfirmArrived(doc.Id, called.Id);
        var bad = await Assert.ThrowsAsync<AppException>(() => s.Queue.Recall(doc.Id, called.Id));
        Assert.Equal(ErrorCode.InvalidState, bad.Code);
        room = (await s.Queue.DisplayBoard()).Rooms.Single(r => r.DoctorId == doc.Id);
        Assert.Equal(VisitStatus.Examining, room.CurrentStatus);
        Assert.Equal(1, room.CurrentNumber);
    }

    [Fact]
    public async Task Board_is_empty_outside_session_hours_when_nobody_is_left()
    {
        var s = new Stack(new FakeClock { Now = new DateTime(2026, 11, 21, 12, 15, 0) });
        var board = await s.Queue.DisplayBoard();
        Assert.Null(board.Session);
        Assert.Empty(board.Rooms);
    }

    [Theory]
    [InlineData("Nguyễn Thị Thanh Thủy", "Nguyễn T. T. Thủy")]
    [InlineData("Trần Văn Hải", "Trần V. Hải")]
    [InlineData("Lê Na", "Lê Na")]
    [InlineData("  Đỗ   văn  Sơn ", "Đỗ V. Sơn")]
    public void MaskName_rut_gon_ten_dem(string full, string expected)
        => Assert.Equal(expected, Clinic.Api.Services.QueueService.MaskName(full));
}
