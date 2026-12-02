// Cấu hình chung cho môi trường E2E: cổng riêng, CSDL riêng, giờ hệ thống cố định.
export const API_PORT = 5099;
export const WEB_PORT = 5174;
export const APP_PORT = 8099;
export const SQL_SERVER = process.env.E2E_SQL_SERVER || String.raw`localhost\SQLEXPRESS01`;
export const DB_NAME = 'ClinicQueue_E2E';

// Ngày khám: hôm nay, nếu là Chủ nhật thì lấy thứ Hai (phòng khám nghỉ Chủ nhật). Giờ 07:45, buổi sáng đã mở quầy.
export function demoNow() {
  const d = new Date();
  if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T07:45:00`;
}
