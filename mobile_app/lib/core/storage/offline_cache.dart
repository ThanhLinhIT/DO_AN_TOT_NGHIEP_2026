import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

/// Lưu trên máy dữ liệu chỉ đọc của bệnh nhân (lịch sử khám, kết quả khám, file CLS) để xem lại khi mất mạng.
///
/// - Nằm trong thư mục riêng của app: ứng dụng khác và thư viện ảnh không thấy được.
/// - Xoá hết khi đăng xuất, để người sau dùng chung máy không xem được kết quả của người trước.
/// - Bản web không lưu (trình duyệt có thể dùng chung, không có thư mục riêng).
/// - Lỗi đọc/ghi chỉ ghi log và coi như không có bản lưu, không làm hỏng màn hình đang dùng.
class OfflineCache {
  Directory? _dir;

  Future<Directory?> _folder() async {
    if (kIsWeb) return null;
    return _dir ??= Directory('${(await getApplicationSupportDirectory()).path}/offline_cache');
  }

  Future<File?> _file(String key) async {
    final dir = await _folder();
    return dir == null ? null : File('${dir.path}/$key');
  }

  Future<Uint8List?> readBytes(String key) async {
    try {
      final file = await _file(key);
      return file != null && await file.exists() ? await file.readAsBytes() : null;
    } catch (e) {
      debugPrint('[cache] read $key failed: $e');
      return null;
    }
  }

  Future<void> writeBytes(String key, List<int> bytes) async {
    try {
      final file = await _file(key);
      if (file == null) return;
      await file.parent.create(recursive: true);
      await file.writeAsBytes(bytes, flush: true);
    } catch (e) {
      debugPrint('[cache] write $key failed: $e');
    }
  }

  Future<dynamic> readJson(String key) async {
    final bytes = await readBytes(key);
    return bytes == null ? null : jsonDecode(utf8.decode(bytes));
  }

  Future<void> writeJson(String key, Object? json) => writeBytes(key, utf8.encode(jsonEncode(json)));

  /// Xoá toàn bộ dữ liệu đã lưu (gọi khi đăng xuất).
  Future<void> clear() async {
    try {
      final dir = await _folder();
      if (dir != null && await dir.exists()) await dir.delete(recursive: true);
    } catch (e) {
      debugPrint('[cache] clear failed: $e');
    }
  }
}
