# Kiến trúc Backend — Hệ thống đặt lịch khám & hàng đợi thời gian thực

Tài liệu tham chiếu: PRD v4.6 · SRS v2.1 · UseCase v2.4. Prototype UI: `QLPhongKham/`.

## 1. Quyết định đã chốt

| # | Quyết định | Lý do |
|---|-----------|-------|
| 1 | **ASP.NET Core 9 Web API**, một project `Clinic.Api` (monolith) | Đúng PRD mục 9; 1 sinh viên, dễ debug, không tách microservice |
| 2 | **SQL Server** + **EF Core** (code-first, migration) | Đúng PRD; migration = lịch sử thay đổi CSDL có kiểm soát |
| 3 | **SignalR** cho đồng bộ thời gian thực | Có sẵn trong .NET, tự reconnect, group theo bác sĩ / bệnh nhân, JWT trên hub |
| 4 | **JWT** + phân quyền theo vai trò (`Admin`, `Reception`, `Doctor`, `Patient`) | PRD mục 8, SRS NFR-06 |
| 5 | **Giữ luồng CLS** của prototype (chỉ định → chờ KQ → quay lại hàng đợi) | Theo yêu cầu người thực hiện; PRD sẽ cần cập nhật mục 5.2 |
| 6 | Kiểm tra ngưỡng / phân bác sĩ / gọi bệnh nhân chạy **trong transaction `Serializable`** + **ràng buộc unique ở DB** | BR-02, BR-05, BR-09 (SRS mục 11.1) — không tin số liệu giao diện |
| 7 | File CLS lưu trên đĩa (`App_Data/uploads`), metadata trong DB, tải qua API có kiểm quyền | NFR-08, BR-13 |
| 8 | Thông báo: lưu bảng `Notifications` (in-app) + đẩy SignalR; FCM là adapter cắm sau (`IPushSender`) | SRS 9.2: lỗi gửi push không được chặn nghiệp vụ |

## 2. Cấu trúc thư mục (layered, theo chuẩn ASP.NET Core)

```
backend/
├── Clinic.sln
├── src/Clinic.Api/
│   ├── Program.cs                 # đăng ký DI, auth, SignalR, middleware, swagger
│   ├── appsettings.json           # ConnectionStrings, Jwt, Clinic (giờ buổi, thư mục upload)
│   ├── Common/                    # dùng chung, không chứa nghiệp vụ
│   │   ├── AppException.cs        # lỗi nghiệp vụ có mã (ErrorCode) → HTTP 400/404/409
│   │   ├── ErrorHandlingMiddleware.cs
│   │   ├── CurrentUser.cs         # đọc claims từ JWT (UserId, Role, PatientId, DoctorId)
│   │   └── SessionTime.cs         # buổi sáng/chiều: giờ bắt đầu/kết thúc, buổi hiện tại
│   ├── Data/
│   │   ├── ClinicDbContext.cs     # DbSet + cấu hình quan hệ, index, ràng buộc
│   │   ├── DbSeeder.cs            # dữ liệu demo (tài khoản, chuyên khoa, bác sĩ, lịch trực…)
│   │   └── Migrations/
│   ├── Models/                    # Entity (bảng) + enum trạng thái
│   ├── Dtos/                      # request/response, tách theo nhóm chức năng
│   ├── Services/                  # TOÀN BỘ nghiệp vụ nằm ở đây
│   │   ├── AuthService.cs         # BN-01, TN/BS-01, QT-01 login
│   │   ├── BookingService.cs      # BN-03: ngưỡng, BR-01/02/04, QR
│   │   ├── CheckinService.cs      # TN-02: BR-03/05/06, cân bằng tải
│   │   ├── QueueService.cs        # BS-02: gọi, xác nhận, vắng mặt, CLS, chuyển hàng đợi (BR-07..12)
│   │   ├── ExamService.cs         # BS-03/04: khám, hoàn tất, đính kèm (BR-10/11)
│   │   ├── NotificationService.cs # 4 loại thông báo bắt buộc + CLS
│   │   ├── FileStorage.cs
│   │   └── Admin/*.cs             # CRUD dữ liệu nền (QT-01/02)
│   ├── Controllers/               # mỏng: nhận request → gọi service → trả DTO
│   ├── Hubs/
│   │   ├── QueueHub.cs            # kết nối, gán group theo vai trò
│   │   └── RealtimeNotifier.cs    # gửi sự kiện QueueChanged / VisitChanged / Notification
│   └── BackgroundJobs/
│       ├── ExpireAppointmentsJob.cs   # BR-04: hết buổi → "Hết hạn chưa đến"
│       └── RecheckReminderJob.cs      # FR-BN-17: nhắc tái khám
└── tests/Clinic.Tests/            # xUnit: quy tắc nghiệp vụ trọng yếu (TC-BOOK, TC-CI, TC-Q, TC-EX, TC-ADM)
```

