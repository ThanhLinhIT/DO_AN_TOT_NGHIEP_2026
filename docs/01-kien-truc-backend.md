# Kiến trúc Backend — Hệ thống đặt lịch khám & hàng đợi thời gian thực

Tài liệu tham chiếu: PRD v4.6 · SRS v2.1 · UseCase v2.4. Prototype UI: `QLPhongKham/`.

Tài liệu liên quan: `02-api.md` (chi tiết endpoint) · `03-system-architecture.md` (kiến trúc tổng thể, sơ đồ) · `04-erd.md` (ERD đầy đủ) · `05-sequence-diagrams.md` · `06-class-diagram.md` · `07-use-case-diagram.md`.

## 1. Quyết định đã chốt

| # | Quyết định | Lý do |
|---|-----------|-------|
| 1 | **ASP.NET Core 9 Web API**, một project `Clinic.Api` (monolith) | Đúng PRD mục 9; 1 sinh viên, dễ debug, không tách microservice |
| 2 | **SQL Server** + **EF Core 9** (code-first, migration) | Đúng PRD; migration = lịch sử thay đổi CSDL có kiểm soát |
| 3 | **SignalR** cho đồng bộ thời gian thực | Có sẵn trong .NET, tự reconnect, group theo bác sĩ / bệnh nhân, JWT trên hub |
| 4 | **JWT** + phân quyền theo vai trò (`Admin`, `Reception`, `Doctor`, `Patient`) | PRD mục 8, SRS NFR-06 |
| 5 | **Giữ luồng CLS** của prototype (chỉ định → chờ KQ → quay lại hàng đợi) | Theo yêu cầu người thực hiện; PRD sẽ cần cập nhật mục 5.2 |
| 6 | Kiểm tra ngưỡng / phân bác sĩ / gọi bệnh nhân / chuyển hàng đợi chạy **trong transaction `Serializable`** + **ràng buộc unique ở DB** | BR-02, BR-05, BR-09, BR-12 (SRS mục 11.1) — không tin số liệu giao diện |
| 7 | File KQ CLS lưu **trong CSDL** (bảng `ClsFileContents`, `varbinary(max)`) cùng giao dịch với metadata (`ClsFiles`); xem qua API có kiểm quyền, trả base64 | NFR-08, BR-13 — sao lưu CSDL là đủ, không có file mồ côi trên đĩa. File của bản cũ (trên đĩa) được `LegacyFileImporter` chuyển vào CSDL lúc khởi động |
| 8 | Thông báo: lưu bảng `Notifications` (in-app) + đẩy SignalR qua `IRealtimeNotifier` (app đang mở) + xếp hàng `PushQueue` để `PushDispatchJob` gửi FCM qua `IPushSender` (app chạy nền / đã tắt). Token thiết bị lưu ở `Patients.FcmToken`; token hỏng tự bị xoá | SRS 9.2: lỗi gửi thông báo không được chặn nghiệp vụ |
| 9 | **Hồ sơ bệnh nhân mở rộng (mini-HIS)**: thông tin hành chính, tiền sử, sinh hiệu trong phiếu khám; tra cứu bệnh nhân cho tiếp nhận/bác sĩ/quản trị | Theo yêu cầu người thực hiện; ngoài 13 chức năng PRD — cần cập nhật PRD/SRS. BHYT/viện phí vẫn ngoài phạm vi (PRD 5.2) |
| 10 | **Gia cố cho môi trường thật** (`Common/SecuritySetup.cs`): kiểm tra khóa JWT lúc khởi động, khóa tài khoản có hiệu lực ngay, giới hạn tần suất đăng nhập, header bảo mật, Swagger chỉ ở Development, không seed dữ liệu mẫu ngoài Development | NFR-06; chuẩn bị triển khai thật (mục 8) |

## 2. Cấu trúc thư mục (layered, theo chuẩn ASP.NET Core)

