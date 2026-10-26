import 'dart:async';
import 'dart:js_interop';

import 'package:flutter/widgets.dart';
import 'package:web/web.dart' as web;

/// Đọc `env(safe-area-inset-*)` của trình duyệt qua một phần tử ẩn. Đơn vị px của CSS trùng với điểm logic của Flutter.
class WebSafeArea {
  static final ValueNotifier<EdgeInsets> insets = ValueNotifier(EdgeInsets.zero);

  static web.Element? _probe;

  static void init() {
    if (_probe != null) return;
    // Flutter tự thay thẻ viewport khi khởi động; thiếu viewport-fit=cover thì Safari báo inset bằng 0.
    final meta = web.document.querySelector('meta[name="viewport"]');
    final content = meta?.getAttribute('content') ?? '';
    if (meta != null && !content.contains('viewport-fit')) {
      meta.setAttribute('content', '$content, viewport-fit=cover');
    }

    final probe = _probe = web.document.createElement('div');
    probe.setAttribute(
      'style',
      'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;'
          'padding:env(safe-area-inset-top) env(safe-area-inset-right) '
          'env(safe-area-inset-bottom) env(safe-area-inset-left)',
    );
    web.document.body?.append(probe);

    _read();
    // Safari cập nhật inset sau khi áp viewport mới và khi xoay màn hình.
    Timer(const Duration(milliseconds: 300), _read);
    web.window.addEventListener('resize', ((web.Event _) => _read()).toJS);
    web.window.addEventListener(
      'orientationchange',
      ((web.Event _) {
        Timer(const Duration(milliseconds: 300), _read);
      }).toJS,
    );
  }

  static void _read() {
    final probe = _probe;
    if (probe == null) return;
    final s = web.window.getComputedStyle(probe);
    double px(String v) => double.tryParse(v.replaceAll('px', '')) ?? 0;
    insets.value = EdgeInsets.fromLTRB(px(s.paddingLeft), px(s.paddingTop), px(s.paddingRight), px(s.paddingBottom));
  }
}
