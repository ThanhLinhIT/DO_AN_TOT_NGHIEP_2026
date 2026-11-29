import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/network/api_exception.dart';
import '../../core/theme/app_colors.dart';

// Bộ thành phần giao diện của app bệnh nhân (bám mẫu QLPhongKham/App Bệnh nhân v6 - Toàn bộ.html):
// nền trang trắng, header sáng, thẻ trắng bo 16 có viền + bóng nhẹ, nút bo tròn, nhãn trạng thái bo tròn có chấm.

/* ------------------------------------------------------------------ Header */

/// Phần đầu màn hình nền sáng. [big] = tiêu đề lớn dùng cho các tab; ngược lại là thanh tiêu đề có nút quay lại.
class PageHeader extends StatelessWidget {
  const PageHeader({
    super.key,
    this.title,
    this.subtitle,
    this.big = false,
    this.back = false,
    this.actions = const [],
    this.child,
  });

  final String? title;
  final String? subtitle;
  final bool big;
  final bool back;
  final List<Widget> actions;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    final top = MediaQuery.paddingOf(context).top;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark,
      child: Container(
        width: double.infinity,
        color: AppColors.page,
        padding: EdgeInsets.fromLTRB(back ? 12 : 18, top + 8, 14, 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (big && title != null)
              // Tiêu đề lớn của tab: chữ bên trái, nút thao tác cùng hàng bên phải.
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title!,
                            style: const TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -0.4,
                              color: AppColors.text,
                              height: 1.2,
                            ),
                          ),
                          if (subtitle != null) ...[
                            const SizedBox(height: 4),
                            Text(
                              subtitle!,
                              style: const TextStyle(fontSize: 13, color: AppColors.textMuted, height: 1.4),
                            ),
                          ],
                        ],
                      ),
                    ),
                    ...actions,
                  ],
                ),
              )
            else if (back || actions.isNotEmpty || title != null)
              Row(
                children: [
                  if (back) ...[
                    HeaderButton(
                      icon: Icons.chevron_left_rounded,
                      tooltip: 'Quay lại',
                      onTap: () => Navigator.of(context).maybePop(),
                    ),
                    const SizedBox(width: 10),
                  ],
                  Expanded(
                    child:
                        title == null
                            ? const SizedBox(height: 40)
                            : Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  title!,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 17,
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.text,
                                  ),
                                ),
                                if (subtitle != null)
                                  Text(
                                    subtitle!,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
                                  ),
                              ],
                            ),
                  ),
                  ...actions,
                ],
              ),
            if (child != null) child!,
          ],
        ),
      ),
    );
  }
}

/// Nút tròn trắng trên header (quay lại, thông báo...).
class HeaderButton extends StatelessWidget {
  const HeaderButton({super.key, required this.icon, required this.onTap, this.tooltip, this.badge = 0});

  final IconData icon;
  final VoidCallback onTap;
  final String? tooltip;
  final int badge;

  @override
  Widget build(BuildContext context) {
    final btn = Material(
      color: Colors.white,
      shape: const CircleBorder(side: BorderSide(color: AppColors.cardBorder)),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: SizedBox(
          width: 40,
          height: 40,
          child: Center(
            child: Badge(
              isLabelVisible: badge > 0,
              label: Text(badge > 99 ? '99+' : '$badge'),
              child: Icon(icon, color: AppColors.text, size: 22),
            ),
          ),
        ),
      ),
    );
    return tooltip == null ? btn : Tooltip(message: tooltip!, child: btn);
  }
}

/// Khung màn hình chuẩn: header cố định + nội dung cuộn (kéo xuống để tải lại) + vùng nút dưới đáy (tùy chọn).
class HeaderPage extends StatelessWidget {
  const HeaderPage({super.key, required this.header, required this.body, this.onRefresh, this.bottom});

  final Widget header;
  final Widget body;
  final Future<void> Function()? onRefresh;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.page,
      body: Column(
        children: [
          header,
          Expanded(child: onRefresh == null ? body : RefreshIndicator(onRefresh: onRefresh!, child: body)),
        ],
      ),
      bottomNavigationBar: bottom == null ? null : BottomBar(child: bottom!),
    );
  }
}

/// Vùng nút cố định dưới đáy màn hình.
class BottomBar extends StatelessWidget {
  const BottomBar({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: AppColors.border))),
      child: SafeArea(top: false, child: Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 12), child: child)),
    );
  }
}

