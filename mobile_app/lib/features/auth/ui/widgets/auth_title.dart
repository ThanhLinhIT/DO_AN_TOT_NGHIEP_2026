import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';

/// Tiêu đề lớn + dòng mô tả xám ở đầu màn Đăng nhập / Đăng ký.
class AuthTitle extends StatelessWidget {
  const AuthTitle({super.key, required this.title, required this.subtitle});

  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, letterSpacing: -0.3, color: AppColors.text),
        ),
        const SizedBox(height: 4),
        Text(subtitle, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.5)),
      ],
    );
  }
}
