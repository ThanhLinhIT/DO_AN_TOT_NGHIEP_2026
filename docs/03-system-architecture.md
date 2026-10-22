# TÀI LIỆU KIẾN TRÚC HỆ THỐNG

**Đề tài:** Xây dựng hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực cho phòng khám đa khoa

| Thông tin | Nội dung |
|---|---|
| Loại tài liệu | Tài liệu kiến trúc phần mềm (Software Architecture Document) |
| Phiên bản | 1.1 |
| Ngày cập nhật | 06/10/2026 |
| Tài liệu liên quan | PRD v4.6 [1], SRS v2.1 [2], Đặc tả Use Case v2.4 [3]; `04-erd.md`, `05-sequence-diagrams.md`, `06-class-diagram.md`, `07-use-case-diagram.md` |

## MỤC LỤC

1. [Giới thiệu](#1-giới-thiệu)
2. [Mục tiêu và ràng buộc kiến trúc](#2-mục-tiêu-và-ràng-buộc-kiến-trúc)
3. [Góc nhìn ngữ cảnh](#3-góc-nhìn-ngữ-cảnh)
4. [Góc nhìn thành phần triển khai (container)](#4-góc-nhìn-thành-phần-triển-khai-container)
5. [Kiến trúc backend](#5-kiến-trúc-backend)
6. [Kiến trúc website nghiệp vụ](#6-kiến-trúc-website-nghiệp-vụ)
7. [Cơ chế đồng bộ thời gian thực](#7-cơ-chế-đồng-bộ-thời-gian-thực)
8. [Kiểm soát truy cập đồng thời](#8-kiểm-soát-truy-cập-đồng-thời)
9. [An toàn thông tin](#9-an-toàn-thông-tin)
10. [Góc nhìn triển khai](#10-góc-nhìn-triển-khai)
11. [Các quyết định kiến trúc](#11-các-quyết-định-kiến-trúc)
12. [Tài liệu tham khảo](#12-tài-liệu-tham-khảo)

---

## 1. Giới thiệu

### 1.1. Mục đích

Tài liệu mô tả kiến trúc phần mềm của hệ thống đặt lịch khám và theo dõi hàng đợi thời gian thực: các thành phần chính, trách nhiệm của từng thành phần, cách các thành phần giao tiếp, và lý do lựa chọn giải pháp kỹ thuật. Tài liệu là cơ sở để triển khai, kiểm thử, bảo trì hệ thống và để hội đồng đánh giá tính hợp lý của thiết kế.

### 1.2. Phạm vi

Tài liệu bao quát toàn bộ hệ thống gồm ba phần mềm dùng chung một backend: ứng dụng di động cho bệnh nhân (Flutter), website nghiệp vụ cho nhân viên (ReactJS) và Web API (ASP.NET Core). Chi tiết mô hình dữ liệu, tương tác và thiết kế lớp được trình bày trong các tài liệu riêng nêu ở bảng thông tin.

Tại thời điểm lập tài liệu, backend và website đã được hiện thực; ứng dụng di động và kênh thông báo đẩy Firebase Cloud Messaging (FCM) thuộc giai đoạn phát triển tiếp theo. Các thành phần chưa hiện thực được ghi chú rõ trong sơ đồ và bảng. Kênh FCM đã được hiện thực sau đó; thiết lập và tích hợp chi tiết trình bày trong `08-thong-bao-day-fcm.md`.

### 1.3. Phương pháp mô tả

Kiến trúc được mô tả theo nhiều góc nhìn (view) như khuyến nghị của ISO/IEC/IEEE 42010 [9]. Các sơ đồ cấu trúc sử dụng mô hình C4 [5] ở ba mức: ngữ cảnh (context), thành phần triển khai (container) và thành phần (component). Sơ đồ triển khai sử dụng ký hiệu UML 2.5 [4]. Toàn bộ sơ đồ được xây dựng bằng PlantUML; mã nguồn đặt tại `docs/diagrams/src/`.

### 1.4. Thuật ngữ và từ viết tắt

**Bảng 1.1.** Thuật ngữ và từ viết tắt

| Thuật ngữ | Giải thích |
|---|---|
| API | Application Programming Interface — giao diện lập trình ứng dụng |
| REST | Representational State Transfer — kiểu kiến trúc giao tiếp qua HTTP |
| SignalR | Thư viện giao tiếp thời gian thực của ASP.NET Core, mặc định dùng WebSocket |
| JWT | JSON Web Token — mã thông báo xác thực có chữ ký |
| EF Core | Entity Framework Core — bộ ánh xạ đối tượng – quan hệ (ORM) của .NET |
| CLS | Cận lâm sàng — xét nghiệm và chẩn đoán hình ảnh hỗ trợ chẩn đoán |
| FCM | Firebase Cloud Messaging — dịch vụ thông báo đẩy |
| BR-xx | Quy tắc nghiệp vụ được định nghĩa tại SRS mục 3 [2] |
| NFR-xx | Yêu cầu phi chức năng được định nghĩa tại SRS mục 10 [2] |
| Ảnh chụp trạng thái (snapshot) | Toàn bộ dữ liệu hiện tại của một đối tượng (hàng đợi, lượt khám) do máy chủ trả về tại một thời điểm |

---

## 2. Mục tiêu và ràng buộc kiến trúc

### 2.1. Mục tiêu chất lượng

Kiến trúc được định hướng bởi hai điểm nhấn kỹ thuật của đề tài (PRD mục 1.4 [1]) và các yêu cầu phi chức năng của SRS [2]. Bảng 2.1 liệt kê các mục tiêu chất lượng và giải pháp kiến trúc tương ứng.

**Bảng 2.1.** Mục tiêu chất lượng và giải pháp kiến trúc

| Mục tiêu | Nguồn | Giải pháp kiến trúc |
|---|---|---|
| Hàng đợi và tiến trình khám cập nhật trong vòng 2–3 giây, không cần làm mới thủ công | NFR-01 | Máy chủ phát sự kiện qua SignalR; client tải lại ảnh chụp trạng thái qua REST |
| Tự khôi phục sau khi mất kết nối, không hiển thị trạng thái lỗi thời | NFR-02 | Tự kết nối lại theo lịch lùi dần; đồng bộ lại toàn bộ qua REST mỗi khi kết nối được thiết lập |
| Không vượt ngưỡng, không lệch tải khi nhiều người thao tác đồng thời | NFR-05, SRS 11.1 | Giao dịch mức cô lập `Serializable` kèm cơ chế thử lại; chỉ mục duy nhất có điều kiện trong CSDL |
| Mỗi người dùng chỉ truy cập dữ liệu của mình, kể cả trên kênh thời gian thực | BR-13, NFR-06 | JWT phân vai trò; máy chủ tự gán nhóm SignalR theo claim |
| Lỗi gửi thông báo không làm gián đoạn nghiệp vụ chính | SRS 9.2, NFR-07 | Thông báo được gửi sau khi giao dịch nghiệp vụ hoàn tất; lỗi gửi chỉ được ghi nhật ký |
| Một điểm giao tiếp duy nhất cho website và ứng dụng di động | PRD mục 9 | Một Web API dùng chung cho mọi client |

### 2.2. Ràng buộc

- **Công nghệ** (PRD mục 9 [1]): website ReactJS, ứng dụng di động Flutter, backend ASP.NET Core, CSDL SQL Server, xác thực JWT.
- **Nguồn lực**: một sinh viên thực hiện trong khoảng 2,5 tháng; kiến trúc cần đơn giản để triển khai, gỡ lỗi và trình bày.
- **Phạm vi triển khai**: một phòng khám, một múi giờ, không đa khách thuê (multi-tenant) (SRS mục 2.2 [2]).

---

## 3. Góc nhìn ngữ cảnh

Hình 3.1 xác định ranh giới của hệ thống, các tác nhân sử dụng và hệ thống bên ngoài.

<p align="center"><img src="diagrams/arch-01-context.png" alt="Sơ đồ ngữ cảnh hệ thống"></p>
<p align="center"><em>Hình 3.1. Sơ đồ ngữ cảnh hệ thống (C4 mức 1)</em></p>

Hệ thống phục vụ bốn nhóm tác nhân. Bệnh nhân là người thụ hưởng chính và sử dụng ứng dụng di động; nhân viên tiếp nhận, bác sĩ và quản trị viên sử dụng website nghiệp vụ. Hệ thống bên ngoài duy nhất là FCM, được dùng để gửi thông báo đẩy khi ứng dụng di động không hoạt động ở tiền cảnh.

Theo PRD mục 4.3 [1], hệ thống có ba điểm ranh giới với thế giới thực: (i) check-in đòi hỏi bệnh nhân có mặt tại quầy và nhân viên quét mã QR; (ii) việc xác nhận bệnh nhân vào phòng khám là thao tác riêng của bác sĩ; (iii) việc thực hiện xét nghiệm, chẩn đoán hình ảnh diễn ra ngoài hệ thống — hệ thống chỉ tiếp nhận tệp kết quả.

---

## 4. Góc nhìn thành phần triển khai (container)

<p align="center"><img src="diagrams/arch-02-container.png" alt="Sơ đồ container"></p>
<p align="center"><em>Hình 4.1. Sơ đồ thành phần triển khai (C4 mức 2)</em></p>

**Bảng 4.1.** Các thành phần triển khai

| Thành phần | Công nghệ | Trách nhiệm | Trạng thái |
|---|---|---|---|
| Website nghiệp vụ | React 19, React Router 7, Tailwind CSS 4, `@microsoft/signalr`, `@zxing/browser` | Giao diện cho nhân viên tiếp nhận, bác sĩ, quản trị viên | Đã hiện thực |
| Ứng dụng bệnh nhân | Flutter | Đặt lịch, mã QR, theo dõi hàng đợi, kết quả khám, thông báo | Giai đoạn sau |
| Web API | ASP.NET Core 9, EF Core 9, SignalR | Toàn bộ nghiệp vụ, kiểm tra dữ liệu, phân quyền, phát sự kiện, tác vụ nền | Đã hiện thực |
| Cơ sở dữ liệu | SQL Server | Lưu trữ 15 bảng dữ liệu nghiệp vụ, gồm cả nội dung tệp kết quả CLS (bảng `ClsFileContents`, kiểu `varbinary(max)`) — xem `04-erd.md` | Đã hiện thực |
| FCM | Dịch vụ của Google | Thông báo đẩy tới thiết bị di động | Đã hiện thực (project Firebase `clinic-queue-6191e`, app Android `vn.clinic.mobile_app`) |

Client giao tiếp với Web API qua hai kênh: REST/JSON trên HTTPS cho mọi thao tác đọc và ghi, và SignalR trên WebSocket để nhận sự kiện thay đổi trạng thái.

---

## 5. Kiến trúc backend

### 5.1. Phân lớp

Backend được tổ chức thành một dự án duy nhất (`Clinic.Api`) theo kiến trúc phân lớp. Hình 5.1 thể hiện các thành phần bên trong và quan hệ phụ thuộc.

<p align="center"><img src="diagrams/arch-03-backend-components.png" alt="Sơ đồ thành phần backend"></p>
<p align="center"><em>Hình 5.1. Sơ đồ thành phần của Web API (C4 mức 3)</em></p>

**Bảng 5.1.** Trách nhiệm của các lớp trong backend

| Lớp | Thư mục | Trách nhiệm |
|---|---|---|
| Trình bày | `Controllers/`, `Hubs/`, `Common/ErrorHandlingMiddleware.cs` | Nhận yêu cầu HTTP, xác định người dùng từ JWT, gọi dịch vụ, trả DTO; chuyển lỗi nghiệp vụ thành JSON `{ code, message }`; quản lý kết nối SignalR |
| Nghiệp vụ | `Services/`, `BackgroundJobs/` | Thực thi toàn bộ quy tắc BR-01 đến BR-13, chuyển trạng thái, gửi thông báo, tác vụ định kỳ |
| Dùng chung | `Common/` | Người dùng hiện tại, giao dịch `Serializable`, đồng hồ hệ thống, khung giờ buổi khám, mã lỗi, thiết lập bảo mật (`SecuritySetup`) |
| Dữ liệu | `Data/`, `Models/` | Thực thể, `ClinicDbContext` (quan hệ, chỉ mục, ràng buộc), migration, dữ liệu mẫu, chuyển tệp CLS phiên bản cũ vào CSDL (`LegacyFileImporter`) |
| Trao đổi dữ liệu | `Dtos/` | Đối tượng yêu cầu và phản hồi, tách khỏi thực thể để không lộ trường nội bộ |

Dự án không bổ sung lớp Repository vì `DbContext` của EF Core đã đảm nhận vai trò Unit of Work và Repository [8]; thêm một lớp trung gian chỉ làm tăng số lượng mã mà không tăng khả năng kiểm thử. Thiết kế chi tiết các lớp được trình bày trong `06-class-diagram.md`.

### 5.2. Quy trình xử lý một thao tác thay đổi trạng thái

Mọi thao tác làm thay đổi trạng thái (check-in, gọi bệnh nhân, xác nhận vào khám, vắng mặt, chỉ định CLS, hoàn tất, chuyển hàng đợi) tuân theo cùng một quy trình bốn bước:

1. **Kiểm tra quyền sở hữu**: đối tượng phải thuộc về người dùng hiện tại (ví dụ `QueueService.LoadOwn(doctorId, visitId)`); nếu không, trả về lỗi 404.
2. **Kiểm tra trạng thái hiện tại**: nếu trạng thái không cho phép thao tác, dịch vụ phát sinh `AppException` với mã `INVALID_STATE`.
3. **Ghi thay đổi**: thực hiện trong giao dịch `Serializable` khi thao tác gồm bước đọc rồi ghi cần nhất quán (BR-02, BR-05, BR-09, BR-12).
4. **Sau khi giao dịch hoàn tất**: lưu thông báo, phát sự kiện `Notification`, `VisitChanged`, `QueueChanged`, và xét điều kiện gửi thông báo "sắp đến lượt".

Việc tách bước 4 ra sau khi giao dịch hoàn tất bảo đảm rằng lỗi của kênh thông báo không làm mất tính đúng đắn của dữ liệu nghiệp vụ (NFR-07).

---

## 6. Kiến trúc website nghiệp vụ

<p align="center"><img src="diagrams/arch-04-web.png" alt="Sơ đồ thành phần website"></p>
<p align="center"><em>Hình 6.1. Sơ đồ thành phần của website nghiệp vụ</em></p>

Website là ứng dụng một trang (Single Page Application) xây dựng bằng React 19. Các đặc điểm thiết kế chính:

- **Điều hướng theo vai trò**: `AuthProvider` lưu thông tin phiên đăng nhập; mỗi vai trò có trang chủ và thanh điều hướng riêng.
- **Lưu mã thông báo**: JWT lưu trong `sessionStorage`, mỗi thẻ trình duyệt là một phiên độc lập, cho phép trình diễn đồng thời vai trò tiếp nhận và bác sĩ trên cùng một máy.
- **Xử lý lỗi thống nhất**: backend luôn trả lỗi dạng `{ code, message }`; mô-đun `api.js` chuyển thành `ApiError` để giao diện hiển thị thông điệp tiếng Việt. Lỗi phía client được phân loại riêng: `NETWORK` (không kết nối được), `TIMEOUT` (quá 20 giây, tải tệp 120 giây), `SERVER_UNAVAILABLE` (máy chủ dừng hoặc proxy trả 5xx), `BAD_RESPONSE` (phản hồi không phải JSON). Thành phần `ErrorNotice` hiển thị tiêu đề, nội dung và mã tham chiếu (`Mã lỗi: X · HTTP n`) để người dùng báo lại bộ phận kỹ thuật. Mã trạng thái 401 kích hoạt đăng xuất tự động.
- **Xem tệp kết quả CLS**: API trả nội dung tệp dạng base64; thành phần `FileViewer` hiển thị ngay trong hộp thoại — ảnh qua `data:` URL, PDF qua Blob URL — không mở đường dẫn tải trực tiếp nên không cần gắn JWT vào URL.
- **Tải mã theo nhu cầu**: thư viện quét mã `@zxing/browser` chỉ được tải khi mở camera, giảm kích thước trang check-in.
- **Thời gian thực**: hook `useQueueHub(events, onResync)` quản lý một kết nối SignalR dùng chung cho toàn ứng dụng; mỗi trang đăng ký các sự kiện cần theo dõi và một hàm tải lại dữ liệu được gọi mỗi khi kết nối được thiết lập lại.

---

## 7. Cơ chế đồng bộ thời gian thực

### 7.1. Mô hình "thông báo thay đổi – tải lại ảnh chụp trạng thái"

Máy chủ không truyền dữ liệu hàng đợi qua WebSocket. Khi trạng thái thay đổi, máy chủ chỉ phát một sự kiện ngắn cho biết đối tượng nào đã thay đổi; client nhận sự kiện và gọi lại API REST để lấy ảnh chụp trạng thái mới.

Mô hình này được lựa chọn vì ba lý do:

1. **Một nguồn dữ liệu chuẩn**: dữ liệu hiển thị luôn do API REST trả về, đi qua cùng một cơ chế phân quyền (BR-13).
2. **Chịu được việc mất sự kiện**: nếu client bỏ lỡ sự kiện do mất kết nối, lần tải lại tiếp theo vẫn cho trạng thái chính xác. Đây cũng là cơ chế đáp ứng NFR-02.
3. **Đơn giản khi hiện thực**: không cần đồng bộ phiên bản dữ liệu hay xử lý thứ tự sự kiện giữa máy chủ và client.

Chi phí của mô hình là thêm một lượt gọi HTTP sau mỗi sự kiện; với quy mô một phòng khám, chi phí này không ảnh hưởng tới mục tiêu độ trễ 2–3 giây.

### 7.2. Nhóm nhận và sự kiện

**Bảng 7.1.** Nhóm nhận sự kiện SignalR

| Nhóm | Thành viên (máy chủ tự gán khi kết nối) | Sự kiện nhận |
|---|---|---|
| `doctor-{doctorId}` | Bác sĩ có claim `doctorId` tương ứng | `QueueChanged` |
| `patient-{patientId}` | Bệnh nhân có claim `patientId` tương ứng | `VisitChanged`, `Notification` |
| `staff` | Nhân viên tiếp nhận và quản trị viên | `QueueChanged` của mọi bác sĩ |

**Bảng 7.2.** Các sự kiện thời gian thực

| Sự kiện | Dữ liệu kèm theo | Phản ứng của client |
|---|---|---|
| `QueueChanged` | `{ doctorId }` | Gọi lại `GET /api/doctor/queue` hoặc `GET /api/admin/queues` |
| `VisitChanged` | `{ visitId, status }` | Gọi lại `GET /api/patient/visits/current` |
| `Notification` | `NotificationDto` | Hiển thị thông báo, cập nhật số thông báo chưa đọc |

Do giao thức WebSocket không cho phép gửi tiêu đề `Authorization`, JWT được truyền qua tham số truy vấn `access_token`; máy chủ chỉ chấp nhận cách truyền này với đường dẫn bắt đầu bằng `/hubs`.

### 7.3. Mất kết nối và đồng bộ lại

- Client cấu hình tự kết nối lại theo lịch 0, 2, 5, 10, 15 và 30 giây.
- Nếu lần kết nối đầu tiên thất bại (trường hợp thư viện SignalR không tự thử lại), `useQueueHub` tự lập lịch thử lại sau 5 giây.
- Mỗi khi kết nối được thiết lập hoặc thiết lập lại, mọi trang đang mở gọi hàm `onResync` để tải lại ảnh chụp trạng thái qua REST.
- Trong thời gian mất kết nối, giao diện hiển thị cảnh báo để người dùng không nhầm lẫn với dữ liệu hiện hành.

Trình tự chi tiết được mô tả tại sơ đồ SD-08 trong `05-sequence-diagrams.md`.

---

## 8. Kiểm soát truy cập đồng thời

SRS mục 11.1 [2] yêu cầu hệ thống giữ đúng các quy tắc nghiệp vụ khi nhiều người dùng thao tác đồng thời. Hệ thống áp dụng hai lớp bảo vệ bổ trợ cho nhau.

**Lớp thứ nhất — giao dịch `Serializable` kèm thử lại** (`Common/Tx.cs`). Các thao tác gồm bước đọc rồi ghi được bao trong giao dịch ở mức cô lập `Serializable` [7]. Ở mức này, SQL Server khóa phạm vi dữ liệu đã đọc, nên hai giao dịch đồng thời không thể cùng thấy "còn một suất" hoặc "bác sĩ A có ít người chờ nhất". Khi xảy ra bế tắc (deadlock, mã lỗi 1205), giao dịch bị hoàn tác, chờ một khoảng ngẫu nhiên từ 10 đến 40 ms nhân với số lần thử, rồi thực hiện lại, tối đa sáu lần.

**Lớp thứ hai — chỉ mục duy nhất có điều kiện trong CSDL.** Đây là lớp bảo vệ cuối cùng, vẫn giữ được bất biến ngay cả khi mã ứng dụng có sai sót.

**Bảng 8.1.** Quy tắc nghiệp vụ được bảo vệ bằng ràng buộc CSDL

| Quy tắc | Chỉ mục |
|---|---|
| BR-01: mỗi bệnh nhân tối đa một lịch "Đã đặt lịch" cho mỗi chuyên khoa | `UX_Appointments_Patient_Specialty_Booked` (điều kiện `Status = Booked`) |
| BR-03: mã QR là duy nhất | `UX_Appointments_QrToken` |
| BR-03: một lịch hẹn sinh tối đa một lượt khám | `UX_Visits_Appointment` |
| BR-06: số thứ tự (số đặt lịch) duy nhất theo chuyên khoa, ngày, buổi | `UX_Appointments_Slot_BookingNo` |
| BR-09: mỗi bác sĩ tối đa một lượt "Đã gọi" hoặc "Đang khám" | `UX_Visits_Doctor_Active` (điều kiện `Status IN (Called, Examining)`) |

**Bảng 8.2.** Các thao tác đồng thời và bằng chứng kiểm thử

| Thao tác | Cơ chế bảo vệ | Ca kiểm thử |
|---|---|---|
| Nhiều bệnh nhân đặt suất cuối cùng | Giao dịch `Serializable`, đếm trong giao dịch | TC-BOOK-01: 5 yêu cầu cho 1 suất, đúng 1 thành công |
| Nhiều nhân viên check-in cùng buổi | Giao dịch `Serializable`, `PickLeastLoadedDoctor` | TC-CI-02: 10 lượt check-in, 2 bác sĩ, chênh lệch không quá 1 |
| Quét một mã QR hai lần liên tiếp | Giao dịch `Serializable`, kiểm tra trạng thái lịch hẹn | TV-03: đúng 1 lần thành công |
| Hai yêu cầu gọi bệnh nhân gần như đồng thời | Giao dịch `Serializable`, `UX_Visits_Doctor_Active` | TC-Q-01 |
| Chuyển hàng đợi khi bác sĩ nghỉ | Một giao dịch cho toàn bộ lượt khám; lỗi giữa chừng thì hoàn tác toàn bộ | TC-ADM-01, TC-ADM-02 |

---

## 9. An toàn thông tin

**Bảng 9.1.** Các biện pháp an toàn thông tin

| Khía cạnh | Biện pháp |
|---|---|
| Xác thực | Đăng nhập bằng số điện thoại và mật khẩu; mật khẩu được băm bằng `PasswordHasher` (PBKDF2) của ASP.NET Core Identity |
| Mã thông báo | JWT ký bằng HMAC-SHA256, thời hạn cấu hình `Jwt:ExpireHours` (mặc định 12 giờ); claim gồm `userId`, `role`, và `patientId` hoặc `doctorId` |
| Phân quyền chức năng | Thuộc tính `[Authorize(Roles = …)]` trên từng controller cho bốn vai trò `Patient`, `Reception`, `Doctor`, `Admin` |
| Phân quyền dữ liệu (BR-13) | Mọi truy vấn lọc theo định danh lấy từ claim thông qua `CurrentUser`; hệ thống không nhận `patientId`, `doctorId` từ client. Truy cập chéo trả về 404 để không tiết lộ sự tồn tại của dữ liệu |
| Kênh thời gian thực | Máy chủ tự gán nhóm theo claim; client không có phương thức tự tham gia nhóm khác |
| Tài khoản bị khóa | `IsActive = false` bị từ chối đăng nhập dù đúng mật khẩu (FR-QT-01); token đã cấp cũng bị từ chối ngay ở yêu cầu kế tiếp nhờ sự kiện `OnTokenValidated` kiểm tra trạng thái tài khoản (nhớ đệm 30 giây, xóa ngay khi khóa/mở khóa) |
| Chống dò mật khẩu | Đăng nhập, đăng ký giới hạn 20 lần mỗi phút cho mỗi địa chỉ IP (HTTP 429); số điện thoại không tồn tại vẫn được băm mật khẩu để thời gian phản hồi không tiết lộ số đã đăng ký; mật khẩu tài khoản nhân viên tối thiểu 8 ký tự, không có mật khẩu mặc định |
| Tệp đính kèm | Chỉ nhận PDF, JPG, PNG; kiểm tra chữ ký đầu tệp (magic bytes) chứ không tin phần mở rộng hay `Content-Type` do client gửi, chặn tấn công XSS lưu trữ qua tệp HTML đổi tên. Nội dung lưu trong CSDL, đọc qua API có kiểm tra quyền: bệnh nhân chỉ xem tệp của mình, bác sĩ xem tệp của bệnh nhân mình phụ trách |
| Dữ liệu lâm sàng | Nhân viên tiếp nhận và quản trị viên xem được lịch sử lượt khám nhưng không xem được chẩn đoán, kết luận và tệp kết quả CLS |
| Tiêu đề HTTP | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; HSTS ngoài môi trường phát triển; Swagger chỉ mở trong môi trường phát triển |
| Cấu hình bí mật | Khóa JWT, chuỗi kết nối, mật khẩu quản trị đầu tiên đặt qua biến môi trường; ứng dụng dừng khởi động nếu khóa JWT ngắn hơn 32 byte hoặc là khóa mẫu ngoài môi trường phát triển |
| Dữ liệu đầu vào | Máy chủ kiểm tra lại toàn bộ (ngưỡng, trạng thái, định dạng và dung lượng tệp, miền giá trị sinh hiệu), không dựa vào giao diện |
| Chia sẻ tài nguyên khác nguồn gốc | Chỉ cho phép các nguồn gốc khai báo tại `Clinic:Cors` |

---

## 10. Góc nhìn triển khai

### 10.1. Môi trường phát triển

**Bảng 10.1.** Cấu hình môi trường phát triển

| Thành phần | Cấu hình |
|---|---|
| Web API | `dotnet run --project backend/src/Clinic.Api` (profile `http`, cổng 5088); tài liệu API tại `/swagger` |
| Website | `npm run dev` tại cổng 5173; Vite chuyển tiếp `/api` và `/hubs` (bao gồm WebSocket) tới cổng 5088 (đổi bằng biến `VITE_API_URL`) |
| Cơ sở dữ liệu | SQL Server Express; khi khởi động, Web API tự áp dụng migration và nạp dữ liệu mẫu (`Clinic:SeedDemoData`) |
| Giả lập thời gian | Tham số `Clinic:DemoNow` cho phép trình diễn ngoài giờ khám thực tế |

### 10.2. Môi trường vận hành đề xuất

<p align="center"><img src="diagrams/arch-05-deployment.png" alt="Sơ đồ triển khai"></p>
<p align="center"><em>Hình 10.1. Sơ đồ triển khai đề xuất (UML Deployment Diagram)</em></p>

Website sau khi build (`npm run build`) là tập tệp tĩnh, được phục vụ bởi cùng máy chủ web với Web API để `/api` và `/hubs` có cùng nguồn gốc, không cần cấu hình CORS. Máy chủ IIS cần cài ASP.NET Core Hosting Bundle và bật tính năng WebSocket. Môi trường vận hành dùng tệp `appsettings.Production.json` (tắt dữ liệu mẫu, không khai báo CORS) và các biến môi trường `ConnectionStrings__Default`, `Jwt__Key`, `Clinic__InitialAdmin__Phone`, `Clinic__InitialAdmin__Password`; lần khởi động đầu, Web API áp dụng migration, tạo cấu hình mặc định và tài khoản quản trị đầu tiên. Ứng dụng đọc địa chỉ IP và giao thức thật từ tiêu đề `X-Forwarded-For`, `X-Forwarded-Proto` khi chạy sau IIS hoặc Nginx. Do tệp kết quả CLS nằm trong CSDL, sao lưu CSDL là đủ để sao lưu toàn bộ dữ liệu.

---

## 11. Các quyết định kiến trúc

**Bảng 11.1.** Tóm tắt các quyết định kiến trúc

| STT | Quyết định | Phương án đã cân nhắc | Lý do lựa chọn |
|---|---|---|---|
| 1 | Một dự án ASP.NET Core, phân lớp theo thư mục | Clean Architecture nhiều dự án; vi dịch vụ (microservices) | Quy mô một người thực hiện và 13 chức năng; ít lớp trung gian, dễ gỡ lỗi và trình bày |
| 2 | SignalR cho giao tiếp thời gian thực | Truy vấn định kỳ (polling); Server-Sent Events | Tích hợp sẵn trong .NET [6], hỗ trợ WebSocket, tự kết nối lại, nhóm người nhận, có thư viện client cho JavaScript và Flutter |
| 3 | Phát sự kiện thay đổi, client tải lại qua REST | Truyền toàn bộ dữ liệu qua WebSocket | Một nguồn dữ liệu chuẩn, chịu được mất sự kiện, phân quyền tại một nơi |
| 4 | Giao dịch `Serializable` kết hợp chỉ mục duy nhất có điều kiện | Khóa trong bộ nhớ ứng dụng; kiểm soát đồng thời lạc quan | Đúng cả khi chạy nhiều tiến trình; CSDL là lớp bảo vệ cuối cùng |
| 5 | Lưu thông báo trong CSDL và phát qua SignalR; FCM là kênh bổ sung | Chỉ dùng FCM | Ứng dụng đang mở nhận ngay qua WebSocket; lịch sử thông báo xem lại được; lỗi FCM không làm mất thông báo |
| 6 | Tệp CLS lưu trong CSDL (`varbinary(max)`) ở bảng riêng `ClsFileContents`, tách khỏi siêu dữ liệu `ClsFiles` | Lưu trên đĩa máy chủ (phương án của phiên bản đầu); lưu trữ đám mây | Siêu dữ liệu và nội dung ghi trong cùng một giao dịch, không có tệp mồ côi; sao lưu một nơi; không phụ thuộc quyền ghi thư mục trên máy chủ. Dung lượng tệp nhỏ (≤ 10 MB, vài tệp mỗi lượt khám) nên phù hợp. Tách bảng để các truy vấn danh sách không đọc dữ liệu nhị phân. Tệp phiên bản cũ được chuyển tự động lúc khởi động |
| 7 | Giữ luồng chỉ định CLS (chỉ định → chờ kết quả → quay lại hàng đợi) | Chỉ đính kèm tệp như PRD mục 5.2 | Sát quy trình thực tế của phòng khám; cần cập nhật PRD, SRS, Use Case cho thống nhất |
| 8 | Dùng giờ địa phương thông qua giao diện `IClock` | Lưu thời gian UTC | Một phòng khám một múi giờ; `IClock` cho phép giả lập thời gian khi kiểm thử và trình diễn |

---

## 12. Tài liệu tham khảo

[1] Tài liệu mô tả sản phẩm (PRD) — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 4.6, tháng 9/2026.

[2] Đặc tả yêu cầu phần mềm (SRS) — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 2.1, tháng 9/2026.

[3] Đặc tả Use Case — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 2.4, tháng 9/2026.

[4] Object Management Group, *OMG Unified Modeling Language (OMG UML), Version 2.5.1*, 2017.

[5] S. Brown, "The C4 model for visualising software architecture," c4model.com.

[6] Microsoft, "Overview of ASP.NET Core SignalR," Microsoft Learn.

[7] Microsoft, "SET TRANSACTION ISOLATION LEVEL (Transact-SQL)," Microsoft Learn.

[8] Microsoft, "Entity Framework Core documentation," Microsoft Learn.

[9] ISO/IEC/IEEE 42010:2011, *Systems and software engineering — Architecture description*, 2011.
