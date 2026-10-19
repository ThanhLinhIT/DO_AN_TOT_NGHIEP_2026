# mobile_app

Ứng dụng bệnh nhân: đặt lịch khám và theo dõi hàng đợi

## Getting Started

This project is a starting point for a Flutter application.

A few resources to get you started if this is your first Flutter project:

- [Lab: Write your first Flutter app](https://docs.flutter.dev/get-started/codelab)
- [Cookbook: Useful Flutter samples](https://docs.flutter.dev/cookbook)

For help getting started with Flutter development, view the
[online documentation](https://docs.flutter.dev/), which offers tutorials,
samples, guidance on mobile development, and a full API reference.

## Cấu hình thông báo đẩy (Firebase)

Các file cấu hình Firebase không được commit. Thiếu chúng app vẫn chạy, chỉ tắt thông báo đẩy (vẫn có SignalR).

- Android: tải `google-services.json` từ Firebase Console, đặt vào `android/app/`.
- Web: chép `firebase.example.json` → `firebase.local.json` và `web/firebase-config.example.js` → `web/firebase-config.js`, điền cấu hình Web app + khoá VAPID, rồi chạy:

```
flutter run -d chrome --dart-define-from-file=firebase.local.json
```
