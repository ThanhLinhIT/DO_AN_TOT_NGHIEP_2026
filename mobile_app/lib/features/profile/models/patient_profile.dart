enum Gender {
  male('Male', 'Nam'),
  female('Female', 'Nữ');

  const Gender(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static Gender? fromApi(String? value) => Gender.values.where((g) => g.apiValue == value).firstOrNull;
}

/// Chiều cao, cân nặng, BMI do nhân viên y tế đo ở lượt khám hoàn tất gần nhất — ánh xạ `BodyMeasurementDto`.
class BodyMeasurement {
  const BodyMeasurement({this.heightCm, this.weightKg, this.bmi, required this.measuredOn});

  final double? heightCm;
  final double? weightKg;
  final double? bmi;
  final DateTime measuredOn;

  factory BodyMeasurement.fromJson(Map<String, dynamic> json) => BodyMeasurement(
    heightCm: (json['heightCm'] as num?)?.toDouble(),
    weightKg: (json['weightKg'] as num?)?.toDouble(),
    bmi: (json['bmi'] as num?)?.toDouble(),
    measuredOn: DateTime.parse(json['measuredOn'] as String),
  );
}

/// Hồ sơ bệnh nhân — ánh xạ `PatientRecordDto` (đọc) và `SavePatientRequest` (ghi).
/// Giữ đủ mọi trường ghi được vì API PUT ghi đè toàn bộ hồ sơ: trường nào không gửi sẽ bị xóa.
class PatientProfile {
  const PatientProfile({
    required this.code,
    required this.phone,
    required this.fullName,
    this.dateOfBirth,
    this.gender,
    this.address,
    this.identityNumber,
    this.occupation,
    this.bloodType,
    this.emergencyContactName,
    this.emergencyContactPhone,
    this.emergencyContactRelation,
    this.allergyNote,
    this.medicalHistory,
    this.familyHistory,
    this.latestBody,
  });

  final String code;
  final String phone;
  final String fullName;
  final DateTime? dateOfBirth;
  final Gender? gender;
  final String? address;
  final String? identityNumber;
  final String? occupation;
  final String? bloodType;
  final String? emergencyContactName;
  final String? emergencyContactPhone;
  final String? emergencyContactRelation;
  final String? allergyNote;
  final String? medicalHistory;
  final String? familyHistory;

  /// Chỉ đọc: chiều cao, cân nặng, BMI đo ở lượt khám hoàn tất gần nhất (không gửi lên khi lưu hồ sơ).
  final BodyMeasurement? latestBody;

  /// Đủ thông tin bắt buộc để vào giao diện chính (họ tên, ngày sinh, giới tính, CCCD, địa chỉ).
  bool get isComplete =>
      fullName.trim().isNotEmpty &&
      dateOfBirth != null &&
      gender != null &&
      (identityNumber ?? '').isNotEmpty &&
      (address ?? '').isNotEmpty;

  factory PatientProfile.fromJson(Map<String, dynamic> json) => PatientProfile(
    code: json['code'] as String,
    phone: json['phone'] as String,
    fullName: (json['fullName'] as String?) ?? '',
    dateOfBirth: json['dateOfBirth'] == null ? null : DateTime.parse(json['dateOfBirth'] as String),
    gender: Gender.fromApi(json['gender'] as String?),
    address: json['address'] as String?,
    identityNumber: json['identityNumber'] as String?,
    occupation: json['occupation'] as String?,
    bloodType: json['bloodType'] as String?,
    emergencyContactName: json['emergencyContactName'] as String?,
    emergencyContactPhone: json['emergencyContactPhone'] as String?,
    emergencyContactRelation: json['emergencyContactRelation'] as String?,
    allergyNote: json['allergyNote'] as String?,
    medicalHistory: json['medicalHistory'] as String?,
    familyHistory: json['familyHistory'] as String?,
    latestBody: json['latestBody'] == null ? null : BodyMeasurement.fromJson(json['latestBody'] as Map<String, dynamic>),
  );

  /// Body cho `PUT /api/patient/profile`.
  Map<String, dynamic> toSaveJson() => {
    'fullName': fullName,
    'dateOfBirth': dateOfBirth == null ? null : _formatDate(dateOfBirth!),
    'gender': gender?.apiValue,
    'address': address,
    'identityNumber': identityNumber,
    'occupation': occupation,
    'bloodType': bloodType,
    'emergencyContactName': emergencyContactName,
    'emergencyContactPhone': emergencyContactPhone,
    'emergencyContactRelation': emergencyContactRelation,
    'allergyNote': allergyNote,
    'medicalHistory': medicalHistory,
    'familyHistory': familyHistory,
  };

  /// Bản sao chỉ đổi các trường thông tin cá nhân khai ở màn hoàn thiện hồ sơ.
  PatientProfile copyWithPersonalInfo({
    required String fullName,
    required DateTime dateOfBirth,
    required Gender gender,
    required String identityNumber,
    required String address,
    String? allergyNote,
  }) => PatientProfile(
    code: code,
    phone: phone,
    fullName: fullName,
    dateOfBirth: dateOfBirth,
    gender: gender,
    address: address,
    identityNumber: identityNumber,
    occupation: occupation,
    bloodType: bloodType,
    emergencyContactName: emergencyContactName,
    emergencyContactPhone: emergencyContactPhone,
    emergencyContactRelation: emergencyContactRelation,
    allergyNote: allergyNote,
    medicalHistory: medicalHistory,
    familyHistory: familyHistory,
    latestBody: latestBody,
  );

  /// Bản sao đầy đủ — dùng ở màn sửa hồ sơ (mọi trường ghi được).
  PatientProfile copyWith({
    required String fullName,
    required DateTime? dateOfBirth,
    required Gender? gender,
    required String? address,
    required String? identityNumber,
    required String? occupation,
    required String? bloodType,
    required String? emergencyContactName,
    required String? emergencyContactPhone,
    required String? emergencyContactRelation,
    required String? allergyNote,
    required String? medicalHistory,
    required String? familyHistory,
  }) => PatientProfile(
    code: code,
    phone: phone,
    fullName: fullName,
    dateOfBirth: dateOfBirth,
    gender: gender,
    address: address,
    identityNumber: identityNumber,
    occupation: occupation,
    bloodType: bloodType,
    emergencyContactName: emergencyContactName,
    emergencyContactPhone: emergencyContactPhone,
    emergencyContactRelation: emergencyContactRelation,
    allergyNote: allergyNote,
    medicalHistory: medicalHistory,
    familyHistory: familyHistory,
    latestBody: latestBody,
  );

  static String _formatDate(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
}
