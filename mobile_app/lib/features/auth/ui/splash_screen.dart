import 'package:flutter/material.dart';

import '../../../core/config/app_config.dart';
import '../../../core/theme/app_colors.dart';
import '../../../shared/widgets/brand_logo.dart';

/// Màn khởi động: hiện trong lúc kiểm tra phiên đăng nhập đã lưu.
class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.page,
      body: SafeArea(
        child: Column(
          children: [
            const Spacer(),
            const BrandLogo(size: 84),
            const SizedBox(height: 16),
            const Text.rich(
              TextSpan(
                children: [
                  TextSpan(text: 'TL ', style: TextStyle(color: AppColors.text)),
                  TextSpan(text: 'Health', style: TextStyle(color: AppColors.primary)),
                ],
              ),
              style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800, letterSpacing: -0.5, height: 1.1),
            ),
            const SizedBox(height: 4),
            const Text(
              'Y TẾ SỐ',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                letterSpacing: 3.5,
                color: AppColors.textMuted,
              ),
            ),
            const Spacer(),
            const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4)),
            const SizedBox(height: 12),
            const Text(
              'Đang kiểm tra phiên đăng nhập…',
              style: TextStyle(fontSize: 13, color: AppColors.textSecondary),
            ),
            const SizedBox(height: 2),
            const Text('Phiên bản ${AppConfig.appVersion}', style: TextStyle(fontSize: 13, color: AppColors.textMuted)),
            const SizedBox(height: 28),
          ],
        ),
      ),
    );
  }
}
