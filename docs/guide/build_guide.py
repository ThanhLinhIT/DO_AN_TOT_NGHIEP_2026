"""Sinh tài liệu Word: Hướng dẫn sử dụng hệ thống theo quy trình demo (ảnh ở docs/guide/img)."""
import os, re
from PIL import Image
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = 'E:/Code_Do_An_TN'
IMG = ROOT + '/docs/guide/img/'
DIAG = ROOT + '/docs/diagrams/'
TMP = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'guide_img')
OUT = ROOT + '/Huong_Dan_Su_Dung_He_Thong.docx'
os.makedirs(TMP, exist_ok=True)

FONT = 'Times New Roman'
BLUE = RGBColor(0x1F, 0x4E, 0x8C)

doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21), Cm(29.7)
sec.top_margin = sec.bottom_margin = Cm(2)
sec.left_margin, sec.right_margin = Cm(2.5), Cm(2)
TEXT_W = 16.5  # cm


def set_font(style, size, bold=None, italic=None, color=None):
    style.font.name = FONT
    style.font.size = Pt(size)
    style.element.rPr.rFonts.set(qn('w:eastAsia'), FONT)
    if bold is not None:
        style.font.bold = bold
    if italic is not None:
        style.font.italic = italic
    if color is not None:
        style.font.color.rgb = color


normal = doc.styles['Normal']
set_font(normal, 13)
normal.paragraph_format.space_after = Pt(6)
normal.paragraph_format.line_spacing = 1.3
for name, size in (('Heading 1', 15), ('Heading 2', 13.5), ('Heading 3', 13)):
    st = doc.styles[name]
    set_font(st, size, bold=True, italic=False, color=BLUE if name != 'Heading 3' else RGBColor(0, 0, 0))
    st.paragraph_format.space_before = Pt(12 if name == 'Heading 1' else 8)
    st.paragraph_format.space_after = Pt(6)
    st.paragraph_format.keep_with_next = True
cap_style = doc.styles.add_style('Chu thich hinh', 1)
cap_style.base_style = normal
set_font(cap_style, 12, italic=True)
cap_style.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
cap_style.paragraph_format.space_after = Pt(10)

FIGS = []  # (số, chú thích) cho danh mục hình


def runs(p, text):
    """**đậm**, `mã` trong một đoạn."""
    for part in re.split(r'(\*\*[^*]+\*\*|`[^`]+`)', text):
        if not part:
            continue
        if part.startswith('**'):
            p.add_run(part[2:-2]).bold = True
        elif part.startswith('`'):
            r = p.add_run(part[1:-1])
            r.font.name = 'Consolas'
            r.font.size = Pt(11.5)
        else:
            p.add_run(part)
    return p


def H1(t):
    doc.add_heading(t, level=1)


def H2(t):
    doc.add_heading(t, level=2)


def P(t, align=WD_ALIGN_PARAGRAPH.JUSTIFY, indent=True):
    p = doc.add_paragraph()
    p.alignment = align
    if indent:
        p.paragraph_format.first_line_indent = Cm(1)
    return runs(p, t)


def bullets(items, marker='–'):
    for i, t in enumerate(items, 1):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.left_indent = Cm(1.6)
        p.paragraph_format.first_line_indent = Cm(-0.6)
        p.paragraph_format.space_after = Pt(3)
        runs(p, (f'{i}.' if marker == '1' else marker) + '\u00a0' + t)


def shade(cell, hex_):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), hex_)
    tcPr.append(shd)


def table(caption, headers, rows, widths):
    if caption:
        c = doc.add_paragraph(style='Chu thich hinh')
        c.paragraph_format.space_after = Pt(4)
        c.paragraph_format.keep_with_next = True
        r = c.add_run(caption)
        r.italic = False
        r.bold = True
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, h in enumerate(headers):
        cell = t.rows[0].cells[i]
        cell.text = ''
        runs(cell.paragraphs[0], f'**{h}**')
        shade(cell, 'DCE9F5')
    for row in rows:
        cells = t.add_row().cells
        for i, v in enumerate(row):
            cells[i].text = ''
            runs(cells[i].paragraphs[0], v)
    for row in t.rows:
        for i, w in enumerate(widths):
            row.cells[i].width = Cm(w)
            for p in row.cells[i].paragraphs:
                p.paragraph_format.space_after = Pt(2)
                p.paragraph_format.line_spacing = 1.1
                p.paragraph_format.first_line_indent = None
                for r in p.runs:
                    r.font.size = Pt(11.5)
    t.rows[0]._tr.get_or_add_trPr().append(OxmlElement('w:tblHeader'))
    no_split(t, range(min(len(t.rows) - 1, 3)))
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def prep(name):
    """Ảnh app: cắt viền 4px của trình giả lập. Trả về đường dẫn ảnh dùng để chèn."""
    src = IMG + name + '.png'
    if not name.startswith('a'):
        return src
    out = os.path.join(TMP, name + '.png')
    im = Image.open(src)
    w, h = im.size
    im.crop((5, 5, w - 5, h - 5)).save(out)
    return out