Nguyên tắc:
- **Controller không chứa if nghiệp vụ.** Mọi quy tắc BR-xx nằm trong `Services/`, mỗi quy tắc có comment `// BR-xx`.
- **Service ném `AppException(ErrorCode, message)`**; middleware đổi thành JSON `{ code, message }`. Frontend hiển thị `message` (tiếng Việt), test kiểm tra `code`.
- **Một DbContext, không repository pattern** — EF Core đã là repository/unit-of-work; thêm lớp chỉ làm khó debug.
- **Không AutoMapper** — map tay bằng static `ToDto()` để đọc là hiểu.

## 3. Mô hình dữ liệu (ERD)

```
Users 1──0..1 Patients            Users 1──0..1 Doctors N──1 Specialties
                │                                │
                │                            Shifts (Doctor × Date × Session)  [unique]
                │
                │            SessionQuotas (Specialty × Date × Session, MaxBookings) [unique]
                │
Appointments N──1 Patients, N──1 Specialties
    │ 1
    │ 0..1
Visits N──1 Doctors  (QueueNumber unique theo Doctor×Date×Session)
    │ 1──0..1 ExamRecords
    │ 1──N   ClsOrders N──1 ClsServices
    │ 1──N   ClsFiles
Notifications N──1 Patients (tuỳ chọn → Visits / Appointments)
SystemSettings (key/value)
```

### 3.1 Bảng và ràng buộc chính

| Bảng | Cột chính | Ràng buộc / index |
|------|-----------|-------------------|
| **Users** | Id, Phone, PasswordHash, FullName, Role (enum), IsActive, CreatedAt | `UX_Users_Phone` unique |
| **Patients** | Id, UserId, FullName, DateOfBirth?, Gender?, AllergyNote?, FcmToken? | `UX_Patients_UserId` unique; xoá User → xoá Patient |
| **Specialties** | Id, Name, Description, IsActive | `UX_Specialties_Name` |
| **Doctors** | Id, Code (BS01), FullName, Title, SpecialtyId, UserId?, IsActive | `UX_Doctors_Code`, `UX_Doctors_UserId` (filtered not null); **tie-break cân bằng tải = Id nhỏ hơn** |
| **Shifts** (lịch trực) | Id, DoctorId, Date, Session, IsOnLeave | `UX_Shifts_Doctor_Date_Session` unique (FR-QT-03) |
| **SessionQuotas** (ngưỡng) | Id, SpecialtyId, Date, Session, MaxBookings | unique (Specialty, Date, Session); `CK MaxBookings > 0` |
| **Appointments** | Id, Code (LH…), PatientId, SpecialtyId, Date, Session, Status, QrToken, CreatedAt, CheckedInAt?, CancelledAt?, ExpiredAt? | `UX_Appointments_Code`, `UX_Appointments_QrToken`; **`UX_Appointments_Patient_Specialty_Booked` filtered `WHERE Status = Booked`** ⇒ BR-01 tuyệt đối |
| **Visits** | Id, AppointmentId, PatientId, DoctorId, Date, Session, QueueNumber, Status, AbsentCount, CheckedInAt, QueuedAt, CalledAt?, StartedAt?, CompletedAt?, ReturnedFromCls, ClsSlipNo?, ClsOrderedAt?, NearTurnNotified | `UX_Visits_Appointment` unique; `UX_Visits_Doctor_Date_Session_No` unique (BR-06); **`UX_Visits_Doctor_Active` filtered `WHERE Status IN (Called, Examining)`** ⇒ BR-09 tuyệt đối |
| **ExamRecords** | Id, VisitId, Symptoms, Diagnosis, Conclusion, Advice, Prescription, RecheckDate?, RecheckNote?, UpdatedAt | `UX_ExamRecords_VisitId` |
| **ClsServices** | Id, Code, Name, Group, Place, IsActive | `UX_ClsServices_Code` |
| **ClsOrders** | Id, VisitId, ClsServiceId, Note, OrderedAt | unique (VisitId, ClsServiceId) |
| **ClsFiles** | Id, VisitId, FileName, StoredName, ContentType, SizeBytes, UploadedAt, UploadedByUserId | |
| **Notifications** | Id, PatientId, Type, Title, Body, VisitId?, AppointmentId?, IsRead, CreatedAt | index (PatientId, CreatedAt desc) |
| **SystemSettings** | Key (PK), Value | `NearTurnThreshold=2`, `AbsentLimit=2`, `ClsAttachDays=7`, `MaxFileMb=10`, `RecheckReminderDays=1` |