```
backend/
├── Clinic.sln
├── .config/dotnet-tools.json      # dotnet-ef 9 (tạo migration)
├── src/Clinic.Api/
│   ├── Program.cs                 # đăng ký DI, auth, SignalR, CORS, rate limit, swagger (Development); migrate + chuyển file cũ + seed khi khởi động
│   ├── appsettings.json           # cấu hình phát triển: ConnectionStrings, Jwt (khóa mẫu), Clinic (giờ buổi, CORS, seed demo)
│   ├── appsettings.Production.json# môi trường thật: không seed, CORS rỗng, chuỗi kết nối/khóa JWT đặt qua biến môi trường
│   ├── Common/                    # dùng chung, không chứa nghiệp vụ
│   │   ├── AppException.cs        # ErrorCode + lỗi nghiệp vụ có mã → HTTP 400/403/404/409
│   │   ├── ErrorHandlingMiddleware.cs  # AppException / vi phạm unique index → JSON { code, message }
│   │   ├── CurrentUser.cs         # đọc claims JWT (UserId, Role, PatientId, DoctorId)
│   │   ├── ClinicOptions.cs       # ClinicOptions (+ InitialAdmin), JwtOptions, IClock/SystemClock, SessionTime (buổi sáng/chiều)
│   │   ├── SecuritySetup.cs       # kiểm tra Jwt:Key, chặn tài khoản đã khóa (OnTokenValidated), rate limit đăng nhập, header bảo mật
│   │   └── Tx.cs                  # transaction Serializable + tự thử lại khi deadlock
│   ├── Data/
│   │   ├── ClinicDbContext.cs     # DbSet + cấu hình quan hệ, index, ràng buộc
│   │   ├── DbSeeder.cs            # dữ liệu demo (tự bổ sung lịch trực + ngưỡng 7 ngày tới); môi trường thật: chỉ tạo cấu hình + admin đầu tiên
│   │   ├── LegacyFileImporter.cs  # chuyển file KQ CLS cũ trên đĩa (Clinic:UploadDir) vào CSDL, idempotent
│   │   └── Migrations/            # Init, PatientRecordAndVitals, PerformanceIndexes, ClsFileContentInDatabase
│   ├── Models/                    # Entity (bảng) + enum trạng thái
│   ├── Dtos/                      # request/response theo nhóm: Auth, Booking, Queue, Exam, Patient, Admin
│   ├── Services/                  # TOÀN BỘ nghiệp vụ nằm ở đây
│   │   ├── AuthService.cs         # đăng ký bệnh nhân, đăng nhập, cấp JWT
│   │   ├── BookingService.cs      # BN-03: buổi còn nhận, đặt/hủy lịch, BR-01/02, QR
│   │   ├── CheckinService.cs      # TN-02: BR-03, gọi QueueService phân bác sĩ + cấp số
│   │   ├── QueueService.cs        # BS-02: hàng đợi, gọi, xác nhận, vắng mặt, CLS, nghỉ đột xuất, chuyển hàng đợi (BR-05..09, BR-12)
│   │   ├── ExamService.cs         # BS-03: lưu nháp, hoàn tất (BR-10), lịch sử khám
│   │   ├── FileService.cs         # BS-04: đính kèm / xóa / xem file CLS (BR-11, NFR-08); kiểm tra magic bytes; nội dung lưu trong CSDL
│   │   ├── NotificationService.cs # lưu + đẩy thông báo, VisitChanged, QueueChanged, đăng ký/gỡ token FCM
│   │   ├── PushService.cs         # FCM: FirebaseOptions, IPushSender (FcmPushSender / NullPushSender), PushQueue, PushDispatchJob
│   │   ├── PatientService.cs      # phía bệnh nhân: hồ sơ, lượt khám hiện tại, lịch sử, báo đã có KQ CLS
│   │   ├── PatientRecordService.cs# hồ sơ bệnh nhân (mini-HIS): tra cứu, xem, sửa; mã BN = BN{Id:D6}
│   │   ├── SettingsService.cs     # tham số vận hành (SystemSettings), đọc một lần cho mỗi request
│   │   ├── VisitMapper.cs         # map Visit → DTO, thứ tự hàng đợi
│   │   └── Admin/                 # StaffAccountService, MasterDataService, ShiftService (QT-01/02)
│   ├── Controllers/               # mỏng: nhận request → gọi service → trả DTO
│   │   └── Admin/                 # Accounts, Specialties/Doctors/ClsServices/Settings, Shifts
│   ├── Hubs/
│   │   └── QueueHub.cs            # QueueHub (gán group theo claim), HubEvents, IRealtimeNotifier + RealtimeNotifier
│   └── BackgroundJobs/
│       ├── ExpireAppointmentsJob.cs   # BR-04: mỗi phút, hết buổi → "Hết hạn chưa đến"
│       └── RecheckReminderJob.cs      # FR-BN-17: mỗi 30 phút, nhắc tái khám
└── tests/Clinic.Tests/            # xUnit, 34 test: Auth, Booking, Queue, Exam, Push (+ TestSupport: DbFixture, FakeClock, FakeNotifier, FakeUser)
```

