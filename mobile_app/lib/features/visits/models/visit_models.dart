import '../../../shared/models/enums.dart';

/// Tình trạng một chỉ định CLS (API: "Pending"... hoặc 1..4).
enum ClsOrderStatus {
  pending('Pending', 'Chờ thực hiện'),
  inProgress('InProgress', 'Đang thực hiện'),
  done('Done', 'Đã có kết quả'),
  notPerformed('NotPerformed', 'Không thực hiện');

  const ClsOrderStatus(this.apiValue, this.label);

  final String apiValue;
  final String label;

  bool get isFinal => this == done || this == notPerformed;

  static ClsOrderStatus fromApi(Object? v) {
    if (v is int && v >= 1 && v <= values.length) return values[v - 1];
    return values.firstWhere((e) => e.apiValue == v, orElse: () => pending);
  }
}

/// Chỉ định cận lâm sàng — `ClsOrderDto`. Kỹ thuật viên trả kết quả cho từng chỉ định.
class ClsOrder {
  const ClsOrder({
    required this.id,
    required this.code,
    required this.name,
    required this.group,
    this.place,
    this.note,
    this.status = ClsOrderStatus.pending,
    this.resultNote,
    this.completedAt,
    this.performedByName,
  });

  final int id;
  final String code;
  final String name;
  final String group;
  final String? place;
  final String? note;
  final ClsOrderStatus status;

  /// Kết quả tóm tắt (Đã có kết quả) hoặc lý do (Không thực hiện).
  final String? resultNote;
  final DateTime? completedAt;
  final String? performedByName;

  factory ClsOrder.fromJson(Map<String, dynamic> j) => ClsOrder(
    id: j['id'] as int,
    code: j['code'] as String,
    name: j['name'] as String,
    group: (j['group'] as String?) ?? '',
    place: j['place'] as String?,
    note: j['note'] as String?,
    status: ClsOrderStatus.fromApi(j['status']),
    resultNote: j['resultNote'] as String?,
    completedAt: parseDateOrNull(j['completedAt']),
    performedByName: j['performedByName'] as String?,
  );
}

List<ClsOrder> _orders(Object? v) =>
    ((v as List?) ?? const []).map((e) => ClsOrder.fromJson(e as Map<String, dynamic>)).toList();

/// Lượt khám hôm nay đang theo dõi — `PatientVisitDto` (FR-BN-10).
class CurrentVisit {
  const CurrentVisit({
    required this.id,
    required this.queueNumber,
    required this.status,
    required this.date,
    required this.session,
    required this.sessionTime,
    required this.doctorName,
    this.doctorTitle,
    required this.specialtyName,
    this.nowServingNumber,
    this.peopleAhead,
    required this.waitingCount,
    required this.absentCount,
    required this.returnedFromCls,
    this.clsSlipNo,
    required this.clsOrders,
    required this.checkedInAt,
    this.calledAt,
    this.startedAt,
    this.completedAt,
    this.nearTurnThreshold = 3,
    this.absentLimit = 2,
    this.estimatedExamAt,
    this.room,
    this.diagnosis,
    this.appointmentCode,
    this.clsQrToken,
  });

  final int id;
  final int queueNumber;
  final VisitStatus status;
  final DateTime date;
  final Session session;
  final String sessionTime;
  final String doctorName;
  final String? doctorTitle;
  final String specialtyName;
  final int? nowServingNumber;
  final int? peopleAhead;
  final int waitingCount;
  final int absentCount;
  final bool returnedFromCls;
  final String? clsSlipNo;
  final List<ClsOrder> clsOrders;
  final DateTime checkedInAt;
  final DateTime? calledAt;
  final DateTime? startedAt;
  final DateTime? completedAt;

  /// Cấu hình phòng khám: còn ≤ N người phía trước thì báo "sắp đến lượt"; vắng quá M lần thì bỏ lượt.
  final int nearTurnThreshold;
  final int absentLimit;

  /// Khi đang chờ: ước tính giờ được khám = bây giờ + người phía trước × thời gian khám trung bình.
  final DateTime? estimatedExamAt;

  /// Phòng khám của bác sĩ, ví dụ "Phòng 102 · Tầng 1" (null = chưa khai báo).
  final String? room;

  /// Chẩn đoán khi lượt đã hoàn tất.
  final String? diagnosis;

  /// Mã lịch hẹn — đọc cho kỹ thuật viên khi không quét được QR.
  final String? appointmentCode;

