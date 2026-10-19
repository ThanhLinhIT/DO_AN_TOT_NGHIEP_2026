import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../config/app_config.dart';
import '../storage/token_storage.dart';
import 'api_exception.dart';

/// Lớp gọi HTTP duy nhất của app: gắn token, encode/decode JSON, đổi mọi lỗi thành [ApiException].
/// Repository chỉ gọi get/post/put và nhận về JSON đã decode.
class ApiClient {
  ApiClient({required TokenStorage tokenStorage, http.Client? httpClient, String? baseUrl})
    : _tokenStorage = tokenStorage,
      _http = httpClient ?? http.Client(),
      _baseUrl = baseUrl ?? AppConfig.apiBaseUrl;

  final TokenStorage _tokenStorage;
  final http.Client _http;
  final String _baseUrl;

  /// Gọi khi server trả 401 cho request có token (hết hạn / tài khoản bị khóa) → app đưa về màn đăng nhập.
  VoidCallback? onUnauthorized;

  Future<dynamic> get(String path) => _send('GET', path);

  Future<dynamic> post(String path, {Object? body}) => _send('POST', path, body: body);

  Future<dynamic> put(String path, {Object? body}) => _send('PUT', path, body: body);

  Future<dynamic> delete(String path) => _send('DELETE', path);

  Future<dynamic> _send(String method, String path, {Object? body}) async {
    final uri = Uri.parse('$_baseUrl$path');
    final token = await _tokenStorage.read();
    final request =
        http.Request(method, uri)
          ..headers['Content-Type'] = 'application/json'
          ..headers['Accept'] = 'application/json';
    if (token != null) request.headers['Authorization'] = 'Bearer $token';
    if (body != null) request.body = jsonEncode(body);

    final http.Response res;
    try {
      res = await http.Response.fromStream(await _http.send(request).timeout(AppConfig.requestTimeout));
    } on TimeoutException {
      throw ApiException.timeout;
    } on http.ClientException catch (e) {
      debugPrint('[api] $method $path → network error: $e');
      throw ApiException.network;
    }

    debugPrint('[api] $method $path → ${res.statusCode}');
    final data = res.body.isEmpty ? null : jsonDecode(utf8.decode(res.bodyBytes));
    if (res.statusCode >= 200 && res.statusCode < 300) return data;
    if (res.statusCode == 401 && token != null) onUnauthorized?.call();
    throw _toException(res.statusCode, data);
  }

  ApiException _toException(int status, dynamic data) {
    if (data is Map && data['message'] is String) {
      return ApiException(code: '${data['code'] ?? 'ERROR'}', message: data['message'] as String, statusCode: status);
    }
    final message = switch (status) {
      401 => 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.',
      403 => 'Bạn không có quyền thực hiện thao tác này.',
      _ => 'Có lỗi xảy ra (mã $status). Vui lòng thử lại.',
    };
    return ApiException(code: 'HTTP_$status', message: message, statusCode: status);
  }
}
