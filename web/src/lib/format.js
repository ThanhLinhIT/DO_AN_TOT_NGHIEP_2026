// Nhãn tiếng Việt cho enum backend + định dạng ngày giờ.
import { serverNow, sessionWindow } from './serverClock.js';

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
  ClsTech: 'Kỹ thuật viên CLS',
  Patient: 'Bệnh nhân',
};

/** Trạng thái từng chỉ định cận lâm sàng (KTV thực hiện). */
export const CLS_ORDER_STATUS = {
  Pending: { label: 'Chờ thực hiện', variant: 'gray' },
  InProgress: { label: 'Đang thực hiện', variant: 'yellow' },
  Done: { label: 'Đã có kết quả', variant: 'green' },
  NotPerformed: { label: 'Không thực hiện', variant: 'red' },
};

export const SESSION_LABEL = { Morning: 'Sáng', Afternoon: 'Chiều' };
/** Khung giờ buổi theo cấu hình máy chủ, ví dụ "07:30 – 11:30". */
export const SESSION_TIME = {
  get Morning() { const w = sessionWindow('Morning'); return `${w.start} – ${w.end}`; },
  get Afternoon() { const w = sessionWindow('Afternoon'); return `${w.start} – ${w.end}`; },
};
export const GENDER_LABEL = { Male: 'Nam', Female: 'Nữ', Other: 'Khác' };

/** Đối tượng được ưu tiên khám theo Luật Khám bệnh, chữa bệnh (cấp cứu xử lý ngoài hệ thống hàng đợi). */
export const PRIORITY_REASONS = [
  'Trẻ em dưới 6 tuổi',
  'Người từ đủ 75 tuổi trở lên',
  'Người khuyết tật nặng, đặc biệt nặng',
  'Phụ nữ có thai',
  'Người có công với cách mạng',
];

/** Gợi ý ưu tiên theo tuổi (lễ tân vẫn phải bấm xác nhận). */
export function priorityByAge(age) {
  if (age == null) return null;
  if (age < 6) return PRIORITY_REASONS[0];
  if (age >= 75) return PRIORITY_REASONS[1];
  return null;
}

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
export function fmtLongDate(d = serverNow()) {
  return `${DOW[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}
export function fmtSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** Buổi hiện tại (hoặc buổi gần nhất) theo giờ máy chủ — giá trị mặc định cho bộ lọc buổi. */
export function currentSessionGuess(d = serverNow()) {
  const s = sessionNow(d);
  if (s.open) return s.session;
  return minutesOfDay(d) < toMinutes(sessionWindow('Afternoon').start) ? 'Morning' : 'Afternoon';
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
export function fmtWait(s, now = serverNow()) {
  const d = parseLocal(s);
  if (!d) return '';
  const m = Math.max(0, Math.floor((now - d) / 60000));
  if (m < 1) return 'vừa xong';
  if (m < 60) return `${m} phút`;
  return `${Math.floor(m / 60)} giờ ${m % 60 ? `${m % 60} phút` : ''}`.trim();
}
export function minutesSince(s, now = serverNow()) {
  const d = parseLocal(s);
  return d ? Math.max(0, Math.floor((now - d) / 60000)) : 0;
}

const toMinutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const minutesOfDay = (d) => d.getHours() * 60 + d.getMinutes();

/** Buổi khám theo giờ máy chủ và khung buổi cấu hình: { session, open }. */
export function sessionNow(d = serverNow()) {
  const t = minutesOfDay(d);
  for (const s of ['Morning', 'Afternoon']) {
    const w = sessionWindow(s);
    if (t >= toMinutes(w.start) && t < toMinutes(w.end)) return { session: s, open: true };
  }
  return { session: t < 12 * 60 ? 'Morning' : 'Afternoon', open: false };
}
