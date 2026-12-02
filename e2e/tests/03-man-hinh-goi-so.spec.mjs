// Kịch bản 3 — màn hình cửa phòng khám: lễ tân mở /display?doctor=… trên máy treo trước cửa phòng; bác sĩ phòng đó gọi số
// → màn hình hiện "MỜI SỐ" + số + họ tên rút gọn qua SignalR (không tải lại trang), gọi lại → "MỜI LẠI SỐ";
// không bao giờ hiện họ tên đầy đủ.
import { test, expect } from '@playwright/test';
import { ACCOUNTS, DOCTOR_PHONE, PATIENT_PASSWORD, api, login, staffPage } from './helpers.mjs';
import { demoNow } from '../scripts/env.mjs';

const TODAY = demoNow().slice(0, 10);
const PATIENT_PHONE = '0989012345';

test('bác sĩ gọi số và gọi lại: màn hình cửa phòng hiện số, họ tên rút gọn, danh sách chờ', async ({ browser, request }) => {
  // Người bệnh đặt lịch Tim mạch, quầy check-in
  const patient = await login(request, PATIENT_PHONE, PATIENT_PASSWORD);
  const { body: specialties } = await api(request, 'GET', '/booking/specialties', { token: patient });
  const tim = specialties.find((s) => s.name === 'Tim mạch');
  const booked = await api(request, 'POST', '/booking/appointments', { token: patient, data: { specialtyId: tim.id, date: TODAY, session: 'Morning' } });
  expect(booked.status, 'đặt lịch').toBe(200);
  const reception = await login(request, ACCOUNTS.reception);
  const { status, body: visit } = await api(request, 'POST', '/reception/checkin', { token: reception, data: { token: booked.body.qrToken } });
  expect(status, 'check-in').toBe(200);

  // Lễ tân mở màn hình gọi số, chọn phòng của bác sĩ khám người bệnh này
  const tv = await staffPage(browser, ACCOUNTS.reception);
  await tv.goto(`${tv.url().split('/').slice(0, 3).join('/')}/display`);
  await tv.getByRole('button', { name: new RegExp(visit.doctorRoom.split(' · ')[0]) }).click();
  await expect(tv).toHaveURL(/display\?doctor=\d+/);
  await expect(tv.locator('header')).toContainText(visit.doctorRoom.split(' · ')[0]);
  await expect(tv.getByText('Danh sách chờ khám')).toBeVisible();

  // Bác sĩ gọi tới đúng người bệnh này
  const doctor = await login(request, DOCTOR_PHONE[visit.doctorCode]);
  let called;
  for (let i = 0; i < 10; i++) {
    const { body } = await api(request, 'POST', '/doctor/queue/call-next', { token: doctor });
    called = body.called;
    if (called.id === visit.visitId) break;
    await api(request, 'POST', `/doctor/visits/${called.id}/absent`, { token: doctor });
  }
  expect(called.id).toBe(visit.visitId);

  const no = String(visit.queueNumber).padStart(2, '0');
  const short = visit.patientName.split(' ').filter(Boolean);
  const masked = short.length <= 2 ? short.join(' ') : [short[0], ...short.slice(1, -1).map((w) => `${w[0].toUpperCase()}.`), short.at(-1)].join(' ');
  await expect(tv.getByText('MỜI SỐ', { exact: true })).toBeVisible({ timeout: 5000 });
  await expect(tv.locator('main')).toContainText(no);
  await expect(tv.locator('main')).toContainText(masked);
  if (masked !== visit.patientName) await expect(tv.locator('body')).not.toContainText(visit.patientName); // không lộ họ tên đầy đủ
  await tv.setViewportSize({ width: 1920, height: 1080 });
  await tv.screenshot({ path: test.info().outputPath('man-hinh-cua-phong.png') });

  // Gọi lại
  const recall = await api(request, 'POST', `/doctor/visits/${visit.visitId}/recall`, { token: doctor });
  expect(recall.status).toBe(200);
  await expect(tv.getByText('MỜI LẠI SỐ', { exact: true })).toBeVisible({ timeout: 5000 });

  // Vào khám: ô phòng chuyển "ĐANG KHÁM"; gọi lại lúc này bị từ chối
  await api(request, 'POST', `/doctor/visits/${visit.visitId}/confirm`, { token: doctor });
  await expect(tv.getByText('ĐANG KHÁM').first()).toBeVisible({ timeout: 5000 });
  const late = await api(request, 'POST', `/doctor/visits/${visit.visitId}/recall`, { token: doctor });
  expect(late.status).toBe(400);

  // Bác sĩ không mở được bảng của màn hình sảnh
  const forbidden = await api(request, 'GET', '/display/board', { token: doctor });
  expect(forbidden.status).toBe(403);
  await tv.context().close();
});
