// Đồng hồ theo máy chủ: "đã qua giờ hẹn", "đã chờ bao lâu", buổi hiện tại phải khớp quy tắc check-in / gọi số ở backend
// (giờ máy chủ có thể là Clinic:DemoNow khi demo, khung buổi đọc từ cấu hình Clinic:Sessions) chứ không theo giờ máy trạm.
import { api } from './api.js';

const state = {
  offset: 0, // giờ máy chủ − giờ máy trạm (ms)
  sessions: { Morning: { start: '07:30', end: '11:30' }, Afternoon: { start: '13:30', end: '17:00' } },
  clinicName: 'Phòng khám đa khoa',
};
const listeners = new Set();

/** Giờ hiện tại theo máy chủ. */
export function serverNow() {
  return new Date(Date.now() + state.offset);
}

/** Khung giờ buổi theo cấu hình máy chủ: { start: '07:30', end: '11:30' }. */
export function sessionWindow(session) {
  return state.sessions[session];
}

export function clinicName() {
  return state.clinicName;
}

/** Đăng ký nhận thông báo khi đồng bộ xong (để vẽ lại). Trả hàm hủy. */
export function onServerClock(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Lấy giờ máy chủ + khung buổi. Lỗi thì giữ giá trị cũ (mặc định = giờ máy trạm). */
export async function syncServerClock() {
  const sentAt = Date.now();
  const c = await api.get('/system/clock');
  // Bù nửa thời gian đi-về của yêu cầu
  const [d, t] = c.now.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm, ss] = t.split(':').map((x) => parseFloat(x) || 0);
  const server = new Date(y, m - 1, day, hh, mm, Math.floor(ss), Math.round((ss % 1) * 1000));
  state.offset = server - (sentAt + (Date.now() - sentAt) / 2);
  for (const w of c.sessions) state.sessions[w.session] = { start: w.start, end: w.end };
  if (c.clinicName) state.clinicName = c.clinicName;
  listeners.forEach((fn) => fn());
  return c;
}
