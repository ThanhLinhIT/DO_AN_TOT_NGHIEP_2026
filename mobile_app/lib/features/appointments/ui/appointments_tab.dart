import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/realtime/hub_refresh.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../booking/data/booking_repository.dart';
import '../../booking/models/booking_models.dart';
import '../../booking/ui/booking_flow_screen.dart';
import '../../shell/main_shell.dart';
import '../../visits/ui/visit_detail_screen.dart';
import 'appointment_qr_screen.dart';

/// Tab Lịch hẹn (BN-04): lịch sắp tới (còn hiệu lực) và lịch đã qua; xem QR, hủy lịch, xem kết quả.
class AppointmentsTab extends StatefulWidget {
  const AppointmentsTab({super.key});

  @override
  State<AppointmentsTab> createState() => _AppointmentsTabState();
}

enum _Group { upcoming, past, cancelled }

class _AppointmentsTabState extends State<AppointmentsTab> with HubRefresh {
  List<Appointment>? _items;
  Object? _error;
  _Group _tab = _Group.upcoming;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void onHubChanged() => _load();

  Future<void> _load() async {
    try {
      final items = await context.read<BookingRepository>().appointments();
      if (!mounted) return;
      setState(() {
        _items = items;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _push(Widget screen) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));
    if (mounted) _load();
  }

  Future<void> _cancel(Appointment a) async {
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
            decoration: BoxDecoration(
              color: AppColors.background,
              borderRadius: BorderRadius.circular(11),
              border: Border.all(color: AppColors.border),
            ),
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
                        style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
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
    if (!ok || !mounted) return;
    try {
      await context.read<BookingRepository>().cancel(a.id);
      if (!mounted) return;
      showToast(context, 'Đã hủy lịch hẹn', tone: NoteTone.warning);
      _load();
    } catch (e) {
      if (mounted) showApiError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final items = _items ?? const <Appointment>[];
    final groups = {
      _Group.upcoming: items.where((a) => a.isUpcoming).toList()..sort(_byDateAsc),
      _Group.past:
          items.where((a) => !a.isUpcoming && a.status != AppointmentStatus.cancelled).toList()
            ..sort((a, b) => _byDateAsc(b, a)),
      _Group.cancelled:
          items.where((a) => a.status == AppointmentStatus.cancelled).toList()..sort((a, b) => _byDateAsc(b, a)),
    };
    final shown = groups[_tab]!;

    return HeaderPage(
      header: PageHeader(
        title: 'Lịch hẹn',
        subtitle: 'Quản lý các lượt khám của bạn',
        big: true,
        actions: [
          HeaderButton(
            icon: Icons.add_rounded,
            tooltip: 'Đặt lịch khám',
            onTap: () => _push(const BookingFlowScreen()),
          ),
        ],
      ),
      onRefresh: _load,
      body: AsyncBody<List<Appointment>>(
        data: _items,
        error: _error,
        onRetry: _load,
        builder:
            (_) => PageList(
              children: [
                _Segmented(
                  current: _tab,
                  counts: {for (final e in groups.entries) e.key: e.value.length},
                  onChanged: (v) => setState(() => _tab = v),
                ),
                const SizedBox(height: 14),
                if (shown.isEmpty)
                  switch (_tab) {
                    _Group.past => const MessageView(icon: Icons.history_rounded, title: 'Chưa có lịch hẹn nào đã qua'),
                    _Group.cancelled => const MessageView(
                      icon: Icons.event_busy_outlined,
                      title: 'Chưa hủy lịch hẹn nào',
                    ),
                    _Group.upcoming => MessageView(
                      icon: Icons.event_available_outlined,
                      title: 'Chưa có lịch hẹn sắp tới',
                      message:
                          'Đặt lịch để chọn chuyên khoa, ngày và buổi khám phù hợp. Bạn nhận mã QR ngay sau khi đặt.',
                      actionLabel: 'Đặt lịch khám',
                      actionIcon: Icons.add_rounded,
                      onAction: () => _push(const BookingFlowScreen()),
                    ),
                  },
                for (final (i, a) in shown.indexed) ...[
                  if (i == 0 || _group(shown[i - 1]) != _group(a))
                    Padding(
                      padding: EdgeInsets.fromLTRB(2, i == 0 ? 0 : 8, 2, 8),
                      child: Text(
                        _group(a),
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.3,
                          color: AppColors.textSecondary,
                        ),
                      ),
                    ),
                  AppointmentCard(
                    appt: a,
                    onQr: () => _push(AppointmentQrScreen(appointment: a)),
                    onCancel: () => _cancel(a),
                    onTrack: () => MainShell.goTo(context, ShellTab.journey),
                    onResult: a.visitId == null ? null : () => _push(VisitDetailScreen(visitId: a.visitId!)),
                    onRebook: () => _push(BookingFlowScreen(presetSpecialtyName: a.specialtyName)),
                  ),
                  const SizedBox(height: 10),
                ],
              ],
            ),
      ),
    );
  }

  /// Nhãn nhóm: "HÔM NAY" hoặc "THÁNG 10, 2026".
  static String _group(Appointment a) =>
      Fmt.sameDay(a.date, DateTime.now()) ? 'HÔM NAY' : 'THÁNG ${a.date.month}, ${a.date.year}';

  static int _byDateAsc(Appointment a, Appointment b) {
    final c = a.date.compareTo(b.date);
    return c != 0 ? c : a.session.index - b.session.index;
  }
}

class _Segmented extends StatelessWidget {
  const _Segmented({required this.current, required this.counts, required this.onChanged});

  final _Group current;
  final Map<_Group, int> counts;
  final ValueChanged<_Group> onChanged;

