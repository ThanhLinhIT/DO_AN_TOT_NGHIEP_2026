// Kịch bản 7 — đăng ký khám tại quầy cho người bệnh KHÔNG đặt lịch trước, KHÔNG có ứng dụng, KHÔNG có số điện thoại:
// quầy (giao diện web thật) chọn khoa → buổi → tạo hồ sơ → đăng ký (mã TQ, số liền sau người đăng ký cuối cùng) → check-in ngay;
// người bệnh đi trọn lượt khám chỉ bằng phiếu in: bác sĩ gọi → chỉ định CLS → KTV nhập mã lịch hẹn → trả kết quả →
// tự về hàng đợi → bác sĩ kết luận. Kèm các tình huống thực tế: trùng hồ sơ, trùng lịch trong buổi, đăng ký buổi sau rồi hủy hộ,
// người đã đăng ký tại quầy muốn dùng ứng dụng.
import { test, expect } from '@playwright/test';
import { ACCOUNTS, DOCTOR_PHONE, PATIENT_PASSWORD, api, login, staffPage } from './helpers.mjs';
import { demoNow } from '../scripts/env.mjs';

const TODAY = demoNow().slice(0, 10);
const uniq = () => String(Date.now()).slice(-6);

/** Các khoa còn nhận đăng ký buổi sáng hôm nay (có bác sĩ trực, còn suất), ưu tiên khoa ít bị kịch bản khác dùng. */
async function openSpecialties(request, token) {
  const { body } = await api(request, 'GET', '/reception/booking-specialties', { token });
  const prefer = ['Cơ Xương Khớp', 'Nhi khoa', 'Da liễu', 'Tim mạch', 'Tai Mũi Họng', 'Nội tổng quát'];
  const open = [];
  for (const s of [...body].sort((a, b) => prefer.indexOf(a.name) - prefer.indexOf(b.name))) {
    const { body: slots } = await api(request, 'GET', `/reception/availability?specialtyId=${s.id}&days=7`, { token });
    if (slots.some((x) => x.date === TODAY && x.session === 'Morning' && x.status === 'Open')) open.push(s);
  }
  expect(open.length, 'cần ít nhất 2 khoa có bác sĩ trực sáng nay').toBeGreaterThanOrEqual(2);
  return open;
}

/** Đưa bác sĩ tới trạng thái đang gọi đúng lượt <visitId> (dọn các lượt đang gọi / đang khám của kịch bản trước). */
async function callUntil(request, doctor, visitId) {
  for (let i = 0; i < 20; i++) {
    const { body: q } = await api(request, 'GET', '/doctor/queue', { token: doctor });
    if (q.called?.id === visitId) return;
    if (q.examining) {
      await api(request, 'POST', `/doctor/visits/${q.examining.id}/complete`, { token: doctor, data: { conclusion: 'Khám xong (dọn hàng đợi E2E)' } });
      continue;
    }
    if (q.called) { await api(request, 'POST', `/doctor/visits/${q.called.id}/absent`, { token: doctor }); continue; }
    const r = await api(request, 'POST', '/doctor/queue/call-next', { token: doctor });
    expect(r.status, 'gọi số tiếp theo').toBe(200);
  }
  throw new Error('Không gọi được tới lượt khám cần kiểm tra');
}

