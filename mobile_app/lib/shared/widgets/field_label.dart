import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// Nhãn đặt trên ô nhập; [required] thêm dấu * đỏ.
class FieldLabel extends StatelessWidget {
  const FieldLabel(this.text, {super.key, this.required = false});

  final String text;
  final bool required;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text.rich(
        TextSpan(
          text: text,
          children: [if (required) const TextSpan(text: ' *', style: TextStyle(color: AppColors.danger))],
        ),
        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: AppColors.text),
      ),
    );
  }
}
