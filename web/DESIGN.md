---
version: 1
name: Clinic-Web-Design-System
description: "Hệ thống thiết kế cho web nghiệp vụ phòng khám (tiếp nhận, bác sĩ, quản trị). Dựa trên phần dashboard của Stripe (awesome-design-md/stripe) — chữ xanh navy, nền trắng ngả xanh, viền mảnh, bóng mềm ánh xanh, bo góc vừa phải — với màu nhấn đổi sang xanh dương y tế. Bố cục chặt, mật độ thông tin cao học theo Carbon (awesome-design-md/ibm): nhóm nút sát nhau, nhãn nhỏ phía trên ô nhập, bảng dữ liệu rõ ràng."

colors:
  primary: "#0e6bc8"          # xanh dương y tế — nút chính, liên kết, trạng thái chọn
  primary-hover: "#0b5aab"
  primary-press: "#094a8c"
  primary-tint: "#eaf3fc"     # nền mục đang chọn, tag xanh
  nav: "#0a2f57"              # thanh điều hướng ngang trên cùng (navy)
  nav-hover: "#123e6e"
  ink: "#0d253d"              # chữ chính — navy, không dùng đen thuần
  ink-2: "#425466"            # chữ phụ
  ink-3: "#6b7c93"            # chú thích, placeholder đậm
  canvas: "#f6f9fc"           # nền trang
  surface: "#ffffff"          # thẻ, bảng, hộp thoại
  hairline: "#e3e8ee"         # viền thẻ, đường kẻ bảng
  hairline-input: "#cfd8e3"   # viền ô nhập
  success: "#1a7f5a"
  warning: "#9a6700"
  danger: "#c8323c"
  cls: "#b45309"              # trạng thái cận lâm sàng

typography:
  family: "Inter (Google Fonts, có tiếng Việt), system-ui"
  page-title: { size: 18px, weight: 600, letterSpacing: -0.01em }
  section-title: { size: 13.5px, weight: 600 }      # tiêu đề Panel 40px
  body: { size: 13.5px, weight: 400, lineHeight: 1.5 }
  label: { size: 13px, weight: 500, color: ink-2 }
  caption: { size: 12px, weight: 400, color: ink-3 }
  numeric: "font-variant-numeric: tabular-nums cho số thứ tự, giờ, số lượng"
  display-number: { size: 40-64px, weight: 300 }   # số thứ tự lớn — chữ mảnh như display của Stripe

rounded:
  tag: 4px
  control: 6px      # nút, ô nhập
  card: 6px         # Panel, bảng
  dialog: 8px

elevation:
  card: "none — khối nội dung chỉ dùng viền 1px"
  popover: "0 8px 24px rgba(0,55,112,.12), 0 2px 6px rgba(0,55,112,.06)"   # chỉ menu, hộp thoại, ngăn kéo

spacing: "lưới 4px; khoảng giữa các nút trong nhóm 8px; padding thẻ 16-20px; khoảng giữa các khối 16-24px"
---

## Nguyên tắc

- **Một màu nhấn.** Xanh `primary` chỉ dùng cho nút chính, liên kết, mục đang chọn và viền focus. Không tô xanh cho mã định danh, tiêu đề hay nền khối lớn.
- **Màu trạng thái dịu.** Xanh lá, vàng, đỏ, cam chỉ xuất hiện trong tag nhỏ, thông báo và chỉ số bất thường; luôn ở dạng nền nhạt + chữ đậm, không dùng nền đặc.
- **Không trang trí.** Không gradient, không hình minh họa, không avatar chữ cái trong danh sách, không khung chú thích dài. Khối nội dung phẳng, chỉ viền 1px; bóng chỉ dùng cho menu, hộp thoại, ngăn kéo.
- **Bo góc nhỏ.** 6px cho nút, ô nhập, Panel, bảng; 8px cho hộp thoại. Tag 4px. Không dùng nút hình viên thuốc.
- **Bố cục chặt, kiểu phần mềm nghiệp vụ.** Bảng dày đặc (đầu bảng 34px, dòng 38px, chữ 13.5px) thay cho danh sách thẻ. Nhãn 12.5px nằm trên ô nhập. Trạng thái trống là một dòng chữ.
- **Chữ navy.** `ink` #0d253d cho nội dung chính; chữ phụ `ink-2`; không dùng #000.

