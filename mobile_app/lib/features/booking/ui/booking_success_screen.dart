import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../appointments/ui/appointment_ticket.dart';
import '../../auth/state/auth_controller.dart';
import '../../shell/main_shell.dart';
import '../models/booking_models.dart';

/// Đặt lịch thành công: phiếu hẹn khám có số, giờ dự kiến và mã QR check-in.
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
          backgroundColor: AppColors.background,
          body: SafeArea(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 24, 16, 24),
              children: [
                Center(
                  child: TweenAnimationBuilder<double>(
                    tween: Tween(begin: 0, end: 1),
                    duration: const Duration(milliseconds: 450),
                    curve: Curves.elasticOut,
                    builder: (_, v, child) => Transform.scale(scale: v, child: child),
                    child: Container(
                      width: 60,
                      height: 60,
                      decoration: BoxDecoration(
                        color: AppColors.success,
                        shape: BoxShape.circle,
                        border: Border.all(color: AppColors.successTint, width: 8, strokeAlign: 1),
                      ),
                      child: const Icon(Icons.check_rounded, size: 32, color: Colors.white),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                const Text(
                  'Đặt lịch thành công',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: AppColors.text),
                ),
                const SizedBox(height: 5),
                const Text(
                  'Đưa mã QR này cho quầy tiếp đón khi đến phòng khám',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.5),
                ),
                const SizedBox(height: 18),
                AppointmentTicket(
                  appointment: a,
                  patientName: context.select<AuthController, String?>((c) => c.profile?.fullName),
                ),
                const SizedBox(height: 12),
                const NoteBox(
                  'Bạn giữ số này đến khi khám. Check-in trước giờ "Có mặt trước" để giữ chỗ theo số; '
                  'mở lại mã trong mục Lịch hẹn bất cứ lúc nào.',
                  tone: NoteTone.info,
                ),
                const SizedBox(height: 16),
                AppButton(
                  label: 'Xem lịch hẹn của tôi',
                  icon: Icons.event_note_outlined,
                  onPressed: () => _goTab(context, ShellTab.appointments),
                ),
                const SizedBox(height: 8),
                AppButton(
                  label: 'Về trang chủ',
                  variant: BtnVariant.outline,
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