Nguyên tắc:
- **Controller không chứa if nghiệp vụ.** Mọi quy tắc BR-xx nằm trong `Services/`, có comment `// BR-xx`. Controller lấy id người dùng từ `CurrentUser` (`RequirePatientId()`, `RequireDoctorId()`), không nhận từ client.
- **Service ném `AppException(ErrorCode, message)`**; middleware đổi thành JSON `{ code, message }`. Frontend hiển thị `message` (tiếng Việt), test kiểm tra `code`.
- **Một DbContext, không repository pattern** — EF Core đã là repository/unit-of-work; thêm lớp chỉ làm khó debug.
- **Không AutoMapper** — map tay bằng `ToDto()` / `VisitMapper` để đọc là hiểu.
- **Thông báo gửi sau khi commit** — lỗi đẩy realtime được ghi log, không làm hỏng nghiệp vụ.

## 3. Mô hình dữ liệu

15 bảng. Đặc tả đầy đủ kiểu dữ liệu, chỉ mục và từ điển giá trị: xem **`04-erd.md`**.

<p align="center"><img src="diagrams/erd-01-overview.png" alt="ERD tổng quát"></p>
<p align="center"><em>Hình 3.1. Sơ đồ thực thể – liên kết tổng quát</em></p>

### 3.1 Bảng và ràng buộc chính

