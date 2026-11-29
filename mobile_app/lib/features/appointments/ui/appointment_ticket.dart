import 'package:flutter/material.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../booking/models/booking_models.dart';
import '../../booking/ui/arrival_text.dart';

/// Phiếu hẹn khám kiểu phiếu giấy: dải xanh (chuyên khoa + số), ô thông tin, đường cắt răng cưa, mã QR check-in.
/// Đặt trên nền trang [AppColors.page] để hai khuyết tròn ở đường cắt hiện đúng; có viền mảnh + bóng nhẹ như thẻ.
class AppointmentTicket extends StatelessWidget {
  const AppointmentTicket({super.key, required this.appointment, this.patientName, this.dimQr = false});

  final Appointment appointment;
  final String? patientName;

  /// Lịch đã check-in / hủy / hết hạn: làm mờ mã QR.
  final bool dimQr;

  @override
  Widget build(BuildContext context) {
    final a = appointment;
    final fields = <(String, String)>[
      ('Ngày khám', Fmt.fullDate(a.date)),
      ('Buổi', a.session.label),
      if (patientName != null && patientName!.isNotEmpty) ('Bệnh nhân', patientName!),
      if (a.arrival != null && !dimQr) ('Có mặt tại quầy', Fmt.time(a.arrival!.at)),
      if (a.doctorName != null) ('Bác sĩ', a.doctorName!),
    ];
    return Container(
      foregroundDecoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.cardBorder),
      ),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        boxShadow: const [BoxShadow(color: Color(0x14102A54), blurRadius: 14, spreadRadius: -6, offset: Offset(0, 6))],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18),
        child: ColoredBox(
          color: Colors.white,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                color: AppColors.primary,
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'PHIẾU HẸN KHÁM',
                            style: TextStyle(
                              fontSize: 12,
                              letterSpacing: 0.4,
                              color: Colors.white.withValues(alpha: 0.8),
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            a.specialtyName,
                            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Colors.white),
                          ),
                        ],
                      ),
                    ),
                    if (a.displayNo != null)
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            a.queueNumber != null ? 'Số thứ tự' : 'Số của bạn',
                            style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: 0.8)),
                          ),
                          Text(
                            Fmt.queueNo(a.displayNo!),
                            style: const TextStyle(
                              fontSize: 30,
                              height: 1.1,
                              fontWeight: FontWeight.w800,
                              color: Colors.white,
                              fontFeatures: [FontFeature.tabularFigures()],
                            ),
                          ),
                        ],
                      ),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
                child: LayoutBuilder(
                  builder: (context, c) {
                    final w = (c.maxWidth - 12) / 2;
                    return Wrap(
                      spacing: 12,
                      runSpacing: 12,
                      children: [
                        for (final (label, value) in fields)
                          SizedBox(
                            width: w,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(label, style: const TextStyle(fontSize: 12.5, color: AppColors.textMuted)),
                                const SizedBox(height: 1),
                                Text(
                                  value,
                                  style: const TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w600,
                                    color: AppColors.text,
                                  ),
                                ),
                              ],
                            ),
                          ),
                      ],
                    );
                  },
                ),
              ),
              if (a.arrival != null && !dimQr)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
                  child: Text(
                    a.arrival!.noteText,
                    style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary, height: 1.4),
                  ),
                ),
              const _Cut(),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                child: Column(
                  children: [
                    Opacity(
                      opacity: dimQr ? 0.3 : 1,
                      child:
                          a.qrToken == null
                              ? const SizedBox(
                                width: 180,
                                height: 180,
                                child: Icon(Icons.qr_code_2_rounded, size: 110, color: AppColors.border),
                              )
                              : QrImageView(
                                data: a.qrToken!,
                                size: 180,
                                padding: EdgeInsets.zero,
                                eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: AppColors.text),
                                dataModuleStyle: const QrDataModuleStyle(
                                  dataModuleShape: QrDataModuleShape.square,
                                  color: AppColors.text,
                                ),
                              ),
                    ),
                    const SizedBox(height: 10),
                    Text.rich(
                      TextSpan(
                        children: [
                          const TextSpan(text: 'Mã lịch hẹn  '),
                          TextSpan(
                            text: a.code,
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              letterSpacing: 1.2,
                              color: AppColors.text,
                            ),
                          ),
                        ],
                      ),
                      style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Đường cắt nét đứt với hai khuyết tròn hai bên.
class _Cut extends StatelessWidget {
  const _Cut();

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 22,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned.fill(
            left: 18,
            right: 18,
            child: LayoutBuilder(
              builder: (context, c) {
                final n = (c.maxWidth / 9).floor();
                return Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [for (var i = 0; i < n; i++) Container(width: 5, height: 1.5, color: AppColors.border)],
                );
              },
            ),
          ),
          for (final left in [true, false])
            Positioned(
              top: 0,
              left: left ? -11 : null,
              right: left ? null : -11,
              child: Container(
                width: 22,
                height: 22,
                decoration: BoxDecoration(
                  color: AppColors.page,
                  shape: BoxShape.circle,
                  border: Border.all(color: AppColors.cardBorder),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
