import '../../../core/network/api_client.dart';
import '../models/visit_models.dart';

/// BN-05 hành trình khám + lịch sử khám — `/api/patient/visits*`, `/api/files/{id}`.
class VisitRepository {
  VisitRepository({required ApiClient api}) : _api = api;

  final ApiClient _api;

  /// Lượt khám hôm nay; null khi chưa check-in (API trả 204).
  Future<CurrentVisit?> current() async {
    final json = await _api.get('/api/patient/visits/current');
    return json == null ? null : CurrentVisit.fromJson(json as Map<String, dynamic>);
  }

  /// Bệnh nhân báo đã làm xong cận lâm sàng → quay lại hàng đợi của bác sĩ.
  Future<CurrentVisit> clsReturned(int visitId) async =>
      CurrentVisit.fromJson(await _api.post('/api/patient/visits/$visitId/cls-returned') as Map<String, dynamic>);

  Future<List<VisitHistoryItem>> history() async {
    final list = await _api.get('/api/patient/visits') as List;
    return list.map((e) => VisitHistoryItem.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<VisitDetail> detail(int id) async =>
      VisitDetail.fromJson(await _api.get('/api/patient/visits/$id') as Map<String, dynamic>);

  Future<ClsFileContent> file(int id) async =>
      ClsFileContent.fromJson(await _api.get('/api/files/$id') as Map<String, dynamic>);
}
