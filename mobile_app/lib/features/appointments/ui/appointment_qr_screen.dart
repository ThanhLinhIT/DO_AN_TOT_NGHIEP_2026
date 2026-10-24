import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../shared/models/enums.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../auth/state/auth_controller.dart';
import '../../booking/models/booking_models.dart';
import 'appointment_ticket.dart';

/// Mã QR check-in: phiếu hẹn khám với mã lớn để máy quét tại quầy đọc nhanh.
class AppointmentQrScreen extends StatelessWidget {
  const AppointmentQrScreen({super.key, required this.appointment});

  final Appointment appointment;

  @override
  Widget build(BuildContext context) {
    final a = appointment;
    final used = a.status != AppointmentStatus.booked;
    return HeaderPage(
      header: const PageHeader(title: 'Mã QR check-in', back: true),
      body: PageList(
        children: [
          if (used) ...[
            NoteBox(switch (a.status) {
              AppointmentStatus.checkedIn => 'Đã check-in — mã này không dùng lại được.',
              AppointmentStatus.cancelled => 'Lịch hẹn đã hủy — mã QR không còn hiệu lực.',
              _ => 'Lịch hẹn đã hết hạn — mã QR không còn hiệu lực.',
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
            const NoteBox(
              'Check-in trước giờ ghi ở "Có mặt trước" để giữ chỗ theo số; đến muộn hơn sẽ xếp sau những người '
              'đã có mặt. Tăng độ sáng màn hình nếu máy quét khó đọc mã.',
              tone: NoteTone.info,
            ),
          ],
        ],
      ),
    );
  }
}
