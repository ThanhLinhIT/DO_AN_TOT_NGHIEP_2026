import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import '../../features/notifications/data/notification_repository.dart';
import '../network/api_client.dart';
import 'web_push_bridge.dart';

/// Trạng thái quyền nhận thông báo đẩy trên thiết bị / trình duyệt này.
enum PushPermission {
  /// Không hỗ trợ (chưa cấu hình Firebase, iOS native, trình duyệt không có Web Push).
  unsupported,

  /// Chưa hỏi. Trên web phải hỏi khi người dùng bấm nút (yêu cầu của trình duyệt).
  notDetermined,
  granted,
  denied,
}

/// Thông báo đẩy qua Firebase Cloud Messaging — kênh bổ sung cho SignalR khi app chạy nền hoặc đã tắt.
///
/// - Android: hệ điều hành tự hiện thông báo khi app ở nền / đã tắt; chạm vào → [taps].
/// - Web: service worker `web/firebase-messaging-sw.js`
///   hiện thông báo khi trang đóng / ẩn; chạm vào → mở hoặc đưa app lên rồi báo qua [taps].
/// - App đang mở: không hiện thông báo hệ thống; nội dung phát qua [foreground] để hiện dải thông báo trong app
///   (PatientHub bỏ qua nếu SignalR đã giao cùng thông báo đó).
/// Thiếu cấu hình Firebase → [available] = false, app vẫn chạy bình thường (chỉ SignalR).
class PushService extends ChangeNotifier {
  PushService({required ApiClient api}) : _api = api;

  /// Cấu hình Web app trên Firebase (Project settings → Your apps → Web app benh nhan), truyền khi build:
  ///   flutter run -d chrome --dart-define-from-file=firebase.local.json   (mẫu: firebase.example.json)
  /// Không commit giá trị thật. Android đọc cấu hình từ google-services.json nên không cần.
  static const _webOptions = FirebaseOptions(
    apiKey: String.fromEnvironment('FIREBASE_API_KEY'),
    authDomain: String.fromEnvironment('FIREBASE_AUTH_DOMAIN'),
    projectId: String.fromEnvironment('FIREBASE_PROJECT_ID'),
    storageBucket: String.fromEnvironment('FIREBASE_STORAGE_BUCKET'),
    messagingSenderId: String.fromEnvironment('FIREBASE_MESSAGING_SENDER_ID'),
    appId: String.fromEnvironment('FIREBASE_WEB_APP_ID'),
  );

  /// Khoá Web Push (VAPID) — Project settings → Cloud Messaging → Web Push certificates.
  static const _vapidKey = String.fromEnvironment('FIREBASE_VAPID_KEY');

  /// Kênh sang MainActivity.kt để mở Cài đặt thông báo của ứng dụng.
  static const _settingsChannel = MethodChannel('vn.clinic/settings');

  final ApiClient _api;
  final _taps = StreamController<AppNotification>.broadcast();
  final _foreground = StreamController<AppNotification>.broadcast();
  final List<StreamSubscription<dynamic>> _subs = [];

  bool _available = false;
  bool _attached = false;
  bool _subscribed = false;
  AppLifecycleListener? _lifecycle;
  PushPermission _permission = PushPermission.unsupported;
  AppNotification? _pendingTap;

  bool get available => _available;
  PushPermission get permission => _permission;

  /// Người dùng chạm vào thông báo hệ thống.
  Stream<AppNotification> get taps => _taps.stream;

  /// Thông báo FCM đến khi app đang mở.
  Stream<AppNotification> get foreground => _foreground.stream;

  /// Gọi một lần trong main(), trước runApp.
  Future<void> init() async {
    if (!kIsWeb && defaultTargetPlatform != TargetPlatform.android) return;
    if (kIsWeb && (_webOptions.apiKey.isEmpty || _vapidKey.isEmpty)) {
      debugPrint('[push] thiếu cấu hình Firebase web (--dart-define-from-file), tắt thông báo đẩy');
      return;
    }
    try {
      await Firebase.initializeApp(options: kIsWeb ? _webOptions : null);
      _available = await FirebaseMessaging.instance.isSupported();
    } catch (e) {
      debugPrint('[push] Firebase chưa cấu hình, tắt thông báo đẩy: $e');
      return;
    }
    if (!_available) {
      debugPrint('[push] trình duyệt không hỗ trợ Web Push');
      return;
    }
    _permission = PushPermission.notDetermined;
    FirebaseMessaging.onMessage.listen((m) => _foreground.add(_fromRemote(m)));
    if (kIsWeb) {
      final launch = WebPushBridge.takeLaunchTap();
      if (launch != null) _pendingTap = _fromData(launch);
      WebPushBridge.taps.listen((d) => _emitTap(_fromData(d)));
    } else {
      FirebaseMessaging.onMessageOpenedApp.listen((m) => _emitTap(_fromRemote(m)));
      // App đang tắt hẳn, mở lên do chạm vào thông báo
      final initial = await FirebaseMessaging.instance.getInitialMessage();
      if (initial != null) _pendingTap = _fromRemote(initial);
    }
  }

  /// Thông báo đã chạm lúc app còn tắt — giao diện chính lấy một lần sau khi dựng xong.
  AppNotification? takePendingTap() {
    final t = _pendingTap;
    _pendingTap = null;
    return t;
  }

