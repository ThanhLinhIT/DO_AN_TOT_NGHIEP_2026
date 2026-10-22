# Tài liệu API — Hệ thống đặt lịch khám & hàng đợi thời gian thực

Base URL mặc định khi chạy local: `http://localhost:5088` (profile `http` trong `launchSettings.json`). Swagger: `/swagger` — **chỉ mở ở môi trường Development**.

## 1. Quy ước chung

| Mục | Quy ước |
|-----|---------|
| Xác thực | JWT Bearer: header `Authorization: Bearer <token>` (lấy từ `/api/auth/login`). SignalR truyền qua query `access_token`. |
| Định dạng | JSON, `camelCase`. Enum là **chuỗi** (`"Morning"`, `"Waiting"`…); input nhận cả chuỗi lẫn số. |
| Ngày giờ | `DateOnly` = `"2026-09-22"`; `DateTime` = giờ địa phương không kèm múi giờ (`"2026-09-22T09:15:00"`). |
| Lỗi | Mọi lỗi trả `{ "code": "...", "message": "..." }` (message tiếng Việt, hiển thị thẳng cho người dùng). HTTP 400 nghiệp vụ/validation, 401 chưa đăng nhập hoặc tài khoản đã bị khóa (token cũ bị từ chối ngay), 403 sai quyền, 404 không tìm thấy, 409 xung đột đồng thời, 429 gửi quá nhiều yêu cầu đăng nhập, 500 lỗi hệ thống (`SERVER_ERROR`). |

### Enum

| Enum | Giá trị |
|------|---------|
| `UserRole` | `Admin`, `Reception`, `Doctor`, `Patient` |
| `Session` | `Morning` (07:30–11:30), `Afternoon` (13:30–17:00) |
| `AppointmentStatus` | `Booked`, `CheckedIn`, `Cancelled`, `Expired` |
| `VisitStatus` | `Waiting`, `Called`, `Examining`, `WaitingCls`, `Done`, `Skipped` |
| `Gender` | `Male`, `Female`, `Other` |
| `NotificationType` | `NearTurn`, `Called`, `Absent`, `Skipped`, `RecheckReminder`, `ClsOrdered`, `ClsFileAdded`, `QueueTransferred`, `Completed` |
| `SlotAvailability` | `Open`, `Full`, `NoShift`, `Past` |

### Mã lỗi nghiệp vụ

| Code | Khi nào |
|------|---------|
| `VALIDATION` | Dữ liệu vào sai định dạng / thiếu |
| `NOT_FOUND`, `FORBIDDEN`, `CONFLICT` | Chung |
| `PHONE_EXISTS` | SĐT đã có tài khoản |
| `CONFLICT` (hồ sơ) | Số CCCD đã thuộc hồ sơ bệnh nhân khác |
| `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED` | Đăng nhập (SĐT không tồn tại cũng trả `INVALID_CREDENTIALS` — không lộ SĐT nào đã đăng ký) |
| `TOO_MANY_REQUESTS` | HTTP 429: quá 20 lần `login`/`register` trong 1 phút từ cùng một IP |
| `QUOTA_FULL` | Buổi đã đủ ngưỡng (BR-02) |
| `DUPLICATE_BOOKING` | Đã có lịch cùng chuyên khoa cùng buổi (BR-01) |
| `NO_SHIFT`, `PAST_SESSION` | Buổi không có lịch trực / đã qua |
| `QR_NOT_FOUND`, `QR_USED`, `QR_WRONG_SESSION`, `QR_EXPIRED`, `QR_CANCELLED` | Check-in (BR-03) |
| `NO_DOCTOR_ON_DUTY` | Không có bác sĩ trực để phân (BR-05) |
| `ALREADY_CALLING` | Bác sĩ đang có người Đã gọi / Đang khám |
| `INVALID_STATE` | Thao tác không hợp lệ với trạng thái hiện tại |
| `CONCLUSION_REQUIRED` | Hoàn tất khi chưa có kết luận (BR-10) |
| `EXAM_LOCKED` | Sửa nội dung khám đã hoàn tất (BR-10) |
| `ATTACH_EXPIRED`, `FILE_TYPE`, `FILE_TOO_LARGE` | Đính kèm KQ CLS (BR-11, NFR-08) |
| `SHIFT_CONFLICT`, `QUOTA_BELOW_BOOKED` | Lịch trực & ngưỡng |
| `NO_RECEIVER_DOCTOR` | Chuyển hàng đợi khi không còn bác sĩ nhận |

## 2. Xác thực — `/api/auth`

