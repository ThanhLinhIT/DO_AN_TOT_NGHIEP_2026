// Kịch bản 5 — bác sĩ nghỉ đột xuất, quản trị viên xử lý trên giao diện "Chuyển hàng đợi":
// đánh dấu nghỉ → chuyển các lượt đang chờ sang bác sĩ cùng khoa → app người bệnh thấy bác sĩ mới, giữ nguyên số.
import { test, expect } from '@playwright/test';
import { ACCOUNTS, PATIENT_PASSWORD, WEB, api, login, staffPage } from './helpers.mjs';
import { PatientApp } from './app.mjs';
import { demoNow } from '../scripts/env.mjs';

const TODAY = demoNow().slice(0, 10);
const PATIENT = { phone: '0978901234', name: 'Bùi Đức Anh' };

test('bác sĩ nghỉ đột xuất: quản trị chuyển hàng đợi, người bệnh giữ số và thấy bác sĩ mới trên app', async ({ browser, request }) => {
  // Người bệnh (trẻ em) đặt Nhi khoa và check-in
  const token = await login(request, PATIENT.phone, PATIENT_PASSWORD);
  const { body: list } = await api(request, 'GET', '/booking/specialties', { token });
  const booked = await api(request, 'POST', '/booking/appointments', { token, data: { specialtyId: list.find((s) => s.name === 'Nhi khoa').id, date: TODAY, session: 'Morning' } });
  const { body: visit } = await api(request, 'POST', '/reception/checkin', { token: await login(request, ACCOUNTS.reception), data: { token: booked.body.qrToken } });
  const app = await PatientApp.open(browser, PATIENT.phone);
  await app.openJourney();
  await expect(app.screen).toContainText(visit.doctorName);

  // Quản trị: chọn Nhi khoa → đánh dấu bác sĩ của người bệnh nghỉ → nghỉ và chuyển hàng đợi
  const admin = await staffPage(browser, ACCOUNTS.admin);
  await admin.goto(`${WEB}/admin/transfer`);
  await admin.getByLabel('Chuyên khoa').selectOption({ label: 'Nhi khoa' });
  const row = admin.getByRole('row').filter({ hasText: visit.doctorName });
  await row.getByRole('button', { name: 'Đánh dấu nghỉ…' }).click();
  await admin.getByRole('button', { name: 'Xác nhận nghỉ' }).click();
  await admin.getByRole('button', { name: 'Nghỉ và chuyển hàng đợi' }).click();
  await expect(admin.getByText('Đã chuyển hàng đợi')).toBeVisible();
  await expect(admin.getByRole('row').filter({ hasText: visit.doctorName })).toContainText('Nghỉ');

  // Người bệnh: cùng số, bác sĩ khác của Nhi khoa (đẩy thời gian thực tới app)
  const { body: now } = await api(request, 'GET', '/patient/visits/current', { token });
  expect(now.queueNumber).toBe(visit.queueNumber);
  expect(now.doctorName).not.toBe(visit.doctorName);
  await app.reload();
  await app.openJourney();
  await expect(app.screen).toContainText(now.doctorName);

  // Trả lại trạng thái để các kịch bản sau không bị ảnh hưởng
  await admin.getByRole('row').filter({ hasText: visit.doctorName }).getByRole('button', { name: 'Trở lại nhận khám' }).click();
  await admin.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(admin.getByRole('row').filter({ hasText: visit.doctorName })).toContainText('Đang khám');
});