| Bảng | Cột chính | Ràng buộc / index |
|------|-----------|-------------------|
| **Users** | Id, Phone, PasswordHash, FullName, Role (enum), IsActive, CreatedAt | `UX_Users_Phone` unique |
| **Patients** | Id, UserId, FullName, DateOfBirth?, Gender?, AllergyNote?, **hành chính**: Address?, IdentityNumber? (CCCD), Occupation?, BloodType?, EmergencyContactName/Phone/Relation?; **tiền sử**: MedicalHistory?, FamilyHistory?; UpdatedAt?, FcmToken? | `UX_Patients_UserId` unique; `UX_Patients_IdentityNumber` unique khi khác null; `IX_Patients_FullName`; xoá User → xoá Patient |
| **Specialties** | Id, Name, Description, IsActive | `UX_Specialties_Name` |
| **Doctors** | Id, Code (BS01), FullName, Title, SpecialtyId, UserId?, IsActive | `UX_Doctors_Code`, `UX_Doctors_UserId` (filtered not null); **tie-break cân bằng tải = Id nhỏ hơn** |
| **Shifts** (lịch trực) | Id, DoctorId, Date, Session, IsOnLeave | `UX_Shifts_Doctor_Date_Session` unique (FR-QT-03) |
| **SessionQuotas** (ngưỡng) | Id, SpecialtyId, Date, Session, MaxBookings | unique (Specialty, Date, Session); `CK MaxBookings > 0` |
| **Appointments** | Id, Code (LH…), PatientId, SpecialtyId, Date, Session, Status, QrToken, CreatedAt, CheckedInAt?, CancelledAt?, ExpiredAt? | `UX_Appointments_Code`, `UX_Appointments_QrToken`; `IX_Appointments_Status_Date` (danh sách chờ check-in, job hết hạn); **`UX_Appointments_Patient_Specialty_Booked` filtered `WHERE Status = Booked`** ⇒ BR-01 tuyệt đối |
| **Visits** | Id, AppointmentId, PatientId, DoctorId, Date, Session, QueueNumber, Status, AbsentCount, CheckedInAt, QueuedAt, CalledAt?, StartedAt?, CompletedAt?, ReturnedFromCls, ClsSlipNo?, ClsOrderedAt?, NearTurnNotified | `UX_Visits_Appointment` unique; số thứ tự duy nhất nhờ `UX_Appointments_Slot_BookingNo` (BR-06); **`UX_Visits_Doctor_Active` filtered `WHERE Status IN (Called, Examining)`** ⇒ BR-09 tuyệt đối |
| **ExamRecords** | Id, VisitId, **sinh hiệu**: Pulse?, Temperature?, BpSystolic?, BpDiastolic?, RespiratoryRate?, SpO2?, WeightKg?, HeightCm?; Symptoms, Diagnosis, Conclusion, Advice, Prescription, RecheckDate?, RecheckNote?, RecheckReminded, UpdatedAt | `UX_ExamRecords_VisitId`; `IX_ExamRecords_RecheckDue` (filtered: có hẹn tái khám, chưa nhắc). BMI tính khi trả DTO, không lưu |
| **ClsServices** | Id, Code, Name, Group, Place, IsActive | `UX_ClsServices_Code` |
| **ClsOrders** | Id, VisitId, ClsServiceId, Note, OrderedAt | unique (VisitId, ClsServiceId) |
| **ClsFiles** | Id, VisitId, FileName, StoredName? (chỉ còn ở file cũ chưa chuyển), ContentType, SizeBytes, UploadedAt, UploadedByUserId | `IX_ClsFiles_Visit` |
| **ClsFileContents** | ClsFileId (PK, FK), Data `varbinary(max)` | 1-1 với ClsFiles, cascade. Tách bảng để `Include(ClsFiles)` (hàng đợi, lịch sử) không kéo dữ liệu nhị phân |
| **Notifications** | Id, PatientId, Type, Title, Body, VisitId?, AppointmentId?, IsRead, CreatedAt | index (PatientId, CreatedAt desc) |
| **SystemSettings** | Key (PK), Value | `NearTurnThreshold=2`, `AbsentLimit=2`, `ClsAttachDays=7`, `MaxFileMb=10`, `RecheckReminderDays=1` |

Quan hệ xoá: dữ liệu nghiệp vụ (Appointments, Visits…) **không cascade** từ dữ liệu nền (Doctor, Specialty) — dùng `Restrict` để không mất lịch sử. Dữ liệu con của một lượt khám (ClsOrders, ClsFiles → ClsFileContents, ExamRecords) cascade theo Visit.

### 3.2 Máy trạng thái

**Appointment.Status**: `Booked → CheckedIn | Cancelled | Expired` (3 trạng thái cuối).

**Visit.Status** (giữ luồng CLS theo prototype):

<p align="center"><img src="diagrams/state-02-visit.png" alt="Trạng thái lượt khám"></p>
<p align="center"><em>Hình 3.2. Sơ đồ trạng thái của Lượt khám</em></p>

- Vị trí trong hàng đợi = thứ tự `QueuedAt` (mốc ưu tiên), rồi `QueueNumber`, rồi `Id`. Check-in: `QueuedAt = Appointment.ExpectedAt` nếu đến trước hoặc trễ ≤ `LateGraceMinutes`, ngược lại `QueuedAt = CheckedInAt` và `ArrivedLate = true`. Vắng mặt lần 1 / quay lại từ CLS: `QueuedAt = max(now, QueuedAt lớn nhất đang chờ + 1 giây)` (xuống cuối). Chuyển hàng đợi (BR-12): **giữ nguyên `QueuedAt`**.
- `QueueNumber` = `Appointment.BookingNo`: cấp khi đặt lịch, đánh theo (Specialty, Date, Session), không đổi khi vắng mặt, quay lại từ CLS hay chuyển bác sĩ (BR-06). `Appointment.ExpectedAt` = giờ bắt đầu buổi + (số − 1) ÷ số bác sĩ trực × `AvgExamMinutes`, không sớm hơn lúc đặt. Đây là điểm khác PRD v4.6 có chủ đích — xem `05-sequence-diagrams.md` mục 10.
- Một lượt đã đi CLS và quay lại (`ReturnedFromCls = true`) không được chỉ định CLS lần nữa — bác sĩ kết luận để hoàn tất.

