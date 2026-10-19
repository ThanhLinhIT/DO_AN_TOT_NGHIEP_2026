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

/// Lịch hẹn — `AppointmentDto`. Sau khi check-in có thêm số thứ tự và bác sĩ.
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
  );
}
