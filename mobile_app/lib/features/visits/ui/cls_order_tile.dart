import 'package:flutter/material.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../models/visit_models.dart';
import 'visit_detail_screen.dart' show clsIcon;

Color clsStatusColor(ClsOrderStatus s) => switch (s) {
  ClsOrderStatus.pending => AppColors.textMuted,
  ClsOrderStatus.inProgress => AppColors.warning,
  ClsOrderStatus.done => AppColors.success,
  ClsOrderStatus.notPerformed => AppColors.danger,
};

/// Một chỉ định cận lâm sàng: tên, nơi thực hiện, tình trạng và kết quả tóm tắt do kỹ thuật viên trả.
class ClsOrderTile extends StatelessWidget {
  const ClsOrderTile({super.key, required this.order, required this.first, this.showPlace = true});

  final ClsOrder order;
  final bool first;
  final bool showPlace;

  @override
  Widget build(BuildContext context) {
    final o = order;
    final note = (o.resultNote ?? '').trim();
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12),
      decoration: BoxDecoration(border: first ? null : const Border(top: BorderSide(color: AppColors.border))),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          IconTile(icon: clsIcon(o.group), color: AppColors.violet, size: 40),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  o.name,
                  style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.text),
                ),
                if ((o.note ?? '').isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(o.note!, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                  ),
                if (showPlace && !o.status.isFinal) ...[
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      const Icon(Icons.place_outlined, size: 14, color: AppColors.textSecondary),
                      const SizedBox(width: 4),
                      Flexible(
                        child: Text(
                          (o.place ?? '').isNotEmpty ? o.place! : '${o.group}, hỏi quầy tiếp đón',
                          style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                        ),
                      ),
                    ],
                  ),
                ],
                const SizedBox(height: 6),
                StatusChip(label: o.status.label, color: clsStatusColor(o.status)),
                if (note.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      o.status == ClsOrderStatus.notPerformed ? 'Lý do: $note' : note,
                      style: TextStyle(
                        fontSize: 13,
                        height: 1.45,
                        color: o.status == ClsOrderStatus.notPerformed ? AppColors.danger : AppColors.text,
                      ),
                    ),
                  ),
                if (o.status.isFinal && o.completedAt != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 3),
                    child: Text(
                      [
                        'Lúc ${Fmt.time(o.completedAt!)}',
                        if ((o.performedByName ?? '').isNotEmpty) 'KTV ${o.performedByName}',
                      ].join(' · '),
                      style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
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

/// Mã QR của lượt khám để kỹ thuật viên cận lâm sàng quét tiếp nhận (kèm mã lịch hẹn để đọc khi không quét được).
class ClsQrCard extends StatelessWidget {
  const ClsQrCard({super.key, required this.token, this.code});

  final String token;
  final String? code;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      child: Column(
        children: [
          const Text(
            'Đưa mã này cho kỹ thuật viên quét',
            style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.text),
          ),
          const SizedBox(height: 12),
          QrImageView(
            data: token,
            size: 170,
            padding: EdgeInsets.zero,
            eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: AppColors.text),
            dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: AppColors.text),
          ),
          if ((code ?? '').isNotEmpty) ...[
            const SizedBox(height: 10),
            Text.rich(
              TextSpan(
                children: [
                  const TextSpan(text: 'Mã lịch hẹn  '),
                  TextSpan(
                    text: code,
                    style: const TextStyle(fontWeight: FontWeight.w800, letterSpacing: 1.2, color: AppColors.text),
                  ),
                ],
              ),
              style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
            ),
          ],
          const SizedBox(height: 4),
          const Text(
            'Dùng cùng mã ở mọi phòng cận lâm sàng.',
            style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
          ),
        ],
      ),
    );
  }
}
