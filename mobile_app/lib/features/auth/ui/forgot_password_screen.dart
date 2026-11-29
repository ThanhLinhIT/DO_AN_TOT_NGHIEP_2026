import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../home/ui/support_contacts.dart';

/// Quên mật khẩu: mật khẩu chỉ được cấp lại tại quầy tiếp đón sau khi nhân viên xác minh đúng người.
class ForgotPasswordScreen extends StatelessWidget {
  const ForgotPasswordScreen({super.key});

  static const _steps = [
    ('Đến quầy tiếp đón hoặc gọi hotline', 'Trong giờ hành chính, Thứ 2 – Thứ 7.'),
    ('Đọc số điện thoại đã đăng ký', 'Nhân viên đối chiếu họ tên, ngày sinh với hồ sơ.'),
    ('Nhận mật khẩu tạm', 'Đăng nhập rồi đổi mật khẩu mới trong mục Tài khoản.'),
  ];

  @override
  Widget build(BuildContext context) {
    return HeaderPage(
      header: const PageHeader(title: 'Quên mật khẩu', back: true),
      body: PageList(
        children: [
          const SizedBox(height: 6),
          const Row(
            children: [
              IconTile(icon: Icons.lock_outline_rounded, color: AppColors.primary, size: 48),
              SizedBox(width: 12),
              Expanded(
                child: Text(
                  'Cấp lại mật khẩu tại quầy tiếp đón',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, height: 1.3, color: AppColors.text),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          const Text(
            'Để bảo vệ hồ sơ khám bệnh, mật khẩu chỉ được cấp lại sau khi nhân viên xác minh đúng người.',
            style: TextStyle(fontSize: 13.5, height: 1.5, color: AppColors.textSecondary),
          ),
          const SizedBox(height: 14),
          AppCard(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
            child: Column(
              children: [
                for (var i = 0; i < _steps.length; i++) ...[
                  if (i > 0) const Divider(height: 1, color: AppColors.border),
                  NumberedStep(index: i + 1, title: _steps[i].$1, text: _steps[i].$2),
                ],
              ],
            ),
          ),
          const SizedBox(height: 18),
          AppButton(
            label: 'Gọi hotline ${SupportContacts.hotlineText}',
            icon: Icons.call_outlined,
            onPressed: () => SupportContacts.callHotline(context),
          ),
          const SizedBox(height: 10),
          AppButton(
            label: 'Quay lại đăng nhập',
            variant: BtnVariant.outline,
            onPressed: () => Navigator.of(context).maybePop(),
          ),
        ],
      ),
    );
  }
}
