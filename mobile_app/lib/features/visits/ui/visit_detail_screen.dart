import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../booking/ui/booking_flow_screen.dart';
import '../data/visit_repository.dart';
import '../models/visit_models.dart';

/// Kết quả một lượt khám (FR-BN-16): bác sĩ, sinh hiệu, triệu chứng, kết luận, lời dặn, đơn thuốc,
/// cận lâm sàng + file kết quả, hẹn tái khám (đặt lịch tái khám ngay).
class VisitDetailScreen extends StatefulWidget {
  const VisitDetailScreen({super.key, required this.visitId});

  final int visitId;

  @override
  State<VisitDetailScreen> createState() => _VisitDetailScreenState();
}

class _VisitDetailScreenState extends State<VisitDetailScreen> {
  VisitDetail? _visit;
  Object? _error;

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

  @override
  Widget build(BuildContext context) {
    final v = _visit;
    return HeaderPage(
      header: PageHeader(
        title: 'Kết quả lượt khám',
        subtitle: v == null ? null : '${Fmt.date(v.date)} · ${v.specialtyName}',
        back: true,
      ),
      onRefresh: _load,
      body: AsyncBody<VisitDetail>(
        data: _visit,
        error: _error,
        onRetry: _load,
        builder: (v) {
          final e = v.exam;
          return PageList(
            children: [
              AppCard(
                child: Row(
                  children: [
                    Avatar(name: v.doctorName, size: 42),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'BS. ${v.doctorName}',
                            style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.text),
                          ),
                          Text(
                            [
                              if ((v.doctorTitle ?? '').isNotEmpty) v.doctorTitle!,
                              v.specialtyName,
                              'Số ${Fmt.queueNo(v.queueNumber)}',
                            ].join(' · '),
                            style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 11),
              if (e == null)
                const AppCard(
                  child: MessageView(
                    icon: Icons.description_outlined,
                    title: 'Chưa có nội dung khám',
                    message: 'Kết quả sẽ hiện tại đây khi bác sĩ hoàn tất lượt khám.',
                  ),
                )
              else ...[
                if (e.hasVitals)
                  _Section(icon: Icons.monitor_heart_outlined, title: 'Sinh hiệu', child: _Vitals(exam: e)),
                if (_has(e.symptoms))
                  _Section(icon: Icons.sick_outlined, title: 'Triệu chứng', child: _Body(e.symptoms!)),
                if (_has(e.diagnosis) || _has(e.conclusion))
                  _Section(
                    icon: Icons.assignment_turned_in_outlined,
                    title: 'Chẩn đoán & kết luận',
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (_has(e.diagnosis))
                          Text(
                            e.diagnosis!.trim(),
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                              color: AppColors.text,
                              height: 1.4,
                            ),
                          ),
                        if (_has(e.diagnosis) && _has(e.conclusion)) const SizedBox(height: 8),
                        if (_has(e.conclusion))
                          _Body(e.conclusion!, color: _has(e.diagnosis) ? AppColors.textSecondary : AppColors.text),
                      ],
                    ),
                  ),
                if (_has(e.advice))
                  _Section(
                    icon: Icons.tips_and_updates_outlined,
                    title: 'Lời dặn của bác sĩ',
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: AppColors.primaryTint, borderRadius: BorderRadius.circular(9)),
                      child: Text(
                        e.advice!.trim(),
                        style: const TextStyle(fontSize: 13.5, color: AppColors.primaryDark, height: 1.6),
                      ),
                    ),
                  ),
                if (_has(e.prescription))
                  _Section(
                    icon: Icons.medication_outlined,
                    title: 'Đơn thuốc',
                    trailing: IconButton(
                      tooltip: 'Sao chép đơn thuốc',
                      visualDensity: VisualDensity.compact,
                      icon: const Icon(Icons.copy_rounded, size: 18, color: AppColors.textSecondary),
                      onPressed: () => _copyPrescription(e.prescription!.trim()),
                    ),
                    child: Text(
                      e.prescription!.trim(),
                      style: const TextStyle(
                        fontSize: 13.5,
                        color: AppColors.text,
                        height: 1.75,
                        fontFamily: 'monospace',
                      ),
                    ),
                  ),
              ],
              if (v.clsOrders.isNotEmpty || v.clsFiles.isNotEmpty)
                _Section(
                  icon: Icons.biotech_outlined,
                  title: 'Cận lâm sàng',
                  trailing:
                      v.clsFiles.isEmpty
                          ? null
                          : StatusChip(label: '${v.clsFiles.length} file', color: AppColors.textSecondary, dot: false),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      for (final o in v.clsOrders)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: Row(
                            children: [
                              const Icon(Icons.check_circle_outline, size: 16, color: AppColors.success),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(o.name, style: const TextStyle(fontSize: 13.5, color: AppColors.text)),
                              ),
                              Text(o.group, style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
                            ],
                          ),
                        ),
                      if (v.clsFiles.isNotEmpty) const SizedBox(height: 6),
                      for (final f in v.clsFiles) ...[
                        _FileTile(
                          file: f,
                          onTap:
                              () =>
                                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => ClsFileViewer(file: f))),
                        ),
                        const SizedBox(height: 8),
                      ],
                    ],
                  ),
                ),
              if (e?.recheckDate != null)
                AppCard(
                  borderColor: AppColors.warning.withValues(alpha: 0.35),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.event_repeat_rounded, size: 18, color: AppColors.warning),
                          const SizedBox(width: 8),
                          const Expanded(
                            child: Text(
                              'Hẹn tái khám',
                              style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.text),
                            ),
                          ),
                          StatusChip(label: Fmt.date(e!.recheckDate!), color: AppColors.warning, dot: false),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Text(
                        _has(e.recheckNote)
                            ? e.recheckNote!.trim()
                            : 'Vui lòng quay lại khám vào ${Fmt.fullDate(e.recheckDate!)}.',
                        style: const TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.55),
                      ),
                      const SizedBox(height: 13),
                      AppButton(
                        label: 'Đặt lịch tái khám',
                        icon: Icons.add_rounded,
                        small: true,
                        onPressed:
                            () => Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => BookingFlowScreen(presetSpecialtyName: v.specialtyName),
                              ),
                            ),
                      ),
                    ],
                  ),
                ),
            ],
          );
        },
      ),
    );
  }

  static bool _has(String? s) => (s ?? '').trim().isNotEmpty;
}