## Thành phần (src/ui/kit.jsx)

| Thành phần | Quy cách |
|---|---|
| Button | cao 28/34/40/44px, bo 6px, không bóng. `primary`, `secondary`, `outline`, `ghost`, `danger`; `link`/`dangerLink` cho thao tác trong dòng bảng ("Sửa", "Khóa") |
| Input / Select / Textarea | cao 34px, nền trắng, viền `hairline-input`, bo 6px, focus viền xanh + vòng 3px xanh 15% |
| Panel | khối chính của mọi màn: viền `hairline`, bo 6px, thanh tiêu đề 40px (tiêu đề trái, tab/ô tìm/thao tác phải) |
| DataTable | đầu bảng 34px nền `#f4f7fa` dính trên; dòng 38px; dòng đang chọn nền `primary-tint` + vạch trái 3px; `bare` khi đặt trong Panel, `fill` để tự cuộn |
| Tabs | gạch chân 2px, số đếm ghi trong ngoặc: `Chờ khám (4)` |
| Tag / DotText | Tag bo 4px nền nhạt; trạng thái trong bảng dùng chấm màu + chữ (`DotText`); `AllergyTag` viền đỏ "DỊ ỨNG" |
| Drawer | ngăn kéo phải 420–520px cho thêm/sửa — vẫn thấy danh sách phía sau |
| Modal | chỉ dùng cho xác nhận và chọn nhanh; đặt cách đỉnh 10vh, bo 8px, tiêu đề 16px |
| Toast | góc dưới phải, phía trên thanh trạng thái; vạch trái 3px theo loại, có mã lỗi |
| Điều hướng | thanh ngang 44px nền `nav`; nhóm chức năng quản trị là menu thả xuống; bác sĩ có tab bệnh nhân đang mở (tối đa 6) |
| Thanh trạng thái | 26px dưới đáy: người dùng/quầy, trạng thái kết nối realtime, phím tắt của màn hiện tại |

## Bố cục theo màn

- **Check-in:** thanh công cụ dính trên (ô quét F2, Check-in, Camera F4); dải đỏ báo lỗi ngay dưới; bảng lịch hẹn chờ / đã check-in; cột phải xem trước phiếu in nhiệt 80mm.
- **Hàng đợi bác sĩ:** thanh "đang phục vụ" (đang khám / đã gọi + thao tác) và nút Gọi số tiếp theo (F9); bảng 3 tab Chờ khám / Đang làm CLS / Đã xử lý, cột "Đã chờ" đổi màu theo phút.
- **Khám bệnh:** dải thông tin bệnh nhân cố định (số, họ tên in hoa, cảnh báo dị ứng); 3 cột mục lục · phiếu khám đánh số · hồ sơ và tiền sử; thanh thao tác cố định dưới (Lưu nháp Ctrl+S, Gửi chỉ định CLS, Hoàn tất); Esc về hàng đợi.
- **Quản trị:** tiêu đề gọn + đường dẫn nhóm; Panel có tab và ô tìm; sửa bằng ngăn kéo; lịch trực là một bảng ma trận chuyên khoa × buổi × ngày; chuyển hàng đợi dạng bảng bác sĩ + hàng đợi chi tiết; cấu hình là bảng tham số.

## Thông báo lỗi

Mọi lỗi hiển thị gồm: **tiêu đề** theo loại lỗi (mất kết nối, hết thời gian chờ, không có quyền, xung đột dữ liệu…), **nội dung** từ máy chủ hoặc hướng dẫn xử lý, và **mã lỗi** dạng `Mã lỗi: QR_NOT_FOUND · HTTP 400` để báo bộ phận kỹ thuật.
