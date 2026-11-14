# TL Health - Y Tế Số — ứng dụng bệnh nhân

Ứng dụng Flutter cho bệnh nhân: đặt lịch khám, nhận mã QR, theo dõi hàng đợi thời gian thực, xem kết quả khám, đơn thuốc và tệp cận lâm sàng. Phiên bản hiện tại **1.2.1** (Android và bản web PWA). Tổng quan toàn hệ thống xem [README gốc](../README.md).

## Chạy

Yêu cầu Flutter 3.29.3 (Dart 3.7) và backend đang chạy ở cổng 5088.

```bash
flutter pub get
flutter run                     # máy ảo Android, API mặc định http://10.0.2.2:5088
flutter run -d chrome           # bản web, API mặc định http://localhost:5088
flutter run --dart-define=API_BASE_URL=http://192.168.1.10:5088   # điện thoại thật cùng mạng LAN
```

Tài khoản mẫu: `0912345678` / `123456`.

## Kiểm thử và build

```bash
flutter analyze
flutter test                    # 24 ca
flutter build apk --release --dart-define=API_BASE_URL=https://api.<tên miền>
```

Khi tăng phiên bản, sửa đồng thời `version` trong `pubspec.yaml` và `AppConfig.appVersion` (`lib/core/config/app_config.dart`); `test/core/app_config_test.dart` báo lỗi nếu lệch. Bản phát hành APK do workflow `release-apk.yml` build khi đẩy tag `v*`.

## Cấu hình thông báo đẩy (Firebase)

Các tệp cấu hình Firebase không được commit. Thiếu chúng ứng dụng vẫn chạy, chỉ tắt thông báo đẩy (vẫn cập nhật qua SignalR khi ứng dụng đang mở).

- Android: tải `google-services.json` từ Firebase Console, đặt vào `android/app/` (ứng dụng `vn.clinic.mobile_app`).
- Web: chép `firebase.example.json` → `firebase.local.json` và `web/firebase-config.example.js` → `web/firebase-config.js`, điền cấu hình Web app và khóa VAPID, rồi chạy:

```bash
flutter run -d chrome --dart-define-from-file=firebase.local.json
```

## Chức năng

| Tab | Nội dung |
|---|---|
| Trang chủ | Thẻ "Hàng đợi hôm nay" (số của tôi, số đang gọi, số người phía trước, giờ dự kiến), lối tắt, liên hệ hỗ trợ |
| Lịch hẹn | Danh sách lịch, mã QR, giờ nên có mặt, tiến độ hàng đợi trước khi đến, hủy lịch |
| Đặt khám (nút giữa) | 3 bước: chuyên khoa (hoặc "chưa biết khám khoa nào" + triệu chứng) → ngày và buổi → xác nhận |
| Hành trình | Trạng thái lượt khám theo thời gian thực: chờ, sắp đến lượt, được gọi, cận lâm sàng, hoàn tất; kết quả và lịch sử khám |
| Tài khoản | Hồ sơ, đổi mật khẩu, hướng dẫn sử dụng, đăng xuất |

Lịch sử khám, kết quả và tệp CLS đã xem được lưu trong thư mục riêng của ứng dụng để xem khi mất mạng; dữ liệu này bị xóa khi đăng xuất (bản web không lưu).

## Cấu trúc mã nguồn

```
lib/
├── main.dart, app.dart      Khởi tạo, theme, điều hướng
├── core/
│   ├── config/              AppConfig: địa chỉ API, phiên bản, tên thương hiệu
│   ├── network/             ApiClient (JWT, thời gian chờ 15 s), ApiException (phân biệt mất mạng / lỗi máy chủ)
│   ├── realtime/            PatientHub (SignalR: VisitChanged, BookingQueueChanged, Notification)
│   ├── push/                PushService: FCM Android + Web Push
│   ├── storage/             TokenStorage (flutter_secure_storage), OfflineCache
│   ├── theme/, utils/       Màu, kiểu chữ; định dạng, validator
├── features/                auth, booking, appointments, visits, home, notifications, profile, account, shell
│   └── <tính năng>/         data/ (repository gọi API) · models/ (ánh xạ JSON) · ui/ (màn hình)
└── shared/                  Kiểu liệt kê và widget dùng chung
```

Tài liệu liên quan: [Thiết kế giao diện](../docs/03-giao-dien/thiet-ke-giao-dien.md) · [Thông báo đẩy FCM](../docs/02-ky-thuat/thong-bao-day-fcm.md) · [Hướng dẫn sử dụng](../docs/05-van-hanh/huong-dan-su-dung.md).