## 4. Quy tắc nghiệp vụ → nơi thực thi

| BR | Thực thi ở đâu | Cơ chế |
|----|----------------|--------|
| BR-01 | `BookingService.Book` + DB | Kiểm tra trước trong transaction + filtered unique index (chặn race) |
| BR-02 | `BookingService.Book` | Transaction `Serializable`: đếm lịch hẹn chiếm chỗ (`Booked` + `CheckedIn`) `< MaxBookings` rồi insert; retry khi deadlock |
| BR-03 | `CheckinService.Checkin` | Transaction `Serializable`: tìm theo `QrToken` hoặc `Code`; từ chối nếu `CheckedIn` / `Cancelled` / `Expired`, buổi đã hết, hoặc không đúng ngày + buổi hiện tại — mỗi trường hợp một mã lỗi riêng. `UX_Visits_Appointment` chặn tạo 2 lượt khám cho 1 lịch hẹn |
| BR-04 | `ExpireAppointmentsJob.RunOnce` | Mỗi phút: `Booked` có (Date, Session) đã kết thúc → `Expired` |
| BR-05 | `QueueService.PickLeastLoadedDoctor` (gọi từ `CheckinService` và `Transfer`) | Trong transaction `Serializable`, **một truy vấn**: bác sĩ trực buổi, không nghỉ, còn hoạt động, kèm subquery đếm `Waiting`; min → Id nhỏ nhất |
| BR-06 | `BookingService.Book` (cấp số) + `CheckinService.Checkin` (giữ số, mốc ưu tiên) | `MAX(BookingNo)+1` theo chuyên khoa-buổi trong transaction `Serializable`; `UX_Appointments_Slot_BookingNo` bảo vệ |
| BR-07 | `QueueService.ConfirmArrived` | Chỉ `Called → Examining` |
| BR-08 | `QueueService.MarkAbsent` | `AbsentCount+1`; `< AbsentLimit` → Waiting cuối hàng; `≥` → Skipped |
| BR-09 | `QueueService.CallNext` + DB | Transaction `Serializable` kiểm tra không có Called/Examining; filtered unique index chặn race |
| BR-10 | `ExamService.Complete` / `ExamService.Save` | Conclusion bắt buộc; sau Done mọi lần lưu bị từ chối (`EXAM_LOCKED`) |
| BR-11 | `FileService.Attach` / `FileService.Delete` | `CompletedAt + ClsAttachDays ≥ now`, ngược lại `ATTACH_EXPIRED` |
| BR-12 | `QueueService.Transfer` | 1 transaction: đánh dấu `IsOnLeave`, phân lại từng lượt Waiting theo BR-05, giữ `QueuedAt`; không còn bác sĩ → `NO_RECEIVER_DOCTOR` |
| BR-13 | `CurrentUser` + mọi query bệnh nhân / bác sĩ | Luôn lọc theo id lấy từ claim (`PatientId`, `DoctorId`); truy cập chéo → 404; SignalR chỉ join group của chính mình; xem file: bệnh nhân chủ lượt khám hoặc bác sĩ đang/đã khám bệnh nhân đó — tiếp nhận/quản trị không xem nội dung y khoa |

## 5. Đồng bộ thời gian thực (SignalR)

Chi tiết và sơ đồ: `03-system-architecture.md` mục 6, `05-sequence-diagrams.md` SD-08.

- Hub: `/hubs/queue`, xác thực JWT qua query `access_token` (chỉ chấp nhận với đường dẫn `/hubs`).
- Khi kết nối, server tự gán group theo claims (client không được tự chọn group ⇒ BR-13):
  - Doctor → `doctor-{doctorId}` · Patient → `patient-{patientId}` · Reception/Admin → `staff`.
