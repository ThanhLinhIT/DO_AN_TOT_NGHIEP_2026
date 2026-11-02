import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../data/booking_repository.dart';
import '../models/booking_models.dart';
import 'booking_success_screen.dart';

/// BN-03: đặt lịch khám theo 3 bước — chuyên khoa → ngày & buổi → xác nhận.
/// [presetSpecialtyName]: mở thẳng bước 2 (VD: bấm chuyên khoa ở Trang chủ, đặt lịch tái khám).
class BookingFlowScreen extends StatefulWidget {
  const BookingFlowScreen({super.key, this.presetSpecialtyName});

  final String? presetSpecialtyName;

  @override
  State<BookingFlowScreen> createState() => _BookingFlowScreenState();
}

class _BookingFlowScreenState extends State<BookingFlowScreen> {
  static const _titles = ['Chọn chuyên khoa', 'Chọn ngày và buổi', 'Xác nhận lịch hẹn'];

  int _step = 0;
  List<Specialty>? _specialties;
  Object? _specError;
  String _query = '';
  Specialty? _specialty;

  List<Slot>? _slots;
  Object? _slotError;
  DateTime? _day;
  Slot? _slot;

  bool _booking = false;
  final _symptom = TextEditingController();

  /// Lịch chưa xác định khoa bắt buộc mô tả triệu chứng (server kiểm tra lại).
  static const _minSymptom = 10;

  @override
  void initState() {
    super.initState();
    _loadSpecialties();
  }

  @override
  void dispose() {
    _symptom.dispose();
    super.dispose();
  }

  Future<void> _loadSpecialties() async {
    setState(() => _specError = null);
    try {
      final list = await context.read<BookingRepository>().specialties();
      if (!mounted) return;
      setState(() => _specialties = list);
      final preset = widget.presetSpecialtyName;
      if (preset != null && _specialty == null) {
        final match = list.where((s) => s.name == preset).firstOrNull;
        if (match != null) _pickSpecialty(match, advance: true);
      }
    } catch (e) {
      if (mounted) setState(() => _specError = e);
    }
  }

  void _pickSpecialty(Specialty s, {bool advance = false}) {
    setState(() {
      if (_specialty?.id != s.id) {
        _slots = null;
        _day = null;
        _slot = null;
      }
      _specialty = s;
      if (advance) _step = 1;
    });
    if (advance) _loadSlots();
  }

  Future<void> _loadSlots() async {
    final spec = _specialty;
    if (spec == null) return;
    setState(() => _slotError = null);
    try {
      final slots = await context.read<BookingRepository>().availability(spec.apiId, days: 14);
      if (!mounted || spec.id != _specialty?.id) return;
      setState(() {
        _slots = slots;
        _day ??= slots.where((s) => s.isOpen).firstOrNull?.date;
        // Buổi đã chọn có thể vừa hết chỗ → bỏ chọn.
        if (_slot != null) {
          _slot =
              slots
                  .where((s) => s.isOpen && Fmt.sameDay(s.date, _slot!.date) && s.session == _slot!.session)
                  .firstOrNull;
        }
      });
    } catch (e) {
      if (mounted) setState(() => _slotError = e);
    }
  }

  void _back() {
    if (_step == 0) {
      Navigator.of(context).pop();
    } else {
      setState(() => _step--);
    }
  }

  void _next() {
    if (_step == 0) {
      _pickSpecialty(_specialty!, advance: true);
    } else if (_step == 1) {
      setState(() => _step = 2);
    }
  }

