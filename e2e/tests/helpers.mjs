// Tiện ích dùng chung cho các kịch bản E2E: tài khoản mẫu, đăng nhập web nghiệp vụ, gọi API trực tiếp.
import { expect } from '@playwright/test';
import { API_PORT, APP_PORT, WEB_PORT } from '../scripts/env.mjs';

export const API = `http://localhost:${API_PORT}/api`;
export const WEB = `http://localhost:${WEB_PORT}`;
export const APP = `http://localhost:${APP_PORT}`;

/** Tài khoản nạp sẵn (DbSeeder). Nhân viên dùng chung mật khẩu clinic@2026, người bệnh 123456. */
export const STAFF_PASSWORD = 'clinic@2026';
export const PATIENT_PASSWORD = '123456';
export const ACCOUNTS = {
  reception: '0901111222',
  admin: '0900000001',
  labTech: '0903333111',     // KTV phòng Xét nghiệm
  imagingTech: '0903333222', // KTV phòng Chẩn đoán hình ảnh
};
export const DOCTOR_PHONE = {
  BS01: '0902222111', BS02: '0902222222', BS03: '0902222333', BS04: '0902222444', BS05: '0902222555',
  BS06: '0902222666', BS08: '0902222888', BS10: '0902223000', // BS07 Vũ Thị Thoa chưa có tài khoản đăng nhập
};

/** Mở một tab web nghiệp vụ trong ngữ cảnh trình duyệt riêng (mỗi vai trò một phiên đăng nhập). */
export async function staffPage(browser, phone) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${WEB}/login`);
  await page.getByPlaceholder('0901 234 567').fill(phone);
  await page.getByPlaceholder('Nhập mật khẩu').fill(STAFF_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
  return page;
}

/** Gọi API trực tiếp (kiểm tra quy tắc nghiệp vụ, phân quyền). Trả { status, body }. */
export async function api(request, method, path, { token, data } = {}) {
  const res = await request.fetch(`${API}${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    data,
  });
  const text = await res.text();
  return { status: res.status(), body: text ? JSON.parse(text) : null };
}

/**
 * Token đăng nhập của một tài khoản. API giới hạn số lần đăng nhập (chống dò mật khẩu, trả 429),
 * nên mỗi tài khoản chỉ đăng nhập một lần trong lượt chạy rồi dùng lại token.
 */
const tokens = new Map();
export async function login(request, phone, password = STAFF_PASSWORD) {
  if (!tokens.has(phone)) {
    const { status, body } = await api(request, 'POST', '/auth/login', { data: { phone, password } });
    expect(status, `đăng nhập ${phone}`).toBe(200);
    tokens.set(phone, body.token);
  }
  return tokens.get(phone);
}