def caption(num, text):
    FIGS.append((num, text))
    c = doc.add_paragraph(style='Chu thich hinh')
    c.add_run(f'Hình {num}. {text}')


def fig(name, num, text, width=TEXT_W, path=None):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.space_after = Pt(2)
    p.add_run().add_picture(path or prep(name), width=Cm(width))
    caption(num, text)


def fig_row(items, width):
    """Nhiều ảnh điện thoại cạnh nhau: items = [(tên, số, chú thích)]."""
    t = doc.add_table(rows=2, cols=len(items))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, (name, num, text) in enumerate(items):
        top, bot = t.rows[0].cells[i], t.rows[1].cells[i]
        p = top.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(0)
        p.add_run().add_picture(prep(name), width=Cm(width))
        FIGS.append((num, text))
        bp = bot.paragraphs[0]
        bp.style = doc.styles['Chu thich hinh']
        bp.add_run(f'Hình {num}. {text}')
    no_split(t, [0])
    doc.add_paragraph().paragraph_format.space_after = Pt(0)


def no_split(t, keep_rows):
    """Cấm tách dòng qua trang; các dòng trong keep_rows dính với dòng sau."""
    for i, row in enumerate(t.rows):
        row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
        if i in keep_rows:
            for c in row.cells:
                for p in c.paragraphs:
                    p.paragraph_format.keep_with_next = True


def page_break():
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def field(p, instr):
    r = p.add_run()
    b = OxmlElement('w:fldChar'); b.set(qn('w:fldCharType'), 'begin')
    i = OxmlElement('w:instrText'); i.set(qn('xml:space'), 'preserve'); i.text = instr
    s = OxmlElement('w:fldChar'); s.set(qn('w:fldCharType'), 'separate')
    t = OxmlElement('w:t'); t.text = 'Nhấn F9 để cập nhật'
    e = OxmlElement('w:fldChar'); e.set(qn('w:fldCharType'), 'end')
    for el in (b, i, s, t, e):
        r._r.append(el)


# ---------------- Trang bìa ----------------
def center(text, size, bold=False, before=0, after=6, italic=False, color=None):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.space_after = Pt(after)
    r = p.add_run(text)
    r.font.size = Pt(size)
    r.bold = bold
    r.italic = italic
    if color:
        r.font.color.rgb = color
    return p


center('ĐỒ ÁN TỐT NGHIỆP', 14, True, before=60)
center('TÀI LIỆU HƯỚNG DẪN SỬ DỤNG HỆ THỐNG', 20, True, before=90, color=BLUE)
center('Theo quy trình demo một lượt khám hoàn chỉnh', 14, italic=True, after=40)
center('Đề tài', 13, True, after=2)
center('XÂY DỰNG HỆ THỐNG ĐẶT LỊCH KHÁM BỆNH TRỰC TUYẾN VÀ THEO DÕI HÀNG ĐỢI THỜI GIAN THỰC CHO PHÒNG KHÁM ĐA KHOA', 14, True, after=60)
info = doc.add_table(rows=0, cols=2)
info.alignment = WD_TABLE_ALIGNMENT.CENTER
for k, v in (('Sinh viên thực hiện', 'Đỗ Thành Linh'), ('Lớp', '22CT1'), ('Giảng viên hướng dẫn', 'TS. Lâm Tùng Giang'),
             ('Phiên bản tài liệu', '1.0'), ('Ngày cập nhật', '20/10/2026')):
    c = info.add_row().cells
    c[0].text, c[1].text = k + ':', v
    c[0].width, c[1].width = Cm(6), Cm(7)
    c[1].paragraphs[0].runs[0].bold = True
page_break()

# ---------------- Mục lục ----------------
center('MỤC LỤC', 15, True, after=12)
field(doc.add_paragraph(), 'TOC \\o "1-2" \\h \\z \\u')
page_break()

