import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/realtime/hub_refresh.dart';
import '../../../core/realtime/patient_hub.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../account/ui/guide_screen.dart';
import '../../appointments/ui/appointment_qr_screen.dart';
import '../../auth/state/auth_controller.dart';
import '../../booking/data/booking_repository.dart';
import '../../booking/models/booking_models.dart';
import '../../booking/ui/booking_flow_screen.dart';
import '../../notifications/ui/notifications_screen.dart';
import '../../shell/main_shell.dart';
import '../../visits/data/visit_repository.dart';
import '../../visits/models/visit_models.dart';
import '../../visits/ui/history_screen.dart';
import '../../visits/ui/visit_detail_screen.dart';
import '../../booking/ui/arrival_text.dart';
import 'support_contacts.dart';
import 'today_hero_card.dart';

/// Tab Trang chủ: thẻ đầu trang đổi theo việc cần làm ngay (realtime); lối tắt, chuyên khoa, liên hệ hỗ trợ cố định.
class HomeTab extends StatefulWidget {
  const HomeTab({super.key});

  @override
  State<HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends State<HomeTab> with HubRefresh {
  CurrentVisit? _visit;
  Appointment? _next;
  BookingProgress? _progress;
  VisitHistoryItem? _recheck;
  VisitHistoryItem? _lastDone;
  List<Specialty> _specialties = const [];
  bool _historyEmpty = true;
  bool _loaded = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void onHubChanged() => _load();

  Future<void> _load() async {
    final booking = context.read<BookingRepository>();
    final visits = context.read<VisitRepository>();
    final shell = context.read<ShellController>();
    try {
      final results = await Future.wait([
        visits.current(),
        booking.appointments(),
        visits.history(),
        booking.specialties(),
      ]);
      final visit = results[0] as CurrentVisit?;
      final appts =
          (results[1] as List<Appointment>).where((a) => a.isUpcoming).toList()..sort(
            (a, b) => a.date.compareTo(b.date) != 0 ? a.date.compareTo(b.date) : a.session.index - b.session.index,
          );
      final history = results[2] as List<VisitHistoryItem>;
      final today = DateUtils.dateOnly(DateTime.now());
      // Nhắc tái khám: lần khám gần nhất có hẹn tái khám từ hôm nay trở đi và chưa đặt lịch chuyên khoa đó.
      final recheck =
          history
              .where((h) => h.recheckDate != null && !h.recheckDate!.isBefore(today))
              .where((h) => !appts.any((a) => a.specialtyName == h.specialtyName))
              .where((h) => visit == null || h.id == visit.id || h.specialtyName != visit.specialtyName)
              .firstOrNull;
      // Lịch hẹn hôm nay chưa check-in → theo dõi hàng đợi đặt lịch (lỗi phần này không chặn cả trang)
      final next = appts.firstOrNull;
      BookingProgress? progress;
      if (next != null && Fmt.sameDay(next.date, DateTime.now())) {
        try {
          progress = await booking.progress(next.id);
        } catch (_) {
          progress = null;
        }
      }
      if (!mounted) return;
      shell.setLiveVisit(visit != null && visit.status != VisitStatus.done && visit.status != VisitStatus.skipped);
      setState(() {
        _visit = visit;
        _next = next;
        _progress = progress;
        _recheck = recheck;
        _lastDone = history.where((h) => h.status == VisitStatus.done).firstOrNull;
        _historyEmpty = history.isEmpty;
        _specialties = results[3] as List<Specialty>;
        _loaded = true;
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

  void _openResult() {
    final last = _lastDone;
    if (last != null) {
      _push(VisitDetailScreen(visitId: last.id));
    } else {
      showToast(context, 'Chưa có kết quả khám. Kết quả sẽ hiện sau lượt khám đầu tiên.', tone: NoteTone.info);
    }
  }

  void _openQr() {
    final next = _next;
    if (next != null) {
      _push(AppointmentQrScreen(appointment: next));
    } else {
      showToast(context, 'Bạn chưa có lịch hẹn nào để check-in', tone: NoteTone.info);
    }
  }

  void _openPrescription() {
    final last = _lastDone;
    if (last != null) {
      _push(VisitDetailScreen(visitId: last.id, openPrescription: true));
    } else {
      showToast(context, 'Chưa có đơn thuốc. Đơn sẽ hiện sau lượt khám đầu tiên.', tone: NoteTone.info);
    }
  }

  @override
  Widget build(BuildContext context) {
    final next = _next;
    // Lịch hẹn hôm nay đang theo dõi bằng thẻ xanh thì không lặp lại ở mục "Lịch hẹn sắp tới".
    final showNext = next != null && !(_visit == null && _progress != null);
    final connected = context.select<PatientHub, bool>((h) => h.connected);
    return HeaderPage(
      header: _Header(onNotifications: () => _push(const NotificationsScreen())),
      onRefresh: _load,
      body: AsyncBody<bool>(
        data: _loaded ? true : null,
        error: _error,
        onRetry: _load,
        builder:
            (_) => PageList(
              children: [
                if (_visit != null)
                  TodayHeroCard.visit(
                    visit: _visit!,
                    onTrack: () => MainShell.goTo(context, ShellTab.journey),
                    onResult: () => _push(VisitDetailScreen(visitId: _visit!.id)),
                    connected: connected,
                  )
                else if (next != null && _progress != null)
                  TodayHeroCard.booking(appointment: next, progress: _progress!, onQr: _openQr, connected: connected)
                else
                  _WelcomeCard(onBook: () => _push(const BookingFlowScreen())),
                const SizedBox(height: 14),
                _QuickActions(
                  onHistory: () => _push(const HistoryScreen()),
                  onResult: _openResult,
                  onPrescription: _openPrescription,
                  onGuide: () => _push(const GuideScreen()),
                ),
                if (_recheck != null) ...[
                  const SectionHeader('Nhắc tái khám'),
                  _RecheckCard(
                    item: _recheck!,
                    onBook: () => _push(BookingFlowScreen(presetSpecialtyName: _recheck!.specialtyName)),
                  ),
                ],
                if (showNext) ...[
                  SectionHeader(
                    'Lịch hẹn sắp tới',
                    action: 'Xem tất cả',
                    onAction: () => MainShell.goTo(context, ShellTab.appointments),
                  ),
                  _NextAppointmentCard(appt: next, onTap: () => MainShell.goTo(context, ShellTab.appointments)),
                ],
                if (_specialties.isNotEmpty) ...[
                  const SectionHeader('Chuyên khoa'),
                  _SpecialtyGrid(
                    specialties: _specialties,
                    onTap: (s) => _push(BookingFlowScreen(presetSpecialtyName: s.name)),
                    onUndetermined: () => _push(BookingFlowScreen(presetSpecialtyName: Specialty.undetermined.name)),
                    onMore: () => _push(const BookingFlowScreen()),
                  ),
                ],
                // Chỉ người chưa từng khám mới cần xem quy trình; người đã khám thấy nhắc tái khám thay vào.
                if (_historyEmpty) ...[
                  SectionHeader('Quy trình khám', action: 'Chi tiết', onAction: () => _push(const GuideScreen())),
                  _ProcessCard(onGuide: () => _push(const GuideScreen())),
                ],
                const SectionHeader('Liên hệ hỗ trợ'),
                const SupportContacts(),
              ],
            ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.onNotifications});

  final VoidCallback onNotifications;

  @override
  Widget build(BuildContext context) {
    final profile = context.watch<AuthController>().profile;
    final unread = context.select<PatientHub, int>((h) => h.unreadCount);
    final name = profile?.fullName ?? '';
    final hour = DateTime.now().hour;
    final greet = hour < 11 ? 'Chào buổi sáng' : (hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối');
    return PageHeader(
      child: Padding(
        padding: const EdgeInsets.only(top: 4),
        child: Row(
          children: [
            Avatar(name: name, size: 40),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(greet, style: const TextStyle(fontSize: 12.5, color: AppColors.textMuted)),
                  Text(
                    name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: AppColors.text),
                  ),
                ],
              ),
            ),
            HeaderButton(
              icon: Icons.notifications_none_rounded,
              tooltip: 'Thông báo',
              badge: unread,
              onTap: onNotifications,
            ),
          ],
        ),
      ),
    );
  }
}

/// Bốn lối tắt cố định, không lặp nút Đặt khám ở giữa thanh tab và nút Mã QR trên thẻ xanh.
class _QuickActions extends StatelessWidget {
  const _QuickActions({
    required this.onHistory,
    required this.onResult,
    required this.onPrescription,
    required this.onGuide,
  });

  final VoidCallback onHistory;
  final VoidCallback onResult;
  final VoidCallback onPrescription;
  final VoidCallback onGuide;

  @override
  Widget build(BuildContext context) {
    final items = [
      // Bốn lối tắt cùng một màu: màu chỉ dùng để báo trạng thái, không dùng để trang trí.
      (Icons.history_rounded, 'Lịch sử', AppColors.primary, onHistory),
      (Icons.description_outlined, 'Kết quả', AppColors.primary, onResult),
      (Icons.medication_outlined, 'Đơn thuốc', AppColors.primary, onPrescription),
      (Icons.menu_book_outlined, 'Hướng dẫn', AppColors.primary, onGuide),
    ];
    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 12),
      child: Row(
        children: [
          for (final (icon, label, color, onTap) in items)
            Expanded(
              child: InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: onTap,
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Column(
                    children: [
                      IconTile(icon: icon, color: color, size: 44),
                      const SizedBox(height: 7),
                      Text(
                        label,
                        textAlign: TextAlign.center,
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.text),
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Lịch hẹn kế tiếp: ô ngày bên trái, chuyên khoa + buổi + số dự kiến bên phải.
class _NextAppointmentCard extends StatelessWidget {
  const _NextAppointmentCard({required this.appt, required this.onTap});

  final Appointment appt;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final a = appt;
    return AppCard(
      onTap: onTap,
      child: Row(
        children: [
          DateBlock(date: a.date),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        a.specialtyName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: AppColors.text),
                      ),
                    ),
                    StatusChip(label: 'Đã đặt', color: AppColors.primary),
                  ],
                ),
                const SizedBox(height: 3),
                Text(
                  [a.session.label, if (a.displayNo != null) 'Số ${Fmt.queueNo(a.displayNo!)}'].join(' · '),
                  style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                ),
                if (a.arrival != null) ...[
                  const SizedBox(height: 3),
                  Row(
                    children: [
                      const Icon(Icons.schedule_rounded, size: 14, color: AppColors.textSecondary),
                      const SizedBox(width: 5),
                      Text(a.arrival!.atText, style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary)),
                    ],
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

class _RecheckCard extends StatelessWidget {
  const _RecheckCard({required this.item, required this.onBook});

  final VisitHistoryItem item;
  final VoidCallback onBook;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      onTap: onBook,
      padding: const EdgeInsets.all(12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const IconTile(icon: Icons.event_repeat_rounded, color: AppColors.orange, size: 40),
          const SizedBox(width: 11),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${item.specialtyName} · ${Fmt.fullDate(item.recheckDate!)}',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.text),
                ),
                const SizedBox(height: 2),
                Text(
                  'BS. ${item.doctorName} hẹn tái khám.',
                  style: const TextStyle(fontSize: 12.5, height: 1.45, color: AppColors.textSecondary),
                ),
                const SizedBox(height: 9),
                Container(
                  height: 36,
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  decoration: BoxDecoration(color: AppColors.primaryTint, borderRadius: BorderRadius.circular(99)),
                  child: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.add_rounded, size: 16, color: AppColors.primary),
                      SizedBox(width: 6),
                      Text(
                        'Đặt lịch tái khám',
                        style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.primary),
                      ),
                    ],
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

/// Chưa có lượt khám / lịch hẹn hôm nay: thẻ xanh mời đặt lịch, cùng vị trí với thẻ lượt khám.
class _WelcomeCard extends StatelessWidget {
  const _WelcomeCard({required this.onBook});

  final VoidCallback onBook;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 15, 14, 15),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          stops: [0, 0.55, 1],
          colors: [Color(0xFF2A86EC), AppColors.primary, AppColors.primaryDeep],
        ),
        boxShadow: const [BoxShadow(color: Color(0x611462C2), blurRadius: 18, spreadRadius: -8, offset: Offset(0, 10))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Hôm nay bạn chưa có lịch khám',
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Colors.white),
          ),
          const SizedBox(height: 5),
          Text(
            'Đặt lịch trước để có số thứ tự và giờ khám dự kiến, không phải chờ lâu tại phòng khám.',
            style: TextStyle(fontSize: 13, color: Colors.white.withValues(alpha: 0.92), height: 1.5),
          ),
          const SizedBox(height: 14),
          FilledButton.icon(
            onPressed: onBook,
            icon: const Icon(Icons.calendar_month_outlined, size: 19),
            label: const Text('Đặt lịch khám'),
            style: FilledButton.styleFrom(
              backgroundColor: Colors.white,
              foregroundColor: AppColors.primary,
              minimumSize: const Size(0, 44),
              textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }
}

/// Chuyên khoa dạng lưới 4 cột, 2 hàng: tối đa 6 khoa, rồi "Chưa rõ khoa" (quầy chọn khoa giúp) và "Tất cả".
class _SpecialtyGrid extends StatelessWidget {
  const _SpecialtyGrid({
    required this.specialties,
    required this.onTap,
    required this.onUndetermined,
    required this.onMore,
  });

  final List<Specialty> specialties;
  final ValueChanged<Specialty> onTap;
  final VoidCallback onUndetermined;
  final VoidCallback onMore;

  static const _columns = 4;
  static const _maxSpecialties = 6;

  @override
  Widget build(BuildContext context) {
    final shown = specialties.where((s) => !s.isUndetermined).take(_maxSpecialties);
    final tiles = [
      for (final s in shown)
        _tile(SpecialtyStyle.of(s.name).icon, SpecialtyStyle.of(s.name).color, s.name, () => onTap(s)),
      _tile(Icons.help_outline_rounded, AppColors.textSecondary, 'Chưa rõ khoa', onUndetermined),
      _tile(Icons.grid_view_rounded, AppColors.textSecondary, 'Tất cả', onMore),
    ];
    return Column(
      children: [
        for (var i = 0; i < tiles.length; i += _columns)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (var j = i; j < i + _columns; j++) Expanded(child: j < tiles.length ? tiles[j] : const SizedBox()),
            ],
          ),
      ],
    );
  }

  Widget _tile(IconData icon, Color color, String label, VoidCallback onTap) {
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(2, 4, 2, 8),
        child: Column(
          children: [
            Container(
              width: 50,
              height: 50,
              decoration: BoxDecoration(color: color.withValues(alpha: 0.1), shape: BoxShape.circle),
              child: Icon(icon, color: color, size: 23),
            ),
            const SizedBox(height: 6),
            Text(
              label,
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w500, color: AppColors.text, height: 1.3),
            ),
          ],
        ),
      ),
    );
  }
}

class _ProcessCard extends StatelessWidget {
  const _ProcessCard({required this.onGuide});

  final VoidCallback onGuide;

  @override
  Widget build(BuildContext context) {
    const steps = [
      (Icons.event_available_outlined, 'Đặt lịch', 'Chọn chuyên khoa, ngày và buổi khám.'),
      (Icons.qr_code_scanner_rounded, 'Check-in tại quầy', 'Đưa mã QR để được phân bác sĩ.'),
      (Icons.route_outlined, 'Theo dõi lượt khám', 'Xem số đang khám, nhận thông báo khi sắp đến lượt.'),
      (Icons.description_outlined, 'Nhận kết quả', 'Kết luận, đơn thuốc, kết quả cận lâm sàng trên app.'),
    ];
    return AppCard(
      onTap: onGuide,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      child: Column(
        children: [
          for (var i = 0; i < steps.length; i++) ...[
            if (i > 0) const Divider(height: 1, color: AppColors.border),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 10),
              child: Row(
                children: [
                  IconTile(icon: steps[i].$1, color: AppColors.primary, size: 32),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${i + 1}. ${steps[i].$2}',
                          style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: AppColors.text),
                        ),
                        Text(
                          steps[i].$3,
                          style: const TextStyle(fontSize: 12.5, height: 1.4, color: AppColors.textSecondary),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
