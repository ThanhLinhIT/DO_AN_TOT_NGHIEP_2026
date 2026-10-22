import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Lưu JWT trong bộ nhớ an toàn của thiết bị (Keychain / Keystore) để mở lại app không phải đăng nhập.
class TokenStorage {
  TokenStorage([FlutterSecureStorage? storage]) : _storage = storage ?? const FlutterSecureStorage();

  static const _key = 'auth_token';
  final FlutterSecureStorage _storage;

  Future<String?> read() => _storage.read(key: _key);

  Future<void> save(String token) => _storage.write(key: _key, value: token);

  Future<void> clear() => _storage.delete(key: _key);
}
