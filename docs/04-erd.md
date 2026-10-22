# TÀI LIỆU THIẾT KẾ CƠ SỞ DỮ LIỆU

**Đề tài:** Xây dựng hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực cho phòng khám đa khoa

| Thông tin | Nội dung |
|---|---|
| Loại tài liệu | Tài liệu thiết kế cơ sở dữ liệu (Database Design Document) |
| Phiên bản | 1.1 |
| Ngày cập nhật | 06/10/2026 |
| Nguồn đối chiếu | `backend/src/Clinic.Api/Models/*.cs`, `Data/ClinicDbContext.cs`, migration `Init`, `PatientRecordAndVitals`, `PerformanceIndexes`, `ClsFileContentInDatabase` |
| Tài liệu liên quan | SRS v2.1 mục 8 [2]; `03-system-architecture.md`, `06-class-diagram.md` |

## MỤC LỤC

1. [Giới thiệu](#1-giới-thiệu)
2. [Mô hình thực thể – liên kết tổng quát](#2-mô-hình-thực-thể--liên-kết-tổng-quát)
3. [Mô hình dữ liệu vật lý](#3-mô-hình-dữ-liệu-vật-lý)
4. [Đặc tả quan hệ](#4-đặc-tả-quan-hệ)
5. [Ràng buộc toàn vẹn và chỉ mục](#5-ràng-buộc-toàn-vẹn-và-chỉ-mục)
6. [Miền giá trị liệt kê và tham số vận hành](#6-miền-giá-trị-liệt-kê-và-tham-số-vận-hành)
7. [Vòng đời trạng thái](#7-vòng-đời-trạng-thái)
8. [Đối chiếu với yêu cầu dữ liệu của SRS](#8-đối-chiếu-với-yêu-cầu-dữ-liệu-của-srs)
9. [Tài liệu tham khảo](#9-tài-liệu-tham-khảo)

---

## 1. Giới thiệu

### 1.1. Mục đích

Tài liệu đặc tả thiết kế cơ sở dữ liệu của hệ thống: các thực thể, thuộc tính, quan hệ, ràng buộc toàn vẹn, chỉ mục và vòng đời trạng thái của dữ liệu nghiệp vụ. Tài liệu hiện thực hóa các yêu cầu dữ liệu ở mức khái niệm tại SRS mục 8 [2] thành mô hình vật lý trên SQL Server.

### 1.2. Phương pháp và ký hiệu

Mô hình được xây dựng theo hướng code-first với Entity Framework Core [4]: lớp thực thể C# và cấu hình trong `ClinicDbContext` là nguồn gốc, lược đồ CSDL được sinh bằng migration. Sơ đồ thực thể – liên kết [3] sử dụng ký hiệu Information Engineering (crow's foot).

**Bảng 1.1.** Ký hiệu trong sơ đồ

| Ký hiệu | Ý nghĩa |
|---|---|
| `\|\|` | Đúng một |
| `o\|` | Không hoặc một |
| `o{` | Không hoặc nhiều |
| `*` trước tên thuộc tính | Thuộc tính bắt buộc (`NOT NULL`) |
| `<<PK>>`, `<<FK>>`, `<<UK>>` | Khóa chính, khóa ngoại, ràng buộc duy nhất |

### 1.3. Phân nhóm dữ liệu

Cơ sở dữ liệu `ClinicQueue` gồm 15 bảng, chia thành bốn nhóm (Bảng 1.2).

**Bảng 1.2.** Phân nhóm các bảng

| Nhóm | Bảng | Đặc điểm |
|---|---|---|
| Tài khoản và hồ sơ | `Users`, `Patients` | Tài khoản dùng chung cho bốn vai trò; hồ sơ bệnh nhân gắn với tài khoản |
| Dữ liệu nền | `Specialties`, `Doctors`, `Shifts`, `SessionQuotas`, `ClsServices`, `SystemSettings` | Do quản trị viên thiết lập; ẩn bằng cờ `IsActive` thay vì xóa |
| Nghiệp vụ khám | `Appointments`, `Visits`, `ExamRecords`, `ClsOrders`, `ClsFiles`, `ClsFileContents` | Phát sinh theo hành trình khám; lưu giữ lâu dài. Nội dung tệp kết quả CLS lưu trong CSDL |
| Thông báo | `Notifications` | Lịch sử thông báo gửi tới bệnh nhân |

---

## 2. Mô hình thực thể – liên kết tổng quát

Hình 2.1 trình bày các thực thể và quan hệ giữa chúng ở mức khái niệm, chưa bao gồm thuộc tính.

<p align="center"><img src="diagrams/erd-01-overview.png" alt="ERD tổng quát"></p>
<p align="center"><em>Hình 2.1. Sơ đồ thực thể – liên kết tổng quát</em></p>

Trục chính của mô hình là chuỗi **Bệnh nhân → Lịch hẹn → Lượt khám → Kết quả khám**. Lịch hẹn biểu diễn ý định khám theo chuyên khoa và buổi; lượt khám chỉ được tạo khi bệnh nhân check-in và mới gắn với một bác sĩ cụ thể (PRD mục 5.1 [1]). Tách hai thực thể này cho phép lịch hẹn bị hủy hoặc hết hạn mà không phát sinh lượt khám.

---

## 3. Mô hình dữ liệu vật lý

Hình 3.1 trình bày đầy đủ 15 bảng với kiểu dữ liệu SQL Server, khóa và tính bắt buộc của từng cột.

<p align="center"><img src="diagrams/erd-02-detail.png" alt="ERD chi tiết"></p>
<p align="center"><em>Hình 3.1. Sơ đồ dữ liệu vật lý</em></p>

Các nguyên tắc thiết kế chính:

- **Khóa chính**: số nguyên tự tăng (`int IDENTITY`) cho mọi bảng, trừ `SystemSettings` dùng khóa tự nhiên `Key` và `ClsFileContents` dùng chung khóa với `ClsFiles` (`ClsFileId` vừa là khóa chính vừa là khóa ngoại).
- **Tách dữ liệu nhị phân**: nội dung tệp kết quả CLS (`varbinary(max)`) nằm ở bảng `ClsFileContents` quan hệ một – một với `ClsFiles`. Các truy vấn hàng đợi, lịch sử khám chỉ đọc siêu dữ liệu ở `ClsFiles`; nội dung chỉ được đọc khi người dùng mở tệp. Siêu dữ liệu và nội dung được ghi trong cùng một giao dịch nên không phát sinh tệp mồ côi.
- **Mã hiển thị tách khỏi khóa chính**: `Doctors.Code` (BS01), `Appointments.Code` (LHyyMMddNNNN), mã bệnh nhân `BN{Id:D6}` được tính khi trả dữ liệu. Mã QR (`QrToken`, 32 ký tự thập lục phân ngẫu nhiên) tách khỏi mã lịch hẹn để không thể đoán được.
- **Phi chuẩn hóa có chủ đích**: `Visits.PatientId`, `Visits.Date`, `Visits.Session` lặp lại thông tin từ `Appointments` để truy vấn hàng đợi và phân quyền không cần phép nối; giá trị được gán một lần khi check-in và không thay đổi.
- **Mốc thời gian theo trạng thái**: mỗi chuyển trạng thái ghi một cột thời gian riêng (`CheckedInAt`, `CalledAt`, `StartedAt`, `CompletedAt`…), phục vụ truy vết và thống kê.
- **Chỉ số BMI** không lưu mà được tính từ `WeightKg` và `HeightCm` khi trả dữ liệu, tránh dữ liệu dẫn xuất không nhất quán.

---

## 4. Đặc tả quan hệ

**Bảng 4.1.** Đặc tả các quan hệ

| Quan hệ | Bản số | Khóa ngoại | Hành vi khi xóa bản ghi cha | Ý nghĩa nghiệp vụ |
|---|---|---|---|---|
| Users – Patients | 1 : 0..1 | `Patients.UserId` (duy nhất) | Cascade | Mỗi bệnh nhân gắn đúng một tài khoản |
| Users – Doctors | 1 : 0..1 | `Doctors.UserId` (duy nhất khi khác NULL) | Set NULL | Hồ sơ bác sĩ có thể được tạo trước tài khoản đăng nhập |
| Specialties – Doctors | 1 : N | `Doctors.SpecialtyId` | Restrict | Mỗi bác sĩ thuộc đúng một chuyên khoa (SRS mục 8) |
| Doctors – Shifts | 1 : N | `Shifts.DoctorId` | Cascade | Lịch trực theo ngày và buổi |
| Specialties – SessionQuotas | 1 : N | `SessionQuotas.SpecialtyId` | Cascade | Ngưỡng ước lượng theo chuyên khoa, ngày, buổi |
| Patients – Appointments | 1 : N | `Appointments.PatientId` | Restrict | Bảo toàn lịch sử lịch hẹn |
| Specialties – Appointments | 1 : N | `Appointments.SpecialtyId` | Restrict | Đặt lịch theo chuyên khoa, không chọn bác sĩ |
| Appointments – Visits | 1 : 0..1 | `Visits.AppointmentId` (duy nhất) | Restrict | Lượt khám chỉ sinh ra khi check-in |
| Patients – Visits | 1 : N | `Visits.PatientId` | Restrict | Truy vấn nhanh lịch sử khám và phân quyền |
| Doctors – Visits | 1 : N | `Visits.DoctorId` | Restrict | Bác sĩ được phân khi check-in; thay đổi khi chuyển hàng đợi |
| Visits – ExamRecords | 1 : 0..1 | `ExamRecords.VisitId` (duy nhất) | Cascade | Tạo khi bác sĩ lưu nội dung khám lần đầu |
| Visits – ClsOrders | 1 : N | `ClsOrders.VisitId` | Cascade | Các dịch vụ CLS được chỉ định |
| ClsServices – ClsOrders | 1 : N | `ClsOrders.ClsServiceId` | Restrict | Danh mục dịch vụ CLS |
| Visits – ClsFiles | 1 : N | `ClsFiles.VisitId` | Cascade | Tệp kết quả CLS |
| ClsFiles – ClsFileContents | 1 : 0..1 | `ClsFileContents.ClsFileId` (khóa chính) | Cascade | Nội dung nhị phân của tệp |
| Users – ClsFiles | 1 : N | `ClsFiles.UploadedByUserId` | Restrict | Truy vết người tải tệp |
| Patients – Notifications | 1 : N | `Notifications.PatientId` | Cascade | Hộp thông báo của bệnh nhân |
| Visits / Appointments – Notifications | 0..1 : N | `VisitId`, `AppointmentId` | Set NULL | Liên kết để mở đúng màn hình chi tiết |

**Nguyên tắc xóa.** Dữ liệu nghiệp vụ (`Appointments`, `Visits`) không bị xóa dây chuyền từ dữ liệu nền (hành vi `Restrict`) nhằm bảo toàn lịch sử khám. Dữ liệu con của một lượt khám (`ExamRecords`, `ClsOrders`, `ClsFiles` cùng `ClsFileContents`) bị xóa theo lượt khám (`Cascade`). Trong vận hành, dữ liệu nền được ẩn bằng cờ `IsActive` thay vì xóa.

---

## 5. Ràng buộc toàn vẹn và chỉ mục

### 5.1. Ràng buộc thực thi quy tắc nghiệp vụ

**Bảng 5.1.** Ràng buộc CSDL gắn với quy tắc nghiệp vụ

| Tên ràng buộc | Bảng | Định nghĩa | Quy tắc |
|---|---|---|---|
| `UX_Appointments_Patient_Specialty_Booked` | Appointments | Duy nhất (`PatientId`, `SpecialtyId`) với điều kiện `Status = 1` | BR-01 |
| `UX_Appointments_QrToken` | Appointments | Duy nhất (`QrToken`) | BR-03 |
| `UX_Visits_Appointment` | Visits | Duy nhất (`AppointmentId`) | BR-03 |
| `UX_Appointments_Slot_BookingNo` | Appointments | Duy nhất (`SpecialtyId`, `Date`, `Session`, `BookingNo`) | BR-06 |
| `UX_Visits_Doctor_Active` | Visits | Duy nhất (`DoctorId`) với điều kiện `Status IN (2, 3)` | BR-09 |
| `UX_Shifts_Doctor_Date_Session` | Shifts | Duy nhất (`DoctorId`, `Date`, `Session`) | FR-QT-03 |
| `UX_SessionQuotas_Specialty_Date_Session` | SessionQuotas | Duy nhất (`SpecialtyId`, `Date`, `Session`) | Một ngưỡng cho mỗi buổi |
| `CK_SessionQuotas_MaxBookings` | SessionQuotas | `MaxBookings > 0` | Ngưỡng nguyên dương (SRS mục 8) |
| `UX_ExamRecords_VisitId` | ExamRecords | Duy nhất (`VisitId`) | Một phiếu khám cho mỗi lượt |
| `UX_ClsOrders_Visit_Service` | ClsOrders | Duy nhất (`VisitId`, `ClsServiceId`) | Không chỉ định trùng dịch vụ |

Các quy tắc không thể biểu diễn bằng ràng buộc tĩnh được kiểm tra trong giao dịch `Serializable` ở tầng dịch vụ:

- **BR-02** — số lịch hẹn chiếm chỗ (`Booked` và `CheckedIn`) không vượt `MaxBookings`: `BookingService.Book`.
- **BR-05** — phân bác sĩ có ít người chờ nhất: `QueueService.PickLeastLoadedDoctor`.
- **BR-10** — kết luận bắt buộc, khóa nội dung sau khi hoàn tất: `ExamService.Complete`, `ExamService.Save`.
- **BR-11** — thời hạn bổ sung tệp CLS: `FileService.Attach`.

### 5.2. Ràng buộc duy nhất khác

**Bảng 5.2.** Ràng buộc duy nhất về định danh

| Tên | Bảng | Cột |
|---|---|---|
| `UX_Users_Phone` | Users | `Phone` |
| `UX_Patients_UserId` | Patients | `UserId` |
| `UX_Patients_IdentityNumber` | Patients | `IdentityNumber`, với điều kiện `IdentityNumber IS NOT NULL` |
| `UX_Doctors_Code` | Doctors | `Code` |
| `UX_Doctors_UserId` | Doctors | `UserId`, với điều kiện `UserId IS NOT NULL` |
| `UX_Specialties_Name` | Specialties | `Name` |
| `UX_Appointments_Code` | Appointments | `Code` |
| `UX_ClsServices_Code` | ClsServices | `Code` |

### 5.3. Chỉ mục phục vụ truy vấn

**Bảng 5.3.** Chỉ mục phục vụ truy vấn

| Tên | Bảng | Cột | Truy vấn được hỗ trợ |
|---|---|---|---|
| `IX_Appointments_Slot` | Appointments | `SpecialtyId, Date, Session, Status` | Đếm số chỗ đã đặt của một buổi |
| `IX_Appointments_Status_Date` | Appointments | `Status, Date, Session` | Danh sách chờ check-in của quầy; tác vụ chuyển lịch hẹn quá buổi sang `Expired` |
| `IX_Visits_Queue` | Visits | `DoctorId, Date, Session, Status` | Ảnh chụp hàng đợi; đếm người chờ khi phân bác sĩ |
| `IX_Visits_Patient` | Visits | `PatientId, Status` | Lượt khám hiện tại và lịch sử của bệnh nhân |
| `IX_Shifts_Date_Session` | Shifts | `Date, Session` | Danh sách bác sĩ trực trong buổi |
| `IX_Patients_FullName` | Patients | `FullName` | Tra cứu bệnh nhân theo họ tên |
| `IX_ClsFiles_Visit` | ClsFiles | `VisitId` | Tệp của một lượt khám |
| `IX_ExamRecords_RecheckDue` | ExamRecords | `RecheckDate`, với điều kiện `RecheckDate IS NOT NULL AND RecheckReminded = 0` | Tác vụ nhắc tái khám; chỉ mục có điều kiện nên chỉ chứa các phiếu còn chờ nhắc |
| `IX_Notifications_Patient_CreatedAt` | Notifications | `PatientId, CreatedAt DESC` | Hộp thông báo, mới nhất trước |

---

## 6. Miền giá trị liệt kê và tham số vận hành

### 6.1. Miền giá trị liệt kê

Các kiểu liệt kê được lưu dưới dạng số nguyên trong CSDL và được API trả về dưới dạng chuỗi (ví dụ `"Waiting"`, `"Morning"`).

**Bảng 6.1.** Miền giá trị liệt kê

| Kiểu | Giá trị |
|---|---|
| `UserRole` | 1 `Admin` · 2 `Reception` · 3 `Doctor` · 4 `Patient` |
| `Session` | 1 `Morning` (07:30–11:30) · 2 `Afternoon` (13:30–17:00); cấu hình tại `Clinic:Sessions` |
| `AppointmentStatus` | 1 `Booked` (Đã đặt lịch) · 2 `CheckedIn` (Đã check-in) · 3 `Cancelled` (Đã hủy) · 4 `Expired` (Hết hạn chưa đến) |
| `VisitStatus` | 1 `Waiting` (Đang chờ) · 2 `Called` (Đã gọi) · 3 `Examining` (Đang khám) · 4 `WaitingCls` (Chờ kết quả CLS) · 5 `Done` (Hoàn tất) · 6 `Skipped` (Bỏ lượt) |
| `NotificationType` | 1 `NearTurn` · 2 `Called` · 3 `Absent` · 4 `Skipped` · 5 `RecheckReminder` · 6 `ClsOrdered` · 7 `ClsFileAdded` · 8 `QueueTransferred` · 9 `Completed` |
| `Gender` | 1 `Male` · 2 `Female` · 3 `Other` |

### 6.2. Tham số vận hành

Tham số vận hành lưu dạng khóa – giá trị trong bảng `SystemSettings`, cho phép quản trị viên điều chỉnh khi hệ thống đang chạy mà không cần thay đổi lược đồ (SRS mục 2.2 [2]).

**Bảng 6.2.** Tham số vận hành

| Khóa | Mặc định | Ý nghĩa | Yêu cầu liên quan |
|---|---|---|---|
| `NearTurnThreshold` | 2 | Số người phía trước để gửi thông báo "sắp đến lượt" | FR-BN-11, FR-QT-05 |
| `AbsentLimit` | 2 | Lần vắng mặt thứ mấy thì bỏ lượt | BR-08 |
| `ClsAttachDays` | 7 | Số ngày được bổ sung tệp CLS sau khi hoàn tất | BR-11 |
| `MaxFileMb` | 10 | Dung lượng tối đa của một tệp CLS (MB) | NFR-08 |
| `RecheckReminderDays` | 1 | Số ngày nhắc trước ngày tái khám | FR-BN-17 |

---

## 7. Vòng đời trạng thái

### 7.1. Lịch hẹn

<p align="center"><img src="diagrams/state-01-appointment.png" alt="Sơ đồ trạng thái lịch hẹn"></p>
<p align="center"><em>Hình 7.1. Sơ đồ trạng thái của Lịch hẹn</em></p>

Lịch hẹn có một trạng thái khởi đầu (`Booked`) và ba trạng thái kết thúc. Chuyển sang `Expired` do tác vụ nền `ExpireAppointmentsJob` thực hiện mỗi phút, đối với các lịch hẹn mà buổi đăng ký đã kết thúc.

### 7.2. Lượt khám

<p align="center"><img src="diagrams/state-02-visit.png" alt="Sơ đồ trạng thái lượt khám"></p>
<p align="center"><em>Hình 7.2. Sơ đồ trạng thái của Lượt khám</em></p>

Vị trí của một lượt khám trong hàng đợi được xác định bởi cột `QueuedAt` (sau đó đến `Id`):

- Khi check-in, `QueuedAt = CheckedInAt`.
- Khi vắng mặt lần thứ nhất hoặc khi quay lại từ CLS, `QueuedAt` được đặt bằng thời điểm hiện tại, tức là lượt khám xuống cuối hàng.
- Khi chuyển hàng đợi do bác sĩ nghỉ, `QueuedAt` được giữ nguyên, nhờ đó các lượt được chuyển tới tự động xếp đúng theo giờ check-in gốc trong hàng đợi của bác sĩ nhận (BR-12).

Trạng thái `WaitingCls` là phần mở rộng so với PRD mục 5.2 [1], phục vụ luồng chỉ định cận lâm sàng; mỗi lượt khám chỉ đi CLS tối đa một lần (`ReturnedFromCls`).

---

## 8. Đối chiếu với yêu cầu dữ liệu của SRS

**Bảng 8.1.** Đối chiếu thực thể SRS mục 8 với thiết kế

| Thực thể theo SRS | Bảng | Khác biệt so với SRS |
|---|---|---|
| Bệnh nhân | `Patients`, `Users` | Đủ các thuộc tính SRS (số điện thoại lưu ở `Users.Phone`). Bổ sung thông tin hành chính và tiền sử (hồ sơ mở rộng) |
| Chuyên khoa | `Specialties` | Mã chuyên khoa là `Id`; tên là duy nhất |
| Bác sĩ | `Doctors` | Bổ sung mã hiển thị `Code` và học hàm, học vị `Title` |
| Lịch trực | `Shifts` | Bổ sung `IsOnLeave` cho trường hợp nghỉ đột xuất (BR-12) |
| Ngưỡng vận hành | `SessionQuotas`, `SystemSettings` | Tách ngưỡng ước lượng theo buổi và các tham số toàn hệ thống |
| Lịch hẹn | `Appointments` | Tách `Code` (nhập thủ công) khỏi `QrToken` (nội dung mã QR) |
| Lượt khám | `Visits` | Bổ sung `QueuedAt`, mốc thời gian từng trạng thái, thông tin CLS, `NearTurnNotified` |
| Kết quả khám | `ExamRecords` | Bổ sung tám chỉ số sinh hiệu |
| File CLS | `ClsFiles`, `ClsFileContents` | Bổ sung `UploadedByUserId`; nội dung tệp tách sang `ClsFileContents`. Cột `StoredName` (cho phép NULL) chỉ còn dùng cho tệp lưu trên đĩa ở phiên bản cũ, được đặt NULL sau khi chuyển vào CSDL |
| Tài khoản hệ thống | `Users` | Dùng chung cho cả bốn vai trò, kể cả bệnh nhân |
| — | `ClsServices`, `ClsOrders` | Bổ sung cho luồng chỉ định CLS |
| — | `Notifications` | Bổ sung để lưu lịch sử thông báo |

Các điểm bổ sung (hồ sơ mở rộng, sinh hiệu, luồng chỉ định CLS) cần được cập nhật vào PRD và SRS để bảo đảm tính nhất quán giữa đặc tả và hiện thực.

---

## 9. Tài liệu tham khảo

[1] Tài liệu mô tả sản phẩm (PRD) — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 4.6, tháng 9/2026.

[2] Đặc tả yêu cầu phần mềm (SRS) — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 2.1, tháng 9/2026.

[3] P. P. Chen, "The Entity-Relationship Model — Toward a Unified View of Data," *ACM Transactions on Database Systems*, vol. 1, no. 1, pp. 9–36, 1976.

[4] Microsoft, "Entity Framework Core documentation," Microsoft Learn.

[5] Microsoft, "Create filtered indexes," SQL Server documentation, Microsoft Learn.
