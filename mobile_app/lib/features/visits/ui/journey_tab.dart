import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/realtime/hub_refresh.dart';
import '../../../core/realtime/patient_hub.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../appointments/ui/appointment_qr_screen.dart';
import '../../booking/data/booking_repository.dart';
import '../../booking/models/booking_models.dart';
import '../../booking/ui/booking_flow_screen.dart';
import '../../home/ui/today_hero_card.dart';
import '../../shell/main_shell.dart';
import '../data/visit_repository.dart';
import '../models/visit_models.dart';
import 'history_screen.dart';
import 'visit_detail_screen.dart';

/// Tab Hành trình (BN-05): theo dõi lượt khám hôm nay theo thời gian thực.
/// Mỗi trạng thái (chờ, sắp đến lượt, được gọi, đang khám, cận lâm sàng, vắng mặt, bỏ lượt, xong) có bố cục riêng
/// để bệnh nhân biết ngay mình cần làm gì. Nhận `VisitChanged` qua SignalR; mất kết nối thì tự tải lại mỗi 30 giây.
class JourneyTab extends StatefulWidget {
  const JourneyTab({super.key});

  @override
  State<JourneyTab> createState() => _JourneyTabState();
}

class _JourneyTabState extends State<JourneyTab> with HubRefresh {
  CurrentVisit? _visit;
  Appointment? _bookedToday;
  BookingProgress? _progress;
  bool _loaded = false;
  Object? _error;
  bool _sending = false;
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    _load();
    _poll = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted && !context.read<PatientHub>().connected) _load();
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  @override
  void onHubChanged() => _load();

  Future<void> _load() async {
    final visits = context.read<VisitRepository>();
    final booking = context.read<BookingRepository>();
    final shell = context.read<ShellController>();
    try {
      final visit = await visits.current();
      Appointment? booked;
      if (visit == null) {
        final today = DateTime.now();
        booked = (await booking.appointments()).where((a) => a.isUpcoming && Fmt.sameDay(a.date, today)).firstOrNull;
      }
      BookingProgress? progress;
      if (booked != null) {
        try {
          progress = await booking.progress(booked.id);
        } catch (_) {
          progress = null;
        }
      }
      if (!mounted) return;
      shell.setLiveVisit(visit != null && visit.status != VisitStatus.done && visit.status != VisitStatus.skipped);
      setState(() {
        _visit = visit;
        _bookedToday = booked;
        _progress = progress;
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

  Future<void> _clsDone() async {
    final ok = await showConfirmSheet(
      context,
      title: 'Bạn đã có kết quả cận lâm sàng?',
      confirmLabel: 'Quay lại hàng đợi',
      cancelLabel: 'Chưa, tôi đang làm',
      content: NoteBox(
        'Bạn sẽ được xếp vào cuối hàng đợi của BS. ${_visit!.doctorName}, tính thứ tự từ lúc bấm. '
        'Mang theo kết quả (bản giấy / phim) khi vào phòng khám.',
        tone: NoteTone.info,
      ),
    );
    if (!ok || !mounted) return;
    setState(() => _sending = true);
    try {
      final v = await context.read<VisitRepository>().clsReturned(_visit!.id);
      if (!mounted) return;
      setState(() => _visit = v);
      showToast(context, 'Đã quay lại hàng đợi — vui lòng chờ bác sĩ gọi');
    } catch (e) {
      if (mounted) showApiError(context, e);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  String get _subtitle {
    final v = _visit;
    if (v == null) return _bookedToday != null ? 'Đã đặt lịch · chờ check-in' : 'Theo dõi lượt khám của bạn';
    return switch (v.status) {
      VisitStatus.waiting when v.absentCount > 0 => 'Bạn đã vắng mặt — đang chờ gọi lại',
      VisitStatus.waiting => v.isNearTurn ? 'Sắp đến lượt bạn' : 'Đang chờ được gọi',
      VisitStatus.called => 'Đến lượt bạn',
      VisitStatus.examining => 'Đang trong phòng khám',
      VisitStatus.waitingCls => v.returnedFromCls ? 'Chờ bác sĩ gọi lại' : 'Chờ kết quả cận lâm sàng',
      VisitStatus.done => 'Lượt khám đã hoàn tất',
      VisitStatus.skipped => 'Lượt khám đã bị bỏ',
    };
  }

  @override
  Widget build(BuildContext context) {
    final v = _visit;
    final live = v != null && v.status != VisitStatus.done && v.status != VisitStatus.skipped;
    return HeaderPage(
      header: PageHeader(
        title: 'Hành trình khám',
        subtitle: v == null ? _subtitle : '${Fmt.fullDate(v.date)} · ${v.specialtyName}',
        big: true,
        actions: [
          if (live) const Padding(padding: EdgeInsets.only(top: 6, right: 8), child: _LiveIndicator()),
          HeaderButton(icon: Icons.history_rounded, tooltip: 'Lịch sử khám', onTap: () => _push(const HistoryScreen())),
        ],
      ),
      onRefresh: _load,
      body: AsyncBody<bool>(
        data: _loaded ? true : null,
        error: _error,
        onRetry: _load,
        builder: (_) => PageList(children: _content()),
      ),
    );
  }

  List<Widget> _content() {
    final v = _visit;
    if (v == null) {
      final b = _bookedToday;
      if (b != null) return _bookedState(b);
      return [
        const SizedBox(height: 10),
        MessageView(
          icon: Icons.confirmation_number_outlined,
          title: 'Hôm nay bạn chưa có lượt khám',
          message:
              'Đặt lịch khám và check-in tại quầy để bắt đầu theo dõi hành trình: số thứ tự, số đang khám '
              'và thông báo khi sắp đến lượt.',
          actionLabel: 'Đặt lịch khám',
          actionIcon: Icons.add_rounded,
          onAction: () => _push(const BookingFlowScreen()),
        ),
      ];
    }
    final body = switch (v.status) {
      VisitStatus.waiting when v.absentCount > 0 => _absentState(v),
      VisitStatus.waiting => _waitingState(v),
      VisitStatus.called => _calledState(v),
      VisitStatus.examining => _examiningState(v),
      VisitStatus.waitingCls => _clsState(v),
      VisitStatus.done => _doneState(v),
      VisitStatus.skipped => _skippedState(v),
    };
    return [
      ...body,
      if (v.status != VisitStatus.skipped) ...[
        const SectionHeader('Các bước', top: 18),
        AppCard(padding: const EdgeInsets.fromLTRB(14, 14, 14, 2), child: _Timeline(visit: v)),
      ],
    ];
  }

  /* ---------------- Các trạng thái ---------------- */

  List<Widget> _bookedState(Appointment a) => [
    if (_progress != null)
      TodayHeroCard.booking(
        appointment: a,
        progress: _progress!,
        onQr: () => _push(AppointmentQrScreen(appointment: a)),
      )
    else
      AppCard(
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
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppColors.text),
                      ),
                      Text(
                        'Hôm nay · ${a.sessionText}',
                        style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            AppButton(
              label: 'Xem mã QR check-in',
              icon: Icons.qr_code_2_rounded,
              onPressed: () => _push(AppointmentQrScreen(appointment: a)),
            ),
          ],
        ),
      ),
    if (_progress != null) ...[
      const SectionHeader('Giờ giấc hôm nay', top: 18),
      AppCard(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
        child: KeyValueList([
          ('Có mặt tại quầy', Fmt.time(_progress!.arrival.at)),
          if (_progress!.arrival.beforeCounterOpens) ('Quầy mở', Fmt.time(_progress!.arrival.counterOpensAt!)),
          ('Đến muộn', 'sau ${Fmt.time(_progress!.keepSlotUntil)} xếp theo giờ check-in'),
          (
            'Đang gọi tới',
            _progress!.nowServingNo == null ? 'Chưa gọi số nào' : 'Số ${Fmt.queueNo(_progress!.nowServingNo!)}',
          ),
        ]),
      ),
    ],
    const SizedBox(height: 12),
    const NoteBox(
      'Check-in tại quầy để được phân bác sĩ và theo dõi lượt khám ngay tại đây. '
      'Hết buổi mà chưa check-in thì lịch hẹn chuyển sang Hết hạn.',
      tone: NoteTone.info,
    ),
  ];

  List<Widget> _waitingState(CurrentVisit v) {
    final near = v.isNearTurn;
    final ahead = v.peopleAhead ?? 0;
    return [
      _NowCard(
        visit: v,
        chip: near ? 'Sắp đến lượt' : 'Đang chờ khám',
        color: near ? AppColors.warning : AppColors.primary,
        progress: ((10 - ahead.clamp(0, 10)) / 10).clamp(0.06, 1.0),
        stats: [
          if (v.nowServingNumber != null) ('Đang gọi', Fmt.queueNo(v.nowServingNumber!)),
          ('Phía trước', ahead == 0 ? 'Không còn ai' : '$ahead người'),
          if (v.estimatedExamAt != null)
            ('Khám dự kiến', '~${Fmt.time(v.estimatedExamAt!)}')
          else
            ('Check-in', Fmt.time(v.checkedInAt)),
        ],
      ),
      const SizedBox(height: 12),
      NoteBox(
        near
            ? 'Sắp đến lượt bạn — vui lòng có mặt trước ${v.room ?? 'phòng khám'} của BS. ${v.doctorName} và chú ý loa gọi số.'
            : 'Bạn sẽ nhận thông báo khi còn ${v.nearTurnThreshold} người phía trước. '
                'Có thể rời khu chờ một lúc nhưng nhớ quay lại kịp.',
        tone: near ? NoteTone.warning : NoteTone.info,
      ),
    ];
  }

  List<Widget> _calledState(CurrentVisit v) => [
    _NowCard(
      visit: v,
      chip: 'Mời vào phòng khám',
      color: AppColors.success,
      progress: 1,
      stats: [if (v.room != null) ('Mời vào', v.room!), ('Bác sĩ', 'BS. ${v.doctorName}')],
    ),
    const SizedBox(height: 12),
    NoteBox(
      'Nếu bạn không có mặt, bác sĩ sẽ đánh dấu vắng mặt và gọi người tiếp theo. '
      'Vắng ${v.absentLimit} lần trong buổi sẽ bị bỏ lượt.',
      tone: NoteTone.warning,
    ),
  ];

  List<Widget> _examiningState(CurrentVisit v) => [
    _NowCard(
      visit: v,
      chip: 'Đang khám',
      color: AppColors.success,
      progress: 1,
      stats: [('Bác sĩ', 'BS. ${v.doctorName}'), if (v.startedAt != null) ('Bắt đầu', Fmt.time(v.startedAt!))],
    ),
    const SizedBox(height: 12),
    const NoteBox(
      'Kết luận, lời dặn và đơn thuốc sẽ hiện trên ứng dụng ngay khi bác sĩ hoàn tất lượt khám.',
      tone: NoteTone.info,
    ),
  ];

  List<Widget> _clsState(CurrentVisit v) {
    if (v.returnedFromCls) {
      return [
        _NowCard(
          visit: v,
          chip: 'Chờ bác sĩ gọi lại',
          color: AppColors.primary,
          progress: 0.85,
          stats: [
            ('Bác sĩ', 'BS. ${v.doctorName}'),
            if (v.peopleAhead != null) ('Phía trước', '${v.peopleAhead} người'),
          ],
        ),
        const SizedBox(height: 12),
        const NoteBox(
          'Đã báo có kết quả. Bác sĩ sẽ gọi lại để đọc kết quả và kết luận — vui lòng chờ tại khu khám.',
          tone: NoteTone.success,
        ),
      ];
    }
    return [
      _ClsBanner(visit: v),
      const SectionHeader('Chỉ định của bác sĩ', top: 18),
      AppCard(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
        child: Column(
          children: [for (var i = 0; i < v.clsOrders.length; i++) _ClsOrderTile(order: v.clsOrders[i], first: i == 0)],
        ),
      ),
      const SizedBox(height: 12),
      const AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Các bước tiếp theo',
              style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.text),
            ),
            SizedBox(height: 10),
            _NumberedLine(1, 'Đến nơi thực hiện ghi ở trên — chỉ cần đọc tên, chỉ định đã có trong hệ thống.'),
            _NumberedLine(2, 'Nhận kết quả trực tiếp (bản giấy hoặc phim).'),
            _NumberedLine(3, 'Bấm nút bên dưới để quay lại hàng đợi của bác sĩ.', last: true),
          ],
        ),
      ),
      const SizedBox(height: 14),
      AppButton(
        label: 'Tôi đã có kết quả, quay lại hàng đợi',
        icon: Icons.check_rounded,
        loading: _sending,
        onPressed: _clsDone,
      ),
      const SizedBox(height: 10),
      const NoteBox(
        'Nếu không dùng được ứng dụng, nhờ quầy tiếp đón báo giúp để quay lại hàng đợi.',
        tone: NoteTone.warning,
        icon: Icons.info_outline,
      ),
    ];
  }

  List<Widget> _absentState(CurrentVisit v) => [
    _NowCard(
      visit: v,
      chip: 'Vắng mặt lần ${v.absentCount}',
      color: AppColors.orange,
      progress: ((10 - (v.peopleAhead ?? 10).clamp(0, 10)) / 10).clamp(0.06, 1.0),
      stats: [
        if (v.nowServingNumber != null) ('Đang gọi', Fmt.queueNo(v.nowServingNumber!)),
        if (v.peopleAhead != null) ('Phía trước', '${v.peopleAhead} người'),
      ],
    ),
    const SizedBox(height: 12),
    NoteBox(
      'Lượt khám đã quay về cuối hàng đợi và bạn vẫn được gọi lại. Vui lòng có mặt tại khu khám — '
      'vắng đủ ${v.absentLimit} lần trong buổi sẽ bị bỏ lượt.',
      tone: NoteTone.warning,
    ),
  ];

  List<Widget> _doneState(CurrentVisit v) => [
    AppCard(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            width: 56,
            height: 56,
            alignment: Alignment.center,
            decoration: const BoxDecoration(color: AppColors.success, shape: BoxShape.circle),
            child: const Icon(Icons.check_rounded, color: Colors.white, size: 30),
          ),
          const SizedBox(height: 12),
          const Text(
            'Khám xong',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.text),
          ),
          const SizedBox(height: 3),
          Text(
            'Số ${Fmt.queueNo(v.queueNumber)} · BS. ${v.doctorName}'
            '${v.completedAt != null ? ' · ${Fmt.time(v.completedAt!)}' : ''}',
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
          ),
          const SizedBox(height: 16),
          AppButton(
            label: 'Xem kết quả & đơn thuốc',
            icon: Icons.description_outlined,
            onPressed: () => _push(VisitDetailScreen(visitId: v.id)),
          ),
        ],
      ),
    ),
  ];

  List<Widget> _skippedState(CurrentVisit v) => [
    AppCard(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const IconTile(icon: Icons.block_rounded, color: AppColors.danger, size: 42),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Đã bỏ lượt',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.danger),
                    ),
                    Text(
                      'Vắng mặt ${v.absentCount} lần trong buổi',
                      style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 15),
          const NoteBox(
            'Lượt khám không được gọi lại trong buổi này. Vui lòng liên hệ quầy tiếp đón hoặc đặt lịch cho buổi khác.',
          ),
          const SizedBox(height: 14),
          AppButton(
            label: 'Đặt lịch buổi khác',
            icon: Icons.add_rounded,
            onPressed: () => _push(BookingFlowScreen(presetSpecialtyName: v.specialtyName)),
          ),
        ],
      ),
    ),
  ];
}

