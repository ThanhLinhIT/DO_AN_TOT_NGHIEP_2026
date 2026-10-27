import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../models/booking_models.dart';

/// Ô "Số của bạn" + giờ dự kiến + hạn có mặt để giữ chỗ (màn đặt lịch thành công).
class BookingNumberBox extends StatelessWidget {
  const BookingNumberBox({super.key, required this.appointment});

  final Appointment appointment;

  @override
  Widget build(BuildContext context) {
    final a = appointment;
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      decoration: BoxDecoration(
        color: AppColors.primaryTint,
        borderRadius: BorderRadius.circular(13),
        border: Border.all(color: AppColors.primary.withValues(alpha: 0.2)),
      ),
      child: Row(
        children: [
          _BigNumber(label: 'SỐ CỦA BẠN', number: a.displayNo!, color: AppColors.primary),
          Container(width: 1, height: 48, color: AppColors.border, margin: const EdgeInsets.symmetric(horizontal: 14)),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (a.expectedAt != null)
                  Text(
                    'Giờ dự kiến ${Fmt.time(a.expectedAt!)}',
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.text),
                  ),
                if (a.keepSlotUntil != null) ...[
                  const SizedBox(height: 2),
                  Text(
                    'Check-in trước ${Fmt.time(a.keepSlotUntil!)} để giữ chỗ theo số',
                    style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Theo dõi hàng đợi đặt lịch hôm nay (trước khi check-in): đang gọi tới số mấy, còn bao nhiêu người phía trước.
/// Cập nhật realtime qua sự kiện `BookingQueueChanged`; sau check-in, Trang chủ chuyển sang thẻ lượt khám như cũ.
class BookingQueueCard extends StatelessWidget {
  const BookingQueueCard({super.key, required this.appointment, required this.progress, required this.onQr});

  final Appointment appointment;
  final BookingProgress progress;
  final VoidCallback onQr;

  @override
  Widget build(BuildContext context) {
    final a = appointment;
    final p = progress;
    final now = DateTime.now();
    final late = now.isAfter(p.keepSlotUntil);
    final soon = !late && p.aheadNotDone <= 2;
    final accent = late ? AppColors.warning : (soon ? AppColors.success : AppColors.primary);
    final headline = switch (p.aheadNotDone) {
      0 => 'Không còn ai phía trước bạn',
      final n => 'Còn $n người phía trước',
    };
    return AppCard(
      padding: EdgeInsets.zero,
      borderColor: accent.withValues(alpha: 0.3),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            color: late ? AppColors.warningTint : (soon ? AppColors.successTint : AppColors.primaryTint),
            padding: const EdgeInsets.fromLTRB(14, 10, 12, 10),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    '${a.specialtyName} · ${a.session.label.toLowerCase()} hôm nay',
                    style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: accent),
                  ),
                ),
                StatusChip(label: 'Chưa check-in', color: a.status.color),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(15),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    _BigNumber(label: 'SỐ CỦA BẠN', number: p.bookingNo, color: accent),
                    Container(
                      width: 1,
                      height: 48,
                      color: AppColors.border,
                      margin: const EdgeInsets.symmetric(horizontal: 14),
                    ),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            headline,
                            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.text),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            p.nowServingNo == null
                                ? 'Chuyên khoa chưa gọi số nào'
                                : 'Đang gọi tới số ${Fmt.queueNo(p.nowServingNo!)}',
                            style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                          ),
                          if (p.aheadNotDone > 0)
                            Text(
                              '${p.aheadCheckedIn}/${p.aheadNotDone} người trước bạn đã có mặt',
                              style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 4),
                  decoration: BoxDecoration(
                    color: AppColors.background,
                    borderRadius: BorderRadius.circular(11),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: KeyValueList([
                    ('Giờ dự kiến', Fmt.time(p.expectedAt)),
                    ('Có mặt trước', Fmt.time(p.keepSlotUntil)),
                    ('Ước tính được gọi', 'khoảng ${Fmt.time(p.estimatedCallAt)}'),
                  ], dense: true),
                ),
                const SizedBox(height: 10),
                NoteBox(
                  late
                      ? 'Đã quá giờ giữ chỗ. Bạn vẫn check-in được trong buổi nhưng sẽ xếp sau những người đã có mặt.'
                      : 'Check-in tại quầy trước ${Fmt.time(p.keepSlotUntil)} để giữ chỗ theo số. Người chưa đến không làm chậm hàng đợi.',
                  tone: late ? NoteTone.warning : NoteTone.info,
                ),
                const SizedBox(height: 12),
                AppButton(
                  label: 'Mã QR check-in',
                  icon: Icons.qr_code_2_rounded,
                  variant: BtnVariant.light,
                  small: true,
                  onPressed: onQr,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _BigNumber extends StatelessWidget {
  const _BigNumber({required this.label, required this.number, required this.color});

  final String label;
  final int number;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          label,
          style: const TextStyle(
            fontSize: 10.5,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.6,
            color: AppColors.textSecondary,
          ),
        ),
        Text(
          Fmt.queueNo(number),
          style: TextStyle(
            fontSize: 34,
            fontWeight: FontWeight.w800,
            height: 1.05,
            color: color,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        ),
      ],
    );
  }
}
