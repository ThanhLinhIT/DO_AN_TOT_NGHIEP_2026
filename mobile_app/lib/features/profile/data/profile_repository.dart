import '../../../core/network/api_client.dart';
import '../models/patient_profile.dart';

/// Gọi API `/api/patient/profile` của bệnh nhân đang đăng nhập.
class ProfileRepository {
  ProfileRepository({required ApiClient api}) : _api = api;

  final ApiClient _api;

  Future<PatientProfile> getProfile() async {
    final json = await _api.get('/api/patient/profile') as Map<String, dynamic>;
    return PatientProfile.fromJson(json);
  }

  Future<PatientProfile> updateProfile(PatientProfile profile) async {
    final json = await _api.put('/api/patient/profile', body: profile.toSaveJson()) as Map<String, dynamic>;
    return PatientProfile.fromJson(json);
  }
}