| Method | Path | Quyền | Body → Response |
|--------|------|-------|-----------------|
| POST | `/login` | Ẩn danh | `{ phone, password }` → `AuthResponse` |
| POST | `/register` | Ẩn danh | `{ phone, password, fullName }` → `AuthResponse` (tạo tài khoản bệnh nhân; SĐT 10 số bắt đầu bằng 0, mật khẩu ≥ 6 ký tự) |
| GET | `/me` | Đã đăng nhập | → `MeResponse` |

`AuthResponse = { token, expiresAt, user: MeResponse }`
`MeResponse = { userId, phone, fullName, role, patientId?, doctorId?, specialtyName? }`

## 3. Bệnh nhân — đặt lịch `/api/booking` (role `Patient`)

| Method | Path | Mô tả |
|--------|------|-------|
| GET | `/specialties` | Chuyên khoa đang nhận khám → `SpecialtyDto[]` |
| GET | `/availability?specialtyId=&from=&days=7` | Tình trạng từng buổi → `SlotDto[] { date, session, status, maxBookings, booked, remaining }` |
| POST | `/appointments` | `{ specialtyId, date, session }` → `AppointmentDto` (lỗi: `QUOTA_FULL`, `DUPLICATE_BOOKING`, `NO_SHIFT`, `PAST_SESSION`) |
| GET | `/appointments` | Lịch hẹn của tôi → `AppointmentDto[]` |
| GET | `/appointments/{id}` | → `AppointmentDto` |
| GET | `/appointments/{id}/progress` | Tiến độ hàng đợi đặt lịch → `BookingProgressDto` |
| POST | `/appointments/{id}/cancel` | Hủy (chỉ khi `Booked`) → `AppointmentDto` |

`AppointmentDto = { id, code, specialtyId, specialtyName, date, session, sessionTime, status, qrToken, createdAt, checkedInAt, visitId?, queueNumber?, doctorName?, visitStatus?, bookingNo, expectedAt, keepSlotUntil }` — `qrToken` là nội dung mã QR; `code` (LH…) dùng để nhập tay; `bookingNo` là số giữ đến khi khám; `keepSlotUntil = expectedAt + LateGraceMinutes`.

`BookingProgressDto = { appointmentId, status, specialtyId, specialtyName, date, session, sessionTime, bookingNo, expectedAt, keepSlotUntil, nowServingNo?, aheadNotDone, aheadCheckedIn, doctorsOnDuty, estimatedCallAt, isToday, visitId? }` — `aheadNotDone`: số người có số nhỏ hơn chưa khám xong; `nowServingNo`: số vừa được gọi của chuyên khoa (trường null bị lược khỏi JSON).

## 4. Bệnh nhân — hồ sơ, hành trình, thông báo `/api/patient` (role `Patient`)

| Method | Path | Mô tả |
|--------|------|-------|
| GET / PUT | `/profile` | Hồ sơ của chính bệnh nhân → `PatientRecordDto`; PUT body `SavePatientRequest` (xem mục 4b) |
| GET | `/visits/current` | Lượt khám hôm nay → `PatientVisitDto` (**204** nếu chưa check-in) |
| GET | `/visits` | Lịch sử → `VisitHistoryItemDto[]` |
| GET | `/visits/{id}` | → `VisitDetailDto` |
| POST | `/visits/{id}/cls-returned` | "Tôi đã có KQ CLS" → quay lại hàng đợi → `PatientVisitDto` |
| GET | `/notifications?take=50` | → `NotificationDto[] { id, type, title, body, visitId, appointmentId, isRead, createdAt }` |
| PUT | `/notifications/{id}/read` · `/notifications/read-all` | 204 |

`PatientVisitDto` có thêm `nowServingNumber`, `peopleAhead`, `waitingCount` cho màn theo dõi hàng đợi (FR-BN-10).

## 4b. Hồ sơ bệnh nhân (mini-HIS) — `/api/patients` (role `Reception`, `Doctor`, `Admin`)

Mã bệnh nhân hiển thị: `BN` + Id 6 chữ số (VD `BN000123`). **BHYT / viện phí ngoài phạm vi (PRD 5.2)** — không có trường bảo hiểm.

| Method | Path | Mô tả |
|--------|------|-------|
| GET | `?q=&take=30` | Tra cứu theo họ tên (có/không dấu), SĐT, mã BN, số CCCD; `q` rỗng → hồ sơ cập nhật gần nhất → `PatientSearchItemDto[]` |
| GET | `/{id}` | → `PatientRecordDto` |
| PUT | `/{id}` | `SavePatientRequest` → `PatientRecordDto`. Lỗi: `VALIDATION`, `CONFLICT` (CCCD trùng hồ sơ khác) |
| GET | `/{id}/visits` | Lượt khám đã hoàn tất. **Chỉ bác sĩ thấy `diagnosis`/`conclusion`**; tiếp nhận/quản trị nhận `null` (bảo mật thông tin y tế) |
| GET | `/{id}/visits/{visitId}` | Chi tiết lượt khám (chỉ **Doctor**) → `VisitDetailDto` |

