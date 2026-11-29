import 'package:flutter/material.dart';

import '../../../core/config/app_config.dart';
import '../../../core/theme/app_colors.dart';
import '../../../shared/widgets/brand_logo.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../home/ui/support_contacts.dart';

/// Thông tin ứng dụng: nơi duy nhất ghi phiên bản, người sáng lập và bản quyền.
class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return HeaderPage(
      header: const PageHeader(title: 'Thông tin ứng dụng', back: true),
      body: PageList(
        children: [
          const SizedBox(height: 10),
          const Center(child: BrandLogo(size: 68)),
          const SizedBox(height: 12),
          const Text(
            AppConfig.appShortName,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 21, fontWeight: FontWeight.w800, letterSpacing: -0.3, color: AppColors.text),
          ),
          const SizedBox(height: 2),
          const Text(
            'Y TẾ SỐ',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 2.4, color: AppColors.primary),
          ),
          const SizedBox(height: 20),
          AppCard(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
            child: const KeyValueList([
              ('Phiên bản', AppConfig.appVersion),
              ('Người sáng lập', AppConfig.founder),
              ('Bản quyền', '© 2026 ${AppConfig.founder}'),
            ]),
          ),
          const SizedBox(height: 12),
          MenuCard([
            MenuItem(
              icon: Icons.phone_in_talk_outlined,
              title: 'Hotline hỗ trợ',
              subtitle: '0397 492 890',
              onTap: () => SupportContacts.callHotline(context),
            ),
          ]),
          const SizedBox(height: 16),
          const Text(
            'Ứng dụng đặt lịch khám và theo dõi hàng đợi dành cho bệnh nhân.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13, height: 1.5, color: AppColors.textSecondary),
          ),
        ],
      ),
    );
  }
}
