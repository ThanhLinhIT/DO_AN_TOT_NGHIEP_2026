import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../booking/ui/booking_flow_screen.dart';
import '../data/visit_repository.dart';
import '../models/prescription.dart';
import '../models/visit_models.dart';

/// Kết quả một lượt khám (FR-BN-16). Đầu trang là chẩn đoán + hẹn tái khám; bên dưới chia 3 tab:
/// Tổng quan (sinh hiệu có đánh giá, triệu chứng, kết luận, lời dặn, xem nhanh đơn thuốc),
/// Đơn thuốc (từng thuốc + liều Sáng/Trưa/Chiều/Tối) và Cận lâm sàng (chỉ định + file kết quả).
class VisitDetailScreen extends StatefulWidget {
  const VisitDetailScreen({super.key, required this.visitId, this.openPrescription = false});

  final int visitId;

  /// Mở thẳng tab Đơn thuốc (lối tắt "Đơn thuốc" ở Trang chủ).
  final bool openPrescription;

  @override
  State<VisitDetailScreen> createState() => _VisitDetailScreenState();
}

enum _Tab { overview, prescription, cls }

class _VisitDetailScreenState extends State<VisitDetailScreen> {
  VisitDetail? _visit;
  Object? _error;
  late _Tab _tab = widget.openPrescription ? _Tab.prescription : _Tab.overview;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final v = await context.read<VisitRepository>().detail(widget.visitId);
      if (!mounted) return;
      setState(() {
        _visit = v;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  void _copyPrescription(String text) {
    Clipboard.setData(ClipboardData(text: text));
    showToast(context, 'Đã sao chép đơn thuốc');
  }

  void _bookRecheck(VisitDetail v) => Navigator.of(
    context,
  ).push(MaterialPageRoute(builder: (_) => BookingFlowScreen(presetSpecialtyName: v.specialtyName)));

  @override
  Widget build(BuildContext context) {
    return HeaderPage(
      header: const PageHeader(title: 'Kết quả khám', back: true),
      onRefresh: _load,
      body: AsyncBody<VisitDetail>(
        data: _visit,
        error: _error,
        onRetry: _load,
        builder: (v) {
          final e = v.exam;
          final meds = Prescription.parse(e?.prescription);
          final clsCount = v.clsOrders.length + v.clsFiles.length;
          return PageList(
            children: [
              _Summary(visit: v),
              if (e == null) ...[
                const SizedBox(height: 12),
                const AppCard(
                  child: MessageView(
                    icon: Icons.description_outlined,
                    title: 'Chưa có nội dung khám',
                    message: 'Kết quả sẽ hiện tại đây khi bác sĩ hoàn tất lượt khám.',
                  ),
                ),
              ] else ...[
                const SizedBox(height: 14),
                _Tabs(
                  current: _tab,
                  labels: {
                    _Tab.overview: 'Tổng quan',
                    _Tab.prescription: meds.isEmpty ? 'Đơn thuốc' : 'Đơn thuốc (${meds.length})',
                    if (clsCount > 0) _Tab.cls: 'Cận lâm sàng (${v.clsOrders.length})',
                  },
                  onSelect: (t) => setState(() => _tab = t),
                ),
                const SizedBox(height: 4),
                ...switch (_tab) {
                  _Tab.overview => _overview(v, e, meds),
                  _Tab.prescription => _prescription(e, meds),
                  _Tab.cls => _cls(v),
                },
              ],
            ],
          );
        },
      ),
    );
  }

  List<Widget> _overview(VisitDetail v, ExamRecord e, List<Medicine> meds) => [
    if (e.hasVitals) ...[const SectionHeader('Sinh hiệu', top: 14), _Vitals(exam: e)],
    if (_has(e.symptoms)) ...[const SectionHeader('Triệu chứng', top: 18), _TextCard(e.symptoms!)],
    // Có chẩn đoán thì chẩn đoán đã nằm ở đầu trang; kết luận đứng riêng ở đây.
    if (_has(e.diagnosis) && _has(e.conclusion)) ...[
      const SectionHeader('Kết luận của bác sĩ', top: 18),
      _TextCard(e.conclusion!),
    ],
    if (_has(e.advice)) ...[const SectionHeader('Lời dặn', top: 18), _AdviceCard(e.advice!)],
    if (meds.isNotEmpty) ...[
      SectionHeader(
        'Đơn thuốc',
        top: 18,
        action: meds.length > 2 ? 'Xem đủ ${meds.length} thuốc' : null,
        onAction: () => setState(() => _tab = _Tab.prescription),
      ),
      _MedicineList(meds: meds.take(2).toList()),
    ],
    if (e.recheckDate != null) ...[const SizedBox(height: 14), _RecheckCard(exam: e, onBook: () => _bookRecheck(v))],
  ];

  List<Widget> _prescription(ExamRecord e, List<Medicine> meds) => [
    if (meds.isEmpty)
      const Padding(
        padding: EdgeInsets.only(top: 14),
        child: AppCard(child: MessageView(icon: Icons.medication_outlined, title: 'Lượt khám này không có đơn thuốc')),
      )
    else ...[
      SectionHeader(
        'Đơn thuốc',
        top: 14,
        action: 'Sao chép',
        onAction: () => _copyPrescription(e.prescription!.trim()),
      ),
      _MedicineList(meds: meds),
      const SizedBox(height: 10),
      const NoteBox(
        'Dùng thuốc đúng liều bác sĩ kê. Không tự ý ngưng thuốc hoặc dùng chung đơn với người khác.',
        tone: NoteTone.info,
      ),
    ],
    if (_has(e.advice)) ...[const SectionHeader('Lời dặn', top: 18), _AdviceCard(e.advice!)],
  ];

  List<Widget> _cls(VisitDetail v) => [
    if (v.clsOrders.isNotEmpty) ...[
      const SectionHeader('Chỉ định của bác sĩ', top: 14),
      AppCard(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
        child: Column(
          children: [
            for (var i = 0; i < v.clsOrders.length; i++)
              Container(
                padding: const EdgeInsets.symmetric(vertical: 11),
                decoration: BoxDecoration(
                  border: i == 0 ? null : const Border(top: BorderSide(color: AppColors.border)),
                ),
                child: Row(
                  children: [
                    IconTile(icon: clsIcon(v.clsOrders[i].group), color: AppColors.violet, size: 38),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            v.clsOrders[i].name,
                            style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: AppColors.text),
                          ),
                          Text(
                            [
                              if (v.clsOrders[i].group.isNotEmpty) v.clsOrders[i].group,
                              if ((v.clsOrders[i].place ?? '').isNotEmpty) v.clsOrders[i].place!,
                            ].join(' · '),
                            style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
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
    ],
    SectionHeader('File kết quả', top: 18),
    if (v.clsFiles.isEmpty)
      const NoteBox('Bác sĩ chưa đính kèm file kết quả. Bản giấy được trả tại phòng khám.', tone: NoteTone.neutral)
    else
      for (final f in v.clsFiles) ...[
        _FileTile(
          file: f,
          onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ClsFileViewer(file: f))),
        ),
        const SizedBox(height: 8),
      ],
  ];

  static bool _has(String? s) => (s ?? '').trim().isNotEmpty;
}

/// Đầu trang: chuyên khoa + bác sĩ + ngày, và hộp chẩn đoán (kèm hẹn tái khám nếu có).
class _Summary extends StatelessWidget {
  const _Summary({required this.visit});

  final VisitDetail visit;

  @override
  Widget build(BuildContext context) {
    final v = visit;
    final e = v.exam;
    final diagnosis = (e?.diagnosis ?? '').trim().isNotEmpty ? e!.diagnosis!.trim() : (e?.conclusion ?? '').trim();
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              SpecialtyIcon(v.specialtyName, size: 46),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      v.specialtyName,
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'BS. ${v.doctorName} · ${Fmt.date(v.date)}',
                      style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
              if (v.status != VisitStatus.done) StatusChip(label: v.status.label, color: v.status.color),
            ],
          ),
          if (diagnosis.isNotEmpty) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 11),
              decoration: BoxDecoration(color: AppColors.primaryTint, borderRadius: BorderRadius.circular(12)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    (e?.diagnosis ?? '').trim().isNotEmpty ? 'CHẨN ĐOÁN' : 'KẾT LUẬN',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.4,
                      color: AppColors.primary,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    diagnosis,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.text,
                      height: 1.4,
                    ),
                  ),
                  if (e?.recheckDate != null) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Tái khám ${Fmt.fullDate(e!.recheckDate!)}',
                      style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Hàng tab dạng viên: tab đang chọn nền đậm.
class _Tabs extends StatelessWidget {
  const _Tabs({required this.current, required this.labels, required this.onSelect});

  final _Tab current;
  final Map<_Tab, String> labels;
  final ValueChanged<_Tab> onSelect;

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          for (final MapEntry(key: tab, value: label) in labels.entries) ...[
            Material(
              color: tab == current ? AppColors.text : Colors.white,
              shape: const StadiumBorder(),
              child: InkWell(
                customBorder: const StadiumBorder(),
                onTap: () => onSelect(tab),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 8),
                  child: Text(
                    label,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: tab == current ? Colors.white : AppColors.textSecondary,
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 8),
          ],
        ],
      ),
    );
  }
}

