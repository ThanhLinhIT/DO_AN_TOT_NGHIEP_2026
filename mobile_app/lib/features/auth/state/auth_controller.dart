import 'package:flutter/foundation.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/push/push_service.dart';
import '../../profile/data/profile_repository.dart';
import '../../profile/models/patient_profile.dart';
import '../data/auth_repository.dart';
import '../models/auth_user.dart';

/// Các bước của luồng xác thực. [AuthGate] đọc giá trị này để chọn màn hình.
enum AuthStatus {
  /// Đang kiểm tra token đã lưu khi mở app.
  initializing,

  /// Chưa đăng nhập → màn Đăng nhập / Đăng ký.
  unauthenticated,

  /// Đã đăng nhập nhưng hồ sơ thiếu thông tin bắt buộc → màn Thông tin cá nhân (không bỏ qua được).
  needsProfile,

  /// Đủ điều kiện vào giao diện chính.
  authenticated,
}

/// Trạng thái đăng nhập của cả app. Màn hình gọi các hàm bên dưới;
/// lỗi API được ném lại dạng [ApiException] để màn hình tự hiển thị.
class AuthController extends ChangeNotifier {
  AuthController({
    required AuthRepository authRepository,
    required ProfileRepository profileRepository,
    PushService? push,
  }) : _auth = authRepository,
       _profiles = profileRepository,
       _push = push;

  final AuthRepository _auth;

  /// Dùng cho các màn cần gọi API tài khoản trực tiếp (đổi mật khẩu).
  AuthRepository get authRepository => _auth;
  final ProfileRepository _profiles;
  final PushService? _push;

  AuthStatus _status = AuthStatus.initializing;
  AuthUser? _user;
  PatientProfile? _profile;

  AuthStatus get status => _status;
  AuthUser? get user => _user;
  PatientProfile? get profile => _profile;

  /// Gọi một lần khi mở app: khôi phục phiên từ token đã lưu.
  Future<void> restoreSession() async {
    try {
      final user = await _auth.currentUser();
      if (user == null || !user.isPatient) {
        await _auth.logout();
        return _setStatus(AuthStatus.unauthenticated);
      }
      await _enter(user);
    } on ApiException catch (e) {
      debugPrint('[auth] restore session failed: $e');
      if (e.isUnauthorized) await _auth.logout(); // token hết hạn
      _setStatus(AuthStatus.unauthenticated);
    }
  }

  Future<void> login({required String phone, required String password}) async {
    final user = await _auth.login(phone: phone, password: password);
    if (!user.isPatient) {
      await _auth.logout();
      throw const ApiException(
        code: 'NOT_PATIENT',
        message: 'Tài khoản nhân viên không dùng được app bệnh nhân. Vui lòng đăng nhập trên web.',
      );
    }
    await _enter(user);
  }

  Future<void> register({required String phone, required String password}) async {
    final user = await _auth.register(phone: phone, password: password);
    await _enter(user);
  }

  /// Lưu thông tin cá nhân ở màn hoàn thiện hồ sơ rồi vào giao diện chính.
  Future<void> saveProfile(PatientProfile updated) async {
    _profile = await _profiles.updateProfile(updated);
    _setStatus(_profile!.isComplete ? AuthStatus.authenticated : AuthStatus.needsProfile);
  }

  /// Phiên hết hạn giữa chừng (API trả 401): xóa token, về màn đăng nhập kèm lời nhắc.
  Future<void> sessionExpired() async {
    if (_status != AuthStatus.authenticated && _status != AuthStatus.needsProfile) return;
    sessionMessage = 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.';
    await logout(notifyServer: false);
  }

  /// Lời nhắc hiển thị một lần ở màn đăng nhập (VD: phiên hết hạn).
  String? sessionMessage;

  /// [notifyServer] = false khi phiên đã hết hạn (không gọi được API nữa).
  Future<void> logout({bool notifyServer = true}) async {
    await _push?.detach(notifyServer: notifyServer); // trước khi xoá token đăng nhập — cần token để gọi API
    await _auth.logout();
    _user = null;
    _profile = null;
    _setStatus(AuthStatus.unauthenticated);
  }

  /// Sau khi có token: tải hồ sơ để biết cần khai báo thêm hay vào thẳng giao diện chính.
  Future<void> _enter(AuthUser user) async {
    _user = user;
    _profile = await _profiles.getProfile();
    _setStatus(_profile!.isComplete ? AuthStatus.authenticated : AuthStatus.needsProfile);
  }

  void _setStatus(AuthStatus status) {
    debugPrint('[auth] $_status → $status');
    _status = status;
    notifyListeners();
  }
}