  @override
  Widget build(BuildContext context) {
    Widget seg(String label, _Group value) {
      final n = counts[value] ?? 0;
      final on = current == value;
      return Expanded(
        child: GestureDetector(
          onTap: () => onChanged(value),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            padding: const EdgeInsets.symmetric(vertical: 9),
            decoration: BoxDecoration(
              color: on ? Colors.white : Colors.transparent,
              borderRadius: BorderRadius.circular(10),
              boxShadow: on ? const [BoxShadow(color: Color(0x1F0F1E33), blurRadius: 3, offset: Offset(0, 1))] : null,
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: on ? AppColors.text : AppColors.textSecondary,
                  ),
                ),
                const SizedBox(width: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                  decoration: BoxDecoration(
                    color: on ? AppColors.primaryTint : const Color(0xFFD8DFE4),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    '$n',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: on ? AppColors.primary : AppColors.textSecondary,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: const Color(0xFFE4E9F0), borderRadius: BorderRadius.circular(12)),
      child: Row(
        children: [seg('Sắp tới', _Group.upcoming), seg('Đã qua', _Group.past), seg('Đã hủy', _Group.cancelled)],
      ),
    );
  }
}

/// Thẻ lịch hẹn: chuyên khoa + ngày/buổi + trạng thái, ô số liệu (số, giờ dự kiến, bác sĩ), nút thao tác.
class AppointmentCard extends StatelessWidget {
  const AppointmentCard({
    super.key,
    required this.appt,
    this.onQr,
    this.onCancel,
    this.onTrack,
    this.onResult,
    this.onRebook,
  });

  final Appointment appt;
  final VoidCallback? onQr;
  final VoidCallback? onCancel;
  final VoidCallback? onTrack;
  final VoidCallback? onResult;
  final VoidCallback? onRebook;

  @override
  Widget build(BuildContext context) {
    final a = appt;
    final now = DateTime.now();
    final isToday = Fmt.sameDay(a.date, now);
    final visitDone = a.visitStatus == VisitStatus.done;
    final (statusLabel, statusColor) =
        (a.status == AppointmentStatus.checkedIn && a.visitStatus != null && (isToday || visitDone))
            ? (a.visitStatus!.label, a.visitStatus!.color)
            : (a.status.label, a.status.color);
    final daysLeft = DateUtils.dateOnly(a.date).difference(DateUtils.dateOnly(now)).inDays;
    final meta = <(String, String)>[
      if (a.displayNo != null && (a.isUpcoming || a.queueNumber != null))
        (a.queueNumber != null ? 'Số thứ tự' : 'Số của bạn', Fmt.queueNo(a.displayNo!)),
      if (a.isUpcoming && a.arrival != null) ('Có mặt lúc', Fmt.time(a.arrival!.at)),
      if (a.isUpcoming && daysLeft > 0) ('Còn', '$daysLeft ngày'),
      if (a.doctorName != null) ('Bác sĩ', a.doctorName!),
      if (!a.isUpcoming && a.doctorName == null) ('Mã lịch hẹn', a.code),
    ];

    return AppCard(
      outlined: true,
      onTap: a.isUpcoming ? onQr : (visitDone ? onResult : null),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              SpecialtyIcon(a.specialtyName, size: 42),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      a.specialtyName,
                      style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${isToday ? 'Hôm nay' : Fmt.weekday(a.date)}, ${Fmt.dayMonth(a.date)} · ${a.session.label}',
                      style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              StatusChip(label: statusLabel, color: statusColor),
            ],
          ),
          if (meta.isNotEmpty) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.fromLTRB(12, 9, 12, 9),
              decoration: BoxDecoration(color: AppColors.background, borderRadius: BorderRadius.circular(12)),
              child: Row(
                children: [
                  for (final (label, value) in meta.take(3))
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(label, style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
                          const SizedBox(height: 1),
                          Text(
                            value,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.text),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ],
          ..._actions(visitDone),
        ],
      ),
    );
  }

  List<Widget> _actions(bool visitDone) {
    final a = appt;
    switch (a.status) {
      case AppointmentStatus.booked:
        return [
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: AppButton(
                  label: 'Mã QR',
                  icon: Icons.qr_code_2_rounded,
                  variant: BtnVariant.light,
                  small: true,
                  onPressed: onQr,
                ),
              ),
              const SizedBox(width: 9),
              Expanded(
                child: AppButton(
                  label: 'Hủy lịch',
                  variant: BtnVariant.dangerOutline,
                  small: true,
                  onPressed: onCancel,
                ),
              ),
            ],
          ),
        ];
      case AppointmentStatus.checkedIn:
        if (visitDone) {
          return [
            const SizedBox(height: 12),
            AppButton(
              label: 'Xem kết quả khám',
              icon: Icons.description_outlined,
              variant: BtnVariant.light,
              small: true,
              onPressed: onResult,
            ),
          ];
        }
        if (!Fmt.sameDay(a.date, DateTime.now())) return const [];
        return [
          const SizedBox(height: 12),
          AppButton(label: 'Xem hành trình', icon: Icons.route_outlined, small: true, onPressed: onTrack),
        ];
      case AppointmentStatus.expired:
        return [
          const SizedBox(height: 12),
          const NoteBox('Bạn không check-in trong buổi đã đăng ký nên lịch hẹn hết hiệu lực.'),
          const SizedBox(height: 10),
          AppButton(
            label: 'Đặt lại lịch',
            icon: Icons.refresh_rounded,
            variant: BtnVariant.outline,
            small: true,
            onPressed: onRebook,
          ),
        ];
      case AppointmentStatus.cancelled:
        return [
          const SizedBox(height: 12),
          AppButton(
            label: 'Đặt lại lịch',
            icon: Icons.refresh_rounded,
            variant: BtnVariant.outline,
            small: true,
            onPressed: onRebook,
          ),
        ];
    }
  }
}
