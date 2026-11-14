import 'package:flutter/material.dart';

/// Bảng màu đồng bộ với web (web/DESIGN.md) và bản mẫu QLPhongKham.
class AppColors {
  AppColors._();

  static const primary = Color(0xFF1A73D9); // xanh nước biển (mẫu QLPhongKham v6)
  static const primaryTint = Color(0xFFEAF3FD);
  static const primaryDeep = Color(0xFF1462C2); // đầu đậm của nền chuyển màu trên thẻ chính
  static const nav = Color(0xFF0A2F57);

  static const text = Color(0xFF0D253D);
  static const textSecondary = Color(0xFF425466);
  static const textMuted = Color(0xFF66758A);

  /// Nền trang: trắng. Thẻ tách khối bằng viền [cardBorder] + bóng nhẹ.
  static const page = Colors.white;
  static const cardBorder = Color(0xFFE3E8EF);

  /// Nền xám nhạt của ô phụ nằm trong thẻ (không dùng làm nền trang).
  static const background = Color(0xFFF3F6F9);
  static const inputFill = Color(0xFFF8FAFB);
  static const border = Color(0xFFE3E8EE);
  static const inputBorder = Color(0xFFD0D5DD);

  static const primaryDark = Color(0xFF0F54A8);
  static const borderStrong = Color(0xFFCFD8E3);
  static const orange = Color(0xFFB45309);
  static const orangeTint = Color(0xFFFDF1E4);
  static const violet = Color(0xFF5B4FB0);
  static const cyan = Color(0xFF0E7C96);

  static const success = Color(0xFF1A7F5A);
  static const successTint = Color(0xFFE8F5EF);
  static const warning = Color(0xFF9A6700);
  static const warningTint = Color(0xFFFDF5E1);
  static const danger = Color(0xFFC8323C);
  static const dangerTint = Color(0xFFFCECEE);
}
