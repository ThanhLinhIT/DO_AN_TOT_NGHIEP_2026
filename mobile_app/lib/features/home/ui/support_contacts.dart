import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/theme/app_colors.dart';
import '../../../shared/widgets/ui_kit.dart';

/// Liên hệ hỗ trợ: hotline và email, chạm để gọi / soạn thư.
class SupportContacts extends StatelessWidget {
  const SupportContacts({super.key});

  static const hotline = '0397492890';
  static const hotlineText = '0397 492 890';
  static const email = 'support-lthealth@gmail.com';

  /// Không có ứng dụng phù hợp (vd máy chưa cài ứng dụng email) → chép [fallback] vào bộ nhớ tạm để BN tự dán.
  Future<void> _open(BuildContext context, Uri uri, String fallback) async {
    final ok = await launchUrl(uri).catchError((_) => false);
    if (ok || !context.mounted) return;
    await Clipboard.setData(ClipboardData(text: fallback));
    if (context.mounted) {
      showToast(context, 'Không mở được ứng dụng trên máy này. Đã sao chép $fallback', tone: NoteTone.warning);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
      child: Column(
        children: [
          _ContactRow(
            icon: Icons.call_outlined,
            color: AppColors.primary,
            title: 'Hotline $hotlineText',
            subtitle: 'Giờ hành chính, Thứ 2 – Thứ 7',
            onTap: () => _open(context, Uri(scheme: 'tel', path: hotline), hotlineText),
          ),
          const Divider(height: 1, color: AppColors.border),
          _ContactRow(
            icon: Icons.mail_outline_rounded,
            color: AppColors.success,
            title: email,
            subtitle: 'Góp ý, báo lỗi ứng dụng',
            onTap: () => _open(context, Uri(scheme: 'mailto', path: email), email),
          ),
        ],
      ),
    );
  }
}

class _ContactRow extends StatelessWidget {
  const _ContactRow({
    required this.icon,
    required this.color,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final Color color;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(
          children: [
            IconTile(icon: icon, color: color, size: 40),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.text),
                  ),
                  Text(subtitle, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                ],
              ),
            ),
            const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted),
          ],
        ),
      ),
    );
  }
}
