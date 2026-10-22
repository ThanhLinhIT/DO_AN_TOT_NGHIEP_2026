# TÀI LIỆU HƯỚNG DẪN SỬ DỤNG HỆ THỐNG THEO QUY TRÌNH DEMO HOÀN CHỈNH

**Đề tài:** Xây dựng hệ thống đặt lịch khám bệnh trực tuyến và theo dõi hàng đợi thời gian thực cho phòng khám đa khoa

| Thông tin | Nội dung |
|---|---|
| Loại tài liệu | Hướng dẫn sử dụng (User Guide) kèm kịch bản demo |
| Phiên bản | 1.0 |
| Ngày cập nhật | 20/10/2026 |
| Phạm vi | Ứng dụng di động bệnh nhân; website nghiệp vụ cho tiếp nhận, bác sĩ và quản trị viên |
| Tài liệu liên quan | PRD v4.6, SRS v2.1, Use Case v2.4; `05-sequence-diagrams.md` (mục 4, 10), `07-use-case-diagram.md`, `08-thong-bao-day-fcm.md` |

## MỤC LỤC

1. [Giới thiệu](#1-giới-thiệu)
2. [Chuẩn bị môi trường demo](#2-chuẩn-bị-môi-trường-demo)
3. [Tổng quan quy trình](#3-tổng-quan-quy-trình)
4. [Bước 1 — Bệnh nhân đặt lịch trên ứng dụng](#4-bước-1--bệnh-nhân-đặt-lịch-trên-ứng-dụng)
5. [Bước 2 — Tiếp nhận check-in trên website](#5-bước-2--tiếp-nhận-check-in-trên-website)
6. [Bước 3 — Bác sĩ gọi số và khám](#6-bước-3--bác-sĩ-gọi-số-và-khám)
7. [Bước 4 — Chỉ định và quay lại từ cận lâm sàng](#7-bước-4--chỉ-định-và-quay-lại-từ-cận-lâm-sàng)
8. [Bước 5 — Kết luận và hoàn tất lượt khám](#8-bước-5--kết-luận-và-hoàn-tất-lượt-khám)
9. [Bước 6 — Bệnh nhân xem kết quả](#9-bước-6--bệnh-nhân-xem-kết-quả)
10. [Các chức năng quản trị](#10-các-chức-năng-quản-trị)
11. [Tình huống ngoại lệ thường gặp](#11-tình-huống-ngoại-lệ-thường-gặp)
- [Phụ lục A. Danh mục hình](#phụ-lục-a-danh-mục-hình)

---

## 1. Giới thiệu

### 1.1. Mục đích

Tài liệu hướng dẫn sử dụng hệ thống theo một lượt khám hoàn chỉnh, đi từ lúc bệnh nhân đặt lịch trên ứng dụng di động, qua quầy tiếp nhận và phòng khám của bác sĩ, đến lúc bệnh nhân nhận kết quả. Mỗi bước trình bày thao tác của người dùng và trạng thái tương ứng ở phía bên kia (website hoặc ứng dụng), qua đó thể hiện cơ chế đồng bộ thời gian thực giữa hai phân hệ.

Toàn bộ hình minh hoạ được chụp từ một lần chạy thật trên môi trường phát triển ngày 20/10/2026, buổi chiều, chuyên khoa Nội tổng quát. Dữ liệu (họ tên, chỉ số, đơn thuốc) là dữ liệu mẫu phục vụ demo.

### 1.2. Đối tượng sử dụng

| Vai trò | Phân hệ | Chức năng chính trong tài liệu |
|---|---|---|
| Bệnh nhân | Ứng dụng di động | Đặt lịch, theo dõi hàng đợi, nhận thông báo, xem kết quả |
| Nhân viên tiếp nhận | Website — phân hệ tiếp nhận | Check-in, in phiếu số thứ tự, tra cứu bệnh nhân |
| Bác sĩ | Website — phân hệ bác sĩ | Gọi số, ghi phiếu khám, chỉ định CLS, kết luận |
| Quản trị viên | Website — phân hệ quản trị | Tài khoản, danh mục, lịch trực, chuyển hàng đợi, tham số |

### 1.3. Hai giai đoạn hàng đợi

Hệ thống tổ chức hàng đợi thành hai giai đoạn (chi tiết ở `05-sequence-diagrams.md` mục 10):

- **Hàng đợi 1 — theo lịch đặt.** Khi đặt lịch, bệnh nhân nhận ngay *số đặt lịch* và *giờ dự kiến*. Bệnh nhân theo dõi trên ứng dụng xem còn bao nhiêu người phía trước và ước tính lúc được gọi.
- **Hàng đợi 2 — tại phòng khám.** Khi check-in, hệ thống phân bác sĩ và giữ nguyên số đặt lịch. Bệnh nhân có mặt trước *giờ dự kiến + thời gian cho phép đến trễ* (mặc định 15 phút) được giữ chỗ theo giờ dự kiến. Người đến trễ hơn được xếp theo giờ có mặt.

---

## 2. Chuẩn bị môi trường demo

### 2.1. Thành phần cần chạy

| Thành phần | Lệnh / cách chạy | Địa chỉ |
|---|---|---|
| Web API (.NET 9) | `dotnet run` trong `backend/src/Clinic.Api` | `http://localhost:5088` |
| Website nghiệp vụ (React/Vite) | `npm run dev` trong `web/` | `http://localhost:5173` |
| Ứng dụng bệnh nhân (Flutter) | `flutter run --dart-define-from-file=firebase.local.json` trên Android hoặc trình giả lập | — |
| CSDL | SQL Server `localhost\SQLEXPRESS01`, dữ liệu mẫu tự sinh khi `SeedDemoData = true` | — |

Check-in chỉ mở trong khung giờ của buổi khám (sáng 07:30–11:30, chiều 13:30–17:00). Khi demo ngoài giờ, có thể chạy API với biến môi trường `Clinic__DemoNow` để giả lập thời điểm. Khi đó nên chỉnh đồng hồ thiết bị cùng ngày, vì ứng dụng và website dùng ngày của thiết bị để xác định "hôm nay".

### 2.2. Tài khoản mẫu

| Vai trò | Số điện thoại | Mật khẩu | Ghi chú |
|---|---|---|---|
| Bệnh nhân | 0923 456 789 | `123456` | Lê Thị Kim, tài khoản dùng trong tài liệu |
| Tiếp nhận | 0901 111 222 | `clinic@2026` | Nguyễn Thị Hoa |
| Bác sĩ | 0902 222 111 | `clinic@2026` | BS01 Nguyễn Văn An, Nội tổng quát |
| Quản trị | 0900 000 001 | `clinic@2026` | Quản Trị Viên |

Các tài khoản này chỉ có trong dữ liệu mẫu của môi trường phát triển (`DbSeeder.cs`), không dùng cho môi trường thật.

<p align="center">
  <img src="guide/img/w01-dang-nhap.png" width="640" alt="Đăng nhập website">
  &nbsp;
  <img src="guide/img/a01-dang-nhap.png" width="200" alt="Đăng nhập ứng dụng">
</p>
<p align="center"><i>Hình 2.1. Màn hình đăng nhập website nghiệp vụ (trái) và ứng dụng bệnh nhân (phải)</i></p>

Website có sẵn các nút đăng nhập nhanh *Tiếp nhận / Bác sĩ BS01 / Quản trị*; các nút này chỉ hiện ở môi trường phát triển. Sau khi đăng nhập, mỗi vai trò được chuyển tới trang chính của mình. Phiên đăng nhập trên website lưu theo từng tab, nên có thể mở song song tab tiếp nhận và tab bác sĩ trên cùng trình duyệt.

---

## 3. Tổng quan quy trình

<p align="center"><img src="diagrams/act-01-demo-flow.png" width="760" alt="Quy trình demo"></p>
<p align="center"><i>Hình 3.1. Sơ đồ hoạt động của quy trình demo theo ba làn: bệnh nhân, tiếp nhận, bác sĩ</i></p>

**Bảng 3.1.** Tóm tắt các bước và trạng thái

| Bước | Người thực hiện | Thao tác | Trạng thái lịch hẹn / lượt khám |
|---|---|---|---|
| 1 | Bệnh nhân | Đặt lịch trên ứng dụng | Lịch hẹn `Booked` |
| 2 | Tiếp nhận | Check-in | Lịch hẹn `CheckedIn`, lượt khám `Waiting` |
| 3 | Bác sĩ | Gọi số, xác nhận có mặt | `Called` → `InExam` |
| 4 | Bác sĩ, bệnh nhân | Chỉ định CLS, bệnh nhân quay lại | `WaitingCls` → `Waiting` (đã có KQ CLS) |
| 5 | Bác sĩ | Kết luận, hoàn tất | `Done` (phiếu khám bị khoá) |
| 6 | Bệnh nhân | Xem kết quả, lịch sử | — |

---

## 4. Bước 1 — Bệnh nhân đặt lịch trên ứng dụng

### 4.1. Trang chủ

Sau khi đăng nhập, trang chủ hiển thị lịch hẹn sắp tới (nếu có), nút **Đặt lịch khám**, danh sách chuyên khoa và tóm tắt quy trình khám. Biểu tượng chuông góc trên hiển thị số thông báo chưa đọc.

### 4.2. Đặt lịch qua ba bước

1. **Chọn chuyên khoa.** Bấm *Đặt lịch khám* hoặc bấm trực tiếp vào một chuyên khoa ở trang chủ. Có ô tìm kiếm theo tên chuyên khoa.
2. **Chọn ngày và buổi.** Ứng dụng hiển thị 14 ngày tới. Mỗi buổi có một trong các trạng thái: *Còn N chỗ* (chọn được), *Hết chỗ*, *Đã qua*, *Không có lịch trực*.
3. **Xác nhận.** Kiểm tra lại chuyên khoa, ngày, buổi rồi bấm **Xác nhận đặt lịch**.

<table align="center"><tr>
<td align="center"><img src="guide/img/a02-trang-chu.png" width="190"><br><i>Hình 4.1. Trang chủ</i></td>
<td align="center"><img src="guide/img/a03-chon-chuyen-khoa.png" width="190"><br><i>Hình 4.2. Bước 1 — chọn chuyên khoa</i></td>
<td align="center"><img src="guide/img/a04-chon-ngay-buoi.png" width="190"><br><i>Hình 4.3. Bước 2 — chọn ngày và buổi</i></td>
<td align="center"><img src="guide/img/a05-xac-nhan.png" width="190"><br><i>Hình 4.4. Bước 3 — xác nhận</i></td>
</tr></table>

Máy chủ kiểm tra lại toàn bộ điều kiện trong một giao dịch: buổi còn chỗ, có bác sĩ trực, bệnh nhân chưa có lịch hẹn khác cùng chuyên khoa chưa check-in. Nếu vi phạm, ứng dụng báo lý do cụ thể và đưa người dùng về bước 2 với dữ liệu mới nhất.

### 4.3. Kết quả đặt lịch

Màn hình *Đặt lịch thành công* hiển thị:

- **Số của bạn** (số đặt lịch, ví dụ `001`) — số này được giữ nguyên đến khi khám;
- **Giờ dự kiến** và hạn **check-in để giữ chỗ theo số** (giờ dự kiến + 15 phút);
- **Mã QR** và mã lịch hẹn (ví dụ `LH2610200002`) để xuất trình tại quầy.

Giờ dự kiến = giờ bắt đầu buổi + (số đặt lịch − 1) ÷ số bác sĩ trực × thời gian khám trung bình (mặc định 10 phút). Khi đặt lúc buổi khám đang diễn ra, giờ dự kiến không sớm hơn thời điểm đặt. Trong ví dụ, lịch được đặt lúc 16:39 nên giờ dự kiến là 16:40.

<table align="center"><tr>
<td align="center"><img src="guide/img/a06-dat-lich-thanh-cong.png" width="210"><br><i>Hình 4.5. Đặt lịch thành công</i></td>
<td align="center"><img src="guide/img/a07-trang-chu-hang-doi-1.png" width="210"><br><i>Hình 4.6. Thẻ "Hàng đợi hôm nay"</i></td>
<td align="center"><img src="guide/img/a08-lich-hen.png" width="210"><br><i>Hình 4.7. Danh sách lịch hẹn</i></td>
</tr></table>

### 4.4. Theo dõi hàng đợi 1

Vào ngày khám, trang chủ có thẻ **Hàng đợi hôm nay** (Hình 4.6) gồm: số của bạn, số người phía trước chưa khám xong, số chuyên khoa đang gọi, giờ dự kiến, hạn có mặt và **ước tính được gọi**. Thẻ cập nhật thời gian thực mỗi khi có người check-in, huỷ lịch hoặc được gọi. Bệnh nhân chưa đến không làm chậm hàng đợi. Tab **Lịch hẹn** cho phép xem mã QR hoặc **huỷ lịch** trước khi check-in.

---

## 5. Bước 2 — Tiếp nhận check-in trên website

### 5.1. Màn hình Check-in & cấp số

Trang **Check-in & cấp số** liệt kê các lịch hẹn của buổi hiện tại chưa check-in, sắp theo chuyên khoa và số đặt lịch, kèm cột *Dự kiến*. Nhân viên có thể:

- quét mã QR bằng máy quét (con trỏ ở ô *Quét QR hoặc nhập mã lịch hẹn*, phím tắt **F2**) hoặc bằng **Camera** (**F4**);
- gõ mã lịch hẹn rồi nhấn Enter;
- bấm nút **Check-in** trên dòng tương ứng.

<p align="center"><img src="guide/img/w02-checkin.png" width="820" alt="Check-in"></p>
<p align="center"><i>Hình 5.1. Danh sách lịch hẹn chờ check-in</i></p>

### 5.2. Kết quả check-in và phiếu số thứ tự

Sau khi check-in, hệ thống:

1. phân bác sĩ có ít người chờ nhất trong chuyên khoa; nếu bằng nhau thì chọn bác sĩ có mã nhỏ nhất;
2. giữ nguyên số đặt lịch làm số thứ tự;
3. xác định **thứ tự ưu tiên**: đến đúng hạn thì giữ chỗ theo giờ dự kiến, đến trễ thì xếp theo giờ có mặt và gắn nhãn *ĐẾN TRỄ*;
4. hiển thị **phiếu số thứ tự** để in (**Ctrl+P**), gồm chuyên khoa, số, bác sĩ, thông tin bệnh nhân, giờ dự kiến (DK) và giờ check-in.

<p align="center"><img src="guide/img/w03-checkin-xong.png" width="820" alt="Check-in xong"></p>
<p align="center"><i>Hình 5.2. Check-in thành công — phiếu số 01, phân cho BS. Nguyễn Văn An, giữ chỗ theo giờ dự kiến 16:40</i></p>

### 5.3. Trạng thái trên ứng dụng

Ngay sau khi check-in, tab **Hành trình** của bệnh nhân chuyển sang trạng thái *Đang chờ*. Tab này hiển thị số của bạn, số người phía trước và thanh tiến độ. Khi số người phía trước chạm ngưỡng *sắp đến lượt* (mặc định 2 người), bệnh nhân nhận thông báo "Sắp đến lượt khám của bạn".

<p align="center"><img src="guide/img/a09-hanh-trinh-cho-kham.png" width="230" alt="Hành trình đang chờ"></p>
<p align="center"><i>Hình 5.3. Hành trình khám — đang chờ, không còn ai phía trước</i></p>

---

## 6. Bước 3 — Bác sĩ gọi số và khám

### 6.1. Hàng đợi của bác sĩ

Trang **Hàng đợi** gồm ba tab: *Chờ khám*, *Đang làm CLS*, *Đã xử lý*. Danh sách chờ sắp theo thứ tự ưu tiên, kèm các cột *Dự kiến*, *Có mặt*, *Đã chờ* và *Ghi chú* (đến trễ, đã có KQ CLS, đã báo sắp đến lượt). Thanh trên cùng cho biết người tiếp theo.

<p align="center"><img src="guide/img/w04-hang-doi-bac-si.png" width="820" alt="Hàng đợi bác sĩ"></p>
<p align="center"><i>Hình 6.1. Hàng đợi của BS. Nguyễn Văn An — tiếp theo: số 01 Lê Thị Kim</i></p>

### 6.2. Gọi số và xác nhận có mặt

Bác sĩ bấm **Gọi số tiếp theo** (phím **F9**). Bệnh nhân lập tức nhận thông báo "Đến lượt bạn, mời vào phòng khám" trên ứng dụng (Hình 6.3). Khi bệnh nhân vào phòng, bác sĩ bấm **Có mặt — vào khám** để mở phiếu khám. Nếu bệnh nhân không đến, bác sĩ bấm **Vắng mặt**: lượt khám được đưa xuống cuối hàng; vắng quá số lần cho phép (mặc định 2 lần) thì bị *bỏ lượt*.

<table align="center"><tr>
<td align="center"><img src="guide/img/w05-goi-so.png" width="600"><br><i>Hình 6.2. Đã gọi số 01, chờ bệnh nhân vào phòng</i></td>
<td align="center"><img src="guide/img/a10-den-luot.png" width="200"><br><i>Hình 6.3. Ứng dụng báo "Đến lượt bạn"</i></td>
</tr></table>

### 6.3. Phiếu khám

Phiếu khám gồm sáu phần, có mục lục bên trái và hồ sơ bệnh nhân bên phải (dị ứng, nhóm máu, lượt khám trước):

1. **Sinh hiệu** — mạch, nhiệt độ, huyết áp, nhịp thở, SpO₂, cân nặng, chiều cao; BMI tự tính, chỉ số bất thường hiển thị màu đỏ;
2. **Triệu chứng & chẩn đoán sơ bộ**;
3. **Cận lâm sàng** — chỉ định dịch vụ và đính kèm file kết quả;
4. **Kết luận / chẩn đoán xác định** (bắt buộc để hoàn tất);
5. **Đơn thuốc & lời dặn**;
6. **Hẹn tái khám** (tuỳ chọn).

Phiếu tự lưu nháp sau 4 giây kể từ lần gõ cuối; có thể lưu ngay bằng **Ctrl+S**.

<p align="center"><img src="guide/img/w07-sinh-hieu-trieu-chung.png" width="820" alt="Sinh hiệu và triệu chứng"></p>
<p align="center"><i>Hình 6.4. Phiếu khám — sinh hiệu, triệu chứng và chẩn đoán sơ bộ đã nhập</i></p>

---

## 7. Bước 4 — Chỉ định và quay lại từ cận lâm sàng

### 7.1. Chỉ định CLS

Ở phần *Cận lâm sàng*, bác sĩ bấm **Thêm chỉ định**, tìm theo tên hoặc mã dịch vụ, đánh dấu các dịch vụ cần làm rồi bấm **Thêm vào phiếu**. Có thể ghi yêu cầu cụ thể cho từng dịch vụ. Bấm **Gửi chỉ định CLS** để xác nhận. Bệnh nhân rời hàng đợi để đi làm CLS, nội dung khám đã nhập được giữ lại, và bác sĩ có thể gọi người tiếp theo ngay.

<table align="center"><tr>
<td align="center"><img src="guide/img/w08-chi-dinh-cls.png" width="420"><br><i>Hình 7.1. Chọn dịch vụ cận lâm sàng</i></td>
<td align="center"><img src="guide/img/w09-xac-nhan-gui-cls.png" width="420"><br><i>Hình 7.2. Xác nhận gửi chỉ định</i></td>
</tr></table>

Sau khi gửi, lượt khám chuyển sang tab *Đang làm CLS* (Hình 7.3). Trên ứng dụng, bệnh nhân nhận thông báo kèm danh sách dịch vụ và **nơi thực hiện** (phòng, tầng) (Hình 7.4).

<table align="center"><tr>
<td align="center"><img src="guide/img/w10-sau-gui-cls.png" width="600"><br><i>Hình 7.3. Hàng đợi: một lượt đang làm CLS</i></td>
<td align="center"><img src="guide/img/a11-cls-chi-dan.png" width="200"><br><i>Hình 7.4. Ứng dụng chỉ dẫn nơi làm CLS</i></td>
</tr></table>

### 7.2. Bệnh nhân quay lại hàng đợi

Làm xong CLS, bệnh nhân bấm **Tôi đã có kết quả, quay lại hàng đợi** rồi xác nhận. Lượt khám được xếp vào cuối hàng đợi của đúng bác sĩ đã chỉ định, tính thứ tự từ lúc bấm. Nếu bệnh nhân không dùng được ứng dụng, quầy tiếp đón hoặc bác sĩ có thể thao tác thay.

<table align="center"><tr>
<td align="center"><img src="guide/img/a12-cls-quay-lai.png" width="190"><br><i>Hình 7.5. Nút quay lại hàng đợi</i></td>
<td align="center"><img src="guide/img/a13-xac-nhan-quay-lai.png" width="190"><br><i>Hình 7.6. Xác nhận</i></td>
<td align="center"><img src="guide/img/a14-cho-kham-lai.png" width="190"><br><i>Hình 7.7. Đã quay lại, sắp đến lượt</i></td>
</tr></table>

<p align="center"><img src="guide/img/w11-hang-doi-sau-cls.png" width="820" alt="Hàng đợi sau CLS"></p>
<p align="center"><i>Hình 7.8. Hàng đợi bác sĩ — số 01 trở lại với ghi chú "Đã có KQ CLS"</i></p>

---

## 8. Bước 5 — Kết luận và hoàn tất lượt khám

### 8.1. Khám lần 2

Bác sĩ gọi lại và xác nhận có mặt như ở mục 6.2. Phiếu khám mở lại với băng thông báo *Khám lần 2 — đã có kết quả CLS*. Bác sĩ kéo thả hoặc chọn file kết quả (PDF, JPG, PNG; tối đa 10 MB mỗi file) vào phần *File kết quả*.

<p align="center"><img src="guide/img/w13-dinh-kem-ket-qua.png" width="820" alt="Đính kèm kết quả"></p>
<p align="center"><i>Hình 8.1. Phần cận lâm sàng — chỉ định đã gửi và file kết quả đã đính kèm</i></p>

### 8.2. Kết luận, đơn thuốc, hẹn tái khám

Bác sĩ nhập kết luận (bắt buộc), đơn thuốc (mỗi thuốc một dòng: tên — hàm lượng — số lượng — cách dùng), lời dặn và ngày tái khám nếu cần.

<p align="center"><img src="guide/img/w12-ket-luan-don-thuoc.png" width="820" alt="Kết luận và đơn thuốc"></p>
<p align="center"><i>Hình 8.2. Kết luận, đơn thuốc, lời dặn và hẹn tái khám</i></p>

### 8.3. Hoàn tất

Bác sĩ bấm **Hoàn tất lượt khám** rồi xác nhận. Sau khi hoàn tất, phiếu khám bị khoá. Bác sĩ vẫn đính kèm bổ sung được file CLS trong thời hạn cấu hình (mặc định 7 ngày), qua trang **Bổ sung kết quả CLS**.

<table align="center"><tr>
<td align="center"><img src="guide/img/w14-xac-nhan-hoan-tat.png" width="420"><br><i>Hình 8.3. Xác nhận hoàn tất</i></td>
<td align="center"><img src="guide/img/w19-phieu-kham-da-khoa.png" width="420"><br><i>Hình 8.4. Phiếu khám sau khi hoàn tất (chỉ đọc)</i></td>
</tr><tr>
<td align="center"><img src="guide/img/w16-da-xu-ly.png" width="420"><br><i>Hình 8.5. Tab "Đã xử lý"</i></td>
<td align="center"><img src="guide/img/w17-bo-sung-cls.png" width="420"><br><i>Hình 8.6. Bổ sung kết quả CLS</i></td>
</tr></table>

### 8.4. Tra cứu bệnh nhân

Trang **Bệnh nhân** (dùng chung cho tiếp nhận, bác sĩ và quản trị) cho phép tìm theo tên, số điện thoại hoặc mã bệnh nhân (phím **/**), xem hồ sơ hành chính, người liên hệ khẩn cấp, tiền sử và lịch sử khám.

<table align="center"><tr>
<td align="center"><img src="guide/img/w18-tim-benh-nhan.png" width="420"><br><i>Hình 8.7. Tìm bệnh nhân</i></td>
<td align="center"><img src="guide/img/w20-ho-so-benh-nhan.png" width="420"><br><i>Hình 8.8. Hồ sơ bệnh nhân</i></td>
</tr></table>

---

## 9. Bước 6 — Bệnh nhân xem kết quả

Ngay khi bác sĩ hoàn tất, ứng dụng nhận thông báo "Lượt khám đã hoàn tất", và tab **Hành trình** hiển thị *Khám xong* cùng nút **Xem kết quả & đơn thuốc**. Màn hình kết quả gồm thông tin bác sĩ, sinh hiệu, triệu chứng, chẩn đoán và kết luận, lời dặn, đơn thuốc (có nút sao chép), danh sách CLS kèm file kết quả, và hẹn tái khám (có nút **Đặt lịch tái khám** điền sẵn chuyên khoa).

<table align="center"><tr>
<td align="center"><img src="guide/img/a15-hoan-tat.png" width="190"><br><i>Hình 9.1. Khám xong</i></td>
<td align="center"><img src="guide/img/a16-ket-qua-1.png" width="190"><br><i>Hình 9.2. Kết quả — sinh hiệu, kết luận</i></td>
<td align="center"><img src="guide/img/a17-ket-qua-2.png" width="190"><br><i>Hình 9.3. Đơn thuốc, CLS, tái khám</i></td>
<td align="center"><img src="guide/img/a18-xem-file-cls.png" width="190"><br><i>Hình 9.4. Xem file kết quả CLS</i></td>
</tr></table>

Kết quả được lưu trong **Lịch sử khám** (lọc theo chuyên khoa). Mọi thông báo của lượt khám được lưu trong mục **Thông báo**, có thể lọc *Chưa đọc* hoặc *Đọc hết*.

<table align="center"><tr>
<td align="center"><img src="guide/img/a19-lich-su-kham.png" width="190"><br><i>Hình 9.5. Lịch sử khám</i></td>
<td align="center"><img src="guide/img/a20-thong-bao.png" width="190"><br><i>Hình 9.6. Thông báo</i></td>
<td align="center"><img src="guide/img/a21-tai-khoan.png" width="190"><br><i>Hình 9.7. Tài khoản</i></td>
</tr></table>

Ghi chú: Hình 9.5 và 9.6 có một lượt khám Da liễu ngày 22/10/2026. Đây là dữ liệu của kịch bản kiểm thử CP11 tạo trước đó bằng thời gian giả lập, không thuộc quy trình demo.

---

## 10. Các chức năng quản trị

Quản trị viên đăng nhập website để cấu hình các dữ liệu nền mà quy trình trên sử dụng.

**Bảng 10.1.** Các trang quản trị

| Trang | Đường dẫn | Chức năng |
|---|---|---|
| Tài khoản nhân viên | `/admin/accounts` | Tạo, sửa, khoá tài khoản tiếp nhận / bác sĩ |
| Chuyên khoa | `/admin/specialties` | Danh mục chuyên khoa hiển thị trên ứng dụng |
| Bác sĩ | `/admin/doctors` | Hồ sơ bác sĩ, gắn tài khoản và chuyên khoa |
| Dịch vụ CLS | `/admin/cls-services` | Danh mục dịch vụ và nơi thực hiện |
| Lịch trực & ngưỡng đặt lịch | `/admin/shifts` | Bác sĩ trực từng buổi và số lịch tối đa mỗi buổi |
| Chuyển hàng đợi | `/admin/transfer` | Đánh dấu bác sĩ nghỉ đột xuất, chuyển các lượt đang chờ sang bác sĩ khác; bệnh nhân giữ nguyên số |
| Tham số hệ thống | `/admin/config` | Ngưỡng sắp đến lượt, số lần vắng, thời gian khám trung bình, thời gian cho phép đến trễ, thời hạn đính kèm CLS, dung lượng file |

<table align="center"><tr>
<td align="center"><img src="guide/img/w-admin-accounts.png" width="420"><br><i>Hình 10.1. Tài khoản nhân viên</i></td>
<td align="center"><img src="guide/img/w-admin-specialties.png" width="420"><br><i>Hình 10.2. Chuyên khoa</i></td>
</tr><tr>
<td align="center"><img src="guide/img/w-admin-doctors.png" width="420"><br><i>Hình 10.3. Bác sĩ</i></td>
<td align="center"><img src="guide/img/w-admin-cls-services.png" width="420"><br><i>Hình 10.4. Dịch vụ cận lâm sàng</i></td>
</tr><tr>
<td align="center"><img src="guide/img/w-admin-shifts.png" width="420"><br><i>Hình 10.5. Lịch trực và ngưỡng đặt lịch</i></td>
<td align="center"><img src="guide/img/w-admin-transfer.png" width="420"><br><i>Hình 10.6. Chuyển hàng đợi</i></td>
</tr><tr>
<td align="center" colspan="2"><img src="guide/img/w-admin-config.png" width="640"><br><i>Hình 10.7. Tham số hệ thống</i></td>
</tr></table>

---

## 11. Tình huống ngoại lệ thường gặp

**Bảng 11.1.** Tình huống ngoại lệ và cách hệ thống xử lý

| Tình huống | Xử lý |
|---|---|
| Đặt lịch khi buổi đã đầy | Báo *QUOTA_FULL*, ứng dụng quay về bước chọn buổi với dữ liệu mới |
| Đã có lịch chưa check-in cùng chuyên khoa | Báo *DUPLICATE_BOOKING*; huỷ lịch cũ trước khi đặt lịch mới |
| Đến quá giờ giữ chỗ | Vẫn check-in được trong buổi, gắn nhãn *ĐẾN TRỄ*, xếp sau những người đã có mặt |
| Check-in ngoài khung giờ buổi khám | Không cho check-in |
| Bệnh nhân không có mặt khi được gọi | Bác sĩ đánh dấu *Vắng mặt*, lượt khám xuống cuối hàng; vắng 2 lần bị bỏ lượt |
| Bác sĩ nghỉ đột xuất | Quản trị viên chuyển hàng đợi; bệnh nhân nhận thông báo, giữ nguyên số và thứ tự ưu tiên |
| Mất kết nối mạng | Ứng dụng và website tự kết nối lại SignalR và tải lại trạng thái; thông báo đẩy FCM vẫn đến khi ứng dụng chạy nền |
| Thông báo bị tắt trên điện thoại | Trang chủ hiện dải cảnh báo kèm nút **Bật lại** mở Cài đặt thông báo của ứng dụng; bật xong quay lại thì dải tự ẩn |

---

## Phụ lục A. Danh mục hình

Toàn bộ ảnh chụp màn hình lưu tại `docs/guide/img/`. Tiền tố `a` là ảnh ứng dụng di động, tiền tố `w` là ảnh website. Số thứ tự trong tên file khớp với thứ tự xuất hiện trong quy trình.

| Nhóm | Tệp |
|---|---|
| Ứng dụng bệnh nhân | `a01-dang-nhap` … `a21-tai-khoan` |
| Website — tiếp nhận | `w01-dang-nhap`, `w02-checkin`, `w03-checkin-xong`, `w18-tim-benh-nhan`, `w20-ho-so-benh-nhan` |
| Website — bác sĩ | `w04-hang-doi-bac-si` … `w17-bo-sung-cls`, `w19-phieu-kham-da-khoa` |
| Website — quản trị | `w-admin-*` |
| Sơ đồ | `diagrams/act-01-demo-flow.png` (nguồn `diagrams/src/act-01-demo-flow.puml`) |