# ---------------- 1. Giới thiệu ----------------
H1('1. Giới thiệu')
H2('1.1. Mục đích')
P('Tài liệu hướng dẫn sử dụng hệ thống đặt lịch khám và theo dõi hàng đợi theo một lượt khám hoàn chỉnh: bệnh nhân đặt lịch '
  'trên ứng dụng di động, được tiếp nhận tại quầy, được bác sĩ gọi khám, làm cận lâm sàng và nhận kết quả. Mỗi bước trình bày '
  'thao tác của người dùng cùng trạng thái tương ứng ở phân hệ còn lại (website hoặc ứng dụng), qua đó thể hiện cơ chế đồng bộ '
  'thời gian thực giữa hai phân hệ.')
P('Toàn bộ hình minh hoạ được chụp từ một lần chạy thật trên môi trường phát triển vào buổi chiều ngày 20/10/2026, chuyên khoa '
  'Nội tổng quát. Họ tên, chỉ số sinh hiệu và đơn thuốc là dữ liệu mẫu phục vụ demo.')
H2('1.2. Đối tượng sử dụng')
table('Bảng 1.1. Vai trò người dùng và phân hệ tương ứng',
      ['Vai trò', 'Phân hệ', 'Chức năng chính'],
      [['Bệnh nhân', 'Ứng dụng di động', 'Đặt lịch, theo dõi hàng đợi, nhận thông báo, xem kết quả'],
       ['Nhân viên tiếp nhận', 'Website — tiếp nhận', 'Check-in, in phiếu số thứ tự, tra cứu bệnh nhân'],
       ['Bác sĩ', 'Website — bác sĩ', 'Gọi số, ghi phiếu khám, chỉ định cận lâm sàng, kết luận'],
       ['Quản trị viên', 'Website — quản trị', 'Tài khoản, danh mục, lịch trực, chuyển hàng đợi, tham số']],
      [3.5, 4, 9])
H2('1.3. Hai giai đoạn hàng đợi')
P('Hệ thống tổ chức hàng đợi thành hai giai đoạn nối tiếp nhau:')
bullets(['**Hàng đợi 1 — theo lịch đặt.** Khi đặt lịch, bệnh nhân nhận ngay số đặt lịch và giờ dự kiến; trên ứng dụng có thể theo '
         'dõi số người phía trước và thời điểm ước tính được gọi.',
         '**Hàng đợi 2 — tại phòng khám.** Khi check-in, hệ thống phân bác sĩ và giữ nguyên số đặt lịch. Bệnh nhân có mặt trước giờ '
         'dự kiến cộng thời gian cho phép đến trễ (mặc định 15 phút) được giữ chỗ theo giờ dự kiến; người đến muộn hơn được xếp '
         'theo giờ có mặt.'])

# ---------------- 2. Chuẩn bị ----------------
H1('2. Chuẩn bị môi trường demo')
H2('2.1. Thành phần cần chạy')
table('Bảng 2.1. Các thành phần của hệ thống',
      ['Thành phần', 'Cách chạy', 'Địa chỉ'],
      [['Web API (ASP.NET Core 9)', '`dotnet run` trong `backend/src/Clinic.Api`', 'http://localhost:5088'],
       ['Website nghiệp vụ (React, Vite)', '`npm run dev` trong `web/`', 'http://localhost:5173'],
       ['Ứng dụng bệnh nhân (Flutter)', '`flutter run` trên điện thoại Android hoặc trình giả lập', '—'],
       ['Cơ sở dữ liệu', 'SQL Server; dữ liệu mẫu tự sinh khi bật `SeedDemoData`', '—']],
      [4.5, 7.5, 4.5])
P('Check-in chỉ mở trong khung giờ của buổi khám (sáng 07:30–11:30, chiều 13:30–17:00). Khi demo ngoài giờ, có thể chạy API '
  'với biến môi trường `Clinic__DemoNow` để giả lập thời điểm; khi đó nên chỉnh đồng hồ thiết bị về cùng ngày vì ứng dụng và '
  'website dùng ngày của thiết bị để xác định "hôm nay".')
H2('2.2. Tài khoản mẫu')
table('Bảng 2.2. Tài khoản dùng trong tài liệu',
      ['Vai trò', 'Số điện thoại', 'Mật khẩu', 'Ghi chú'],
      [['Bệnh nhân', '0923 456 789', '123456', 'Lê Thị Kim'],
       ['Tiếp nhận', '0901 111 222', 'clinic@2026', 'Nguyễn Thị Hoa'],
       ['Bác sĩ', '0902 222 111', 'clinic@2026', 'BS01 Nguyễn Văn An, Nội tổng quát'],
       ['Quản trị', '0900 000 001', 'clinic@2026', 'Quản Trị Viên']],
      [3, 3.5, 3, 7])
