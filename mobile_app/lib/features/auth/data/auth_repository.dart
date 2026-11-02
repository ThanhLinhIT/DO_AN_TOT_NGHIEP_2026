import '../../../core/network/api_client.dart';
import '../../../core/storage/offline_cache.dart';
import '../../../core/storage/token_storage.dart';
import '../../../core/utils/validators.dart';
import '../models/auth_user.dart';

/// Gọi API `/api/auth/*` và quản lý token. Không giữ trạng thái UI.
class AuthRepository {
  AuthRepository({required ApiClient api, required TokenStorage tokenStorage, required OfflineCache cache})
    : _api = api,
      _tokenStorage = tokenStorage,
      _cache = cache;

  final ApiClient _api;
  final TokenStorage _tokenStorage;
  final OfflineCache _cache;

  Future<AuthUser> login({required String phone, required String password}) =>
      _authenticate('/api/auth/login', phone: phone, password: password);

  /// Đăng ký chỉ cần SĐT + mật khẩu; họ tên và thông tin khác khai ở bước hồ sơ.
  Future<AuthUser> register({required String phone, required String password}) =>
      _authenticate('/api/auth/register', phone: phone, password: password);

  /// Người dùng của token đã lưu, hoặc null nếu chưa đăng nhập.
  Future<AuthUser?> currentUser() async {
    if (await _tokenStorage.read() == null) return null;
    final json = await _api.get('/api/auth/me') as Map<String, dynamic>;
    return AuthUser.fromJson(json);
  }

  /// Xoá token và kết quả khám đã lưu trên máy (người sau dùng chung máy không xem được).
  Future<void> logout() async {
    await _tokenStorage.clear();
    await _cache.clear();
  }

  /// Đổi mật khẩu của tài khoản đang đăng nhập (token giữ nguyên).
  Future<void> changePassword({required String current, required String next}) =>
      _api.post('/api/auth/change-password', body: {'currentPassword': current, 'newPassword': next});

  Future<AuthUser> _authenticate(String path, {required String phone, required String password}) async {
    final json =
        await _api.post(path, body: {'phone': Validators.normalizePhone(phone), 'password': password})
            as Map<String, dynamic>;
    await _tokenStorage.save(json['token'] as String);
    return AuthUser.fromJson(json['user'] as Map<String, dynamic>);
  }
}
