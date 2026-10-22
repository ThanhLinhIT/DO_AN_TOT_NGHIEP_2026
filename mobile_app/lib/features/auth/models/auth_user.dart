/// Người dùng đang đăng nhập — ánh xạ `MeResponse` của backend.
class AuthUser {
  const AuthUser({
    required this.userId,
    required this.phone,
    required this.fullName,
    required this.role,
    this.patientId,
  });

  final int userId;
  final String phone;
  final String fullName;
  final String role; // "Patient" | "Doctor" | "Receptionist" | "Admin"
  final int? patientId;

  bool get isPatient => role == 'Patient' && patientId != null;

  factory AuthUser.fromJson(Map<String, dynamic> json) => AuthUser(
    userId: json['userId'] as int,
    phone: json['phone'] as String,
    fullName: (json['fullName'] as String?) ?? '',
    role: json['role'] as String,
    patientId: json['patientId'] as int?,
  );
}