class _Section extends StatelessWidget {
  const _Section({required this.icon, required this.title, required this.child, this.trailing});

  final IconData icon;
  final String title;
  final Widget child;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 11),
      child: AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Icon(icon, size: 18, color: AppColors.primary),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    title,
                    style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.text),
                  ),
                ),
                if (trailing != null) trailing!,
              ],
            ),
            const SizedBox(height: 11),
            child,
          ],
        ),
      ),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body(this.text, {this.color = AppColors.text});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Text(text.trim(), style: TextStyle(fontSize: 13.5, color: color, height: 1.6));
}

class _Vitals extends StatelessWidget {
  const _Vitals({required this.exam});

  final ExamRecord exam;

  @override
  Widget build(BuildContext context) {
    final e = exam;
    final items = <(String, String, String)>[
      if (e.bpSystolic != null) ('Huyết áp', '${e.bpSystolic}/${e.bpDiastolic ?? '—'}', 'mmHg'),
      if (e.pulse != null) ('Mạch', '${e.pulse}', 'lần/ph'),
      if (e.temperature != null) ('Nhiệt độ', '${e.temperature}', '°C'),
      if (e.spO2 != null) ('SpO₂', '${e.spO2}', '%'),
      if (e.respiratoryRate != null) ('Nhịp thở', '${e.respiratoryRate}', 'lần/ph'),
      if (e.weightKg != null) ('Cân nặng', '${e.weightKg}', 'kg'),
      if (e.heightCm != null) ('Chiều cao', '${e.heightCm}', 'cm'),
      if (e.bmi != null) ('BMI', e.bmi!.toStringAsFixed(1), ''),
    ];
    return LayoutBuilder(
      builder: (context, c) {
        final w = (c.maxWidth - 16) / 3;
        return Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final (label, value, unit) in items)
              Container(
                width: w,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: AppColors.background, borderRadius: BorderRadius.circular(9)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: const TextStyle(fontSize: 11.5, color: AppColors.textMuted)),
                    const SizedBox(height: 2),
                    Text.rich(
                      TextSpan(
                        children: [
                          TextSpan(
                            text: value,
                            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppColors.text),
                          ),
                          if (unit.isNotEmpty)
                            TextSpan(
                              text: ' $unit',
                              style: const TextStyle(fontSize: 10.5, color: AppColors.textMuted),
                            ),
                        ],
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

class _FileTile extends StatelessWidget {
  const _FileTile({required this.file, required this.onTap});

  final ClsFile file;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final f = file;
    final color = f.isImage ? AppColors.primary : AppColors.danger;
    return Material(
      color: AppColors.background,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(9),
        side: const BorderSide(color: AppColors.border),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(9),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Row(
            children: [
              Container(
                width: 34,
                height: 34,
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
                      style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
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