- Sự kiện server → client chỉ **báo thay đổi**, client tự gọi lại REST lấy snapshot:
  - `QueueChanged { doctorId }` → group bác sĩ + `staff` ⇒ gọi lại `GET /api/doctor/queue` hoặc `GET /api/admin/queues`.
  - `VisitChanged { visitId, status }` → group bệnh nhân ⇒ gọi lại `GET /api/patient/visits/current`.
  - `Notification (NotificationDto)` → group bệnh nhân.
- Gửi "báo thay đổi" thay vì dữ liệu ⇒ một nguồn sự thật (REST), không lệch trạng thái, xử lý mất mạng đơn giản.
- **Kết nối lại (NFR-02)**: client dùng `withAutomaticReconnect`; `onreconnected` ⇒ gọi lại REST để lấy snapshot.
- Mọi service thay đổi trạng thái gọi `NotificationService` / `IRealtimeNotifier` **sau khi** `SaveChanges` thành công; lỗi đẩy chỉ ghi log.

## 6. API (prefix `/api`)

Chi tiết request/response: `02-api.md`.

| Nhóm | Endpoint | Vai trò |
|------|----------|---------|
| Auth | `POST auth/login` · `POST auth/register` (bệnh nhân) · `GET auth/me` | tất cả |
| Patient | `GET/PUT patient/profile` · `GET patient/notifications` · `PUT patient/notifications/{id}/read` · `PUT patient/notifications/read-all` · `PUT/DELETE patient/push-token` (token FCM của thiết bị) | Patient |
| Booking | `GET booking/specialties` · `GET booking/availability?specialtyId&from&days` · `POST booking/appointments` · `GET booking/appointments` · `GET booking/appointments/{id}` · `POST booking/appointments/{id}/cancel` | Patient |
| Journey | `GET patient/visits/current` (204 nếu chưa check-in) · `GET patient/visits` · `GET patient/visits/{id}` · `POST patient/visits/{id}/cls-returned` | Patient |
| Files | `GET files/{id}` → JSON `{ id, fileName, contentType, sizeBytes, base64 }` (kiểm tra quyền) | Patient, Doctor |
| Reception | `POST reception/checkin { token \| code }` · `GET reception/pending?date&session` | Reception, Admin |
| Hồ sơ BN | `GET patients?q&take` · `GET/PUT patients/{id}` · `GET patients/{id}/visits` · `GET patients/{id}/visits/{visitId}` (chỉ Doctor) | Reception, Doctor, Admin |
| Doctor | `GET doctor/queue` · `POST doctor/queue/call-next` · `POST doctor/visits/{id}/confirm` · `POST doctor/visits/{id}/absent` · `POST doctor/visits/{id}/cls-orders` · `POST doctor/visits/{id}/return-to-queue` · `GET doctor/visits/{id}` · `PUT doctor/visits/{id}/exam` · `POST doctor/visits/{id}/complete` · `POST doctor/visits/{id}/files` · `DELETE doctor/files/{id}` · `GET doctor/visits/recent-done` · `GET doctor/visits/attachable` · `GET doctor/patients/{id}/history` · `GET doctor/cls-services` | Doctor |
| Admin | `GET/POST/PUT admin/accounts` + `POST …/{id}/lock\|unlock` · `GET/POST/PUT admin/specialties`, `admin/doctors`, `admin/cls-services` · `GET/PUT/DELETE admin/shifts` (ô lịch trực gồm danh sách bác sĩ + `maxBookings` — ngưỡng ước lượng đặt tại đây) · `GET/PUT admin/settings` · `GET admin/queues?specialtyId&date&session` · `POST admin/doctors/{id}/leave` · `POST admin/doctors/{id}/transfer-queue` | Admin |

Quy ước: thành công trả DTO trực tiếp; lỗi trả `{ code: "QUOTA_FULL", message: "Buổi này đã đủ ngưỡng đặt lịch…" }` với HTTP 400 (nghiệp vụ), 401 (chưa đăng nhập / token của tài khoản đã khóa), 403 (sai vai trò / tài khoản khóa khi đăng nhập), 404 (không tìm thấy hoặc không thuộc về mình), 409 (trùng dữ liệu — vi phạm unique index), 429 (`TOO_MANY_REQUESTS` — quá 20 lần đăng nhập/đăng ký mỗi phút từ một IP), 500 (`SERVER_ERROR`).

