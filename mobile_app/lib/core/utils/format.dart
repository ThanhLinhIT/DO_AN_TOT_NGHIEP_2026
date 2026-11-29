/// Định dạng ngày giờ và nhãn tiếng Việt cho các giá trị enum từ API.
class Fmt {
  Fmt._();

  static String _pad(int n) => n.toString().padLeft(2, '0');

  static const _weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

  /// 12/10/2026
  static String date(DateTime d) => '${_pad(d.day)}/${_pad(d.month)}/${d.year}';

  /// 12/10
  static String dayMonth(DateTime d) => '${_pad(d.day)}/${_pad(d.month)}';

  /// 08:30
  static String time(DateTime d) => '${_pad(d.hour)}:${_pad(d.minute)}';

  /// 08:30 · 12/10/2026
  static String dateTime(DateTime d) => '${time(d)} · ${date(d)}';

  /// Thứ 2
  static String weekday(DateTime d) => _weekdays[d.weekday - 1];

  /// Thứ 2, 12/10/2026
  static String fullDate(DateTime d) => '${weekday(d)}, ${date(d)}';

  static bool sameDay(DateTime a, DateTime b) => a.year == b.year && a.month == b.month && a.day == b.day;

  /// "Hôm nay", "Ngày mai" hoặc thứ trong tuần.
  static String relativeDay(DateTime d) {
    final today = DateTime.now();
    if (sameDay(d, today)) return 'Hôm nay';
    if (sameDay(d, today.add(const Duration(days: 1)))) return 'Ngày mai';
    return weekday(d);
  }

  /// "vừa xong", "5 phút trước", "3 giờ trước", hoặc ngày.
  static String ago(DateTime d) {
    final diff = DateTime.now().difference(d);
    if (diff.inMinutes < 1) return 'vừa xong';
    if (diff.inMinutes < 60) return '${diff.inMinutes} phút trước';
    if (diff.inHours < 24) return '${diff.inHours} giờ trước';
    if (diff.inDays < 7) return '${diff.inDays} ngày trước';
    return date(d);
  }

  /// yyyy-MM-dd cho tham số query của API.
  static String apiDate(DateTime d) => '${d.year}-${_pad(d.month)}-${_pad(d.day)}';

  /// Số thứ tự tối thiểu 2 chữ số, thống nhất với web và thông báo của máy chủ: 7 → 07, 120 → 120, 502 → 502.
  static String queueNo(int n) => n.toString().padLeft(2, '0');

  static String fileSize(int bytes) {
    if (bytes < 1024) return '$bytes B';
    if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(0)} KB';
    return '${(bytes / 1024 / 1024).toStringAsFixed(1)} MB';
  }
}
