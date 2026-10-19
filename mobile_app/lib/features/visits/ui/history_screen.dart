import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../data/visit_repository.dart';
import '../models/visit_models.dart';
import 'visit_detail_screen.dart';

/// Lịch sử khám (FR-BN-15): dòng thời gian các lượt đã khám, mới nhất trước; lọc theo chuyên khoa.
class HistoryScreen extends StatefulWidget {
  const HistoryScreen({super.key});

  @override
  State<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends State<HistoryScreen> {
  List<VisitHistoryItem>? _items;
  Object? _error;
  String? _filter;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final items = await context.read<VisitRepository>().history();
      if (!mounted) return;
      setState(() {
        _items = items;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    return HeaderPage(
      header: PageHeader(
        title: 'Lịch sử khám',
        subtitle: _items == null ? null : '${_items!.length} lượt khám',
        back: true,
      ),
      onRefresh: _load,
      body: AsyncBody<List<VisitHistoryItem>>(
        data: _items,
        error: _error,
        onRetry: _load,
        builder: (items) {
          if (items.isEmpty) {
            return ListView(
              children: const [
                SizedBox(height: 30),
                MessageView(
                  icon: Icons.history_rounded,
                  title: 'Chưa có lượt khám nào',
                  message: 'Kết luận, đơn thuốc và kết quả cận lâm sàng sẽ được lưu tại đây sau mỗi lượt khám.',
                ),
              ],
            );
          }
          final specialties = items.map((e) => e.specialtyName).toSet().toList();
          final shown = _filter == null ? items : items.where((e) => e.specialtyName == _filter).toList();
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
            children: [
              if (specialties.length > 1) ...[
                SizedBox(
                  height: 38,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: [
                      _FilterChip(label: 'Tất cả', on: _filter == null, onTap: () => setState(() => _filter = null)),
                      for (final s in specialties)
                        _FilterChip(label: s, on: _filter == s, onTap: () => setState(() => _filter = s)),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
              ],
              for (var i = 0; i < shown.length; i++)
                _TimelineItem(
                  item: shown[i],
                  last: i == shown.length - 1,
                  onTap:
                      () => Navigator.of(
                        context,
                      ).push(MaterialPageRoute(builder: (_) => VisitDetailScreen(visitId: shown[i].id))),
                ),
            ],
          );
        },
      ),
    );
  }
}

class _FilterChip extends StatelessWidget {
  const _FilterChip({required this.label, required this.on, required this.onTap});

  final String label;
  final bool on;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: Material(
        color: on ? AppColors.primary : Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(9),
          side: BorderSide(color: on ? AppColors.primary : AppColors.border, width: 1.5),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(9),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            child: Center(
              child: Text(
                label,
                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: on ? Colors.white : AppColors.text),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _TimelineItem extends StatelessWidget {
  const _TimelineItem({required this.item, required this.last, required this.onTap});

  final VisitHistoryItem item;
  final bool last;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final h = item;
    final style = SpecialtyStyle.of(h.specialtyName);
    final summary = (h.diagnosis ?? '').isNotEmpty ? h.diagnosis! : (h.conclusion ?? '');
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 22,
            child: Column(
              children: [
                const SizedBox(height: 18),
                Container(
                  width: 11,
                  height: 11,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    shape: BoxShape.circle,
                    border: Border.all(color: style.color, width: 2),
                  ),
                ),
                if (!last) Expanded(child: Container(width: 1.5, color: AppColors.border)),
              ],
            ),
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(bottom: 11),
              child: AppCard(
                onTap: onTap,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${Fmt.weekday(h.date)}, ${Fmt.date(h.date)} · ${h.session.label.toLowerCase()}',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: AppColors.textSecondary,
                            ),
                          ),
                        ),
                        StatusChip(label: h.status.label, color: h.status.color),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        SpecialtyIcon(h.specialtyName, size: 36),
                        const SizedBox(width: 11),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                h.specialtyName,
                                style: const TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.text,
                                ),
                              ),
                              Text(
                                'BS. ${h.doctorName}',
                                style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                              ),
                            ],
                          ),
                        ),
                        const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted),
                      ],
                    ),
                    if (summary.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 9),
                        decoration: BoxDecoration(color: AppColors.background, borderRadius: BorderRadius.circular(8)),
                        child: Text.rich(
                          TextSpan(
                            children: [
                              const TextSpan(text: 'Kết luận: ', style: TextStyle(color: AppColors.textSecondary)),
                              TextSpan(text: summary, style: const TextStyle(fontWeight: FontWeight.w700)),
                            ],
                          ),
                          maxLines: 3,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12.5, color: AppColors.text, height: 1.45),
                        ),
                      ),
                    ],
                    if (h.recheckDate != null || h.clsFileCount > 0) ...[
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          if (h.recheckDate != null)
                            StatusChip(
                              label: 'Tái khám ${Fmt.date(h.recheckDate!)}',
                              color: AppColors.warning,
                              icon: Icons.event_repeat_rounded,
                              dot: false,
                            ),
                          if (h.clsFileCount > 0)
                            StatusChip(
                              label: '${h.clsFileCount} kết quả CLS',
                              color: AppColors.primary,
                              icon: Icons.attach_file_rounded,
                              dot: false,
                            ),
                        ],
                      ),
                    ],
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
