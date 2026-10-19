import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// Buổi khám (API: "Morning" / "Afternoon").
enum Session {
  morning('Morning', 'Buổi sáng'),
  afternoon('Afternoon', 'Buổi chiều');

  const Session(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static Session fromApi(String? v) => Session.values.firstWhere((s) => s.apiValue == v, orElse: () => Session.morning);
}

/// Trạng thái lịch hẹn (PRD 5.1).
enum AppointmentStatus {
  booked('Booked', 'Đã đặt lịch', AppColors.primary),
  checkedIn('CheckedIn', 'Đã check-in', AppColors.success),
  cancelled('Cancelled', 'Đã hủy', AppColors.textMuted),
  expired('Expired', 'Hết hạn', AppColors.warning);

  const AppointmentStatus(this.apiValue, this.label, this.color);

  final String apiValue;
  final String label;
  final Color color;

  static AppointmentStatus fromApi(String? v) =>
      AppointmentStatus.values.firstWhere((s) => s.apiValue == v, orElse: () => AppointmentStatus.booked);
}

/// Trạng thái lượt khám trong hàng đợi.
enum VisitStatus {
  waiting('Waiting', 'Đang chờ', AppColors.primary),
  called('Called', 'Đến lượt', AppColors.success),
  examining('Examining', 'Đang khám', AppColors.success),
  waitingCls('WaitingCls', 'Chờ cận lâm sàng', AppColors.warning),
  done('Done', 'Đã khám xong', AppColors.success),
  skipped('Skipped', 'Bị bỏ qua', AppColors.danger);

  const VisitStatus(this.apiValue, this.label, this.color);

  final String apiValue;
  final String label;
  final Color color;

  static VisitStatus fromApi(String? v) =>
      VisitStatus.values.firstWhere((s) => s.apiValue == v, orElse: () => VisitStatus.waiting);
}

/// Tình trạng nhận đặt lịch của một buổi.
enum SlotAvailability {
  open('Open'),
  full('Full'),
  noShift('NoShift'),
  past('Past');

  const SlotAvailability(this.apiValue);

  final String apiValue;

  static SlotAvailability fromApi(String? v) =>
      SlotAvailability.values.firstWhere((s) => s.apiValue == v, orElse: () => SlotAvailability.noShift);
}

DateTime parseDate(Object? v) => DateTime.parse(v as String);

DateTime? parseDateOrNull(Object? v) => v == null ? null : DateTime.parse(v as String);