P('Các tài khoản trên chỉ tồn tại trong dữ liệu mẫu của môi trường phát triển. Website có sẵn các nút đăng nhập nhanh '
  '"Tiếp nhận", "Bác sĩ BS01", "Quản trị" (chỉ hiện ở môi trường phát triển); phiên đăng nhập lưu theo từng tab nên có thể mở '
  'song song tab tiếp nhận và tab bác sĩ trên cùng trình duyệt.')
fig('w01-dang-nhap', '2.1', 'Màn hình đăng nhập website nghiệp vụ')
fig('a01-dang-nhap', '2.2', 'Màn hình đăng nhập ứng dụng bệnh nhân', width=5.5)

# ---------------- 3. Tổng quan ----------------
H1('3. Tổng quan quy trình')
P('Hình 3.1 mô tả quy trình demo dưới dạng sơ đồ hoạt động theo ba làn: bệnh nhân (ứng dụng), tiếp nhận (website) và bác sĩ '
  '(website). Bảng 3.1 tóm tắt trạng thái của lịch hẹn và lượt khám sau mỗi bước.')
fig(None, '3.1', 'Sơ đồ hoạt động của quy trình demo', width=14, path=DIAG + 'act-01-demo-flow.png')
table('Bảng 3.1. Các bước của quy trình và trạng thái tương ứng',
      ['Bước', 'Người thực hiện', 'Thao tác', 'Trạng thái'],
      [['1', 'Bệnh nhân', 'Đặt lịch trên ứng dụng', 'Lịch hẹn: Đã đặt'],
       ['2', 'Tiếp nhận', 'Check-in', 'Lịch hẹn: Đã check-in; lượt khám: Đang chờ'],
       ['3', 'Bác sĩ', 'Gọi số, xác nhận có mặt', 'Đã gọi → Đang khám'],
       ['4', 'Bác sĩ, bệnh nhân', 'Chỉ định CLS, bệnh nhân quay lại', 'Chờ CLS → Đang chờ (đã có KQ CLS)'],
       ['5', 'Bác sĩ', 'Kết luận, hoàn tất', 'Hoàn tất (phiếu khám bị khoá)'],
       ['6', 'Bệnh nhân', 'Xem kết quả, lịch sử khám', '—']],
      [1.3, 3.5, 5.5, 6.2])

# ---------------- 4. Đặt lịch ----------------
H1('4. Bước 1 — Bệnh nhân đặt lịch trên ứng dụng')
H2('4.1. Trang chủ và các bước đặt lịch')
P('Sau khi đăng nhập, trang chủ hiển thị lịch hẹn sắp tới (nếu có), nút **Đặt lịch khám**, danh sách chuyên khoa và tóm tắt quy '
  'trình khám; biểu tượng chuông cho biết số thông báo chưa đọc. Việc đặt lịch gồm ba bước:')
bullets(['**Chọn chuyên khoa** — bấm "Đặt lịch khám" hoặc bấm trực tiếp vào chuyên khoa ở trang chủ; có ô tìm kiếm.',
         '**Chọn ngày và buổi** — ứng dụng hiển thị 14 ngày tới; mỗi buổi ở một trong các trạng thái "Còn N chỗ", "Hết chỗ", '
         '"Đã qua", "Không có lịch trực". Chỉ buổi còn chỗ mới chọn được.',
         '**Xác nhận** — kiểm tra lại chuyên khoa, ngày, buổi rồi bấm **Xác nhận đặt lịch**.'], marker='1')
fig_row([('a02-trang-chu', '4.1', 'Trang chủ'), ('a03-chon-chuyen-khoa', '4.2', 'Bước 1 — chọn chuyên khoa')], 5.6)
fig_row([('a04-chon-ngay-buoi', '4.3', 'Bước 2 — chọn ngày và buổi'), ('a05-xac-nhan', '4.4', 'Bước 3 — xác nhận')], 5.6)
P('Máy chủ kiểm tra lại toàn bộ điều kiện trong một giao dịch: buổi còn chỗ, có bác sĩ trực, bệnh nhân chưa có lịch hẹn khác '
  'cùng chuyên khoa chưa check-in. Nếu vi phạm, ứng dụng báo lý do cụ thể và đưa người dùng về bước 2 với dữ liệu mới nhất.')