/* ------------------------------------------------------------------ Nút */

enum BtnVariant { primary, light, outline, success, danger, dangerLight, dangerOutline, ghost }

class AppButton extends StatelessWidget {
  const AppButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.iconRight,
    this.variant = BtnVariant.primary,
    this.small = false,
    this.loading = false,
    this.expand = true,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final IconData? iconRight;
  final BtnVariant variant;
  final bool small;
  final bool loading;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final (bg, fg, side) = switch (variant) {
      BtnVariant.primary => (AppColors.primary, Colors.white, null),
      BtnVariant.light => (AppColors.primaryTint, AppColors.primary, null),
      BtnVariant.outline => (Colors.white, AppColors.primary, const BorderSide(color: AppColors.borderStrong)),
      BtnVariant.success => (AppColors.success, Colors.white, null),
      BtnVariant.danger => (AppColors.danger, Colors.white, null),
      BtnVariant.dangerLight => (AppColors.dangerTint, AppColors.danger, null),
      BtnVariant.dangerOutline => (Colors.white, AppColors.danger, const BorderSide(color: Color(0xFFF1C9CD))),
      BtnVariant.ghost => (Colors.transparent, AppColors.textSecondary, null),
    };
    final disabled = onPressed == null || loading;
    final h = small ? 42.0 : 50.0;
    return SizedBox(
      height: h,
      width: expand ? double.infinity : null,
      child: TextButton(
        onPressed: disabled ? null : onPressed,
        style: TextButton.styleFrom(
          backgroundColor: disabled && variant == BtnVariant.primary ? AppColors.primary.withValues(alpha: 0.35) : bg,
          foregroundColor: fg,
          disabledForegroundColor: variant == BtnVariant.primary ? Colors.white : fg.withValues(alpha: 0.5),
          padding: const EdgeInsets.symmetric(horizontal: 18),
          shape: StadiumBorder(side: side ?? BorderSide.none),
          textStyle: TextStyle(fontSize: small ? 13.5 : 15, fontWeight: FontWeight.w600),
        ),
        child:
            loading
                ? SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.4,
                    color: variant == BtnVariant.primary ? Colors.white : AppColors.primary,
                  ),
                )
                : Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (icon != null) ...[Icon(icon, size: small ? 18 : 20), const SizedBox(width: 8)],
                    Flexible(child: Text(label, overflow: TextOverflow.ellipsis)),
                    if (iconRight != null) ...[const SizedBox(width: 8), Icon(iconRight, size: small ? 18 : 20)],
                  ],
                ),
      ),
    );
  }
}

/* ------------------------------------------------------------------ Thẻ, nhãn */

/// Thẻ trắng bo 16, viền mảnh + bóng nhẹ để tách khỏi nền trang trắng. Thẻ có [color] riêng thì không viền, không bóng.
/// [borderColor] để nhấn trạng thái (cảnh báo, đang chọn...).
class AppCard extends StatelessWidget {
  const AppCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(14),
    this.onTap,
    this.color,
    this.borderColor,
    this.outlined = false,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? color;
  final Color? borderColor;

  /// Giữ để tương thích: mọi thẻ trắng giờ đều có viền + bóng nên tham số này không còn tác dụng.
  final bool outlined;

  @override
  Widget build(BuildContext context) {
    final plain = color == null || color == Colors.white;
    final side =
        borderColor != null
            ? BorderSide(color: borderColor!, width: 1.2)
            : plain
            ? const BorderSide(color: AppColors.cardBorder)
            : BorderSide.none;
    final card = Material(
      color: color ?? Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: side),
      clipBehavior: Clip.antiAlias,
      child: InkWell(onTap: onTap, child: Padding(padding: padding, child: child)),
    );
    if (!plain) return card;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        boxShadow: const [BoxShadow(color: Color(0x0D102A54), blurRadius: 5, offset: Offset(0, 1.5))],
      ),
      child: card,
    );
  }
}

/// Nhãn trạng thái bo tròn, nền nhạt cùng tông, có chấm tròn.
class StatusChip extends StatelessWidget {
  const StatusChip({super.key, required this.label, required this.color, this.dot = true, this.icon});

