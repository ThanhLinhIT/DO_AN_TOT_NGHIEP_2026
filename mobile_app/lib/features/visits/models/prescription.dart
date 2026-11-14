import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';

/// Cữ dùng thuốc trong ngày.
enum DayPart {
  morning('Sáng'),
  noon('Trưa'),
  afternoon('Chiều'),
  evening('Tối');

  const DayPart(this.label);

  final String label;
}

/// Một dòng thuốc tách từ đơn thuốc dạng chữ.
class Medicine {
  const Medicine({required this.name, this.quantity, this.usage = '', this.doses = const {}});

  final String name;

  /// VD "14 viên".
  final String? quantity;

  /// Cách dùng còn lại, VD "sáng 1 viên trước ăn 30 phút".
  final String usage;

  /// Cữ có uống → số lượng mỗi cữ ('' nếu không ghi số).
  final Map<DayPart, String> doses;
}

/// Tách đơn thuốc bác sĩ nhập trên web (mỗi thuốc một dòng: "1. tên – hàm lượng — số lượng — cách dùng").
/// Dòng không đúng mẫu vẫn hiện nguyên văn làm tên thuốc, nên không mất thông tin.
class Prescription {
  Prescription._();

  static final _index = RegExp(r'^\s*(\d+[.)]|[-•*])\s*');
  static final _sep = RegExp(r'\s+[—–-]\s+');
  // Cả đoạn chỉ là số lượng ("14 viên"). Đoạn như "2 viên/ngày, sáng 1 viên…" là cách dùng, không phải số lượng.
  static final _qty = RegExp(
    r'^(SL\s*:?\s*)?\d+([.,]\d+)?\s*(viên|vỉ|gói|chai|lọ|ống|tuýp|hộp|ml|cái|miếng|liều)\.?$',
    caseSensitive: false,
  );
  static final _strength = RegExp(
    r'^\d+([.,]\d+)?\s*(mg|g|mcg|µg|ml|%|ui|iu)(\s*/\s*\d*\s*\w+)?$',
    caseSensitive: false,
  );
  static final _dose = RegExp(r'(sáng|trưa|chiều|tối)(\s*:?\s*(\d+([.,/]\d+)?|½|nửa))?', caseSensitive: false);

  static List<Medicine> parse(String? text) {
    final lines = (text ?? '').split('\n').map((l) => l.trim()).where((l) => l.isNotEmpty);
    return [for (final l in lines) _line(l.replaceFirst(_index, ''))];
  }

  static Medicine _line(String line) {
    final parts = line.split(_sep).map((p) => p.trim()).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return Medicine(name: line);
    String? qty;
    final rest = <String>[];
    // Tên thuốc có thể tách hàm lượng bằng gạch ("Amoxicillin – 500mg"): ghép hàm lượng vào tên.
    final name = StringBuffer(parts.first);
    var i = 1;
    for (; i < parts.length && _strength.hasMatch(parts[i]); i++) {
      name.write(' ${parts[i]}');
    }
    for (; i < parts.length; i++) {
      if (qty == null && _qty.hasMatch(parts[i])) {
        qty = parts[i];
      } else {
        rest.add(parts[i]);
      }
    }
    final usage = rest.join(' · ');
    final doses = <DayPart, String>{};
    for (final m in _dose.allMatches(usage)) {
      final part = switch (m.group(1)!.toLowerCase()) {
        'sáng' => DayPart.morning,
        'trưa' => DayPart.noon,
        'chiều' => DayPart.afternoon,
        _ => DayPart.evening,
      };
      doses.putIfAbsent(part, () => m.group(3) ?? '');
    }
    return Medicine(name: name.toString(), quantity: qty, usage: _capitalize(usage), doses: doses);
  }

  static String _capitalize(String s) => s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);
}

/// Đánh giá nhanh một chỉ số sinh hiệu theo ngưỡng tham khảo cho người lớn (chỉ để dễ đọc, không thay lời bác sĩ).
class Rating {
  const Rating(this.label, this.color);

  final String label;
  final Color color;

  static const _ok = Rating('Bình thường', AppColors.success);

  static Rating bloodPressure(int sys, int? dia) {
    final d = dia ?? 0;
    if (sys >= 140 || d >= 90) return const Rating('Cao', AppColors.danger);
    if (sys >= 130 || d >= 85) return const Rating('Hơi cao', AppColors.warning);
    if (sys < 90 || (dia != null && d < 60)) return const Rating('Thấp', AppColors.warning);
    return _ok;
  }

  static Rating pulse(int v) {
    if (v < 60) return const Rating('Chậm', AppColors.warning);
    if (v > 100) return const Rating('Nhanh', AppColors.warning);
    return _ok;
  }

  static Rating temperature(num v) {
    if (v >= 38) return const Rating('Sốt', AppColors.danger);
    if (v >= 37.5) return const Rating('Sốt nhẹ', AppColors.warning);
    if (v < 35.5) return const Rating('Thấp', AppColors.warning);
    return _ok;
  }

  static Rating spO2(int v) {
    if (v < 92) return const Rating('Thấp', AppColors.danger);
    if (v < 95) return const Rating('Hơi thấp', AppColors.warning);
    return _ok;
  }

  static Rating respiratory(int v) => v < 12 || v > 20 ? const Rating('Bất thường', AppColors.warning) : _ok;

  /// Ngưỡng BMI cho người châu Á (WHO 2004).
  static Rating bmi(num v) {
    if (v < 18.5) return const Rating('Thiếu cân', AppColors.warning);
    if (v < 23) return _ok;
    if (v < 25) return const Rating('Thừa cân', AppColors.warning);
    return const Rating('Béo phì', AppColors.danger);
  }
}