H2('4.2. Kết quả đặt lịch')
P('Màn hình "Đặt lịch thành công" (Hình 4.5) hiển thị **số của bạn** (số đặt lịch, giữ nguyên đến khi khám), **giờ dự kiến**, '
  'hạn **check-in để giữ chỗ theo số** (giờ dự kiến cộng 15 phút), **mã QR** và mã lịch hẹn để xuất trình tại quầy.')
P('Giờ dự kiến được tính bằng giờ bắt đầu buổi cộng (số đặt lịch − 1) ÷ số bác sĩ trực × thời gian khám trung bình (mặc định '
  '10 phút). Khi đặt lúc buổi khám đang diễn ra, giờ dự kiến không sớm hơn thời điểm đặt; trong ví dụ, lịch được đặt lúc 16:39 '
  'nên giờ dự kiến là 16:40.')
fig_row([('a06-dat-lich-thanh-cong', '4.5', 'Đặt lịch thành công'), ('a07-trang-chu-hang-doi-1', '4.6', 'Thẻ "Hàng đợi hôm nay"')], 5.6)
H2('4.3. Theo dõi hàng đợi 1')
P('Vào ngày khám, trang chủ có thẻ **Hàng đợi hôm nay** (Hình 4.6) gồm: số của bạn, số người phía trước chưa khám xong, số '
  'chuyên khoa đang gọi, giờ dự kiến, hạn có mặt và thời điểm **ước tính được gọi**. Thẻ được cập nhật thời gian thực mỗi khi có '
  'người check-in, huỷ lịch hoặc được gọi; người chưa đến không làm chậm hàng đợi. Tab **Lịch hẹn** (Hình 4.7) cho phép mở mã QR '
  'hoặc huỷ lịch trước khi check-in.')
fig('a08-lich-hen', '4.7', 'Danh sách lịch hẹn', width=5.6)

# ---------------- 5. Check-in ----------------
H1('5. Bước 2 — Tiếp nhận check-in trên website')
H2('5.1. Màn hình Check-in & cấp số')
P('Trang **Check-in & cấp số** liệt kê các lịch hẹn chưa check-in của buổi hiện tại, sắp theo chuyên khoa và số đặt lịch, kèm '
  'cột giờ dự kiến. Nhân viên tiếp nhận có thể quét mã QR bằng máy quét (ô "Quét QR hoặc nhập mã lịch hẹn", phím tắt F2) hoặc '
  'bằng camera (F4), gõ mã lịch hẹn rồi nhấn Enter, hoặc bấm nút **Check-in** trên dòng tương ứng.')
fig('w02-checkin', '5.1', 'Danh sách lịch hẹn chờ check-in')
H2('5.2. Kết quả check-in và phiếu số thứ tự')
P('Khi check-in, hệ thống thực hiện các xử lý sau:')
bullets(['phân bác sĩ có ít người chờ nhất trong chuyên khoa; nếu bằng nhau thì chọn bác sĩ có mã nhỏ nhất;',
         'giữ nguyên số đặt lịch làm số thứ tự;',
         'xác định thứ tự ưu tiên: đến đúng hạn thì giữ chỗ theo giờ dự kiến, đến trễ thì xếp theo giờ có mặt và gắn nhãn "ĐẾN TRỄ";',
         'hiển thị phiếu số thứ tự để in (Ctrl+P) gồm chuyên khoa, số, bác sĩ, thông tin bệnh nhân, giờ dự kiến và giờ check-in.'], marker='1')
fig('w03-checkin-xong', '5.2', 'Check-in thành công — số 01, phân cho BS. Nguyễn Văn An, giữ chỗ theo giờ dự kiến 16:40')
H2('5.3. Trạng thái trên ứng dụng')
P('Ngay sau khi check-in, tab **Hành trình** của bệnh nhân chuyển sang trạng thái "Đang chờ", hiển thị số của bạn, số người phía '
  'trước và thanh tiến độ. Khi số người phía trước chạm ngưỡng "sắp đến lượt" (mặc định 2 người), bệnh nhân nhận thông báo '
  '"Sắp đến lượt khám của bạn".')
fig('a09-hanh-trinh-cho-kham', '5.3', 'Hành trình khám — đang chờ', width=5.6)

# ---------------- 6. Gọi số và khám ----------------
H1('6. Bước 3 — Bác sĩ gọi số và khám')
H2('6.1. Hàng đợi của bác sĩ')
P('Trang **Hàng đợi** gồm ba tab: "Chờ khám", "Đang làm CLS", "Đã xử lý". Danh sách chờ được sắp theo thứ tự ưu tiên, kèm các '
  'cột giờ dự kiến, giờ có mặt, thời gian đã chờ và ghi chú (đến trễ, đã có kết quả CLS, đã báo sắp đến lượt). Thanh trên cùng '
  'cho biết người tiếp theo.')
