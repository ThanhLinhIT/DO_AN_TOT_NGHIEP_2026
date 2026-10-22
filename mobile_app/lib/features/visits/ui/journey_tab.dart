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
import '../../booking/ui/booking_queue_widgets.dart';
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
    return HeaderPage(
      header: PageHeader(
        title: 'Hành trình khám',
        subtitle: _subtitle,
        big: true,
        actions: [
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
    return switch (v.status) {
      VisitStatus.waiting when v.absentCount > 0 => _absentState(v),
      VisitStatus.waiting => _waitingState(v),
      VisitStatus.called => _calledState(v),
      VisitStatus.examining => _examiningState(v),
      VisitStatus.waitingCls => _clsState(v),
      VisitStatus.done => _doneState(v),
      VisitStatus.skipped => _skippedState(v),
    };
  }

  /* ---------------- Các trạng thái ---------------- */

  List<Widget> _bookedState(Appointment a) => [
    if (_progress != null)
      BookingQueueCard(appointment: a, progress: _progress!, onQr: () => _push(AppointmentQrScreen(appointment: a)))
    else
      AppCard(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                SpecialtyIcon(a.specialtyName, size: 40),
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
                        style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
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
    const SizedBox(height: 12),
    const NoteBox(
      'Sau khi check-in, bạn được phân bác sĩ và theo dõi lượt khám ngay tại đây. Hết buổi mà chưa check-in thì lịch hẹn chuyển sang Hết hạn.',
      tone: NoteTone.neutral,
    ),
  ];

  List<Widget> _waitingState(CurrentVisit v) {
    final near = v.isNearTurn;
    final ahead = v.peopleAhead ?? 0;
    final tone = near ? AppColors.warning : AppColors.primary;
    return [
      AppCard(padding: const EdgeInsets.all(18), child: _StepTrack(visit: v)),
      if (near) ...[
        const SizedBox(height: 12),
        const _Banner(
          icon: Icons.hourglass_bottom_rounded,
          color: AppColors.warning,
          title: 'Sắp đến lượt khám',
          text: 'Vui lòng có mặt trước phòng khám và chú ý loa gọi số.',
        ),
      ],
      const SizedBox(height: 12),
      _BigNumber(visit: v, tone: near ? _Tone.warn : _Tone.neutral),
      const SizedBox(height: 12),
      AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Expanded(
                  child: Text('Số người phía trước', style: TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                ),
                _LiveIndicator(),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(
                  '$ahead',
                  style: TextStyle(
                    fontSize: 40,
                    height: 1,
                    fontWeight: FontWeight.w800,
                    color: tone,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
                const SizedBox(width: 8),
                const Padding(
                  padding: EdgeInsets.only(bottom: 4),
                  child: Text('người', style: TextStyle(fontSize: 13.5, color: AppColors.textSecondary)),
                ),
                const Spacer(),
                if (v.nowServingNumber != null)
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      const Text('Đang khám', style: TextStyle(fontSize: 11.5, color: AppColors.textMuted)),
                      Text(
                        'Số ${Fmt.queueNo(v.nowServingNumber!)}',
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppColors.text),
                      ),
                    ],
                  ),
              ],
            ),
            const SizedBox(height: 14),
            _QueueMeter(ahead: ahead, color: tone),
            const SizedBox(height: 10),
            Text(
              near
                  ? 'Đã tới ngưỡng ${v.nearTurnThreshold} người — bạn đã được thông báo sắp đến lượt.'
                  : 'Bạn sẽ nhận thông báo khi còn ${v.nearTurnThreshold} người phía trước. '
                      'Có thể rời khu chờ một lúc nhưng nhớ quay lại kịp.',
              style: const TextStyle(fontSize: 12, color: AppColors.textSecondary, height: 1.5),
            ),
          ],
        ),
      ),
      const SizedBox(height: 12),
      _DoctorRow(visit: v),
    ];
  }

  List<Widget> _calledState(CurrentVisit v) => [
    AppCard(padding: const EdgeInsets.all(18), child: _StepTrack(visit: v)),
    const SizedBox(height: 12),
    _Banner(
      icon: Icons.campaign_rounded,
      color: AppColors.success,
      title: 'Mời vào phòng khám',
      text: 'Số ${Fmt.queueNo(v.queueNumber)} · BS. ${v.doctorName}',
      strong: true,
    ),
    const SizedBox(height: 12),
    _BigNumber(visit: v, tone: _Tone.go, caption: 'Đến lượt bạn'),
    const SizedBox(height: 12),
    NoteBox(
      'Nếu bạn không có mặt, bác sĩ sẽ đánh dấu vắng mặt và gọi người tiếp theo. '
      'Vắng ${v.absentLimit} lần trong buổi sẽ bị bỏ lượt.',
      tone: NoteTone.warning,
    ),
  ];

  List<Widget> _examiningState(CurrentVisit v) => [
    AppCard(padding: const EdgeInsets.all(18), child: _StepTrack(visit: v)),
    const SizedBox(height: 12),
    _BigNumber(visit: v, tone: _Tone.go, caption: 'Đang khám'),
    const SizedBox(height: 12),
    _DoctorRow(visit: v),
    const SizedBox(height: 12),
    const NoteBox('Kết luận, lời dặn và đơn thuốc sẽ hiện trên ứng dụng ngay khi bác sĩ hoàn tất lượt khám.'),
  ];

  List<Widget> _clsState(CurrentVisit v) {
    if (v.returnedFromCls) {
      return [
        AppCard(padding: const EdgeInsets.all(18), child: _StepTrack(visit: v)),
        const SizedBox(height: 12),
        const _Banner(
          icon: Icons.task_alt_rounded,
          color: AppColors.success,
          title: 'Đã báo có kết quả',
          text: 'Bác sĩ sẽ gọi lại để đọc kết quả và kết luận. Vui lòng chờ tại khu khám.',
        ),
        const SizedBox(height: 12),
        _BigNumber(visit: v, tone: _Tone.neutral, caption: 'Chờ bác sĩ gọi lại'),
        const SizedBox(height: 12),
        _DoctorRow(visit: v),
      ];
    }
    return [
      AppCard(padding: const EdgeInsets.all(18), child: _StepTrack(visit: v)),
      const SizedBox(height: 12),
      AppCard(
        padding: const EdgeInsets.all(16),
        borderColor: AppColors.orange.withValues(alpha: 0.35),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const IconTile(icon: Icons.biotech_outlined, color: AppColors.orange, size: 42),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Bạn cần làm cận lâm sàng',
                        style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: AppColors.text),
                      ),
                      Text(
                        ['BS. ${v.doctorName}', if (v.clsSlipNo != null) 'Phiếu ${v.clsSlipNo}'].join(' · '),
                        style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                const Expanded(
                  child: Text(
                    'DỊCH VỤ CẦN LÀM',
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.5,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ),
                StatusChip(label: 'Đã gửi chỉ định', color: AppColors.success, icon: Icons.check_rounded, dot: false),
              ],
            ),
            const SizedBox(height: 8),
            for (var i = 0; i < v.clsOrders.length; i++) ...[
              if (i > 0) const SizedBox(height: 8),
              _ClsOrderTile(index: i + 1, order: v.clsOrders[i]),
            ],
          ],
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
    AppCard(padding: const EdgeInsets.all(18), child: _StepTrack(visit: v)),
    const SizedBox(height: 12),
    AppCard(
      padding: const EdgeInsets.all(18),
      borderColor: AppColors.orange.withValues(alpha: 0.35),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const IconTile(icon: Icons.warning_amber_rounded, color: AppColors.orange, size: 42),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Vắng mặt lần ${v.absentCount}',
                      style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: AppColors.orange),
                    ),
                    const Text(
                      'Bạn vẫn được gọi lại',
                      style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          NoteBox(
            'Lượt khám đã quay về cuối hàng đợi. Vui lòng có mặt tại khu khám — vắng đủ ${v.absentLimit} lần '
            'trong buổi sẽ bị bỏ lượt.',
          ),
        ],
      ),
    ),
    const SizedBox(height: 12),
    _BigNumber(visit: v, tone: _Tone.neutral, caption: 'Đang chờ gọi lại'),
    if (v.peopleAhead != null) ...[
      const SizedBox(height: 12),
      AppCard(
        child: Row(
          children: [
            const Expanded(
              child: Text('Số người phía trước', style: TextStyle(fontSize: 13, color: AppColors.textSecondary)),
            ),
            Text(
              '${v.peopleAhead} người',
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: AppColors.text),
            ),
          ],
        ),
      ),
    ],
  ];

  List<Widget> _doneState(CurrentVisit v) => [
    AppCard(padding: const EdgeInsets.all(18), child: _StepTrack(visit: v)),
    const SizedBox(height: 12),
    AppCard(
      padding: const EdgeInsets.all(18),
      borderColor: AppColors.success.withValues(alpha: 0.35),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const IconTile(icon: Icons.check_rounded, color: AppColors.success, size: 42),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Khám xong',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                    Text(
                      'Số ${Fmt.queueNo(v.queueNumber)} · BS. ${v.doctorName}'
                      '${v.completedAt != null ? ' · ${Fmt.time(v.completedAt!)}' : ''}',
                      style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 15),
          AppButton(
            label: 'Xem kết quả & đơn thuốc',
            icon: Icons.description_outlined,
            onPressed: () => _push(VisitDetailScreen(visitId: v.id)),
          ),
        ],
      ),
    ),
    const SizedBox(height: 12),
    const NoteBox('Cảm ơn bạn đã sử dụng dịch vụ. Kết quả khám được lưu trong Lịch sử khám để xem lại bất cứ lúc nào.'),
  ];

  List<Widget> _skippedState(CurrentVisit v) => [
    AppCard(
      padding: const EdgeInsets.all(20),
      borderColor: AppColors.danger.withValues(alpha: 0.35),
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
                      style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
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

enum _Tone { neutral, warn, go }

/// Số thứ tự cỡ lớn — điểm nhìn chính của màn hình.
class _BigNumber extends StatelessWidget {
  const _BigNumber({required this.visit, required this.tone, this.caption});

  final CurrentVisit visit;
  final _Tone tone;
  final String? caption;

  @override
  Widget build(BuildContext context) {
    final (bg, border, fg) = switch (tone) {
      _Tone.neutral => (Colors.white, AppColors.border, AppColors.primary),
      _Tone.warn => (AppColors.warningTint, AppColors.warning.withValues(alpha: 0.4), AppColors.warning),
      _Tone.go => (AppColors.successTint, AppColors.success.withValues(alpha: 0.4), AppColors.success),
    };
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 18, horizontal: 16),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(13), border: Border.all(color: border)),
      child: Column(
        children: [
          const Text(
            'SỐ CỦA BẠN',
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.7,
              color: AppColors.textSecondary,
            ),
          ),
          Text(
            Fmt.queueNo(visit.queueNumber),
            style: TextStyle(
              fontSize: 62,
              height: 1.1,
              fontWeight: FontWeight.w800,
              letterSpacing: -1.5,
              color: fg,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
          Text(
            caption ?? '${visit.specialtyName} · ${visit.session.label.toLowerCase()}',
            style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: AppColors.text),
          ),
        ],
      ),
    );
  }
}

