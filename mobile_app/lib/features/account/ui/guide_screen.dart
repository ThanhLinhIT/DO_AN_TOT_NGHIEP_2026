import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../shared/widgets/ui_kit.dart';

/// Hướng dẫn sử dụng: quy trình khám qua ứng dụng và các câu hỏi thường gặp.
class GuideScreen extends StatelessWidget {
  const GuideScreen({super.key});

  static const _steps = [
    (
      Icons.event_available_outlined,
      'Đặt lịch khám',
      'Chọn chuyên khoa, ngày và buổi (sáng/chiều) còn chỗ. Bạn nhận ngay số thứ tự, giờ có mặt và mã QR. '
          'Mỗi chuyên khoa giữ được một lịch hẹn chưa check-in.',
    ),
    (
      Icons.qr_code_scanner_rounded,
      'Check-in tại quầy',
      'Số thứ tự cấp ngay khi đặt lịch. Có mặt tại quầy tiếp đón đúng giờ ghi trên phiếu hẹn, đưa mã QR để nhân viên '
          'quét và phân bác sĩ. Quầy nhận check-in từ giờ mở buổi; đến muộn vẫn được khám nhưng xếp theo giờ check-in.',
    ),
    (
      Icons.monitor_heart_outlined,
      'Theo dõi hàng đợi',
      'Tab Hành trình cho biết số đang khám, số người phía trước. Ứng dụng báo khi sắp đến lượt và khi bạn được gọi.',
    ),
    (
      Icons.biotech_outlined,
      'Làm cận lâm sàng (nếu có)',
      'Đến nơi thực hiện ghi trên ứng dụng và đưa mã QR ở tab Hành trình cho kỹ thuật viên quét. Khi đủ kết quả, '
          'bạn tự được xếp lại hàng đợi của bác sĩ để nghe kết luận.',
    ),
    (
      Icons.description_outlined,
      'Nhận kết quả',
      'Kết luận, lời dặn, đơn thuốc và kết quả cận lâm sàng lưu trong Lịch sử khám. Có hẹn tái khám thì đặt lịch ngay từ kết quả.',
    ),
  ];

  static const _faq = [
    (
      'Lỡ hẹn thì sao?',
      'Đến muộn vẫn được khám, xếp theo giờ check-in. Gần hết buổi quầy ngừng nhận người đến muộn; lịch không '
          'check-in trước khi buổi kết thúc sẽ chuyển sang Hết hạn. Bạn có thể đặt lại lịch khác.',
    ),
    (
      'Không biết nên khám khoa nào?',
      'Tìm khoa theo triệu chứng ở bước chọn chuyên khoa. Vẫn chưa rõ thì chọn "Chưa xác định khoa" và mô tả '
          'triệu chứng — nhân viên quầy tiếp nhận sẽ chọn khoa giúp bạn khi check-in.',
    ),
    (
      'Bị gọi mà không có mặt?',
      'Bác sĩ đánh dấu vắng mặt và lượt của bạn về cuối hàng đợi. Vắng quá số lần quy định trong buổi sẽ bị bỏ lượt.',
    ),
    (
      'Muốn hủy lịch hẹn?',
      'Vào tab Lịch hẹn, mở Chi tiết của lịch còn hiệu lực và bấm Hủy lịch hẹn. Chỉ hủy được trước khi check-in.',
    ),
    (
      'Quên mật khẩu?',
      'Mang CCCD đến quầy tiếp đón để được cấp lại mật khẩu, sau đó đổi mật khẩu trong mục Tài khoản.',
    ),
  ];

  @override
  Widget build(BuildContext context) {
    return HeaderPage(
      header: const PageHeader(title: 'Hướng dẫn sử dụng', back: true),
      body: PageList(
        children: [
          const SectionHeader('Quy trình khám qua ứng dụng', top: 0),
          AppCard(
            child: Column(
              children: [
                for (var i = 0; i < _steps.length; i++)
                  IntrinsicHeight(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Column(
                          children: [
                            IconTile(icon: _steps[i].$1, color: AppColors.primary, size: 40),
                            if (i < _steps.length - 1)
                              Expanded(
                                child: Container(
                                  width: 1.5,
                                  color: AppColors.border,
                                  margin: const EdgeInsets.symmetric(vertical: 4),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Padding(
                            padding: EdgeInsets.only(bottom: i < _steps.length - 1 ? 16 : 0, top: 2),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${i + 1}. ${_steps[i].$2}',
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.text,
                                  ),
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  _steps[i].$3,
                                  style: const TextStyle(fontSize: 13.5, color: AppColors.textSecondary, height: 1.5),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
          const SectionHeader('Câu hỏi thường gặp'),
          AppCard(
            padding: EdgeInsets.zero,
            child: Theme(
              data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
              child: Column(
                children: [
                  for (var i = 0; i < _faq.length; i++) ...[
                    if (i > 0) const Divider(height: 1, color: AppColors.border),
                    ExpansionTile(
                      tilePadding: const EdgeInsets.symmetric(horizontal: 15),
                      childrenPadding: const EdgeInsets.fromLTRB(15, 0, 15, 14),
                      expandedAlignment: Alignment.centerLeft,
                      iconColor: AppColors.primary,
                      title: Text(
                        _faq[i].$1,
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.text),
                      ),
                      children: [
                        Text(
                          _faq[i].$2,
                          style: const TextStyle(fontSize: 13, color: AppColors.textSecondary, height: 1.55),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
