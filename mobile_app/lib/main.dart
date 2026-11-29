import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'app.dart';
import 'core/network/api_client.dart';
import 'core/platform/web_safe_area.dart';
import 'core/push/push_service.dart';
import 'core/realtime/patient_hub.dart';
import 'core/storage/offline_cache.dart';
import 'core/storage/token_storage.dart';
import 'features/auth/data/auth_repository.dart';
import 'features/auth/state/auth_controller.dart';
import 'features/booking/data/booking_repository.dart';
import 'features/notifications/data/notification_prefs.dart';
import 'features/notifications/data/notification_repository.dart';
import 'features/profile/data/profile_repository.dart';
import 'features/shell/main_shell.dart';
import 'features/visits/data/visit_repository.dart';

/// Khởi tạo phụ thuộc một lần tại đây (không dùng service locator) để dễ lần theo khi debug.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  WebSafeArea.init();

  final tokenStorage = TokenStorage();
  final api = ApiClient(tokenStorage: tokenStorage);
  final cache = OfflineCache();
  final notifications = NotificationRepository(api: api);
  final push = PushService(api: api);
  await push.init();
  final notificationPrefs = NotificationPrefs();
  await notificationPrefs.load();
  final authController = AuthController(
    authRepository: AuthRepository(api: api, tokenStorage: tokenStorage, cache: cache),
    profileRepository: ProfileRepository(api: api),
    push: push,
  )..restoreSession();
  api.onUnauthorized = authController.sessionExpired;

  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: authController),
        ChangeNotifierProvider(create: (_) => ShellController()),
        ChangeNotifierProvider(create: (_) => PatientHub(tokenStorage: tokenStorage, notifications: notifications)),
        Provider.value(value: authController.authRepository),
        Provider.value(value: BookingRepository(api: api)),
        Provider.value(value: VisitRepository(api: api, cache: cache)),
        Provider.value(value: notifications),
        ChangeNotifierProvider.value(value: push),
        ChangeNotifierProvider.value(value: notificationPrefs),
      ],
      child: const ClinicApp(),
    ),
  );
}