/// Thanh tiến trình ngang: Đang chờ → Đã gọi → Đang khám → (Làm CLS) → Hoàn tất.
class _StepTrack extends StatelessWidget {
  const _StepTrack({required this.visit});

  final CurrentVisit visit;

  @override
  Widget build(BuildContext context) {
    final v = visit;
    final cls = v.clsOrders.isNotEmpty || v.status == VisitStatus.waitingCls;
    final steps = <(String, IconData)>[
      ('Đang chờ', Icons.schedule_rounded),
      if (!cls) ('Đã gọi', Icons.campaign_outlined),
      ('Khám', Icons.medical_services_outlined),
      if (cls) ('Làm CLS', Icons.biotech_outlined),
      (cls ? 'Kết luận' : 'Hoàn tất', Icons.check_rounded),
    ];
    // Vị trí bước hiện tại.
    final idx = switch (v.status) {
      // Đã làm xong CLS, chờ bác sĩ gọi lại để kết luận.
      VisitStatus.waiting => v.returnedFromCls && cls ? 3 : 0,
      VisitStatus.called => 1,
      VisitStatus.examining => cls ? 1 : 2,
      VisitStatus.waitingCls => 2,
      VisitStatus.done || VisitStatus.skipped => steps.length - 1,
    };
    final allDone = v.status == VisitStatus.done;

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (var i = 0; i < steps.length; i++)
          Expanded(
            child: Column(
              children: [
                SizedBox(
                  height: 32,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Container(
                              height: 2,
                              color:
                                  i == 0
                                      ? Colors.transparent
                                      : (i <= idx ? AppColors.success : const Color(0xFFE2E7EB)),
                            ),
                          ),
                          const SizedBox(width: 32),
                          Expanded(
                            child: Container(
                              height: 2,
                              color:
                                  i == steps.length - 1
                                      ? Colors.transparent
                                      : (i < idx ? AppColors.success : const Color(0xFFE2E7EB)),
                            ),
                          ),
                        ],
                      ),
                      _StepDot(
                        icon: steps[i].$2,
                        state:
                            (i < idx || allDone)
                                ? 0
                                : i == idx
                                ? 1
                                : 2,
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 7),
                Text(
                  steps[i].$1,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: i == idx && !allDone ? FontWeight.w700 : FontWeight.w500,
                    color:
                        i > idx
                            ? AppColors.textMuted
                            : (i == idx && !allDone ? AppColors.primary : AppColors.textSecondary),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

class _StepDot extends StatelessWidget {
  const _StepDot({required this.icon, required this.state});

  final IconData icon;

  /// 0 = đã qua, 1 = hiện tại, 2 = chưa tới.
  final int state;

  @override
  Widget build(BuildContext context) {
    final color = switch (state) {
      0 => AppColors.success,
      1 => AppColors.primary,
      _ => Colors.white,
    };
    return Container(
      width: 32,
      height: 32,
      decoration: BoxDecoration(
        color: color,
        shape: BoxShape.circle,
        border: Border.all(color: state == 2 ? const Color(0xFFD7DEE3) : color, width: 2),
      ),
      child: Icon(
        state == 0 ? Icons.check_rounded : icon,
        size: 16,
        color: state == 2 ? const Color(0xFFAEB9C2) : Colors.white,
      ),
    );
  }
}

/// Thanh 8 vạch thể hiện mức gần tới lượt.
class _QueueMeter extends StatelessWidget {
  const _QueueMeter({required this.ahead, required this.color});

  final int ahead;
  final Color color;

  @override
  Widget build(BuildContext context) {
    const total = 8;
    final filled = (total - ahead).clamp(0, total);
    return Row(
      children: [
        for (var i = 0; i < total; i++) ...[
          if (i > 0) const SizedBox(width: 4),
          Expanded(
            child: Container(
              height: 6,
              decoration: BoxDecoration(
                color: i < filled ? color : const Color(0xFFE2E7EB),
                borderRadius: BorderRadius.circular(3),
              ),
            ),
          ),
        ],
      ],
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
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        FadeTransition(
          opacity: Tween(begin: 0.25, end: 1.0).animate(_blink),
          child: Icon(Icons.circle, size: 8, color: color),
        ),
        const SizedBox(width: 6),
        Text(
          connected ? 'Cập nhật trực tiếp' : 'Đang kết nối lại',
          style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: AppColors.textSecondary),
        ),
      ],
    );
  }
}

class _Banner extends StatelessWidget {
  const _Banner({
    required this.icon,
    required this.color,
    required this.title,
    required this.text,
    this.strong = false,
  });

  final IconData icon;
  final Color color;
  final String title;
  final String text;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.all(16),
      color: color.withValues(alpha: 0.08),
      borderColor: color.withValues(alpha: 0.4),
      child: Row(
        children: [
          IconTile(icon: icon, color: color, size: strong ? 46 : 40, solid: true),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: TextStyle(fontSize: strong ? 17 : 14.5, fontWeight: FontWeight.w800, color: color)),
                const SizedBox(height: 2),
                Text(text, style: TextStyle(fontSize: 12.5, color: color, height: 1.4)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _DoctorRow extends StatelessWidget {
  const _DoctorRow({required this.visit});

  final CurrentVisit visit;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      child: Row(
        children: [
          Avatar(name: visit.doctorName, size: 40),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'BS. ${visit.doctorName}',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.text),
                ),
                Text(
                  [if ((visit.doctorTitle ?? '').isNotEmpty) visit.doctorTitle!, visit.specialtyName].join(' · '),
                  style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                ),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              const Text('Check-in', style: TextStyle(fontSize: 11, color: AppColors.textMuted)),
              Text(
                Fmt.time(visit.checkedInAt),
                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.text),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _ClsOrderTile extends StatelessWidget {
  const _ClsOrderTile({required this.index, required this.order});

  final int index;
  final ClsOrder order;

  @override
  Widget build(BuildContext context) {
    final o = order;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.background,
        borderRadius: BorderRadius.circular(9),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 22,
            height: 22,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: Colors.white,
              shape: BoxShape.circle,
              border: Border.all(color: AppColors.borderStrong, width: 1.5),
            ),
            child: Text(
              '$index',
              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.textSecondary),
            ),
          ),
          const SizedBox(width: 10),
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
                    child: Text(o.note!, style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                  ),
                const SizedBox(height: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(color: AppColors.primaryTint, borderRadius: BorderRadius.circular(6)),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.place_outlined, size: 13, color: AppColors.primary),
                      const SizedBox(width: 4),
                      Flexible(
                        child: Text(
                          (o.place ?? '').isNotEmpty ? o.place! : '${o.group} — hỏi quầy tiếp đón',
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.primary),
                        ),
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
              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.primary),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(text, style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary, height: 1.5)),
          ),
        ],
      ),
    );
  }
}
