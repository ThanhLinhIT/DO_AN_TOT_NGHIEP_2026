import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../notifications/data/notification_prefs.dart';
import '../models/visit_models.dart';

/// "Đến lượt bạn": phủ toàn màn hình khi bác sĩ gọi số, kèm rung và âm báo của hệ thống
/// (theo công tắc Âm thanh / Rung ở Cài đặt thông báo).
/// Hai nút đều chỉ đóng màn này (bệnh nhân đang ở tab Hành trình); không gửi gì lên máy chủ.
class YourTurnScreen extends StatefulWidget {
  const YourTurnScreen({super.key, required this.visit});

  final CurrentVisit visit;

  @override
  State<YourTurnScreen> createState() => _YourTurnScreenState();
}

class _YourTurnScreenState extends State<YourTurnScreen> {
  @override
  void initState() {
    super.initState();
    final prefs = context.read<NotificationPrefs>();
    if (prefs.vibrate) HapticFeedback.heavyImpact();
    if (prefs.sound) SystemSound.play(SystemSoundType.alert);
  }

  @override
  Widget build(BuildContext context) {
    final v = widget.visit;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        body: DecoratedBox(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0xFF2A86EC), AppColors.primary, AppColors.primaryDeep],
            ),
          ),
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(24, 16, 24, 16),
              child: Column(
                children: [
                  const Spacer(),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Text(
                      '${v.specialtyName} · Hôm nay',
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Colors.white),
                    ),
                  ),
                  const SizedBox(height: 18),
                  const Text(
                    'Đến lượt bạn',
                    style: TextStyle(
                      fontSize: 30,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.5,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 20),
                  Container(
                    width: 210,
                    padding: const EdgeInsets.symmetric(vertical: 18),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(24),
                      boxShadow: const [BoxShadow(color: Color(0x40082860), blurRadius: 30, offset: Offset(0, 14))],
                    ),
                    child: Column(
                      children: [
                        const Text('Số của bạn', style: TextStyle(fontSize: 13.5, color: AppColors.textSecondary)),
                        Text(
                          Fmt.queueNo(v.queueNumber),
                          style: const TextStyle(
                            fontSize: 76,
                            height: 1.1,
                            fontWeight: FontWeight.w800,
                            letterSpacing: -3,
                            color: AppColors.primary,
                            fontFeatures: [FontFeature.tabularFigures()],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 22),
                  Text(
                    v.room == null ? 'Mời vào phòng khám' : 'Mời vào ${v.room}',
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: Colors.white),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'BS. ${v.doctorName}',
                    style: TextStyle(fontSize: 14.5, color: Colors.white.withValues(alpha: 0.92)),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    'Nếu bạn không có mặt, bác sĩ sẽ gọi người tiếp theo. '
                    'Vắng ${v.absentLimit} lần trong buổi sẽ bị bỏ lượt.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 13, height: 1.5, color: Colors.white.withValues(alpha: 0.9)),
                  ),
                  const Spacer(),
                  SizedBox(
                    width: double.infinity,
                    height: 50,
                    child: FilledButton(
                      onPressed: () => Navigator.of(context).pop(),
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: AppColors.primary,
                        textStyle: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700),
                      ),
                      child: const Text('Tôi đang đến'),
                    ),
                  ),
                  const SizedBox(height: 4),
                  TextButton(
                    onPressed: () => Navigator.of(context).pop(),
                    style: TextButton.styleFrom(foregroundColor: Colors.white, minimumSize: const Size(200, 46)),
                    child: const Text(
                      'Xem hành trình khám',
                      style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
