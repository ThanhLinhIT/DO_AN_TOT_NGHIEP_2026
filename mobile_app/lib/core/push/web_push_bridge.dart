/// Phần riêng cho bản web của thông báo đẩy (đọc URL, nhận tin từ service worker).
/// Trên Android/iOS native dùng bản rỗng.
library;

export 'web_push_bridge_stub.dart' if (dart.library.js_interop) 'web_push_bridge_web.dart';
