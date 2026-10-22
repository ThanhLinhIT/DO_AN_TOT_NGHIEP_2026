import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/config/app_config.dart';
import '../../../core/realtime/patient_hub.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../auth/state/auth_controller.dart';
import '../../notifications/ui/notifications_screen.dart';
import '../../notifications/ui/push_permission_card.dart';
import '../../visits/ui/history_screen.dart';
import 'change_password_screen.dart';
import 'edit_profile_screen.dart';
import 'guide_screen.dart';

/// Tab Tài khoản: thẻ hồ sơ trên header, cảnh báo dị ứng, menu chức năng, thông tin ứng dụng, đăng xuất.
class AccountTab extends StatelessWidget {
  const AccountTab({super.key});

  void _open(BuildContext context, Widget screen) =>
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));

  Future<void> _logout(BuildContext context) async {
    final ok = await showConfirmSheet(
      context,
      title: 'Đăng xuất khỏi ứng dụng?',
      confirmLabel: 'Đăng xuất',
      danger: true,
      content: const NoteBox(
        'Bạn sẽ không nhận được cập nhật hàng đợi và thông báo cho đến khi đăng nhập lại. Lịch hẹn vẫn được giữ.',
      ),
    );
    if (ok && context.mounted) await context.read<AuthController>().logout();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.watch<AuthController>().profile;
    final unread = context.select<PatientHub, int>((h) => h.unreadCount);
    if (p == null) return const SizedBox.shrink();

    return HeaderPage(
      header: PageHeader(
        title: 'Tài khoản',
        big: true,
        child: Container(
          margin: const EdgeInsets.only(top: 14),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.09),
            borderRadius: BorderRadius.circular(13),
          ),
          child: Row(
            children: [
              Avatar(name: p.fullName, size: 52, onDark: true),
              const SizedBox(width: 13),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      p.fullName,
                      style: const TextStyle(fontSize: 16.5, fontWeight: FontWeight.w700, color: Colors.white),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${p.phone} · Mã BN ${p.code}',
                      style: TextStyle(fontSize: 12.5, color: Colors.white.withValues(alpha: 0.68)),
                    ),
                    if (p.dateOfBirth != null)
                      Text(
                        [if (p.gender != null) p.gender!.label, 'Sinh ${Fmt.date(p.dateOfBirth!)}'].join(' · '),
                        style: TextStyle(fontSize: 12.5, color: Colors.white.withValues(alpha: 0.68)),
                      ),
                  ],
                ),
              ),
              HeaderButton(
                icon: Icons.edit_outlined,
                tooltip: 'Sửa hồ sơ',
                onTap: () => _open(context, const EditProfileScreen()),
              ),
            ],
          ),
        ),
      ),
      body: PageList(
        children: [
          const PushPermissionCard(),
          if ((p.allergyNote ?? '').isNotEmpty) ...[
            NoteBox(p.allergyNote!, tone: NoteTone.danger, icon: Icons.warning_amber_rounded),
            const SizedBox(height: 14),
          ],
          _Menu(
            items: [
              _Item(
                Icons.badge_outlined,
                'Hồ sơ cá nhân',
                'Thông tin hành chính, liên hệ khẩn cấp, tiền sử',
                () => _open(context, const EditProfileScreen()),
              ),
              _Item(
                Icons.history_rounded,
                'Lịch sử khám',
                'Kết luận, đơn thuốc, kết quả cận lâm sàng',
                () => _open(context, const HistoryScreen()),
              ),
              _Item(
                Icons.notifications_none_rounded,
                'Thông báo',
                unread > 0 ? '$unread thông báo chưa đọc' : 'Không có thông báo mới',
                () => _open(context, const NotificationsScreen()),
                badge: unread,
              ),
            ],
          ),
          const SizedBox(height: 12),
          _Menu(
            items: [
              _Item(
                Icons.lock_outline_rounded,
                'Đổi mật khẩu',
                'Bảo vệ tài khoản của bạn',
                () => _open(context, const ChangePasswordScreen()),
              ),
              _Item(
                Icons.help_outline_rounded,
                'Hướng dẫn sử dụng',
                'Đặt lịch, check-in, theo dõi lượt khám',
                () => _open(context, const GuideScreen()),
              ),
              _Item(
                Icons.info_outline_rounded,
                'Thông tin ứng dụng',
                'Phiên bản ${AppConfig.appVersion}',
                () => _showAbout(context),
              ),
            ],
          ),
          const SizedBox(height: 16),
          AppButton(
            label: 'Đăng xuất',
            icon: Icons.logout_rounded,
            variant: BtnVariant.dangerLight,
            onPressed: () => _logout(context),
          ),
          const SizedBox(height: 18),
          const Text(
            'Phiên bản ${AppConfig.appVersion} · Người sáng lập ${AppConfig.founder}',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 11.5, color: AppColors.textMuted),
          ),
        ],
      ),
    );
  }

  void _showAbout(BuildContext context) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.white,
      showDragHandle: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
      builder:
          (_) => const SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(20, 0, 20, 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      IconTile(icon: Icons.local_hospital_rounded, color: AppColors.nav, size: 48, solid: true),
                      SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Đặt lịch & hàng đợi khám bệnh',
                              style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w800, color: AppColors.text),
                            ),
                            Text(
                              'Ứng dụng dành cho bệnh nhân',
                              style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: 14),
                  Text(
                    'Đặt lịch khám trực tuyến, nhận số thứ tự khi check-in, theo dõi hàng đợi theo thời gian thực '
                    'và xem kết quả khám, đơn thuốc ngay trên điện thoại.',
                    style: TextStyle(fontSize: 13.5, color: AppColors.textSecondary, height: 1.55),
                  ),
                  SizedBox(height: 10),
                  KeyValueList([
                    ('Phiên bản', AppConfig.appVersion),
                    ('Người sáng lập', AppConfig.founder),
                    ('Bản quyền', '© 2026 ${AppConfig.founder}'),
                  ]),
                ],
              ),
            ),
          ),
    );
  }
}

class _Item {
  const _Item(this.icon, this.title, this.subtitle, this.onTap, {this.badge = 0});

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  final int badge;
}

class _Menu extends StatelessWidget {
  const _Menu({required this.items});

  final List<_Item> items;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) const Divider(height: 1, indent: 60, endIndent: 12, color: AppColors.border),
            InkWell(
              onTap: items[i].onTap,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 12, 10, 12),
                child: Row(
                  children: [
                    IconTile(icon: items[i].icon, color: AppColors.primary, size: 36),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            items[i].title,
                            style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.text),
                          ),
                          Text(items[i].subtitle, style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                        ],
                      ),
                    ),
                    if (items[i].badge > 0) ...[Badge(label: Text('${items[i].badge}')), const SizedBox(width: 4)],
                    const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
