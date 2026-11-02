import '../../../core/utils/format.dart';
import '../models/booking_models.dart';

/// Câu hiển thị giờ có mặt và quy tắc đến muộn — dùng chung cho phiếu hẹn, mã QR, Trang chủ, Lịch hẹn, Hành trình.
extension ArrivalText on Arrival {
  String get atText => 'Có mặt tại quầy lúc ${Fmt.time(at)}';

  /// Dòng phụ: số đầu buổi nhắc giờ quầy mở, còn lại nhắc mốc xếp theo giờ check-in.
  String get noteText =>
      beforeCounterOpens
          ? 'Quầy mở lúc ${Fmt.time(counterOpensAt!)} · đến sau ${Fmt.time(lateAfter)} sẽ xếp theo giờ check-in'
          : 'Đến sau ${Fmt.time(lateAfter)} sẽ xếp theo giờ check-in';

  bool get isLateNow => DateTime.now().isAfter(lateAfter);
}

/// Quy định đến muộn ghi ở phiếu hẹn, màn QR và Hướng dẫn.
const lateArrivalRule =
    'Đến đúng giờ có mặt để được khám theo số. Đến muộn vẫn được khám nhưng xếp theo giờ check-in; '
    'gần hết buổi quầy ngừng nhận người đến muộn.';