`PatientRecordDto = { id, code, phone, fullName, dateOfBirth, age, gender, address, identityNumber, occupation, bloodType, emergencyContactName, emergencyContactPhone, emergencyContactRelation, allergyNote, medicalHistory, familyHistory, createdAt, updatedAt, visitCount, lastVisitDate }`
`SavePatientRequest` = các trường sửa được ở trên. Ràng buộc: CCCD 12 chữ số (duy nhất), nhóm máu ∈ {A±, B±, AB±, O±}, SĐT người liên hệ 10 số, ngày sinh không ở tương lai.
Bệnh nhân tự sửa hồ sơ qua `GET/PUT /api/patient/profile` (cùng DTO).

## 5. Tiếp nhận — `/api/reception` (role `Reception`, `Admin`)

| Method | Path | Mô tả |
|--------|------|-------|
| POST | `/checkin` | `{ token }` (quét QR) hoặc `{ code }` (nhập tay) → `CheckinResult { visitId, queueNumber, doctorId, doctorCode, doctorName, doctorTitle, specialtyName, patientName, patientAge, patientGender, allergyNote, appointmentCode, assignmentReason, patientId, patientCode, expectedAt, priorityAt, arrivedLate }` — `queueNumber` = số đặt lịch; `priorityAt` = mốc ưu tiên trong hàng đợi bác sĩ (giờ dự kiến, hoặc giờ check-in nếu trễ quá `LateGraceMinutes`). Lỗi: `QR_*`, `NO_DOCTOR_ON_DUTY` |
| GET | `/pending?date=&session=` | Lịch hẹn `Booked` của buổi (mặc định buổi hiện tại) → `PendingAppointmentDto[] { id, code, patientName, phone, specialtyId, specialtyName, date, session, patientId, patientCode, patientAge, patientGender, bookingNo, expectedAt }`, sắp theo chuyên khoa rồi số |

## 6. Bác sĩ — hàng đợi & khám `/api/doctor` (role `Doctor`)

Mọi thao tác hàng đợi trả về snapshot `DoctorQueueDto` mới:
`{ doctorId, doctorCode, doctorName, specialtyName, date, session, isOnLeave, examining?, called?, waiting[], waitingCls[], finished[], nearTurnThreshold, absentLimit }`, mỗi phần tử là `VisitItemDto` (có thêm `arrivedLate`, `expectedAt`; `waiting` sắp theo `queuedAt` rồi số).

| Method | Path | Mô tả |
|--------|------|-------|
| GET | `/queue?date=&session=` | Snapshot hàng đợi |
| POST | `/queue/call-next` | Gọi số tiếp theo (lỗi `ALREADY_CALLING`) |
| POST | `/visits/{id}/confirm` | Bệnh nhân có mặt → Đang khám |
| POST | `/visits/{id}/absent` | Vắng mặt (lần 1 xuống cuối hàng, lần `absentLimit` → Bỏ lượt, BR-08) |
| POST | `/visits/{id}/cls-orders` | Body `[{ clsServiceId, note }]` → Chờ KQ CLS |
| POST | `/visits/{id}/return-to-queue` | Bác sĩ đưa BN đã có KQ CLS về hàng đợi |
| GET | `/visits/{id}` | → `VisitDetailDto` |
| PUT | `/visits/{id}/exam` | Lưu nháp `ExamRequest { symptoms, diagnosis, conclusion, advice, prescription, recheckDate, recheckNote, pulse, temperature, bpSystolic, bpDiastolic, respiratoryRate, spO2, weightKg, heightCm }` — sinh hiệu tùy chọn, có giới hạn chặn nhập sai (mạch 20–250, nhiệt độ 30–45 °C, HA tâm thu 50–300 > tâm trương 20–200, nhịp thở 5–80, SpO2 50–100, cân nặng 0,5–400 kg, chiều cao 30–250 cm). `ExamDto` trả thêm `bmi` |
| POST | `/visits/{id}/complete` | Hoàn tất (body `ExamRequest` tuỳ chọn). Lỗi `CONCLUSION_REQUIRED`, `EXAM_LOCKED` |
| POST | `/visits/{id}/files` | `multipart/form-data`, field `file` (PDF/JPG/PNG ≤ `MaxFileMb`) → `ClsFileDto { id, fileName, contentType, sizeBytes, uploadedAt }`. Server kiểm tra đuôi file **và chữ ký đầu file** (`%PDF-`, PNG, JPEG) — đuôi không khớp nội dung → `FILE_TYPE`; `contentType` suy từ đuôi, không lấy từ client. Nội dung lưu trong CSDL |
| DELETE | `/files/{id}` | Xoá file đính kèm → 204 |
| GET | `/visits/recent-done?date=` | Lượt đã xong trong ngày → `VisitHistoryItemDto[]` |
| GET | `/visits/attachable` | BS-04: lượt Hoàn tất còn trong hạn đính kèm bổ sung (có `attachDeadline`) → `VisitHistoryItemDto[]` |
| GET | `/patients/{id}/history?excludeVisitId=` | Lịch sử khám của bệnh nhân |
| GET | `/cls-services` | Dịch vụ CLS đang hoạt động |

