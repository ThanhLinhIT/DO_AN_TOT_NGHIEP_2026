# Website nghiệp vụ phòng khám

Giao diện cho **nhân viên tiếp nhận**, **bác sĩ**, **kỹ thuật viên cận lâm sàng** và **quản trị viên**, kèm màn hình gọi số đặt trước cửa phòng khám, xây dựng bằng React 19 + Vite. Gọi Web API ASP.NET Core qua REST và nhận cập nhật hàng đợi theo thời gian thực qua SignalR.

## Chạy

Yêu cầu Node.js 22 và backend đang chạy ở `http://localhost:5088` (xem [README gốc](../README.md)).

```bash
npm ci
npm run dev       # http://localhost:5173
npm run lint      # oxlint
npm run build     # bản phát hành vào dist/
npm run preview   # xem thử bản build
```

Vite chuyển tiếp `/api` và `/hubs` (kể cả WebSocket) sang backend, nên website và API cùng nguồn gốc, không cần CORS. Đổi địa chỉ backend bằng biến `VITE_API_URL`:

```bash
VITE_API_URL=http://192.168.1.10:5088 npm run dev
```

Khi vận hành, `dist/` được đóng gói vào image Caddy (`deploy/edge.Dockerfile`) và phục vụ tại `https://quanly.<tên miền>`.

Tài khoản mẫu: quản trị `0900000001`, tiếp nhận `0901111222`, bác sĩ `0902222111`, kỹ thuật viên Xét nghiệm `0903333111`, Chẩn đoán hình ảnh `0903333222`, Thăm dò chức năng `0903333333`, mật khẩu `clinic@2026`. Mỗi tab trình duyệt giữ phiên riêng (`sessionStorage`), nên có thể mở song song hai vai trò.

## Màn hình

| Đường dẫn | Màn hình | Vai trò |
|---|---|---|
| `/login` | Đăng nhập | Nhân viên |
| `/reception/checkin` | Check-in và cấp số: quét mã QR hoặc nhập mã lịch hẹn, chọn/đổi khoa, ưu tiên, hủy lịch hộ, in phiếu | Tiếp nhận, quản trị |
| `/reception/register` | Đăng ký khám tại quầy cho người chưa đặt lịch: chọn khoa và buổi, tìm hoặc tạo hồ sơ (cảnh báo trùng), in phiếu hẹn, check-in ngay | Tiếp nhận, quản trị |
| `/display` | Màn hình cửa phòng: số đang mời, danh sách chờ (họ tên rút gọn), đọc loa khi gọi và gọi lại | Tiếp nhận, quản trị |
| `/patients` | Tra cứu, cập nhật hồ sơ bệnh nhân, cấp lại mật khẩu | Tiếp nhận, bác sĩ, quản trị |
| `/doctor/queue` | Hàng đợi: gọi số, gọi lại, có mặt, vắng mặt, người đang làm CLS | Bác sĩ |
| `/doctor/visits/:id` | Phiếu khám (tự lưu nháp sau 4 giây), chỉ định và xem kết quả CLS, in phiếu chỉ định và phiếu khám | Bác sĩ |
| `/cls/worklist` | Danh sách chờ cận lâm sàng của nhóm phòng: quét mã QR hoặc nhập mã lịch hẹn, tiếp nhận, tải tệp, trả kết quả, ghi nhận không thực hiện | Kỹ thuật viên |
| `/admin/accounts`, `/admin/doctors` | Tài khoản nhân viên, hồ sơ bác sĩ | Quản trị |
| `/admin/specialties`, `/admin/cls-services` | Chuyên khoa, dịch vụ CLS | Quản trị |
| `/admin/shifts`, `/admin/transfer` | Lịch trực và ngưỡng, chuyển hàng đợi | Quản trị |
| `/admin/config` | Tham số hệ thống | Quản trị |

Phím tắt: `F2` nhập mã, `F4` camera (check-in và cận lâm sàng), `Ctrl+P` in phiếu (check-in) · `F9` gọi số tiếp theo (hàng đợi) · `Ctrl+S` lưu nháp, `Ctrl+Enter` hoàn tất, `Esc` về hàng đợi (phiếu khám) · `/` tìm bệnh nhân.

## Cấu trúc mã nguồn

```
src/
├── main.jsx, App.jsx        Khởi tạo, định tuyến theo vai trò (trang tải lười bằng React.lazy)
├── layout/Shell.jsx         Khung trang: thanh điều hướng, tab bệnh nhân đang mở, thanh trạng thái
├── lib/
│   ├── api.js               fetch + JWT, chuẩn hóa lỗi { code, message, status }, describeError
│   ├── auth.jsx             AuthProvider, trang chủ theo vai trò
│   ├── useQueueHub.js       Kết nối SignalR dùng chung, tự kết nối lại 0/2/5/10/15/30 s, gọi onResync
│   ├── serverClock.js       Đồng bộ giờ máy chủ qua GET /api/system/clock (mỗi 5 phút)
│   ├── format.js, hooks.js  Định dạng ngày giờ, số thứ tự; useHotkey, useNow…
├── ui/                      Bộ thành phần: kit.jsx (Button, Panel, Modal, Drawer, Toast…), DataTable, Icon
├── components/              Khối dùng lại: hồ sơ bệnh nhân, lượt khám, FileViewer
└── pages/                   reception/, doctor/, cls/, display/, patients/, admin/, LoginPage
```

## Quy ước

- Giao diện theo hệ thống thiết kế trong [DESIGN.md](DESIGN.md): một màu nhấn xanh y tế `#0e6bc8`, chữ navy, bảng dày đặc, không trang trí. Chỉ dùng thành phần trong `src/ui/`, không viết mã màu trực tiếp trong trang.
- Mọi lời gọi API đi qua `lib/api.js`; lỗi hiển thị kèm mã (`Mã lỗi: QR_USED · HTTP 400`).
- Trang theo dõi thay đổi đăng ký sự kiện qua `useQueueHub` và luôn tải lại dữ liệu từ REST khi kết nối lại.
- Trang mới: thêm route trong `App.jsx` (kèm vai trò) và mục trong `NAV` của `layout/Shell.jsx`.

Tài liệu liên quan: [Thiết kế giao diện](../docs/03-giao-dien/thiet-ke-giao-dien.md) · [Đặc tả API](../docs/02-ky-thuat/dac-ta-api.md) · [Hướng dẫn sử dụng](../docs/05-van-hanh/huong-dan-su-dung.md).
