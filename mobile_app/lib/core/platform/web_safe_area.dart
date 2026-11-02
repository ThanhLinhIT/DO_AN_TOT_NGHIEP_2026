/// Vùng an toàn (tai thỏ, thanh Home) khi chạy bản web trên iOS, nhất là khi "Thêm vào MH chính".
/// Flutter web không tự đọc các giá trị này nên SafeArea luôn nhận 0. Trên native dùng bản rỗng.
library;

export 'web_safe_area_stub.dart' if (dart.library.js_interop) 'web_safe_area_web.dart';
