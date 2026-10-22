import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:signalr_netcore/signalr_client.dart';

import '../../features/notifications/data/notification_repository.dart';
import '../config/app_config.dart';
import '../storage/token_storage.dart';

/// Kết nối SignalR `/hubs/queue` của bệnh nhân (nhóm `patient-{id}` do server tự gán theo token).
///
/// - `VisitChanged` → tăng [visitRevision]; màn hình đang theo dõi lượt khám lắng nghe và tải lại.
/// - `BookingQueueChanged` (hàng đợi đặt lịch của buổi mình đã đặt đổi tiến độ) → cũng tăng [visitRevision].
/// - `Notification` → tăng [unreadCount] và phát qua [incoming] để hiện thông báo trong app.
/// Khi (kết nối lại) thành công cũng tăng [visitRevision] để đồng bộ phần đã lỡ lúc mất kết nối.
class PatientHub extends ChangeNotifier {
  PatientHub({required TokenStorage tokenStorage, required NotificationRepository notifications})
    : _tokens = tokenStorage,
      _notifications = notifications;

  final TokenStorage _tokens;
  final NotificationRepository _notifications;
  final _incoming = StreamController<AppNotification>.broadcast();
  final _seen = <int>{};

  HubConnection? _conn;
  Timer? _retry;
  bool _active = false;

  bool _connected = false;
  int _visitRevision = 0;
  int _unreadCount = 0;

  bool get connected => _connected;
  int get visitRevision => _visitRevision;
  int get unreadCount => _unreadCount;
  Stream<AppNotification> get incoming => _incoming.stream;

  /// Gọi khi vào giao diện chính.
  Future<void> start() async {
    if (_active) return;
    _active = true;
    unawaited(refreshUnread());
    await _connect();
  }

  /// Gọi khi đăng xuất.
  Future<void> stop() async {
    _active = false;
    _retry?.cancel();
    final conn = _conn;
    _conn = null;
    _setConnected(false);
    _unreadCount = 0;
    _seen.clear();
    try {
      await conn?.stop();
    } catch (_) {
      /* đã ngắt */
    }
  }

  Future<void> refreshUnread() async {
    try {
      final list = await _notifications.list();
      _unreadCount = list.where((n) => !n.isRead).length;
      notifyListeners();
    } catch (e) {
      debugPrint('[hub] unread count failed: $e');
    }
  }

  /// Màn Thông báo gọi sau khi đánh dấu đã đọc.
  void setUnread(int count) {
    if (_unreadCount == count) return;
    _unreadCount = count;
    notifyListeners();
  }

  Future<void> _connect() async {
    if (!_active) return;
    final conn =
        HubConnectionBuilder()
            .withUrl(
              '${AppConfig.apiBaseUrl}/hubs/queue',
              options: HttpConnectionOptions(accessTokenFactory: () async => (await _tokens.read()) ?? ''),
            )
            .withAutomaticReconnect(retryDelays: const [0, 2000, 5000, 10000, 20000, 30000])
            .build();

    conn.on('VisitChanged', (_) => _bumpVisit());
    conn.on('BookingQueueChanged', (_) => _bumpVisit());
    conn.on('Notification', (args) {
      final raw = args?.firstOrNull;
      if (raw is Map) {
        try {
          deliver(AppNotification.fromJson(Map<String, dynamic>.from(raw)));
          return;
        } catch (e) {
          debugPrint('[hub] bad notification payload: $e');
        }
      }
      _unreadCount++;
      _bumpVisit();
    });
    conn.onreconnecting(({error}) => _setConnected(false));
    conn.onreconnected(({connectionId}) {
      _setConnected(true);
      _bumpVisit();
      unawaited(refreshUnread());
    });
    conn.onclose(({error}) {
      _setConnected(false);
      _scheduleRetry(); // hết lượt tự kết nối lại → thử lại định kỳ
    });

    _conn = conn;
    try {
      await conn.start();
      _setConnected(true);
      _bumpVisit();
    } catch (e) {
      debugPrint('[hub] connect failed: $e');
      _setConnected(false);
      _scheduleRetry();
    }
  }

  /// Thông báo mới từ SignalR hoặc FCM (app đang mở). Cùng một thông báo có thể đến qua cả hai kênh → chỉ hiện một lần.
  void deliver(AppNotification n) {
    if (!_active) return;
    if (n.id > 0 && !_seen.add(n.id)) return;
    _incoming.add(n);
    _unreadCount++;
    _bumpVisit(); // thông báo luôn đi kèm thay đổi lượt khám/lịch hẹn
  }

  void _scheduleRetry() {
    if (!_active) return;
    _retry?.cancel();
    _retry = Timer(const Duration(seconds: 15), () {
      if (_active && !_connected) _connect();
    });
  }

  void _bumpVisit() {
    _visitRevision++;
    notifyListeners();
  }

  void _setConnected(bool v) {
    if (_connected == v) return;
    _connected = v;
    notifyListeners();
  }

  @override
  void dispose() {
    _retry?.cancel();
    _incoming.close();
    super.dispose();
  }
}
