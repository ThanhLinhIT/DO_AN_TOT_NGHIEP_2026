---
version: 1
name: Clinic-Web-Design-System
description: "Hệ thống thiết kế cho web nghiệp vụ phòng khám (tiếp nhận, bác sĩ, quản trị). Dựa trên phần dashboard của Stripe (awesome-design-md/stripe) — chữ xanh navy, nền trắng ngả xanh, viền mảnh, bóng mềm ánh xanh, bo góc vừa phải — với màu nhấn đổi sang xanh dương y tế. Bố cục chặt, mật độ thông tin cao học theo Carbon (awesome-design-md/ibm): nhóm nút sát nhau, nhãn nhỏ phía trên ô nhập, bảng dữ liệu rõ ràng."

colors:
  primary: "#0e6bc8"          # xanh dương y tế — nút chính, liên kết, trạng thái chọn
  primary-hover: "#0b5aab"
  primary-press: "#094a8c"
  primary-tint: "#eaf3fc"     # nền mục đang chọn, tag xanh
  nav: "#0a2f57"              # thanh điều hướng trái (navy)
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
  page-title: { size: 24px, weight: 600, letterSpacing: -0.01em }
  section-title: { size: 16px, weight: 600 }
  body: { size: 14px, weight: 400, lineHeight: 1.5 }
  label: { size: 13px, weight: 500, color: ink-2 }
  caption: { size: 12px, weight: 400, color: ink-3 }
  numeric: "font-variant-numeric: tabular-nums cho số thứ tự, giờ, số lượng"
  display-number: { size: 40-64px, weight: 300 }   # số thứ tự lớn — chữ mảnh như display của Stripe

rounded:
  tag: 4px
  control: 6px      # nút, ô nhập
  card: 10px        # thẻ, bảng
  dialog: 12px

elevation:
  card: "0 1px 3px rgba(0,55,112,.08)"
  popover: "0 8px 24px rgba(0,55,112,.12), 0 2px 6px rgba(0,55,112,.06)"

spacing: "lưới 4px; khoảng giữa các nút trong nhóm 8px; padding thẻ 16-20px; khoảng giữa các khối 16-24px"
---

## Nguyên tắc

- **Một màu nhấn.** Xanh `primary` chỉ dùng cho nút chính, liên kết, mục đang chọn và viền focus. Không tô xanh cho mã định danh, tiêu đề hay nền khối lớn.
- **Màu trạng thái dịu.** Xanh lá, vàng, đỏ, cam chỉ xuất hiện trong tag nhỏ, thông báo và chỉ số bất thường; luôn ở dạng nền nhạt + chữ đậm, không dùng nền đặc.
- **Không trang trí.** Không gradient, không hình minh họa, không hiệu ứng nhấp nháy. Chiều sâu chỉ bằng viền mảnh và bóng rất nhẹ.
- **Bo góc vừa phải.** 6px cho nút và ô nhập, 10–12px cho thẻ và hộp thoại. Tag 4px. Không dùng nút hình viên thuốc.
- **Bố cục chặt.** Nút trong cùng nhóm cách nhau 8px. Nhãn 13px nằm trên ô nhập. Bảng dòng cao 48px.
- **Chữ navy.** `ink` #0d253d cho nội dung chính; chữ phụ `ink-2`; không dùng #000.

## Thành phần (src/ui/kit.jsx)

| Thành phần | Quy cách |
|---|---|
| Button | cao 32/36/40/44px, bo 6px, chữ 14px medium. `primary` nền xanh; `secondary` nền trắng viền `hairline-input`; `outline` viền xanh chữ xanh; `ghost` chỉ chữ; `danger` nền đỏ |
| Input / Select / Textarea | nền trắng, viền `hairline-input`, bo 6px, focus viền xanh + vòng 3px xanh 15% |
| Card | nền trắng, viền `hairline`, bo 10px, bóng `card`; tiêu đề thẻ 15px semibold, ngăn cách bằng đường kẻ |
| DataTable | đầu bảng nền `canvas`, chữ 12px semibold `ink-2`; dòng 48px, kẻ `hairline`, hover `canvas` |
| Tag (Badge) | bo 4px, chữ 12px medium, nền nhạt theo trạng thái |
| Alert | bo 8px, nền nhạt + viền nhạt cùng tông, biểu tượng màu trạng thái |
| Toast | thẻ trắng, bóng `popover`, vạch trái 3px theo loại, có mã lỗi để tra cứu |
| Modal | bo 12px, tiêu đề 18px semibold, chân hộp thoại nền `canvas`, nút căn phải |
| Điều hướng | thanh trái nền `nav`, chữ trắng 80%; mục chọn nền trắng 12% + vạch xanh nhạt |

## Thông báo lỗi

Mọi lỗi hiển thị gồm: **tiêu đề** theo loại lỗi (mất kết nối, hết thời gian chờ, không có quyền, xung đột dữ liệu…), **nội dung** từ máy chủ hoặc hướng dẫn xử lý, và **mã lỗi** dạng `Mã lỗi: QR_NOT_FOUND · HTTP 400` để báo bộ phận kỹ thuật.
