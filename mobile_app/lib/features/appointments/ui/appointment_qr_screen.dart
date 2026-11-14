import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../auth/state/auth_controller.dart';
import '../../booking/data/booking_repository.dart';
import '../../booking/models/booking_models.dart';
import '../../booking/ui/arrival_text.dart';
import 'appointment_ticket.dart';

/// Hỏi xác nhận rồi hủy lịch hẹn. Trả về true khi đã hủy xong.
Future<bool> cancelAppointment(BuildContext context, Appointment a) async {
  final ok = await showConfirmSheet(
    context,
    title: 'Hủy lịch hẹn?',
    confirmLabel: 'Xác nhận hủy',
    cancelLabel: 'Giữ lịch hẹn',
    danger: true,
    content: Column(
      children: [
        Container(
          padding: const EdgeInsets.all(13),
          decoration: BoxDecoration(color: AppColors.background, borderRadius: BorderRadius.circular(12)),
          child: Row(
            children: [
              SpecialtyIcon(a.specialtyName, size: 38),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      a.specialtyName,
                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                    Text(
                      '${Fmt.fullDate(a.date)} · ${a.session.label.toLowerCase()}',
                      style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        const NoteBox('Mã QR sẽ mất hiệu lực. Chỗ của bạn được trả lại cho buổi khám này.'),
      ],
    ),
  );
  if (!ok || !context.mounted) return false;
  try {
    await context.read<BookingRepository>().cancel(a.id);
    if (context.mounted) showToast(context, 'Đã hủy lịch hẹn', tone: NoteTone.warning);
    return true;
  } catch (e) {
    if (context.mounted) showApiError(context, e);
    return false;
  }
}

/// Chi tiết lịch hẹn: phiếu hẹn khám kèm mã QR check-in; lịch còn hiệu lực thì có nút chữ "Hủy lịch hẹn" ở cuối.
class AppointmentQrScreen extends StatelessWidget {
  const AppointmentQrScreen({super.key, required this.appointment});

  final Appointment appointment;

  @override
  Widget build(BuildContext context) {
    final a = appointment;
    final used = a.status != AppointmentStatus.booked;
    return HeaderPage(
      header: const PageHeader(title: 'Chi tiết lịch hẹn', back: true),
      body: PageList(
        children: [
          if (used) ...[
            NoteBox(switch (a.status) {
              AppointmentStatus.checkedIn => 'Đã check-in. Mã này không dùng lại được.',
              AppointmentStatus.cancelled => 'Lịch hẹn đã hủy. Mã QR không còn hiệu lực.',
              _ => 'Lịch hẹn đã hết hạn. Mã QR không còn hiệu lực.',
            }, tone: a.status == AppointmentStatus.checkedIn ? NoteTone.success : NoteTone.danger),
            const SizedBox(height: 12),
          ],
          AppointmentTicket(
            appointment: a,
            patientName: context.select<AuthController, String?>((c) => c.profile?.fullName),
            dimQr: used,
          ),
          if (!used) ...[
            const SizedBox(height: 12),
            const NoteBox('$lateArrivalRule Tăng độ sáng màn hình nếu máy quét khó đọc mã.', tone: NoteTone.info),
            const SizedBox(height: 4),
            Center(
              child: TextButton(
                onPressed: () async {
                  final nav = Navigator.of(context);
                  if (await cancelAppointment(context, a)) nav.maybePop();
                },
                style: TextButton.styleFrom(foregroundColor: AppColors.danger, minimumSize: const Size(160, 46)),
                child: const Text('Hủy lịch hẹn', style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600)),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
