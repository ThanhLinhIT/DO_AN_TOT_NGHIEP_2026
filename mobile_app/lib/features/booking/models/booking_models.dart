import '../../../shared/models/enums.dart';

/// Chuyên khoa nhận đặt lịch — `SpecialtyDto`.
class Specialty {
  const Specialty({required this.id, required this.name, this.description, required this.doctorCount});

  final int id;
  final String name;
  final String? description;
  final int doctorCount;

  factory Specialty.fromJson(Map<String, dynamic> j) => Specialty(
    id: j['id'] as int,
    name: j['name'] as String,
    description: j['description'] as String?,
    doctorCount: (j['activeDoctorCount'] as int?) ?? 0,
  );
}

/// Một buổi trong lưới chọn lịch — `SlotDto`.
class Slot {
  const Slot({
    required this.date,
    required this.session,
    required this.status,
    this.maxBookings,
    required this.remaining,
    this.time = '',
  });

  final DateTime date;
  final Session session;
  final SlotAvailability status;
  final int? maxBookings;
  final int remaining;

  /// Khung giờ buổi khám, VD "07:30 – 11:30".
  final String time;

  bool get isOpen => status == SlotAvailability.open;

  factory Slot.fromJson(Map<String, dynamic> j) => Slot(
    date: parseDate(j['date']),
    session: Session.fromApi(j['session'] as String?),
    status: SlotAvailability.fromApi(j['status'] as String?),
    maxBookings: j['maxBookings'] as int?,
    remaining: (j['remaining'] as int?) ?? 0,
    time: (j['time'] as String?) ?? '',
  );
}

/// Lịch hẹn — `AppointmentDto`. Có số đặt lịch + giờ dự kiến ngay khi đặt; sau khi check-in có thêm bác sĩ.
class Appointment {
  const Appointment({
    required this.id,
    required this.code,
    required this.specialtyName,
    required this.date,
    required this.session,
    required this.sessionTime,
    required this.status,
    this.qrToken,
    required this.createdAt,
    this.checkedInAt,
    this.visitId,
    this.queueNumber,
    this.doctorName,
    this.visitStatus,
    this.bookingNo = 0,
    this.expectedAt,
    this.keepSlotUntil,
  });

  final int id;
  final String code;
  final String specialtyName;
  final DateTime date;
  final Session session;
  final String sessionTime;
  final AppointmentStatus status;
  final String? qrToken;
  final DateTime createdAt;
  final DateTime? checkedInAt;
  final int? visitId;
  final int? queueNumber;
  final String? doctorName;
  final VisitStatus? visitStatus;

  /// Số đặt lịch — giữ đến khi khám (thành số thứ tự sau check-in).
  final int bookingNo;

  /// Giờ dự kiến được khám; có mặt trước [keepSlotUntil] để giữ chỗ theo số.
  final DateTime? expectedAt;
  final DateTime? keepSlotUntil;

  /// Số hiển thị: số thứ tự sau check-in, trước đó là số đặt lịch (hai số trùng nhau).
  int? get displayNo => queueNumber ?? (bookingNo > 0 ? bookingNo : null);

  /// VD "Sáng · 07:30 – 11:30" (server ghép theo cấu hình giờ buổi khám).
  String get sessionText => sessionTime.isNotEmpty ? sessionTime : session.label;

  /// Lịch còn hiệu lực, chưa đến quầy — hiện QR và cho phép hủy.
  bool get isUpcoming => status == AppointmentStatus.booked;

  factory Appointment.fromJson(Map<String, dynamic> j) => Appointment(
    id: j['id'] as int,
    code: j['code'] as String,
    specialtyName: j['specialtyName'] as String,
    date: parseDate(j['date']),
    session: Session.fromApi(j['session'] as String?),
    sessionTime: (j['sessionTime'] as String?) ?? '',
    status: AppointmentStatus.fromApi(j['status'] as String?),
    qrToken: j['qrToken'] as String?,
    createdAt: parseDate(j['createdAt']),
    checkedInAt: parseDateOrNull(j['checkedInAt']),
    visitId: j['visitId'] as int?,
    queueNumber: j['queueNumber'] as int?,
    doctorName: j['doctorName'] as String?,
    visitStatus: j['visitStatus'] == null ? null : VisitStatus.fromApi(j['visitStatus'] as String),
    bookingNo: (j['bookingNo'] as int?) ?? 0,
    expectedAt: parseDateOrNull(j['expectedAt']),
    keepSlotUntil: parseDateOrNull(j['keepSlotUntil']),
  );
}

/// Tiến độ hàng đợi đặt lịch của một lịch hẹn — `BookingProgressDto`.
class BookingProgress {
  const BookingProgress({
    required this.appointmentId,
    required this.bookingNo,
    required this.expectedAt,
    required this.keepSlotUntil,
    this.nowServingNo,
    required this.aheadNotDone,
    required this.aheadCheckedIn,
    required this.doctorsOnDuty,
    required this.estimatedCallAt,
    required this.isToday,
  });

  final int appointmentId;
  final int bookingNo;
  final DateTime expectedAt;
  final DateTime keepSlotUntil;

  /// Số vừa được gọi gần nhất của chuyên khoa trong buổi (null = chưa gọi ai).
  final int? nowServingNo;

  /// Người có số nhỏ hơn chưa khám xong; trong đó [aheadCheckedIn] người đã có mặt.
  final int aheadNotDone;
  final int aheadCheckedIn;
  final int doctorsOnDuty;

  /// Ước lượng giờ được gọi theo tiến độ thực tế (không sớm hơn giờ dự kiến).
  final DateTime estimatedCallAt;
  final bool isToday;

  factory BookingProgress.fromJson(Map<String, dynamic> j) => BookingProgress(
    appointmentId: j['appointmentId'] as int,
    bookingNo: j['bookingNo'] as int,
    expectedAt: parseDate(j['expectedAt']),
    keepSlotUntil: parseDate(j['keepSlotUntil']),
    nowServingNo: j['nowServingNo'] as int?,
    aheadNotDone: (j['aheadNotDone'] as int?) ?? 0,
    aheadCheckedIn: (j['aheadCheckedIn'] as int?) ?? 0,
    doctorsOnDuty: (j['doctorsOnDuty'] as int?) ?? 0,
    estimatedCallAt: parseDate(j['estimatedCallAt']),
    isToday: (j['isToday'] as bool?) ?? false,
  );
}
