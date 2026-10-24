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
import '../../notifications/ui/push_permission_card.dart';
import '../../shell/main_shell.dart';
import '../../visits/data/visit_repository.dart';
import '../../visits/models/visit_models.dart';
import '../../visits/ui/history_screen.dart';
import '../../visits/ui/visit_detail_screen.dart';
import 'today_hero_card.dart';

/// Tab Trang chủ: thẻ lượt khám hôm nay (realtime), lối tắt, lịch hẹn sắp tới, nhắc tái khám, chuyên khoa.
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
      _push(VisitDetailScreen(visitId: last.id));
    } else {
      showToast(context, 'Chưa có đơn thuốc. Đơn sẽ hiện sau lượt khám đầu tiên.', tone: NoteTone.info);
    }
  }

  @override
  Widget build(BuildContext context) {
    final next = _next;
    // Lịch hẹn hôm nay đang theo dõi bằng thẻ xanh thì không lặp lại ở mục "Lịch hẹn sắp tới".
    final showNext = next != null && !(_visit == null && _progress != null);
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
                const PushPermissionCard(),
                if (_visit != null)
                  TodayHeroCard.visit(
                    visit: _visit!,
                    onTrack: () => MainShell.goTo(context, ShellTab.journey),
                    onResult: () => _push(VisitDetailScreen(visitId: _visit!.id)),
                  )
                else if (next != null && _progress != null)
                  TodayHeroCard.booking(appointment: next, progress: _progress!, onQr: _openQr)
                else
                  const _WelcomeCard(),
                const SizedBox(height: 14),
                _QuickActions(
                  onBook: () => _push(const BookingFlowScreen()),
                  onQr: _openQr,
                  onResults: () => _push(const HistoryScreen()),
                  onPrescription: _openPrescription,
                ),
                if (_recheck != null) ...[
                  const SizedBox(height: 12),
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
                  SectionHeader('Chuyên khoa', action: 'Tất cả', onAction: () => _push(const BookingFlowScreen())),
                  _SpecialtyStrip(
                    specialties: _specialties,
                    onTap: (s) => _push(BookingFlowScreen(presetSpecialtyName: s.name)),
                  ),
                ],
                if (_visit == null && next == null) ...[
                  const SectionHeader('Quy trình khám'),
                  _ProcessCard(onGuide: () => _push(const GuideScreen())),
                ],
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
            Avatar(name: name, size: 44),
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

/// Bốn lối tắt dùng nhiều nhất, đặt trong một thẻ trắng.
class _QuickActions extends StatelessWidget {
  const _QuickActions({
    required this.onBook,
    required this.onQr,
    required this.onResults,
    required this.onPrescription,
  });

  final VoidCallback onBook;
  final VoidCallback onQr;
  final VoidCallback onResults;
  final VoidCallback onPrescription;

  @override
  Widget build(BuildContext context) {
    final items = [
      (Icons.calendar_month_outlined, 'Đặt lịch\nkhám', AppColors.primary, onBook),
      (Icons.qr_code_2_rounded, 'Mã QR\ncheck-in', AppColors.cyan, onQr),
      (Icons.description_outlined, 'Kết quả\nkhám', AppColors.success, onResults),
      (Icons.medication_outlined, 'Đơn\nthuốc', AppColors.orange, onPrescription),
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
                      IconTile(icon: icon, color: color, size: 48),
                      const SizedBox(height: 7),
                      Text(
                        label,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w500,
                          color: AppColors.text,
                          height: 1.3,
                        ),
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
                        style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.text),
                      ),
                    ),
                    StatusChip(label: 'Đã đặt', color: AppColors.success),
                  ],
                ),
                const SizedBox(height: 3),
                Text(
                  [a.session.label, if (a.displayNo != null) 'STT dự kiến ${Fmt.queueNo(a.displayNo!)}'].join(' · '),
                  style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                ),
                if (a.expectedAt != null) ...[
                  const SizedBox(height: 3),
                  Row(
                    children: [
                      const Icon(Icons.schedule_rounded, size: 14, color: AppColors.textSecondary),
                      const SizedBox(width: 5),
                      Text(
                        'Dự kiến vào khám ~${Fmt.time(a.expectedAt!)}',
                        style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                      ),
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
      color: AppColors.warningTint,
      padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
      child: Row(
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(11)),
            child: const Icon(Icons.event_repeat_rounded, size: 20, color: AppColors.warning),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Hẹn tái khám ${Fmt.fullDate(item.recheckDate!)}',
                  style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.text),
                ),
                const SizedBox(height: 2),
                Text(
                  '${item.specialtyName} · chạm để đặt lịch',
                  style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                ),
              ],
            ),
          ),
          const Icon(Icons.chevron_right_rounded, color: AppColors.warning),
        ],
      ),
    );
  }
}

/// Chưa có lượt khám / lịch hẹn hôm nay: thẻ xanh mời đặt lịch, cùng vị trí với thẻ lượt khám.
class _WelcomeCard extends StatelessWidget {
  const _WelcomeCard();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: AppColors.primary, borderRadius: BorderRadius.circular(20)),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Hôm nay bạn chưa có lượt khám',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Colors.white),
                ),
                const SizedBox(height: 4),
                Text(
                  'Đặt lịch trước để có số thứ tự và giờ khám dự kiến, không phải chờ lâu tại phòng khám.',
                  style: TextStyle(fontSize: 12.5, color: Colors.white.withValues(alpha: 0.8), height: 1.45),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(16),
            ),
            child: const Icon(Icons.event_available_rounded, color: Colors.white, size: 28),
          ),
        ],
      ),
    );
  }
}

/// Chuyên khoa dạng hàng icon tròn cuộn ngang.
class _SpecialtyStrip extends StatelessWidget {
  const _SpecialtyStrip({required this.specialties, required this.onTap});

  final List<Specialty> specialties;
  final ValueChanged<Specialty> onTap;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 100,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: specialties.length,
        separatorBuilder: (_, _) => const SizedBox(width: 6),
        itemBuilder: (_, i) {
          final s = specialties[i];
          final style = SpecialtyStyle.of(s.name);
          return InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: () => onTap(s),
            child: SizedBox(
              width: 76,
              child: Column(
                children: [
                  Container(
                    width: 56,
                    height: 56,
                    decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
                    child: Icon(style.icon, color: style.color, size: 26),
                  ),
                  const SizedBox(height: 7),
                  Text(
                    s.name,
                    textAlign: TextAlign.center,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w500,
                      color: AppColors.text,
                      height: 1.3,
                    ),
                  ),
                ],
              ),
            ),
          );
        },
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
      (Icons.qr_code_scanner_rounded, 'Check-in tại quầy', 'Đưa mã QR để nhận số thứ tự và bác sĩ.'),
      (Icons.route_outlined, 'Theo dõi lượt khám', 'Xem số đang khám, nhận thông báo khi sắp đến lượt.'),
      (Icons.description_outlined, 'Nhận kết quả', 'Kết luận, đơn thuốc, kết quả cận lâm sàng trên app.'),
    ];
    return AppCard(
      onTap: onGuide,
      child: Column(
        children: [
          for (var i = 0; i < steps.length; i++)
            Padding(
              padding: EdgeInsets.only(bottom: i == steps.length - 1 ? 0 : 13),
              child: Row(
                children: [
                  IconTile(icon: steps[i].$1, color: AppColors.primary, size: 36),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${i + 1}. ${steps[i].$2}',
                          style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.text),
                        ),
                        Text(steps[i].$3, style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary)),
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