test('người cao tuổi không có app, không có SĐT: đăng ký tại quầy → khám → CLS → kết luận, chỉ dùng phiếu in', async ({ browser, request }) => {
  const reception = await login(request, ACCOUNTS.reception);
  const name = `Lê Thị Tư ${uniq()}`;

  // Số lớn nhất đã cấp của khoa trong buổi trước khi người này đến (người đặt app + người đã check-in)
  const [{ id: spec, name: SPECIALTY }] = await openSpecialties(request, reception);
  const before = [
    ...(await api(request, 'GET', '/reception/pending', { token: reception })).body.filter((a) => a.specialtyId === spec).map((a) => a.bookingNo),
    ...(await api(request, 'GET', '/reception/checked-in', { token: reception })).body.filter((r) => r.specialtyName === SPECIALTY).map((r) => r.queueNumber),
  ].filter((n) => n < 500);
  const maxBefore = Math.max(0, ...before);

  // --- Quầy thao tác trên web: khoa → buổi đang diễn ra → tạo hồ sơ không SĐT → đăng ký → check-in ngay
  const page = await staffPage(browser, ACCOUNTS.reception);
  await page.getByRole('link', { name: 'Đăng ký khám tại quầy' }).click();
  await expect(page.getByRole('heading', { name: 'Đăng ký khám tại quầy' })).toBeVisible();
  await page.getByLabel('Chuyên khoa', { exact: true }).selectOption({ label: SPECIALTY });
  await page.getByTestId('slot-grid').getByRole('button').filter({ hasText: 'Đang diễn ra' }).click();
  await page.getByRole('button', { name: 'Tạo hồ sơ mới' }).click();
  await page.getByLabel(/^Họ tên/).fill(name);
  await page.getByLabel('Ngày sinh').fill('1946-04-12');
  await page.getByLabel('Giới tính').selectOption({ label: 'Nữ' });
  await page.getByLabel('Không có số điện thoại').check();
  await page.getByLabel('Địa chỉ').fill('Hà Đông, Hà Nội');
  await page.getByRole('button', { name: 'Lưu hồ sơ' }).click();
  await expect(page.getByTestId('chosen-patient')).toContainText('Không có SĐT');
  await page.getByRole('button', { name: 'Đăng ký khám', exact: true }).click();

  // Phiếu hẹn: mã TQ…, số liền sau người đăng ký cuối cùng
  await expect(page.getByText('PHIẾU HẸN KHÁM · ĐĂNG KÝ TẠI QUẦY').first()).toBeVisible();
  const code = (await page.locator('text=/TQ\\d{10}/').first().innerText()).match(/TQ\d{10}/)[0];
  const { body: pending } = await api(request, 'GET', '/reception/pending', { token: reception });
  const appt = pending.find((a) => a.code === code);
  expect(appt.source).toBe('Counter');
  expect(appt.phone ?? null).toBeNull(); // API bỏ trường null khỏi JSON
  expect(appt.bookingNo).toBe(maxBefore + 1);

  await page.getByRole('button', { name: 'Check-in ngay' }).click();
  await expect(page.getByText(/Đã check-in — số/)).toBeVisible();
  await expect(page.getByText('Theo dõi số trên màn hình trước phòng khám và chú ý loa gọi số.', { exact: false }).first()).toBeVisible(); // phiếu STT cho người không dùng app
  await page.screenshot({ path: test.info().outputPath('dang-ky-tai-quay.png'), fullPage: true });

  const { body: checkedIn } = await api(request, 'GET', '/reception/checked-in', { token: reception });
  const visit = checkedIn.find((r) => r.appointmentCode === code);
  expect(visit.status).toBe('Waiting');
  expect(visit.queueNumber).toBe(appt.bookingNo); // giữ số đã cấp khi vào hàng đợi bác sĩ
  expect(visit.source).toBe('Counter');

  // Danh sách "Đã check-in" trên web gắn nhãn đăng ký tại quầy
  await page.getByRole('link', { name: 'Check-in & cấp số' }).click();
  await page.getByRole('tab', { name: /Đã check-in/ }).click();
  await expect(page.getByRole('row').filter({ hasText: name })).toContainText('ĐĂNG KÝ TẠI QUẦY');
  await page.context().close();

  // --- Người cao tuổi: quầy xếp ưu tiên; bác sĩ gọi, xác nhận vào phòng (không cần quét mã trên app)
  const pr = await api(request, 'POST', `/reception/visits/${visit.visitId}/priority`, { token: reception, data: { reason: 'Người từ đủ 75 tuổi' } });
  expect(pr.status).toBe(200);
  const doctor = await login(request, DOCTOR_PHONE[visit.doctorCode]);
  await callUntil(request, doctor, visit.visitId);
  expect((await api(request, 'POST', `/doctor/visits/${visit.visitId}/confirm`, { token: doctor })).status).toBe(200);

  // Phiếu chỉ định in ra có mã lịch hẹn để KTV nhập
  const { body: detail } = await api(request, 'GET', `/doctor/visits/${visit.visitId}`, { token: doctor });
  expect(detail.appointmentCode).toBe(code);
  expect(detail.patientPhone ?? null).toBeNull();
  const { body: services } = await api(request, 'GET', '/doctor/cls-services', { token: doctor });
  const xn = services.find((s) => s.code === 'XN01');
  const ordered = await api(request, 'POST', `/doctor/visits/${visit.visitId}/cls-orders`, { token: doctor, data: [{ clsServiceId: xn.id, note: null }] });
  expect(ordered.status).toBe(200);

  // KTV xét nghiệm: người bệnh đưa phiếu, KTV NHẬP MÃ LỊCH HẸN (không có QR trên app) → tiếp nhận → trả kết quả
  const lab = await login(request, ACCOUNTS.labTech);
  const found = await api(request, 'POST', '/cls/lookup', { token: lab, data: { code: code.toLowerCase() } });
  expect(found.status).toBe(200);
  expect(found.body.patientName).toBe(name);
  expect((await api(request, 'POST', `/cls/visits/${visit.visitId}/receive`, { token: lab })).status).toBe(200);
  const order = found.body.orders.find((o) => o.code === 'XN01');
  const done = await api(request, 'POST', `/cls/orders/${order.id}/complete`, { token: lab, data: { resultNote: 'Bạch cầu 7,2 G/L; Hb 128 g/L — trong giới hạn' } });
  expect(done.status).toBe(200);

  // Đủ kết quả → tự về hàng đợi bác sĩ; bác sĩ gọi lại, kết luận; phiếu khám có kết quả CLS
  await callUntil(request, doctor, visit.visitId);
  await api(request, 'POST', `/doctor/visits/${visit.visitId}/confirm`, { token: doctor });
  const fin = await api(request, 'POST', `/doctor/visits/${visit.visitId}/complete`, { token: doctor,
    data: { symptoms: 'Đau khớp gối hai bên', diagnosis: 'Thoái hóa khớp gối', conclusion: 'Thoái hóa khớp gối độ II', advice: 'Tái khám sau 1 tháng' } });
  expect(fin.status).toBe(200);
  expect(fin.body.status).toBe('Done');
  expect(fin.body.clsOrders[0].resultNote).toContain('Bạch cầu');
});

