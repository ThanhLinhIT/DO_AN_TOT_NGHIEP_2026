/// Bản rỗng cho nền tảng không phải web.
class WebPushBridge {
  /// Dữ liệu thông báo khi app được mở từ thông báo (URL có `?push=1`).
  static Map<String, String>? takeLaunchTap() => null;

  /// Người dùng chạm thông báo trong khi app đang mở ở một tab khác/ẩn (service worker gửi postMessage).
  static Stream<Map<String, String>> get taps => const Stream.empty();
}