class _TextCard extends StatelessWidget {
  const _TextCard(this.text);

  final String text;

  @override
  Widget build(BuildContext context) =>
      AppCard(child: Text(text.trim(), style: const TextStyle(fontSize: 13.5, color: AppColors.text, height: 1.6)));
}

class _AdviceCard extends StatelessWidget {
  const _AdviceCard(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => AppCard(
    color: AppColors.primaryTint,
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Icon(Icons.tips_and_updates_outlined, size: 18, color: AppColors.primary),
        const SizedBox(width: 10),
        Expanded(
          child: Text(text.trim(), style: const TextStyle(fontSize: 13.5, color: AppColors.primaryDark, height: 1.6)),
        ),
      ],
    ),
  );
}

/// Icon theo nhóm dịch vụ cận lâm sàng: chẩn đoán hình ảnh, thăm dò chức năng, xét nghiệm.
IconData clsIcon(String group) {
  final g = group.toLowerCase();
  if (g.contains('hình ảnh')) return Icons.image_search_rounded;
  if (g.contains('thăm dò')) return Icons.monitor_heart_outlined;
  return Icons.biotech_outlined;
}

/// Số đo dạng gọn: 55.0 → "55", 36.5 → "36.5".
String _num(num v) => v == v.roundToDouble() ? v.round().toString() : v.toString();

