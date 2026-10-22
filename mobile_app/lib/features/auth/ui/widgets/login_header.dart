import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';

/// Phần đầu màn Đăng nhập: nền xanh đậm có lưới chấm, tên ứng dụng và minh họa phòng khám / hàng đợi.
/// Minh họa vẽ bằng CustomPainter (không dùng ảnh ngoài), đồng bộ với panel đăng nhập của web.
class LoginHeader extends StatelessWidget {
  const LoginHeader({super.key});

  @override
  Widget build(BuildContext context) {
    final topInset = MediaQuery.paddingOf(context).top;
    return Container(
      color: AppColors.nav,
      child: Stack(
        children: [
          const Positioned.fill(child: CustomPaint(painter: DotsPainter())),
          Positioned(
            right: -40,
            top: -50 + topInset,
            child: const CustomPaint(size: Size(130, 130), painter: _CrossPainter()),
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(20, topInset + 14, 20, 30),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'PHÒNG KHÁM ĐA KHOA',
                  style: TextStyle(
                    fontSize: 11.5,
                    letterSpacing: 1.4,
                    fontWeight: FontWeight.w600,
                    color: Colors.white.withValues(alpha: 0.65),
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Đặt lịch & hàng đợi khám bệnh',
                  style: TextStyle(fontSize: 18, height: 1.25, fontWeight: FontWeight.w700, color: Colors.white),
                ),
                const SizedBox(height: 6),
                Text(
                  'Đặt lịch trực tuyến, nhận số thứ tự và theo dõi lượt khám theo thời gian thực.',
                  style: TextStyle(fontSize: 13, height: 1.45, color: Colors.white.withValues(alpha: 0.78)),
                ),
                const SizedBox(height: 10),
                // Minh họa thu nhỏ, căn giữa để phần đầu không chiếm quá nhiều chiều cao
                const Center(
                  child: SizedBox(
                    height: 120,
                    width: 120 * 480 / 220,
                    child: CustomPaint(painter: _ClinicArtPainter()),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Lưới chấm trắng mờ trên nền xanh đậm — dùng chung cho phần đầu các màn chính.
class DotsPainter extends CustomPainter {
  const DotsPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()..color = Colors.white.withValues(alpha: 0.07);
    for (double y = 2; y < size.height; y += 22) {
      for (double x = 2; x < size.width; x += 22) {
        canvas.drawCircle(Offset(x, y), 1.3, p);
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _CrossPainter extends CustomPainter {
  const _CrossPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final u = size.width / 100;
    final path =
        Path()
          ..moveTo(38 * u, 0)
          ..lineTo(62 * u, 0)
          ..lineTo(62 * u, 38 * u)
          ..lineTo(100 * u, 38 * u)
          ..lineTo(100 * u, 62 * u)
          ..lineTo(62 * u, 62 * u)
          ..lineTo(62 * u, 100 * u)
          ..lineTo(38 * u, 100 * u)
          ..lineTo(38 * u, 62 * u)
          ..lineTo(0, 62 * u)
          ..lineTo(0, 38 * u)
          ..lineTo(38 * u, 38 * u)
          ..close();
    canvas.drawPath(path, Paint()..color = Colors.white.withValues(alpha: 0.05));
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Phòng khám có biển chữ thập, bảng gọi số "A012", ba người đang chờ và phiếu số thứ tự "A015".
/// Vẽ trong hệ tọa độ 480×300, cắt dải y 56–276 (bỏ khoảng trống phía trên) rồi co giãn theo kích thước thật.
class _ClinicArtPainter extends CustomPainter {
  const _ClinicArtPainter();

  static const _bg = AppColors.nav;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 480, size.height / 220);
    canvas.translate(0, -56);

    Paint line([double w = 2, double a = 1]) =>
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = w
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round
          ..color = Colors.white.withValues(alpha: a);
    Paint fill(Color c) => Paint()..color = c;
    final soft = fill(Colors.white.withValues(alpha: 0.07));
    RRect rr(double x, double y, double w, double h, [double r = 4]) =>
        RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(r));

    // Mặt đất
    canvas.drawLine(const Offset(20, 270), const Offset(460, 270), line(2, 0.5));

    // Tòa nhà
    canvas.drawRRect(rr(150, 96, 180, 174), soft);
    canvas.drawRRect(rr(150, 96, 180, 174), line());
    canvas.drawRRect(rr(186, 64, 108, 40), fill(_bg));
    canvas.drawRRect(rr(186, 64, 108, 40), line());
    final cross = line(5);
    canvas.drawLine(const Offset(240, 72), const Offset(240, 96), cross);
    canvas.drawLine(const Offset(228, 84), const Offset(252, 84), cross);
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 4; c++) {
        final win = rr(166 + c * 40.0, 118 + r * 32.0, 28, 18, 2);
        final lit = r == 0 && c == 1;
        if (lit) canvas.drawRRect(win, fill(Colors.white.withValues(alpha: 0.25)));
        canvas.drawRRect(win, line(1.5, lit ? 1 : 0.7));
      }
    }
    canvas.drawRRect(rr(216, 222, 48, 48, 2), line());
    canvas.drawLine(const Offset(240, 222), const Offset(240, 270), line(1.5));

    // Bảng gọi số
    canvas.drawRRect(rr(40, 118, 88, 62), soft);
    canvas.drawRRect(rr(40, 118, 88, 62), line());
    _text(canvas, 'ĐANG GỌI', 84, 131, 10, Colors.white.withValues(alpha: 0.75), spacing: 1);
    _text(canvas, 'A012', 84, 146, 20, Colors.white, bold: true, mono: true);
    canvas.drawLine(const Offset(84, 180), const Offset(84, 270), line());
    canvas.drawLine(const Offset(68, 270), const Offset(100, 270), line());

    // Người chờ khám
    const xs = [352.0, 392.0, 432.0];
    for (var i = 0; i < xs.length; i++) {
      final x = xs[i];
      final p = line(2, 1 - i * 0.22);
      canvas.drawCircle(Offset(x, 220), 9, p);
      final body =
          Path()
            ..moveTo(x - 14, 270)
            ..lineTo(x - 14, 250)
            ..arcToPoint(Offset(x + 14, 250), radius: const Radius.circular(14))
            ..lineTo(x + 14, 270);
      canvas.drawPath(body, p);
    }

    // Phiếu số thứ tự
    canvas.save();
    canvas.translate(372, 120);
    canvas.rotate(6 * 3.1415926535 / 180);
    canvas.drawRRect(rr(0, 0, 62, 74), fill(Colors.white));
    _text(canvas, 'SỐ THỨ TỰ', 31, 13, 8, AppColors.nav, spacing: 0.5);
    _text(canvas, 'A015', 31, 27, 18, AppColors.primary, bold: true, mono: true);
    final ticketLine =
        Paint()
          ..color = const Color(0xFF94B8DC)
          ..strokeWidth = 2
          ..strokeCap = StrokeCap.round;
    canvas.drawLine(const Offset(12, 56), const Offset(50, 56), ticketLine);
    canvas.drawLine(const Offset(12, 64), const Offset(38, 64), ticketLine);
    canvas.restore();

    canvas.restore();
  }

  /// Vẽ chữ căn giữa theo trục x tại [cx], mép trên tại [top].
  void _text(
    Canvas canvas,
    String s,
    double cx,
    double top,
    double fontSize,
    Color color, {
    bool bold = false,
    bool mono = false,
    double spacing = 0,
  }) {
    final tp = TextPainter(
      text: TextSpan(
        text: s,
        style: TextStyle(
          fontSize: fontSize,
          color: color,
          letterSpacing: spacing,
          fontWeight: bold ? FontWeight.w700 : FontWeight.w400,
          fontFamily: mono ? 'monospace' : null,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, Offset(cx - tp.width / 2, top));
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
