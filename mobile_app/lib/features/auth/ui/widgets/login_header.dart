import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../shared/widgets/brand_logo.dart';

/// Phần đầu màn Đăng nhập: ảnh chụp thật quầy tiếp đón phủ lớp xanh thương hiệu, logo và lời giới thiệu chữ trắng.
/// Logo giống hệt màn Khởi động, đặt thẳng trên ảnh (không nền, không viền).
class LoginHeader extends StatelessWidget {
  const LoginHeader({super.key});

  static const _image = 'assets/images/login_hero.jpg';

  @override
  Widget build(BuildContext context) {
    final topInset = MediaQuery.paddingOf(context).top;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: 252 + topInset),
        child: Stack(
          children: [
            // Lệch trái, phóng to để lấy quầy tiếp đón và tránh biển chữ trong ảnh gốc.
            Positioned.fill(
              child: ColoredBox(
                color: AppColors.primary,
                child: Image.asset(
                  _image,
                  fit: BoxFit.cover,
                  alignment: const Alignment(-0.56, 0.16),
                  errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                ),
              ),
            ),
            const Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    stops: [0, 0.34, 0.62, 1],
                    colors: [Color(0x9E0A3478), Color(0x1F0E4AA0), Color(0x801056B8), Color(0xF51262C8)],
                  ),
                ),
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(20, topInset + 14, 20, 42),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const BrandLockup(size: 42, onDark: true),
                  const SizedBox(height: 74),
                  const Text(
                    'Đặt lịch & hàng đợi khám bệnh',
                    style: TextStyle(
                      fontSize: 19,
                      height: 1.25,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                      shadows: [Shadow(color: Color(0x73082860), blurRadius: 8, offset: Offset(0, 1))],
                    ),
                  ),
                  const SizedBox(height: 5),
                  Text(
                    'Đặt lịch trực tuyến, nhận số thứ tự và theo dõi lượt khám theo thời gian thực.',
                    style: TextStyle(fontSize: 13, height: 1.5, color: Colors.white.withValues(alpha: 0.94)),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
