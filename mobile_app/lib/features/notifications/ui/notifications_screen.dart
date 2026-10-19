import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/realtime/hub_refresh.dart';
import '../../../core/realtime/patient_hub.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../shell/main_shell.dart';
import '../../visits/ui/visit_detail_screen.dart';
import '../data/notification_repository.dart';

/// Thông báo: sắp đến lượt, được gọi, chỉ định CLS, có kết quả, nhắc tái khám... Chạm để mở đúng nơi liên quan.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> with HubRefresh {
  List<AppNotification>? _items;
  Object? _error;
  bool _unreadOnly = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void onHubChanged() => _load();

  Future<void> _load() async {
    try {
      final items = await context.read<NotificationRepository>().list();
      if (!mounted) return;
      setState(() {
        _items = items;
        _error = null;
      });
      _syncBadge();
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  void _syncBadge() => context.read<PatientHub>().setUnread(_items!.where((n) => !n.isRead).length);

  Future<void> _open(AppNotification n) async {
    if (!n.isRead) {
      setState(() => _items = [for (final x in _items!) x.id == n.id ? x.markedRead() : x]);
      _syncBadge();
      context.read<NotificationRepository>().markRead(n.id).catchError((Object e) => debugPrint('[noti] $e'));
    }
    if (n.visitId == null) return;
    final nav = Navigator.of(context);
    if (n.kind == NotificationKind.completed || n.kind == NotificationKind.clsFileAdded) {
      await nav.push(MaterialPageRoute(builder: (_) => VisitDetailScreen(visitId: n.visitId!)));
    } else if (Fmt.sameDay(n.createdAt, DateTime.now())) {
      // Thông báo hàng đợi trong ngày → mở tab Hành trình.
      final shell = context.read<ShellController>();
      nav.popUntil((r) => r.isFirst);
      shell.go(ShellTab.journey);
    }
  }

  Future<void> _readAll() async {
    try {
      await context.read<NotificationRepository>().markAllRead();
      if (!mounted) return;
      setState(() => _items = [for (final x in _items!) x.markedRead()]);
      _syncBadge();
    } catch (e) {
      if (mounted) showApiError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final unread = _items?.where((n) => !n.isRead).length ?? 0;
    return HeaderPage(
      header: PageHeader(
        title: 'Thông báo',
        subtitle: unread > 0 ? '$unread chưa đọc' : null,
        back: true,
        actions: [
          if (unread > 0)
            TextButton(
              onPressed: _readAll,
              style: TextButton.styleFrom(foregroundColor: Colors.white),
              child: const Text('Đọc hết'),
            ),
        ],
      ),
      onRefresh: _load,
      body: AsyncBody<List<AppNotification>>(
        data: _items,
        error: _error,
        onRetry: _load,
        builder: (items) {
          final shown = _unreadOnly ? items.where((n) => !n.isRead).toList() : items;
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
            children: [
              if (items.isNotEmpty)
                Row(
                  children: [
                    ChoiceChip(
                      label: const Text('Tất cả'),
                      selected: !_unreadOnly,
                      onSelected: (_) => setState(() => _unreadOnly = false),
                    ),
                    const SizedBox(width: 8),
                    ChoiceChip(
                      label: Text('Chưa đọc ($unread)'),
                      selected: _unreadOnly,
                      onSelected: (_) => setState(() => _unreadOnly = true),
                    ),
                  ],
                ),
              const SizedBox(height: 12),
              if (shown.isEmpty)
                MessageView(
                  icon: Icons.notifications_none_rounded,
                  title: _unreadOnly ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo',
                  message:
                      _unreadOnly
                          ? null
                          : 'Bạn sẽ nhận thông báo khi sắp đến lượt, được gọi vào phòng, có chỉ định cận lâm sàng '
                              'hoặc có kết quả khám.',
                ),
              for (final n in shown) ...[_Tile(n: n, onTap: () => _open(n)), const SizedBox(height: 9)],
            ],
          );
        },
      ),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.n, required this.onTap});

  final AppNotification n;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.all(14),
      borderColor: n.isRead ? null : n.kind.color.withValues(alpha: 0.35),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          IconTile(icon: n.kind.icon, color: n.kind.color, size: 38),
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
                        n.title,
                        style: TextStyle(
                          fontSize: 13.5,
                          fontWeight: n.isRead ? FontWeight.w600 : FontWeight.w800,
                          color: AppColors.text,
                          height: 1.35,
                        ),
                      ),
                    ),
                    if (!n.isRead)
                      Container(
                        width: 8,
                        height: 8,
                        margin: const EdgeInsets.only(top: 5, left: 6),
                        decoration: const BoxDecoration(color: AppColors.danger, shape: BoxShape.circle),
                      ),
                  ],
                ),
                if (n.body.isNotEmpty) ...[
                  const SizedBox(height: 3),
                  Text(n.body, style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary, height: 1.45)),
                ],
                const SizedBox(height: 6),
                Text(
                  '${Fmt.ago(n.createdAt)} · ${Fmt.time(n.createdAt)}',
                  style: const TextStyle(fontSize: 11.5, color: AppColors.textMuted),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
