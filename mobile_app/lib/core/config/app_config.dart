import 'package:flutter/foundation.dart';

/// Cấu hình chạy app. Đổi địa chỉ API khi build:
///   flutter run --dart-define=API_BASE_URL=http://192.168.1.10:5088
class AppConfig {
  AppConfig._();

  static const _fromEnv = String.fromEnvironment('API_BASE_URL');

  /// Android emulator gọi máy host qua 10.0.2.2; web / desktop / iOS simulator dùng localhost.
  static String get apiBaseUrl {
    if (_fromEnv.isNotEmpty) return _fromEnv;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) return 'http://10.0.2.2:5088';
    return 'http://localhost:5088';
  }

  static const requestTimeout = Duration(seconds: 15);

  /// Phiên bản hiển thị ở màn Đăng nhập và Tài khoản — phải khớp `version` trong pubspec.yaml
  /// (test/core/app_config_test.dart kiểm tra).
  static const appVersion = '1.2.2';
  static const founder = 'THANHLINHIT';

  /// Tên thương hiệu: đầy đủ (tiêu đề, giới thiệu) và ngắn (dưới icon trên màn hình chính).
  static const appName = 'TL Health - Y Tế Số';
  static const appShortName = 'TL Health';
}
