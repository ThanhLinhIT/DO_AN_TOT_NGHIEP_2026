import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../../booking/models/booking_models.dart';
import '../../visits/models/visit_models.dart';
import '../../booking/ui/arrival_text.dart';

/// Thẻ xanh đầu Trang chủ: số thứ tự to, số người phía trước, giờ dự kiến, thanh tiến độ và một nút đi tiếp.
/// Hai nguồn dữ liệu: lượt khám sau check-in ([TodayHeroCard.visit]) hoặc lịch hẹn hôm nay chưa check-in
/// ([TodayHeroCard.booking]).
class TodayHeroCard extends StatelessWidget {
  const TodayHeroCard._({
    required this.title,
    required this.numberLabel,
    required this.number,
    required this.stats,
    required this.progress,
    required this.footIcon,
    required this.footText,
    required this.actionLabel,
    required this.onAction,
    this.color = AppColors.primary,
    this.live = true,
    this.connected = true,
    this.actionIcon,
  });

  factory TodayHeroCard.visit({
    required CurrentVisit visit,
    required VoidCallback onTrack,
    required VoidCallback onResult,
    bool connected = true,
  }) {
    final v = visit;
    final done = v.status == VisitStatus.done;
    final stats = switch (v.status) {
      VisitStatus.waiting => [
        (
          'Phía trước',
          switch (v.peopleAhead) {
            null => '—',
            0 => 'Không còn ai',
            final n => '$n người',
          },
        ),
        if (v.estimatedExamAt != null) ('Dự kiến', '~${Fmt.time(v.estimatedExamAt!)}'),
      ],
      VisitStatus.called => [('Trạng thái', 'Mời vào phòng')],
      VisitStatus.examining => [('Trạng thái', 'Đang khám')],
      VisitStatus.waitingCls => [
        ('Trạng thái', v.returnedFromCls ? 'Chờ gọi lại' : 'Làm CLS'),
        if (!v.returnedFromCls && v.clsOrders.isNotEmpty) ('Chỉ định', '${v.clsOrders.length} dịch vụ'),
      ],
      VisitStatus.done => [(v.diagnosis == null ? 'Trạng thái' : 'Chẩn đoán', v.diagnosis ?? 'Đã có kết quả')],
      VisitStatus.skipped => [('Trạng thái', 'Đã bị bỏ qua')],
    };
    // Tiến độ theo giai đoạn khám; lúc chờ thì nhích dần theo số người phía trước.
    final progress = switch (v.status) {
      VisitStatus.waiting => 0.15 + 0.35 * (1 - ((v.peopleAhead ?? 5).clamp(0, 5) / 5)),
      VisitStatus.called => 0.55,
      VisitStatus.examining => 0.65,
      VisitStatus.waitingCls => v.returnedFromCls ? 0.85 : 0.75,
      VisitStatus.done => 1.0,
      VisitStatus.skipped => 0.0,
    };
    return TodayHeroCard._(
      title: 'Hôm nay · ${v.specialtyName}',
      numberLabel: done ? 'Số thứ tự' : 'Số của bạn',
      number: v.queueNumber,
      stats: stats,
      progress: progress,
      footIcon: v.room != null && !done ? Icons.meeting_room_outlined : Icons.person_outline_rounded,
      // Lúc chờ: ghi thêm số đang khám cạnh tên phòng để bệnh nhân ước lượng lượt của mình.
      footText:
          v.room != null && !done
              ? [
                v.room!,
                if (v.status == VisitStatus.waiting && v.nowServingNumber != null)
                  'Đang khám ${Fmt.queueNo(v.nowServingNumber!)}',
              ].join(' · ')
              : 'BS. ${v.doctorName}',
      actionLabel: done ? 'Xem kết quả' : 'Hành trình',
      onAction: done ? onResult : onTrack,
      color: done || v.status == VisitStatus.called ? AppColors.success : AppColors.primary,
      live: !done && v.status != VisitStatus.skipped,
      connected: connected,
    );
  }

