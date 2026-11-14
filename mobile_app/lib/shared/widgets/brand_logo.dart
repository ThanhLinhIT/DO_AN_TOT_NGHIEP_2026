import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// Logo TL Health: chữ lồng T–L chung thân, chữ thập y tế nằm trong lòng chữ L.
/// Cùng hình học (viewBox 120) với icon app sinh bởi `tool/gen_brand_icons.py`.
class BrandLogo extends StatelessWidget {
  const BrandLogo({super.key, this.size = 40});

  final double size;

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(size * 0.22),
    child: CustomPaint(size: Size.square(size), painter: const _LogoPainter()),
  );
}

/// Logo kèm chữ "TL Health" và dòng "Y TẾ SỐ"; [onDark] cho nền xanh / ảnh (chữ trắng, logo giữ nguyên).
class BrandLockup extends StatelessWidget {
  const BrandLockup({super.key, this.size = 40, this.onDark = false});

  final double size;
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    final main = onDark ? Colors.white : AppColors.text;
    final sub = onDark ? Colors.white.withValues(alpha: 0.9) : AppColors.textMuted;
    // Trên ảnh/nền xanh: chữ trắng có bóng nhẹ để đọc được mà không cần nền hay viền phía sau.
    final shadows = onDark ? const [Shadow(color: Color(0x73082860), blurRadius: 8, offset: Offset(0, 1))] : null;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        BrandLogo(size: size),
        SizedBox(width: size * 0.28),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text.rich(
              TextSpan(
                children: [
                  TextSpan(text: 'TL ', style: TextStyle(fontWeight: FontWeight.w800, color: main, shadows: shadows)),
                  TextSpan(
                    text: 'Health',
                    style: TextStyle(
                      fontWeight: onDark ? FontWeight.w800 : FontWeight.w700,
                      color: onDark ? Colors.white : AppColors.primary,
                      shadows: shadows,
                    ),
                  ),
                ],
              ),
              style: TextStyle(fontSize: size * 0.46, height: 1.1, letterSpacing: -0.2),
            ),
            Text(
              'Y TẾ SỐ',
              style: TextStyle(fontSize: size * 0.24, fontWeight: FontWeight.w600, letterSpacing: 1.6, color: sub),
            ),
          ],
        ),
      ],
    );
  }
}

class _LogoPainter extends CustomPainter {
  const _LogoPainter();

  static const _tl = [
    (26, 30),
    (76, 30),
    (76, 45),
    (59, 45),
    (59, 74),
    (92, 74),
    (92, 90),
    (43, 90),
    (43, 45),
    (26, 45),
  ];
  static const _cross = [
    (72, 50), (80, 50), (80, 58), (88, 58), (88, 66), (80, 66), //
    (80, 74), (72, 74), (72, 66), (64, 66), (64, 58), (72, 58),
  ];

  Path _path(List<(int, int)> pts, double k) {
    final p = Path()..moveTo(pts.first.$1 * k, pts.first.$2 * k);
    for (final (x, y) in pts.skip(1)) {
      p.lineTo(x * k, y * k);
    }
    return p..close();
  }

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 120;
    canvas.drawRect(Offset.zero & size, Paint()..color = AppColors.primary);
    canvas.drawPath(_path(_tl, k), Paint()..color = Colors.white);
    canvas.drawPath(_path(_cross, k), Paint()..color = const Color(0xFF9FE0D3));
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
