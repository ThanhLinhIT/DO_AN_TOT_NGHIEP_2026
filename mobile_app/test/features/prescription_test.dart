import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/features/visits/models/prescription.dart';

void main() {
  test('tách đơn theo mẫu của web bác sĩ', () {
    final meds = Prescription.parse(
      '1. Omeprazole 20mg — 14 viên — sáng 1 viên trước ăn 30 phút\n'
      '2. Paracetamol 500mg — 10 viên — uống khi đau, cách nhau ≥ 6 giờ\n',
    );
    expect(meds, hasLength(2));
    expect(meds[0].name, 'Omeprazole 20mg');
    expect(meds[0].quantity, '14 viên');
    expect(meds[0].usage, 'Sáng 1 viên trước ăn 30 phút');
    expect(meds[0].doses, {DayPart.morning: '1'});
    expect(meds[1].doses, isEmpty);
  });

  test('hàm lượng tách bằng gạch được ghép vào tên, nhiều cữ trong ngày', () {
    final m = Prescription.parse('Amoxicillin – 500mg — 20 viên — sáng 1, chiều 1, tối 1 sau ăn').single;
    expect(m.name, 'Amoxicillin 500mg');
    expect(m.quantity, '20 viên');
    expect(m.doses, {DayPart.morning: '1', DayPart.afternoon: '1', DayPart.evening: '1'});
  });

  test('dòng chỉ có tên + cách dùng, dòng tự do', () {
    final meds = Prescription.parse('Gaviscon — uống sau ăn trưa\nNghỉ ngơi, uống nhiều nước');
    expect(meds[0].name, 'Gaviscon');
    expect(meds[0].usage, 'Uống sau ăn trưa');
    expect(meds[0].doses.keys, [DayPart.noon]);
    expect(meds[1].name, 'Nghỉ ngơi, uống nhiều nước');
    expect(meds[1].quantity, isNull);
  });

  test('đoạn bắt đầu bằng "2 viên/ngày" là cách dùng, không phải số lượng', () {
    final m = Prescription.parse('Amoxicillin 500mg — 2 viên/ngày, sáng 1 viên, tối 1 viên, 7 ngày').single;
    expect(m.name, 'Amoxicillin 500mg');
    expect(m.quantity, isNull);
    expect(m.usage, '2 viên/ngày, sáng 1 viên, tối 1 viên, 7 ngày');
    expect(m.doses, {DayPart.morning: '1', DayPart.evening: '1'});
  });

  test('đánh giá sinh hiệu', () {
    expect(Rating.bloodPressure(135, 85).label, 'Hơi cao');
    expect(Rating.bloodPressure(118, 76).label, 'Bình thường');
    expect(Rating.temperature(38.2).label, 'Sốt');
    expect(Rating.bmi(22.1).label, 'Bình thường');
  });
}