Quan hệ xoá: dữ liệu nghiệp vụ (Appointments, Visits, ExamRecords…) **không cascade** từ dữ liệu nền (Doctor, Specialty) — dùng `Restrict` để không mất lịch sử. Dữ liệu con của một lượt khám (ClsOrders, ClsFiles, ExamRecords) cascade theo Visit.

### 3.2 Máy trạng thái

**Appointment.Status**: `Booked → CheckedIn | Cancelled | Expired` (3 trạng thái cuối).

**Visit.Status** (giữ luồng CLS theo prototype):

```
Waiting ──call──▶ Called ──confirm──▶ Examining ──complete──▶ Done
   ▲                │                     │
   │ absent lần 1   │ absent lần 2        │ orderCls
   └────────────────┴──▶ Skipped          ▼
   ▲                                  WaitingCls
   └──── patientReturned / staffReturn ────┘   (ReturnedFromCls = true, QueuedAt = now)
```

- Vị trí trong hàng đợi = thứ tự `QueuedAt` (rồi `Id`). Check-in: `QueuedAt = CheckedInAt`. Vắng mặt lần 1 / quay lại từ CLS: `QueuedAt = now` (xuống cuối). Chuyển hàng đợi (BR-12): **giữ nguyên `QueuedAt`** nên tự trộn đúng theo giờ check-in gốc.
- `QueueNumber` cấp một lần khi check-in, đánh riêng theo (Doctor, Date, Session), không đổi khi chuyển bác sĩ hay quay lại.

## 4. Quy tắc nghiệp vụ → nơi thực thi

| BR | Thực thi ở đâu | Cơ chế |
|----|----------------|--------|
| BR-01 | `BookingService.Book` + DB | Kiểm tra trước + filtered unique index (chặn race) |
| BR-02 | `BookingService.Book` | Transaction `Serializable`: `COUNT(Booked) < MaxBookings` rồi insert; retry khi deadlock |
| BR-03 | `CheckinService.Checkin` | `QrToken` lookup; kiểm tra Status=Booked, Date=hôm nay, Session=buổi hiện tại; update có điều kiện `WHERE Status=Booked` (0 row ⇒ đã dùng) |
| BR-04 | `ExpireAppointmentsJob` | mỗi phút: `Booked` có (Date,Session) đã kết thúc → `Expired` + vô hiệu QR |
| BR-05 | `CheckinService.AssignDoctor` | Transaction `Serializable`: đếm Waiting theo từng bác sĩ trực (không nghỉ), min → Id nhỏ nhất |
| BR-06 | `CheckinService` | `MAX(QueueNumber)+1` trong cùng transaction; unique index bảo vệ |
| BR-07 | `QueueService.ConfirmArrived` | chỉ `Called → Examining` |
| BR-08 | `QueueService.MarkAbsent` | `AbsentCount+1`; `< AbsentLimit` → Waiting cuối; `≥` → Skipped |
| BR-09 | `QueueService.CallNext` + DB | kiểm tra không có Called/Examining; filtered unique index chặn race |
| BR-10 | `ExamService.Complete` | Conclusion bắt buộc; sau Done: `SaveExam` bị từ chối (`EXAM_LOCKED`) |
| BR-11 | `ExamService.AttachFile` | `CompletedAt + ClsAttachDays >= now` |
| BR-12 | `QueueService.TransferQueue` | 1 transaction: đánh dấu `IsOnLeave`, phân lại từng lượt Waiting theo BR-05, giữ `QueuedAt` |
| BR-13 | `CurrentUser` + mọi query bệnh nhân | luôn lọc `PatientId == CurrentUser.PatientId`; SignalR chỉ join group của chính mình |

## 5. Đồng bộ thời gian thực (SignalR)

- Hub: `/hubs/queue`, xác thực JWT qua `access_token` query (chuẩn SignalR).
- Khi kết nối, server tự gán group theo claims (client không được tự chọn group ⇒ BR-13):
  - Doctor → `doctor-{doctorId}` · Patient → `patient-{patientId}` · Reception/Admin → `staff`.
- Sự kiện server → client:
  - `QueueChanged(doctorId)` → group bác sĩ + `staff`: client gọi lại `GET /api/doctor/queue` (snapshot). Gửi snapshot thay vì diff ⇒ không lệch trạng thái, xử lý mất mạng đơn giản.
  - `VisitChanged(visitDto)` → group bệnh nhân: trạng thái, số đang khám, số người phía trước.
  - `Notification(notificationDto)` → group bệnh nhân.