  factory TodayHeroCard.booking({
    required Appointment appointment,
    required BookingProgress progress,
    required VoidCallback onQr,
    bool connected = true,
  }) {
    final p = progress;
    final arrival = p.arrival;
    final late = arrival.isLateNow;
    return TodayHeroCard._(
      title: 'Hôm nay · ${appointment.specialtyName} · ${appointment.session.label}',
      numberLabel: 'Số của bạn',
      number: p.bookingNo,
      stats: [
        ('Phía trước', p.aheadNotDone == 0 ? 'Không còn ai' : '${p.aheadNotDone} người'),
        ('Có mặt lúc', Fmt.time(arrival.at)),
      ],
      progress: 0.08 + 0.07 * (1 - (p.aheadNotDone.clamp(0, 10) / 10)),
      footIcon: late ? Icons.warning_amber_rounded : Icons.schedule_rounded,
      footText: late ? 'Đã qua giờ hẹn, xếp theo giờ check-in' : 'Đưa mã QR tại quầy để check-in',
      actionLabel: 'Mã QR',
      actionIcon: Icons.qr_code_2_rounded,
      live: false,
      connected: connected,
      onAction: onQr,
      color: late ? const Color(0xFF9A5B00) : AppColors.primary,
    );
  }

  final String title;
  final String numberLabel;
  final int number;
  final List<(String, String)> stats;
  final double progress;
  final IconData footIcon;
  final String footText;
  final String actionLabel;
  final VoidCallback onAction;
  final Color color;
  final bool live;

  /// Kết nối realtime còn sống hay không — mất kết nối thì báo rõ thay cho nhãn "Trực tiếp".
  final bool connected;
  final IconData? actionIcon;

  @override
  Widget build(BuildContext context) {
    final soft = Colors.white.withValues(alpha: 0.92);
    final brand = color == AppColors.primary;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        color: brand ? null : color,
        gradient:
            brand
                ? const LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  stops: [0, 0.55, 1],
                  colors: [Color(0xFF2A86EC), AppColors.primary, AppColors.primaryDeep],
                )
                : null,
        boxShadow: [
          BoxShadow(
            color: color.withValues(alpha: 0.38),
            blurRadius: 18,
            spreadRadius: -8,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: Material(
        type: MaterialType.transparency,
        borderRadius: BorderRadius.circular(18),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onAction,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 13.5, color: soft),
                      ),
                    ),
                    if (!connected) const _LiveChip(offline: true) else if (live) const _LiveChip(),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(numberLabel, style: TextStyle(fontSize: 13, color: soft)),
                        Text(
                          Fmt.queueNo(number),
                          style: const TextStyle(
                            fontSize: 44,
                            fontWeight: FontWeight.w800,
                            letterSpacing: -1.5,
                            height: 1.1,
                            color: Colors.white,
                            fontFeatures: [FontFeature.tabularFigures()],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          for (final (i, (label, value)) in stats.indexed) ...[
                            if (i > 0) const SizedBox(width: 16),
                            Flexible(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text(label, style: TextStyle(fontSize: 13.5, color: soft)),
                                  const SizedBox(height: 2),
                                  Text(
                                    value,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    textAlign: TextAlign.end,
                                    style: const TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.w700,
                                      color: Colors.white,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(
                    value: progress,
                    minHeight: 6,
                    color: Colors.white,
                    backgroundColor: Colors.white.withValues(alpha: 0.2),
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.fromLTRB(10, 6, 6, 6),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    children: [
                      Icon(footIcon, size: 16, color: Colors.white),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          footText,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 13.5, color: Colors.white),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
                        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(99)),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (actionIcon != null) ...[
                              Icon(actionIcon, size: 16, color: color),
                              const SizedBox(width: 5),
                            ],
                            Text(
                              actionLabel,
                              style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: color),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Nhãn "Trực tiếp" có chấm xanh — dữ liệu đang cập nhật realtime; [offline] = "Mất kết nối" chấm cam.
class _LiveChip extends StatelessWidget {
  const _LiveChip({this.offline = false});

  final bool offline;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
      decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(99)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 7,
            height: 7,
            decoration: BoxDecoration(
              color: offline ? const Color(0xFFFFC56B) : const Color(0xFF5BE3A4),
              shape: BoxShape.circle,
            ),
          ),
          const SizedBox(width: 6),
          Text(
            offline ? 'Mất kết nối' : 'Trực tiếp',
            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Colors.white),
          ),
        ],
      ),
    );
  }
}