  /// Mã QR đưa kỹ thuật viên cận lâm sàng quét; chỉ có khi còn chỉ định chưa có kết quả.
  final String? clsQrToken;

  int get clsFinishedCount => clsOrders.where((o) => o.status.isFinal).length;

  /// Đang chờ và đã tới ngưỡng sắp đến lượt.
  bool get isNearTurn => status == VisitStatus.waiting && peopleAhead != null && peopleAhead! <= nearTurnThreshold;

  String get doctorDisplay => [if ((doctorTitle ?? '').isNotEmpty) doctorTitle, doctorName].join(' ');

  factory CurrentVisit.fromJson(Map<String, dynamic> j) => CurrentVisit(
    id: j['id'] as int,
    queueNumber: j['queueNumber'] as int,
    status: VisitStatus.fromApi(j['status'] as String?),
    date: parseDate(j['date']),
    session: Session.fromApi(j['session'] as String?),
    sessionTime: (j['sessionTime'] as String?) ?? '',
    doctorName: j['doctorName'] as String,
    doctorTitle: j['doctorTitle'] as String?,
    specialtyName: j['specialtyName'] as String,
    nowServingNumber: j['nowServingNumber'] as int?,
    peopleAhead: j['peopleAhead'] as int?,
    waitingCount: (j['waitingCount'] as int?) ?? 0,
    absentCount: (j['absentCount'] as int?) ?? 0,
    returnedFromCls: (j['returnedFromCls'] as bool?) ?? false,
    clsSlipNo: j['clsSlipNo'] as String?,
    clsOrders: _orders(j['clsOrders']),
    checkedInAt: parseDate(j['checkedInAt']),
    calledAt: parseDateOrNull(j['calledAt']),
    startedAt: parseDateOrNull(j['startedAt']),
    completedAt: parseDateOrNull(j['completedAt']),
    nearTurnThreshold: (j['nearTurnThreshold'] as int?) ?? 3,
    absentLimit: (j['absentLimit'] as int?) ?? 2,
    estimatedExamAt: parseDateOrNull(j['estimatedExamAt']),
    room: j['room'] as String?,
    diagnosis: j['diagnosis'] as String?,
    appointmentCode: j['appointmentCode'] as String?,
    clsQrToken: j['clsQrToken'] as String?,
  );
}

/// Dòng lịch sử khám — `VisitHistoryItemDto`.
class VisitHistoryItem {
  const VisitHistoryItem({
    required this.id,
    required this.date,
    required this.session,
    required this.doctorName,
    required this.specialtyName,
    required this.status,
    this.diagnosis,
    this.conclusion,
    this.recheckDate,
    required this.clsFileCount,
    this.medicineCount = 0,
  });

  final int id;
  final DateTime date;
  final Session session;
  final String doctorName;
  final String specialtyName;
  final VisitStatus status;
  final String? diagnosis;
  final String? conclusion;
  final DateTime? recheckDate;
  final int clsFileCount;

  /// Số loại thuốc trong đơn (0 = không kê đơn).
  final int medicineCount;

  factory VisitHistoryItem.fromJson(Map<String, dynamic> j) => VisitHistoryItem(
    id: j['id'] as int,
    date: parseDate(j['date']),
    session: Session.fromApi(j['session'] as String?),
    doctorName: j['doctorName'] as String,
    specialtyName: j['specialtyName'] as String,
    status: VisitStatus.fromApi(j['status'] as String?),
    diagnosis: j['diagnosis'] as String?,
    conclusion: j['conclusion'] as String?,
    recheckDate: parseDateOrNull(j['recheckDate']),
    clsFileCount: (j['clsFileCount'] as int?) ?? 0,
    medicineCount: (j['medicineCount'] as int?) ?? 0,
  );
}

/// File kết quả cận lâm sàng — `ClsFileDto`.
class ClsFile {
  const ClsFile({
    required this.id,
    required this.fileName,
    required this.contentType,
    required this.sizeBytes,
    required this.uploadedAt,
  });

  final int id;
  final String fileName;
  final String contentType;
  final int sizeBytes;
  final DateTime uploadedAt;

  bool get isImage => contentType.startsWith('image/');

  factory ClsFile.fromJson(Map<String, dynamic> j) => ClsFile(
    id: j['id'] as int,
    fileName: j['fileName'] as String,
    contentType: j['contentType'] as String,
    sizeBytes: (j['sizeBytes'] as num).toInt(),
    uploadedAt: parseDate(j['uploadedAt']),
  );
}

