import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/push/push_service.dart';
import '../../core/realtime/patient_hub.dart';
import '../../core/theme/app_colors.dart';
import '../account/ui/account_tab.dart';
import '../appointments/ui/appointments_tab.dart';
import '../booking/ui/booking_flow_screen.dart';
import '../home/ui/home_tab.dart';
import '../notifications/data/notification_prefs.dart';
import '../notifications/data/notification_repository.dart';
import '../visits/ui/journey_tab.dart';
import '../visits/ui/visit_detail_screen.dart';

enum ShellTab { home, appointments, journey, account }

/// Tab đang mở của giao diện chính — đặt trên MaterialApp để màn nào (kể cả màn đã push) cũng chuyển tab được.
class ShellController extends ChangeNotifier {
  ShellTab _tab = ShellTab.home;

  /// Tab Hành trình có lượt khám đang diễn ra → hiện chấm xanh.
  bool _liveVisit = false;

  ShellTab get tab => _tab;
  bool get liveVisit => _liveVisit;

  void go(ShellTab tab) {
    if (_tab == tab) return;
    _tab = tab;
    notifyListeners();
  }

  void setLiveVisit(bool v) {
    if (_liveVisit == v) return;
    _liveVisit = v;
    notifyListeners();
  }

  void reset() {
    _tab = ShellTab.home;
    _liveVisit = false;
  }
}

/// Giao diện chính sau đăng nhập: 4 tab dưới đáy, giữ trạng thái từng tab (IndexedStack).
/// Mở kết nối realtime khi vào và hiện thông báo mới đến dạng dải trên cùng.
class MainShell extends StatefulWidget {
  const MainShell({super.key});

  /// Chuyển tab từ bất kỳ màn nào. Màn đã push cần tự pop về gốc trước.
  static void goTo(BuildContext context, ShellTab tab) => context.read<ShellController>().go(tab);

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  final List<StreamSubscription<AppNotification>> _subs = [];
  late final PatientHub _hub;
  late final ShellController _shell;
  late final PushService _push;

  @override
  void initState() {
    super.initState();
    _shell = context.read<ShellController>()..reset();
    _hub = context.read<PatientHub>()..start();
    _subs.add(_hub.incoming.listen(_showIncoming));

    // Thông báo đẩy: đăng ký thiết bị, hiện thông báo FCM khi SignalR chưa kịp giao, mở đúng màn khi chạm thông báo
    _push = context.read<PushService>();
    unawaited(_push.attach());
    _subs.add(_push.foreground.listen(_hub.deliver));
    _subs.add(_push.taps.listen(_openFromPush));
    final pending = _push.takePendingTap();
    if (pending != null) WidgetsBinding.instance.addPostFrameCallback((_) => _openFromPush(pending));
  }

  @override
  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    _hub.stop(); // rời giao diện chính (đăng xuất / phiên hết hạn) → ngắt realtime
    super.dispose();
  }

  void _showIncoming(AppNotification n) {
    if (!mounted) return;
    // App đang ở nền: thông báo hệ thống (FCM) đã báo rồi — không để dải trong app chờ sẵn khi người dùng quay lại
    if (_push.available && WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) return;
    // Loại thông báo người dùng đã tắt trong Cài đặt thông báo: vẫn nằm trong danh sách, chỉ không hiện dải báo.
    if (!context.read<NotificationPrefs>().allows(n.kind)) return;
    // Được gọi vào khám: màn toàn màn hình "Đến lượt bạn" (JourneyTab) đã báo, dải báo chỉ chồng lên và lặp nội dung.
    if (n.kind == NotificationKind.called) return;
    final messenger = ScaffoldMessenger.of(context);
    messenger.clearMaterialBanners();
    messenger.showMaterialBanner(
      MaterialBanner(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        elevation: 3,
        padding: const EdgeInsets.fromLTRB(16, 12, 8, 4),
        leading: Container(
          width: 38,
          height: 38,
          decoration: BoxDecoration(
            color: n.kind.color.withValues(alpha: 0.1),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(n.kind.icon, color: n.kind.color, size: 20),
        ),
        content: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(n.title, style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.text)),
            if (n.body.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text(
                  n.body,
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.35),
                ),
              ),
          ],
        ),
        actions: [
          TextButton(onPressed: messenger.hideCurrentMaterialBanner, child: const Text('Đóng')),
          if (n.visitId != null)
            TextButton(
              onPressed: () {
                messenger.hideCurrentMaterialBanner();
                _openFromNotification(n);
              },
              child: const Text('Xem'),
            ),
        ],
      ),
    );
    Future.delayed(const Duration(seconds: 8), () {
      if (mounted) messenger.hideCurrentMaterialBanner();
    });
  }

  /// Chạm vào thông báo hệ thống: cập nhật số chưa đọc rồi mở màn liên quan (không có lượt khám → Trang chủ).
  void _openFromPush(AppNotification n) {
    if (!mounted) return;
    unawaited(_hub.refreshUnread());
    if (n.visitId != null) {
      _openFromNotification(n);
    } else {
      Navigator.of(context).popUntil((r) => r.isFirst);
      _shell.go(n.appointmentId != null ? ShellTab.appointments : ShellTab.home);
    }
  }

  void _openFromNotification(AppNotification n) {
    final nav = Navigator.of(context);
    if (n.kind == NotificationKind.completed || n.kind == NotificationKind.clsFileAdded) {
      nav.push(MaterialPageRoute(builder: (_) => VisitDetailScreen(visitId: n.visitId!)));
    } else {
      nav.popUntil((r) => r.isFirst);
      _shell.go(ShellTab.journey);
    }
  }

  @override
  Widget build(BuildContext context) {
    final shell = context.watch<ShellController>();
    return PopScope(
      // Nút quay lại của Android ở tab khác → về Trang chủ trước khi thoát app.
      canPop: shell.tab == ShellTab.home,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) shell.go(ShellTab.home);
      },
      child: Scaffold(
        backgroundColor: AppColors.page,
        body: IndexedStack(
          index: shell.tab.index,
          children: const [HomeTab(), AppointmentsTab(), JourneyTab(), AccountTab()],
        ),
        bottomNavigationBar: _TabBar(current: shell.tab, liveVisit: shell.liveVisit, onSelect: shell.go),
      ),
    );
  }
}