  final String label;
  final Color color;
  final bool dot;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(99)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 12, color: color),
            const SizedBox(width: 4),
          ] else if (dot) ...[
            Container(width: 6, height: 6, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
            const SizedBox(width: 5),
          ],
          Text(label, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: color)),
        ],
      ),
    );
  }
}

/// Ô vuông bo góc nền nhạt chứa icon màu.
class IconTile extends StatelessWidget {
  const IconTile({super.key, required this.icon, required this.color, this.size = 40, this.solid = false});

  final IconData icon;
  final Color color;
  final double size;
  final bool solid;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: solid ? color : color.withValues(alpha: 0.09),
        borderRadius: BorderRadius.circular(size * 0.3),
      ),
      child: Icon(icon, size: size * 0.5, color: solid ? Colors.white : color),
    );
  }
}

/// Ô ngày nền xanh nhạt: thứ / ngày / tháng (lịch hẹn).
class DateBlock extends StatelessWidget {
  const DateBlock({super.key, required this.date, this.width = 54});

  final DateTime date;
  final double width;

  static const _days = ['THỨ 2', 'THỨ 3', 'THỨ 4', 'THỨ 5', 'THỨ 6', 'THỨ 7', 'CN'];

  @override
  Widget build(BuildContext context) {
    const small = TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: AppColors.primary);
    return Container(
      width: width,
      padding: const EdgeInsets.symmetric(vertical: 7),
      decoration: BoxDecoration(color: AppColors.primaryTint, borderRadius: BorderRadius.circular(12)),
      child: Column(
        children: [
          Text(_days[date.weekday - 1], style: small),
          Text(
            '${date.day}',
            style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800, height: 1.15, color: AppColors.primary),
          ),
          Text('Th${date.month}', style: small),
        ],
      ),
    );
  }
}

/// Ảnh đại diện chữ cái (chữ cái đầu của tên gọi — từ cuối trong họ tên Việt).
class Avatar extends StatelessWidget {
  const Avatar({super.key, required this.name, this.size = 40, this.onDark = false});

  final String name;
  final double size;
  final bool onDark;

  static String initial(String name) {
    final parts = name.trim().split(RegExp(r'\s+'));
    return parts.isEmpty || parts.last.isEmpty ? '?' : parts.last.characters.first.toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: onDark ? Colors.white.withValues(alpha: 0.16) : AppColors.primaryTint,
      ),
      child: Text(
        initial(name),
        style: TextStyle(
          fontSize: size * 0.42,
          fontWeight: FontWeight.w700,
          color: onDark ? Colors.white : AppColors.primary,
        ),
      ),
    );
  }
}

/// Tiêu đề nhóm nội dung (đậm, cỡ 15.5) và liên kết bên phải.
class SectionHeader extends StatelessWidget {
  const SectionHeader(this.title, {super.key, this.action, this.onAction, this.top = 20});

  final String title;
  final String? action;
  final VoidCallback? onAction;
  final double top;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(2, top, 2, 10),
      child: Row(
        children: [
          Expanded(
            child: Text(
              title,
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: AppColors.text),
            ),
          ),
          if (action != null)
            InkWell(
              onTap: onAction,
              child: Text(
                action!,
                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: AppColors.primary),
              ),
            ),
        ],
      ),
    );
  }
}

/// Danh sách "nhãn — giá trị" có kẻ dòng (thông tin lịch hẹn, xác nhận đặt lịch...).
class KeyValueList extends StatelessWidget {
  const KeyValueList(this.rows, {super.key, this.dense = false});

  final List<(String, String)> rows;
  final bool dense;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        for (var i = 0; i < rows.length; i++)
          Container(
            padding: EdgeInsets.symmetric(vertical: dense ? 7 : 10),
            decoration: BoxDecoration(
              border: i < rows.length - 1 ? const Border(bottom: BorderSide(color: AppColors.border)) : null,
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(rows[i].$1, style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary)),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    rows[i].$2,
                    textAlign: TextAlign.right,
                    style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.text),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

enum NoteTone { info, warning, danger, success, neutral }

/// Hộp ghi chú có icon: hướng dẫn, cảnh báo, xác nhận.
class NoteBox extends StatelessWidget {
  const NoteBox(this.text, {super.key, this.tone = NoteTone.neutral, this.icon, this.rich});

  final String text;
  final NoteTone tone;
  final IconData? icon;
  final InlineSpan? rich;

