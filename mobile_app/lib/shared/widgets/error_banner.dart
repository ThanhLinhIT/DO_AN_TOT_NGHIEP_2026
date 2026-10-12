import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// Dải báo lỗi từ máy chủ (sai mật khẩu, SĐT đã đăng ký, mất mạng...). Ẩn khi [message] null.
class ErrorBanner extends StatelessWidget {
  const ErrorBanner(this.message, {super.key});

  final String? message;

  @override
  Widget build(BuildContext context) {
    if (message == null) return const SizedBox.shrink();
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: AppColors.dangerTint,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.danger.withValues(alpha: 0.25)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.error_outline, size: 18, color: AppColors.danger),
          const SizedBox(width: 8),
          Expanded(child: Text(message!, style: const TextStyle(fontSize: 13, color: AppColors.danger, height: 1.4))),
        ],
      ),
    );
  }
}
