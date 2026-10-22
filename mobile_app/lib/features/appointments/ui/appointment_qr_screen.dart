import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../booking/models/booking_models.dart';

/// Mã QR check-in toàn màn hình: nền trắng, mã lớn để máy quét tại quầy đọc nhanh.
class AppointmentQrScreen extends StatelessWidget {
  const AppointmentQrScreen({super.key, required this.appointment});

  final Appointment appointment;

  @override
  Widget build(BuildContext context) {
    final a = appointment;
    final used = a.status != AppointmentStatus.booked;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark,
      child: Scaffold(
        backgroundColor: Colors.white,
        body: SafeArea(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(22, 10, 22, 28),
            children: [
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Mã QR check-in',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                  ),
                  Material(
                    color: const Color(0xFFF1F4F6),
                    borderRadius: BorderRadius.circular(10),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(10),
                      onTap: () => Navigator.of(context).pop(),
                      child: const SizedBox(
                        width: 38,
                        height: 38,
                        child: Icon(Icons.close_rounded, color: AppColors.text),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 22),
              if (used) ...[
                NoteBox(switch (a.status) {
                  AppointmentStatus.checkedIn => 'Đã check-in — mã này không dùng lại được.',
                  AppointmentStatus.cancelled => 'Lịch hẹn đã hủy — mã QR không còn hiệu lực.',
                  _ => 'Lịch hẹn đã hết hạn — mã QR không còn hiệu lực.',
                }, tone: a.status == AppointmentStatus.checkedIn ? NoteTone.success : NoteTone.danger),
                const SizedBox(height: 18),
              ],
              Center(
                child: Opacity(
                  opacity: used ? 0.35 : 1,
                  child: Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: AppColors.border),
                    ),
                    child:
                        a.qrToken == null
                            ? const SizedBox(
                              width: 210,
                              height: 210,
                              child: Icon(Icons.qr_code_2_rounded, size: 120, color: AppColors.border),
                            )
                            : QrImageView(
                              data: a.qrToken!,
                              size: 210,
                              eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: AppColors.nav),
                              dataModuleStyle: const QrDataModuleStyle(
                                dataModuleShape: QrDataModuleShape.square,
                                color: AppColors.nav,
                              ),
                            ),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              const Text(
                'Mã lịch hẹn (nhân viên nhập tay khi cần)',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12, color: AppColors.textMuted),
              ),
              const SizedBox(height: 2),
              SelectableText(
                a.code,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1.5,
                  color: AppColors.text,
                ),
              ),
              const SizedBox(height: 22),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 4),
                decoration: BoxDecoration(
                  color: AppColors.background,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.border),
                ),
                child: KeyValueList([
                  ('Chuyên khoa', a.specialtyName),
                  ('Ngày khám', Fmt.fullDate(a.date)),
                  ('Buổi', a.sessionText),
                  if (a.displayNo != null) ('Số của bạn', Fmt.queueNo(a.displayNo!)),
                  if (a.expectedAt != null) ('Giờ dự kiến', Fmt.time(a.expectedAt!)),
                  if (!used && a.keepSlotUntil != null) ('Có mặt trước', Fmt.time(a.keepSlotUntil!)),
                  if (a.doctorName != null) ('Bác sĩ', a.doctorName!),
                ], dense: true),
              ),
              if (!used) ...[
                const SizedBox(height: 16),
                const NoteBox(
                  'Check-in trước giờ ghi ở "Có mặt trước" để giữ chỗ theo số; đến muộn hơn sẽ xếp sau những người đã có mặt. Tăng độ sáng màn hình nếu máy quét khó đọc mã.',
                  tone: NoteTone.info,
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
