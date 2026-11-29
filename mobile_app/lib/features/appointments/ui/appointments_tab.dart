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

/// Tab Lịch hẹn (BN-04): lịch sắp tới (còn hiệu lực), đã qua, đã hủy. Thẻ chỉ có một nút chính;
/// mã QR và hủy lịch nằm trong màn Chi tiết lịch hẹn.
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

  late final ShellController _shell;
  ShellTab? _lastTab;

  @override
  void initState() {
    super.initState();
    _shell = context.read<ShellController>()..addListener(_onShell);
    _lastTab = _shell.tab;
    _load();
  }

  @override
  void dispose() {
    _shell.removeListener(_onShell);
    super.dispose();
  }

  /// Mỗi lần chuyển sang tab này thì tải lại: lịch có thể vừa được đặt / hủy ở màn khác
  /// (nút Đặt khám, Trang chủ) mà máy chủ không báo qua SignalR.
  void _onShell() {
    final tab = _shell.tab;
    if (tab == _lastTab) return;
    _lastTab = tab;
    if (tab == ShellTab.appointments) _load();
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
      header: PageHeader(title: 'Lịch hẹn', subtitle: 'Quản lý các lượt khám của bạn', big: true),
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
                      message: 'Đặt lịch để nhận số thứ tự và giờ có mặt trước khi đến phòng khám.',
                      actionLabel: 'Đặt lịch khám',
                      actionIcon: Icons.add_rounded,
                      onAction: () => _push(const BookingFlowScreen()),
                    ),
                  },
                for (final (i, a) in shown.indexed) ...[
                  if (i == 0 || _group(shown[i - 1]) != _group(a)) GroupLabel(_group(a), top: i == 0 ? 0 : 8),
                  AppointmentCard(
                    appt: a,
                    onQr: () => _push(AppointmentQrScreen(appointment: a)),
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
                    color: on ? AppColors.primary : AppColors.textSecondary,
                  ),
                ),
                const SizedBox(width: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                  decoration: BoxDecoration(
                    color: on ? AppColors.primaryTint : const Color(0xFFE1E6EE),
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
      decoration: BoxDecoration(color: AppColors.background, borderRadius: BorderRadius.circular(12)),
      child: Row(
        children: [seg('Sắp tới', _Group.upcoming), seg('Đã qua', _Group.past), seg('Đã hủy', _Group.cancelled)],
      ),
    );
  }
}

/// Thẻ lịch hẹn: chuyên khoa + ngày/buổi + trạng thái, ô số liệu (số, giờ dự kiến, bác sĩ), nút thao tác.
class AppointmentCard extends StatelessWidget {
  const AppointmentCard({super.key, required this.appt, this.onQr, this.onTrack, this.onResult, this.onRebook});

  final Appointment appt;
  final VoidCallback? onQr;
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
          // Một nút chính; xem phiếu và hủy lịch nằm trong màn chi tiết.
          Row(
            children: [
              Expanded(
                child: AppButton(label: 'Mã QR check-in', icon: Icons.qr_code_2_rounded, small: true, onPressed: onQr),
              ),
              const SizedBox(width: 4),
              TextButton(
                onPressed: onQr,
                style: TextButton.styleFrom(padding: const EdgeInsets.only(left: 10, right: 2)),
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text('Chi tiết', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                    Icon(Icons.chevron_right_rounded, size: 19),
                  ],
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
              variant: BtnVariant.outline,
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
          const Text(
            'Bạn không check-in trong buổi đã đăng ký nên lịch hẹn hết hiệu lực.',
            style: TextStyle(fontSize: 13, height: 1.5, color: AppColors.textSecondary),
          ),
          const SizedBox(height: 10),
          AppButton(label: 'Đặt lại lịch', variant: BtnVariant.outline, small: true, onPressed: onRebook),
        ];
      case AppointmentStatus.cancelled:
        return [
          const SizedBox(height: 12),
          AppButton(label: 'Đặt lại lịch', variant: BtnVariant.outline, small: true, onPressed: onRebook),
        ];
    }
  }
}
