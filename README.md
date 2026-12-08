# TL Health - Y Tế Số

**Hệ thống đặt lịch khám trực tuyến và quản lý hàng đợi theo thời gian thực cho phòng khám đa khoa**

![ASP.NET Core](https://img.shields.io/badge/ASP.NET_Core-9.0-512BD4)
![React](https://img.shields.io/badge/React-19-61DAFB)
![Flutter](https://img.shields.io/badge/Flutter-3.29-02569B)
![SQL Server](https://img.shields.io/badge/SQL_Server-2022-CC2927)
![SignalR](https://img.shields.io/badge/Real--time-SignalR-512BD4)
![Tests](https://img.shields.io/badge/Tests-95%20%2B%2026%20%2B%20E2E%2014%20passed-brightgreen)

> Đồ án tốt nghiệp ngành Công nghệ Thông tin — Trường Đại học Kiến trúc Đà Nẵng, năm 2026
> Sinh viên thực hiện: **Đỗ Thành Linh** (lớp 22CT1) · Giảng viên hướng dẫn: **TS. Lâm Tùng Giang**

---

## Mục lục

1. [Giới thiệu](#1-giới-thiệu)
2. [Video demo](#2-video-demo)
3. [Mục tiêu](#3-mục-tiêu)
4. [Chức năng](#4-chức-năng)
5. [Mô hình hàng đợi hai giai đoạn](#5-mô-hình-hàng-đợi-hai-giai-đoạn)
6. [Kiến trúc hệ thống](#6-kiến-trúc-hệ-thống)
7. [Công nghệ sử dụng](#7-công-nghệ-sử-dụng)
8. [Cấu trúc thư mục](#8-cấu-trúc-thư-mục)
9. [Cài đặt và chạy trên máy](#9-cài-đặt-và-chạy-trên-máy)
10. [Tài khoản mẫu](#10-tài-khoản-mẫu)
11. [Kiểm thử](#11-kiểm-thử)
12. [Triển khai](#12-triển-khai)
13. [Quy trình làm việc với Git](#13-quy-trình-làm-việc-với-git)
14. [Hạn chế và hướng phát triển](#14-hạn-chế-và-hướng-phát-triển)
15. [Tác giả](#15-tác-giả)
16. [Lưu ý](#16-lưu-ý)

---

## 1. Giới thiệu

TL Health là hệ thống đặt lịch khám trực tuyến kết hợp quản lý hàng đợi theo thời gian thực, được xây dựng trong khuôn khổ đồ án tốt nghiệp.

Hệ thống số hóa quy trình khám bệnh tại phòng khám đa khoa: bệnh nhân đặt lịch trên điện thoại, đến quầy tiếp nhận quét mã QR để xác nhận có mặt và được phân bác sĩ, sau đó theo dõi lượt khám của mình theo thời gian thực cho tới khi nhận kết luận, đơn thuốc và kết quả cận lâm sàng.

Hệ thống gồm hai phần mềm dùng chung một Web API:

- **Ứng dụng di động TL Health** dành cho bệnh nhân (Android và bản web PWA).
- **Website nghiệp vụ** dành cho nhân viên tiếp nhận, bác sĩ, kỹ thuật viên cận lâm sàng và quản trị viên; kèm màn hình cửa phòng khám hiện số được mời và đọc loa.

Trọng tâm của đề tài là **mô hình hàng đợi hai giai đoạn**: tách việc giữ chỗ khi đặt lịch với việc xếp lượt khám khi bệnh nhân thực sự có mặt, để hàng đợi tại phòng khám phản ánh đúng những người đang ở đó.

## 2. Video demo

Video trình diễn trọn quy trình: đặt lịch trên ứng dụng, check-in tại quầy, bác sĩ gọi số và khám, chỉ định cận lâm sàng, trả kết quả về ứng dụng bệnh nhân.

[![Video demo TL Health](https://img.youtube.com/vi/s_Oe9pBCnEw/hqdefault.jpg)](https://youtu.be/s_Oe9pBCnEw)

## 3. Mục tiêu

- Bệnh nhân chủ động đặt lịch khám trực tuyến, biết trước giờ nên có mặt.
- Kiểm soát số lượt nhận khám theo từng buổi của từng chuyên khoa.
- Tự động phân bác sĩ và xếp lượt khám khi bệnh nhân đến quầy.
- Cập nhật trạng thái khám bệnh theo thời gian thực trên mọi màn hình.
- Số hóa phiếu khám, đơn thuốc và kết quả cận lâm sàng.
- Giảm thời gian chờ tại phòng khám và giảm việc ghi chép thủ công.

## 4. Chức năng

| Người dùng | Phần mềm | Chức năng chính |
|---|---|---|
| **Bệnh nhân** | Ứng dụng di động | Đăng ký, khai hồ sơ sức khỏe; đặt lịch theo chuyên khoa, ngày, buổi (hoặc chọn "chưa biết khám khoa nào" và mô tả triệu chứng); nhận mã QR, số thứ tự, giờ khám dự kiến và giờ nên có mặt; theo dõi số đang gọi và số người phía trước; nhận thông báo sắp đến lượt, được gọi, được chỉ định cận lâm sàng, đã đủ kết quả cận lâm sàng; khi đi làm cận lâm sàng, đưa mã QR cho kỹ thuật viên quét và theo dõi trạng thái từng chỉ định; xem kết luận, đơn thuốc, tệp cận lâm sàng (kể cả khi mất mạng); xem lịch sử khám và lịch tái khám |
| **Nhân viên tiếp nhận** | Website nghiệp vụ | Quét mã QR để check-in, nhập mã lịch hẹn khi không quét được; hệ thống tự phân bác sĩ dự kiến khám được sớm nhất; in phiếu số; đăng ký khám tại quầy cho người chưa đặt lịch (kể cả người không dùng ứng dụng, không có số điện thoại), in phiếu hẹn; chọn hoặc đổi chuyên khoa cho bệnh nhân chưa rõ khoa; đánh dấu đối tượng ưu tiên; hủy lịch giúp bệnh nhân; tra cứu hồ sơ; cấp lại mật khẩu; mở màn hình cửa phòng cho từng phòng khám |
| **Bác sĩ** | Website nghiệp vụ | Xem hàng đợi thời gian thực; gọi số (phím F9), gọi lại khi người bệnh chưa vào phòng, xác nhận có mặt, xử lý vắng mặt; lập phiếu khám (sinh hiệu, chẩn đoán, kết luận, đơn thuốc, hẹn tái khám) có tự lưu nháp; chỉ định cận lâm sàng; xem kết quả cận lâm sàng theo từng chỉ định, cập nhật trực tiếp; tra cứu lịch sử khám |
| **Kỹ thuật viên cận lâm sàng** | Website nghiệp vụ | Xem danh sách chờ của nhóm phòng (Xét nghiệm, Chẩn đoán hình ảnh, Thăm dò chức năng); quét mã QR trên ứng dụng người bệnh hoặc nhập mã lịch hẹn để tiếp nhận; tải tệp PDF hoặc ảnh, ghi kết quả tóm tắt và trả kết quả; ghi nhận không thực hiện kèm lý do. Đủ kết quả thì người bệnh tự về hàng đợi khám lần 2 |
| **Màn hình cửa phòng** | Website (tài khoản quầy) | Mỗi phòng khám một màn hình: danh sách chờ (số và họ tên rút gọn), số đang mời rất to, âm báo và đọc loa tiếng Việt khi bác sĩ gọi hoặc gọi lại |
| **Quản trị viên** | Website nghiệp vụ | Quản lý tài khoản nhân viên (gồm kỹ thuật viên và nhóm phòng phụ trách), chuyên khoa, bác sĩ, phòng khám, dịch vụ cận lâm sàng; xếp lịch trực và số lượt nhận theo buổi; cấu hình tham số vận hành; xử lý bác sĩ nghỉ đột xuất và chuyển hàng đợi sang bác sĩ khác |
| **Hệ thống** | Tác vụ nền | Hủy lịch quá hạn không đến, nhắc giờ có mặt, nhắc tái khám, đóng lượt khám còn chờ kết quả cận lâm sàng của ngày trước, gửi thông báo đẩy |

## 5. Mô hình hàng đợi hai giai đoạn

```
  Giai đoạn 1: ĐẶT LỊCH (từ xa)              Giai đoạn 2: ĐIỀU PHỐI (tại phòng khám)
┌──────────────────────────────┐            ┌──────────────────────────────────┐
│ Chọn chuyên khoa, ngày, buổi │            │ Quét mã QR tại quầy tiếp nhận    │
│ Kiểm tra số lượt còn nhận    │  có mặt    │ Phân bác sĩ khám được sớm nhất   │
│ Cấp số thứ tự, mã QR         │ ─────────▶ │ Xếp lượt: ưu tiên → giờ hẹn      │
│ Báo giờ nên có mặt           │            │ Gọi số, khám, cận lâm sàng       │
└──────────────────────────────┘            └──────────────────────────────────┘
```

**Giai đoạn 1 — Đặt lịch.** Bệnh nhân chọn chuyên khoa, ngày và buổi khám. Hệ thống kiểm tra buổi đó còn nhận hay đã đủ số lượt, sau đó cấp số thứ tự và mã QR. Giờ khám dự kiến được tính từ số thứ tự, số bác sĩ trực trong buổi và thời lượng khám trung bình; giờ nên có mặt sớm hơn giờ khám dự kiến một khoảng do quản trị viên cấu hình. Ở giai đoạn này bệnh nhân mới giữ chỗ trong buổi, chưa đứng trong hàng chờ của bác sĩ nào.

**Giai đoạn 2 — Điều phối khám.** Khi bệnh nhân đến quầy và được quét mã QR, hệ thống phân bác sĩ dự kiến khám được sớm nhất trong chuyên khoa (thời điểm bác sĩ xong người đang khám cộng số người đang chờ nhân thời lượng khám trung bình) và đưa bệnh nhân vào hàng chờ của bác sĩ đó. Mỗi bác sĩ chỉ gọi hàng của mình, trong buổi có lịch trực; chỉ khi bác sĩ nghỉ đột xuất thì hàng chờ mới được chuyển sang bác sĩ khác. Thứ tự khám: đối tượng ưu tiên lên trước; những người còn lại xếp theo giờ hẹn nếu đến sớm, đúng giờ hoặc trễ không quá 5 phút (quản trị viên cấu hình được), trễ hơn thì xếp theo giờ check-in. Nhờ vậy đến sớm không được khám sớm hơn giờ hẹn, còn người đến muộn không chen lên trước người đến đúng giờ. Lịch hẹn quá hạn mà bệnh nhân không đến sẽ tự hủy và không chiếm chỗ trong hàng chờ.

Cách tách này giúp phân biệt người **đã đặt lịch** với người **thực sự có mặt**: người đến muộn hoặc không đến không làm tắc hàng chờ, còn bác sĩ luôn thấy đúng danh sách người đang ở phòng khám.

## 6. Kiến trúc hệ thống

```
┌────────────────────────┐   ┌────────────────────────┐
│ Ứng dụng bệnh nhân     │   │ Website nghiệp vụ      │
│ Flutter (Android, PWA) │   │ React 19 (SPA)         │
└────────────┬───────────┘   └────────────┬───────────┘
             │  REST/JSON + SignalR (WebSocket), JWT
             ▼                            ▼
    ┌───────────────────────────────────────────────┐
    │ Caddy: HTTPS, phục vụ tệp tĩnh, reverse proxy │
    └───────────────────────┬───────────────────────┘
                            ▼
    ┌───────────────────────────────────────────────┐      ┌──────────────┐
    │ Web API ASP.NET Core 9                        │─────▶│ Firebase FCM │
    │ Controller → Service → EF Core; QueueHub      │      └──────────────┘
    │ Tác vụ nền: hết hạn lịch, nhắc giờ, tái khám  │
    └───────────────────────┬───────────────────────┘
                            ▼
                   ┌─────────────────┐
                   │ SQL Server 2022 │
                   └─────────────────┘
```

Hai vấn đề kỹ thuật được giải quyết trong kiến trúc:

- **Cập nhật thời gian thực.** Máy chủ dùng SignalR để báo cho các màn hình biết dữ liệu vừa thay đổi; màn hình nhận tín hiệu thì tải lại dữ liệu mới qua REST. Nhờ vậy mọi màn hình luôn hiển thị cùng một trạng thái, tự kết nối lại khi rớt mạng mà không bỏ sót thay đổi. Khi ứng dụng bệnh nhân chạy nền, thông báo được gửi qua Firebase Cloud Messaging.
- **Đúng dữ liệu khi nhiều người thao tác cùng lúc.** Đặt lịch, check-in, gọi số, chuyển hàng đợi và hủy lịch chạy trong giao dịch mức `Serializable` có thử lại, kết hợp chỉ mục duy nhất có điều kiện trong SQL Server, nên không thể có hai người trùng một số hoặc vượt số lượt của buổi.

## 7. Công nghệ sử dụng

| Thành phần | Công nghệ |
|---|---|
| Web API | .NET 9, ASP.NET Core Web API, Entity Framework Core 9 (code-first, migration), SignalR, JWT Bearer, Swagger (chỉ bật khi phát triển) |
| Cơ sở dữ liệu | SQL Server (bản Express khi phát triển, bản 2022 chạy trong container khi vận hành) |
| Website nghiệp vụ | React 19, Vite 8, React Router 7, Tailwind CSS 4, `@microsoft/signalr`, `@zxing/browser` (quét mã QR bằng webcam) |
| Ứng dụng bệnh nhân | Flutter 3.29.3 (Dart 3.7), `provider`, `http`, `signalr_netcore`, `qr_flutter`, `pdfrx`, `flutter_secure_storage` |
| Thông báo đẩy | Firebase Cloud Messaging (FirebaseAdmin phía máy chủ, `firebase_messaging` phía ứng dụng) |
| Kiểm thử | xUnit chạy trên SQL Server thật, `flutter_test`, oxlint |
| Triển khai | Docker Compose, Caddy (HTTPS tự động), GitHub Actions, GitHub Container Registry, VPS Ubuntu |

## 8. Cấu trúc thư mục

```
.
├── backend/                    Web API ASP.NET Core 9
│   ├── src/Clinic.Api/
│   │   ├── Controllers/        Điểm vào REST cho từng vai trò (quản trị nằm trong Admin/)
│   │   ├── Services/           Nghiệp vụ: đặt lịch, check-in, hàng đợi, phiếu khám, cận lâm sàng, lịch trực…
│   │   ├── Data/               ClinicDbContext, migration, dữ liệu mẫu
│   │   ├── Models/, Dtos/      Thực thể CSDL và dữ liệu trao đổi qua API
│   │   ├── Hubs/               QueueHub (SignalR)
│   │   ├── BackgroundJobs/     Tác vụ chạy định kỳ
│   │   └── Common/             Đồng hồ hệ thống, mã lỗi, cấu hình
│   └── tests/Clinic.Tests/     Kiểm thử xUnit
├── web/                        Website nghiệp vụ React
├── mobile_app/                 Ứng dụng bệnh nhân Flutter
├── e2e/                        Kiểm thử đầu cuối Playwright (cổng 5099/5174/8099, CSDL riêng)
├── deploy/                     docker-compose.yml, Caddyfile, các script triển khai và sao lưu
└── .github/workflows/          ci.yml, deploy.yml, release-apk.yml
```

## 9. Cài đặt và chạy trên máy

**Yêu cầu:** .NET SDK 9, SQL Server (bản Express là đủ), Node.js 22, Flutter 3.29.3 (cần thêm Android SDK nếu chạy máy ảo Android). Firebase là tùy chọn.

### 9.1. Web API

```bash
cd backend
dotnet run --project src/Clinic.Api --launch-profile http
```

API chạy ở `http://localhost:5088`, tài liệu Swagger ở `http://localhost:5088/swagger`. Ở lần chạy đầu, API tự tạo cơ sở dữ liệu `ClinicQueue`, áp dụng migration và nạp dữ liệu mẫu.

Chuỗi kết nối mặc định trỏ tới `localhost\SQLEXPRESS01`. Nếu máy dùng thể hiện SQL Server khác, đặt biến môi trường trước khi chạy (ví dụ trên PowerShell):

```powershell
$env:ConnectionStrings__Default = "Server=localhost;Database=ClinicQueue;Trusted_Connection=True;TrustServerCertificate=True"
```

Để trình diễn ngoài giờ khám, đặt thời điểm giả lập; đồng hồ hệ thống bắt đầu từ thời điểm này và chạy tiếp theo thời gian thật:

```powershell
$env:Clinic__DemoNow = "2026-11-12T09:00:00"
```

### 9.2. Website nghiệp vụ

```bash
cd web
npm ci
npm run dev
```

Website chạy ở `http://localhost:5173` và tự chuyển các yêu cầu `/api`, `/hubs` sang Web API ở cổng 5088.

### 9.3. Ứng dụng bệnh nhân

```bash
cd mobile_app
flutter pub get
flutter run                     # máy ảo Android, gọi API qua http://10.0.2.2:5088
flutter run -d chrome           # bản web, gọi API qua http://localhost:5088
flutter run --dart-define=API_BASE_URL=http://192.168.1.10:5088   # điện thoại thật cùng mạng LAN
```

### 9.4. Thông báo đẩy (tùy chọn)

Khóa Firebase không được đưa lên Git. Khi thiếu khóa, hệ thống vẫn chạy đầy đủ và chỉ cập nhật qua SignalR lúc ứng dụng đang mở.

- **Web API:** tải khóa tài khoản dịch vụ (service account) từ Firebase Console, đặt tại `backend/src/Clinic.Api/App_Data/firebase-service-account.json` (đường dẫn cấu hình ở `Firebase:CredentialsPath`).
- **Ứng dụng bệnh nhân:** đặt `google-services.json` cho Android và cấu hình Web Push theo [mobile_app/README.md](mobile_app/README.md).

## 10. Tài khoản mẫu

Chỉ có khi bật nạp dữ liệu mẫu (`Clinic:SeedDemoData = true`, mặc định bật ở môi trường phát triển, tắt ở môi trường vận hành).

| Vai trò | Số điện thoại | Mật khẩu |
|---|---|---|
| Quản trị viên | `0900000001` | `clinic@2026` |
| Nhân viên tiếp nhận | `0901111222` | `clinic@2026` |
| Bác sĩ (BS01, khoa Nội) | `0902222111` | `clinic@2026` |
| Kỹ thuật viên Xét nghiệm | `0903333111` | `clinic@2026` |
| Kỹ thuật viên Chẩn đoán hình ảnh | `0903333222` | `clinic@2026` |
| Kỹ thuật viên Thăm dò chức năng | `0903333333` | `clinic@2026` |
| Bệnh nhân | `0912345678` | `123456` |

Dữ liệu mẫu gồm 7 chuyên khoa, 10 bác sĩ, 10 bệnh nhân và 10 dịch vụ cận lâm sàng. Lịch trực 7 ngày tới được tự bổ sung mỗi lần API khởi động.

## 11. Kiểm thử

Kiểm thử tự động tập trung vào các quy tắc nghiệp vụ và những tình huống dễ sai khi nhiều người thao tác cùng lúc:

- Giới hạn số lượt nhận của buổi, cấp số thứ tự không trùng.
- 5 người cùng giành 1 suất cuối cùng: chỉ đúng 1 người đặt được.
- 10 lượt check-in song song; quét trùng một mã QR.
- Hủy lịch đúng lúc bệnh nhân đang check-in.
- Phân bác sĩ dự kiến khám được sớm nhất; bác sĩ chỉ gọi hàng của mình trong buổi có lịch trực; gọi số, gọi lại, vắng mặt, chuyển hàng đợi khi bác sĩ nghỉ.
- Xếp lượt theo giờ hẹn, trễ không quá 5 phút vẫn giữ chỗ, trễ hơn thì xếp theo giờ check-in.
- Kỹ thuật viên cận lâm sàng: chỉ thao tác chỉ định của phòng mình, khóa kết quả đã trả, đủ kết quả thì người bệnh tự về hàng đợi; đóng lượt bỏ dở cuối ngày.
- Màn hình cửa phòng: chỉ hiện số và họ tên rút gọn.

Kiểm thử đầu cuối (E2E) bằng Playwright trong thư mục `e2e/`: tự dựng Web API, website, ứng dụng bản web và một CSDL sạch, rồi đi qua giao diện thật của cả ba phần mềm: trọn lượt khám có cận lâm sàng (đặt lịch → check-in → gọi số → kỹ thuật viên trả kết quả → kết luận), phân quyền theo vai trò, vắng mặt hai lần, màn hình cửa phòng, quầy tiếp đón (chưa rõ khoa, ưu tiên, hủy hộ), chuyển hàng đợi, người bệnh tự hủy lịch, giờ hẹn và giờ đến với 5 phút trễ cho phép.

```bash
# Web API: cần SQL Server; dùng CSDL khác thì đặt biến TEST_DB
dotnet test backend/Clinic.sln

# Ứng dụng bệnh nhân
cd mobile_app && flutter analyze && flutter test

# Website nghiệp vụ
cd web && npm run lint && npm run build

# Kiểm thử đầu cuối (cần SQL Server, .NET, Node.js, Flutter, Google Chrome)
# CSDL ClinicQueue_E2E được tạo lại mỗi lần chạy; đổi máy chủ SQL bằng biến E2E_SQL_SERVER
cd e2e && npm install && npm test
```

Kết quả chạy ngày 06/12/2026: Web API đạt **95/95** ca, ứng dụng bệnh nhân đạt **26/26** ca, kiểm thử đầu cuối đạt **14/14** kịch bản. GitHub Actions chạy lại kiểm thử Web API, ứng dụng và website mỗi khi có commit đẩy lên; bộ E2E hiện chạy trên máy cục bộ, chưa đưa vào CI.

## 12. Triển khai

Môi trường vận hành chạy trên một VPS bằng Docker Compose với ba container: `db` (SQL Server 2022), `api` (Web API) và `edge` (Caddy, tự cấp chứng chỉ HTTPS, phục vụ website và bản PWA).

| Địa chỉ | Dành cho |
|---|---|
| `https://quanly.<tên miền>` | Website nghiệp vụ |
| `https://benhnhan.<tên miền>` | Ứng dụng bệnh nhân bản web (PWA) |
| `https://api.<tên miền>` | Web API cho ứng dụng Android |

Quy trình tự động bằng GitHub Actions:

| Workflow | Khi nào chạy | Việc thực hiện |
|---|---|---|
| **CI** (`ci.yml`) | Đẩy lên `backend`, `web`, `app` hoặc mở pull request | Build và kiểm thử phần có thay đổi |
| **Deploy** (`deploy.yml`) | Hợp nhất vào `main` | Chạy toàn bộ CI, build image đẩy lên GHCR, triển khai lên VPS, kiểm tra `/health`, tự quay về bản cũ nếu lỗi |
| **Release APK** (`release-apk.yml`) | Đẩy tag `v*` (ví dụ `v1.2.1`) | Build APK và đính kèm vào [GitHub Releases](https://github.com/ThanhLinhIT/DO_AN_TOT_NGHIEP_2026/releases) |

Các script chuẩn bị VPS, triển khai và sao lưu cơ sở dữ liệu nằm trong thư mục [deploy/](deploy/).

## 13. Quy trình làm việc với Git

| Nhánh | Nội dung |
|---|---|
| `main` | Bản ổn định; mỗi lần hợp nhất vào đây đều chạy lại toàn bộ kiểm thử rồi mới triển khai |
| `backend` | Web API và kiểm thử |
| `web` | Website nghiệp vụ |
| `app` | Ứng dụng bệnh nhân |

Thông điệp commit theo dạng [Conventional Commits](https://www.conventionalcommits.org/): `feat(backend): …`, `fix(web): …`, `docs: …`. Phiên bản phát hành đánh tag theo dạng `vX.Y.Z`.

Không đưa bí mật lên Git: khóa Firebase, `google-services.json`, tệp `.env` và thư mục `App_Data/` đều đã nằm trong `.gitignore`.

Tài liệu riêng của từng phần: [web/README.md](web/README.md), [web/DESIGN.md](web/DESIGN.md) (quy chuẩn giao diện website), [mobile_app/README.md](mobile_app/README.md).

## 14. Hạn chế và hướng phát triển

**Hạn chế**

- Hệ thống mới được kiểm thử với dữ liệu mẫu, chưa vận hành tại một phòng khám thực tế.
- Giờ khám dự kiến dựa trên thời lượng khám trung bình cố định do quản trị viên cấu hình, chưa phản ánh tốc độ khám thực tế của từng bác sĩ.
- Chưa có chức năng thanh toán viện phí và chưa kết nối bảo hiểm y tế.
- Ứng dụng bệnh nhân mới phát hành bản Android và bản web, chưa có bản iOS.

**Hướng phát triển**

- Thử nghiệm tại phòng khám thực tế để đánh giá cách phân bác sĩ và xếp lượt khám.
- Ước lượng thời gian khám từ dữ liệu lịch sử của từng bác sĩ, từng chuyên khoa.
- Kết nối máy xét nghiệm và hệ thống LIS/PACS để kết quả cận lâm sàng về tự động thay vì kỹ thuật viên tải tệp.
- Tích hợp thanh toán trực tuyến và kết nối với hệ thống thông tin bệnh viện (HIS) theo chuẩn HL7 FHIR.
- Phát hành bản iOS.

## 15. Tác giả

| | |
|---|---|
| Sinh viên thực hiện | Đỗ Thành Linh — lớp 22CT1 |
| Giảng viên hướng dẫn | TS. Lâm Tùng Giang |
| Đơn vị | Khoa Công nghệ Thông tin, Trường Đại học Kiến trúc Đà Nẵng |
| Loại dự án | Đồ án tốt nghiệp, năm 2026 |

## 16. Lưu ý

Dự án được phát triển phục vụ mục đích học tập và nghiên cứu. Hệ thống chưa được đánh giá hoặc chứng nhận để sử dụng chính thức trong môi trường khám chữa bệnh thực tế. Dữ liệu mẫu trong mã nguồn là dữ liệu giả lập, không phải thông tin của người bệnh thật.