  @override
  Widget build(BuildContext context) {
    final (bg, fg, border, defIcon) = switch (tone) {
      NoteTone.info => (AppColors.primaryTint, AppColors.primaryDark, null, Icons.info_outline),
      NoteTone.warning => (AppColors.warningTint, AppColors.warning, null, Icons.schedule),
      NoteTone.danger => (AppColors.dangerTint, AppColors.danger, null, Icons.warning_amber_rounded),
      NoteTone.success => (AppColors.successTint, AppColors.success, null, Icons.check_circle_outline),
      NoteTone.neutral => (Colors.white, AppColors.textSecondary, AppColors.border, Icons.info_outline),
    };
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(13, 12, 13, 12),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
        border: border == null ? null : Border.all(color: border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(padding: const EdgeInsets.only(top: 1), child: Icon(icon ?? defIcon, size: 16, color: fg)),
          const SizedBox(width: 9),
          Expanded(
            child: Text.rich(rich ?? TextSpan(text: text), style: TextStyle(fontSize: 14, color: fg, height: 1.5)),
          ),
        ],
      ),
    );
  }
}

/// Dòng nhãn — giá trị (chữ trái xám, phải đậm) dùng trong thẻ chi tiết.
class InfoRow extends StatelessWidget {
  const InfoRow({super.key, required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => KeyValueList([(label, value)], dense: true);
}

/* ------------------------------------------------------------------ Trạng thái tải */

/// Khối giữa màn: icon tròn nhạt + tiêu đề + mô tả + nút hành động (trạng thái trống và lỗi).
class MessageView extends StatelessWidget {
  const MessageView({
    super.key,
    required this.icon,
    required this.title,
    this.message,
    this.actionLabel,
    this.actionIcon,
    this.onAction,
    this.secondaryLabel,
    this.onSecondary,
    this.tone = AppColors.primary,
  });

  final IconData icon;
  final String title;
  final String? message;
  final String? actionLabel;
  final IconData? actionIcon;
  final VoidCallback? onAction;
  final String? secondaryLabel;
  final VoidCallback? onSecondary;
  final Color tone;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 36),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(color: tone.withValues(alpha: 0.08), shape: BoxShape.circle),
            child: Icon(icon, size: 34, color: tone),
          ),
          const SizedBox(height: 18),
          Text(
            title,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: AppColors.text),
          ),
          if (message != null) ...[
            const SizedBox(height: 7),
            Text(
              message!,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary, height: 1.55),
            ),
          ],
          if (actionLabel != null) ...[
            const SizedBox(height: 22),
            AppButton(label: actionLabel!, icon: actionIcon, onPressed: onAction, expand: false),
            if (secondaryLabel != null) ...[
              const SizedBox(height: 4),
              TextButton(
                onPressed: onSecondary,
                child: Text(secondaryLabel!, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
              ),
            ],
          ],
        ],
      ),
    );
  }
}

/// Đang tải / lỗi (có nút thử lại) / có dữ liệu. Luôn trả về widget cuộn được để kéo-tải-lại hoạt động.
/// Đã có dữ liệu mà lần tải lại lỗi (mất mạng, máy chủ tắt) → giữ dữ liệu cũ, thêm dải cảnh báo phía trên.
class AsyncBody<T> extends StatelessWidget {
  const AsyncBody({super.key, required this.data, required this.error, required this.onRetry, required this.builder});

  final T? data;
  final Object? error;
  final VoidCallback onRetry;
  final Widget Function(T data) builder;

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d != null) {
      if (error == null) return builder(d);
      return Column(
        children: [_StaleBanner(message: errorText(error!), onRetry: onRetry), Expanded(child: builder(d))],
      );
    }
    if (error != null) {
      return ListView(
        children: [
          const SizedBox(height: 30),
          MessageView(
            icon: Icons.wifi_off_rounded,
            tone: AppColors.textSecondary,
            title: 'Không tải được dữ liệu',
            message: errorText(error!),
            actionLabel: 'Thử lại',
            actionIcon: Icons.refresh,
            onAction: onRetry,
          ),
        ],
      );
    }
    return const Center(child: CircularProgressIndicator());
  }
}