fig('w04-hang-doi-bac-si', '6.1', 'Hàng đợi của BS. Nguyễn Văn An — tiếp theo: số 01 Lê Thị Kim')
H2('6.2. Gọi số và xác nhận có mặt')
P('Bác sĩ bấm **Gọi số tiếp theo** (phím F9); bệnh nhân lập tức nhận thông báo "Đến lượt bạn, mời vào phòng khám" trên ứng dụng. '
  'Khi bệnh nhân vào phòng, bác sĩ bấm **Có mặt — vào khám** để mở phiếu khám. Nếu bệnh nhân không đến, bác sĩ bấm **Vắng mặt**: '
  'lượt khám được đưa xuống cuối hàng; vắng quá số lần cho phép (mặc định 2 lần) thì bị bỏ lượt.')
fig('w05-goi-so', '6.2', 'Đã gọi số 01, chờ bệnh nhân vào phòng')
fig('a10-den-luot', '6.3', 'Ứng dụng nhận thông báo "Đến lượt bạn"', width=5.6)
H2('6.3. Phiếu khám')
P('Phiếu khám gồm sáu phần, có mục lục bên trái và hồ sơ bệnh nhân bên phải (dị ứng, nhóm máu, lượt khám trước):')
bullets(['**Sinh hiệu** — mạch, nhiệt độ, huyết áp, nhịp thở, SpO₂, cân nặng, chiều cao; BMI tự tính, chỉ số bất thường hiển thị màu đỏ;',
         '**Triệu chứng và chẩn đoán sơ bộ**;',
         '**Cận lâm sàng** — chỉ định dịch vụ và đính kèm file kết quả;',
         '**Kết luận / chẩn đoán xác định** — bắt buộc để hoàn tất;',
         '**Đơn thuốc và lời dặn**;',
         '**Hẹn tái khám** — tuỳ chọn.'], marker='1')
P('Phiếu tự lưu nháp sau 4 giây kể từ lần gõ cuối; có thể lưu ngay bằng Ctrl+S.')
fig('w07-sinh-hieu-trieu-chung', '6.4', 'Phiếu khám — sinh hiệu, triệu chứng và chẩn đoán sơ bộ')

# ---------------- 7. CLS ----------------
H1('7. Bước 4 — Chỉ định và quay lại từ cận lâm sàng')
H2('7.1. Chỉ định cận lâm sàng')
P('Ở phần Cận lâm sàng, bác sĩ bấm **Thêm chỉ định**, tìm theo tên hoặc mã dịch vụ, đánh dấu các dịch vụ cần làm rồi bấm **Thêm '
  'vào phiếu**; có thể ghi yêu cầu cụ thể cho từng dịch vụ. Bấm **Gửi chỉ định CLS** và xác nhận: bệnh nhân rời hàng đợi để đi làm '
  'cận lâm sàng, nội dung khám đã nhập được giữ lại và bác sĩ có thể gọi người tiếp theo ngay.')
fig('w08-chi-dinh-cls', '7.1', 'Chọn dịch vụ cận lâm sàng')
fig('w09-xac-nhan-gui-cls', '7.2', 'Xác nhận gửi chỉ định')
P('Sau khi gửi, lượt khám chuyển sang tab "Đang làm CLS" (Hình 7.3). Trên ứng dụng, bệnh nhân nhận thông báo kèm danh sách dịch '
  'vụ và nơi thực hiện (phòng, tầng) (Hình 7.4).')
fig('w10-sau-gui-cls', '7.3', 'Hàng đợi bác sĩ — một lượt đang làm cận lâm sàng')
H2('7.2. Bệnh nhân quay lại hàng đợi')
P('Làm xong cận lâm sàng, bệnh nhân bấm **Tôi đã có kết quả, quay lại hàng đợi** và xác nhận. Lượt khám được xếp vào cuối hàng '
  'đợi của đúng bác sĩ đã chỉ định, tính thứ tự từ lúc bấm. Trường hợp bệnh nhân không dùng được ứng dụng, quầy tiếp đón hoặc bác '
  'sĩ có thể thao tác thay.')
fig_row([('a11-cls-chi-dan', '7.4', 'Chỉ dẫn nơi làm CLS'), ('a12-cls-quay-lai', '7.5', 'Nút quay lại hàng đợi')], 5.6)
fig_row([('a13-xac-nhan-quay-lai', '7.6', 'Xác nhận quay lại'), ('a14-cho-kham-lai', '7.7', 'Đã quay lại, sắp đến lượt')], 5.6)
fig('w11-hang-doi-sau-cls', '7.8', 'Số 01 trở lại hàng đợi với ghi chú "Đã có KQ CLS"')

