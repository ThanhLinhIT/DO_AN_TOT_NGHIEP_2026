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

  @override
  void initState() {
    super.initState();
    _loadSpecialties();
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
      final slots = await context.read<BookingRepository>().availability(spec.id, days: 14);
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
        specialtyId: _specialty!.id,
        date: slot.date,
        session: slot.session,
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
                    onPressed: _confirm,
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
        final list = all.where((s) => s.name.toLowerCase().contains(_query)).toList();
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
          children: [
            TextField(
              onChanged: (v) => setState(() => _query = v.trim().toLowerCase()),
              decoration: const InputDecoration(
                hintText: 'Tìm chuyên khoa',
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
              const SectionHeader('Chọn ngày', top: 18),
              SizedBox(
                height: 82,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: days.length,
                  separatorBuilder: (_, _) => const SizedBox(width: 8),
                  itemBuilder: (_, i) {
                    final d = days[i];
                    return _DayChip(
                      date: d,
                      selected: _day != null && Fmt.sameDay(_day!, d),
                      enabled: slots.any((s) => Fmt.sameDay(s.date, d) && s.isOpen),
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
                const SectionHeader('Chọn buổi'),
                Row(
                  children: [
                    for (final session in Session.values) ...[
                      if (session != Session.values.first) const SizedBox(width: 10),
                      Expanded(
                        child: _SessionCard(
                          session: session,
                          slot: daySlots.where((s) => s.session == session).firstOrNull,
                          selected: _slot != null && _slot!.session == session && Fmt.sameDay(_slot!.date, _day!),
                          onTap: (s) => setState(() => _slot = s),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 14),
                const NoteBox(
                  '',
                  rich: TextSpan(
                    children: [
                      TextSpan(text: 'Bạn khám theo buổi, không theo giờ cố định. '),
                      TextSpan(
                        text: 'Bác sĩ và số thứ tự',
                        style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                      ),
                      TextSpan(text: ' được cấp khi bạn check-in tại quầy.'),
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
                          const Text('Chuyên khoa', style: TextStyle(fontSize: 12, color: AppColors.textSecondary)),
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
                  ('Số thứ tự', 'Cấp khi check-in'),
                ]),
              ),
            ],
          ),
        ),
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

/// Header trắng của luồng đặt lịch: nút quay lại, tiêu đề bước, thanh tiến trình 3 đoạn.
class _StepHeader extends StatelessWidget {
  const _StepHeader({required this.title, required this.step, required this.onBack});

  final String title;
  final int step;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    return Container(
      color: Colors.white,
      padding: EdgeInsets.fromLTRB(12, MediaQuery.paddingOf(context).top + 8, 14, 12),
      child: Column(
        children: [
          Row(
            children: [
              Material(
                color: const Color(0xFFF1F4F6),
                borderRadius: BorderRadius.circular(10),
                child: InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: onBack,
                  child: const SizedBox(
                    width: 38,
                    height: 38,
                    child: Icon(Icons.chevron_left_rounded, color: AppColors.text, size: 24),
                  ),
                ),
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                    Text('Bước ${step + 1} / 3', style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              for (var i = 0; i < 3; i++) ...[
                if (i > 0) const SizedBox(width: 4),
                Expanded(
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 250),
                    height: 3,
                    decoration: BoxDecoration(
                      color: i <= step ? AppColors.primary : const Color(0xFFE2E7EB),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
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
                      style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary, height: 1.35),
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
  const _DayChip({required this.date, required this.selected, required this.enabled, required this.onTap});

  final DateTime date;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final today = DateTime.now();
    final label =
        Fmt.sameDay(date, today)
            ? 'Hôm nay'
            : Fmt.sameDay(date, today.add(const Duration(days: 1)))
            ? 'Ngày mai'
            : 'th.${date.month}';
    final fgMain = selected ? Colors.white : AppColors.text;
    final fgSub = selected ? Colors.white.withValues(alpha: 0.8) : AppColors.textSecondary;
    return Opacity(
      opacity: enabled ? 1 : 0.42,
      child: Material(
        color: selected ? AppColors.primary : Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(11),
          side: BorderSide(color: selected ? AppColors.primary : AppColors.border, width: 1.5),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(11),
          onTap: enabled ? onTap : null,
          child: SizedBox(
            width: 64,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  Fmt.weekday(date).replaceAll('Thứ ', 'T').replaceAll('Chủ nhật', 'CN'),
                  style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: fgSub),
                ),
                Text(
                  '${date.day}',
                  style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: fgMain, height: 1.25),
                ),
                Text(label, style: TextStyle(fontSize: 10, color: fgSub)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _SessionCard extends StatelessWidget {
  const _SessionCard({required this.session, required this.slot, required this.selected, required this.onTap});

  final Session session;
  final Slot? slot;
  final bool selected;
  final ValueChanged<Slot> onTap;

  @override
  Widget build(BuildContext context) {
    final s = slot;
    final unavailable = s == null || s.status == SlotAvailability.noShift || s.status == SlotAvailability.past;
    if (unavailable) {
      return Container(
        height: 104,
        decoration: BoxDecoration(
          color: const Color(0xFFFBFCFD),
          borderRadius: BorderRadius.circular(11),
          border: Border.all(color: AppColors.border),
        ),
        alignment: Alignment.center,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              session.label,
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.textMuted),
            ),
            const SizedBox(height: 3),
            Text(
              s?.status == SlotAvailability.past ? 'Đã qua' : 'Không có lịch trực',
              style: const TextStyle(fontSize: 11.5, color: AppColors.textMuted),
            ),
          ],
        ),
      );
    }
    final full = !s.isOpen;
    final fg = selected ? Colors.white : (full ? AppColors.textMuted : AppColors.text);
    return Material(
      color: selected ? AppColors.primary : (full ? const Color(0xFFF4F6F8) : Colors.white),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(11),
        side: BorderSide(
          color: selected ? AppColors.primary : (full ? AppColors.border : AppColors.borderStrong),
          width: 1.5,
        ),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(11),
        onTap: full ? null : () => onTap(s),
        child: SizedBox(
          height: 104,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                session == Session.morning ? Icons.wb_sunny_outlined : Icons.wb_twilight_rounded,
                size: 20,
                color: selected ? Colors.white : (full ? AppColors.textMuted : AppColors.primary),
              ),
              const SizedBox(height: 4),
              Text(session.label, style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: fg)),
              if (s.time.isNotEmpty)
                Text(
                  s.time,
                  style: TextStyle(
                    fontSize: 11.5,
                    color: selected ? Colors.white.withValues(alpha: 0.8) : AppColors.textSecondary,
                  ),
                ),
              const SizedBox(height: 5),
              Text(
                full ? 'Đã đủ chỗ' : 'Còn ${s.remaining} chỗ',
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                  color:
                      selected
                          ? Colors.white
                          : full
                          ? AppColors.danger
                          : (s.remaining <= 3 ? AppColors.warning : AppColors.success),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