/// Sinh hiệu: lưới 2 cột, mỗi ô có số lớn + đơn vị + đánh giá (theo ngưỡng tham khảo người lớn).
class _Vitals extends StatelessWidget {
  const _Vitals({required this.exam});

  final ExamRecord exam;

  @override
  Widget build(BuildContext context) {
    final e = exam;
    final items = <(IconData, String, String, String, Rating?)>[
      if (e.bpSystolic != null)
        (
          Icons.favorite_border_rounded,
          'Huyết áp',
          '${e.bpSystolic}/${e.bpDiastolic ?? '—'}',
          'mmHg',
          Rating.bloodPressure(e.bpSystolic!, e.bpDiastolic),
        ),
      if (e.pulse != null) (Icons.monitor_heart_outlined, 'Mạch', '${e.pulse}', 'lần/phút', Rating.pulse(e.pulse!)),
      if (e.temperature != null)
        (Icons.thermostat_outlined, 'Nhiệt độ', _num(e.temperature!), '°C', Rating.temperature(e.temperature!)),
      if (e.spO2 != null) (Icons.water_drop_outlined, 'SpO₂', '${e.spO2}', '%', Rating.spO2(e.spO2!)),
      if (e.respiratoryRate != null)
        (Icons.air_rounded, 'Nhịp thở', '${e.respiratoryRate}', 'lần/phút', Rating.respiratory(e.respiratoryRate!)),
      if (e.bmi != null) (Icons.accessibility_new_rounded, 'BMI', e.bmi!.toStringAsFixed(1), '', Rating.bmi(e.bmi!)),
      if (e.weightKg != null) (Icons.monitor_weight_outlined, 'Cân nặng', _num(e.weightKg!), 'kg', null),
      if (e.heightCm != null) (Icons.height_rounded, 'Chiều cao', _num(e.heightCm!), 'cm', null),
    ];
    return LayoutBuilder(
      builder: (context, c) {
        final w = (c.maxWidth - 8) / 2;
        return Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final (icon, label, value, unit, rating) in items)
              Container(
                width: w,
                padding: const EdgeInsets.fromLTRB(12, 11, 12, 11),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(icon, size: 14, color: AppColors.textMuted),
                        const SizedBox(width: 5),
                        Text(label, style: const TextStyle(fontSize: 12.5, color: AppColors.textMuted)),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text.rich(
                      TextSpan(
                        children: [
                          TextSpan(
                            text: value,
                            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: AppColors.text),
                          ),
                          if (unit.isNotEmpty)
                            TextSpan(text: ' $unit', style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
                        ],
                      ),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      rating?.label ?? ' ',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: rating?.color ?? AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        );
      },
    );
  }
}

/// Danh sách thuốc: tên, số lượng, cách dùng và các cữ trong ngày.
class _MedicineList extends StatelessWidget {
  const _MedicineList({required this.meds});

