import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';

import 'core/config/app_config.dart';
import 'core/platform/web_safe_area.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/state/auth_controller.dart';
import 'features/auth/ui/login_screen.dart';
import 'features/auth/ui/splash_screen.dart';
import 'features/shell/main_shell.dart';
import 'features/profile/ui/profile_setup_screen.dart';

class ClinicApp extends StatelessWidget {
  const ClinicApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: AppConfig.appName,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      locale: const Locale('vi'),
      supportedLocales: const [Locale('vi'), Locale('en')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      builder: (context, child) => _WebFrame(child: _WebSafeAreaScope(child: child!)),
      home: const AuthGate(),
    );
  }
}

/// Bản web trên màn hình rộng: khung app tối đa 480px giữa trang, hai bên nền xám như khung điện thoại.
class _WebFrame extends StatelessWidget {
  const _WebFrame({required this.child});

  static const maxWidth = 480.0;

  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (!kIsWeb) return child;
    return ColoredBox(
      color: const Color(0xFFDDE3EA),
      child: Center(
        child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: maxWidth), child: ClipRect(child: child)),
      ),
    );
  }
}

/// Bổ sung vùng an toàn của trình duyệt vào MediaQuery để mọi SafeArea (thanh tab, bottom sheet…) né thanh Home trên iOS.
class _WebSafeAreaScope extends StatelessWidget {
  const _WebSafeAreaScope({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<EdgeInsets>(
      valueListenable: WebSafeArea.insets,
      builder: (context, insets, _) {
        if (insets == EdgeInsets.zero) return child;
        final mq = MediaQuery.of(context);
        EdgeInsets merge(EdgeInsets a) => EdgeInsets.fromLTRB(
          a.left > insets.left ? a.left : insets.left,
          a.top > insets.top ? a.top : insets.top,
          a.right > insets.right ? a.right : insets.right,
          a.bottom > insets.bottom ? a.bottom : insets.bottom,
        );
        return MediaQuery(
          data: mq.copyWith(padding: merge(mq.padding), viewPadding: merge(mq.viewPadding)),
          child: child,
        );
      },
    );
  }
}

/// Chọn màn hình theo [AuthStatus] — nơi DUY NHẤT quyết định luồng đăng nhập.
/// Các màn chỉ gọi AuthController; khi trạng thái đổi, AuthGate tự dựng lại.
class AuthGate extends StatelessWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context) {
    final status = context.select<AuthController, AuthStatus>((a) => a.status);
    return switch (status) {
      AuthStatus.initializing => const SplashScreen(),
      AuthStatus.unauthenticated => const LoginScreen(),
      AuthStatus.needsProfile => const ProfileSetupScreen(),
      AuthStatus.authenticated => const MainShell(),
    };
  }
}
