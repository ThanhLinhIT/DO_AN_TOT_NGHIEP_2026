import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/core/utils/validators.dart';

void main() {
  group('Validators.phone', () {
    test('chấp nhận 10 số bắt đầu bằng 0, bỏ qua khoảng trắng', () {
      expect(Validators.phone('0912 345 678'), isNull);
    });
    test('từ chối sai định dạng', () {
      expect(Validators.phone(''), isNotNull);
      expect(Validators.phone('912345678'), isNotNull);
      expect(Validators.phone('09123456789'), isNotNull);
    });
  });

  test('mật khẩu mới phải đạt đủ quy tắc', () {
    expect(Validators.newPassword('Ab@1'), isNotNull); // ngắn
    expect(Validators.newPassword('abc@1234'), isNotNull); // thiếu chữ hoa
    expect(Validators.newPassword('Abc 1234@'), isNotNull); // khoảng trắng
    expect(Validators.newPassword('Mậtkhẩu@1'), isNotNull); // dấu tiếng Việt
    expect(Validators.newPassword('Abc@12345678901234567'), isNotNull); // > 20
    expect(Validators.newPassword('Abc@123'), isNull);
  });

  test('nhập lại mật khẩu phải khớp', () {
    expect(Validators.confirmPassword('', 'abc123'), 'Nhập lại mật khẩu');
    expect(Validators.confirmPassword('abc124', 'abc123'), 'Mật khẩu nhập lại không khớp');
    expect(Validators.confirmPassword('abc123', 'abc123'), isNull);
  });

  test('họ tên cần ít nhất 2 từ', () {
    expect(Validators.fullName('Mai'), isNotNull);
    expect(Validators.fullName('  Lê   Mai '), isNull);
  });

  test('CCCD đúng 12 chữ số', () {
    expect(Validators.cccd('07919500123'), isNotNull);
    expect(Validators.cccd('07919500123a'), isNotNull);
    expect(Validators.cccd('079195001234'), isNull);
  });
}
