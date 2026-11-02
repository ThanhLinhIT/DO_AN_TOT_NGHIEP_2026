import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile_app/core/network/api_client.dart';
import 'package:mobile_app/core/network/api_exception.dart';
import 'package:mobile_app/core/storage/offline_cache.dart';
import 'package:mobile_app/core/storage/token_storage.dart';
import 'package:mobile_app/features/visits/data/visit_repository.dart';

/// Bộ nhớ đệm giả trong RAM (bản thật ghi vào thư mục riêng của app).
class _MemoryCache extends OfflineCache {
  final store = <String, List<int>>{};

  @override
  Future<Uint8List?> readBytes(String key) async => store[key] == null ? null : Uint8List.fromList(store[key]!);

  @override
  Future<void> writeBytes(String key, List<int> bytes) async => store[key] = bytes;

  @override
  Future<void> clear() async => store.clear();
}

class _NoToken extends TokenStorage {
  @override
  Future<String?> read() async => null;
}

void main() {
  var online = true;
  var fileRequests = 0;
  late _MemoryCache cache;
  late VisitRepository repo;

  setUp(() {
    online = true;
    fileRequests = 0;
    cache = _MemoryCache();
    final client = MockClient((req) async {
      if (!online) throw http.ClientException('offline');
      if (req.url.path == '/api/files/7') {
        fileRequests++;
        return http.Response(
          jsonEncode({'id': 7, 'fileName': 'kq.pdf', 'contentType': 'application/pdf', 'base64': base64Encode(utf8.encode('%PDF-1.4'))}),
          200,
        );
      }
      if (req.url.path == '/api/patient/visits') return http.Response('[]', 200);
      return http.Response('{"code":"NOT_FOUND","message":"Not found"}', 404);
    });
    repo = VisitRepository(api: ApiClient(tokenStorage: _NoToken(), httpClient: client, baseUrl: 'http://api'), cache: cache);
  });

  test('file CLS chỉ tải một lần, lần sau mở được khi mất mạng', () async {
    expect(utf8.decode(await repo.fileBytes(7)), '%PDF-1.4');
    online = false;
    expect(utf8.decode(await repo.fileBytes(7)), '%PDF-1.4');
    expect(fileRequests, 1);
  });

  test('mất mạng thì dùng lịch sử đã lưu; chưa từng lưu thì báo lỗi mạng', () async {
    online = false;
    await expectLater(repo.history(), throwsA(isA<ApiException>().having((e) => e.isOffline, 'isOffline', true)));

    online = true;
    await repo.history();
    online = false;
    expect(await repo.history(), isEmpty);
  });

  test('lỗi do máy chủ trả về (không phải mất mạng) thì không dùng bản lưu', () async {
    await expectLater(repo.detail(99), throwsA(isA<ApiException>().having((e) => e.statusCode, 'statusCode', 404)));
  });
}
