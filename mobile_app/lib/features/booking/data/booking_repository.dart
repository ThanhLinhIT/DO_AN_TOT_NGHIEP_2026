import '../../../core/network/api_client.dart';
import '../../../core/utils/format.dart';
import '../../../shared/models/enums.dart';
import '../models/booking_models.dart';

/// BN-03 / BN-04: đặt lịch, xem và hủy lịch hẹn — `/api/booking/*`.
class BookingRepository {
  BookingRepository({required ApiClient api}) : _api = api;

  final ApiClient _api;

  Future<List<Specialty>> specialties() async {
    final list = await _api.get('/api/booking/specialties') as List;
    return list.map((e) => Specialty.fromJson(e as Map<String, dynamic>)).toList();
  }

  /// [specialtyId] null = lịch chưa xác định khoa.
  Future<List<Slot>> availability(int? specialtyId, {DateTime? from, int days = 7}) async {
    final query = [
      if (specialtyId != null) 'specialtyId=$specialtyId',
      'days=$days',
      if (from != null) 'from=${Fmt.apiDate(from)}',
    ].join('&');
    final list = await _api.get('/api/booking/availability?$query') as List;
    return list.map((e) => Slot.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<Appointment> book({
    required int? specialtyId,
    required DateTime date,
    required Session session,
    String? symptomNote,
  }) async {
    final json = await _api.post(
      '/api/booking/appointments',
      body: {
        'specialtyId': specialtyId,
        'date': Fmt.apiDate(date),
        'session': session.apiValue,
        if (symptomNote != null) 'symptomNote': symptomNote,
      },
    );
    return Appointment.fromJson(json as Map<String, dynamic>);
  }

  Future<List<Appointment>> appointments() async {
    final list = await _api.get('/api/booking/appointments') as List;
    return list.map((e) => Appointment.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<Appointment> appointment(int id) async =>
      Appointment.fromJson(await _api.get('/api/booking/appointments/$id') as Map<String, dynamic>);

  /// Tiến độ hàng đợi đặt lịch (số đang gọi, người phía trước, giờ nên đến).
  Future<BookingProgress> progress(int id) async =>
      BookingProgress.fromJson(await _api.get('/api/booking/appointments/$id/progress') as Map<String, dynamic>);

  Future<Appointment> cancel(int id) async =>
      Appointment.fromJson(await _api.post('/api/booking/appointments/$id/cancel') as Map<String, dynamic>);
}
