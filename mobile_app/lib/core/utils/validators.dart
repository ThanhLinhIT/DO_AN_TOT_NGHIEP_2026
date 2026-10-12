/// Kiểm tra dữ liệu nhập — cùng quy tắc với backend (Dtos/AuthDtos.cs, Dtos/PatientDtos.cs).
/// Mỗi hàm trả về câu báo lỗi, hoặc null nếu hợp lệ (đúng chữ ký `validator` của TextFormField).
class Validators {
  Validators._();

  static final _phone = RegExp(r'^0\d{9}$');
  static final _cccd = RegExp(r'^\d{12}$');

  /// Bỏ khoảng trắng người dùng gõ kèm: "0912 345 678" → "0912345678".
  static String normalizePhone(String value) => value.replaceAll(RegExp(r'\s'), '');

  static String? phone(String? value) {
    final v = normalizePhone(value ?? '');
    if (v.isEmpty) return 'Nhập số điện thoại';
    if (!_phone.hasMatch(v)) return 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0';
    return null;
  }

  static String? loginPassword(String? value) => (value ?? '').isEmpty ? 'Nhập mật khẩu' : null;

  /// Mật khẩu khi đăng ký: phải đạt mọi quy tắc trong [passwordRules] (backend kiểm tra lại y hệt).
  static String? newPassword(String? value) {
    if ((value ?? '').isEmpty) return 'Nhập mật khẩu';
    final failed = passwordRules.where((r) => !r.isMet(value!));
    return failed.isEmpty ? null : 'Mật khẩu chưa đạt: ${failed.first.label.toLowerCase()}';
  }

  static String? confirmPassword(String? value, String password) {
    if ((value ?? '').isEmpty) return 'Nhập lại mật khẩu';
    if (value != password) return 'Mật khẩu nhập lại không khớp';
    return null;
  }

  static String? fullName(String? value) {
    final words = (value ?? '').trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty);
    return words.length < 2 ? 'Nhập đầy đủ họ và tên như trên CCCD' : null;
  }

  static String? cccd(String? value) => _cccd.hasMatch(value ?? '') ? null : 'Số CCCD gồm đúng 12 chữ số';

  static String? required(String? value, String message) => (value ?? '').trim().isEmpty ? message : null;
}

/// Một quy tắc mật khẩu — vừa dùng để kiểm tra, vừa hiển thị thành danh sách dưới ô mật khẩu.
class PasswordRule {
  const PasswordRule(this.label, this.isMet);

  final String label;
  final bool Function(String value) isMet;
}

final passwordRules = <PasswordRule>[
  PasswordRule('Phải dài 6–20 ký tự', (v) => v.length >= 6 && v.length <= 20),
  PasswordRule(
    'Bao gồm chữ hoa, chữ thường, ký tự đặc biệt và số',
    (v) =>
        RegExp(r'[a-z]').hasMatch(v) &&
        RegExp(r'[A-Z]').hasMatch(v) &&
        RegExp(r'\d').hasMatch(v) &&
        RegExp(r'[^A-Za-z0-9]').hasMatch(v),
  ),
  // Chỉ cho ký tự ASCII in được (! đến ~): loại khoảng trắng và chữ có dấu.
  PasswordRule('Không có khoảng trắng hoặc dấu tiếng Việt', (v) => v.isNotEmpty && RegExp(r'^[!-~]+$').hasMatch(v)),
];