/// Nội dung khám — `ExamDto`.
class ExamRecord {
  const ExamRecord({
    this.symptoms,
    this.diagnosis,
    this.conclusion,
    this.advice,
    this.prescription,
    this.recheckDate,
    this.recheckNote,
    this.pulse,
    this.temperature,
    this.bpSystolic,
    this.bpDiastolic,
    this.respiratoryRate,
    this.spO2,
    this.weightKg,
    this.heightCm,
    this.bmi,
  });

  final String? symptoms;
  final String? diagnosis;
  final String? conclusion;
  final String? advice;
  final String? prescription;
  final DateTime? recheckDate;
  final String? recheckNote;
  final int? pulse;
  final num? temperature;
  final int? bpSystolic;
  final int? bpDiastolic;
  final int? respiratoryRate;
  final int? spO2;
  final num? weightKg;
  final num? heightCm;
  final num? bmi;

  bool get hasVitals =>
      [pulse, temperature, bpSystolic, respiratoryRate, spO2, weightKg, heightCm].any((v) => v != null);

  factory ExamRecord.fromJson(Map<String, dynamic> j) => ExamRecord(
    symptoms: j['symptoms'] as String?,
    diagnosis: j['diagnosis'] as String?,
    conclusion: j['conclusion'] as String?,
    advice: j['advice'] as String?,
    prescription: j['prescription'] as String?,
    recheckDate: parseDateOrNull(j['recheckDate']),
    recheckNote: j['recheckNote'] as String?,
    pulse: j['pulse'] as int?,
    temperature: j['temperature'] as num?,
    bpSystolic: j['bpSystolic'] as int?,
    bpDiastolic: j['bpDiastolic'] as int?,
    respiratoryRate: j['respiratoryRate'] as int?,
    spO2: j['spO2'] as int?,
    weightKg: j['weightKg'] as num?,
    heightCm: j['heightCm'] as num?,
    bmi: j['bmi'] as num?,
  );
}

/// Chi tiết một lượt khám — `VisitDetailDto` (FR-BN-15/16).
class VisitDetail {
  const VisitDetail({
    required this.id,
    required this.queueNumber,
    required this.status,
    required this.date,
    required this.session,
    required this.doctorName,
    this.doctorTitle,
    required this.specialtyName,
    required this.checkedInAt,
    this.completedAt,
    this.clsSlipNo,
    required this.clsOrders,
    required this.clsFiles,
    this.exam,
  });

  final int id;
  final int queueNumber;
  final VisitStatus status;
  final DateTime date;
  final Session session;
  final String doctorName;
  final String? doctorTitle;
  final String specialtyName;
  final DateTime checkedInAt;
  final DateTime? completedAt;
  final String? clsSlipNo;
  final List<ClsOrder> clsOrders;
  final List<ClsFile> clsFiles;
  final ExamRecord? exam;

  String get doctorDisplay => [if ((doctorTitle ?? '').isNotEmpty) doctorTitle, doctorName].join(' ');

  factory VisitDetail.fromJson(Map<String, dynamic> j) => VisitDetail(
    id: j['id'] as int,
    queueNumber: j['queueNumber'] as int,
    status: VisitStatus.fromApi(j['status'] as String?),
    date: parseDate(j['date']),
    session: Session.fromApi(j['session'] as String?),
    doctorName: j['doctorName'] as String,
    doctorTitle: j['doctorTitle'] as String?,
    specialtyName: j['specialtyName'] as String,
    checkedInAt: parseDate(j['checkedInAt']),
    completedAt: parseDateOrNull(j['completedAt']),
    clsSlipNo: j['clsSlipNo'] as String?,
    clsOrders: _orders(j['clsOrders']),
    clsFiles: ((j['clsFiles'] as List?) ?? const []).map((e) => ClsFile.fromJson(e as Map<String, dynamic>)).toList(),
    exam: j['exam'] == null ? null : ExamRecord.fromJson(j['exam'] as Map<String, dynamic>),
  );
}

/// Nội dung file để xem — `ClsFileContentDto`.
class ClsFileContent {
  const ClsFileContent({required this.fileName, required this.contentType, required this.base64});

  final String fileName;
  final String contentType;
  final String base64;

  factory ClsFileContent.fromJson(Map<String, dynamic> j) => ClsFileContent(
    fileName: j['fileName'] as String,
    contentType: j['contentType'] as String,
    base64: j['base64'] as String,
  );
}
