// Kịch bản 4 — các việc của quầy tiếp đón trên giao diện web thật:
// người bệnh "chưa rõ khoa" được chọn khoa rồi check-in (giữ số 50x), xếp đối tượng ưu tiên lên đầu hàng đợi bác sĩ,
// hủy lịch hộ người bệnh gọi điện báo không đến.
import { test, expect } from '@playwright/test';
import { ACCOUNTS, DOCTOR_PHONE, PATIENT_PASSWORD, api, login, staffPage } from './helpers.mjs';
import { demoNow } from '../scripts/env.mjs';

const TODAY = demoNow().slice(0, 10);

/** Người bệnh đặt lịch buổi sáng hôm nay qua API (specialty = null là "Chưa rõ khoa"). */
async function book(request, phone, specialty, symptomNote) {
  const token = await login(request, phone, PATIENT_PASSWORD);
  const { body: list } = await api(request, 'GET', '/booking/specialties', { token });
  const specialtyId = specialty ? list.find((s) => s.name === specialty).id : null;
  const res = await api(request, 'POST', '/booking/appointments', { token, data: { specialtyId, date: TODAY, session: 'Morning', symptomNote } });
  expect(res.status, `đặt lịch ${phone}`).toBe(200);
  return { ...res.body, patientToken: token };
}

test('người bệnh chưa rõ khoa: quầy đọc triệu chứng, chọn khoa và check-in, giữ số 50x', async ({ browser, request }) => {
  const appt = await book(request, '0956789012', null, 'Ù tai, nghe kém tai trái khoảng một tuần nay');
  expect(appt.bookingNo).toBeGreaterThan(500);

  const reception = await staffPage(browser, ACCOUNTS.reception);
  const row = reception.getByRole('row').filter({ hasText: 'Đỗ Văn Sơn' });
  await row.getByRole('button', { name: 'Chọn khoa' }).click();
  const dialog = reception.getByRole('dialog');
  await expect(dialog).toContainText('Ù tai, nghe kém'); // triệu chứng người bệnh ghi trên app
  await dialog.getByText('Tai Mũi Họng', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Check-in vào Tai Mũi Họng' }).click();

  // Phiếu số thứ tự in ra; người bệnh giữ số đã đặt và vào hàng đợi bác sĩ Tai Mũi Họng
  await expect(reception.getByText(/^BS\. .+\(BS\d+\)$/).first()).toBeVisible();
  const { body: visit } = await api(request, 'GET', '/patient/visits/current', { token: appt.patientToken });
  expect(visit.status).toBe('Waiting');
  expect(visit.queueNumber).toBe(appt.bookingNo);
  expect(visit.specialtyName).toBe('Tai Mũi Họng');
  await reception.context().close();
});

test('quầy xếp đối tượng ưu tiên: người bệnh lên đầu hàng đợi của bác sĩ', async ({ browser, request }) => {
  const appt = await book(request, '0967890123', 'Da liễu');
  const reception = await staffPage(browser, ACCOUNTS.reception);
  const field = reception.getByLabel('Mã QR hoặc mã lịch hẹn');
  await field.fill(appt.qrToken); // máy quét gõ nội dung mã QR rồi Enter
  await field.press('Enter');
  const doctorCode = (await reception.getByText(/^BS\. .+\(BS\d+\)$/).first().innerText()).match(/\((BS\d+)\)/)[1];

  await reception.getByRole('button', { name: 'Đánh dấu ưu tiên' }).click();
  const dialog = reception.getByRole('dialog');
  await dialog.getByText('Phụ nữ có thai', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Xếp ưu tiên' }).click();
  await expect(reception.getByText('Phụ nữ có thai').first()).toBeVisible();

  // Màn bác sĩ: người bệnh đứng đầu danh sách chờ, có nhãn ưu tiên
  const doctor = await staffPage(browser, DOCTOR_PHONE[doctorCode]);
  const firstRow = doctor.locator('tbody tr').first();
  await expect(firstRow).toContainText('Vũ Thị Mai');
  await expect(firstRow).toContainText(/ưu tiên/i);
  await reception.context().close();
  await doctor.context().close();
});

test('quầy hủy lịch hộ người bệnh: lịch chuyển sang Đã hủy, mã QR hết hiệu lực', async ({ browser, request }) => {
  const appt = await book(request, '0945678901', 'Nội tổng quát');
  const reception = await staffPage(browser, ACCOUNTS.reception);
  const row = reception.getByRole('row').filter({ hasText: 'Hoàng Thị Lan' });
  await row.getByRole('button', { name: 'Hủy lịch' }).click();
  const dialog = reception.getByRole('dialog');
  await dialog.getByText('Bệnh nhân gọi điện báo không đến').click();
  await dialog.getByRole('button', { name: 'Hủy lịch hẹn' }).click();
  await expect(reception.getByRole('row').filter({ hasText: 'Hoàng Thị Lan' })).toHaveCount(0);

  const { body: mine } = await api(request, 'GET', '/booking/appointments', { token: appt.patientToken });
  expect(mine.find((a) => a.id === appt.id).status).toBe('Cancelled');
  const reuse = await api(request, 'POST', '/reception/checkin', { token: await login(request, ACCOUNTS.reception), data: { token: appt.qrToken } });
  expect(reuse.status, 'mã QR của lịch đã hủy không check-in được').toBeGreaterThanOrEqual(400);
  await reception.context().close();
});
