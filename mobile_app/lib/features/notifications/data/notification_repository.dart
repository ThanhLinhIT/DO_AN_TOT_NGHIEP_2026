import 'package:flutter/material.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../../../shared/models/enums.dart';

/// Loại thông báo (API: "NearTurn", "Called"...), kèm icon và màu hiển thị.
enum NotificationKind {
  nearTurn('NearTurn', Icons.hourglass_bottom_rounded, AppColors.warning),
  called('Called', Icons.campaign_outlined, AppColors.success),
  absent('Absent', Icons.person_off_outlined, AppColors.danger),
  skipped('Skipped', Icons.block_outlined, AppColors.danger),
  recheckReminder('RecheckReminder', Icons.event_repeat_outlined, AppColors.primary),
  clsOrdered('ClsOrdered', Icons.biotech_outlined, AppColors.warning),
  clsFileAdded('ClsFileAdded', Icons.attach_file_rounded, AppColors.primary),
  queueTransferred('QueueTransferred', Icons.swap_horiz_rounded, AppColors.primary),
  completed('Completed', Icons.task_alt_rounded, AppColors.success),
  arrivalReminder('ArrivalReminder', Icons.alarm_rounded, AppColors.primary),
  specialtyChanged('SpecialtyChanged', Icons.swap_horiz_rounded, AppColors.primary),
  appointmentCancelled('AppointmentCancelled', Icons.event_busy_outlined, AppColors.danger),
  clsResultsReady('ClsResultsReady', Icons.fact_check_outlined, AppColors.success);

  const NotificationKind(this.apiValue, this.icon, this.color);

  final String apiValue;
  final IconData icon;
  final Color color;

  /// Nhận cả dạng chữ ("Called") lẫn số (1..9 theo thứ tự enum NotificationType của server).
  static NotificationKind fromApi(Object? v) {
    if (v is int && v >= 1 && v <= NotificationKind.values.length) return NotificationKind.values[v - 1];
    return NotificationKind.values.firstWhere((k) => k.apiValue == v, orElse: () => NotificationKind.called);
  }
}

/// Thông báo — `NotificationDto`.
class AppNotification {
  const AppNotification({
    required this.id,
    required this.kind,
    required this.title,
    required this.body,
    this.visitId,
    this.appointmentId,
    required this.isRead,
    required this.createdAt,
  });

  final int id;
  final NotificationKind kind;
  final String title;
  final String body;
  final int? visitId;
  final int? appointmentId;
  final bool isRead;
  final DateTime createdAt;

  AppNotification markedRead() => AppNotification(
    id: id,
    kind: kind,
    title: title,
    body: body,
    visitId: visitId,
    appointmentId: appointmentId,
    isRead: true,
    createdAt: createdAt,
  );

  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
    id: j['id'] as int,
    kind: NotificationKind.fromApi(j['type']),
    title: j['title'] as String,
    body: (j['body'] as String?) ?? '',
    visitId: j['visitId'] as int?,
    appointmentId: j['appointmentId'] as int?,
    isRead: (j['isRead'] as bool?) ?? false,
    createdAt: parseDate(j['createdAt']),
  );
}

/// `/api/patient/notifications*`.
class NotificationRepository {
  NotificationRepository({required ApiClient api}) : _api = api;

  final ApiClient _api;

  Future<List<AppNotification>> list() async {
    final list = await _api.get('/api/patient/notifications') as List;
    return list.map((e) => AppNotification.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<void> markRead(int id) => _api.put('/api/patient/notifications/$id/read');

  Future<void> markAllRead() => _api.put('/api/patient/notifications/read-all');
}
