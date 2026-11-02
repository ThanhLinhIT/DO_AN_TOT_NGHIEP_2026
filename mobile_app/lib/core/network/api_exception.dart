/// Lỗi trả về từ API. Backend luôn trả body dạng `{ "code": "...", "message": "..." }`,
/// [message] đã là tiếng Việt nên UI hiển thị thẳng.
class ApiException implements Exception {
  const ApiException({required this.code, required this.message, this.statusCode});

  final String code;
  final String message;
  final int? statusCode;

  bool get isUnauthorized => statusCode == 401;

  /// Không tới được máy chủ (mất mạng / quá thời gian) — khác với lỗi máy chủ trả về.
  bool get isOffline => code == network.code || code == timeout.code;

  static const network = ApiException(
    code: 'NETWORK',
    message: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
  );

  static const timeout = ApiException(code: 'TIMEOUT', message: 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.');

  @override
  String toString() => 'ApiException($statusCode, $code): $message';
}
