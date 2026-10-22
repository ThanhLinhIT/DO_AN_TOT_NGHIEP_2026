import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/realtime/hub_refresh.dart';
import '../../../core/realtime/patient_hub.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../appointments/ui/appointment_qr_screen.dart';
import '../../auth/state/auth_controller.dart';
import '../../booking/data/booking_repository.dart';
import '../../booking/models/booking_models.dart';
import '../../booking/ui/booking_flow_screen.dart';
import '../../booking/ui/booking_queue_widgets.dart';
import '../../notifications/ui/notifications_screen.dart';
import '../../notifications/ui/push_permission_card.dart';
import '../../shell/main_shell.dart';
import '../../visits/data/visit_repository.dart';
import '../../visits/models/visit_models.dart';
import '../../visits/ui/visit_detail_screen.dart';

/// Tab Trang chủ: lượt khám hôm nay (realtime), lịch hẹn sắp tới, nhắc tái khám, đặt lịch nhanh theo chuyên khoa.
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
      final today = DateUtils.dateOnly(DateTime.now());
      // Nhắc tái khám: lần khám gần nhất có hẹn tái khám từ hôm nay trở đi và chưa đặt lịch chuyên khoa đó.
      final recheck =
          (results[2] as List<VisitHistoryItem>)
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

  @override
  Widget build(BuildContext context) {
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
                if (_visit != null) ...[
                  const SectionHeader('Lượt khám hôm nay', top: 0),
                  _TodayVisitCard(
                    visit: _visit!,
                    onTrack: () => MainShell.goTo(context, ShellTab.journey),
                    onResult: () => _push(VisitDetailScreen(visitId: _visit!.id)),
                  ),
                ],
                if (_next != null && _progress != null) ...[
                  SectionHeader('Hàng đợi hôm nay', top: _visit == null ? 0 : 20),
                  BookingQueueCard(
                    appointment: _next!,
                    progress: _progress!,
                    onQr: () => _push(AppointmentQrScreen(appointment: _next!)),
                  ),
                ] else if (_next != null) ...[
                  SectionHeader(
                    'Lịch hẹn sắp tới',
                    top: _visit == null ? 0 : 20,
                    action: 'Tất cả',
                    onAction: () => MainShell.goTo(context, ShellTab.appointments),
                  ),
                  _NextAppointmentCard(
                    appt: _next!,
                    onQr: () => _push(AppointmentQrScreen(appointment: _next!)),
                    onDetail: () => MainShell.goTo(context, ShellTab.appointments),
                  ),
                ],
                if (_recheck != null) ...[
                  const SizedBox(height: 12),
                  _RecheckCard(
                    item: _recheck!,
                    onBook: () => _push(BookingFlowScreen(presetSpecialtyName: _recheck!.specialtyName)),
                  ),
                ],
                if (_visit == null && _next == null) const _WelcomeCard(),
                const SizedBox(height: 18),
                AppButton(
                  label: 'Đặt lịch khám',
                  icon: Icons.add_rounded,
                  onPressed: () => _push(const BookingFlowScreen()),
                ),
                if (_specialties.isNotEmpty) ...[
                  const SectionHeader('Chuyên khoa', top: 24),
                  _SpecialtyGrid(
                    specialties: _specialties.take(6).toList(),
                    onTap: (s) => _push(BookingFlowScreen(presetSpecialtyName: s.name)),
                  ),
                  if (_specialties.length > 6)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Center(
                        child: TextButton(
                          onPressed: () => _push(const BookingFlowScreen()),
                          child: Text('Xem tất cả ${_specialties.length} chuyên khoa'),
                        ),
                      ),
                    ),
                ],
                const SectionHeader('Quy trình khám'),
                const _ProcessCard(),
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
    final firstName = name.trim().split(RegExp(r'\s+')).last;
    final hour = DateTime.now().hour;
    final greet = hour < 11 ? 'Chào buổi sáng,' : (hour < 18 ? 'Chào buổi chiều,' : 'Chào buổi tối,');
    return PageHeader(
      child: Row(
        children: [
          Avatar(name: name, size: 44, onDark: true),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(greet, style: TextStyle(fontSize: 12.5, color: Colors.white.withValues(alpha: 0.65))),
                Text(
                  firstName.isEmpty ? name : firstName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Colors.white),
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
    );
  }
}

class _TodayVisitCard extends StatelessWidget {
  const _TodayVisitCard({required this.visit, required this.onTrack, required this.onResult});

  final CurrentVisit visit;
  final VoidCallback onTrack;
  final VoidCallback onResult;

