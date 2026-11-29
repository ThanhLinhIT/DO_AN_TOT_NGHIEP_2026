import 'dart:async';
import 'dart:js_interop';

import 'package:web/web.dart' as web;

/// Cầu nối với trình duyệt cho thông báo đẩy bản web. Xem web/firebase-messaging-sw.js.
class WebPushBridge {
  static const _dataKeys = ['notificationId', 'type', 'visitId', 'appointmentId'];

  /// App được service worker mở từ thông báo: URL dạng `/?push=1&visitId=..`. Đọc một lần rồi xoá khỏi thanh địa chỉ
  /// để tải lại trang không điều hướng lần nữa.
  static Map<String, String>? takeLaunchTap() {
    final q = Uri.base.queryParameters;
    if (q['push'] != '1') return null;
    final data = {
      for (final k in _dataKeys)
        if (q[k] != null) k: q[k]!,
    };
    final clean = Uri.base.replace(queryParameters: const {}).toString().replaceFirst('?', '');
    web.window.history.replaceState(null, '', clean);
    return data;
  }

  static StreamController<Map<String, String>>? _taps;

  /// Tin `clinic-push-tap` do service worker gửi khi người dùng chạm thông báo lúc app đang mở.
  static Stream<Map<String, String>> get taps {
    if (_taps != null) return _taps!.stream;
    final c = _taps = StreamController<Map<String, String>>.broadcast();
    final sw = web.window.navigator.serviceWorker;
    sw.addEventListener(
      'message',
      ((web.MessageEvent e) {
        final msg = e.data.dartify();
        if (msg is! Map || msg['type'] != 'clinic-push-tap') return;
        final data = msg['data'];
        if (data is! Map) return;
        c.add({
          for (final k in _dataKeys)
            if (data[k] != null) k: '${data[k]}',
        });
      }).toJS,
    );
    return c.stream;
  }
}
