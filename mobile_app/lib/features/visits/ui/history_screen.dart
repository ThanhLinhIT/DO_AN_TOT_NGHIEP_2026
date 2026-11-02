import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../booking/data/booking_repository.dart';
import '../../booking/ui/booking_flow_screen.dart';
import '../data/visit_repository.dart';
import '../models/visit_models.dart';
import 'visit_detail_screen.dart';

/// Lịch sử khám (FR-BN-15): tái khám chưa đặt ghim đầu trang, lọc theo chuyên khoa, nhóm theo tháng, mới nhất trước.
class HistoryScreen extends StatefulWidget {
  const HistoryScreen({super.key});

  @override
  State<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends State<HistoryScreen> {
  List<VisitHistoryItem>? _items;
  VisitHistoryItem? _recheck;
  Object? _error;
  String? _filter;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final booking = context.read<BookingRepository>();
    try {
      final (items, appts) = await (context.read<VisitRepository>().history(), booking.appointments()).wait;
      final today = DateUtils.dateOnly(DateTime.now());
      final booked = appts.where((a) => a.isUpcoming).map((a) => a.specialtyName).toSet();
      if (!mounted) return;
      setState(() {
        _items = items;
        _recheck =
            items
                .where((h) => h.recheckDate != null && !h.recheckDate!.isBefore(today))
                .where((h) => !booked.contains(h.specialtyName))
                .firstOrNull;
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
          final recheck = _recheck;
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
            children: [
              if (recheck != null) ...[
                _RecheckCard(
                  item: recheck,
                  onBook: () => _push(BookingFlowScreen(presetSpecialtyName: recheck.specialtyName)),
                ),
                const SizedBox(height: 14),
              ],
              if (specialties.length > 1) ...[
                SizedBox(
                  height: 40,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: [
                      _FilterChip(label: 'Tất cả', on: _filter == null, onTap: () => setState(() => _filter = null)),
                      for (final s in specialties)
                        _FilterChip(label: s, on: _filter == s, onTap: () => setState(() => _filter = s)),
                    ],
                  ),
                ),
                const SizedBox(height: 6),
              ],
              for (final (i, h) in shown.indexed) ...[
                if (i == 0 || _month(shown[i - 1]) != _month(h))
                  Padding(
                    padding: const EdgeInsets.fromLTRB(2, 10, 2, 8),
                    child: Text(
                      _month(h),
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.3,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ),
                _VisitCard(
                  item: h,
                  onResult: () => _push(VisitDetailScreen(visitId: h.id)),
                  onPrescription: () => _push(VisitDetailScreen(visitId: h.id, openPrescription: true)),
                ),
                const SizedBox(height: 10),
              ],
            ],
          );
        },
      ),
    );
  }

  static String _month(VisitHistoryItem h) => 'THÁNG ${h.date.month}, ${h.date.year}';
}

/// Hẹn tái khám chưa đặt lịch — việc còn phải làm nên ghim đầu trang.
class _RecheckCard extends StatelessWidget {
  const _RecheckCard({required this.item, required this.onBook});

  final VisitHistoryItem item;
  final VoidCallback onBook;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      color: AppColors.warningTint,
      padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
      child: Row(
        children: [
          const IconTile(icon: Icons.event_repeat_rounded, color: AppColors.warning, size: 40),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Tái khám ${Fmt.dayMonth(item.recheckDate!)}',
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppColors.text),
                ),
                Text(
                  '${item.specialtyName} · chưa đặt',
                  style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          FilledButton(
            onPressed: onBook,
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, 40),
              padding: const EdgeInsets.symmetric(horizontal: 14),
              textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
            ),
            child: const Text('Đặt lịch'),
          ),
        ],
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
                style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: on ? Colors.white : AppColors.text),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Thẻ một lượt khám: ngày + khoa + bác sĩ → kết luận → dòng phụ (đơn thuốc, CLS) → nút Kết quả / Đơn thuốc.
class _VisitCard extends StatelessWidget {
  const _VisitCard({required this.item, required this.onResult, required this.onPrescription});

  final VisitHistoryItem item;
  final VoidCallback onResult;
  final VoidCallback onPrescription;

  @override
  Widget build(BuildContext context) {
    final h = item;
    final summary = (h.diagnosis ?? '').isNotEmpty ? h.diagnosis! : (h.conclusion ?? '');
    final meta = [
      h.medicineCount > 0 ? 'Đơn thuốc ${h.medicineCount} loại' : 'Không kê đơn',
      if (h.clsFileCount > 0) '${h.clsFileCount} kết quả cận lâm sàng',
    ].join(' · ');
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.borderStrong, width: 1.5),
        boxShadow: const [BoxShadow(color: Color(0x0F0F1E33), blurRadius: 6, offset: Offset(0, 2))],
      ),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              DateBlock(date: h.date, width: 50),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      h.specialtyName,
                      style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                    Text(
                      'BS. ${h.doctorName} · ${h.session.label.toLowerCase()}',
                      style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (summary.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text.rich(
              TextSpan(
                children: [
                  const TextSpan(text: 'Kết luận: ', style: TextStyle(color: AppColors.textSecondary)),
                  TextSpan(text: summary, style: const TextStyle(fontWeight: FontWeight.w700)),
                ],
              ),
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 14.5, color: AppColors.text, height: 1.45),
            ),
          ],
          const SizedBox(height: 4),
          Text(meta, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: _ActionButton(label: 'Kết quả', onPressed: onResult)),
              if (h.medicineCount > 0) ...[
                const SizedBox(width: 10),
                Expanded(child: _ActionButton(label: 'Đơn thuốc', onPressed: onPrescription)),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

class _ActionButton extends StatelessWidget {
  const _ActionButton({required this.label, required this.onPressed});

  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      onPressed: onPressed,
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(0, 44),
        foregroundColor: AppColors.primary,
        side: const BorderSide(color: AppColors.borderStrong, width: 1.5),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
      ),
      child: Text(label),
    );
  }
}