  @override
  Widget build(BuildContext context) {
    final v = visit;
    final done = v.status == VisitStatus.done;
    final go = v.status == VisitStatus.called || (v.status == VisitStatus.waiting && v.peopleAhead == 0);
    final accent = go ? AppColors.success : (done ? AppColors.success : AppColors.primary);
    final subline = switch (v.status) {
      VisitStatus.waiting => switch (v.peopleAhead) {
        null => 'Đang chờ gọi',
        0 => 'Bạn là người tiếp theo',
        final n => 'Còn $n người phía trước',
      },
      VisitStatus.called => 'Mời bạn vào phòng khám',
      VisitStatus.examining => 'Bạn đang được khám',
      VisitStatus.waitingCls => v.returnedFromCls ? 'Chờ bác sĩ gọi lại' : 'Đi làm cận lâm sàng theo chỉ định',
      VisitStatus.done => 'Đã có kết quả khám',
      VisitStatus.skipped => 'Lượt khám đã bị bỏ',
    };
    return AppCard(
      padding: EdgeInsets.zero,
      borderColor: accent.withValues(alpha: 0.3),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            color: go || done ? AppColors.successTint : AppColors.primaryTint,
            padding: const EdgeInsets.fromLTRB(14, 10, 12, 10),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    '${v.specialtyName} · ${v.session.label.toLowerCase()}',
                    style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: accent),
                  ),
                ),
                StatusChip(label: v.status.label, color: v.status.color),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(15),
            child: Column(
              children: [
                Row(
                  children: [
                    Column(
                      children: [
                        const Text(
                          'SỐ',
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.6,
                            color: AppColors.textSecondary,
                          ),
                        ),
                        Text(
                          Fmt.queueNo(v.queueNumber),
                          style: TextStyle(
                            fontSize: 34,
                            fontWeight: FontWeight.w800,
                            height: 1.05,
                            color: accent,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                      ],
                    ),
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
                            'BS. ${v.doctorName}',
                            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.text),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            subline,
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: go ? FontWeight.w700 : FontWeight.w400,
                              color: go ? AppColors.success : AppColors.textSecondary,
                            ),
                          ),
                          if (v.status == VisitStatus.waiting && v.nowServingNumber != null)
                            Text(
                              'Đang khám số ${Fmt.queueNo(v.nowServingNumber!)}',
                              style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                done
                    ? AppButton(
                      label: 'Xem kết quả & đơn thuốc',
                      icon: Icons.description_outlined,
                      small: true,
                      onPressed: onResult,
                    )
                    : AppButton(
                      label: 'Theo dõi hành trình',
                      icon: Icons.monitor_heart_outlined,
                      small: true,
                      onPressed: onTrack,
                    ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _NextAppointmentCard extends StatelessWidget {
  const _NextAppointmentCard({required this.appt, required this.onQr, required this.onDetail});

  final Appointment appt;
  final VoidCallback onQr;
  final VoidCallback onDetail;

  @override
  Widget build(BuildContext context) {
    final a = appt;
    return AppCard(
      child: Column(
        children: [
          Row(
            children: [
              SpecialtyIcon(a.specialtyName),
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
                      '${Fmt.relativeDay(a.date)}, ${Fmt.date(a.date)} · ${a.session.label.toLowerCase()}',
                      style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                    ),
                    if (a.displayNo != null && a.expectedAt != null)
                      Text(
                        'Số ${Fmt.queueNo(a.displayNo!)} · dự kiến ${Fmt.time(a.expectedAt!)}',
                        style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppColors.primary),
                      ),
                  ],
                ),
              ),
              StatusChip(label: 'Đã đặt', color: a.status.color),
            ],
          ),
          const SizedBox(height: 13),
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
                child: AppButton(label: 'Chi tiết', variant: BtnVariant.outline, small: true, onPressed: onDetail),
              ),
            ],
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
      padding: const EdgeInsets.fromLTRB(14, 13, 10, 13),
      borderColor: AppColors.warning.withValues(alpha: 0.3),
      child: Row(
        children: [
          const IconTile(icon: Icons.event_repeat_rounded, color: AppColors.warning, size: 38),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Nhắc tái khám ${Fmt.fullDate(item.recheckDate!)}',
                  style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.text),
                ),
                const SizedBox(height: 2),
                Text(
                  '${item.specialtyName} · BS. ${item.doctorName} — chạm để đặt lịch',
                  style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                ),
              ],
            ),
          ),
          const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted),
        ],
      ),
    );
  }
}

class _WelcomeCard extends StatelessWidget {
  const _WelcomeCard();

  @override
  Widget build(BuildContext context) {
    return const AppCard(
      padding: EdgeInsets.all(16),
      child: Row(
        children: [
          IconTile(icon: Icons.event_available_rounded, color: AppColors.primary, size: 44),
          SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Bạn chưa có lịch hẹn',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppColors.text),
                ),
                SizedBox(height: 3),
                Text(
                  'Đặt lịch trước để được giữ chỗ và nhận số thứ tự nhanh hơn khi đến phòng khám.',
                  style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary, height: 1.45),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SpecialtyGrid extends StatelessWidget {
  const _SpecialtyGrid({required this.specialties, required this.onTap});

  final List<Specialty> specialties;
  final ValueChanged<Specialty> onTap;

  @override
  Widget build(BuildContext context) {
    return GridView.count(
      crossAxisCount: 3,
      shrinkWrap: true,
      padding: EdgeInsets.zero,
      physics: const NeverScrollableScrollPhysics(),
      crossAxisSpacing: 9,
      mainAxisSpacing: 9,
      childAspectRatio: 1.3,
      children: [
        for (final s in specialties)
          AppCard(
            onTap: () => onTap(s),
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 12),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                SpecialtyIcon(s.name),
                const SizedBox(height: 8),
                Text(
                  s.name,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.text,
                    height: 1.3,
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

class _ProcessCard extends StatelessWidget {
  const _ProcessCard();

  @override
  Widget build(BuildContext context) {
    const steps = [
      (Icons.event_available_outlined, 'Đặt lịch', 'Chọn chuyên khoa, ngày và buổi khám.'),
      (Icons.qr_code_scanner_rounded, 'Check-in tại quầy', 'Đưa mã QR để nhận số thứ tự và bác sĩ.'),
      (Icons.monitor_heart_outlined, 'Theo dõi lượt khám', 'Xem số đang khám, nhận thông báo khi sắp đến lượt.'),
      (Icons.description_outlined, 'Nhận kết quả', 'Kết luận, đơn thuốc, kết quả cận lâm sàng trên app.'),
    ];
    return AppCard(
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
