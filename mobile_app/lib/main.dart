import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'app.dart';
import 'core/network/api_client.dart';
import 'core/storage/token_storage.dart';
import 'features/auth/data/auth_repository.dart';
import 'features/auth/state/auth_controller.dart';
import 'features/profile/data/profile_repository.dart';

/// Khởi tạo phụ thuộc một lần tại đây (không dùng service locator) để dễ lần theo khi debug.
void main() {
  WidgetsFlutterBinding.ensureInitialized();

  final tokenStorage = TokenStorage();
  final api = ApiClient(tokenStorage: tokenStorage);
  final authController = AuthController(
    authRepository: AuthRepository(api: api, tokenStorage: tokenStorage),
    profileRepository: ProfileRepository(api: api),
  )..restoreSession();
  api.onUnauthorized = authController.sessionExpired;

  runApp(ChangeNotifierProvider.value(value: authController, child: const ClinicApp()));
}
