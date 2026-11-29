import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/push/push_service.dart';
import '../../../core/theme/app_colors.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../notifications/data/notification_prefs.dart';

/// Cài đặt thông báo: bật thông báo đẩy (quyền của hệ thống), chọn loại thông báo và cách báo.
/// Loại thông báo / cách báo lưu trên máy ([NotificationPrefs]).
class NotificationSettingsScreen extends StatefulWidget {
  const NotificationSettingsScreen({super.key});

  @override
  State<NotificationSettingsScreen> createState() => _NotificationSettingsScreenState();
}

class _NotificationSettingsScreenState extends State<NotificationSettingsScreen> {
  bool _busy = false;

  Future<void> _togglePush(PushService push, bool on) async {
    if (on && push.permission == PushPermission.notDetermined) {
      setState(() => _busy = true);
      await push.enable();
      if (mounted) setState(() => _busy = false);
      return;
    }
    // Quyền đã được hệ thống quyết định: chỉ đổi được trong Cài đặt của máy / trình duyệt.
    if (kIsWeb) {
      showToast(
        context,
        on
            ? 'Bấm biểu tượng ổ khoá cạnh thanh địa chỉ → Thông báo → Cho phép, rồi tải lại trang.'
            : 'Tắt thông báo của trang này trong cài đặt trình duyệt.',
        tone: NoteTone.info,
      );
    } else {
      await push.openSettings();
    }
  }

  @override
  Widget build(BuildContext context) {
    final push = context.watch<PushService>();
    final prefs = context.watch<NotificationPrefs>();
    final supported = push.permission != PushPermission.unsupported;
    final granted = push.permission == PushPermission.granted;

    return HeaderPage(
      header: const PageHeader(title: 'Cài đặt thông báo', back: true),
      body: PageList(
        children: [
          _SwitchCard([
            _Switch(
              'Thông báo đẩy',
              supported ? 'Nhận thông báo cả khi không mở ứng dụng' : 'Thiết bị này chưa hỗ trợ thông báo đẩy',
              value: granted,
              onChanged: supported && !_busy ? (v) => _togglePush(push, v) : null,
            ),
          ]),
          if (push.permission == PushPermission.denied) ...[
            const SizedBox(height: 10),
            const NoteBox(
              'Thông báo đang bị tắt nên bạn sẽ không được báo khi sắp đến lượt hoặc được gọi vào khám.',
              tone: NoteTone.warning,
              icon: Icons.notifications_off_outlined,
            ),
          ],
          const GroupLabel('Loại thông báo', top: 20),
          _SwitchCard([
            const _Switch('Đến lượt khám', 'Luôn bật để không lỡ lượt', value: true, onChanged: null),
            _Switch('Sắp đến lượt', 'Khi còn ít người phía trước', value: prefs.nearTurn, onChanged: prefs.setNearTurn),
            _Switch(
              'Cận lâm sàng và kết quả',
              'Chỉ định mới, kết luận, tệp kết quả',
              value: prefs.results,
              onChanged: prefs.setResults,
            ),
            _Switch(
              'Nhắc lịch hẹn và tái khám',
              'Nhắc giờ có mặt và ngày tái khám',
              value: prefs.reminders,
              onChanged: prefs.setReminders,
            ),
          ]),
          const GroupLabel('Cách báo', top: 20),
          _SwitchCard([
            _Switch('Âm thanh', null, value: prefs.sound, onChanged: prefs.setSound),
            _Switch('Rung', null, value: prefs.vibrate, onChanged: prefs.setVibrate),
          ]),
          const SizedBox(height: 12),
          const Text(
            'Loại thông báo áp dụng cho thông báo hiện trong ứng dụng. Âm thanh và rung áp dụng khi đến lượt bạn.',
            style: TextStyle(fontSize: 12.5, height: 1.5, color: AppColors.textSecondary),
          ),
        ],
      ),
    );
  }
}

class _Switch {
  const _Switch(this.title, this.subtitle, {required this.value, required this.onChanged});

  final String title;
  final String? subtitle;
  final bool value;

  /// null = khoá công tắc.
  final ValueChanged<bool>? onChanged;
}

/// Nhóm dòng có công tắc trong một thẻ.
class _SwitchCard extends StatelessWidget {
  const _SwitchCard(this.items);

  final List<_Switch> items;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) const Divider(height: 1, indent: 14, endIndent: 14, color: AppColors.border),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 8, 8, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          items[i].title,
                          style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.text),
                        ),
                        if (items[i].subtitle != null)
                          Text(
                            items[i].subtitle!,
                            style: const TextStyle(fontSize: 12.5, height: 1.4, color: AppColors.textSecondary),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Switch(
                    value: items[i].value,
                    onChanged: items[i].onChanged,
                    activeTrackColor: AppColors.primary,
                    activeColor: Colors.white,
                    materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