# ---------------- 8. Hoàn tất ----------------
H1('8. Bước 5 — Kết luận và hoàn tất lượt khám')
H2('8.1. Khám lần hai và đính kèm kết quả')
P('Bác sĩ gọi lại và xác nhận có mặt như ở mục 6.2. Phiếu khám mở lại với băng thông báo "Khám lần 2 — đã có kết quả CLS". Bác sĩ '
  'kéo thả hoặc chọn file kết quả (PDF, JPG, PNG; tối đa 10 MB mỗi file) vào phần File kết quả.')
fig('w13-dinh-kem-ket-qua', '8.1', 'Phần cận lâm sàng — chỉ định đã gửi và file kết quả đã đính kèm')
H2('8.2. Kết luận, đơn thuốc và hẹn tái khám')
P('Bác sĩ nhập kết luận (bắt buộc), đơn thuốc (mỗi thuốc một dòng: tên — hàm lượng — số lượng — cách dùng), lời dặn và ngày tái '
  'khám nếu cần.')
fig('w12-ket-luan-don-thuoc', '8.2', 'Kết luận, đơn thuốc, lời dặn và hẹn tái khám')
H2('8.3. Hoàn tất lượt khám')
P('Bác sĩ bấm **Hoàn tất lượt khám** và xác nhận. Sau khi hoàn tất, phiếu khám bị khoá (chỉ đọc, có nút in phiếu khám); bác sĩ vẫn '
  'có thể đính kèm bổ sung file cận lâm sàng trong thời hạn cấu hình (mặc định 7 ngày) qua trang **Bổ sung kết quả CLS**.')
fig('w14-xac-nhan-hoan-tat', '8.3', 'Xác nhận hoàn tất lượt khám')
fig('w19-phieu-kham-da-khoa', '8.4', 'Phiếu khám sau khi hoàn tất (chỉ đọc)')
fig('w16-da-xu-ly', '8.5', 'Tab "Đã xử lý" của bác sĩ')
fig('w17-bo-sung-cls', '8.6', 'Trang bổ sung kết quả cận lâm sàng')
H2('8.4. Tra cứu bệnh nhân')
P('Trang **Bệnh nhân** (dùng chung cho tiếp nhận, bác sĩ và quản trị) cho phép tìm theo tên, số điện thoại hoặc mã bệnh nhân '
  '(phím tắt /), xem hồ sơ hành chính, người liên hệ khẩn cấp, tiền sử và lịch sử khám.')
fig('w18-tim-benh-nhan', '8.7', 'Tìm kiếm bệnh nhân')
fig('w20-ho-so-benh-nhan', '8.8', 'Hồ sơ bệnh nhân')

# ---------------- 9. Xem kết quả ----------------
H1('9. Bước 6 — Bệnh nhân xem kết quả')
P('Ngay khi bác sĩ hoàn tất, ứng dụng nhận thông báo "Lượt khám đã hoàn tất"; tab Hành trình hiển thị "Khám xong" cùng nút '
  '**Xem kết quả & đơn thuốc**. Màn hình kết quả gồm thông tin bác sĩ, sinh hiệu, triệu chứng, chẩn đoán và kết luận, lời dặn, '
  'đơn thuốc (có nút sao chép), danh sách cận lâm sàng kèm file kết quả và lịch hẹn tái khám (có nút **Đặt lịch tái khám** điền '
  'sẵn chuyên khoa).')
fig_row([('a15-hoan-tat', '9.1', 'Khám xong'), ('a16-ket-qua-1', '9.2', 'Kết quả — sinh hiệu, kết luận')], 5.6)
fig_row([('a17-ket-qua-2', '9.3', 'Đơn thuốc, CLS, tái khám'), ('a18-xem-file-cls', '9.4', 'Xem file kết quả CLS')], 5.6)
P('Kết quả được lưu trong **Lịch sử khám** (lọc theo chuyên khoa); các thông báo của lượt khám được lưu trong mục **Thông báo**, có '
  'thể lọc "Chưa đọc" hoặc đánh dấu "Đọc hết".')
fig_row([('a19-lich-su-kham', '9.5', 'Lịch sử khám'), ('a20-thong-bao', '9.6', 'Thông báo')], 5.6)
P('Ghi chú: Hình 9.5 và 9.6 có một lượt khám Da liễu ngày 22/10/2026; đây là dữ liệu của kịch bản kiểm thử hàng đợi hai giai '
  'đoạn (CP11) tạo trước đó bằng thời gian giả lập, không thuộc quy trình demo.')