/// Dải báo "đang xem dữ liệu cũ" khi làm mới thất bại.
class _StaleBanner extends StatelessWidget {
  const _StaleBanner({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 4),
      padding: const EdgeInsets.fromLTRB(13, 8, 6, 8),
      decoration: BoxDecoration(color: AppColors.dangerTint, borderRadius: BorderRadius.circular(12)),
      child: Row(
        children: [
          const Icon(Icons.cloud_off_outlined, size: 18, color: AppColors.danger),
          const SizedBox(width: 9),
          Expanded(
            child: Text(
              'Đang hiện dữ liệu cũ. $message',
              style: const TextStyle(fontSize: 13.5, color: AppColors.danger, height: 1.4),
            ),
          ),
          TextButton(
            onPressed: onRetry,
            style: TextButton.styleFrom(foregroundColor: AppColors.danger, minimumSize: const Size(44, 44)),
            child: const Text('Thử lại', style: TextStyle(fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
  }
}

/// Danh sách cuộn chuẩn của các màn (lề 16, chừa đáy).
class PageList extends StatelessWidget {
  const PageList({super.key, required this.children, this.bottomPadding = 28});

  final List<Widget> children;
  final double bottomPadding;

  @override
  Widget build(BuildContext context) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.fromLTRB(16, 6, 16, bottomPadding),
      children: children,
    );
  }
}

/* ------------------------------------------------------------------ Hộp thoại, thông báo */

String errorText(Object e) => e is ApiException ? e.message : 'Có lỗi xảy ra, vui lòng thử lại.';

void showApiError(BuildContext context, Object e) => showToast(context, errorText(e), tone: NoteTone.danger);

void showInfo(BuildContext context, String msg) => showToast(context, msg);

/// Thông báo ngắn nổi phía dưới, nền tối, có icon theo loại.
void showToast(BuildContext context, String msg, {NoteTone tone = NoteTone.success}) {
  final (color, icon) = switch (tone) {
    NoteTone.danger => (AppColors.danger, Icons.close_rounded),
    NoteTone.warning => (const Color(0xFFE6B84D), Icons.priority_high_rounded),
    NoteTone.info || NoteTone.neutral => (AppColors.primary, Icons.info_outline),
    NoteTone.success => (AppColors.success, Icons.check_rounded),
  };
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        backgroundColor: const Color(0xF21C2028),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        content: Row(
          children: [
            CircleAvatar(radius: 11, backgroundColor: color, child: Icon(icon, size: 14, color: Colors.white)),
            const SizedBox(width: 10),
            Expanded(child: Text(msg, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500))),
          ],
        ),
      ),
    );
}

/// Bảng xác nhận trượt từ dưới lên. Trả về true khi người dùng bấm nút xác nhận.
Future<bool> showConfirmSheet(
  BuildContext context, {
  required String title,
  required String confirmLabel,
  String cancelLabel = 'Hủy',
  Widget? content,
  bool danger = false,
}) async {
  final ok = await showModalBottomSheet<bool>(
    context: context,
    backgroundColor: Colors.white,
    showDragHandle: true,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
    builder:
        (ctx) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(18, 0, 18, 16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: AppColors.text)),
                const SizedBox(height: 13),
                if (content != null) content,
                const SizedBox(height: 16),
                AppButton(
                  label: confirmLabel,
                  variant: danger ? BtnVariant.danger : BtnVariant.primary,
                  onPressed: () => Navigator.pop(ctx, true),
                ),
                const SizedBox(height: 6),
                AppButton(label: cancelLabel, variant: BtnVariant.ghost, onPressed: () => Navigator.pop(ctx, false)),
              ],
            ),
          ),
        ),
  );
  return ok == true;
}

/* ------------------------------------------------------------------ Chuyên khoa */

/// Icon và màu nhận diện theo tên chuyên khoa (API chưa có trường icon).
class SpecialtyStyle {
  const SpecialtyStyle(this.icon, this.color);

  final IconData icon;
  final Color color;