## 7. Mã lỗi nghiệp vụ (ErrorCode)

| Nhóm | Mã |
|------|----|
| Chung | `VALIDATION`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT` |
| Tài khoản | `PHONE_EXISTS`, `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`, `TOO_MANY_REQUESTS` |
| Đặt lịch | `QUOTA_FULL`, `DUPLICATE_BOOKING`, `NO_SHIFT`, `PAST_SESSION` |
| Check-in | `QR_NOT_FOUND`, `QR_USED`, `QR_WRONG_SESSION`, `QR_EXPIRED`, `QR_CANCELLED`, `NO_DOCTOR_ON_DUTY` |
| Hàng đợi / khám | `ALREADY_CALLING`, `INVALID_STATE`, `CONCLUSION_REQUIRED`, `EXAM_LOCKED`, `ATTACH_EXPIRED`, `FILE_TYPE`, `FILE_TOO_LARGE` |
| Quản trị | `SHIFT_CONFLICT`, `QUOTA_BELOW_BOOKED`, `NO_RECEIVER_DOCTOR` |

## 8. Cấu hình

### 8.1 Môi trường phát triển (`appsettings.json`)

```json
{
  "ConnectionStrings": { "Default": "Server=localhost\\SQLEXPRESS01;Database=ClinicQueue;Trusted_Connection=True;TrustServerCertificate=True" },
  "Jwt": { "Issuer": "clinic-queue", "Audience": "clinic-queue", "Key": "<khóa mẫu ≥ 32 byte>", "ExpireHours": 12 },
  "Clinic": {
    "Sessions": { "Morning": { "Start": "07:30", "End": "11:30" }, "Afternoon": { "Start": "13:30", "End": "17:00" } },
    "UploadDir": "App_Data/uploads",
    "SeedDemoData": true,
    "DemoNow": null,
    "Cors": [ "http://localhost:5173", "http://localhost:3000" ]
  },
  "Firebase": { "CredentialsPath": "App_Data/firebase-service-account.json", "AndroidChannelId": "clinic_queue" }
}
```

- `DemoNow` (tuỳ chọn, dạng `2026-09-22T09:00:00`) — giả lập "bây giờ" khi trình diễn ngoài giờ khám; `SystemClock` cộng độ lệch này vào giờ hệ thống. Để `null` là dùng giờ thật. Có thể đặt qua biến môi trường `Clinic__DemoNow`.
- `UploadDir` — **chỉ dùng để chuyển file cũ**: file KQ CLS mới lưu trong CSDL; lúc khởi động `LegacyFileImporter` đọc các dòng `ClsFiles` còn `StoredName`, nạp nội dung từ thư mục này vào `ClsFileContents` rồi đặt `StoredName = null` (file trên đĩa giữ lại, xóa tay sau khi sao lưu). Đường dẫn tương đối tính từ thư mục chạy (`bin/…`).
- `Firebase:CredentialsPath` — khoá service account của project Firebase (Console → Project settings → Service accounts → Generate new private key). Đường dẫn tương đối tính từ thư mục dự án; `App_Data/` đã nằm trong `.gitignore`, không commit khoá. Không có file → tắt FCM, hệ thống chỉ dùng SignalR (log "tắt thông báo đẩy FCM"). Môi trường thật đặt qua `Firebase__CredentialsPath`.
- Cổng chạy: profile `http` trong `launchSettings.json` là `http://localhost:5088` (tự mở `/swagger`); web dev proxy trỏ tới cổng này.

### 8.2 Môi trường thật (`appsettings.Production.json` + biến môi trường)

