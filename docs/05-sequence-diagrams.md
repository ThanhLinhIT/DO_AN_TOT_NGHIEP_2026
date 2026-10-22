# TÀI LIỆU THIẾT KẾ TƯƠNG TÁC — BIỂU ĐỒ TUẦN TỰ

**Đề tài:** Xây dựng hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực cho phòng khám đa khoa

| Thông tin | Nội dung |
|---|---|
| Loại tài liệu | Tài liệu thiết kế tương tác (Interaction Design — Sequence Diagrams) |
| Phiên bản | 1.0 |
| Ngày cập nhật | 26/09/2026 |
| Nguồn đối chiếu | `backend/src/Clinic.Api/Services/*`, `Hubs/QueueHub.cs`, `web/src/lib/useQueueHub.js` |
| Tài liệu liên quan | PRD v4.6 mục 6 [1], SRS v2.1 mục 6–7 [2]; `03-system-architecture.md`, `06-class-diagram.md`, `07-use-case-diagram.md` |

## MỤC LỤC

1. [Giới thiệu](#1-giới-thiệu)
2. [Xác thực và kết nối thời gian thực](#2-xác-thực-và-kết-nối-thời-gian-thực)
3. [Đặt lịch và quản lý lịch hẹn](#3-đặt-lịch-và-quản-lý-lịch-hẹn)
4. [Check-in và cấp số](#4-check-in-và-cấp-số)
5. [Quản lý hàng đợi](#5-quản-lý-hàng-đợi)
6. [Khám bệnh và kết quả cận lâm sàng](#6-khám-bệnh-và-kết-quả-cận-lâm-sàng)
7. [Đồng bộ thời gian thực](#7-đồng-bộ-thời-gian-thực)
8. [Xử lý bác sĩ nghỉ đột xuất](#8-xử-lý-bác-sĩ-nghỉ-đột-xuất)
9. [Sau khám và tái khám](#9-sau-khám-và-tái-khám)
10. [Hàng đợi hai giai đoạn](#10-hàng-đợi-hai-giai-đoạn)
11. [Tài liệu tham khảo](#11-tài-liệu-tham-khảo)

---

## 1. Giới thiệu

### 1.1. Mục đích

Tài liệu mô tả trình tự trao đổi thông điệp giữa các tác nhân và thành phần phần mềm trong các luồng nghiệp vụ chính của hệ thống. Mỗi biểu đồ tuần tự hiện thực hóa một hoặc nhiều use case trong đặc tả [3], đồng thời chỉ rõ vị trí thực thi các quy tắc nghiệp vụ (BR) và các điểm cần bảo đảm tính nhất quán khi xử lý đồng thời.

### 1.2. Ký hiệu

Biểu đồ tuân theo ký hiệu biểu đồ tuần tự của UML 2.5 [4] và phân loại đối tượng Boundary – Control – Entity [5].

**Bảng 1.1.** Ký hiệu sử dụng trong biểu đồ

| Ký hiệu | Ý nghĩa |
|---|---|
| Hình người (actor) | Tác nhân: bệnh nhân, nhân viên tiếp nhận, bác sĩ, quản trị viên |
| Boundary | Đối tượng giao diện: website, ứng dụng di động |
| Control | Đối tượng điều khiển: controller, service, SignalR Hub, tác vụ nền |
| Database | Cơ sở dữ liệu SQL Server hoặc kho tệp |
| Mũi tên liền | Thông điệp yêu cầu (gọi hàm, yêu cầu HTTP, phát sự kiện) |
| Mũi tên nét đứt | Thông điệp phản hồi |
| Khung `alt` / `else` | Các nhánh loại trừ nhau theo điều kiện |
| Khung `opt` | Đoạn tùy chọn, chỉ thực hiện khi thỏa điều kiện |
| Khung `loop` | Đoạn lặp |
| Khung `group Giao dịch Serializable` | Các bước chạy trong một giao dịch mức cô lập `Serializable`, tự thử lại khi bế tắc |

### 1.3. Quy ước

- Ứng dụng di động của bệnh nhân thuộc giai đoạn phát triển tiếp theo; các biểu đồ mô tả tương tác của ứng dụng dựa trên API và sự kiện thời gian thực đã được hiện thực ở backend.
- Lỗi nghiệp vụ được trả về dưới dạng `{ code, message }` với mã HTTP 400, 403 hoặc 404; danh sách mã lỗi tại `02-api.md`.
- Sự kiện thời gian thực chỉ thông báo có thay đổi; client gọi lại API REST để lấy dữ liệu mới (xem `03-system-architecture.md` mục 7).

### 1.4. Danh mục biểu đồ

**Bảng 1.2.** Danh mục biểu đồ tuần tự

| Mã | Biểu đồ | Use case | Quy tắc |
|---|---|---|---|
| SD-01 | Đăng nhập và kết nối thời gian thực | UC-BN-01, UC-TN-01, UC-BS-01 | BR-13 |
| SD-02 | Đặt lịch khám | UC-BN-03 | BR-01, BR-02, BR-03, BR-06 |
| SD-03 | Hủy lịch hẹn và tự hết hạn | UC-BN-03 | BR-04 |
| SD-04 | Check-in và cấp số | UC-TN-02 | BR-03, BR-05, BR-06 |
| SD-05 | Gọi bệnh nhân, xác nhận vào khám, xử lý vắng mặt | UC-BS-02 | BR-07, BR-08, BR-09 |
| SD-06 | Khám bệnh, chỉ định CLS, hoàn tất | UC-BS-03 | BR-10 |
| SD-07 | Đính kèm kết quả CLS | UC-BS-04 | BR-11 |
| SD-08 | Theo dõi hàng đợi, mất kết nối và đồng bộ lại | UC-BN-04 | NFR-01, NFR-02 |
| SD-09 | Chuyển hàng đợi khi bác sĩ nghỉ đột xuất | UC-QT-02 | BR-05, BR-12 |
| SD-10 | Xem kết quả, nhắc tái khám và đặt lịch tái khám | UC-BN-05 | FR-BN-15 đến FR-BN-18 |
| SD-11 | Hàng đợi hai giai đoạn: đặt lịch → bác sĩ | UC-BN-03, UC-TN-02, UC-BS-02 | BR-05, BR-06, BR-08 |

---

## 2. Xác thực và kết nối thời gian thực

<p align="center"><img src="diagrams/sd-01-login.png" alt="SD-01"></p>
<p align="center"><em>Hình 2.1. Biểu đồ tuần tự SD-01 — Đăng nhập và kết nối thời gian thực</em></p>

Sau khi xác thực thành công, máy chủ cấp JWT chứa vai trò và định danh bệnh nhân hoặc bác sĩ. Client dùng mã này để mở kết nối SignalR; `QueueHub` đọc claim và tự gán kết nối vào nhóm tương ứng. Vì client không có phương thức nào để chọn nhóm, mỗi người dùng chỉ nhận được sự kiện thuộc về mình (BR-13). Tài khoản bị khóa được phân biệt với sai mật khẩu bằng mã lỗi riêng (`ACCOUNT_LOCKED`, HTTP 403).

---

## 3. Đặt lịch và quản lý lịch hẹn

### 3.1. Đặt lịch khám

<p align="center"><img src="diagrams/sd-02-booking.png" alt="SD-02"></p>
<p align="center"><em>Hình 3.1. Biểu đồ tuần tự SD-02 — Đặt lịch khám</em></p>

Trên ứng dụng di động, việc đặt lịch được tổ chức thành ba bước: chọn chuyên khoa, chọn ngày và buổi trong 14 ngày tới, xác nhận thông tin. Khi bệnh nhân đặt lịch tái khám từ màn hình kết quả (SD-10), chuyên khoa được điền sẵn và ứng dụng chuyển thẳng tới bước chọn buổi. Giao diện hiển thị trạng thái còn nhận hoặc đã đầy của từng buổi (FR-BN-05), nhưng máy chủ không dựa vào thông tin này. Toàn bộ các kiểm tra — buổi đã kết thúc, có lịch trực, trùng chuyên khoa (BR-01), vượt ngưỡng (BR-02) — được thực hiện lại trong một giao dịch `Serializable` trước khi tạo lịch hẹn. Khi nhiều bệnh nhân cùng đặt suất cuối cùng, giao dịch đến sau bị khóa hoặc bế tắc, được hoàn tác, chờ một khoảng ngẫu nhiên rồi thử lại (tối đa sáu lần) và nhận kết quả `QUOTA_FULL`; kiểm thử TC-BOOK-01 xác nhận chỉ đúng một yêu cầu thành công. Nếu yêu cầu bị từ chối, ứng dụng hiển thị lý do, tải lại tình trạng các buổi và đưa bệnh nhân về bước chọn buổi. Nếu hợp lệ, cũng trong giao dịch đó, máy chủ cấp **số đặt lịch** kế tiếp của chuyên khoa trong buổi (`MAX + 1`, không dùng lại số của lịch đã hủy) và tính **giờ dự kiến** theo công thức ở mục 10; chỉ mục duy nhất `UX_Appointments_Slot_BookingNo` bảo đảm hai yêu cầu đồng thời không nhận cùng một số. Màn hình đặt lịch thành công hiển thị số của bệnh nhân, giờ dự kiến, hạn có mặt để giữ chỗ và mã QR dùng để check-in.

### 3.2. Hủy lịch hẹn và tự hết hạn

<p align="center"><img src="diagrams/sd-03-cancel-expire.png" alt="SD-03"></p>
<p align="center"><em>Hình 3.2. Biểu đồ tuần tự SD-03 — Hủy lịch hẹn và tự hết hạn</em></p>

Bệnh nhân chỉ hủy được lịch hẹn của chính mình khi lịch còn ở trạng thái `Booked`. Tác vụ nền `ExpireAppointmentsJob` chạy mỗi phút, chuyển các lịch hẹn quá buổi sang `Expired` (BR-04). Mã QR của lịch hẹn đã hủy hoặc hết hạn bị từ chối ở bước check-in (SD-04).

---

## 4. Check-in và cấp số

<p align="center"><img src="diagrams/sd-04-checkin.png" alt="SD-04"></p>
<p align="center"><em>Hình 4.1. Biểu đồ tuần tự SD-04 — Check-in và cấp số</em></p>

Check-in là bước chuyển bệnh nhân từ hàng đợi đặt lịch sang hàng đợi của bác sĩ. Trong một giao dịch `Serializable`, hệ thống lần lượt:

1. kiểm tra mã theo BR-03, mỗi trường hợp vi phạm trả về một mã lỗi riêng biệt (FR-TN-03);
2. chọn bác sĩ đang trực có ít lượt "Đang chờ" nhất, nếu bằng nhau chọn bác sĩ có mã nhỏ hơn (BR-05);
3. giữ nguyên số đặt lịch làm số thứ tự (BR-06) và gán **mốc ưu tiên** `QueuedAt`: bằng giờ dự kiến nếu bệnh nhân đến trước hoặc trễ không quá `LateGraceMinutes`; bằng giờ check-in nếu trễ hơn (đánh dấu `ArrivedLate`);
4. tạo lượt khám và cập nhật trạng thái lịch hẹn.

Sau khi giao dịch hoàn tất, máy chủ phát `VisitChanged` tới ứng dụng của bệnh nhân, `QueueChanged` tới website của bác sĩ được phân và `BookingQueueChanged` tới những bệnh nhân còn "Đã đặt lịch" ở cùng chuyên khoa, buổi. Nhờ bước đọc số người chờ và bước ghi lượt khám nằm trong cùng giao dịch, hai nhân viên check-in đồng thời không thể cùng chọn một bác sĩ do đọc số liệu cũ (TC-CI-02).

**Vì sao số được cấp từ lúc đặt lịch nhưng hàng đợi bác sĩ vẫn chỉ gồm người đã có mặt.** Thiết kế ban đầu theo PRD v4.6 [1] chỉ cấp số khi check-in. Cách đó công bằng theo sự có mặt nhưng bệnh nhân không biết trước mình đứng thứ mấy và nên đến lúc nào, nên vẫn có xu hướng đến sớm để "giành số". Phiên bản hiện tại tách thành hai giai đoạn (mục 10): bệnh nhân nhận số và giờ dự kiến ngay khi đặt, theo dõi tiến độ trên ứng dụng; còn hàng đợi bác sĩ vẫn chỉ gồm người đã check-in. Cách tách này giữ được ba ưu điểm của thiết kế cũ:

- *Không để người vắng mặt làm tắc hàng.* Bác sĩ chỉ gọi người đã có mặt; người đặt lịch nhưng chưa đến không xuất hiện trong hàng đợi bác sĩ nên không cần chờ hay xử lý vắng mặt cho họ.
- *Công bằng với người đến đúng giờ.* Người đến trước hoặc trễ trong ngưỡng cho phép được giữ chỗ theo giờ dự kiến; người trễ quá ngưỡng xếp theo giờ có mặt, nên không chen lên trước những người đã chờ.
- *Cân bằng tải chính xác.* Việc phân bác sĩ (BR-05) vẫn diễn ra lúc check-in, dựa trên số người đang chờ và lịch trực thực tế, kể cả khi bác sĩ nghỉ đột xuất (BR-12).

Áp lực check-in đầu buổi giảm thêm vì giờ dự kiến trải đều người đến theo số; ngưỡng mỗi buổi (BR-02) vẫn giới hạn tổng số lịch hẹn, và thao tác check-in chỉ là một lần quét mã QR.

---

## 5. Quản lý hàng đợi

<p align="center"><img src="diagrams/sd-05-call-confirm-absent.png" alt="SD-05"></p>
<p align="center"><em>Hình 5.1. Biểu đồ tuần tự SD-05 — Gọi bệnh nhân, xác nhận vào khám, xử lý vắng mặt</em></p>

Theo PRD mục 6.3 [1], thao tác gọi và thao tác xác nhận vào khám được tách thành hai bước để phản ánh khoảng thời gian thực tế giữa lúc gọi tên và lúc bệnh nhân có mặt trong phòng:

- **Gọi bệnh nhân** chỉ thực hiện được khi bác sĩ không có lượt nào ở trạng thái "Đã gọi" hoặc "Đang khám" (BR-09); bước kiểm tra và bước ghi nằm trong cùng giao dịch, đồng thời được bảo vệ bởi chỉ mục duy nhất `UX_Visits_Doctor_Active`.
- **Xác nhận vào khám** chỉ áp dụng cho lượt ở trạng thái "Đã gọi" (BR-07).
- **Vắng mặt**: lần thứ nhất đưa lượt khám về cuối hàng đợi; khi số lần vắng đạt `AbsentLimit`, lượt khám chuyển sang "Bỏ lượt" (BR-08). Mỗi trường hợp đều gửi thông báo cho bệnh nhân.

---

## 6. Khám bệnh và kết quả cận lâm sàng

### 6.1. Khám bệnh, chỉ định CLS và hoàn tất

<p align="center"><img src="diagrams/sd-06-exam-cls-complete.png" alt="SD-06"></p>
<p align="center"><em>Hình 6.1. Biểu đồ tuần tự SD-06 — Khám bệnh, chỉ định CLS, hoàn tất</em></p>

Nội dung khám được lưu nháp định kỳ để tránh mất dữ liệu. Đoạn tùy chọn mô tả luồng chỉ định cận lâm sàng — phần mở rộng so với PRD mục 5.2 [1]: lượt khám chuyển sang "Chờ kết quả CLS", bác sĩ được giải phóng để gọi bệnh nhân tiếp theo; khi có kết quả, bệnh nhân (qua ứng dụng) hoặc bác sĩ đưa lượt khám trở lại cuối hàng đợi để khám lần hai. Thao tác hoàn tất yêu cầu có kết luận (BR-10); sau khi hoàn tất, nội dung khám bị khóa.

### 6.2. Đính kèm kết quả cận lâm sàng

<p align="center"><img src="diagrams/sd-07-attach-cls.png" alt="SD-07"></p>
<p align="center"><em>Hình 6.2. Biểu đồ tuần tự SD-07 — Đính kèm kết quả CLS</em></p>

Tệp kết quả được kiểm tra định dạng (PDF, JPG, PNG), dung lượng (không quá `MaxFileMb`) và thời hạn bổ sung sau khi hoàn tất (BR-11). Tệp được lưu với tên GUID; khi tải về, máy chủ kiểm tra người yêu cầu là bệnh nhân sở hữu lượt khám hoặc bác sĩ (BR-13). Nếu tệp được bổ sung sau khi lượt khám đã hoàn tất, bệnh nhân nhận thông báo (FR-BS-10).

---

## 7. Đồng bộ thời gian thực

<p align="center"><img src="diagrams/sd-08-realtime-reconnect.png" alt="SD-08"></p>
<p align="center"><em>Hình 7.1. Biểu đồ tuần tự SD-08 — Theo dõi hàng đợi, mất kết nối và đồng bộ lại</em></p>

Sau mỗi thay đổi hàng đợi, thủ tục `AfterQueueChanged` phát `QueueChanged` tới bác sĩ và nhân viên, phát `VisitChanged` tới từng bệnh nhân đang chờ để cập nhật vị trí, và gửi thông báo "sắp đến lượt" đúng một lần khi số người phía trước không vượt quá `NearTurnThreshold` (FR-BN-11).

Phần thứ hai của biểu đồ mô tả cơ chế đáp ứng NFR-02. Các sự kiện phát ra trong lúc mất kết nối không tới được client; vì vậy, sau khi kết nối lại, client không dựa vào các sự kiện đã bỏ lỡ mà luôn tải lại ảnh chụp trạng thái qua REST.

---

## 8. Xử lý bác sĩ nghỉ đột xuất

<p align="center"><img src="diagrams/sd-09-transfer-queue.png" alt="SD-09"></p>
<p align="center"><em>Hình 8.1. Biểu đồ tuần tự SD-09 — Chuyển hàng đợi khi bác sĩ nghỉ đột xuất</em></p>

Toàn bộ thao tác chuyển hàng đợi được thực hiện trong một giao dịch: nếu có lỗi giữa chừng, mọi thay đổi được hoàn tác, không có lượt khám nào bị chuyển dở (SRS mục 11.1 [2]). Mỗi lượt được phân lại theo quy tắc cân bằng tải (BR-05), giữ nguyên số đặt lịch và `QueuedAt` (mốc ưu tiên), nhờ đó được xếp đúng chỗ trong hàng đợi của bác sĩ nhận (BR-06, BR-12). Nếu không còn bác sĩ cùng chuyên khoa đang trực, hệ thống cảnh báo và không tự chuyển (TC-ADM-02).

---

## 9. Sau khám và tái khám

<p align="center"><img src="diagrams/sd-10-recheck-results.png" alt="SD-10"></p>
<p align="center"><em>Hình 9.1. Biểu đồ tuần tự SD-10 — Xem kết quả, nhắc tái khám và đặt lịch tái khám</em></p>

Bệnh nhân xem được danh sách lượt khám đã hoàn tất theo thứ tự mới nhất trước (FR-BN-15) và chi tiết từng lượt gồm kết luận, lời dặn, đơn thuốc, tệp CLS và ngày tái khám (FR-BN-16). Tác vụ nền `RecheckReminderJob` chạy mỗi 30 phút, gửi nhắc tái khám đúng một lần cho mỗi phiếu khám có ngày tái khám nằm trong khoảng cấu hình (FR-BN-17). Chức năng đặt lịch tái khám nhanh điền sẵn chuyên khoa và tiếp tục theo luồng SD-02 (FR-BN-18).

---

## 10. Hàng đợi hai giai đoạn

<p align="center"><img src="diagrams/sd-11-two-stage-queue.png" alt="SD-11"></p>
<p align="center"><em>Hình 10.1. Biểu đồ tuần tự SD-11 — Hàng đợi hai giai đoạn: đặt lịch → bác sĩ</em></p>

**Điểm khác PRD v4.6.** PRD [1] quy định số thứ tự chỉ cấp khi check-in, theo dãy riêng của từng bác sĩ. Hệ thống điều chỉnh có chủ đích như sau; các quy tắc còn lại giữ nguyên.

**Bảng 10.1.** Điểm khác giữa PRD v4.6 và hệ thống hiện tại

| Nội dung | PRD v4.6 | Hệ thống hiện tại |
|---|---|---|
| Thời điểm có số | Khi check-in | Khi đặt lịch thành công |
| Phạm vi đánh số (BR-06) | Theo bác sĩ, ngày, buổi | Theo chuyên khoa, ngày, buổi; giữ đến khi khám, kể cả khi chuyển bác sĩ |
| Thông tin cho bệnh nhân trước khi đến | Không có | Số, giờ dự kiến, hạn giữ chỗ, đang gọi tới số mấy, còn bao nhiêu người phía trước |
| Thứ tự trong hàng đợi bác sĩ | Theo giờ check-in | Theo mốc ưu tiên: giờ dự kiến nếu đúng giờ, giờ check-in nếu trễ quá ngưỡng |
| Cân bằng tải (BR-05), chuyển hàng khi bác sĩ nghỉ (BR-12) | — | Giữ nguyên |

**Hàng đợi 1 — đặt lịch.** Gồm các lịch hẹn "Đã đặt lịch" của một chuyên khoa trong một buổi. Bệnh nhân vào khi đặt thành công và rời khi check-in, hủy hoặc hết buổi. Giờ dự kiến được tính một lần khi đặt:

> Giờ dự kiến = giờ bắt đầu buổi + (số − 1) ÷ số bác sĩ đang trực × `AvgExamMinutes`

Khi đặt lịch trong lúc buổi đang diễn ra, giờ dự kiến không sớm hơn thời điểm đặt. API `GET /api/booking/appointments/{id}/progress` trả về số vừa được gọi của chuyên khoa, số người có số nhỏ hơn chưa khám xong (trong đó bao nhiêu người đã có mặt) và ước tính giờ được gọi theo tiến độ thực tế. Mỗi lần có check-in, gọi số, vắng mặt, chuyển hàng hoặc hủy lịch, máy chủ phát `BookingQueueChanged` để ứng dụng tải lại.

**Hàng đợi 2 — bác sĩ.** Gồm các lượt khám đã check-in, sắp theo `QueuedAt` (mốc ưu tiên), hòa thì số nhỏ hơn trước. Vắng mặt lần một (BR-08) và quay lại sau CLS đưa lượt khám xuống sau mọi người đang chờ, kể cả người đến sớm đang giữ chỗ ở một giờ dự kiến phía sau.

**Ước tính thời gian chờ.** Hệ thống dùng một đại lượng duy nhất là thời gian khám trung bình của một người, `AvgExamMinutes` (mặc định 10 phút, quản trị viên sửa tại màn Tham số hệ thống, phạm vi 1–60). Mỗi người đứng trước được quy đổi thành `AvgExamMinutes` ÷ số bác sĩ đang trực của chuyên khoa trong buổi; kết quả làm tròn xuống theo phút. Thời gian làm thủ tục check-in không được tính vì chỉ gồm một lần quét mã QR.

**Bảng 10.2.** Các mốc thời gian ước tính

| Mốc | Công thức | Thời điểm tính | Nơi hiển thị |
|---|---|---|---|
| Giờ dự kiến (`ExpectedAt`) | giờ bắt đầu buổi + (số − 1) × `AvgExamMinutes` ÷ số bác sĩ đang trực; nếu kết quả đã qua thì lấy thời điểm đặt | Một lần, khi đặt lịch; không tính lại khi tham số hay lịch trực thay đổi | Màn đặt lịch thành công, mã QR, thẻ lịch hẹn; cột "Dự kiến" ở web |
| Hạn giữ chỗ (`KeepSlotUntil`) | `ExpectedAt` + `LateGraceMinutes` (mặc định 15 phút) | Theo `ExpectedAt` | Màn mã QR ("Có mặt trước"), thẻ theo dõi hàng đợi |
| Ước tính được gọi (`EstimatedCallAt`) | max(`ExpectedAt`, T₀ + N × `AvgExamMinutes` ÷ số bác sĩ đang trực), trong đó T₀ = max(thời điểm hiện tại, giờ bắt đầu buổi), N = số người có số nhỏ hơn chưa khám xong (đã đặt chưa đến, hoặc đã check-in mà chưa Hoàn tất / Bỏ lượt) | Mỗi lần gọi API `progress`, tức mỗi lần nhận `BookingQueueChanged` | Thẻ "Hàng đợi hôm nay" (Trang chủ, Hành trình) khi chưa check-in |

Ví dụ: lúc 08:00 còn 3 người phía trước chưa khám xong. Với một bác sĩ trực, ước tính được gọi khoảng 08:30; với hai bác sĩ, khoảng 08:15.

Sau khi check-in (hàng đợi 2), hệ thống không ước tính thời gian: ứng dụng chỉ hiển thị số người phía trước trong hàng của bác sĩ được phân và số đang khám, website bác sĩ hiển thị thời gian đã chờ. Cách ước tính trên có hai giới hạn: `AvgExamMinutes` là hằng số do quản trị viên đặt, không học từ thời gian khám thực tế; lượt khám có chỉ định cận lâm sàng (khám hai lần) vẫn được tính như một lượt thường.

**Ví dụ kiểm chứng (CP11).** Buổi sáng bắt đầu 07:30, một bác sĩ, `AvgExamMinutes` = 10, `LateGraceMinutes` = 15. Số 1, 2, 3 có giờ dự kiến 07:30, 07:40, 07:50. Số 3 check-in lúc 07:31 (đến sớm, mốc 07:50), số 2 lúc 07:45 (trễ 5 phút, giữ chỗ, mốc 07:40), số 1 lúc 08:00 (trễ 30 phút, mốc 08:00, nhãn "Đến trễ"). Bác sĩ bắt đầu gọi sau 08:00 nhận thứ tự 2 → 3 → 1. Nếu bác sĩ gọi lúc 07:32 thì chỉ số 3 có mặt và được gọi — người chưa đến không chặn hàng. Kịch bản đã chạy trên API thật ngày 20/10/2026 và có kiểm thử tự động tương ứng (`TwoStageQueueTests`).

## 11. Tài liệu tham khảo

[1] Tài liệu mô tả sản phẩm (PRD) — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 4.6, tháng 9/2026.

[2] Đặc tả yêu cầu phần mềm (SRS) — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 2.1, tháng 9/2026.

[3] Đặc tả Use Case — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 2.4, tháng 9/2026.

[4] Object Management Group, *OMG Unified Modeling Language (OMG UML), Version 2.5.1*, 2017.

[5] I. Jacobson, M. Christerson, P. Jonsson, G. Övergaard, *Object-Oriented Software Engineering: A Use Case Driven Approach*, Addison-Wesley, 1992.

[6] Microsoft, "Overview of ASP.NET Core SignalR," Microsoft Learn.
