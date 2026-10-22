# TÀI LIỆU HƯỚNG DẪN THIẾT LẬP VÀ TÍCH HỢP THÔNG BÁO ĐẨY FIREBASE CLOUD MESSAGING

**Đề tài:** Xây dựng hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực cho phòng khám đa khoa

| Thông tin | Nội dung |
|---|---|
| Loại tài liệu | Tài liệu hướng dẫn thiết lập và tích hợp (Integration Guide) |
| Phiên bản | 1.1 (bổ sung bản web / PWA và iPhone) |
| Ngày cập nhật | 13/10/2026 |
| Phạm vi | Kênh thông báo đẩy FCM cho ứng dụng bệnh nhân (Android; bản web / PWA, kể cả iPhone) và Web API |
| Tài liệu liên quan | PRD v4.6 [1] mục 8, SRS v2.1 [2] mục 9.2; `01-kien-truc-backend.md`, `03-system-architecture.md`, `05-sequence-diagrams.md` |

## MỤC LỤC

1. [Giới thiệu](#1-giới-thiệu)
2. [Cơ sở lý thuyết về Firebase Cloud Messaging](#2-cơ-sở-lý-thuyết-về-firebase-cloud-messaging)
3. [Kiến trúc tích hợp trong hệ thống](#3-kiến-trúc-tích-hợp-trong-hệ-thống)
4. [Thiết lập dự án Firebase](#4-thiết-lập-dự-án-firebase)
5. [Tích hợp ứng dụng di động Flutter](#5-tích-hợp-ứng-dụng-di-động-flutter)
6. [Tích hợp Web API ASP.NET Core](#6-tích-hợp-web-api-aspnet-core)
7. [Tích hợp bản web (PWA) và iPhone](#7-tích-hợp-bản-web-pwa-và-iphone)
8. [Các luồng xử lý](#8-các-luồng-xử-lý)
9. [Đặc tả giao diện lập trình](#9-đặc-tả-giao-diện-lập-trình)
10. [Cấu hình, triển khai và bảo mật](#10-cấu-hình-triển-khai-và-bảo-mật)
11. [Kiểm thử](#11-kiểm-thử)
12. [Xử lý sự cố](#12-xử-lý-sự-cố)
13. [Hạn chế và hướng phát triển](#13-hạn-chế-và-hướng-phát-triển)
14. [Tài liệu tham khảo](#14-tài-liệu-tham-khảo)
- [Phụ lục A. Câu hỏi thường gặp](#phụ-lục-a-câu-hỏi-thường-gặp)
- [Phụ lục B. Danh mục tệp liên quan](#phụ-lục-b-danh-mục-tệp-liên-quan)

---

## 1. Giới thiệu

### 1.1. Mục đích

Tài liệu trình bày cách hệ thống gửi thông báo đẩy (push notification) tới bệnh nhân thông qua dịch vụ Firebase Cloud Messaging (FCM), trên ứng dụng Android và trên bản web của ứng dụng (kể cả iPhone khi thêm vào Màn hình chính): nguyên lý hoạt động, kiến trúc tích hợp, các bước thiết lập dự án Firebase, các bước tích hợp vào ứng dụng di động, bản web và Web API, cách kiểm thử và xử lý sự cố. Tài liệu đủ chi tiết để một người chưa tham gia dự án có thể thiết lập lại toàn bộ kênh thông báo đẩy từ đầu.

### 1.2. Bối cảnh và yêu cầu

PRD mục 8 [1] yêu cầu hệ thống thông báo cho bệnh nhân khi sắp đến lượt, được gọi vào phòng khám, vắng mặt, bị bỏ lượt, có chỉ định cận lâm sàng, có kết quả cận lâm sàng, hoàn tất khám, được chuyển bác sĩ và khi đến hạn tái khám. Trước khi tích hợp FCM, thông báo chỉ được truyền qua SignalR, tức là chỉ tới được khi ứng dụng đang mở và giữ kết nối WebSocket. Trong thực tế, bệnh nhân ngồi chờ thường tắt màn hình hoặc chuyển sang ứng dụng khác; hệ điều hành Android khi đó dừng ứng dụng và kết nối SignalR bị ngắt. FCM giải quyết trường hợp này: thông báo vẫn đến khi ứng dụng chạy nền hoặc đã bị tắt hẳn.

SRS mục 9.2 [2] quy định gửi thông báo là chức năng hỗ trợ: lỗi gửi thông báo không được làm hỏng nghiệp vụ chính (gọi số, hoàn tất khám...). Thiết kế trong tài liệu này tuân thủ ràng buộc đó.

Ngoài ứng dụng Android, cùng mã nguồn Flutter được biên dịch thành bản web. Bản web cho phép bệnh nhân dùng iPhone sử dụng hệ thống mà không cần cài ứng dụng iOS (việc phát hành ứng dụng iOS cần máy Mac và tài khoản Apple Developer). Mục 7 trình bày cách bản web nhận thông báo đẩy.

### 1.3. Thuật ngữ

**Bảng 1.1.** Thuật ngữ và từ viết tắt

| Thuật ngữ | Giải thích |
|---|---|
| FCM | Firebase Cloud Messaging — dịch vụ miễn phí của Google để gửi thông báo tới thiết bị Android, iOS và trình duyệt |
| Firebase project | Không gian quản lý tài nguyên Firebase; mỗi Firebase project tương ứng với một Google Cloud project |
| Registration token (token FCM) | Chuỗi định danh duy nhất cho một lần cài đặt ứng dụng trên một thiết bị, do FCM cấp; máy chủ dùng token này làm địa chỉ gửi |
| Service account | Tài khoản dịch vụ của Google Cloud đại diện cho máy chủ; khoá riêng (private key) của nó cho phép máy chủ gọi FCM HTTP v1 API |
| `google-services.json` | Tệp cấu hình phía ứng dụng Android, chứa mã dự án, mã ứng dụng và khoá API công khai của Firebase |
| Notification message | Thông điệp có phần `notification` (tiêu đề, nội dung); hệ điều hành tự hiển thị khi ứng dụng không ở tiền cảnh |
| Data message | Phần `data` (cặp khoá – giá trị) gửi kèm, ứng dụng đọc để xử lý nghiệp vụ, ví dụ mở đúng màn hình |
| Notification channel | Kênh thông báo của Android (từ Android 8.0), quy định mức ưu tiên, âm thanh; người dùng bật/tắt theo từng kênh |
| Tiền cảnh / nền / đã tắt | Ba trạng thái của ứng dụng: đang hiển thị (foreground), đã ẩn nhưng tiến trình còn sống (background), tiến trình đã bị dừng (terminated) |
| SignalR | Thư viện thời gian thực của ASP.NET Core, hệ thống dùng làm kênh thông báo khi ứng dụng đang mở |
| PWA | Progressive Web App — ứng dụng web có tệp `manifest.json` và service worker, cài được lên Màn hình chính và chạy như ứng dụng riêng |
| Service worker | Tệp JavaScript trình duyệt chạy nền, độc lập với trang; nhận sự kiện `push` và hiển thị thông báo khi trang đã đóng |
| VAPID | Voluntary Application Server Identification (RFC 8292) — cặp khoá xác minh máy chủ gửi Web Push; khoá công khai nhúng trong ứng dụng web |
| Nguồn gốc (origin) | Bộ ba giao thức – tên miền – cổng của trang web, ví dụ `http://localhost:3000` |

---

## 2. Cơ sở lý thuyết về Firebase Cloud Messaging

### 2.1. Nguyên lý hoạt động

FCM hoạt động theo mô hình trung gian: máy chủ ứng dụng không kết nối trực tiếp tới điện thoại mà gửi yêu cầu tới máy chủ FCM của Google, kèm token của thiết bị đích. Trên mỗi điện thoại Android có Google Play Services, hệ điều hành duy trì sẵn một kết nối thường trực, dùng chung cho mọi ứng dụng, tới máy chủ FCM. Khi có thông điệp, FCM đẩy xuống qua kết nối này; Google Play Services chuyển tiếp cho ứng dụng hoặc tự hiển thị lên khay thông báo. Nhờ dùng chung một kết nối, ứng dụng không phải tự giữ kết nối mạng khi chạy nền, tiết kiệm pin và không bị hệ điều hành chặn.

Quá trình gồm ba bên:

1. **Ứng dụng** đăng ký với FCM để nhận token, rồi gửi token đó lên máy chủ ứng dụng.
2. **Máy chủ ứng dụng** lưu token theo tài khoản người dùng; khi có sự kiện, gửi thông điệp tới FCM theo token, xác thực bằng khoá service account (OAuth 2.0).
3. **FCM** định tuyến thông điệp tới đúng thiết bị.

### 2.2. Hành vi theo trạng thái ứng dụng

**Bảng 2.1.** Cách thiết bị xử lý thông điệp có phần `notification`

| Trạng thái ứng dụng | Hiển thị trên khay hệ thống | Mã của ứng dụng được gọi |
|---|---|---|
| Tiền cảnh | Không | `FirebaseMessaging.onMessage` |
| Nền | Có (hệ điều hành tự hiển thị) | Khi chạm: `onMessageOpenedApp` |
| Đã tắt | Có (hệ điều hành tự hiển thị) | Khi chạm: `getInitialMessage()` lúc khởi động |
| Bị buộc dừng (Force stop trong Cài đặt) | Không — Android chặn mọi thông điệp tới ứng dụng ở trạng thái này cho tới khi người dùng mở lại | — |

### 2.3. Mức ưu tiên và kênh thông báo

Thông điệp mức ưu tiên cao (`priority: HIGH`) được giao ngay cả khi thiết bị ở chế độ tiết kiệm pin Doze; mức thường có thể bị trì hoãn. Thông báo gọi số cần đến tức thời nên hệ thống luôn dùng mức cao. Từ Android 8.0, thông báo phải thuộc một kênh; kênh có mức `IMPORTANCE_HIGH` sẽ bật lên đầu màn hình (heads-up) và phát âm thanh. Từ Android 13, ứng dụng phải xin quyền `POST_NOTIFICATIONS` lúc chạy thì mới được hiển thị thông báo.

---

## 3. Kiến trúc tích hợp trong hệ thống

### 3.1. Tổng quan

Hệ thống dùng đồng thời ba cơ chế cho mỗi thông báo: lưu vào bảng `Notifications` (lịch sử, xem lại được), phát qua SignalR (ứng dụng đang mở, độ trễ thấp) và gửi qua FCM (ứng dụng chạy nền hoặc đã tắt). Hình 3.1 thể hiện các thành phần tham gia.

<p align="center"><img src="diagrams/fcm-01-components.png" alt="Sơ đồ thành phần thông báo đẩy"></p>
<p align="center"><em>Hình 3.1. Các thành phần tham gia gửi thông báo đẩy</em></p>

**Bảng 3.1.** Trách nhiệm của các thành phần

| Thành phần | Vị trí | Trách nhiệm |
|---|---|---|
| `NotificationService` | `backend/.../Services/NotificationService.cs` | Điểm vào duy nhất để gửi thông báo: lưu CSDL, phát SignalR, xếp hàng FCM; đăng ký và gỡ token |
| `PushQueue` | `backend/.../Services/PushService.cs` | Hàng chờ trong bộ nhớ (`System.Threading.Channels`), sức chứa 1000, đầy thì bỏ phần tử cũ nhất |
| `PushDispatchJob` | `backend/.../Services/PushService.cs` | Dịch vụ nền (`BackgroundService`): đọc hàng chờ, tra token, gọi `IPushSender`, xoá token hỏng |
| `IPushSender` | `backend/.../Services/PushService.cs` | Trừu tượng hoá kênh gửi. `FcmPushSender` gửi qua FirebaseAdmin SDK; `NullPushSender` không gửi (khi chưa cấu hình) |
| `PatientController` | `backend/.../Controllers/PatientController.cs` | API `PUT/DELETE /api/patient/push-token` |
| `Patients.FcmToken` | Bảng `Patients`, `nvarchar(300)`, cho phép null | Lưu token của thiết bị bệnh nhân đang dùng |
| `PushService` (Flutter) | `mobile_app/lib/core/push/push_service.dart` | Khởi tạo Firebase, xin quyền, lấy và gửi token, nhận thông điệp, xử lý khi chạm thông báo |
| `PatientHub` (Flutter) | `mobile_app/lib/core/realtime/patient_hub.dart` | Hợp nhất thông báo từ SignalR và FCM, khử trùng theo mã thông báo |
| `MainShell` (Flutter) | `mobile_app/lib/features/shell/main_shell.dart` | Hiển thị dải thông báo trong ứng dụng, điều hướng tới màn hình liên quan |
| `MainActivity` (Android) | `mobile_app/android/app/src/main/kotlin/.../MainActivity.kt` | Tạo kênh thông báo `clinic_queue` mức cao |
| `firebase-messaging-sw.js` (web) | `mobile_app/web/firebase-messaging-sw.js` | Service worker: hiển thị thông báo khi trang đã đóng, xử lý chạm thông báo |
| `WebPushBridge` (web) | `mobile_app/lib/core/push/web_push_bridge*.dart` | Đọc tham số mở từ thông báo, nhận tin từ service worker, nhận biết iPhone chưa thêm vào Màn hình chính |
| `PushPermissionCard` | `mobile_app/lib/features/notifications/ui/push_permission_card.dart` | Thẻ "Bật thông báo" / hướng dẫn theo trạng thái quyền |

### 3.2. Các quyết định thiết kế

**Bảng 3.2.** Quyết định thiết kế và lý do

| STT | Quyết định | Phương án thay thế | Lý do lựa chọn |
|---|---|---|---|
| 1 | Giữ SignalR, bổ sung FCM làm kênh song song | Chỉ dùng FCM | SignalR có độ trễ thấp và cập nhật được cả màn hàng đợi; FCM chỉ cần cho trường hợp ứng dụng không mở. Bảng `Notifications` bảo đảm không mất thông báo dù cả hai kênh đẩy lỗi |
| 2 | Gửi FCM qua hàng chờ và dịch vụ nền | Gọi FCM trực tiếp trong request | Gọi FCM qua Internet mất hàng trăm mili giây; gọi trực tiếp làm chậm thao tác của bác sĩ. Lỗi FCM bị cô lập khỏi nghiệp vụ (SRS 9.2) |
| 3 | Mỗi bệnh nhân lưu một token (thiết bị dùng gần nhất) | Bảng nhiều token cho mỗi bệnh nhân | Bệnh nhân thường dùng một điện thoại; đơn giản hoá lược đồ (cột `FcmToken` đã có sẵn trong thiết kế CSDL) |
| 4 | Một token chỉ gắn với một tài khoản | Cho phép trùng | Khi hai người dùng chung một máy và đăng nhập lần lượt, người sau không nhận nhầm thông báo y tế của người trước |
| 5 | Gửi thông điệp có cả `notification` và `data` | Chỉ gửi `data` rồi tự hiển thị | Hệ điều hành tự hiển thị khi ứng dụng đã tắt mà không cần chạy mã Dart nền; phần `data` dùng để điều hướng khi chạm |
| 6 | Tự tắt FCM khi thiếu cấu hình | Dừng khởi động | Môi trường phát triển hoặc máy chấm không có khoá Firebase vẫn chạy được đầy đủ nghiệp vụ |
| 7 | Hỗ trợ iPhone bằng bản web (PWA) | Phát hành ứng dụng iOS native | Không cần máy Mac, tài khoản Apple Developer và quy trình duyệt App Store; FCM hỗ trợ Web Push trên Safari iOS 16.4+ |
| 8 | Trên web, chỉ xin quyền khi người dùng bấm nút | Tự hỏi lúc tải trang như Android | Trình duyệt chặn hoặc ẩn yêu cầu không gắn với thao tác người dùng; iOS bắt buộc |

---

## 4. Thiết lập dự án Firebase

Các bước dưới đây thực hiện trên Firebase Console bằng tài khoản Google của người quản trị dự án. Dự án hiện tại đã được thiết lập với mã `clinic-queue-6191e`; mục này dùng để thiết lập lại trên tài khoản khác hoặc giải thích quy trình.

### 4.1. Bước 1 — Tạo Firebase project

1. Truy cập `https://console.firebase.google.com` và đăng nhập.
2. Chọn **Create a new Firebase project**, nhập tên dự án (ví dụ `Clinic Queue`). Firebase sinh mã dự án duy nhất dạng `clinic-queue-xxxxx`.
3. Ở bước trợ lý AI, tắt **Enable Gemini in Firebase** (không sử dụng).
4. Ở bước Google Analytics, tắt **Enable Google Analytics for this project** (hệ thống không thu thập dữ liệu phân tích; FCM không phụ thuộc Analytics).
5. Chọn **Create project** và chờ thông báo *Your Firebase project is ready*.

Gói Spark (miễn phí) đủ cho FCM; không cần khai báo thanh toán.

### 4.2. Bước 2 — Đăng ký ứng dụng Android

1. Vào **Project settings → General → Your apps → Add app → Android**.
2. Nhập **Android package name** đúng bằng `applicationId` của ứng dụng: `vn.clinic.mobile_app` (khai báo trong `mobile_app/android/app/build.gradle.kts`). Hai giá trị không khớp thì ứng dụng không khởi tạo được Firebase.
3. Nhập **App nickname** tuỳ ý (ví dụ `App benh nhan`). Trường SHA-1 không bắt buộc với FCM.
4. Chọn **Register app**, sau đó **Download google-services.json**.

Tệp `google-services.json` chỉ chứa thông tin định danh công khai, không phải bí mật, có thể đưa vào kho mã nguồn.

### 4.3. Bước 3 — Tạo khoá service account cho máy chủ

1. Vào **Project settings → Service accounts → Firebase Admin SDK**.
2. Chọn **Generate new private key**, xác nhận **Generate key**. Trình duyệt tải về một tệp JSON có `"type": "service_account"`.

Tệp này là **bí mật**: ai có nó có thể gửi thông báo tới mọi thiết bị của dự án. Không đưa vào kho mã nguồn, không nhúng vào ứng dụng di động. Khi lộ khoá, xoá khoá cũ tại Google Cloud Console → IAM → Service accounts → Keys và tạo khoá mới.

### 4.4. Bước 4 — Kiểm tra Cloud Messaging API

Vào **Project settings → Cloud Messaging**, bảo đảm **Firebase Cloud Messaging API (V1)** ở trạng thái *Enabled* (mặc định bật với dự án mới). API cũ (Legacy, dùng Server key) đã bị Google ngừng hỗ trợ từ 2024 và không được sử dụng trong hệ thống.

---

## 5. Tích hợp ứng dụng di động Flutter

### 5.1. Bước 1 — Đặt tệp cấu hình

Chép `google-services.json` vào `mobile_app/android/app/google-services.json`.

### 5.2. Bước 2 — Thêm thư viện

```sh
cd mobile_app
flutter pub add firebase_core firebase_messaging
```

**Bảng 5.1.** Thư viện sử dụng

| Gói | Phiên bản | Vai trò |
|---|---|---|
| `firebase_core` | ^4.15.0 | Khởi tạo kết nối Firebase từ cấu hình `google-services.json` |
| `firebase_messaging` | ^16.7.0 | Xin quyền, lấy token, nhận thông điệp, xử lý khi chạm thông báo |
| `web` | ^1.1.1 | Gọi API trình duyệt cho bản web (URL, service worker, nhận biết iOS) — mục 7 |

### 5.3. Bước 3 — Cấu hình Gradle

Khai báo plugin Google Services trong `android/settings.gradle.kts`, đồng thời nâng plugin Kotlin lên 2.1.0 (Firebase bản hiện hành dùng cú pháp `compilerOptions` không có ở Kotlin 1.8):

```kotlin
plugins {
    id("dev.flutter.flutter-plugin-loader") version "1.0.0"
    id("com.android.application") version "8.7.0" apply false
    id("org.jetbrains.kotlin.android") version "2.1.0" apply false
    id("com.google.gms.google-services") version "4.4.2" apply false
}
```

Áp dụng plugin trong `android/app/build.gradle.kts`. Plugin đọc `google-services.json` và sinh tài nguyên cấu hình Firebase cho ứng dụng. Điều kiện `exists()` cho phép dự án vẫn build được khi chưa có tệp cấu hình:

```kotlin
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}
```

### 5.4. Bước 4 — Quyền và kênh thông báo Android

Trong `android/app/src/main/AndroidManifest.xml`, khai báo quyền hiển thị thông báo (Android 13+) và kênh mặc định cho thông điệp FCM:

```xml
<uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>
...
<meta-data
    android:name="com.google.firebase.messaging.default_notification_channel_id"
    android:value="clinic_queue" />
```

Kênh `clinic_queue` được tạo trong `MainActivity.kt` khi ứng dụng khởi động, mức `IMPORTANCE_HIGH` để thông báo bật lên đầu màn hình và có âm thanh:

```kotlin
val channel = NotificationChannel(CHANNEL_ID, "Lượt khám & lịch hẹn", NotificationManager.IMPORTANCE_HIGH).apply {
    description = "Gọi số, sắp đến lượt, kết quả cận lâm sàng, nhắc tái khám"
}
getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
```

Mã kênh phải trùng với cấu hình `Firebase:AndroidChannelId` của máy chủ (mục 6.3).

### 5.5. Bước 5 — Lớp `PushService`

Lớp `PushService` (`lib/core/push/push_service.dart`) gói toàn bộ thao tác với FCM cho cả Android và bản web. Lớp kế thừa `ChangeNotifier` để giao diện theo dõi trạng thái quyền `permission` (Bảng 7.4). Bảng 5.2 tóm tắt các phương thức; phần riêng cho web trình bày ở mục 7.5.

**Bảng 5.2.** Phương thức của `PushService`

| Phương thức / thuộc tính | Thời điểm gọi | Xử lý |
|---|---|---|
| `init()` | Trong `main()`, trước `runApp` | Bỏ qua trên iOS native; trên web nếu là iPhone chưa thêm vào Màn hình chính → `needsInstall`. `Firebase.initializeApp()` (web truyền `_webOptions`); lỗi hoặc `isSupported() = false` → `available = false`. Đăng ký `onMessage`; Android: `onMessageOpenedApp`, `getInitialMessage()`; web: `WebPushBridge.takeLaunchTap()`, `WebPushBridge.taps` |
| `attach()` | `MainShell.initState` (sau đăng nhập) | Android: `requestPermission()` ngay. Web: `getNotificationSettings()`, chỉ đăng ký khi đã được cho phép từ trước. Được phép → `getToken()` (web kèm `vapidKey`) → `PUT /api/patient/push-token`; theo dõi `onTokenRefresh` |
| `enable()` | Nút "Bật" trên `PushPermissionCard` | `requestPermission()` trong thao tác bấm của người dùng, được phép thì đăng ký token như trên |
| `detach({notifyServer})` | `AuthController.logout` | `DELETE /api/patient/push-token` (giới hạn 3 giây; bỏ qua khi phiên hết hạn) rồi `deleteToken()` |
| `permission` | Giao diện (`context.watch`) | `unsupported` / `needsInstall` / `notDetermined` / `granted` / `denied` |
| `foreground` | `MainShell` lắng nghe | Thông điệp đến khi ứng dụng đang mở → `PatientHub.deliver` |
| `taps` / `takePendingTap()` | `MainShell` lắng nghe / gọi một lần | Người dùng chạm thông báo khi ứng dụng ở nền / đã tắt |

Đoạn khởi tạo:

```dart
Future<void> init() async {
  if (!kIsWeb && defaultTargetPlatform != TargetPlatform.android) return;
  if (kIsWeb && WebPushBridge.needsHomeScreenInstall) {
    _permission = PushPermission.needsInstall;          // iPhone mở bằng Safari thường
    return;
  }
  try {
    await Firebase.initializeApp(options: kIsWeb ? _webOptions : null);
    _available = await FirebaseMessaging.instance.isSupported();
  } catch (e) {
    debugPrint('[push] Firebase chưa cấu hình, tắt thông báo đẩy: $e');
    return;
  }
  if (!_available) return;
  _permission = PushPermission.notDetermined;
  FirebaseMessaging.onMessage.listen((m) => _foreground.add(_fromRemote(m)));
  if (kIsWeb) {
    final launch = WebPushBridge.takeLaunchTap();      // mở từ thông báo: /?push=1&visitId=...
    if (launch != null) _pendingTap = _fromData(launch);
    WebPushBridge.taps.listen((d) => _emitTap(_fromData(d)));
  } else {
    FirebaseMessaging.onMessageOpenedApp.listen((m) => _emitTap(_fromRemote(m)));
    final initial = await FirebaseMessaging.instance.getInitialMessage();
    if (initial != null) _pendingTap = _fromRemote(initial);
  }
}
```

Đoạn đăng ký thiết bị khi đã được cho phép:

```dart
final token = await messaging.getToken(vapidKey: kIsWeb ? _vapidKey : null);
if (token == null) return;
await _register(token);                                // PUT /api/patient/push-token
_subs.add(messaging.onTokenRefresh.listen(_register));
```

### 5.6. Bước 6 — Nối vào vòng đời ứng dụng

**Bảng 5.3.** Điểm nối trong mã nguồn ứng dụng

| Tệp | Thay đổi |
|---|---|
| `lib/main.dart` | `main()` chuyển thành `async`; tạo `PushService`, `await push.init()`; truyền cho `AuthController`; cung cấp qua `ChangeNotifierProvider` |
| `lib/features/auth/state/auth_controller.dart` | `logout({notifyServer})` gọi `push.detach` trước khi xoá token đăng nhập; `sessionExpired` gọi với `notifyServer: false` để tránh vòng lặp 401 |
| `lib/features/shell/main_shell.dart` | `initState`: `attach()`, lắng nghe `foreground` và `taps`, xử lý `takePendingTap()`; `_openFromPush` điều hướng; không hiện dải trong ứng dụng khi ứng dụng đang ở nền |
| `lib/core/realtime/patient_hub.dart` | Phương thức `deliver()` dùng chung cho SignalR và FCM; tập `_seen` khử trùng theo mã thông báo |
| `lib/core/network/api_client.dart` | Bổ sung phương thức `delete` |

Khử trùng là cần thiết vì khi ứng dụng đang mở, cùng một thông báo đến qua cả SignalR và FCM `onMessage`:

```dart
void deliver(AppNotification n) {
  if (!_active) return;
  if (n.id > 0 && !_seen.add(n.id)) return;   // đã hiển thị qua kênh kia
  _incoming.add(n);
  _unreadCount++;
  _bumpVisit();
}
```

---

## 6. Tích hợp Web API ASP.NET Core

### 6.1. Bước 1 — Thêm thư viện

```sh
cd backend/src/Clinic.Api
dotnet add package FirebaseAdmin
```

Gói `FirebaseAdmin` (phiên bản 3.7.0) là SDK chính thức của Google cho .NET, gọi FCM HTTP v1 API và tự quản lý mã truy cập OAuth 2.0 từ khoá service account.

### 6.2. Bước 2 — Đặt khoá service account

Chép tệp khoá tải ở mục 4.3 thành `backend/src/Clinic.Api/App_Data/firebase-service-account.json`. Thư mục `App_Data/` đã nằm trong `.gitignore`; ngoài ra `.gitignore` còn chặn mọi tệp `firebase-service-account*.json`.

### 6.3. Bước 3 — Cấu hình

Thêm mục `Firebase` vào `appsettings.json`:

```json
"Firebase": {
  "CredentialsPath": "App_Data/firebase-service-account.json",
  "AndroidChannelId": "clinic_queue"
}
```

**Bảng 6.1.** Tham số cấu hình

| Khoá | Mặc định | Ý nghĩa |
|---|---|---|
| `Firebase:CredentialsPath` | `null` | Đường dẫn tệp khoá, tương đối theo thư mục dự án. Không đặt hoặc tệp không tồn tại → tắt FCM |
| `Firebase:AndroidChannelId` | `clinic_queue` | Kênh thông báo Android, phải trùng với kênh tạo trong `MainActivity` |

### 6.4. Bước 4 — Thành phần gửi (`Services/PushService.cs`)

`FcmPushSender` khởi tạo `FirebaseApp` một lần từ khoá và dựng thông điệp:

```csharp
var msg = new Message
{
    Token = token,
    Notification = new Notification { Title = n.Title, Body = n.Body },
    Data = new Dictionary<string, string>
    {
        ["notificationId"] = n.Id.ToString(),
        ["type"] = n.Type.ToString(),
        ["visitId"] = n.VisitId?.ToString() ?? "",
        ["appointmentId"] = n.AppointmentId?.ToString() ?? "",
    },
    Android = new AndroidConfig
    {
        Priority = Priority.High,
        Notification = new AndroidNotification
        {
            ChannelId = _channelId,
            Tag = $"n{n.Id}",
            EventTimestamp = DateTime.UtcNow,
        },
    },
};
await _messaging.SendAsync(msg, ct);
```

**Bảng 6.2.** Các trường của thông điệp

| Trường | Giá trị | Mục đích |
|---|---|---|
| `Token` | `Patients.FcmToken` | Địa chỉ thiết bị đích |
| `Notification.Title/Body` | Tiêu đề, nội dung thông báo | Hệ điều hành hiển thị khi ứng dụng không ở tiền cảnh |
| `Data` | `notificationId`, `type`, `visitId`, `appointmentId` | Ứng dụng dùng để khử trùng và điều hướng |
| `Android.Priority` | `High` | Giao ngay cả khi máy ở chế độ Doze |
| `Android.Notification.ChannelId` | `clinic_queue` | Kênh mức cao, có âm thanh |
| `Android.Notification.Tag` | `n{id}` | Gửi lại cùng thông báo sẽ thay thế thay vì nhân đôi |
| `Android.Notification.EventTimestamp` | Thời điểm gửi (UTC) | Bắt buộc đặt: SDK mặc định `DateTime.MinValue`, khiến khay thông báo hiển thị thời gian sai (ví dụ "2032y") |
| `Webpush.Headers["Urgency"]` | `high` | Dịch vụ push của trình duyệt giao ngay (mục 7.6) |
| `Webpush.Notification.Icon/Tag` | `icons/Icon-192.png`, `n{id}` | Biểu tượng thông báo trên web; gửi lại cùng thông báo sẽ thay thế |

Khi FCM trả lỗi `Unregistered`, `InvalidArgument` hoặc `SenderIdMismatch`, token không còn dùng được (ứng dụng bị gỡ, dữ liệu bị xoá, token thuộc dự án khác); `FcmPushSender` trả `PushResult.InvalidToken` để `PushDispatchJob` xoá token khỏi CSDL.

### 6.5. Bước 5 — Hàng chờ và dịch vụ nền

`NotificationService.Send` sau khi lưu CSDL và phát SignalR chỉ gọi `push.Enqueue(patientId, dto)` rồi trả về. `PushDispatchJob` xử lý tuần tự:

```csharp
await foreach (var (patientId, n) in queue.ReadAll(ct))
{
    using var scope = scopes.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<ClinicDbContext>();
    var token = await db.Patients.Where(p => p.Id == patientId).Select(p => p.FcmToken).FirstOrDefaultAsync(ct);
    if (string.IsNullOrEmpty(token)) continue;
    if (await sender.Send(token, n, ct) == PushResult.InvalidToken)
        await db.Patients.Where(p => p.Id == patientId && p.FcmToken == token)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.FcmToken, (string?)null), ct);
}
```

Mọi ngoại lệ khác được bắt và ghi log mức cảnh báo, vòng lặp tiếp tục với thông báo kế tiếp.

### 6.6. Bước 6 — Đăng ký dịch vụ (`Program.cs`)

```csharp
builder.Services.Configure<FirebaseOptions>(o =>
{
    config.GetSection(FirebaseOptions.SectionName).Bind(o);
    if (!string.IsNullOrWhiteSpace(o.CredentialsPath))
        o.CredentialsPath = Path.Combine(builder.Environment.ContentRootPath, o.CredentialsPath);
});
builder.Services.AddSingleton<PushQueue>();
var firebaseKey = config[$"{FirebaseOptions.SectionName}:CredentialsPath"];
if (!string.IsNullOrWhiteSpace(firebaseKey) && File.Exists(Path.Combine(builder.Environment.ContentRootPath, firebaseKey)))
    builder.Services.AddSingleton<IPushSender, FcmPushSender>();
else
    builder.Services.AddSingleton<IPushSender, NullPushSender>();
builder.Services.AddHostedService<PushDispatchJob>();
```

Khi khởi động, nhật ký ghi một trong hai dòng: `Thông báo đẩy FCM: bật` hoặc `Không có file khoá Firebase (Firebase:CredentialsPath) — tắt thông báo đẩy FCM, chỉ dùng SignalR.`

### 6.7. Bước 7 — API đăng ký token

`NotificationService.RegisterPushToken` thực hiện hai câu lệnh cập nhật: gỡ token khỏi mọi bệnh nhân khác đang giữ nó, rồi gán cho bệnh nhân hiện tại. `ClearPushToken` đặt `FcmToken = NULL`. Đặc tả API ở mục 9.

---

## 7. Tích hợp bản web (PWA) và iPhone

### 7.1. Mục tiêu và nguyên lý

Ứng dụng bệnh nhân viết bằng Flutter nên cùng mã nguồn được biên dịch thành ứng dụng web (`flutter build web`). Bản web dùng được trên mọi trình duyệt, và trên iPhone có thể **thêm vào Màn hình chính** để chạy như một ứng dụng (Progressive Web App — PWA). Mục này trình bày cách bản web nhận thông báo đẩy, kể cả khi đã đóng trang.

Thông báo đẩy trên web dựa trên chuẩn **Push API** và **Notifications API** của W3C [10]. Trình duyệt duy trì kết nối tới dịch vụ push của nhà cung cấp trình duyệt (Google cho Chrome, Apple cho Safari, Mozilla cho Firefox). FCM đóng vai trò trung gian thống nhất: máy chủ vẫn gọi FCM bằng token như với Android, FCM chuyển tiếp tới dịch vụ push của trình duyệt tương ứng. Phía trình duyệt, một **service worker** (tệp JavaScript chạy nền, độc lập với trang) nhận sự kiện `push` và hiển thị thông báo kể cả khi không còn tab nào của ứng dụng đang mở.

**Bảng 7.1.** Điều kiện nhận thông báo đẩy trên web

| Nền tảng | Điều kiện | Ghi chú |
|---|---|---|
| Chrome, Edge, Firefox (máy tính, Android) | Trang chạy HTTPS (hoặc `localhost`); người dùng cho phép thông báo | Trình duyệt phải đang chạy (có thể thu nhỏ) |
| Safari trên iPhone / iPad | iOS / iPadOS **16.4 trở lên**; HTTPS; **đã "Thêm vào Màn hình chính"** và mở từ biểu tượng đó; người dùng cho phép thông báo [11] | Mở trong tab Safari thường thì iOS không cung cấp Push API |
| Safari trên macOS | macOS 13 (Safari 16) trở lên; HTTPS | — |

Các trình duyệt chỉ cho hỏi quyền thông báo khi người dùng chủ động thao tác (bấm nút); hỏi tự động lúc tải trang bị chặn hoặc bị ẩn đi. Vì vậy bản web có thẻ **"Bật thông báo"** thay vì tự hỏi như Android.

<p align="center"><img src="diagrams/fcm-05-web-push.png" alt="Biểu đồ tuần tự Web Push"></p>
<p align="center"><em>Hình 7.1. Biểu đồ tuần tự — Đăng ký, nhận và mở thông báo đẩy trên bản web</em></p>

### 7.2. Bước 1 — Đăng ký ứng dụng Web trên Firebase

1. Firebase Console → **Project settings → General → Your apps → Add app → Web** (biểu tượng `</>`).
2. Nhập **App nickname** (ví dụ `Web app benh nhan`), không chọn Firebase Hosting, bấm **Register app**.
3. Ghi lại đối tượng `firebaseConfig` hiển thị ở bước *Add Firebase SDK* (Bảng 7.2). Đây là thông tin công khai.

**Bảng 7.2.** Cấu hình Web app của dự án

| Khoá | Giá trị |
|---|---|
| `apiKey` | `AIzaSy…` (chuỗi 39 ký tự, lấy trong Firebase Console) |
| `authDomain` | `clinic-queue-6191e.firebaseapp.com` |
| `projectId` | `clinic-queue-6191e` |
| `storageBucket` | `clinic-queue-6191e.firebasestorage.app` |
| `messagingSenderId` | `779142861800` |
| `appId` | `1:779142861800:web:2c69b3caab27ce6f674a5d` |

### 7.3. Bước 2 — Tạo khoá Web Push (VAPID)

1. Firebase Console → **Project settings → Cloud Messaging → Web configuration → Web Push certificates**.
2. Bấm **Generate key pair**, ghi lại **khoá công khai** (chuỗi bắt đầu bằng `B`, hiện dùng `BKiqqBvkGMHI…PO_oxYw`).

VAPID (Voluntary Application Server Identification, RFC 8292 [12]) là cặp khoá để dịch vụ push của trình duyệt xác minh thông điệp đến từ đúng máy chủ đã đăng ký. Khoá công khai được nhúng vào ứng dụng web; khoá riêng do Firebase giữ, không cần tải về.

### 7.4. Bước 3 — Service worker `web/firebase-messaging-sw.js`

Firebase JS SDK mặc định tìm service worker tại `firebase-messaging-sw.js` cạnh `index.html`. Tệp đặt trong `mobile_app/web/` được `flutter build web` chép nguyên vào bản build. Nội dung gồm ba phần:

```js
// 1. Xử lý chạm thông báo — đăng ký TRƯỚC importScripts để thay xử lý mặc định của SDK
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.stopImmediatePropagation();
  const msg = (event.notification.data && event.notification.data.FCM_MSG) || {};
  const data = msg.data || {};
  const appRoot = new URL('./', self.location.href);
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((c) => c.url.startsWith(appRoot.href));
    if (open) {                                   // đã có tab của ứng dụng
      await open.focus();
      open.postMessage({ type: 'clinic-push-tap', data });
      return;
    }
    const url = new URL(appRoot.href);            // chưa mở: mở ứng dụng kèm tham số
    url.searchParams.set('push', '1');
    for (const [k, v] of Object.entries(data)) if (v) url.searchParams.set(k, v);
    await clients.openWindow(url.href);
  })());
});

// 2. Nạp Firebase JS SDK — cùng phiên bản gói firebase_core_web sử dụng (12.19.0)
importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-messaging-compat.js');

// 3. Khởi tạo với firebaseConfig ở Bảng 7.2; SDK tự hiển thị thông điệp có phần "notification"
firebase.initializeApp({ /* firebaseConfig */ });
firebase.messaging();
```

Phiên bản Firebase JS SDK trong service worker phải trùng phiên bản gói `firebase_core_web` nạp cho trang (hằng `supportedFirebaseJsSdkVersion` trong mã nguồn gói); khi nâng cấp gói Flutter cần cập nhật số phiên bản này.

SDK chỉ tự hiển thị thông báo khi **không có trang nào cùng nguồn gốc (origin) đang hiển thị**; nếu có, SDK chuyển thông điệp cho trang (`onMessage`) để ứng dụng hiện dải thông báo trong app. Vì vậy khi kiểm thử phải đóng hẳn ứng dụng hoặc chuyển tab sang trang khác nguồn gốc (kể cả một trang tĩnh như `/manifest.json` của cùng nguồn gốc cũng được tính là "đang mở").

### 7.5. Bước 4 — Mã Flutter cho bản web

**Bảng 7.3.** Thay đổi mã nguồn cho bản web

| Tệp | Nội dung |
|---|---|
| `lib/core/push/push_service.dart` | `PushService` kế thừa `ChangeNotifier`, có thuộc tính `permission` (Bảng 7.4). Trên web: `Firebase.initializeApp(options: _webOptions)` (bản web không đọc được `google-services.json`), kiểm tra `isSupported()`, `getToken(vapidKey: _vapidKey)`. Phương thức `enable()` xin quyền khi người dùng bấm nút |
| `lib/core/push/web_push_bridge.dart` | Xuất có điều kiện (`if (dart.library.js_interop)`) bản web hoặc bản rỗng, để bản Android không phụ thuộc thư viện web |
| `lib/core/push/web_push_bridge_web.dart` | Dùng gói `web` (`dart:js_interop`): `takeLaunchTap()` đọc tham số `?push=1&visitId=…` khi service worker mở ứng dụng rồi xoá khỏi thanh địa chỉ; `taps` lắng nghe `postMessage` kiểu `clinic-push-tap`; `needsHomeScreenInstall` nhận biết iPhone/iPad đang mở bằng Safari thường (không ở chế độ `display-mode: standalone`) |
| `lib/core/push/web_push_bridge_stub.dart` | Bản rỗng cho Android |
| `lib/features/notifications/ui/push_permission_card.dart` | Thẻ hiển thị theo trạng thái quyền, đặt đầu tab Trang chủ và tab Tài khoản |
| `lib/main.dart` | Cung cấp `PushService` bằng `ChangeNotifierProvider` để giao diện cập nhật khi quyền thay đổi |
| `web/manifest.json`, `web/index.html` | Tên ứng dụng "Phòng khám", màu chủ đạo `#0A2F57`, `display: standalone` (điều kiện để iOS coi là web app khi thêm vào Màn hình chính) |
| `pubspec.yaml` | Thêm gói `web` |

**Bảng 7.4.** Trạng thái quyền (`PushPermission`) và giao diện tương ứng

| Trạng thái | Khi nào | Thẻ hiển thị |
|---|---|---|
| `notDetermined` | Chưa hỏi quyền | "Bật thông báo" kèm nút **Bật** → `enable()` |
| `granted` | Đã cho phép, token đã gửi lên máy chủ | Ẩn |
| `denied` | Người dùng đã chặn | Hướng dẫn mở cài đặt trình duyệt / điện thoại để cho phép lại |
| `needsInstall` | iPhone/iPad mở bằng Safari thường | Hướng dẫn: nút Chia sẻ → "Thêm vào Màn hình chính" → mở từ biểu tượng mới (iOS 16.4+) |
| `unsupported` | Thiếu cấu hình Firebase, trình duyệt không hỗ trợ | Ẩn (chỉ dùng SignalR) |

Trên Android, `attach()` vẫn tự xin quyền ngay sau đăng nhập như trước; trên web, `attach()` chỉ đăng ký token nếu trình duyệt đã cho phép từ lần trước.

### 7.6. Bước 5 — Bổ sung phía máy chủ

Mỗi thông điệp được bổ sung phần `Webpush` (Bảng 6.2), các phần khác giữ nguyên. Token web và token Android lưu chung cột `Patients.FcmToken` và dùng chung API `push-token`.

```csharp
Webpush = new WebpushConfig
{
    Headers = new Dictionary<string, string> { ["Urgency"] = "high" },
    Notification = new WebpushNotification
    {
        Title = n.Title,
        Body = n.Body,
        Icon = "icons/Icon-192.png",   // tương đối theo vị trí service worker
        Tag = $"n{n.Id}",
    },
},
```

### 7.7. Bước 6 — Build và triển khai

```sh
cd mobile_app
flutter build web --release --dart-define=API_BASE_URL=https://<địa-chỉ-API>
```

Thư mục `build/web/` (có `firebase-messaging-sw.js`) được phục vụ như trang tĩnh. Yêu cầu khi triển khai:

- **HTTPS bắt buộc** (trừ `localhost`). Điện thoại không truy cập được `localhost` của máy phát triển, nên thử trên iPhone cần triển khai lên máy chủ có HTTPS hoặc dùng đường hầm HTTPS (ví dụ ngrok).
- Thêm địa chỉ trang web vào `Clinic:Cors` của Web API.
- Phục vụ `firebase-messaging-sw.js` tại thư mục gốc của ứng dụng web, kiểu MIME `text/javascript`.
- Trên iPhone: mở trang bằng Safari → nút Chia sẻ → **Thêm vào Màn hình chính** → mở từ biểu tượng → đăng nhập → bấm **Bật** ở thẻ "Bật thông báo" → **Cho phép**.

Chạy thử cục bộ trên máy tính (cổng 3000 đã có trong `Clinic:Cors`):

```sh
cd mobile_app && flutter build web --release
python -m http.server 3000 --bind 127.0.0.1 --directory build/web
```

### 7.8. Khác biệt so với Android

**Bảng 7.5.** So sánh hai nền tảng

| Tiêu chí | Android (ứng dụng cài đặt) | Web / PWA |
|---|---|---|
| Tệp cấu hình | `google-services.json` | `firebaseConfig` trong mã + khoá VAPID |
| Thành phần hiển thị khi đóng | Hệ điều hành (Google Play Services) | Service worker của trình duyệt |
| Xin quyền | Tự động sau đăng nhập (Android 13+) | Chỉ khi người dùng bấm "Bật" |
| Chạm thông báo khi ứng dụng đã đóng | `getInitialMessage()` | Service worker mở URL `?push=1&…`, ứng dụng đọc bằng `takeLaunchTap()` |
| Chạm khi ứng dụng đang mở / ở nền | `onMessageOpenedApp` | Service worker `focus()` + `postMessage` |
| Điều kiện riêng | Không bị Force stop | HTTPS; trình duyệt đang chạy; iPhone phải thêm vào Màn hình chính |

---

## 8. Các luồng xử lý

### 8.1. Đăng ký và huỷ đăng ký thiết bị

<p align="center"><img src="diagrams/fcm-02-register-token.png" alt="Biểu đồ tuần tự đăng ký token"></p>
<p align="center"><em>Hình 8.1. Biểu đồ tuần tự — Khởi tạo Firebase, đăng ký token, cập nhật token và đăng xuất</em></p>

Ứng dụng chỉ đăng ký token sau khi bệnh nhân đăng nhập, vì token phải gắn với tài khoản. Khi đăng xuất trong lúc phiên còn hiệu lực, ứng dụng gọi API gỡ token; khi phiên đã hết hạn (máy chủ trả 401), ứng dụng không gọi API (sẽ lại nhận 401 và kích hoạt đăng xuất lần nữa) mà chỉ xoá token cục bộ bằng `deleteToken()`. Token cũ trên máy chủ khi đó thành token hỏng và được xoá ở lần gửi kế tiếp.

### 8.2. Gửi thông báo

<p align="center"><img src="diagrams/fcm-03-deliver.png" alt="Biểu đồ tuần tự gửi thông báo đẩy"></p>
<p align="center"><em>Hình 8.2. Biểu đồ tuần tự — Bác sĩ gọi số và thông báo được gửi qua SignalR và FCM</em></p>

Request của bác sĩ hoàn tất ở bước 8, trước khi máy chủ liên hệ FCM. Các sự kiện nghiệp vụ phát sinh thông báo được liệt kê ở Bảng 8.1; tất cả cùng đi qua `NotificationService.Send` nên đều được gửi FCM mà không cần sửa từng nghiệp vụ.

**Bảng 8.1.** Sự kiện phát sinh thông báo đẩy

| Loại (`NotificationType`) | Nơi phát sinh | Nội dung tiêu biểu |
|---|---|---|
| `NearTurn` | `QueueService` | Sắp đến lượt khám của bạn |
| `Called` | `QueueService.CallNext` | Đến lượt bạn, mời vào phòng khám |
| `Absent` | `QueueService` | Bạn đã vắng mặt lần n |
| `Skipped` | `QueueService` | Lượt khám của bạn đã bị bỏ |
| `ClsOrdered` | `QueueService` | Bạn có chỉ định cận lâm sàng |
| `QueueTransferred` | `QueueService` | Bạn được chuyển sang bác sĩ khác |
| `ClsFileAdded` | `FileService` | Có kết quả cận lâm sàng mới |
| `Completed` | `ExamService` | Lượt khám đã hoàn tất |
| `RecheckReminder` | `RecheckReminderJob` | Nhắc lịch tái khám |

### 8.3. Mở ứng dụng từ thông báo

<p align="center"><img src="diagrams/fcm-04-open-notification.png" alt="Biểu đồ hoạt động mở thông báo"></p>
<p align="center"><em>Hình 8.3. Biểu đồ hoạt động — Xử lý khi bệnh nhân chạm thông báo</em></p>

Trường hợp ứng dụng đã tắt, thông điệp được đọc trong `init()` từ trước khi giao diện dựng xong; `MainShell` lấy thông điệp này sau khung hình đầu tiên, khi bộ điều hướng đã sẵn sàng.

---

## 9. Đặc tả giao diện lập trình

**Bảng 9.1.** API quản lý token thiết bị

| Phương thức | Đường dẫn | Quyền | Thân yêu cầu | Phản hồi |
|---|---|---|---|---|
| `PUT` | `/api/patient/push-token` | Patient | `{ "token": "<FCM token>" }` | `204` thành công; `400 VALIDATION` khi token rỗng hoặc dài hơn 300 ký tự; `401` chưa đăng nhập; `403` không phải bệnh nhân |
| `DELETE` | `/api/patient/push-token` | Patient | — | `204` |

Ví dụ:

```http
PUT /api/patient/push-token HTTP/1.1
Authorization: Bearer <JWT>
Content-Type: application/json

{ "token": "ei1n7gbOTemPOdaHrqGLDW:APA91b..." }
```

---

## 10. Cấu hình, triển khai và bảo mật

### 10.1. Môi trường phát triển

Đặt hai tệp như Bảng 10.1 rồi chạy backend và ứng dụng như bình thường. Thiếu một trong hai tệp, hệ thống vẫn chạy đầy đủ nghiệp vụ, chỉ tắt kênh FCM.

**Bảng 10.1.** Tệp cấu hình Firebase

| Tệp | Vị trí | Bí mật | Đưa vào kho mã nguồn |
|---|---|---|---|
| `google-services.json` | `mobile_app/android/app/` | Không | Có thể |
| Khoá service account | `backend/src/Clinic.Api/App_Data/firebase-service-account.json` | Có | Không (đã chặn bằng `.gitignore`) |

### 10.2. Môi trường triển khai thật

- Đặt tệp khoá ngoài thư mục web công khai và chỉ cấp quyền đọc cho tài khoản chạy dịch vụ; chỉ định qua biến môi trường `Firebase__CredentialsPath` (đường dẫn tuyệt đối được chấp nhận).
- Ứng dụng phát hành dùng `google-services.json` của cùng dự án Firebase với khoá máy chủ; khác dự án thì FCM trả `SenderIdMismatch`.
- Không cần mở cổng vào: máy chủ chỉ gọi ra `fcm.googleapis.com` và `oauth2.googleapis.com` qua HTTPS 443.

### 10.3. Các biện pháp bảo mật

**Bảng 10.2.** Biện pháp bảo mật

| Rủi ro | Biện pháp |
|---|---|
| Lộ khoá service account | Không lưu trong kho mã nguồn, không nhúng vào ứng dụng; thu hồi và tạo khoá mới khi nghi lộ |
| Người khác đăng ký token vào tài khoản của bệnh nhân | API yêu cầu JWT vai trò Patient; token luôn gắn với bệnh nhân lấy từ claim, không nhận mã bệnh nhân từ client (BR-13) |
| Nhận nhầm thông báo khi dùng chung máy | Đăng ký token gỡ token khỏi tài khoản cũ; đăng xuất gỡ token |
| Lộ thông tin y tế trên màn hình khoá | Nội dung thông báo chỉ gồm số thứ tự, tên bác sĩ, hướng dẫn; không chứa chẩn đoán hay kết quả. Thông báo đặt chế độ hiển thị `PRIVATE` mặc định của Android |
| Token rác tích tụ | Token hỏng tự bị xoá khi FCM báo lỗi |

---

## 11. Kiểm thử

### 11.1. Kiểm thử tự động

**Bảng 11.1.** Ca kiểm thử tự động (xUnit, CSDL SQL Server thật)

| Ca kiểm thử | Tệp | Kết quả mong đợi |
|---|---|---|
| `RegisterPushToken_moves_token_from_previous_account_on_same_device` | `QueueTests.cs` | Đăng ký cùng token cho bệnh nhân B → A mất token, B giữ token; `ClearPushToken` → null |
| `Send_enqueues_push_notification` | `QueueTests.cs` | `Send` đưa đúng bệnh nhân và mã thông báo vào `PushQueue` |
| `Dispatch_sends_to_registered_token` | `PushTests.cs` | Job gửi đúng token, đúng loại thông báo |
| `Dispatch_clears_invalid_token` | `PushTests.cs` | Bên gửi trả `InvalidToken` → `FcmToken` thành null |
| `Dispatch_skips_patient_without_token` | `PushTests.cs` | Bệnh nhân chưa có token → không gửi |

Lệnh chạy: `cd backend && dotnet test` (34/34 ca đạt tại thời điểm lập tài liệu). Phía ứng dụng: `flutter analyze` không có cảnh báo, `flutter test` 13/13 đạt.

### 11.2. Kiểm thử tích hợp trên thiết bị

Môi trường: Android Emulator API 35 có Google Play Services; Google Chrome trên Windows 11 với bản web phục vụ tại `http://localhost:3000`; Web API chạy cục bộ với khoá Firebase thật; bệnh nhân mẫu `0912345678` (Android) và `0901234567` (web); bác sĩ `0902222888`, `0902223000`. Kịch bản web chạy ngoài giờ khám nên dùng giờ giả lập `Clinic__DemoNow=2026-10-13T14:00:00`.

**Bảng 11.2.** Kịch bản kiểm thử thủ công và kết quả

| STT | Kịch bản | Kết quả mong đợi | Kết quả |
|---|---|---|---|
| 1 | Ứng dụng không có `google-services.json` | Khởi động bình thường, nhật ký `[push] Firebase chưa cấu hình`, chỉ dùng SignalR | Đạt |
| 2 | Đăng nhập lần đầu | Hiện hộp thoại xin quyền; sau khi cho phép, `Patients.FcmToken` có giá trị | Đạt |
| 3 | Ứng dụng ở nền, bác sĩ gọi số | Khay hiển thị "Đến lượt bạn, mời vào phòng khám", thời gian đúng | Đạt |
| 4 | Chạm thông báo ở kịch bản 3 | Ứng dụng mở tab Hành trình, không hiện lại dải thông báo trong ứng dụng | Đạt |
| 5 | Ứng dụng đã tắt, bác sĩ đánh dấu vắng mặt | Khay hiển thị "Sắp đến lượt" và "Bạn đã vắng mặt lần 1" | Đạt |
| 6 | Ứng dụng đã tắt, chạm một thông báo đơn | Ứng dụng khởi động, mở tab Hành trình | Đạt |
| 7 | Ứng dụng đang mở, bác sĩ đánh dấu vắng mặt lần 2 | Một dải thông báo trong ứng dụng, không có thông báo hệ thống; số chưa đọc khớp CSDL | Đạt |
| 8 | Đăng xuất | `DELETE /api/patient/push-token` trả 204, `FcmToken` thành null | Đạt |
| 9 | Gọi API bằng tài khoản tiếp nhận / không có JWT | 403 / 401 | Đạt |
| 10 | Web: đăng nhập lần đầu | Trang chủ hiện thẻ "Bật thông báo"; không tự hiện hộp hỏi quyền | Đạt |
| 11 | Web: bấm "Bật" → Cho phép | `Patients.FcmToken` của bệnh nhân web có giá trị; thẻ tự ẩn; service worker `firebase-messaging-sw.js` được đăng ký | Đạt |
| 12 | Web: trang đang hiển thị, bác sĩ gọi số / đánh dấu vắng mặt | Trang nhận thông điệp FCM đủ tiêu đề, nội dung, `visitId`, `type`; giao diện cập nhật trạng thái "Đến lượt" theo thời gian thực | Đạt |
| 13 | Web: tab chuyển sang trang khác nguồn gốc (ứng dụng coi như đã đóng), bác sĩ gọi số | Windows hiển thị thông báo "Đến lượt bạn, mời vào phòng khám" từ Chrome | Đạt |
| 14 | Web: chạm thông báo ở kịch bản 13 | Ứng dụng mở và chuyển tới tab Hành trình | Người dùng đã chạm thông báo; chưa ghi nhận màn hình kết quả (dừng kiểm thử theo yêu cầu) |
| 15 | iPhone (Safari, đã thêm vào Màn hình chính) | Thẻ "Bật thông báo"; nhận thông báo khi đã đóng | Chưa thực hiện — cần triển khai bản web lên địa chỉ HTTPS |

### 11.3. Gửi thử thủ công

Có thể gửi thử không qua nghiệp vụ tại Firebase Console → **Messaging → Create your first campaign → Firebase Notification messages → Send test message**, dán token lấy từ cột `Patients.FcmToken`.

---

## 12. Xử lý sự cố

**Bảng 12.1.** Sự cố thường gặp

| Hiện tượng | Nguyên nhân | Cách xử lý |
|---|---|---|
| Nhật ký ứng dụng: `Failed to load FirebaseOptions from resource` | Thiếu `google-services.json` hoặc plugin Google Services chưa được áp dụng | Đặt tệp vào `android/app/`, build lại toàn bộ (`flutter clean` nếu cần) |
| Build lỗi `Could not find method compilerOptions()` | Plugin Kotlin quá cũ | Nâng `org.jetbrains.kotlin.android` lên 2.1.0 |
| Nhật ký máy chủ: `tắt thông báo đẩy FCM` | Không tìm thấy tệp khoá | Kiểm tra `Firebase:CredentialsPath` và vị trí tệp |
| `FcmToken` luôn null | Người dùng từ chối quyền, hoặc thiết bị không có Google Play Services | Bật quyền trong Cài đặt → Ứng dụng → Thông báo; dùng máy ảo có Google Play |
| Không nhận thông báo khi ứng dụng đã tắt | Ứng dụng bị Force stop; hoặc chế độ tiết kiệm pin của nhà sản xuất chặn | Mở lại ứng dụng một lần; tắt tối ưu pin cho ứng dụng |
| Lỗi `SenderIdMismatch` | `google-services.json` và khoá máy chủ thuộc hai dự án khác nhau | Dùng hai tệp từ cùng một dự án |
| Thông báo không bật lên đầu màn hình | Kênh được tạo trước đó với mức thấp (Android không cho đổi mức của kênh đã tồn tại) | Gỡ và cài lại ứng dụng |
| Thời gian thông báo hiển thị sai | Thiếu `EventTimestamp` | Đã xử lý trong `FcmPushSender` |
| Web: có token nhưng không thấy thông báo khi "đóng" ứng dụng | Vẫn còn một trang cùng nguồn gốc đang hiển thị (kể cả trang tĩnh như `/manifest.json`); SDK chuyển thông điệp cho trang thay vì hiển thị | Đóng mọi tab của ứng dụng hoặc chuyển sang trang khác nguồn gốc |
| Web: không thấy thông báo dù trình duyệt đã cho phép | Windows tắt thông báo của Chrome, hoặc đang bật chế độ tập trung (Do not disturb) | Cài đặt Windows → Hệ thống → Thông báo → bật cho Google Chrome |
| Web: thẻ luôn hiện "Thêm vào Màn hình chính" trên iPhone | Đang mở bằng tab Safari thường | Mở ứng dụng từ biểu tượng trên Màn hình chính |
| Web: `getToken` lỗi `messaging/failed-service-worker-registration` | Không tải được `firebase-messaging-sw.js` (sai đường dẫn, sai kiểu MIME) | Bảo đảm tệp nằm ở thư mục gốc bản build và trả về `text/javascript` |
| Web: không hỏi được quyền trên iPhone | Trang không chạy HTTPS, hoặc iOS dưới 16.4 | Triển khai HTTPS; cập nhật iOS |

---

## 13. Hạn chế và hướng phát triển

- **iPhone được hỗ trợ qua bản web, chưa có ứng dụng iOS native.** Bản web nhận được thông báo trên iPhone (iOS 16.4+) nhưng người dùng phải tự "Thêm vào Màn hình chính" và bản web phải triển khai HTTPS; chưa kiểm thử trên iPhone thật. Ứng dụng iOS native cần khoá APNs (Apple Push Notification service) từ tài khoản Apple Developer, tải lên Firebase Console → Cloud Messaging, cùng tệp `GoogleService-Info.plist` và khả năng *Push Notifications* trong Xcode; mã Dart chỉ cần bỏ điều kiện giới hạn nền tảng trong `PushService.init()`.
- **Web cần trình duyệt đang chạy.** Trên máy tính, thông báo chỉ đến khi trình duyệt còn chạy (có thể thu nhỏ); đóng hẳn trình duyệt thì thông báo được giao khi mở lại, trong thời hạn FCM lưu giữ.
- **Một thiết bị cho mỗi bệnh nhân.** Đăng nhập trên thiết bị thứ hai sẽ thay thế token của thiết bị thứ nhất. Mở rộng bằng bảng `PatientDevices (PatientId, Token, Platform, LastSeenAt)` và gửi đa token bằng `SendEachForMulticastAsync`.
- **Hàng chờ trong bộ nhớ.** Thông báo đang chờ gửi sẽ mất nếu máy chủ khởi động lại; thông báo vẫn còn trong bảng `Notifications`. Có thể thay bằng hàng chờ bền vững (bảng outbox hoặc message broker) khi triển khai nhiều máy chủ.
- **Nhóm thông báo tự động của Android.** Khi có từ hai thông báo trở lên, Android có thể gộp thành nhóm; chạm vào phần tóm tắt của nhóm chỉ mở ứng dụng ở Trang chủ do phần tóm tắt không mang dữ liệu. Chạm từng thông báo con vẫn điều hướng đúng.

---

## 14. Tài liệu tham khảo

[1] Tài liệu mô tả sản phẩm (PRD) — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 4.6, tháng 9/2026.

[2] Đặc tả yêu cầu phần mềm (SRS) — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 2.1, tháng 9/2026.

[3] Google, "Firebase Cloud Messaging," Firebase Documentation, firebase.google.com/docs/cloud-messaging.

[4] Google, "Send messages using the FCM HTTP v1 API / Firebase Admin SDK," Firebase Documentation.

[5] Google, "Manage FCM registration tokens (best practices)," Firebase Documentation.

[6] FlutterFire, "Cloud Messaging — Usage, Receive messages, Notifications," firebase.flutter.dev.

[7] Android Developers, "Create and manage notification channels"; "Notification runtime permission," developer.android.com.

[8] Microsoft, "Background tasks with hosted services in ASP.NET Core," Microsoft Learn.

[9] Microsoft, "System.Threading.Channels library," Microsoft Learn.

[10] W3C, "Push API"; WHATWG, "Notifications API Standard".

[11] WebKit, "Web Push for Web Apps on iOS and iPadOS," webkit.org, 2023; Apple, "Sending web push notifications in web apps and browsers," Apple Developer Documentation.

[12] M. Thomson, P. Beverloo, "Voluntary Application Server Identification (VAPID) for Web Push," RFC 8292, IETF, 2017.

[13] Google, "Set up a JavaScript Firebase Cloud Messaging client app," Firebase Documentation.

---

## Phụ lục A. Câu hỏi thường gặp

**A.1. Máy chủ gửi thông báo trực tiếp tới điện thoại phải không?**
Không. Máy chủ gửi tới FCM kèm token; FCM chuyển xuống thiết bị qua kết nối thường trực mà Google Play Services duy trì. Đây là lý do thông báo đến được cả khi ứng dụng đã tắt.

**A.2. Token là gì, có thay đổi không?**
Token định danh một lần cài đặt ứng dụng trên một thiết bị. Token thay đổi khi cài lại ứng dụng, xoá dữ liệu ứng dụng hoặc khi Firebase làm mới định kỳ; ứng dụng theo dõi `onTokenRefresh` để gửi token mới lên máy chủ.

**A.3. Đã có SignalR, vì sao cần thêm FCM?**
SignalR cần ứng dụng đang chạy và giữ kết nối WebSocket. Khi ứng dụng ở nền lâu hoặc bị tắt, hệ điều hành ngắt kết nối; chỉ FCM còn gửi được thông báo trong trường hợp đó.

**A.4. Vì sao không bỏ SignalR, chỉ dùng FCM?**
SignalR có độ trễ thấp hơn và mang cả sự kiện cập nhật hàng đợi (`VisitChanged`, `QueueChanged`) cho màn hình đang mở; FCM có giới hạn tần suất và không bảo đảm thời gian giao. Hai kênh bổ trợ cho nhau.

**A.5. Khi ứng dụng đang mở, thông báo có bị hiển thị hai lần?**
Không. Ở tiền cảnh Android không tự hiển thị thông điệp FCM; ứng dụng nhận qua `onMessage` và `PatientHub.deliver` bỏ qua thông báo đã nhận qua SignalR (cùng `notificationId`).

**A.6. Nếu FCM lỗi thì nghiệp vụ gọi số có bị ảnh hưởng?**
Không. FCM được gọi trong dịch vụ nền sau khi request của bác sĩ đã trả về; lỗi chỉ được ghi nhật ký (SRS 9.2). Thông báo vẫn nằm trong bảng `Notifications` để bệnh nhân xem lại.

**A.7. Tệp nào là bí mật?**
Chỉ khoá service account. `google-services.json` chứa thông tin định danh công khai.

**A.8. Làm sao chứng minh thông báo đến khi ứng dụng đã tắt?**
Thực hiện kịch bản 5 và 6 ở Bảng 11.2: vuốt tắt ứng dụng, dùng tài khoản bác sĩ trên web đánh dấu vắng mặt hoặc gọi số, quan sát khay thông báo, chạm vào thông báo để ứng dụng mở đúng màn Hành trình. Với bản web, thực hiện kịch bản 13: đóng tab ứng dụng rồi gọi số, thông báo hiện ở góc màn hình Windows.

**A.9. Người dùng iPhone có nhận được thông báo không?**
Có, qua bản web của ứng dụng, với điều kiện iOS 16.4 trở lên, trang chạy HTTPS và người dùng đã "Thêm vào Màn hình chính" rồi mở từ biểu tượng đó. Safari chỉ cung cấp Push API cho web app đã thêm vào Màn hình chính; mở trong tab thường thì ứng dụng hiện hướng dẫn thay cho nút "Bật thông báo".

**A.10. Bản web khác Android ở điểm nào khi nhận thông báo?**
Trên Android, hệ điều hành (Google Play Services) nhận và hiển thị. Trên web, service worker `firebase-messaging-sw.js` của trình duyệt làm việc đó; ứng dụng phải cung cấp cấu hình `firebaseConfig` và khoá VAPID thay cho `google-services.json`, và chỉ được xin quyền khi người dùng bấm nút. Máy chủ, token, API và bảng dữ liệu dùng chung cho cả hai.

**A.11. VAPID là gì?**
Cặp khoá theo RFC 8292 giúp dịch vụ push của trình duyệt xác minh thông điệp đến từ đúng máy chủ đã đăng ký. Khoá công khai nằm trong ứng dụng web; khoá riêng do Firebase quản lý.

---

## Phụ lục B. Danh mục tệp liên quan

**Bảng B.1.** Tệp được thêm mới hoặc sửa đổi

| Tệp | Loại thay đổi |
|---|---|
| `backend/src/Clinic.Api/Services/PushService.cs` | Thêm mới: `FirebaseOptions`, `IPushSender`, `FcmPushSender`, `NullPushSender`, `PushQueue`, `PushDispatchJob` |
| `backend/src/Clinic.Api/Services/NotificationService.cs` | Xếp hàng FCM trong `Send`; `RegisterPushToken`, `ClearPushToken` |
| `backend/src/Clinic.Api/Controllers/PatientController.cs` | `PUT/DELETE push-token` |
| `backend/src/Clinic.Api/Dtos/PatientDtos.cs` | `PushTokenRequest` |
| `backend/src/Clinic.Api/Program.cs` | Đăng ký dịch vụ FCM |
| `backend/src/Clinic.Api/appsettings.json` | Mục `Firebase` |
| `backend/tests/Clinic.Tests/PushTests.cs`, `QueueTests.cs` | Ca kiểm thử mục 11.1 |
| `mobile_app/lib/core/push/push_service.dart` | Thêm mới |
| `mobile_app/lib/main.dart`, `features/auth/state/auth_controller.dart`, `features/shell/main_shell.dart`, `core/realtime/patient_hub.dart`, `core/network/api_client.dart` | Nối vòng đời, khử trùng, điều hướng |
| `mobile_app/android/settings.gradle.kts`, `android/app/build.gradle.kts` | Plugin Google Services, Kotlin 2.1.0 |
| `mobile_app/android/app/src/main/AndroidManifest.xml` | Quyền `POST_NOTIFICATIONS`, kênh mặc định, tên ứng dụng |
| `mobile_app/android/app/src/main/kotlin/vn/clinic/mobile_app/MainActivity.kt` | Tạo kênh `clinic_queue` |
| `mobile_app/android/app/google-services.json` | Cấu hình Firebase |
| `.gitignore` | Chặn tệp khoá service account |
| `mobile_app/web/firebase-messaging-sw.js` | Thêm mới: service worker Web Push |
| `mobile_app/lib/core/push/web_push_bridge.dart`, `web_push_bridge_web.dart`, `web_push_bridge_stub.dart` | Thêm mới: cầu nối trình duyệt |
| `mobile_app/lib/features/notifications/ui/push_permission_card.dart` | Thêm mới: thẻ "Bật thông báo"; gắn vào `home_tab.dart`, `account_tab.dart` |
| `mobile_app/web/manifest.json`, `mobile_app/web/index.html` | Tên ứng dụng, màu chủ đạo |
| `mobile_app/pubspec.yaml` | Gói `web` |
| `docs/diagrams/src/fcm-01` … `fcm-05-*.puml` | Sơ đồ của tài liệu này |