class _TabBar extends StatelessWidget {
  const _TabBar({required this.current, required this.liveVisit, required this.onSelect});

  final ShellTab current;
  final bool liveVisit;
  final ValueChanged<ShellTab> onSelect;

  static const _left = [
    (ShellTab.home, Icons.home_outlined, Icons.home_rounded, 'Trang chủ'),
    (ShellTab.appointments, Icons.event_note_outlined, Icons.event_note_rounded, 'Lịch hẹn'),
  ];
  static const _right = [
    (ShellTab.journey, Icons.route_outlined, Icons.route_rounded, 'Hành trình'),
    (ShellTab.account, Icons.person_outline_rounded, Icons.person_rounded, 'Tài khoản'),
  ];

  Widget _item((ShellTab, IconData, IconData, String) it) {
    final (tab, icon, activeIcon, label) = it;
    final on = tab == current;
    final color = on ? AppColors.primary : const Color(0xFF8391A5);
    return Expanded(
      child: InkWell(
        onTap: () => onSelect(tab),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Badge(
              // Chỉ tab Hành trình có chấm (lượt khám đang diễn ra); số thông báo chưa đọc đã hiện trên chuông.
              isLabelVisible: tab == ShellTab.journey && liveVisit,
              smallSize: 9,
              backgroundColor: AppColors.success,
              child: Icon(on ? activeIcon : icon, size: 24, color: color),
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: TextStyle(fontSize: 12, fontWeight: on ? FontWeight.w700 : FontWeight.w500, color: color),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(top: BorderSide(color: AppColors.border, width: 0.8)),
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 64,
          child: Row(
            children: [
              ..._left.map(_item),
              // Nút "Đặt khám" nổi ở giữa: mở luồng đặt lịch, không phải một tab.
              Expanded(
                child: InkWell(
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const BookingFlowScreen())),
                  // Nhãn đặt cùng vị trí với nhãn các tab; nút tròn nổi lên trên mép thanh.
                  child: Stack(
                    clipBehavior: Clip.none,
                    alignment: Alignment.center,
                    children: [
                      const Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          SizedBox(height: 28),
                          Text(
                            'Đặt khám',
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppColors.text),
                          ),
                        ],
                      ),
                      Positioned(
                        top: -16,
                        child: Container(
                          width: 50,
                          height: 50,
                          decoration: BoxDecoration(
                            color: AppColors.primary,
                            borderRadius: BorderRadius.circular(17),
                            border: Border.all(color: Colors.white, width: 4),
                            boxShadow: [
                              BoxShadow(
                                color: AppColors.primary.withValues(alpha: 0.35),
                                blurRadius: 14,
                                offset: const Offset(0, 6),
                              ),
                            ],
                          ),
                          child: const Icon(Icons.add_rounded, color: Colors.white, size: 26),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              ..._right.map(_item),
            ],
          ),
        ),
      ),
    );
  }
}