/* ---------------- Thành phần ---------------- */

/// Thẻ trạng thái hiện tại: nhãn, vòng tiến độ quanh số thứ tự, hàng số liệu.
class _NowCard extends StatelessWidget {
  const _NowCard({
    required this.visit,
    required this.chip,
    required this.color,
    required this.progress,
    required this.stats,
  });

  final CurrentVisit visit;
  final String chip;
  final Color color;
  final double progress;
  final List<(String, String)> stats;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 16, 14, 14),
      child: Column(
        children: [
          StatusChip(label: chip, color: color),
          const SizedBox(height: 14),
          SizedBox(
            width: 140,
            height: 140,
            child: Stack(
              fit: StackFit.expand,
              children: [
                CircularProgressIndicator(
                  value: progress,
                  strokeWidth: 10,
                  strokeCap: StrokeCap.round,
                  color: color,
                  backgroundColor: color.withValues(alpha: 0.1),
                ),
                Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const Text(
                      'SỐ CỦA BẠN',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.5,
                        color: AppColors.textMuted,
                      ),
                    ),
                    Text(
                      Fmt.queueNo(visit.queueNumber),
                      style: TextStyle(
                        fontSize: 42,
                        height: 1.1,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -1,
                        color: color,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          if (visit.room != null && visit.status != VisitStatus.done) ...[
            const SizedBox(height: 10),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.meeting_room_outlined, size: 18, color: AppColors.textSecondary),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    '${visit.room} · BS. ${visit.doctorName}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.textSecondary),
                  ),
                ),
              ],
            ),
          ],
          const SizedBox(height: 14),
          const Divider(height: 1, color: AppColors.border),
          const SizedBox(height: 12),
          IntrinsicHeight(
            child: Row(
              children: [
                for (var i = 0; i < stats.length; i++) ...[
                  if (i > 0) const VerticalDivider(width: 1, color: AppColors.border),
                  Expanded(
                    child: Column(
                      children: [
                        Text(stats[i].$1, style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary)),
                        const SizedBox(height: 2),
                        Text(
                          stats[i].$2,
                          textAlign: TextAlign.center,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.text),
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
    );
  }
}

/// Dòng thời gian dọc các bước của lượt khám; bước hiện tại tô viền xanh, bước đã qua có dấu tích và giờ.
class _Timeline extends StatelessWidget {
  const _Timeline({required this.visit});

  final CurrentVisit visit;

  @override
  Widget build(BuildContext context) {
    final v = visit;
    final cls = v.clsOrders.isNotEmpty || v.status == VisitStatus.waitingCls;
    final steps = <(String, String?)>[
      ('Check-in tại quầy', 'Lúc ${Fmt.time(v.checkedInAt)}'),
      ('Chờ khám', 'BS. ${v.doctorName}'),
      ('Khám lâm sàng', v.startedAt == null ? null : 'Lúc ${Fmt.time(v.startedAt!)}'),
      if (cls) ('Cận lâm sàng', v.clsOrders.isEmpty ? null : '${v.clsOrders.length} chỉ định'),
      ('Kết luận & nhận đơn thuốc', v.completedAt == null ? null : 'Lúc ${Fmt.time(v.completedAt!)}'),
    ];
    // Vị trí bước hiện tại.
    final idx = switch (v.status) {
      // Đã làm xong CLS, chờ bác sĩ gọi lại để kết luận.
      VisitStatus.waiting => v.returnedFromCls && cls ? 4 : 1,
      VisitStatus.called => 1,
      VisitStatus.examining => cls ? 4 : 2,
      VisitStatus.waitingCls => v.returnedFromCls ? 4 : 3,
      VisitStatus.done || VisitStatus.skipped => steps.length,
    };
    final hint = switch (v.status) {
      VisitStatus.waiting when v.returnedFromCls => 'Chờ bác sĩ gọi lại',
      VisitStatus.waiting => switch (v.peopleAhead) {
        null => 'Đang chờ gọi',
        0 => 'Bạn là người tiếp theo',
        final n => 'Còn $n người phía trước',
      },
      VisitStatus.called => 'Mời vào phòng khám',
      VisitStatus.examining => 'Bác sĩ đang khám',
      VisitStatus.waitingCls => v.returnedFromCls ? 'Chờ bác sĩ gọi lại' : 'Đi làm theo chỉ định',
      _ => null,
    };
    return Column(
      children: [
        for (var i = 0; i < steps.length; i++)
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(
                  width: 24,
                  child: Column(
                    children: [
                      _StepMark(state: i < idx ? 0 : (i == idx ? 1 : 2)),
                      if (i < steps.length - 1)
                        Expanded(child: Container(width: 2, color: i < idx ? AppColors.primary : AppColors.border)),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 14, top: 2),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          steps[i].$1,
                          style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: i == idx ? FontWeight.w700 : (i < idx ? FontWeight.w600 : FontWeight.w500),
                            color: i == idx ? AppColors.primary : (i < idx ? AppColors.text : AppColors.textMuted),
                          ),
                        ),
                        if ((i == idx ? hint ?? steps[i].$2 : (i < idx ? steps[i].$2 : null)) case final sub?)
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: Text(sub, style: const TextStyle(fontSize: 13, color: AppColors.textMuted)),
                          ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

class _StepMark extends StatelessWidget {
  const _StepMark({required this.state});

  /// 0 = đã qua, 1 = hiện tại, 2 = chưa tới.
  final int state;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 24,
      height: 24,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: state == 0 ? AppColors.primary : Colors.white,
        shape: BoxShape.circle,
        border: Border.all(color: state == 2 ? AppColors.borderStrong : AppColors.primary, width: 2),
        boxShadow: state == 1 ? [const BoxShadow(color: AppColors.primaryTint, spreadRadius: 4)] : null,
      ),
      child: switch (state) {
        0 => const Icon(Icons.check_rounded, size: 14, color: Colors.white),
        1 => Container(
          width: 9,
          height: 9,
          decoration: const BoxDecoration(color: AppColors.primary, shape: BoxShape.circle),
        ),
        _ => null,
      },
    );
  }
}

class _LiveIndicator extends StatefulWidget {
  const _LiveIndicator();

  @override
  State<_LiveIndicator> createState() => _LiveIndicatorState();
}

class _LiveIndicatorState extends State<_LiveIndicator> with SingleTickerProviderStateMixin {
  late final AnimationController _blink = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400))
    ..repeat(reverse: true);

  @override
  void dispose() {
    _blink.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final connected = context.select<PatientHub, bool>((h) => h.connected);
    final color = connected ? AppColors.success : AppColors.warning;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(99)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          FadeTransition(
            opacity: Tween(begin: 0.25, end: 1.0).animate(_blink),
            child: Icon(Icons.circle, size: 7, color: color),
          ),
          const SizedBox(width: 5),
          Text(
            connected ? 'Trực tiếp' : 'Đang kết nối lại',
            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: color),
          ),
        ],
      ),
    );
  }
}

