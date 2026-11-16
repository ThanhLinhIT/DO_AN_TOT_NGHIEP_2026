import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/features/profile/models/patient_profile.dart';

Map<String, dynamic> _json({Map<String, dynamic> extra = const {}}) => {
  'code': 'BN000123',
  'phone': '0987654321',
  'fullName': '',
  'occupation': 'Giáo viên',
  ...extra,
};

void main() {
  test('hồ sơ vừa đăng ký là chưa đủ thông tin', () {
    expect(PatientProfile.fromJson(_json()).isComplete, isFalse);
  });

  test('copyWithPersonalInfo → đủ thông tin, giữ nguyên trường không sửa', () {
    final p = PatientProfile.fromJson(_json()).copyWithPersonalInfo(
      fullName: 'Lê Thị Mai',
      dateOfBirth: DateTime(1995, 5, 20),
      gender: Gender.female,
      identityNumber: '079195001234',
      address: '12 Lê Lợi, Phường Bến Thành, TP. Hồ Chí Minh',
    );
    expect(p.isComplete, isTrue);

    final body = p.toSaveJson();
    expect(body['dateOfBirth'], '1995-05-20');
    expect(body['gender'], 'Female');
    expect(body['occupation'], 'Giáo viên'); // PUT ghi đè toàn bộ — không được làm mất trường cũ
  });

  test('đọc ngày sinh và giới tính từ API', () {
    final p = PatientProfile.fromJson(_json(extra: {'dateOfBirth': '1981-03-12', 'gender': 'Male'}));
    expect(p.dateOfBirth, DateTime(1981, 3, 12));
    expect(p.gender, Gender.male);
  });

  test('đọc chỉ số đo gần nhất; không gửi lên khi lưu hồ sơ', () {
    final p = PatientProfile.fromJson(_json(extra: {
      'latestBody': {'heightCm': 175, 'weightKg': 70.5, 'bmi': 23.0, 'measuredOn': '2026-11-13'},
    }));
    expect(p.latestBody!.heightCm, 175);
    expect(p.latestBody!.weightKg, 70.5);
    expect(p.latestBody!.measuredOn, DateTime(2026, 11, 13));
    expect(p.toSaveJson().containsKey('latestBody'), isFalse);
    expect(PatientProfile.fromJson(_json()).latestBody, isNull);
  });
}
