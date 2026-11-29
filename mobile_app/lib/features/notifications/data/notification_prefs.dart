import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'notification_repository.dart';

/// Tuỳ chọn thông báo của người dùng, lưu trên máy (màn Cài đặt thông báo).
///
/// Phạm vi tác dụng: dải thông báo hiện trong ứng dụng ([allows]) và âm thanh / rung của màn "Đến lượt bạn".
/// Thông báo đẩy của hệ thống khi ứng dụng đã đóng do máy chủ gửi nên không lọc được ở đây.
/// "Đến lượt khám" không có công tắc: luôn báo để bệnh nhân không lỡ lượt.
class NotificationPrefs extends ChangeNotifier {
  NotificationPrefs([FlutterSecureStorage? storage]) : _storage = storage ?? const FlutterSecureStorage();

  static const _key = 'notification_prefs';
  final FlutterSecureStorage _storage;

  bool _nearTurn = true;
  bool _results = true;
  bool _reminders = true;
  bool _sound = true;
  bool _vibrate = true;

  bool get nearTurn => _nearTurn;
  bool get results => _results;
  bool get reminders => _reminders;
  bool get sound => _sound;
  bool get vibrate => _vibrate;

  /// Đọc tuỳ chọn đã lưu; lỗi đọc thì giữ mặc định (bật hết).
  Future<void> load() async {
    try {
      final raw = await _storage.read(key: _key);
      if (raw == null || raw.length != 5) return;
      _nearTurn = raw[0] == '1';
      _results = raw[1] == '1';
      _reminders = raw[2] == '1';
      _sound = raw[3] == '1';
      _vibrate = raw[4] == '1';
      notifyListeners();
    } catch (e) {
      debugPrint('[prefs] không đọc được tuỳ chọn thông báo: $e');
    }
  }

  /// Có hiện dải thông báo trong ứng dụng cho loại này không.
  bool allows(NotificationKind kind) => switch (kind) {
    NotificationKind.nearTurn => _nearTurn,
    NotificationKind.clsOrdered || NotificationKind.clsFileAdded || NotificationKind.completed => _results,
    NotificationKind.recheckReminder || NotificationKind.arrivalReminder => _reminders,
    _ => true,
  };

  void setNearTurn(bool v) => _update(() => _nearTurn = v);
  void setResults(bool v) => _update(() => _results = v);
  void setReminders(bool v) => _update(() => _reminders = v);
  void setSound(bool v) => _update(() => _sound = v);
  void setVibrate(bool v) => _update(() => _vibrate = v);

  void _update(VoidCallback change) {
    change();
    notifyListeners();
    final raw = [_nearTurn, _results, _reminders, _sound, _vibrate].map((b) => b ? '1' : '0').join();
    _storage.write(key: _key, value: raw).catchError((Object e) {
      debugPrint('[prefs] không lưu được tuỳ chọn thông báo: $e');
    });
  }
}