/// Thẻ tím đầu giai đoạn cận lâm sàng: số dịch vụ cần làm và phiếu chỉ định.
class _ClsBanner extends StatelessWidget {
  const _ClsBanner({required this.visit});

  final CurrentVisit visit;

  @override
  Widget build(BuildContext context) {
    final v = visit;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: AppColors.violet, borderRadius: BorderRadius.circular(20)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Làm cận lâm sàng',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: Colors.white),
                ),
              ),
              if (v.clsSlipNo != null)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.16),
                    borderRadius: BorderRadius.circular(99),
                  ),
                  child: Text(
                    'Phiếu ${v.clsSlipNo}',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Colors.white),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 5),
          Text(
            'BS. ${v.doctorName} đã chỉ định ${v.clsOrders.length} dịch vụ. Làm xong tất cả rồi bấm '
            '"Tôi đã có kết quả" để quay lại hàng đợi nghe kết luận.',
            style: TextStyle(fontSize: 13.5, color: Colors.white.withValues(alpha: 0.85), height: 1.5),
          ),
        ],
      ),
    );
  }
}

class _ClsOrderTile extends StatelessWidget {
  const _ClsOrderTile({required this.order, required this.first});

  final ClsOrder order;
  final bool first;

  @override
  Widget build(BuildContext context) {
    final o = order;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12),
      decoration: BoxDecoration(border: first ? null : const Border(top: BorderSide(color: AppColors.border))),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          IconTile(icon: clsIcon(order.group), color: AppColors.violet, size: 40),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  o.name,
                  style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: AppColors.text),
                ),
                if ((o.note ?? '').isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(o.note!, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                  ),
                const SizedBox(height: 4),
                Row(
                  children: [
                    const Icon(Icons.place_outlined, size: 14, color: AppColors.primary),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        (o.place ?? '').isNotEmpty ? o.place! : '${o.group} — hỏi quầy tiếp đón',
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.primary),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _NumberedLine extends StatelessWidget {
  const _NumberedLine(this.n, this.text, {this.last = false});

  final int n;
  final String text;
  final bool last;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: last ? 0 : 9),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          CircleAvatar(
            radius: 10,
            backgroundColor: AppColors.primaryTint,
            child: Text(
              '$n',
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: AppColors.primary),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(text, style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary, height: 1.5)),
          ),
        ],
      ),
    );
  }
}