### Xem file KQ CLS — `GET /api/files/{id}`

Trả JSON `ClsFileContentDto { id, fileName, contentType, sizeBytes, base64 }` (nội dung đọc từ bảng `ClsFileContents`). Web hiển thị trong hộp thoại: ảnh qua `data:` URL, PDF qua Blob URL (có nút mở tab mới / tải về).

Quyền: **bệnh nhân** chỉ file của lượt khám mình; **bác sĩ** file của lượt mình phụ trách hoặc của bệnh nhân từng/đang khám với mình; tiếp nhận/quản trị không xem nội dung y khoa → 404.

## 7. Quản trị — `/api/admin` (role `Admin`)

| Method | Path | Mô tả |
|--------|------|-------|
| GET / POST | `/accounts` | `StaffAccountDto[]`; tạo `{ phone, fullName, role, doctorId?, password }` — chỉ `Reception`/`Doctor`; **mật khẩu bắt buộc, ≥ 8 ký tự** (không có mật khẩu mặc định; web sinh ngẫu nhiên); `Doctor` bắt buộc `doctorId` chưa gắn tài khoản |
| PUT | `/accounts/{id}` | `{ phone, fullName, doctorId?, newPassword? }` (`newPassword` ≥ 8 ký tự nếu có) |
| POST | `/accounts/{id}/lock` · `/unlock` | Khoá / mở khoá — có hiệu lực ngay với token đang dùng |
| GET / POST / PUT | `/specialties[/{id}]` | `{ name, description, isActive }` |
| GET / POST / PUT | `/doctors[/{id}]` (`?specialtyId=`) | `{ fullName, title, specialtyId, isActive }` |
| GET / POST / PUT | `/cls-services[/{id}]` | `{ code, name, group, place, isActive }` |
| GET / PUT | `/settings` | Từ điển `{ NearTurnThreshold, AbsentLimit, ClsAttachDays, MaxFileMb, RecheckReminderDays, AvgExamMinutes, LateGraceMinutes }` (giá trị chuỗi số nguyên) |
| GET | `/shifts?from=&to=` | Lưới lịch trực `ShiftCellDto[] { specialtyId, date, session, doctors[], maxBookings, bookedCount }` |
| PUT | `/shifts` | `{ specialtyId, date, session, doctorIds[], maxBookings }` (lỗi `QUOTA_BELOW_BOOKED`, `SHIFT_CONFLICT`) |
| DELETE | `/shifts?specialtyId=&date=&session=` | Xoá ô lịch trực |
| GET | `/queues?specialtyId=&date=&session=` | Hàng đợi các bác sĩ trong chuyên khoa → `AdminQueueDto[]` |
| POST | `/doctors/{id}/leave` | `{ date?, session?, onLeave }` — đánh dấu nghỉ đột xuất |
| POST | `/doctors/{id}/transfer-queue` | `{ date?, session? }` → `TransferResult` (chia đều cho bác sĩ còn trực; `NO_RECEIVER_DOCTOR`) |

## 8. Realtime — SignalR `/hubs/queue`

Kết nối: `new HubConnectionBuilder().withUrl("/hubs/queue", { accessTokenFactory: () => token }).withAutomaticReconnect()`.
Server tự gán group theo JWT (client không tự chọn — BR-13): bệnh nhân → `patient-{id}`, bác sĩ → `doctor-{id}`, tiếp nhận/quản trị → `staff`.

| Sự kiện | Payload | Client làm gì |
|---------|---------|---------------|
| `QueueChanged` | `{ doctorId }` | Bác sĩ gọi lại `GET /api/doctor/queue`; tiếp nhận gọi lại `/reception/pending`; admin gọi lại `/admin/queues` |
| `VisitChanged` | lượt khám của bệnh nhân | Gọi lại `GET /api/patient/visits/current` |
| `BookingQueueChanged` | `{ appointmentId }` — chỉ gửi bệnh nhân còn lịch "Đã đặt lịch" ở chuyên khoa-buổi vừa thay đổi | Gọi lại `GET /api/booking/appointments/{id}/progress` |
| `Notification` | `NotificationDto` | Hiển thị thông báo |

Sau `onreconnected` client **luôn** gọi lại REST để đồng bộ (không dựa vào sự kiện bị lỡ).
