// Nhãn tiếng Việt cho enum backend + định dạng ngày giờ.

/** Trạng thái lịch hẹn (PRD 5.1). */
export const APPT_STATUS = {
  Booked: { label: 'Đã đặt lịch', variant: 'blue' },
  CheckedIn: { label: 'Đã check-in', variant: 'cyan' },
  Cancelled: { label: 'Đã hủy', variant: 'red' },
  Expired: { label: 'Hết hạn chưa đến', variant: 'gray' },
};

/** Trạng thái lượt khám (PRD 5.1 + luồng CLS). */
export const VISIT_STATUS = {
  Waiting: { label: 'Đang chờ', variant: 'blue' },
  Called: { label: 'Đã gọi', variant: 'yellow' },
  Examining: { label: 'Đang khám', variant: 'cyan' },
  WaitingCls: { label: 'Chờ kết quả CLS', variant: 'orange', icon: 'cls' },
  Done: { label: 'Hoàn tất', variant: 'green' },
  Skipped: { label: 'Bỏ lượt', variant: 'red' },
};

export const ROLE_LABEL = {
  Admin: 'Quản trị viên',
  Reception: 'Nhân viên tiếp nhận',
  Doctor: 'Bác sĩ',
  Patient: 'Bệnh nhân',
};

export const SESSION_LABEL = { Morning: 'Sáng', Afternoon: 'Chiều' };
export const SESSION_TIME = { Morning: '07:30 – 11:30', Afternoon: '13:30 – 17:00' };
export const GENDER_LABEL = { Male: 'Nam', Female: 'Nữ', Other: 'Khác' };

const DOW = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const DOW_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const pad = (n) => String(n).padStart(2, '0');

/** Chuỗi "2026-09-22" hoặc "2026-09-22T09:15:00" → Date theo giờ địa phương (không lệch múi giờ). */
export function parseLocal(s) {
  if (!s) return null;
  if (s instanceof Date) return s;
  const [d, t = '00:00:00'] = s.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm, ss] = t.split(':').map((x) => parseInt(x, 10) || 0);
  return new Date(y, m - 1, day, hh, mm, ss);
}

/** Date → "2026-09-22" (DateOnly của backend). */
export function toDateOnly(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fmtDate(s) {
  const d = parseLocal(s);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : '—';
}
export function fmtTime(s) {
  const d = parseLocal(s);
  return d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '—';
}
export function fmtDateTime(s) {
  return s ? `${fmtTime(s)} ${fmtDate(s)}` : '—';
}
export function fmtDow(s, short) {
  const d = parseLocal(s);
  return d ? (short ? DOW_SHORT : DOW)[d.getDay()] : '';
}
export function fmtLongDate(d = new Date()) {
  return `${DOW[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}
export function fmtSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** Buổi hiện tại theo giờ máy (chỉ để hiển thị; backend là nguồn chuẩn). */
export function currentSessionGuess(d = new Date()) {
  return d.getHours() < 12 ? 'Morning' : 'Afternoon';
}

/** Số thứ tự 2 chữ số: 7 → "07". */
export function queueNo(n) {
  return pad(n);
}

/** "34 tuổi · Nữ" — bỏ phần chưa có dữ liệu. */
export function ageGender(age, gender) {
  return [age != null && `${age} tuổi`, gender && GENDER_LABEL[gender]].filter(Boolean).join(' · ');
}

/** "0901234567" → "0901 234 567". */
export function fmtPhone(p) {
  if (!p) return '';
  const d = String(p).replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : p;
}

/** Số phút từ thời điểm s đến now → "5 phút", "1 giờ 12 phút". */
export function fmtWait(s, now = new Date()) {
  const d = parseLocal(s);
  if (!d) return '';
  const m = Math.max(0, Math.floor((now - d) / 60000));
  if (m < 1) return 'vừa xong';
  if (m < 60) return `${m} phút`;
  return `${Math.floor(m / 60)} giờ ${m % 60 ? `${m % 60} phút` : ''}`.trim();
}
export function minutesSince(s, now = new Date()) {
  const d = parseLocal(s);
  return d ? Math.max(0, Math.floor((now - d) / 60000)) : 0;
}

/** Buổi khám theo giờ máy: { session, open } — chỉ để hiển thị trên thanh trên cùng. */
export function sessionNow(d = new Date()) {
  const t = d.getHours() * 60 + d.getMinutes();
  if (t >= 7 * 60 + 30 && t < 11 * 60 + 30) return { session: 'Morning', open: true };
  if (t >= 13 * 60 + 30 && t < 17 * 60) return { session: 'Afternoon', open: true };
  return { session: t < 12 * 60 ? 'Morning' : 'Afternoon', open: false };
}
