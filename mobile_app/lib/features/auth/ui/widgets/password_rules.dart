import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/validators.dart';

/// Danh sách quy tắc mật khẩu dưới ô nhập. Quy tắc nào đạt thì chuyển xanh + dấu tích,
/// cập nhật ngay khi gõ (lắng nghe [controller]).
class PasswordRules extends StatelessWidget {
  const PasswordRules({super.key, required this.controller});

  final TextEditingController controller;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final value = controller.text;
        return Padding(
          padding: const EdgeInsets.only(top: 8, left: 4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final rule in passwordRules) _RuleRow(rule.label, met: value.isNotEmpty && rule.isMet(value)),
            ],
          ),
        );
      },
    );
  }
}

class _RuleRow extends StatelessWidget {
  const _RuleRow(this.label, {required this.met});

  final String label;
  final bool met;

  @override
  Widget build(BuildContext context) {
    final color = met ? AppColors.success : AppColors.textSecondary;
    return Padding(
      padding: const EdgeInsets.only(bottom: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 16,
            height: 17,
            child:
                met
                    ? Icon(Icons.check, size: 13, color: color)
                    : Center(
                      child: Container(
                        width: 4,
                        height: 4,
                        decoration: BoxDecoration(color: color, shape: BoxShape.circle),
                      ),
                    ),
          ),
          const SizedBox(width: 4),
          Expanded(child: Text(label, style: TextStyle(fontSize: 12, color: color, height: 1.4))),
        ],
      ),
    );
  }
}