| Mục | Cách đặt | Hành vi |
|-----|----------|---------|
| Chuỗi kết nối | `ConnectionStrings__Default` | File Production để trống — bắt buộc đặt qua biến môi trường |
| Khóa JWT | `Jwt__Key` | `SecuritySetup.ValidateJwtKey` **dừng khởi động** nếu khóa < 32 byte, hoặc là khóa mẫu khi không phải Development. Hạn token mặc định 10 giờ |
| Dữ liệu mẫu | `Clinic:SeedDemoData = false` (mặc định trong Production) | Bật ngoài Development → ghi cảnh báo (tài khoản mẫu có mật khẩu công khai) |
| Admin đầu tiên | `Clinic__InitialAdmin__Phone`, `__Password` (≥ 8 ký tự), `__FullName` | `DbSeeder.EnsureInitialAdminAsync` tạo cấu hình mặc định + tài khoản Admin khi chưa có Admin nào; xóa biến mật khẩu sau lần đăng nhập đầu |
| CORS | `Clinic:Cors` (Production: rỗng) | Web build được phục vụ cùng nguồn gốc với API nên không cần CORS |

Các biện pháp bảo mật bật sẵn trong `Program.cs` / `SecuritySetup`:
- **Khóa tài khoản có hiệu lực ngay**: `OnTokenValidated` kiểm tra `Users.IsActive` (nhớ đệm 30 giây, `StaffAccountService.SetActive` xóa nhớ đệm khi khóa/mở) → token của tài khoản bị khóa nhận 401 ở request kế tiếp.
- **Giới hạn tần suất**: `POST auth/login`, `auth/register` tối đa 20 lần/phút/IP → 429 `TOO_MANY_REQUESTS`.
- **Chống dò SĐT**: đăng nhập với SĐT không tồn tại vẫn băm mật khẩu (so với hash giả) nên thời gian phản hồi như SĐT có thật; lỗi luôn là `INVALID_CREDENTIALS`.
- **Mật khẩu nhân viên**: không có mật khẩu mặc định; quản trị đặt mật khẩu ≥ 8 ký tự khi tạo/đổi (bệnh nhân tự đăng ký ≥ 6 ký tự).
- **Header**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; ngoài Development bật HSTS; Swagger chỉ mở ở Development.
- **Reverse proxy**: `UseForwardedHeaders` (X-Forwarded-For/Proto) để rate limit lấy đúng IP máy trạm khi chạy sau IIS/Nginx.
- **File tải lên**: kiểm tra phần mở rộng + **chữ ký đầu file (magic bytes)** PDF/PNG/JPEG, đọc stream có chặn kích thước, không dùng `Content-Type` client gửi — chặn stored XSS qua file HTML đổi tên.

## 9. Kiểm thử

`tests/Clinic.Tests` — xUnit, **26 ca** (22 `[Fact]` + 1 `[Theory]` × 4 bộ dữ liệu), chạy trên SQL Server thật (DB `ClinicQueue_Test`, xoá và migrate lại mỗi lần chạy) vì các ca đồng thời phụ thuộc transaction + unique index của SQL Server. Service được khởi tạo trực tiếp với `FakeClock`, `FakeNotifier`, `FakeUser` (không cần HTTP).

| File | Nội dung |
|------|----------|
| `AuthTests.cs` | Đăng ký, đăng nhập, tài khoản khóa, SĐT không tồn tại trả cùng lỗi như sai mật khẩu, kiểm tra khóa JWT theo môi trường (Theory 4 ca) |
| `BookingTests.cs` | TC-BOOK-01 (5 người đặt 1 suất → 1 thành công), TC-BOOK-02, availability, hết hạn (BR-04) |
| `QueueTests.cs` | TC-CI-01/02, TV-03, TC-Q-01/02, luồng CLS, TC-ADM-01/02, bác sĩ A không thao tác lượt của bác sĩ B |
| `ExamTests.cs` | Tra cứu hồ sơ + CCCD duy nhất, sinh hiệu + BMI, TC-EX-01, TC-EX-02 (loại file, kích thước, file giả mạo đuôi, đọc lại đúng từng byte từ CSDL, đúng chủ), TC-SEC-01 + hành trình bệnh nhân, nhắc tái khám một lần, chuyển file cũ trên đĩa vào CSDL |

Ca đồng thời (TV-01, TV-02, TV-03) chạy `Task.WhenAll` nhiều service, mỗi service một `DbContext` riêng, trên cùng DB thật.

Lệnh: `dotnet test backend/Clinic.sln` (cần SQL Server `localhost\SQLEXPRESS01`; tắt API đang chạy trước khi build).
