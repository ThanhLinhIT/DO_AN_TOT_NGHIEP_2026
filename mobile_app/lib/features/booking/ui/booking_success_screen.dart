import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../shell/main_shell.dart';
import '../models/booking_models.dart';
import 'booking_queue_widgets.dart';

/// Đặt lịch thành công: mã QR check-in + tóm tắt lịch hẹn.
class BookingSuccessScreen extends StatelessWidget {
  const BookingSuccessScreen({super.key, required this.appointment});

  final Appointment appointment;

  void _goTab(BuildContext context, ShellTab tab) {
    final shell = context.read<ShellController>();
    Navigator.of(context).popUntil((r) => r.isFirst);
    shell.go(tab);
  }

  @override
  Widget build(BuildContext context) {
    final a = appointment;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark,
      child: PopScope(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) _goTab(context, ShellTab.appointments);
        },
        child: Scaffold(
          backgroundColor: Colors.white,
          body: SafeArea(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(22, 36, 22, 24),
              children: [
                Center(
                  child: TweenAnimationBuilder<double>(
                    tween: Tween(begin: 0, end: 1),
                    duration: const Duration(milliseconds: 450),
                    curve: Curves.elasticOut,
                    builder: (_, v, child) => Transform.scale(scale: v, child: child),
                    child: const CircleAvatar(
                      radius: 32,
                      backgroundColor: AppColors.success,
                      child: Icon(Icons.check_rounded, size: 36, color: Colors.white),
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                const Text(
                  'Đặt lịch thành công',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 21, fontWeight: FontWeight.w800, color: AppColors.text),
                ),
                const SizedBox(height: 7),
                const Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(text: 'Lịch hẹn ở trạng thái '),
                      TextSpan(
                        text: 'Đã đặt lịch',
                        style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                      ),
                      TextSpan(text: '. Bạn giữ số dưới đây đến khi khám — đưa mã QR cho quầy tiếp đón để check-in.'),
                    ],
                  ),
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13.5, color: AppColors.textSecondary, height: 1.55),
                ),
                if (a.displayNo != null) ...[
                  const SizedBox(height: 18),
                  BookingNumberBox(appointment: a),
                ],
                const SizedBox(height: 22),
                if (a.qrToken != null)
                  Center(
                    child: Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: AppColors.border),
                      ),
                      child: QrImageView(
                        data: a.qrToken!,
                        size: 180,
                        eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: AppColors.nav),
                        dataModuleStyle: const QrDataModuleStyle(
                          dataModuleShape: QrDataModuleShape.square,
                          color: AppColors.nav,
                        ),
                      ),
                    ),
                  ),
                const SizedBox(height: 10),
                Text(
                  a.code,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 14,
                    letterSpacing: 1.2,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textSecondary,
                  ),
                ),
                const SizedBox(height: 20),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 4),
                  decoration: BoxDecoration(
                    color: AppColors.background,
                    borderRadius: BorderRadius.circular(11),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: KeyValueList([
                    ('Chuyên khoa', a.specialtyName),
                    ('Ngày khám', Fmt.fullDate(a.date)),
                    ('Buổi', a.sessionText),
                    if (a.expectedAt != null) ('Giờ dự kiến', Fmt.time(a.expectedAt!)),
                  ], dense: true),
                ),
                const SizedBox(height: 20),
                AppButton(
                  label: 'Xem lịch hẹn của tôi',
                  icon: Icons.event_note_outlined,
                  onPressed: () => _goTab(context, ShellTab.appointments),
                ),
                const SizedBox(height: 6),
                AppButton(
                  label: 'Về trang chủ',
                  variant: BtnVariant.ghost,
                  onPressed: () => _goTab(context, ShellTab.home),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