fig('a21-tai-khoan', '9.7', 'Trang tài khoản của bệnh nhân', width=5.6)

# ---------------- 10. Quản trị ----------------
H1('10. Các chức năng quản trị')
P('Quản trị viên đăng nhập website để cấu hình các dữ liệu nền mà quy trình trên sử dụng (Bảng 10.1).')
table('Bảng 10.1. Các trang quản trị',
      ['Trang', 'Chức năng'],
      [['Tài khoản nhân viên', 'Tạo, sửa, khoá tài khoản tiếp nhận và bác sĩ'],
       ['Chuyên khoa', 'Danh mục chuyên khoa hiển thị trên ứng dụng'],
       ['Bác sĩ', 'Hồ sơ bác sĩ, gắn tài khoản và chuyên khoa'],
       ['Dịch vụ CLS', 'Danh mục dịch vụ cận lâm sàng và nơi thực hiện'],
       ['Lịch trực & ngưỡng đặt lịch', 'Bác sĩ trực từng buổi và số lịch tối đa mỗi buổi'],
       ['Chuyển hàng đợi', 'Đánh dấu bác sĩ nghỉ đột xuất, chuyển các lượt đang chờ sang bác sĩ khác; bệnh nhân giữ nguyên số'],
       ['Tham số hệ thống', 'Ngưỡng sắp đến lượt, số lần vắng, thời gian khám trung bình, thời gian cho phép đến trễ, thời hạn đính kèm CLS, dung lượng file']],
      [5, 11.5])
for name, num, text in (('w-admin-accounts', '10.1', 'Quản lý tài khoản nhân viên'), ('w-admin-specialties', '10.2', 'Danh mục chuyên khoa'),
                        ('w-admin-doctors', '10.3', 'Danh mục bác sĩ'), ('w-admin-cls-services', '10.4', 'Danh mục dịch vụ cận lâm sàng'),
                        ('w-admin-shifts', '10.5', 'Lịch trực và ngưỡng đặt lịch'), ('w-admin-transfer', '10.6', 'Chuyển hàng đợi khi bác sĩ nghỉ'),
                        ('w-admin-config', '10.7', 'Tham số hệ thống')):
    fig(name, num, text)

# ---------------- 11. Ngoại lệ ----------------
H1('11. Tình huống ngoại lệ thường gặp')
table('Bảng 11.1. Tình huống ngoại lệ và cách hệ thống xử lý',
      ['Tình huống', 'Cách xử lý'],
      [['Đặt lịch khi buổi đã đầy', 'Báo hết chỗ; ứng dụng quay về bước chọn buổi với dữ liệu mới'],
       ['Đã có lịch chưa check-in cùng chuyên khoa', 'Báo trùng lịch; cần huỷ lịch cũ trước khi đặt lịch mới'],
       ['Đến quá giờ giữ chỗ', 'Vẫn check-in được trong buổi, gắn nhãn "ĐẾN TRỄ", xếp sau những người đã có mặt'],
       ['Check-in ngoài khung giờ buổi khám', 'Không cho check-in'],
       ['Bệnh nhân không có mặt khi được gọi', 'Bác sĩ đánh dấu vắng mặt, lượt khám xuống cuối hàng; vắng 2 lần bị bỏ lượt'],
       ['Bác sĩ nghỉ đột xuất', 'Quản trị viên chuyển hàng đợi; bệnh nhân nhận thông báo, giữ nguyên số và thứ tự ưu tiên'],
       ['Mất kết nối mạng', 'Ứng dụng và website tự kết nối lại và tải lại trạng thái; thông báo đẩy vẫn đến khi ứng dụng chạy nền'],
       ['Thông báo bị tắt trên điện thoại', 'Trang chủ hiện dải cảnh báo kèm nút "Bật lại" mở Cài đặt thông báo; bật xong quay lại thì dải tự ẩn']],
      [6, 10.5])

# ---------------- Phụ lục ----------------
page_break()
H1('Phụ lục. Danh mục hình')
for num, text in FIGS:
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(1)
    p.paragraph_format.line_spacing = 1.15
    runs(p, f'Hình {num}. {text}')

# số trang ở chân trang
fp = sec.footer.paragraphs[0]
fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
field(fp, 'PAGE')

doc.save(OUT)
print('saved', OUT, len(FIGS), 'hình')