test('tình huống tại quầy: trùng hồ sơ, trùng lịch trong buổi, đăng ký buổi sau rồi hủy hộ, người đến quầy muốn dùng app', async ({ browser, request }) => {
  const reception = await login(request, ACCOUNTS.reception);
  const [{ id: spec }, { id: spec2 }] = await openSpecialties(request, reception);

  // 1) SĐT đã có hồ sơ (người nhà cho số đã đăng ký app) → trả hồ sơ cũ, không tạo trùng
  const byPhone = await api(request, 'POST', '/reception/patients', { token: reception,
    data: { fullName: 'Người Thân Thử', dateOfBirth: '1960-01-01', gender: 'Male', phone: '0990123456' } });
  expect(byPhone.status).toBe(409);
  expect(byPhone.body.code).toBe('PHONE_EXISTS');

  // 2) Trùng họ tên + ngày sinh (gõ không dấu) → hỏi lại; nhân viên xác nhận là người khác thì mới tạo
  const name = `Trần Văn Bảy ${uniq()}`;
  const first = await api(request, 'POST', '/reception/patients', { token: reception, data: { fullName: name, dateOfBirth: '1955-07-07', gender: 'Male' } });
  expect(first.status).toBe(200);
  const plain = name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  const dup = await api(request, 'POST', '/reception/patients', { token: reception, data: { fullName: plain, dateOfBirth: '1955-07-07', gender: 'Male' } });
  expect(dup.status).toBe(409);
  expect(dup.body.code).toBe('POSSIBLE_DUPLICATE');
  // Danh sách hồ sơ trùng đọc được ở client (camelCase như mọi DTO) để quầy chọn "Đúng người này"
  expect(dup.body.data.matches[0]).toMatchObject({ id: first.body.id, fullName: name, gender: 'Male', dateOfBirth: '1955-07-07' });
  const other = await api(request, 'POST', '/reception/patients', { token: reception, data: { fullName: name, dateOfBirth: '1955-07-07', gender: 'Male', confirmNew: true } });
  expect(other.status).toBe(200);
  expect(other.body.id).not.toBe(first.body.id);

  // 3) Người bệnh đã có lịch trong buổi → quầy không đăng ký thêm (mỗi buổi một lịch)
  const pid = first.body.id;
  const today = await api(request, 'POST', '/reception/appointments', { token: reception, data: { patientId: pid, specialtyId: spec, date: TODAY, session: 'Morning' } });
  expect(today.status).toBe(200);
  const second = await api(request, 'POST', '/reception/appointments', { token: reception,
    data: { patientId: pid, specialtyId: spec2, date: TODAY, session: 'Morning' } });
  expect(second.status).toBe(400);
  expect(second.body.code).toBe('DUPLICATE_BOOKING');

  // 4) Đăng ký buổi sau còn suất (như khi buổi hiện tại hết suất) → chưa check-in được hôm nay → quầy hủy hộ trên hồ sơ
  const { body: slots } = await api(request, 'GET', `/reception/availability?specialtyId=${spec}&days=7`, { token: reception });
  const later = slots.find((s) => s.status === 'Open' && s.date !== TODAY);
  const future = await api(request, 'POST', '/reception/appointments', { token: reception,
    data: { patientId: other.body.id, specialtyId: spec, date: later.date, session: later.session } });
  expect(future.status).toBe(200);
  expect(future.body.code).toMatch(/^TQ/);
  const early = await api(request, 'POST', '/reception/checkin', { token: reception, data: { code: future.body.code } });
  expect(early.status).toBe(400);
  expect(early.body.code).toBe('QR_WRONG_SESSION');

  const page = await staffPage(browser, ACCOUNTS.reception);
  await page.getByRole('link', { name: 'Bệnh nhân' }).click();
  await page.getByLabel('Tìm bệnh nhân').fill(other.body.code);
  await page.getByRole('row').filter({ hasText: other.body.code }).first().click();
  await page.getByRole('tab', { name: 'Lịch hẹn' }).click();
  const row = page.getByTestId('patient-appointments').locator('div').filter({ hasText: future.body.code }).first();
  await expect(row).toContainText('Chờ check-in');
  await row.getByRole('button', { name: 'Hủy lịch' }).click();
  await page.getByLabel('Lý do hủy').fill('Người bệnh gọi điện báo không đến được');
  await page.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(page.getByTestId('patient-appointments')).toContainText('Đã hủy');
  await page.context().close();

  // 5) Người đã đăng ký tại quầy (có SĐT) sau đó tự đăng ký app bằng số đó → được hướng dẫn đến quầy cấp mật khẩu
  const phone = `09${uniq()}88`;
  const withPhone = await api(request, 'POST', '/reception/patients', { token: reception, data: { fullName: `Phạm Văn Tám ${uniq()}`, dateOfBirth: '1970-02-02', gender: 'Male', phone } });
  expect(withPhone.status).toBe(200);
  const reg = await api(request, 'POST', '/auth/register', { data: { phone, password: 'Abc@1234' } });
  expect(reg.status).toBe(400);
  expect(reg.body.code).toBe('PHONE_EXISTS');
  expect(reg.body.message).toContain('liên hệ quầy tiếp nhận');
  // Quầy cấp mật khẩu → đăng nhập app được, cùng một hồ sơ (không tách hai hồ sơ)
  const { body: pw } = await api(request, 'POST', `/patients/${withPhone.body.id}/reset-password`, { token: reception });
  const appLogin = await api(request, 'POST', '/auth/login', { data: { phone, password: pw.password } });
  expect(appLogin.status).toBe(200);
  expect(appLogin.body.user.patientId).toBe(withPhone.body.id);

  // Hồ sơ không SĐT thì không cấp được mật khẩu app
  const noPhone = await api(request, 'POST', `/patients/${other.body.id}/reset-password`, { token: reception });
  expect(noPhone.status).toBe(400);
  void PATIENT_PASSWORD;
});