- **Kết nối lại (NFR-02)**: client dùng `withAutomaticReconnect`; sự kiện `onreconnected` ⇒ gọi lại REST để lấy snapshot. Độ trễ = 1 round-trip.
- Mọi service thay đổi trạng thái gọi `IRealtimeNotifier` **sau khi** `SaveChanges` thành công.

## 6. API (prefix `/api`)

| Nhóm | Endpoint | Vai trò |
|------|----------|---------|
| Auth | `POST auth/login` · `POST auth/register` (bệnh nhân) · `GET auth/me` | tất cả |
| Patient | `GET/PUT patient/profile` · `GET patient/notifications` · `PUT patient/notifications/{id}/read` | Patient |
| Booking | `GET booking/specialties` · `GET booking/availability?specialtyId&from&days` · `POST booking/appointments` · `GET booking/appointments` · `GET booking/appointments/{id}` · `POST booking/appointments/{id}/cancel` | Patient |
| Journey | `GET patient/visits/current` · `GET patient/visits` (lịch sử) · `GET patient/visits/{id}` · `POST patient/visits/{id}/cls-returned` · `GET files/{id}` | Patient |
| Reception | `POST reception/checkin { code }` · `GET reception/pending?date&session` | Reception |
| Doctor | `GET doctor/queue` · `POST doctor/queue/call-next` · `POST doctor/visits/{id}/confirm` · `POST doctor/visits/{id}/absent` · `POST doctor/visits/{id}/return-to-queue` · `GET doctor/visits/{id}` · `PUT doctor/visits/{id}/exam` · `POST doctor/visits/{id}/cls-orders` · `POST doctor/visits/{id}/complete` · `POST doctor/visits/{id}/files` · `DELETE doctor/files/{id}` · `GET doctor/visits/recent-done` · `GET doctor/patients/{id}/history` · `GET doctor/cls-services` | Doctor |
| Admin | CRUD `admin/accounts`, `admin/specialties`, `admin/doctors`, `admin/cls-services` · `GET/PUT admin/shifts?from&to` · `PUT admin/quotas` · `GET/PUT admin/settings` · `GET admin/queues?date&session&specialtyId` · `POST admin/doctors/{id}/leave` · `POST admin/doctors/{id}/transfer-queue` | Admin |

Quy ước: thành công trả DTO trực tiếp; lỗi trả `{ code: "QUOTA_FULL", message: "Buổi này đã đủ ngưỡng đặt lịch" }` với HTTP 400 (nghiệp vụ), 401/403 (quyền), 404 (không tìm thấy), 409 (xung đột đồng thời).

## 7. Mã lỗi nghiệp vụ (ErrorCode)

`PHONE_EXISTS`, `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`, `QUOTA_FULL`, `DUPLICATE_BOOKING`, `NO_SHIFT`, `PAST_SESSION`,
`QR_NOT_FOUND`, `QR_USED`, `QR_WRONG_SESSION`, `QR_EXPIRED`, `QR_CANCELLED`, `NO_DOCTOR_ON_DUTY`,
`ALREADY_CALLING`, `INVALID_STATE`, `CONCLUSION_REQUIRED`, `EXAM_LOCKED`, `ATTACH_EXPIRED`, `FILE_TYPE`, `FILE_TOO_LARGE`,
`SHIFT_CONFLICT`, `NO_RECEIVER_DOCTOR`, `VALIDATION`.

## 8. Cấu hình (`appsettings.json`)

```json
{
  "ConnectionStrings": { "Default": "Server=localhost\\SQLEXPRESS01;Database=ClinicQueue;Trusted_Connection=True;TrustServerCertificate=True" },
  "Jwt": { "Issuer": "clinic", "Audience": "clinic", "Key": "<32+ ký tự>", "ExpireHours": 12 },
  "Clinic": {
    "Sessions": { "Morning": { "Start": "07:30", "End": "11:30" }, "Afternoon": { "Start": "13:30", "End": "17:00" } },
    "UploadDir": "App_Data/uploads",
    "SeedDemoData": true,
    "DemoDate": null
  }
}
```

`DemoDate` (tuỳ chọn) — cố định "hôm nay" khi trình diễn để dữ liệu seed luôn khớp ngày; để `null` là dùng giờ hệ thống.

## 9. Kiểm thử

`tests/Clinic.Tests` (xUnit + SQL Server thật, mỗi lần chạy một DB tạm) phủ đúng bộ ca SRS mục 13:
TC-BOOK-01/02 · TC-CI-01/02 · TC-Q-01/02 · TC-EX-01/02 · TC-ADM-01/02 · TC-SEC-01. Ca đồng thời (TV-01, TV-02, TV-03) chạy `Task.WhenAll` nhiều service cùng lúc trên cùng DB thật.
