# Sơ đồ thiết kế (PlantUML)

Thư mục chứa ảnh PNG của toàn bộ sơ đồ trong `docs/`. Mã nguồn PlantUML nằm tại `src/`; ảnh được sinh từ mã nguồn, không chỉnh sửa trực tiếp.

| Tiền tố | Loại sơ đồ | Tài liệu sử dụng |
|---|---|---|
| `arch-*` | Kiến trúc (C4 context, container, component; UML deployment) | `03-system-architecture.md` |
| `erd-*` | Thực thể – liên kết (ký hiệu crow's foot) | `04-erd.md`, `01-kien-truc-backend.md` |
| `state-*` | Trạng thái (UML state machine) | `04-erd.md`, `01-kien-truc-backend.md` |
| `sd-*` | Tuần tự (UML sequence) | `05-sequence-diagrams.md` |
| `cd-*` | Lớp (UML class) | `06-class-diagram.md` |
| `uc-*` | Use case (UML use case) | `07-use-case-diagram.md` |
| `fcm-*` | Thông báo đẩy FCM (thành phần, tuần tự, hoạt động) | `08-thong-bao-day-fcm.md` |
| `act-*` | Hoạt động (UML activity, theo làn vai trò) | `09-huong-dan-su-dung.md` |

Tệp dùng chung: `src/common.iuml` (kiểu hiển thị), `src/uc-00-common.iuml` (kiểu hiển thị cho use case). Sơ đồ kiến trúc dùng thư viện C4 có sẵn trong PlantUML (`!include <C4/...>`).

## Sinh lại ảnh

Yêu cầu: Java 11 trở lên, `plantuml.jar` (phiên bản 1.2025 trở lên) và Graphviz (`dot`).

```sh
cd docs/diagrams/src
java -jar plantuml.jar -charset UTF-8 -tpng -o .. *.puml
```

Nếu Graphviz không nằm trong `PATH`, đặt biến môi trường `GRAPHVIZ_DOT` trỏ tới `dot.exe`. Tiện ích PlantUML cho VS Code hoặc JetBrains cũng xem trước và xuất ảnh được từ các tệp `.puml`.
