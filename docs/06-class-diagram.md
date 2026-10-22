# TÀI LIỆU THIẾT KẾ LỚP

**Đề tài:** Xây dựng hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực cho phòng khám đa khoa

| Thông tin | Nội dung |
|---|---|
| Loại tài liệu | Tài liệu thiết kế lớp (Class Design — Class Diagrams) |
| Phiên bản | 1.0 |
| Ngày cập nhật | 26/09/2026 |
| Nguồn đối chiếu | `backend/src/Clinic.Api` — thư mục `Models`, `Services`, `Controllers`, `Common`, `Hubs`, `BackgroundJobs`, `Dtos` |
| Tài liệu liên quan | `03-system-architecture.md`, `04-erd.md`, `05-sequence-diagrams.md` |

## MỤC LỤC

1. [Giới thiệu](#1-giới-thiệu)
2. [Mô hình miền](#2-mô-hình-miền)
3. [Lớp nghiệp vụ](#3-lớp-nghiệp-vụ)
4. [Lớp trình bày](#4-lớp-trình-bày)
5. [Lớp hạ tầng dùng chung](#5-lớp-hạ-tầng-dùng-chung)
6. [Đối tượng truyền dữ liệu](#6-đối-tượng-truyền-dữ-liệu)
7. [Đánh giá thiết kế](#7-đánh-giá-thiết-kế)
8. [Tài liệu tham khảo](#8-tài-liệu-tham-khảo)

---

## 1. Giới thiệu

### 1.1. Mục đích

Tài liệu trình bày thiết kế lớp của Web API: cấu trúc các lớp theo từng tầng, thuộc tính và phương thức chính, cùng quan hệ giữa các lớp. Tài liệu bổ sung cho góc nhìn kiến trúc (`03-system-architecture.md`) ở mức chi tiết mã nguồn và là cơ sở để đánh giá khả năng bảo trì, kiểm thử của hệ thống.

### 1.2. Ký hiệu

Biểu đồ lớp tuân theo UML 2.5 [1].

**Bảng 1.1.** Ký hiệu sử dụng trong biểu đồ lớp

| Ký hiệu | Ý nghĩa |
|---|---|
| `+`, `-`, `#` | Phạm vi truy cập public, private, protected |
| Gạch chân | Thành viên tĩnh (static) |
| `<<service>>`, `<<controller>>`, `<<record>>`, `<<static>>` | Khuôn mẫu (stereotype) phân loại lớp |
| Đường liền | Liên kết (association), kèm bản số ở hai đầu |
| Đường liền, đầu hình thoi rỗng | Kết tập (aggregation) |
| Đường liền, đầu hình thoi đặc | Hợp thành (composition): đối tượng con bị xóa theo đối tượng cha |
| Đường liền, đầu tam giác rỗng | Kế thừa (generalization) |
| Đường nét đứt, đầu tam giác rỗng | Hiện thực giao diện (realization) |
| Đường nét đứt, đầu mũi tên | Phụ thuộc (dependency), được tiêm qua hàm khởi tạo |

### 1.3. Quy ước trình bày

- Phương thức nghiệp vụ đều là bất đồng bộ và trả về `Task<T>`; biểu đồ ghi trực tiếp kiểu `T` để gọn.
- Tham số định danh người dùng (`doctorId`, `patientId`) luôn được controller lấy từ JWT thông qua `CurrentUser`, không do client cung cấp.
- Tên lớp, thuộc tính, phương thức giữ nguyên như trong mã nguồn C#.

**Bảng 1.2.** Danh mục biểu đồ lớp

| Mã | Biểu đồ | Nội dung |
|---|---|---|
| CD-01 | Mô hình miền | 14 lớp thực thể và quan hệ |
| CD-02 | Kiểu liệt kê và hằng số | 6 kiểu liệt kê, lớp `SettingKeys` |
| CD-03 | Lớp nghiệp vụ | 13 service, lớp tiện ích `VisitMapper` và quan hệ phụ thuộc |
| CD-04 | Lớp trình bày | 15 controller và service tương ứng |
| CD-05 | Hạ tầng dùng chung | Thời gian, người dùng hiện tại, giao dịch, lỗi, thời gian thực, tác vụ nền |
| CD-06 | Đối tượng truyền dữ liệu | DTO của luồng check-in, hàng đợi, khám bệnh, chuyển hàng đợi |

---

## 2. Mô hình miền

### 2.1. Lớp thực thể

<p align="center"><img src="diagrams/cd-01-domain.png" alt="CD-01"></p>
<p align="center"><em>Hình 2.1. Biểu đồ lớp CD-01 — Mô hình miền</em></p>

Các lớp thực thể được thiết kế theo mô hình miền thiếu hành vi (anemic domain model): chỉ chứa dữ liệu và thuộc tính điều hướng, toàn bộ quy tắc nghiệp vụ đặt tại lớp service (mục 3). Lựa chọn này giữ cho thực thể ánh xạ trực tiếp sang bảng thông qua EF Core [2] và tập trung quy tắc về một tầng để dễ kiểm thử. Đánh đổi của cách làm này được phân tích tại mục 7.

Biểu đồ chỉ liệt kê các thuộc tính tiêu biểu; đặc tả đầy đủ kiểu dữ liệu, độ dài và ràng buộc của từng cột được trình bày trong `04-erd.md`.

### 2.2. Kiểu liệt kê và hằng số

<p align="center"><img src="diagrams/cd-02-enums.png" alt="CD-02"></p>
<p align="center"><em>Hình 2.2. Biểu đồ lớp CD-02 — Kiểu liệt kê và hằng số</em></p>

`AppointmentStatus` và `VisitStatus` là hai kiểu liệt kê trung tâm, xác định vòng đời của lịch hẹn và lượt khám (xem `04-erd.md` mục 7). Lớp tĩnh `SettingKeys` định nghĩa tên và giá trị mặc định của các tham số vận hành, bảo đảm hệ thống hoạt động đúng ngay cả khi bảng `SystemSettings` chưa có dữ liệu.

---

## 3. Lớp nghiệp vụ

<p align="center"><img src="diagrams/cd-03-services.png" alt="CD-03"></p>
<p align="center"><em>Hình 3.1. Biểu đồ lớp CD-03 — Lớp nghiệp vụ</em></p>

Mọi service đều phụ thuộc `ClinicDbContext`, và phần lớn phụ thuộc `IClock` hoặc `SessionTime` (mục 5); các phụ thuộc này không được vẽ để biểu đồ dễ đọc. Service được đăng ký với vòng đời `Scoped` — một thể hiện cho mỗi yêu cầu HTTP — và dùng chung một `DbContext` trong phạm vi yêu cầu đó.

`QueueService` là lớp trung tâm của hệ thống: được `CheckinService`, `ExamService` và `PatientService` sử dụng để phân bác sĩ, cấp số và phát sự kiện cập nhật hàng đợi. Việc tập trung toàn bộ thao tác thay đổi hàng đợi vào một lớp bảo đảm các quy tắc BR-05 đến BR-09 và BR-12 chỉ được hiện thực tại một nơi.

**Bảng 3.1.** Trách nhiệm của các lớp nghiệp vụ

| Lớp | Chức năng (PRD) | Quy tắc thực thi |
|---|---|---|
| `AuthService` | BN-01, TN-01, BS-01 | Băm mật khẩu PBKDF2, từ chối tài khoản bị khóa, phát hành JWT |
| `BookingService` | BN-03 | BR-01, BR-02 (trong giao dịch), sinh mã QR theo BR-03 |
| `CheckinService` | TN-02 | BR-03; gọi BR-05, BR-06 trong cùng giao dịch |
| `QueueService` | BS-02, QT-02 (chuyển hàng đợi) | BR-05 đến BR-09, BR-12; thông báo "sắp đến lượt" |
| `ExamService` | BS-03, BN-05 | BR-10; kiểm tra miền giá trị sinh hiệu |
| `FileService` | BS-04 | BR-11, NFR-08; kiểm tra quyền tải tệp |
| `NotificationService` | NFR-03 | Lưu và phát thông báo; lỗi phát không làm gián đoạn nghiệp vụ |
| `PatientService` | BN-02, BN-04, BN-05 | BR-13 |
| `PatientRecordService` | Hồ sơ bệnh nhân (mở rộng) | Số CCCD duy nhất; tra cứu họ tên không dấu |
| `SettingsService` | QT-02 (tham số vận hành) | Đọc tham số khi chạy, có giá trị mặc định |
| `StaffAccountService` | QT-01 | Không trùng số điện thoại; không tạo tài khoản quản trị |
| `MasterDataService` | QT-02 | Chuyên khoa, bác sĩ, dịch vụ CLS |
| `ShiftService` | QT-02 | FR-QT-03; không hạ ngưỡng thấp hơn số lịch đã đặt (`QUOTA_BELOW_BOOKED`) |
| `VisitMapper` | — | Chuyển thực thể sang DTO, thứ tự hàng đợi, tính tuổi và BMI |

---

## 4. Lớp trình bày

<p align="center"><img src="diagrams/cd-04-controllers.png" alt="CD-04"></p>
<p align="center"><em>Hình 4.1. Biểu đồ lớp CD-04 — Lớp trình bày</em></p>

Các controller kế thừa `ControllerBase` của ASP.NET Core và được thiết kế mỏng: nhận yêu cầu, lấy định danh người dùng từ `CurrentUser`, gọi service và trả về DTO; không chứa câu lệnh rẽ nhánh nghiệp vụ. Phân quyền được khai báo bằng thuộc tính `[Authorize(Roles = …)]` ở mức lớp. Danh sách điểm cuối (endpoint) của từng controller được trình bày trong `02-api.md`.

---

## 5. Lớp hạ tầng dùng chung

<p align="center"><img src="diagrams/cd-05-infrastructure.png" alt="CD-05"></p>
<p align="center"><em>Hình 5.1. Biểu đồ lớp CD-05 — Hạ tầng dùng chung</em></p>

**Bảng 5.1.** Vai trò của các lớp hạ tầng

| Lớp | Vai trò | Lý do tách riêng |
|---|---|---|
| `IClock`, `SystemClock` | Cung cấp thời điểm hiện tại | Kiểm thử dùng `FakeClock` để đặt thời gian tùy ý; trình diễn dùng `DemoNow` để giả lập giờ khám |
| `SessionTime` | Xác định buổi hiện tại và buổi đã kết thúc | Quy tắc khung giờ dùng chung cho đặt lịch, check-in, hết hạn, hàng đợi |
| `CurrentUser` | Đọc claim của JWT | Bảo đảm định danh người dùng luôn lấy từ mã thông báo (BR-13) |
| `Tx` | Giao dịch `Serializable` và thử lại khi bế tắc | Dùng chung cho BR-02, BR-05, BR-09, BR-12 |
| `AppException`, `ErrorCode`, `ErrorHandlingMiddleware` | Lỗi nghiệp vụ có mã, chuyển thành `{ code, message }` | Giao diện hiển thị thông điệp; kiểm thử so sánh mã lỗi |
| `IRealtimeNotifier`, `RealtimeNotifier` | Phát sự kiện thời gian thực | Service không phụ thuộc trực tiếp SignalR; kiểm thử thay bằng `FakeNotifier` |
| `QueueHub` | Gán nhóm theo claim khi kết nối | Client không tự chọn nhóm (BR-13) |
| `ExpireAppointmentsJob`, `RecheckReminderJob` | Tác vụ định kỳ 1 phút và 30 phút | Logic đặt trong phương thức tĩnh `RunOnce` để kiểm thử gọi trực tiếp |

Dự án kiểm thử (`tests/Clinic.Tests`) cung cấp các lớp thay thế: `FakeClock` hiện thực `IClock`, `FakeNotifier` hiện thực `IRealtimeNotifier`, `FakeUser` dựng `CurrentUser` từ claim, và `DbFixture` khởi tạo lại CSDL kiểm thử.

---

## 6. Đối tượng truyền dữ liệu

<p align="center"><img src="diagrams/cd-06-dtos.png" alt="CD-06"></p>
<p align="center"><em>Hình 6.1. Biểu đồ lớp CD-06 — Đối tượng truyền dữ liệu của luồng trọng tâm</em></p>

DTO được khai báo dưới dạng `record` bất biến và tách khỏi thực thể nhằm hai mục đích: không để lộ trường nội bộ (ví dụ `QrToken` chỉ được trả về khi lịch hẹn còn hiệu lực), và giữ hợp đồng API ổn định khi lược đồ CSDL thay đổi. Biểu đồ chỉ trình bày nhóm DTO của luồng check-in, hàng đợi, khám bệnh và chuyển hàng đợi, với các trường tiêu biểu; danh sách đầy đủ tại thư mục `Dtos/`.

---

## 7. Đánh giá thiết kế

**Bảng 7.1.** Đánh giá thiết kế lớp theo các nguyên tắc thiết kế hướng đối tượng

| Nguyên tắc | Mức độ đáp ứng | Minh chứng |
|---|---|---|
| Đơn trách nhiệm (SRP) | Đáp ứng | Mỗi service phụ trách một nhóm chức năng; controller chỉ điều phối |
| Đảo ngược phụ thuộc (DIP) | Đáp ứng một phần | Thời gian và kênh thời gian thực được trừu tượng hóa qua `IClock`, `IRealtimeNotifier`; service phụ thuộc trực tiếp lớp cụ thể của nhau và `ClinicDbContext` |
| Khả năng kiểm thử | Đáp ứng | 20 ca kiểm thử khởi tạo service trực tiếp với lớp thay thế, chạy trên SQL Server thật để kiểm chứng xử lý đồng thời |
| Tập trung quy tắc nghiệp vụ | Đáp ứng | Quy tắc BR-01 đến BR-13 nằm trong tầng service, có chú thích mã quy tắc |

Hạn chế đã nhận diện: mô hình miền thiếu hành vi khiến việc chuyển trạng thái không được đóng gói trong thực thể; bất kỳ service nào cũng có thể gán trực tiếp `Visit.Status`. Hệ thống giảm thiểu rủi ro này bằng cách tập trung mọi thao tác chuyển trạng thái lượt khám vào `QueueService` và `ExamService`, đồng thời dùng ràng buộc CSDL làm lớp bảo vệ cuối. Nếu mở rộng quy mô, có thể chuyển các phương thức chuyển trạng thái vào lớp `Visit` theo hướng thiết kế hướng miền (Domain-Driven Design) [3].

---

## 8. Tài liệu tham khảo

[1] Object Management Group, *OMG Unified Modeling Language (OMG UML), Version 2.5.1*, 2017.

[2] Microsoft, "Entity Framework Core documentation," Microsoft Learn.

[3] E. Evans, *Domain-Driven Design: Tackling Complexity in the Heart of Software*, Addison-Wesley, 2003.

[4] R. C. Martin, *Clean Architecture: A Craftsman's Guide to Software Structure and Design*, Prentice Hall, 2017.
