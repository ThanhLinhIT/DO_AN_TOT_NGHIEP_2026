// Kịch bản 6 — người bệnh tự quản lý lịch hẹn trên app: đặt lịch, mở chi tiết (mã QR), hủy lịch trước khi check-in.
import { test, expect } from '@playwright/test';
import { ACCOUNTS, PATIENT_PASSWORD, api, login } from './helpers.mjs';
import { PatientApp } from './app.mjs';

test('người bệnh đặt rồi tự hủy lịch hẹn trên app; lịch nằm ở mục Đã hủy, mã QR hết hiệu lực', async ({ browser, request }) => {
  const app = await PatientApp.open(browser, '0990123456');
  const code = await app.bookMorning('Tai Mũi Họng');

  await app.tap('Lịch hẹn');
  await app.tap('Chi tiết');
  await expect(app.screen).toContainText(code);
  await app.tap('Hủy lịch hẹn');
  await app.tap('Xác nhận hủy');
  await app.tap('Đã hủy');
  await expect(app.screen).toContainText('Đặt lại lịch'); // thẻ lịch đã hủy có nút đặt lại

  const token = await login(request, '0990123456', PATIENT_PASSWORD);
  const { body: mine } = await api(request, 'GET', '/booking/appointments', { token });
  const appt = mine.find((a) => a.code === code);
  expect(appt.status).toBe('Cancelled');
  const reuse = await api(request, 'POST', '/reception/checkin', { token: await login(request, ACCOUNTS.reception), data: { token: appt.qrToken ?? code } });
  expect(reuse.status).toBeGreaterThanOrEqual(400);
});
