import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/config/app_config.dart';
import '../../../core/theme/app_colors.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../auth/state/auth_controller.dart';
import '../../visits/ui/history_screen.dart';
import 'about_screen.dart';
import 'change_password_screen.dart';
import 'edit_profile_screen.dart';
import 'guide_screen.dart';
import 'health_profile_screen.dart';
import 'notification_settings_screen.dart';

/// Tab Tài khoản: thẻ hồ sơ, cảnh báo dị ứng, menu chia nhóm (hồ sơ / cài đặt & hỗ trợ), đăng xuất.
/// Phiên bản chỉ hiện một lần ở dòng "Thông tin ứng dụng".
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
    if (p == null) return const SizedBox.shrink();

    return HeaderPage(
      header: const PageHeader(title: 'Tài khoản', subtitle: 'Hồ sơ và cài đặt', big: true),
      body: PageList(
        children: [
          AppCard(
            onTap: () => _open(context, const EditProfileScreen()),
            child: Row(
              children: [
                Avatar(name: p.fullName, size: 54),
                const SizedBox(width: 13),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        p.fullName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: AppColors.text),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${p.phone} · ${p.code}',
                        style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
                      ),
                    ],
                  ),
                ),
                const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted, size: 22),
              ],
            ),
          ),
          if ((p.allergyNote ?? '').trim().isNotEmpty) ...[
            const SizedBox(height: 10),
            NoteBox(allergyLine(p.allergyNote!), tone: NoteTone.danger, icon: Icons.warning_amber_rounded),
          ],
          const GroupLabel('Hồ sơ', top: 20),
          MenuCard([
            MenuItem(
              icon: Icons.badge_outlined,
              title: 'Thông tin cá nhân',
              onTap: () => _open(context, const EditProfileScreen()),
            ),
            MenuItem(
              icon: Icons.favorite_border_rounded,
              title: 'Hồ sơ sức khỏe',
              onTap: () => _open(context, const HealthProfileScreen()),
            ),
            MenuItem(
              icon: Icons.history_rounded,
              title: 'Lịch sử khám',
              onTap: () => _open(context, const HistoryScreen()),
            ),
          ]),
          const GroupLabel('Cài đặt & hỗ trợ', top: 20),
          MenuCard([
            MenuItem(
              icon: Icons.notifications_none_rounded,
              title: 'Cài đặt thông báo',
              onTap: () => _open(context, const NotificationSettingsScreen()),
            ),
            MenuItem(
              icon: Icons.lock_outline_rounded,
              title: 'Đổi mật khẩu',
              onTap: () => _open(context, const ChangePasswordScreen()),
            ),
            MenuItem(
              icon: Icons.menu_book_outlined,
              title: 'Hướng dẫn sử dụng',
              onTap: () => _open(context, const GuideScreen()),
            ),
            MenuItem(
              icon: Icons.info_outline_rounded,
              title: 'Thông tin ứng dụng',
              trailing: 'v${AppConfig.appVersion}',
              onTap: () => _open(context, const AboutScreen()),
            ),
          ]),
          const SizedBox(height: 14),
          Center(
            child: TextButton(
              onPressed: () => _logout(context),
              style: TextButton.styleFrom(foregroundColor: AppColors.danger, minimumSize: const Size(180, 46)),
              child: const Text('Đăng xuất', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            ),
          ),
        ],
      ),
    );
  }
}
