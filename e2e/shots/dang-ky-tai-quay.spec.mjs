// Ảnh màn hình chức năng "Đăng ký khám tại quầy" và phiếu in cho người bệnh không dùng ứng dụng → docs/assets/screenshots/w3x-*.png
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { ACCOUNTS, DOCTOR_PHONE, api, login, staffPage } from '../tests/helpers.mjs';
import { demoNow } from '../scripts/env.mjs';

const OUT = path.resolve('../docs/assets/screenshots');
const TODAY = demoNow().slice(0, 10);
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

test('ảnh đăng ký khám tại quầy', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const reception = await login(request, ACCOUNTS.reception);
  const { body: specs } = await api(request, 'GET', '/reception/booking-specialties', { token: reception });
  let spec;
  for (const s of specs) {
    const { body: slots } = await api(request, 'GET', `/reception/availability?specialtyId=${s.id}&days=7`, { token: reception });
    if (s.name !== 'Nội tổng quát' && slots.some((x) => x.date === TODAY && x.session === 'Morning' && x.status === 'Open')) { spec = s; break; }
  }
  // Hồ sơ cũ trùng họ tên + ngày sinh để minh họa cảnh báo trùng hồ sơ
  await api(request, 'POST', '/reception/patients', { token: reception, data: { fullName: 'Nguyễn Thị Tư', dateOfBirth: '1946-04-12', gender: 'Female', phone: '0912345601', address: 'Thanh Xuân, Hà Nội', confirmNew: true } });

  const page = await staffPage(browser, ACCOUNTS.reception);
  await page.getByRole('link', { name: 'Đăng ký khám tại quầy' }).click();
  await page.getByLabel('Chuyên khoa', { exact: true }).selectOption({ label: spec.name });
  await page.getByTestId('slot-grid').getByRole('button').filter({ hasText: 'Đang diễn ra' }).click();
  await shot(page, 'w30-dang-ky-chon-khoa-buoi');

  await page.getByRole('button', { name: 'Tạo hồ sơ mới' }).click();
  await page.getByLabel(/^Họ tên/).fill('Nguyễn Thị Tư');
  await page.getByLabel('Ngày sinh').fill('1946-04-12');
  await page.getByLabel('Giới tính').selectOption({ label: 'Nữ' });
  await page.getByLabel('Không có số điện thoại').check();
  await page.getByLabel('Địa chỉ').fill('Hà Đông, Hà Nội');
  await page.getByRole('button', { name: 'Lưu hồ sơ' }).click();
  await expect(page.getByText(/hồ sơ trùng họ tên và ngày sinh/)).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'trùng họ tên' })).toContainText('0912 345 601'); // hồ sơ cũ hiện đủ thông tin
  await shot(page, 'w31-tao-ho-so-canh-bao-trung');
  await page.getByRole('button', { name: 'Là người khác — vẫn tạo hồ sơ mới' }).click();
  await expect(page.getByTestId('chosen-patient')).toBeVisible();
  await page.getByRole('button', { name: 'Đăng ký khám', exact: true }).click();
  await expect(page.getByText('PHIẾU HẸN KHÁM · ĐĂNG KÝ TẠI QUẦY').first()).toBeVisible();
  await shot(page, 'w32-phieu-hen-tai-quay');
  const code = (await page.locator('text=/TQ\\d{10}/').first().innerText()).match(/TQ\d{10}/)[0];
  await page.getByRole('button', { name: 'Check-in ngay' }).click();
  await expect(page.getByText(/Đã check-in — số/)).toBeVisible();
  await shot(page, 'w33-checkin-ngay-phieu-stt');

  // Danh sách chờ check-in có nhãn "Đăng ký tại quầy"
  await page.getByRole('link', { name: 'Check-in & cấp số' }).click();
  await page.getByRole('tab', { name: /Đã check-in/ }).click();
  await expect(page.getByText('ĐĂNG KÝ TẠI QUẦY').first()).toBeVisible();
  await shot(page, 'w34-da-checkin-nhan-tai-quay');

  // Hồ sơ → tab Lịch hẹn: lịch buổi sau, in lại / hủy hộ
  const { body: found } = await api(request, 'GET', `/patients?q=${encodeURIComponent('Nguyễn Thị Tư')}`, { token: reception });
  const p = found.find((x) => !x.phone);
  const { body: slots } = await api(request, 'GET', `/reception/availability?specialtyId=${spec.id}&days=7`, { token: reception });
  const later = slots.find((s) => s.status === 'Open' && s.date !== TODAY);
  await api(request, 'POST', '/reception/appointments', { token: reception, data: { patientId: p.id, specialtyId: spec.id, date: later.date, session: later.session } });
  await page.getByRole('link', { name: 'Bệnh nhân' }).click();
  await page.getByLabel('Tìm bệnh nhân').fill(p.code);
  await page.getByRole('row').filter({ hasText: p.code }).first().click();
  await page.getByRole('tab', { name: 'Lịch hẹn' }).click();
  await expect(page.getByTestId('patient-appointments')).toContainText('Chờ check-in');
  await expect(page.getByRole('button', { name: 'Đóng thông báo' })).toHaveCount(0, { timeout: 60_000 }); // chờ thông báo tự ẩn
  await shot(page, 'w35-ho-so-lich-hen');
  await page.context().close();

  // Bác sĩ chỉ định CLS → bản in phiếu chỉ định (người bệnh không có app cầm phiếu đi làm CLS)
  const { body: checked } = await api(request, 'GET', '/reception/checked-in', { token: reception });
  const visit = checked.find((r) => r.appointmentCode === code);
  await api(request, 'POST', `/reception/visits/${visit.visitId}/priority`, { token: reception, data: { reason: 'Người từ đủ 75 tuổi' } });
  const doctor = await login(request, DOCTOR_PHONE[visit.doctorCode]);
  for (let i = 0; i < 20; i++) {
    const { body: q } = await api(request, 'GET', '/doctor/queue', { token: doctor });
    if (q.called?.id === visit.visitId) break;
    if (q.examining) { await api(request, 'POST', `/doctor/visits/${q.examining.id}/complete`, { token: doctor, data: { conclusion: 'Khám xong' } }); continue; }
    if (q.called) { await api(request, 'POST', `/doctor/visits/${q.called.id}/absent`, { token: doctor }); continue; }
    await api(request, 'POST', '/doctor/queue/call-next', { token: doctor });
  }
  await api(request, 'POST', `/doctor/visits/${visit.visitId}/confirm`, { token: doctor });
  await api(request, 'PUT', `/doctor/visits/${visit.visitId}/exam`, { token: doctor, data: { symptoms: 'Đau khớp gối hai bên, tăng khi đi lại', diagnosis: 'Theo dõi thoái hóa khớp gối' } });
  const { body: services } = await api(request, 'GET', '/doctor/cls-services', { token: doctor });
  const picks = services.filter((s) => ['XN01', 'XN02'].includes(s.code)).map((s) => ({ clsServiceId: s.id, note: null }));
  await api(request, 'POST', `/doctor/visits/${visit.visitId}/cls-orders`, { token: doctor, data: picks });

  const dpage = await staffPage(browser, Object.values(DOCTOR_PHONE).find((ph) => ph === DOCTOR_PHONE[visit.doctorCode]));
  await dpage.goto(dpage.url().split('/').slice(0, 3).join('/') + `/doctor/visits/${visit.visitId}`);
  await dpage.getByRole('button', { name: 'Chi tiết chỉ định' }).click();
  await expect(dpage.getByRole('button', { name: 'In phiếu chỉ định' })).toBeVisible();
  await shot(dpage, 'w36-chi-tiet-chi-dinh-in-phieu');
  await dpage.emulateMedia({ media: 'print' });
  await dpage.setViewportSize({ width: 800, height: 900 });
  await shot(dpage, 'w37-ban-in-phieu-chi-dinh-cls');
  await dpage.context().close();

  // Quản trị: cảnh báo ngưỡng vượt sức khám
  const admin = await staffPage(browser, ACCOUNTS.admin);
  await admin.goto(admin.url().split('/').slice(0, 3).join('/') + '/admin/shifts');
  await admin.getByRole('button', { name: /^Điều chỉnh/ }).first().click();
  const quota = admin.getByRole('spinbutton');
  await quota.fill('80');
  await expect(admin.getByTestId('capacity-hint')).toContainText('Ngưỡng lớn hơn sức khám');
  await shot(admin, 'w38-canh-bao-nguong-suc-kham');
  await admin.context().close();
});