  static SpecialtyStyle of(String name) {
    final n = name.toLowerCase();
    if (n.startsWith('chưa xác định')) return const SpecialtyStyle(Icons.help_outline_rounded, Color(0xFF5B4BB7));
    if (n.contains('tim')) return const SpecialtyStyle(Icons.favorite_border_rounded, Color(0xFFB3455F));
    if (n.contains('nhi')) return const SpecialtyStyle(Icons.child_care_outlined, Color(0xFF2A9D78));
    if (n.contains('tai') || n.contains('họng')) return const SpecialtyStyle(Icons.hearing_outlined, Color(0xFF1B8AA6));
    if (n.contains('xương') || n.contains('khớp')) {
      return const SpecialtyStyle(Icons.accessibility_new_rounded, Color(0xFFC07A33));
    }
    if (n.startsWith('da ') || n.contains('da liễu')) {
      return const SpecialtyStyle(Icons.spa_outlined, Color(0xFF6B5BAF));
    }
    if (n.contains('thần kinh')) return const SpecialtyStyle(Icons.psychology_outlined, Color(0xFF4A6B8A));
    if (n.contains('mắt')) return const SpecialtyStyle(Icons.visibility_outlined, Color(0xFF0E7C96));
    if (n.contains('răng') || n.contains('nha')) {
      return const SpecialtyStyle(Icons.sentiment_satisfied_alt_outlined, Color(0xFF3A8AD6));
    }
    if (n.contains('sản') || n.contains('phụ')) {
      return const SpecialtyStyle(Icons.pregnant_woman_rounded, Color(0xFFC0508A));
    }
    if (n.contains('nội')) return const SpecialtyStyle(Icons.monitor_heart_outlined, Color(0xFF0F6C9E));
    return const SpecialtyStyle(Icons.medical_services_outlined, AppColors.primary);
  }
}

class SpecialtyIcon extends StatelessWidget {
  const SpecialtyIcon(this.name, {super.key, this.size = 40});

  final String name;
  final double size;

  @override
  Widget build(BuildContext context) {
    final s = SpecialtyStyle.of(name);
    return IconTile(icon: s.icon, color: s.color, size: size);
  }
}

/* ------------------------------------------------------------------ Thành phần dùng chung khác */

/// Một bước có số thứ tự trong vòng tròn xanh nhạt: tiêu đề đậm + mô tả.
class NumberedStep extends StatelessWidget {
  const NumberedStep({super.key, required this.index, required this.title, required this.text});

  final int index;
  final String title;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 26,
            height: 26,
            alignment: Alignment.center,
            decoration: const BoxDecoration(color: AppColors.primaryTint, shape: BoxShape.circle),
            child: Text(
              '$index',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.primary),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.text)),
                const SizedBox(height: 2),
                Text(text, style: const TextStyle(fontSize: 13, height: 1.45, color: AppColors.textSecondary)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Một dòng trong [MenuCard].
class MenuItem {
  const MenuItem({
    required this.icon,
    required this.title,
    this.subtitle,
    this.trailing,
    this.trailingWidget,
    this.onTap,
    this.color = AppColors.primary,
    this.chevron = true,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final String? trailing;
  final Widget? trailingWidget;
  final VoidCallback? onTap;
  final Color color;
  final bool chevron;
}

/// Nhóm dòng điều hướng trong một thẻ: icon, tiêu đề, mô tả (tùy chọn), phần đuôi (tùy chọn) và mũi tên.
class MenuCard extends StatelessWidget {
  const MenuCard(this.items, {super.key});

  final List<MenuItem> items;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) const Divider(height: 1, indent: 14, endIndent: 14, color: AppColors.border),
            _row(items[i]),
          ],
        ],
      ),
    );
  }

  Widget _row(MenuItem it) {
    return InkWell(
      onTap: it.onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Row(
          children: [
            IconTile(icon: it.icon, color: it.color, size: 38),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    it.title,
                    style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.text),
                  ),
                  if (it.subtitle != null)
                    Text(
                      it.subtitle!,
                      style: const TextStyle(fontSize: 12.5, height: 1.4, color: AppColors.textSecondary),
                    ),
                ],
              ),
            ),
            if (it.trailing != null) ...[
              const SizedBox(width: 8),
              Text(it.trailing!, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
            ],
            if (it.trailingWidget != null) ...[const SizedBox(width: 8), it.trailingWidget!],
            if (it.chevron) const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted, size: 22),
          ],
        ),
      ),
    );
  }
}

/// Nhãn nhóm chữ in hoa nhỏ (HÔM NAY, HỒ SƠ, THÁNG 11, 2026...).
class GroupLabel extends StatelessWidget {
  const GroupLabel(this.text, {super.key, this.top = 16});

  final String text;
  final double top;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(2, top, 2, 8),
      child: Text(
        text.toUpperCase(),
        style: const TextStyle(
          fontSize: 12.5,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.6,
          color: AppColors.textSecondary,
        ),
      ),
    );
  }
}