  Future<void> _confirm() async {
    final slot = _slot!;
    setState(() => _booking = true);
    try {
      final appt = await context.read<BookingRepository>().book(
        specialtyId: _specialty!.apiId,
        date: slot.date,
        session: slot.session,
        symptomNote: _specialty!.isUndetermined ? _symptom.text.trim() : null,
      );
      if (!mounted) return;
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => BookingSuccessScreen(appointment: appt)));
    } catch (e) {
      if (!mounted) return;
      showApiError(context, e);
      setState(() => _step = 1);
      _loadSlots(); // số chỗ có thể vừa thay đổi
    } finally {
      if (mounted) setState(() => _booking = false);
    }
  }

  bool get _symptomOk => !_specialty!.isUndetermined || _symptom.text.trim().length >= _minSymptom;

  bool get _canNext => switch (_step) {
    0 => _specialty != null,
    1 => _slot != null,
    _ => true,
  };

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: _step == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _back();
      },
      child: Scaffold(
        backgroundColor: AppColors.background,
        body: Column(
          children: [
            _StepHeader(title: _titles[_step], step: _step, onBack: _back),
            Expanded(
              child: switch (_step) {
                0 => _specialtyStep(),
                1 => _slotStep(),
                _ => _confirmStep(),
              },
            ),
          ],
        ),
        bottomNavigationBar: BottomBar(
          child:
              _step < 2
                  ? AppButton(
                    label: 'Tiếp tục',
                    iconRight: Icons.chevron_right_rounded,
                    onPressed: _canNext ? _next : null,
                  )
                  : AppButton(
                    label: 'Xác nhận đặt lịch',
                    icon: Icons.check_rounded,
                    loading: _booking,
                    onPressed: _symptomOk ? _confirm : null,
                  ),
        ),
      ),
    );
  }

  /* ---------------- Bước 1: chuyên khoa ---------------- */
  Widget _specialtyStep() {
    return AsyncBody<List<Specialty>>(
      data: _specialties,
      error: _specError,
      onRetry: _loadSpecialties,
      builder: (all) {
        final list = all.where((s) => s.matches(_query)).toList();
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
          children: [
            TextField(
              onChanged: (v) => setState(() => _query = v.trim().toLowerCase()),
              decoration: const InputDecoration(
                hintText: 'Tìm theo tên khoa hoặc triệu chứng',
                prefixIcon: Icon(Icons.search_rounded),
                isDense: true,
              ),
            ),
            const SizedBox(height: 12),
            if (list.isEmpty)
              const MessageView(icon: Icons.search_off_rounded, title: 'Không tìm thấy chuyên khoa phù hợp'),
            for (final s in list) ...[
              _SpecialtyOption(
                specialty: s,
                selected: _specialty?.id == s.id,
                onTap: () => _pickSpecialty(s, advance: true),
              ),
              const SizedBox(height: 9),
            ],
            const SizedBox(height: 6),
            _SpecialtyOption(
              specialty: Specialty.undetermined,
              selected: _specialty?.isUndetermined ?? false,
              onTap: () => _pickSpecialty(Specialty.undetermined, advance: true),
            ),
          ],
        );
      },
    );
  }

  /* ---------------- Bước 2: ngày + buổi ---------------- */
  Widget _slotStep() {
    return AsyncBody<List<Slot>>(
      data: _slots,
      error: _slotError,
      onRetry: _loadSlots,
      builder: (slots) {
        final days = <DateTime>[];
        for (final s in slots) {
          if (!days.any((d) => Fmt.sameDay(d, s.date))) days.add(s.date);
        }
        final daySlots = _day == null ? <Slot>[] : slots.where((s) => Fmt.sameDay(s.date, _day!)).toList();
        final anyOpen = slots.any((s) => s.isOpen);
        return RefreshIndicator(
          onRefresh: _loadSlots,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
            children: [
              _SelectedSpecialtyBar(name: _specialty!.name, onChange: () => setState(() => _step = 0)),
              SectionHeader('Chọn ngày', top: 18, action: _day == null ? null : 'Tháng ${_day!.month}/${_day!.year}'),
              SizedBox(
                height: 74,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: days.length,
                  separatorBuilder: (_, _) => const SizedBox(width: 7),
                  itemBuilder: (_, i) {
                    final d = days[i];
                    final open = slots.where((s) => Fmt.sameDay(s.date, d) && s.isOpen);
                    return _DayChip(
                      date: d,
                      selected: _day != null && Fmt.sameDay(_day!, d),
                      enabled: open.isNotEmpty,
                      few: open.isNotEmpty && open.every((s) => s.remaining <= 3),
                      onTap:
                          () => setState(() {
                            _day = d;
                            _slot = null;
                          }),
                    );
                  },
                ),
              ),
              if (!anyOpen) ...[
                const SizedBox(height: 16),
                const NoteBox(
                  'Chuyên khoa này chưa có buổi nhận đặt lịch trong 14 ngày tới. Vui lòng chọn chuyên khoa khác '
                  'hoặc liên hệ quầy tiếp đón.',
                  tone: NoteTone.warning,
                ),
              ] else if (_day != null) ...[
                const SectionHeader('Chọn buổi khám', top: 18),
                for (final session in Session.values) ...[
                  if (session != Session.values.first) const SizedBox(height: 8),
                  _SessionCard(
                    session: session,
                    slot: daySlots.where((s) => s.session == session).firstOrNull,
                    selected: _slot != null && _slot!.session == session && Fmt.sameDay(_slot!.date, _day!),
                    onTap: (s) => setState(() => _slot = s),
                  ),
                ],
                const SizedBox(height: 14),
                const NoteBox(
                  '',
                  rich: TextSpan(
                    children: [
                      TextSpan(text: 'Bạn nhận '),
                      TextSpan(
                        text: 'số thứ tự và giờ có mặt',
                        style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                      ),
                      TextSpan(text: ' ngay khi đặt. Bác sĩ được phân khi bạn check-in tại quầy.'),
                    ],
                  ),
                ),
              ],
            ],
          ),
        );
      },
    );
  }

  /* ---------------- Bước 3: xác nhận ---------------- */
  Widget _confirmStep() {
    final s = _slot!;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
      children: [
        AppCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.all(15),
                child: Row(
                  children: [
                    SpecialtyIcon(_specialty!.name),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _specialty!.name,
                            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppColors.text),
                          ),
                          Text(
                            _specialty!.isUndetermined ? 'Quầy tiếp nhận chọn khoa khi bạn đến' : 'Chuyên khoa',
                            style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1, color: AppColors.border),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 4),
                child: KeyValueList([
                  ('Ngày khám', Fmt.fullDate(s.date)),
                  ('Buổi', [s.session.label, if (s.time.isNotEmpty) s.time].join(' · ')),
                  ('Bác sĩ', 'Phân khi check-in'),
                  ('Số thứ tự', 'Cấp ngay khi đặt'),
                ]),
              ),
            ],
          ),
        ),
        if (_specialty!.isUndetermined) ...[
          const SectionHeader('Mô tả triệu chứng', top: 16),
          TextField(
            controller: _symptom,
            maxLines: 3,
            maxLength: 500,
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(
              hintText: 'VD: Đau đầu, chóng mặt 3 ngày nay',
              helperText: 'Ít nhất $_minSymptom ký tự — quầy tiếp nhận dựa vào đây để chọn khoa phù hợp.',
              helperMaxLines: 2,
            ),
          ),
        ],
        const SizedBox(height: 12),
        const NoteBox(
          '',
          rich: TextSpan(
            children: [
              TextSpan(text: 'Bạn nhận mã QR ngay sau khi đặt. Có thể '),
              TextSpan(text: 'hủy lịch hẹn', style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text)),
              TextSpan(text: ' trên ứng dụng trước khi check-in. Mỗi chuyên khoa chỉ giữ một lịch hẹn chưa check-in.'),
            ],
          ),
        ),
      ],
    );
  }
}

