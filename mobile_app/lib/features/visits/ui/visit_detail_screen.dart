import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:pdfrx/pdfrx.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../booking/ui/booking_flow_screen.dart';
import '../data/visit_repository.dart';
import '../models/prescription.dart';
import '../models/visit_models.dart';

/// Kết quả một lượt khám (FR-BN-16). Đầu trang là chẩn đoán; bên dưới chia 3 tab, mỗi thông tin chỉ hiện một lần:
/// Tổng quan (sinh hiệu có đánh giá, triệu chứng, kết luận + lời dặn, hai dòng dẫn tới đơn thuốc và tái khám),
/// Đơn thuốc (từng thuốc, chỉ ghi buổi có uống) và Cận lâm sàng (chỉ định + tệp kết quả).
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
      header: PageHeader(
        title: 'Kết quả khám',
        subtitle: _visit == null ? null : '${_visit!.specialtyName} · ${Fmt.date(_visit!.date)}',
        back: true,
      ),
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
                    _Tab.overview: ('Tổng quan', 0),
                    _Tab.prescription: ('Đơn thuốc', meds.length),
                    if (clsCount > 0) _Tab.cls: ('Cận lâm sàng', v.clsOrders.length),
                  },
                  onSelect: (t) => setState(() => _tab = t),
                ),
                const SizedBox(height: 4),
                ...switch (_tab) {
                  _Tab.overview => switch (_overview(v, e, meds)) {
                    [] => const [
                      SizedBox(height: 14),
                      NoteBox('Lượt khám này không ghi thêm sinh hiệu, triệu chứng hay lời dặn.'),
                    ],
                    final items => items,
                  },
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
    if ((_has(e.diagnosis) && _has(e.conclusion)) || _has(e.advice)) ...[
      const SectionHeader('Kết luận của bác sĩ', top: 18),
      _TextCard(
        _has(e.diagnosis) && _has(e.conclusion) ? e.conclusion! : null,
        note: _has(e.advice) ? 'Lời dặn: ${e.advice!.trim()}' : null,
      ),
    ],
    // Đơn thuốc và tái khám chỉ là hai dòng dẫn đi, không lặp lại nội dung của tab bên cạnh.
    if (meds.isNotEmpty || e.recheckDate != null) ...[
      const SizedBox(height: 12),
      MenuCard([
        if (meds.isNotEmpty)
          MenuItem(
            icon: Icons.medication_outlined,
            title: 'Đơn thuốc',
            subtitle: '${meds.length} thuốc',
            onTap: () => setState(() => _tab = _Tab.prescription),
          ),
        if (e.recheckDate != null)
          MenuItem(
            icon: Icons.event_repeat_rounded,
            color: AppColors.orange,
            title: 'Tái khám ${Fmt.date(e.recheckDate!)}',
            subtitle: _has(e.recheckNote) ? e.recheckNote!.trim() : null,
            chevron: false,
            trailingWidget: const _Pill('Đặt lịch'),
            onTap: () => _bookRecheck(v),
          ),
      ]),
    ],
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
                    IconTile(icon: clsIcon(v.clsOrders[i].group), color: AppColors.violet, size: 40),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            v.clsOrders[i].name,
                            style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.text),
                          ),
                          Text(
                            [
                              if (v.clsOrders[i].group.isNotEmpty) v.clsOrders[i].group,
                              if ((v.clsOrders[i].place ?? '').isNotEmpty) v.clsOrders[i].place!,
                            ].join(' · '),
                            style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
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
    const SectionHeader('Tệp kết quả', top: 18),
    if (v.clsFiles.isEmpty)
      const NoteBox('Bác sĩ chưa đính kèm tệp kết quả. Bản giấy được trả tại phòng thực hiện.', tone: NoteTone.info)
    else ...[
      for (final f in v.clsFiles) ...[
        _FileTile(
          file: f,
          onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ClsFileViewer(file: f))),
        ),
        const SizedBox(height: 8),
      ],
      const SizedBox(height: 4),
      const NoteBox('Bản giấy được trả tại phòng thực hiện.', tone: NoteTone.info),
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
                    // Khoa và ngày đã ở phụ đề đầu trang; thẻ này nói ai khám.
                    Text(
                      'BS. ${v.doctorName}',
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Khoa ${v.specialtyName}',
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
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Thanh chọn tab cùng kiểu với tab Lịch hẹn: nền xám nhạt, tab đang chọn nền trắng chữ xanh, kèm số lượng.
class _Tabs extends StatelessWidget {
  const _Tabs({required this.current, required this.labels, required this.onSelect});

  final _Tab current;
  final Map<_Tab, (String, int)> labels;
  final ValueChanged<_Tab> onSelect;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: AppColors.background, borderRadius: BorderRadius.circular(12)),
      child: Row(
        children: [
          for (final MapEntry(key: tab, value: (label, count)) in labels.entries)
            Expanded(
              flex: label.length > 9 ? 13 : 10,
              child: GestureDetector(
                onTap: () => onSelect(tab),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 160),
                  padding: const EdgeInsets.symmetric(vertical: 9),
                  decoration: BoxDecoration(
                    color: tab == current ? Colors.white : Colors.transparent,
                    borderRadius: BorderRadius.circular(10),
                    boxShadow:
                        tab == current
                            ? const [BoxShadow(color: Color(0x1F0F1E33), blurRadius: 3, offset: Offset(0, 1))]
                            : null,
                  ),
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            label,
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: tab == current ? AppColors.primary : AppColors.textSecondary,
                            ),
                          ),
                          if (count > 0) ...[
                            const SizedBox(width: 5),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                              decoration: BoxDecoration(
                                color: tab == current ? AppColors.primaryTint : const Color(0xFFE1E6EE),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                '$count',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: tab == current ? AppColors.primary : AppColors.textSecondary,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Thẻ chữ: nội dung chính và dòng phụ nhỏ hơn bên dưới (vd lời dặn).
class _TextCard extends StatelessWidget {
  const _TextCard(this.text, {this.note});

  final String? text;
  final String? note;

  @override
  Widget build(BuildContext context) => AppCard(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (text != null) Text(text!.trim(), style: const TextStyle(fontSize: 14, color: AppColors.text, height: 1.55)),
        if (text != null && note != null) const SizedBox(height: 5),
        if (note != null)
          Text(note!, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.5)),
      ],
    ),
  );
}

/// Nút viên nhỏ nền xanh nhạt (vd "Đặt lịch" cạnh dòng tái khám).
class _Pill extends StatelessWidget {
  const _Pill(this.label);

  final String label;

  @override
  Widget build(BuildContext context) => Container(
    height: 32,
    alignment: Alignment.center,
    padding: const EdgeInsets.symmetric(horizontal: 13),
    decoration: BoxDecoration(color: AppColors.primaryTint, borderRadius: BorderRadius.circular(99)),
    child: Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.primary)),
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

/// Sinh hiệu: lưới 3 cột, mỗi ô có nhãn (kèm đơn vị), số lớn và đánh giá theo ngưỡng tham khảo người lớn.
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
        final w = (c.maxWidth - 16.5) / 3;
        return Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final (_, label, value, unit, rating) in items)
              Container(
                width: w,
                padding: const EdgeInsets.fromLTRB(10, 9, 8, 9),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: AppColors.cardBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                    ),
                    const SizedBox(height: 2),
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text.rich(
                        TextSpan(
                          children: [
                            TextSpan(
                              text: value,
                              style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: AppColors.text),
                            ),
                            if (unit.isNotEmpty && unit.length <= 3)
                              TextSpan(
                                text: ' $unit',
                                style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                              ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      rating?.label ?? ' ',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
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

/// Danh sách thuốc: tên, số lượng, cách dùng và các buổi CÓ uống (buổi không uống thì không hiện).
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
                  const IconTile(icon: Icons.medication_outlined, color: AppColors.primary, size: 40),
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
                                  fontSize: 14.5,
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
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.text,
                                ),
                              ),
                            ],
                          ],
                        ),
                        if (meds[i].usage.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          Text(
                            meds[i].usage,
                            style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary, height: 1.45),
                          ),
                        ],
                        if (meds[i].doses.isNotEmpty) ...[
                          const SizedBox(height: 7),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              for (final part in DayPart.values)
                                if (meds[i].doses[part] != null) _DosePill(part: part, amount: meds[i].doses[part]!),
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
  const _DosePill({required this.part, required this.amount});

  final DayPart part;

  /// '' = có uống, đơn không ghi số lượng.
  final String amount;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
      decoration: BoxDecoration(color: AppColors.primaryTint, borderRadius: BorderRadius.circular(8)),
      child: Text(
        amount.isNotEmpty ? '${part.label} $amount' : part.label,
        style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppColors.primary),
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
    return AppCard(
      onTap: onTap,
      padding: EdgeInsets.zero,
      child: SizedBox(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              IconTile(icon: f.isImage ? Icons.image_outlined : Icons.picture_as_pdf_outlined, color: color, size: 40),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      f.fileName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.text),
                    ),
                    Text(
                      '${f.isImage ? 'Ảnh' : 'PDF'} · ${Fmt.fileSize(f.sizeBytes)} · ${Fmt.dateTime(f.uploadedAt)}',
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

/// Xem file kết quả CLS ngay trong app: ảnh phóng to được, PDF cuộn từng trang.
/// Nội dung lấy qua [VisitRepository.fileBytes] — đã xem một lần thì lần sau mở được cả khi mất mạng.
class ClsFileViewer extends StatefulWidget {
  const ClsFileViewer({super.key, required this.file});

  final ClsFile file;

  @override
  State<ClsFileViewer> createState() => _ClsFileViewerState();
}

class _ClsFileViewerState extends State<ClsFileViewer> {
  Uint8List? _bytes;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final bytes = await context.read<VisitRepository>().fileBytes(widget.file.id);
      if (!mounted) return;
      setState(() {
        _bytes = bytes;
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
            child: AsyncBody<Uint8List>(
              data: _bytes,
              error: _error,
              onRetry: _load,
              builder:
                  (bytes) =>
                      f.isImage
                          ? InteractiveViewer(
                            maxScale: 6,
                            child: Center(child: Image.memory(bytes, fit: BoxFit.contain)),
                          )
                          : PdfViewer.data(bytes, sourceName: 'cls_file_${f.id}'),
            ),
          ),
        ],
      ),
    );
  }
}
