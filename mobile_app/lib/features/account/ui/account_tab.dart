import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/config/app_config.dart';
import '../../../core/realtime/patient_hub.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/brand_logo.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../auth/state/auth_controller.dart';
import '../../notifications/ui/notifications_screen.dart';
import '../../notifications/ui/push_permission_card.dart';
import '../../visits/ui/history_screen.dart';
import 'change_password_screen.dart';
import 'edit_profile_screen.dart';
import 'guide_screen.dart';

/// Tab Tài khoản: thẻ hồ sơ, cảnh báo dị ứng, menu chia nhóm (hồ sơ / cài đặt & hỗ trợ), đăng xuất.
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
      header: const PageHeader(title: 'Tài khoản', big: true),
      body: PageList(
        children: [
          const PushPermissionCard(),
          _ProfileCard(onEdit: () => _open(context, const EditProfileScreen())),
          if ((p.allergyNote ?? '').isNotEmpty) ...[
            const SizedBox(height: 12),
            NoteBox('Dị ứng: ${p.allergyNote!}', tone: NoteTone.danger, icon: Icons.warning_amber_rounded),
          ],
          const _GroupLabel('HỒ SƠ'),
          _Menu(
            items: [
              _Item(
                Icons.badge_outlined,
                AppColors.primary,
                'Thông tin cá nhân',
                () => _open(context, const EditProfileScreen()),
              ),
              _Item(
                Icons.history_rounded,
                AppColors.success,
                'Lịch sử khám',
                () => _open(context, const HistoryScreen()),
              ),
              _Item(
                Icons.notifications_none_rounded,
                AppColors.orange,
                'Thông báo',
                () => _open(context, const NotificationsScreen()),
                badge: unread,
              ),
            ],
          ),
          const _GroupLabel('CÀI ĐẶT & HỖ TRỢ'),
          _Menu(
            items: [
              _Item(
                Icons.lock_outline_rounded,
                AppColors.cyan,
                'Đổi mật khẩu',
                () => _open(context, const ChangePasswordScreen()),
              ),
              _Item(
                Icons.help_outline_rounded,
                AppColors.violet,
                'Hướng dẫn sử dụng',
                () => _open(context, const GuideScreen()),
              ),
              _Item(
                Icons.info_outline_rounded,
                AppColors.textSecondary,
                'Thông tin ứng dụng',
                () => _showAbout(context),
                value: 'v${AppConfig.appVersion}',
              ),
            ],
          ),
          const SizedBox(height: 16),
          AppButton(
            label: 'Đăng xuất',
            icon: Icons.logout_rounded,
            variant: BtnVariant.dangerOutline,
            onPressed: () => _logout(context),
          ),
          const SizedBox(height: 16),
          const Text(
            'Phiên bản ${AppConfig.appVersion} · Người sáng lập ${AppConfig.founder}',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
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
                      BrandLogo(size: 48),
                      SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              AppConfig.appName,
                              style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w800, color: AppColors.text),
                            ),
                            Text(
                              'Ứng dụng dành cho bệnh nhân',
                              style: TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: 14),
                  Text(
                    'Đặt lịch khám trực tuyến, nhận số thứ tự ngay khi đặt, theo dõi hàng đợi theo thời gian thực '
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

/// Thẻ hồ sơ: ảnh chữ cái, họ tên, số điện thoại; hàng dưới là mã bệnh nhân, ngày sinh, nhóm máu.
class _ProfileCard extends StatelessWidget {
  const _ProfileCard({required this.onEdit});

  final VoidCallback onEdit;

  @override
  Widget build(BuildContext context) {
    final p = context.watch<AuthController>().profile!;
    final ids = <(String, String)>[
      ('Mã BN', p.code),
      if (p.dateOfBirth != null) ('Ngày sinh', Fmt.date(p.dateOfBirth!)),
      if ((p.bloodType ?? '').isNotEmpty)
        ('Nhóm máu', p.bloodType!)
      else if (p.gender != null)
        ('Giới tính', p.gender!.label),
    ];
    return AppCard(
      onTap: onEdit,
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          Row(
            children: [
              Avatar(name: p.fullName, size: 58),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      p.fullName,
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                    const SizedBox(height: 2),
                    Text(p.phone, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted),
            ],
          ),
          const SizedBox(height: 14),
          const Divider(height: 1, color: AppColors.border),
          const SizedBox(height: 12),
          Row(
            children: [
              for (final (label, value) in ids)
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(label, style: const TextStyle(fontSize: 12.5, color: AppColors.textMuted)),
                      const SizedBox(height: 2),
                      Text(
                        value,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.text),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _GroupLabel extends StatelessWidget {
  const _GroupLabel(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(2, 20, 2, 8),
    child: Text(
      text,
      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 0.3, color: AppColors.textMuted),
    ),
  );
}

class _Item {
  const _Item(this.icon, this.color, this.title, this.onTap, {this.badge = 0, this.value});

  final IconData icon;
  final Color color;
  final String title;
  final VoidCallback onTap;
  final int badge;
  final String? value;
}

class _Menu extends StatelessWidget {
  const _Menu({required this.items});

  final List<_Item> items;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) const Divider(height: 1, indent: 60, endIndent: 14, color: AppColors.border),
            InkWell(
              onTap: items[i].onTap,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 11, 10, 11),
                child: Row(
                  children: [
                    IconTile(icon: items[i].icon, color: items[i].color, size: 34),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        items[i].title,
                        style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w500, color: AppColors.text),
                      ),
                    ),
                    if (items[i].value != null)
                      Text(items[i].value!, style: const TextStyle(fontSize: 13.5, color: AppColors.textMuted)),
                    if (items[i].badge > 0) ...[
                      Badge(label: Text('${items[i].badge}'), backgroundColor: AppColors.danger),
                      const SizedBox(width: 4),
                    ],
                    const Icon(Icons.chevron_right_rounded, color: Color(0xFFB3BDCB)),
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