/// Header của luồng đặt lịch: nút quay lại, tiêu đề, thanh 3 bước (bước đã qua có dấu tích).
class _StepHeader extends StatelessWidget {
  const _StepHeader({required this.title, required this.step, required this.onBack});

  final String title;
  final int step;
  final VoidCallback onBack;

  static const _labels = ['Chuyên khoa', 'Thời gian', 'Xác nhận'];

  @override
  Widget build(BuildContext context) {
    return Container(
      color: AppColors.background,
      padding: EdgeInsets.fromLTRB(12, MediaQuery.paddingOf(context).top + 8, 16, 6),
      child: Column(
        children: [
          Row(
            children: [
              HeaderButton(icon: Icons.chevron_left_rounded, tooltip: 'Quay lại', onTap: onBack),
              Expanded(
                child: Text(
                  title,
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: AppColors.text),
                ),
              ),
              const SizedBox(width: 40),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              for (var i = 0; i < 3; i++) ...[
                if (i > 0)
                  Expanded(
                    child: Container(
                      height: 2,
                      margin: const EdgeInsets.symmetric(horizontal: 6),
                      decoration: BoxDecoration(
                        color: i <= step ? AppColors.success : const Color(0xFFDCE2EA),
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                _StepLabel(n: i + 1, label: _labels[i], state: i < step ? 0 : (i == step ? 1 : 2)),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

class _StepLabel extends StatelessWidget {
  const _StepLabel({required this.n, required this.label, required this.state});

  final int n;
  final String label;

  /// 0 = đã xong, 1 = đang làm, 2 = chưa tới.
  final int state;

  @override
  Widget build(BuildContext context) {
    final color = switch (state) {
      0 => AppColors.success,
      1 => AppColors.primary,
      _ => AppColors.textMuted,
    };
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 22,
          height: 22,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: state == 2 ? const Color(0xFFE3E8EF) : color, shape: BoxShape.circle),
          child:
              state == 0
                  ? const Icon(Icons.check_rounded, size: 14, color: Colors.white)
                  : Text(
                    '$n',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: state == 1 ? Colors.white : AppColors.textMuted,
                    ),
                  ),
        ),
        const SizedBox(width: 6),
        Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: color)),
      ],
    );
  }
}

class _SpecialtyOption extends StatelessWidget {
  const _SpecialtyOption({required this.specialty, required this.selected, required this.onTap});

  final Specialty specialty;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final s = specialty;
    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.all(14),
      borderColor: selected ? AppColors.primary : null,
      child: Row(
        children: [
          SpecialtyIcon(s.name),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  s.name,
                  style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.text),
                ),
                if ((s.description ?? '').isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(
                      s.description!,
                      style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary, height: 1.35),
                    ),
                  ),
              ],
            ),
          ),
          if (selected)
            const Icon(Icons.check_circle_rounded, color: AppColors.primary)
          else
            const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted),
        ],
      ),
    );
  }
}

