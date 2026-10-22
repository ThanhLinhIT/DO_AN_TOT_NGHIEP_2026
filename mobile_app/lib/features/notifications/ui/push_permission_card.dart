import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/push/push_service.dart';
import '../../../core/theme/app_colors.dart';
import '../../../shared/widgets/ui_kit.dart';

/// Thẻ mời bật thông báo đẩy. Chỉ hiện khi người dùng cần làm gì đó:
/// chưa cho phép (nút "Bật thông báo"), đã chặn (Android: nút mở Cài đặt; web: hướng dẫn mở lại trong trình duyệt).
/// Trên web trình duyệt chỉ cho hỏi quyền khi người dùng bấm, nên không tự hỏi như Android.
/// Bật lại trong Cài đặt rồi quay về app → PushService.refresh() đọc lại quyền, thẻ tự ẩn.
class PushPermissionCard extends StatefulWidget {
  const PushPermissionCard({super.key, this.bottomGap = 14});

  final double bottomGap;

  @override
  State<PushPermissionCard> createState() => _PushPermissionCardState();
}

class _PushPermissionCardState extends State<PushPermissionCard> {
  bool _busy = false;

  Future<void> _enable(PushService push) async {
    setState(() => _busy = true);
    await push.enable();
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final push = context.watch<PushService>();
    final Widget? content = switch (push.permission) {
      PushPermission.notDetermined => AppCard(
        child: Row(
          children: [
            const IconTile(icon: Icons.notifications_active_outlined, color: AppColors.primary, size: 40),
            const SizedBox(width: 12),
            const Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Bật thông báo',
                    style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.text),
                  ),
                  SizedBox(height: 2),
                  Text(
                    'Nhận báo khi sắp đến lượt, được gọi vào khám hoặc có kết quả — kể cả khi đã đóng ứng dụng.',
                    style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary, height: 1.4),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 10),
            AppButton(
              label: 'Bật',
              small: true,
              expand: false,
              loading: _busy,
              onPressed: () => _enable(push),
            ),
          ],
        ),
      ),
      PushPermission.denied => kIsWeb
          ? const NoteBox(
            'Trình duyệt đang chặn thông báo của trang này. Bấm biểu tượng ổ khoá cạnh thanh địa chỉ → '
            'Thông báo → Cho phép, rồi tải lại trang để không lỡ lượt gọi.',
            tone: NoteTone.warning,
            icon: Icons.notifications_off_outlined,
          )
          : Container(
            padding: const EdgeInsets.fromLTRB(13, 12, 13, 12),
            decoration: BoxDecoration(color: AppColors.warningTint, borderRadius: BorderRadius.circular(11)),
            child: Row(
              children: [
                const Icon(Icons.notifications_off_outlined, size: 18, color: AppColors.warning),
                const SizedBox(width: 9),
                const Expanded(
                  child: Text(
                    'Bạn đã tắt thông báo của ứng dụng nên sẽ không được báo khi sắp đến lượt hoặc được gọi vào khám.',
                    style: TextStyle(fontSize: 12.5, color: AppColors.warning, height: 1.45),
                  ),
                ),
                const SizedBox(width: 10),
                AppButton(
                  label: 'Bật lại',
                  small: true,
                  expand: false,
                  variant: BtnVariant.outline,
                  onPressed: push.openSettings,
                ),
              ],
            ),
          ),
      PushPermission.granted || PushPermission.unsupported => null,
    };
    if (content == null) return const SizedBox.shrink();
    return Padding(padding: EdgeInsets.only(bottom: widget.bottomGap), child: content);
  }
}
