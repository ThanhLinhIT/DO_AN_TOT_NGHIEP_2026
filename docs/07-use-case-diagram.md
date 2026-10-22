# TÀI LIỆU MÔ HÌNH USE CASE

**Đề tài:** Xây dựng hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực cho phòng khám đa khoa

| Thông tin | Nội dung |
|---|---|
| Loại tài liệu | Mô hình use case (Use Case Model — Use Case Diagrams) |
| Phiên bản | 1.0 |
| Ngày cập nhật | 26/09/2026 |
| Tài liệu liên quan | PRD v4.6 mục 4, 7 [1]; SRS v2.1 mục 5–6 [2]; Đặc tả Use Case v2.4 [3]; `05-sequence-diagrams.md` |

## MỤC LỤC

1. [Giới thiệu](#1-giới-thiệu)
2. [Tác nhân](#2-tác-nhân)
3. [Biểu đồ use case tổng quát](#3-biểu-đồ-use-case-tổng-quát)
4. [Biểu đồ use case phân rã](#4-biểu-đồ-use-case-phân-rã)
5. [Danh mục use case](#5-danh-mục-use-case)
6. [Truy vết use case](#6-truy-vết-use-case)
7. [Tài liệu tham khảo](#7-tài-liệu-tham-khảo)

---

## 1. Giới thiệu

### 1.1. Mục đích

Tài liệu trình bày mô hình use case của hệ thống dưới dạng biểu đồ, bổ sung cho bản đặc tả use case dạng văn bản [3]. Mô hình xác định các tác nhân, chức năng mà hệ thống cung cấp cho từng tác nhân, và quan hệ giữa các use case. Tài liệu cũng chỉ rõ những chức năng được hiện thực vượt ngoài phạm vi 13 chức năng của PRD [1].

### 1.2. Ký hiệu

Biểu đồ tuân theo ký hiệu use case của UML 2.5 [4].

**Bảng 1.1.** Ký hiệu sử dụng trong biểu đồ use case

| Ký hiệu | Ý nghĩa |
|---|---|
| Hình người | Tác nhân (actor) — người dùng hoặc hệ thống bên ngoài tương tác với hệ thống |
| Hình elip | Use case — một chức năng mang lại giá trị cho tác nhân |
| Khung chữ nhật | Ranh giới hệ thống (phân hệ ứng dụng di động, website, tác vụ tự động) |
| Đường liền có mũi tên | Liên kết giữa tác nhân và use case |
| `<<include>>` | Use case gốc luôn thực hiện use case được bao hàm |
| `<<extend>>` | Use case mở rộng chỉ được thực hiện khi thỏa điều kiện, bổ sung hành vi cho use case gốc |
| Ghi chú (note) | Diễn giải quy tắc nghiệp vụ hoặc điểm mở rộng |

---

## 2. Tác nhân

**Bảng 2.1.** Danh sách tác nhân

| Tác nhân | Loại | Phần mềm sử dụng | Mô tả |
|---|---|---|---|
| Bệnh nhân | Chính | Ứng dụng di động | Người thụ hưởng chính: đặt lịch, theo dõi hàng đợi, xem kết quả khám |
| Nhân viên tiếp nhận | Chính | Website nghiệp vụ | Check-in bệnh nhân tại quầy bằng mã QR, cấp số thứ tự |
| Bác sĩ | Chính | Website nghiệp vụ | Quản lý hàng đợi của mình, khám bệnh, kết luận, kê đơn, đính kèm kết quả CLS |
| Quản trị viên | Chính | Website nghiệp vụ | Thiết lập dữ liệu nền, lịch trực, ngưỡng; xử lý bác sĩ nghỉ đột xuất |
| Bộ hẹn giờ hệ thống | Phụ (hệ thống) | Tác vụ nền trong backend | Kích hoạt các tác vụ định kỳ: hết hạn lịch hẹn, nhắc tái khám |

Quản trị viên được cấp quyền thực hiện check-in thay nhân viên tiếp nhận (API `reception` cho phép cả hai vai trò). Chức năng tra cứu hồ sơ bệnh nhân được cấp cho nhân viên tiếp nhận, bác sĩ và quản trị viên, trong đó chỉ bác sĩ xem được chẩn đoán và kết luận.

---

## 3. Biểu đồ use case tổng quát

<p align="center"><img src="diagrams/uc-01-overview.png" alt="Biểu đồ use case tổng quát"></p>
<p align="center"><em>Hình 3.1. Biểu đồ use case tổng quát</em></p>

Biểu đồ tổng quát thể hiện 13 use case theo PRD mục 7 [1], được nhóm theo phân hệ. Hai use case đăng nhập của nhân viên tiếp nhận (UC-TN-01) và bác sĩ (UC-BS-01) có cùng hành vi nên được biểu diễn chung là "Đăng nhập theo vai trò", quản trị viên cũng sử dụng use case này. Hệ thống còn có hai tác vụ tự động do bộ hẹn giờ kích hoạt và một use case mở rộng là tra cứu hồ sơ bệnh nhân.

---

## 4. Biểu đồ use case phân rã

### 4.1. Phân hệ bệnh nhân

<p align="center"><img src="diagrams/uc-02-patient.png" alt="Use case bệnh nhân"></p>
<p align="center"><em>Hình 4.1. Biểu đồ use case phân rã — Bệnh nhân</em></p>

- **UC-BN-03 Đặt lịch khám** luôn bao hàm việc xem trạng thái các buổi và nhận mã QR. Việc xem hoặc hủy lịch hẹn là hành vi mở rộng do bệnh nhân chủ động; việc tự hết hạn là hành vi mở rộng do hệ thống kích hoạt khi hết buổi (BR-04).
- **UC-BN-04 Theo dõi hành trình khám** luôn bao hàm việc xem vị trí trong hàng đợi và nhận thông báo. "Báo đã có kết quả CLS" chỉ xảy ra khi lượt khám đang ở trạng thái chờ kết quả cận lâm sàng.
- **UC-BN-05 Kết quả, lịch sử và tái khám** được mở rộng bởi việc tải tệp CLS và đặt lịch tái khám nhanh; use case đặt lịch tái khám nhanh bao hàm UC-BN-03 với chuyên khoa được điền sẵn.

### 4.2. Phân hệ tiếp nhận

<p align="center"><img src="diagrams/uc-03-reception.png" alt="Use case tiếp nhận"></p>
<p align="center"><em>Hình 4.2. Biểu đồ use case phân rã — Nhân viên tiếp nhận</em></p>

**UC-TN-02 Check-in và cấp số** bao hàm ba bước bắt buộc: quét mã QR, kiểm tra mã theo BR-03, và phân bác sĩ kèm cấp số thứ tự theo BR-05, BR-06. Nhập mã thủ công là hành vi mở rộng của bước quét khi camera gặp sự cố (NFR-07). Bệnh nhân tham gia use case này với vai trò xuất trình mã QR.

### 4.3. Phân hệ bác sĩ

<p align="center"><img src="diagrams/uc-04-doctor.png" alt="Use case bác sĩ"></p>
<p align="center"><em>Hình 4.3. Biểu đồ use case phân rã — Bác sĩ</em></p>

- **UC-BS-02 Quản lý hàng đợi** bao hàm gọi bệnh nhân (BR-09) và xác nhận vào khám (BR-07); xác nhận vắng mặt là nhánh thay thế khi bệnh nhân không có mặt (BR-08).
- **UC-BS-03 Khám bệnh** bao hàm xem hồ sơ và lịch sử, nhập nội dung khám, hoàn tất lượt khám (BR-10). Chỉ định cận lâm sàng là hành vi mở rộng — phần bổ sung so với PRD mục 5.2 [1] — và được mở rộng tiếp bởi việc đưa bệnh nhân về hàng đợi khi đã có kết quả.

### 4.4. Phân hệ quản trị

<p align="center"><img src="diagrams/uc-05-admin.png" alt="Use case quản trị"></p>
<p align="center"><em>Hình 4.4. Biểu đồ use case phân rã — Quản trị viên</em></p>

- **UC-QT-01 Quản lý tài khoản nhân viên** gồm tạo tài khoản, và các hành vi mở rộng sửa thông tin, khóa hoặc mở khóa.
- **UC-QT-02 Thiết lập dữ liệu nền và ngưỡng** bao hàm quản lý chuyên khoa, bác sĩ, lịch trực kèm ngưỡng ước lượng; được mở rộng bởi quản lý dịch vụ CLS, cấu hình tham số vận hành và xử lý bác sĩ nghỉ đột xuất. Chuyển hàng đợi (BR-12) mở rộng việc xử lý nghỉ đột xuất khi bác sĩ còn lượt đang chờ; bác sĩ nhận bệnh nhân là tác nhân phụ của use case này.

---

## 5. Danh mục use case

**Bảng 5.1.** Danh mục use case và trạng thái hiện thực

| Mã | Tên use case | Tác nhân | Phân hệ | Trạng thái hiện thực |
|---|---|---|---|---|
| UC-BN-01 | Đăng ký / Đăng nhập | Bệnh nhân | Ứng dụng di động | API đã hiện thực; giao diện ở giai đoạn sau |
| UC-BN-02 | Quản lý hồ sơ cá nhân | Bệnh nhân | Ứng dụng di động | API đã hiện thực; giao diện ở giai đoạn sau |
| UC-BN-03 | Đặt lịch khám và quản lý lịch hẹn | Bệnh nhân | Ứng dụng di động | API đã hiện thực; giao diện ở giai đoạn sau |
| UC-BN-04 | Theo dõi hành trình khám | Bệnh nhân | Ứng dụng di động | API và sự kiện thời gian thực đã hiện thực; giao diện ở giai đoạn sau |
| UC-BN-05 | Kết quả, lịch sử và tái khám | Bệnh nhân | Ứng dụng di động | API và tác vụ nhắc tái khám đã hiện thực; giao diện ở giai đoạn sau |
| UC-TN-01 | Đăng nhập | Nhân viên tiếp nhận | Website | Đã hiện thực |
| UC-TN-02 | Check-in và cấp số | Nhân viên tiếp nhận | Website | Đã hiện thực |
| UC-BS-01 | Đăng nhập | Bác sĩ | Website | Đã hiện thực |
| UC-BS-02 | Quản lý hàng đợi | Bác sĩ | Website | Đã hiện thực |
| UC-BS-03 | Khám bệnh | Bác sĩ | Website | Đã hiện thực |
| UC-BS-04 | Đính kèm kết quả CLS | Bác sĩ | Website | Đã hiện thực |
| UC-QT-01 | Quản lý tài khoản nhân viên | Quản trị viên | Website | Đã hiện thực |
| UC-QT-02 | Thiết lập chuyên khoa, bác sĩ, lịch trực và ngưỡng | Quản trị viên | Website | Đã hiện thực |
| — | Tra cứu hồ sơ bệnh nhân | Tiếp nhận, Bác sĩ, Quản trị viên | Website | Đã hiện thực (mở rộng ngoài PRD) |
| — | Chỉ định cận lâm sàng | Bác sĩ | Website | Đã hiện thực (mở rộng ngoài PRD mục 5.2) |
| — | Tự hết hạn lịch hẹn | Bộ hẹn giờ hệ thống | Tác vụ nền | Đã hiện thực |
| — | Nhắc tái khám | Bộ hẹn giờ hệ thống | Tác vụ nền | Đã hiện thực |

---

## 6. Truy vết use case

**Bảng 6.1.** Truy vết use case tới yêu cầu và biểu đồ tuần tự

| Use case | Chức năng PRD | Yêu cầu SRS | Biểu đồ tuần tự |
|---|---|---|---|
| UC-BN-01 | BN-01 | FR-BN-01, FR-BN-02 | SD-01 |
| UC-BN-02 | BN-02 | FR-BN-03 | — |
| UC-BN-03 | BN-03 | FR-BN-04 đến FR-BN-09; BR-01 đến BR-04 | SD-02, SD-03 |
| UC-BN-04 | BN-04 | FR-BN-10 đến FR-BN-14; NFR-01, NFR-02 | SD-08 |
| UC-BN-05 | BN-05 | FR-BN-15 đến FR-BN-18 | SD-10 |
| UC-TN-01, UC-BS-01 | TN-01, BS-01 | FR-TN-01, FR-BS-01 | SD-01 |
| UC-TN-02 | TN-02 | FR-TN-02 đến FR-TN-06; BR-03, BR-05, BR-06 | SD-04 |
| UC-BS-02 | BS-02 | FR-BS-02 đến FR-BS-05; BR-07 đến BR-09 | SD-05 |
| UC-BS-03 | BS-03 | FR-BS-06, FR-BS-07; BR-10 | SD-06 |
| UC-BS-04 | BS-04 | FR-BS-08 đến FR-BS-10; BR-11 | SD-07 |
| UC-QT-01 | QT-01 | FR-QT-01, FR-QT-02 | — |
| UC-QT-02 | QT-02 | FR-QT-03 đến FR-QT-06; BR-12 | SD-09 |

---

## 7. Tài liệu tham khảo

[1] Tài liệu mô tả sản phẩm (PRD) — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 4.6, tháng 9/2026.

[2] Đặc tả yêu cầu phần mềm (SRS) — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 2.1, tháng 9/2026.

[3] Đặc tả Use Case — Hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực, phiên bản 2.4, tháng 9/2026.

[4] Object Management Group, *OMG Unified Modeling Language (OMG UML), Version 2.5.1*, 2017.

[5] A. Cockburn, *Writing Effective Use Cases*, Addison-Wesley, 2000.