class _SelectedSpecialtyBar extends StatelessWidget {
  const _SelectedSpecialtyBar({required this.name, required this.onChange});

  final String name;
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
      child: Row(
        children: [
          SpecialtyIcon(name, size: 34),
          const SizedBox(width: 10),
          Expanded(
            child: Text(name, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.text)),
          ),
          TextButton(onPressed: onChange, child: const Text('Đổi')),
        ],
      ),
    );
  }
}

class _DayChip extends StatelessWidget {
  const _DayChip({
    required this.date,
    required this.selected,
    required this.enabled,
    required this.few,
    required this.onTap,
  });

  final DateTime date;
  final bool selected;
  final bool enabled;

  /// Mọi buổi còn mở của ngày đều sắp hết chỗ → chấm cam.
  final bool few;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fgMain = selected ? Colors.white : AppColors.text;
    final fgSub = selected ? Colors.white.withValues(alpha: 0.8) : AppColors.textMuted;
    final dot =
        !enabled ? Colors.transparent : (selected ? Colors.white : (few ? AppColors.warning : AppColors.success));
    return Opacity(
      opacity: enabled ? 1 : 0.45,
      child: Material(
        color: selected ? AppColors.primary : Colors.white,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: enabled ? onTap : null,
          child: SizedBox(
            width: 50,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  Fmt.sameDay(date, DateTime.now())
                      ? 'H.nay'
                      : Fmt.weekday(date).replaceAll('Thứ ', 'T').replaceAll('Chủ nhật', 'CN'),
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: fgSub),
                ),
                Text(
                  '${date.day}',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: fgMain, height: 1.3),
                ),
                const SizedBox(height: 3),
                Container(width: 5, height: 5, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Một buổi khám dạng hàng: icon, tên buổi, khung giờ + số chỗ còn, nút chọn tròn.
class _SessionCard extends StatelessWidget {
  const _SessionCard({required this.session, required this.slot, required this.selected, required this.onTap});

  final Session session;
  final Slot? slot;
  final bool selected;
  final ValueChanged<Slot> onTap;

  @override
  Widget build(BuildContext context) {
    final s = slot;
    final morning = session == Session.morning;
    final (String status, Color statusColor, bool canPick) = switch (s) {
      null => ('Không có lịch trực', AppColors.textMuted, false),
      Slot(status: SlotAvailability.noShift) => ('Không có lịch trực', AppColors.textMuted, false),
      Slot(status: SlotAvailability.past) => ('Đã qua', AppColors.textMuted, false),
      Slot(isOpen: false) => ('Đã đủ chỗ', AppColors.danger, false),
      Slot(remaining: <= 3) => ('sắp hết, còn ${s.remaining} chỗ', AppColors.warning, true),
      _ => ('còn ${s.remaining} chỗ', AppColors.success, true),
    };
    return Opacity(
      opacity: canPick ? 1 : 0.6,
      child: AppCard(
        onTap: canPick ? () => onTap(s!) : null,
        color: selected ? const Color(0xFFF7FAFE) : Colors.white,
        borderColor: selected ? AppColors.primary : null,
        child: Row(
          children: [
            IconTile(
              icon: morning ? Icons.wb_sunny_outlined : Icons.wb_twilight_rounded,
              color: morning ? AppColors.orange : AppColors.primary,
              size: 42,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    session.label,
                    style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.text),
                  ),
                  const SizedBox(height: 2),
                  Text.rich(
                    TextSpan(
                      children: [
                        if (s != null && s.time.isNotEmpty) TextSpan(text: '${s.time} · '),
                        TextSpan(text: status, style: TextStyle(fontWeight: FontWeight.w600, color: statusColor)),
                      ],
                    ),
                    style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                  ),
                ],
              ),
            ),
            if (canPick)
              Container(
                width: 22,
                height: 22,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: selected ? AppColors.primary : AppColors.borderStrong,
                    width: selected ? 6.5 : 2,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
