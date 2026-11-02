import 'dart:convert';
import 'dart:typed_data';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/storage/offline_cache.dart';
import '../models/visit_models.dart';

/// BN-05 hành trình khám + lịch sử khám — `/api/patient/visits*`, `/api/files/{id}`.
/// Lịch sử, kết quả khám và file CLS được lưu trên máy ([OfflineCache]) để xem lại khi mất mạng.
class VisitRepository {
  VisitRepository({required ApiClient api, required OfflineCache cache}) : _api = api, _cache = cache;

  final ApiClient _api;
  final OfflineCache _cache;

  /// Lượt khám hôm nay; null khi chưa check-in (API trả 204). Không lưu: trạng thái hàng đợi cũ dễ gây hiểu nhầm.
  Future<CurrentVisit?> current() async {
    final json = await _api.get('/api/patient/visits/current');
    return json == null ? null : CurrentVisit.fromJson(json as Map<String, dynamic>);
  }

  /// Bệnh nhân báo đã làm xong cận lâm sàng → quay lại hàng đợi của bác sĩ.
  Future<CurrentVisit> clsReturned(int visitId) async =>
      CurrentVisit.fromJson(await _api.post('/api/patient/visits/$visitId/cls-returned') as Map<String, dynamic>);

  Future<List<VisitHistoryItem>> history() async {
    final list = await _getOrCached('/api/patient/visits', 'visits.json') as List;
    return list.map((e) => VisitHistoryItem.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<VisitDetail> detail(int id) async =>
      VisitDetail.fromJson(await _getOrCached('/api/patient/visits/$id', 'visit_$id.json') as Map<String, dynamic>);

  /// Nội dung file CLS. Mỗi file (theo id) không bao giờ bị sửa nên lấy bản trên máy trước,
  /// chỉ tải từ máy chủ ở lần xem đầu tiên.
  Future<Uint8List> fileBytes(int id) async {
    final key = 'cls_file_$id';
    final cached = await _cache.readBytes(key);
    if (cached != null) return cached;

    final content = ClsFileContent.fromJson(await _api.get('/api/files/$id') as Map<String, dynamic>);
    final bytes = base64Decode(content.base64);
    await _cache.writeBytes(key, bytes);
    return bytes;
  }

  /// Gọi API rồi lưu bản mới; nếu mất mạng thì trả bản đã lưu lần trước (không có thì báo lỗi như cũ).
  Future<dynamic> _getOrCached(String path, String key) async {
    try {
      final json = await _api.get(path);
      await _cache.writeJson(key, json);
      return json;
    } on ApiException catch (e) {
      if (!e.isOffline) rethrow;
      return await _cache.readJson(key) ?? (throw e);
    }
  }
}