  final List<Medicine> meds;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
      child: Column(
        children: [
          for (var i = 0; i < meds.length; i++)
            Container(
              padding: const EdgeInsets.symmetric(vertical: 12),
              decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: AppColors.border))),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const IconTile(icon: Icons.medication_outlined, color: AppColors.orange, size: 38),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: Text(
                                meds[i].name,
                                style: const TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                  color: AppColors.text,
                                  height: 1.35,
                                ),
                              ),
                            ),
                            if (meds[i].quantity != null) ...[
                              const SizedBox(width: 8),
                              Text(
                                meds[i].quantity!,
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.textSecondary,
                                ),
                              ),
                            ],
                          ],
                        ),
                        if (meds[i].usage.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          Text(
                            meds[i].usage,
                            style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary, height: 1.45),
                          ),
                        ],
                        if (meds[i].doses.isNotEmpty) ...[
                          const SizedBox(height: 7),
                          Wrap(
                            spacing: 5,
                            runSpacing: 5,
                            children: [
                              for (final part in DayPart.values) _DosePill(part: part, amount: meds[i].doses[part]),
                            ],
                          ),
                        ],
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

class _DosePill extends StatelessWidget {
  const _DosePill({required this.part, this.amount});

  final DayPart part;

  /// null = không uống cữ này; '' = có uống, không ghi số lượng.
  final String? amount;

  @override
  Widget build(BuildContext context) {
    final on = amount != null;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: on ? AppColors.primaryTint : AppColors.background,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        on && amount!.isNotEmpty ? '${part.label} $amount' : part.label,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: on ? AppColors.primary : AppColors.textMuted,
        ),
      ),
    );
  }
}

class _RecheckCard extends StatelessWidget {
  const _RecheckCard({required this.exam, required this.onBook});

  final ExamRecord exam;
  final VoidCallback onBook;

  @override
  Widget build(BuildContext context) {
    final e = exam;
    return AppCard(
      color: AppColors.warningTint,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(Icons.event_repeat_rounded, size: 20, color: AppColors.warning),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Hẹn tái khám ${Fmt.fullDate(e.recheckDate!)}',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.text),
                ),
              ),
            ],
          ),
          if ((e.recheckNote ?? '').trim().isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              e.recheckNote!.trim(),
              style: const TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.5),
            ),
          ],
          const SizedBox(height: 12),
          AppButton(label: 'Đặt lịch tái khám', icon: Icons.add_rounded, small: true, onPressed: onBook),
        ],
      ),
    );
  }
}

class _FileTile extends StatelessWidget {
  const _FileTile({required this.file, required this.onTap});

  final ClsFile file;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final f = file;
    final color = f.isImage ? AppColors.primary : AppColors.danger;
    return Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(7)),
                child: Text(
                  f.isImage ? 'IMG' : 'PDF',
                  style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: color),
                ),
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      f.fileName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.text),
                    ),
                    Text(
                      '${Fmt.fileSize(f.sizeBytes)} · ${Fmt.dateTime(f.uploadedAt)}',
                      style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted),
            ],
          ),
        ),
      ),
    );
  }
}

/// Xem file kết quả CLS: ảnh hiển thị trực tiếp (phóng to được); PDF chưa xem được trong app.
class ClsFileViewer extends StatefulWidget {
  const ClsFileViewer({super.key, required this.file});

  final ClsFile file;

  @override
  State<ClsFileViewer> createState() => _ClsFileViewerState();
}

class _ClsFileViewerState extends State<ClsFileViewer> {
  ClsFileContent? _content;
  Object? _error;

  @override
  void initState() {
    super.initState();
    if (widget.file.isImage) _load();
  }

  Future<void> _load() async {
    try {
      final c = await context.read<VisitRepository>().file(widget.file.id);
      if (!mounted) return;
      setState(() {
        _content = c;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final f = widget.file;
    return Scaffold(
      backgroundColor: f.isImage ? Colors.black : AppColors.background,
      body: Column(
        children: [
          PageHeader(title: f.fileName, subtitle: Fmt.fileSize(f.sizeBytes), back: true),
          Expanded(
            child:
                !f.isImage
                    ? ListView(
                      children: const [
                        SizedBox(height: 30),
                        MessageView(
                          icon: Icons.picture_as_pdf_outlined,
                          tone: AppColors.danger,
                          title: 'Chưa xem được file PDF trong ứng dụng',
                          message: 'Vui lòng nhận bản in tại phòng khám hoặc nhờ bác sĩ đính kèm dạng ảnh.',
                        ),
                      ],
                    )
                    : AsyncBody<ClsFileContent>(
                      data: _content,
                      error: _error,
                      onRetry: _load,
                      builder:
                          (c) => InteractiveViewer(
                            maxScale: 6,
                            child: Center(child: Image.memory(base64Decode(c.base64), fit: BoxFit.contain)),
                          ),
                    ),
          ),
        ],
      ),
    );
  }
}