  /// Sau khi vào giao diện chính. Android: xin quyền (Android 13+) rồi đăng ký ngay.
  /// Web: chỉ đăng ký nếu trình duyệt đã cho phép từ trước; chưa hỏi thì chờ người dùng bấm "Bật thông báo" ([enable]).
  Future<void> attach() async {
    if (!_available || _attached) return;
    _attached = true;
    _lifecycle = AppLifecycleListener(onResume: () => unawaited(refresh()));
    try {
      final messaging = FirebaseMessaging.instance;
      final status =
          kIsWeb
              ? (await messaging.getNotificationSettings()).authorizationStatus
              : (await messaging.requestPermission()).authorizationStatus;
      _applyStatus(status);
      if (_permission == PushPermission.granted) await _subscribe();
    } catch (e) {
      debugPrint('[push] đăng ký token thất bại: $e');
    }
  }

  /// Nút "Bật thông báo" — phải gọi trực tiếp trong thao tác bấm của người dùng (trình duyệt chặn nếu tự hỏi).
  Future<void> enable() async {
    if (!_available) return;
    try {
      final settings = await FirebaseMessaging.instance.requestPermission();
      _applyStatus(settings.authorizationStatus);
      if (_permission == PushPermission.granted) await _subscribe();
    } catch (e) {
      debugPrint('[push] xin quyền thất bại: $e');
    }
  }

  /// Đọc lại quyền hiện tại — người dùng có thể vừa bật / tắt trong Cài đặt rồi quay lại app.
  /// Không hỏi quyền, chỉ cập nhật trạng thái và đăng ký token nếu vừa được cho phép.
  Future<void> refresh() async {
    if (!_available || !_attached) return;
    try {
      final settings = await FirebaseMessaging.instance.getNotificationSettings();
      _applyStatus(settings.authorizationStatus);
      if (_permission == PushPermission.granted) await _subscribe();
    } catch (e) {
      debugPrint('[push] đọc lại quyền thất bại: $e');
    }
  }

  /// Android: mở trang Thông báo của ứng dụng trong Cài đặt để bật lại sau khi đã từ chối.
  Future<void> openSettings() async {
    if (kIsWeb) return;
    try {
      await _settingsChannel.invokeMethod<void>('openNotificationSettings');
    } catch (e) {
      debugPrint('[push] không mở được Cài đặt: $e');
    }
  }

  /// Đăng xuất: ngừng nhận thông báo của tài khoản này trên máy.
  /// [notifyServer] = false khi phiên đã hết hạn (gọi API sẽ lại 401) — xoá token cục bộ là đủ,
  /// server sẽ tự gỡ token hỏng ở lần gửi tiếp theo.
  Future<void> detach({bool notifyServer = true}) async {
    if (!_available || !_attached) return;
    _attached = false;
    _lifecycle?.dispose();
    _lifecycle = null;
    final wasSubscribed = _subscribed;
    _subscribed = false;
    for (final s in _subs) {
      await s.cancel();
    }
    _subs.clear();
    if (!wasSubscribed) return;
    if (notifyServer) {
      try {
        await _api.delete('/api/patient/push-token').timeout(const Duration(seconds: 3)); // không bắt chờ khi đăng xuất
      } catch (e) {
        debugPrint('[push] gỡ token trên server thất bại: $e');
      }
    }
    try {
      await FirebaseMessaging.instance.deleteToken();
    } catch (e) {
      debugPrint('[push] xoá token cục bộ thất bại: $e');
    }
  }

  Future<void> _subscribe() async {
    if (_subscribed) return;
    final messaging = FirebaseMessaging.instance;
    final token = await messaging.getToken(vapidKey: kIsWeb ? _vapidKey : null);
    if (token == null) return;
    _subscribed = true;
    await _register(token);
    _subs.add(messaging.onTokenRefresh.listen(_register));
  }

  Future<void> _register(String token) async {
    try {
      await _api.put('/api/patient/push-token', body: {'token': token});
      debugPrint('[push] đã đăng ký token');
    } catch (e) {
      debugPrint('[push] gửi token lên server thất bại: $e');
    }
  }

  void _applyStatus(AuthorizationStatus s) {
    final p = switch (s) {
      AuthorizationStatus.authorized || AuthorizationStatus.provisional => PushPermission.granted,
      AuthorizationStatus.notDetermined => PushPermission.notDetermined,
      _ => PushPermission.denied, // denied, deniedPermanently
    };
    if (p == PushPermission.denied) debugPrint('[push] người dùng không cho phép thông báo');
    if (p == _permission) return;
    _permission = p;
    notifyListeners();
  }

  void _emitTap(AppNotification n) {
    if (_taps.hasListener) {
      _taps.add(n);
    } else {
      _pendingTap = n;
    }
  }

  static AppNotification _fromRemote(RemoteMessage m) => _fromData(
    m.data.map((k, v) => MapEntry(k, '$v')),
    title: m.notification?.title,
    body: m.notification?.body,
    sentAt: m.sentTime,
  );

  static AppNotification _fromData(Map<String, String> d, {String? title, String? body, DateTime? sentAt}) =>
      AppNotification(
        id: int.tryParse(d['notificationId'] ?? '') ?? 0,
        kind: NotificationKind.fromApi(d['type']),
        title: title ?? '',
        body: body ?? '',
        visitId: int.tryParse(d['visitId'] ?? ''),
        appointmentId: int.tryParse(d['appointmentId'] ?? ''),
        isRead: false,
        createdAt: sentAt ?? DateTime.now(),
      );
}
