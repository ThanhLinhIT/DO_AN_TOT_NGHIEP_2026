import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/core/utils/format.dart';
import 'package:mobile_app/features/booking/models/booking_models.dart';
import 'package:mobile_app/features/notifications/data/notification_repository.dart';
import 'package:mobile_app/features/visits/models/visit_models.dart';
import 'package:mobile_app/shared/models/enums.dart';

void main() {
  test('Appointment: đọc lịch đã check-in kèm số thứ tự và trạng thái lượt khám', () {
    final a = Appointment.fromJson({
      'id': 7,
      'code': 'LH2610130001',
      'specialtyId': 2,
      'specialtyName': 'Tim mạch',
      'date': '2026-10-13',
      'session': 'Morning',
      'sessionTime': 'Sáng · 07:30 – 11:30',
      'status': 'CheckedIn',
      'qrToken': null,
      'createdAt': '2026-10-12T21:19:00',
      'checkedInAt': '2026-10-13T07:45:00',
      'visitId': 3,
      'queueNumber': 5,
      'doctorName': 'Nguyễn Văn An',
      'visitStatus': 'WaitingCls',
    });
    expect(a.status, AppointmentStatus.checkedIn);
    expect(a.isUpcoming, isFalse);
    expect(a.session, Session.morning);
    expect(a.sessionText, 'Sáng · 07:30 – 11:30');
    expect(a.visitStatus, VisitStatus.waitingCls);
    expect(a.queueNumber, 5);
  });

  test('CurrentVisit: đọc số đang khám, người phía trước và chỉ định CLS', () {
    final v = CurrentVisit.fromJson({
      'id': 1,
      'queueNumber': 12,
      'status': 'Waiting',
      'date': '2026-10-12',
      'session': 'Afternoon',
      'sessionTime': 'Chiều · 13:30 – 17:00',
      'doctorId': 4,
      'doctorName': 'Nguyễn Văn An',
      'doctorTitle': 'ThS.BS',
      'specialtyName': 'Nội tổng quát',
      'nowServingNumber': 9,
      'peopleAhead': 2,
      'waitingCount': 6,
      'absentCount': 0,
      'returnedFromCls': false,
      'clsSlipNo': null,
      'clsOrderedAt': null,
      'clsOrders': [
        {
          'id': 1,
          'clsServiceId': 3,
          'code': 'XN01',
          'name': 'Công thức máu',
          'group': 'Xét nghiệm',
          'place': 'P.105',
          'note': null,
        },
      ],
      'checkedInAt': '2026-10-12T13:40:00',
      'calledAt': null,
      'startedAt': null,
      'completedAt': null,
    });
    expect(v.status, VisitStatus.waiting);
    expect(v.peopleAhead, 2);
    expect(v.nowServingNumber, 9);
    expect(v.doctorDisplay, 'ThS.BS Nguyễn Văn An');
    expect(v.clsOrders.single.place, 'P.105');
    expect(Fmt.queueNo(v.queueNumber), '12');
    expect(Fmt.queueNo(7), '07');
    expect(Fmt.queueNo(502), '502');
  });

  test('AppNotification: loại không biết vẫn đọc được, đánh dấu đã đọc giữ nguyên nội dung', () {
    final n = AppNotification.fromJson({
      'id': 9,
      'type': 'ClsFileAdded',
      'title': 'Có kết quả cận lâm sàng mới',
      'body': 'Xem trong Lịch sử khám.',
      'visitId': 1,
      'appointmentId': null,
      'isRead': false,
      'createdAt': '2026-10-12T10:24:00',
    });
    expect(n.kind, NotificationKind.clsFileAdded);
    final read = n.markedRead();
    expect(read.isRead, isTrue);
    expect(read.title, n.title);

    final unknown = AppNotification.fromJson({
      'id': 10,
      'type': 'SomethingNew',
      'title': 't',
      'body': null,
      'isRead': true,
      'createdAt': '2026-10-12T10:24:00',
    });
    expect(unknown.body, '');
  });

  test('Appointment: lịch vừa đặt đã có số đặt lịch và giờ dự kiến', () {
    final a = Appointment.fromJson({
      'id': 7, 'code': 'LH2610200003', 'specialtyName': 'Nội tổng quát', 'date': '2026-10-20', 'session': 'Morning',
      'sessionTime': 'Sáng · 07:30 – 11:30', 'status': 'Booked', 'qrToken': 'abc', 'createdAt': '2026-10-19T20:00:00',
      'bookingNo': 3, 'expectedAt': '2026-10-20T07:50:00', 'arriveAt': '2026-10-20T07:45:00',
      'keepSlotUntil': '2026-10-20T07:50:00',
    });
    expect(a.displayNo, 3);
    expect(Fmt.time(a.arrival!.at), '07:45');
    expect(Fmt.time(a.arrival!.lateAfter), '07:50');
    expect(a.arrival!.beforeCounterOpens, isFalse);
  });

  test('BookingProgress: số đang gọi, người phía trước, giờ ước tính', () {
    final p = BookingProgress.fromJson({
      'appointmentId': 7, 'status': 'Booked', 'date': '2026-10-20', 'sessionTime': 'Sáng · 07:30 – 11:30',
      'bookingNo': 1, 'expectedAt': '2026-10-20T07:30:00', 'arriveAt': '2026-10-20T07:25:00',
      'keepSlotUntil': '2026-10-20T07:30:00', 'nowServingNo': 1, 'aheadNotDone': 2, 'aheadCheckedIn': 1,
      'doctorsOnDuty': 1, 'estimatedCallAt': '2026-10-20T08:10:00', 'isToday': true,
    });
    expect(p.nowServingNo, 1);
    expect((p.aheadNotDone, p.aheadCheckedIn), (2, 1));
    expect(Fmt.time(p.estimatedCallAt), '08:10');
    expect(p.arrival.beforeCounterOpens, isTrue); // số 1: có mặt 07:25, quầy mở 07:30
    expect(Fmt.time(p.arrival.counterOpensAt!), '07:30');
  });

  test('Specialty: tìm theo triệu chứng, chưa xác định khoa gửi id null', () {
    const s = Specialty(id: 3, name: 'Tai Mũi Họng', description: 'Viêm họng, ù tai, nghẹt mũi', doctorCount: 2);
    expect(s.matches('ù tai'), isTrue);
    expect(s.matches('đau bụng'), isFalse);
    expect((s.apiId, Specialty.undetermined.apiId, Specialty.undetermined.isUndetermined), (3, null, true));
  });

  test('Slot: buổi còn chỗ / đã đủ', () {
    final open = Slot.fromJson({
      'date': '2026-10-13',
      'session': 'Morning',
      'status': 'Open',
      'maxBookings': 30,
      'booked': 0,
      'remaining': 30,
    });
    final full = Slot.fromJson({
      'date': '2026-10-13',
      'session': 'Afternoon',
      'status': 'Full',
      'maxBookings': 15,
      'booked': 15,
      'remaining': 0,
    });
    expect(open.isOpen, isTrue);
    expect(full.isOpen, isFalse);
    expect(full.session, Session.afternoon);
  });
}
