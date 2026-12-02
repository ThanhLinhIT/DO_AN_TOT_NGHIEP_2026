// Kịch bản 1 — một lượt khám có cận lâm sàng, đi qua đủ bốn vai trò trên giao diện thật:
// người bệnh đặt lịch (app) → quầy check-in (web) → bác sĩ gọi số, chỉ định CLS → KTV hai phòng tiếp nhận, trả kết quả
// → người bệnh tự về hàng đợi → bác sĩ đọc kết quả, kết luận → người bệnh xem trên app.
import { test, expect } from '@playwright/test';
import { ACCOUNTS, DOCTOR_PHONE, api, login, staffPage } from './helpers.mjs';
import { PatientApp } from './app.mjs';

const PATIENT = { phone: '0934567890', name: 'Phạm Quang Vinh' };
const REALTIME_LIMIT_MS = 5_000; // NFR: thay đổi hàng đợi hiện trên màn hình khác trong ≤ 5 giây

test('lượt khám có cận lâm sàng: đặt lịch → check-in → chỉ định → KTV trả kết quả → kết luận', async ({ browser, request }) => {
  // 1. Người bệnh đặt lịch trên app
  const app = await PatientApp.open(browser, PATIENT.phone);
  const code = await app.bookMorning('Nội tổng quát');

  // 2. Quầy tiếp đón nhập mã lịch hẹn để check-in → hệ thống phân bác sĩ ít người chờ nhất
  const reception = await staffPage(browser, ACCOUNTS.reception);
  await reception.getByLabel('Mã QR hoặc mã lịch hẹn').fill(code);
  await reception.getByLabel('Mã QR hoặc mã lịch hẹn').press('Enter');
  // Phiếu số thứ tự in "BS. <tên> (BSxx)"
  const ticketDoctor = await reception.getByText(/^BS\. .+\(BS\d+\)$/).first().innerText();
  const doctorCode = ticketDoctor.match(/\((BS\d+)\)/)[1];

  // 3. Bác sĩ thấy người bệnh trong hàng đợi (đẩy thời gian thực), gọi số, chỉ định 2 dịch vụ ở 2 phòng
  const doctor = await staffPage(browser, DOCTOR_PHONE[doctorCode]);
  await expect(doctor.getByText(PATIENT.name).first()).toBeVisible();
  await doctor.getByRole('button', { name: /Gọi số tiếp theo/ }).click();
  const calledAt = Date.now();
  await expect(app.screen).toContainText('Đến lượt bạn', { timeout: REALTIME_LIMIT_MS });
  const latency = Date.now() - calledAt;
  test.info().annotations.push({ type: 'Độ trễ gọi số → app người bệnh', description: `${latency} ms` });
  expect(latency).toBeLessThan(REALTIME_LIMIT_MS);

  await doctor.getByRole('button', { name: /Có mặt — vào khám/ }).click();
  await expect(doctor).toHaveURL(/\/doctor\/visits\/\d+/);
  await doctor.getByLabel('Mạch').fill('82');
  await doctor.getByLabel('Huyết áp tâm thu').fill('135');
  await doctor.getByLabel('Huyết áp tâm trương').fill('85');
  await doctor.getByRole('button', { name: 'Thêm chỉ định' }).click();
  await doctor.getByRole('button', { name: /XN01/ }).click();
  await doctor.getByRole('button', { name: /SA01/ }).click();
  await doctor.getByRole('button', { name: 'Thêm vào phiếu' }).click();
  await doctor.getByRole('button', { name: /Gửi chỉ định CLS \(2\)/ }).click();
  await doctor.getByRole('button', { name: 'Gửi chỉ định', exact: true }).click();
  // Gửi xong màn khám tự về hàng đợi; bác sĩ ở lại đây để thấy người bệnh tự quay về khi đủ kết quả
  await expect(doctor).toHaveURL(/\/doctor\/queue/);

  // 4. App hiện mã QR để đưa KTV và tình trạng từng chỉ định
  await app.reload();
  await app.openJourney();
  await expect(app.screen).toContainText('Đưa mã này cho kỹ thuật viên quét');
  await expect(app.screen).toContainText('đã xong 0/2');

  // 5a. KTV xét nghiệm: nhập tay mã lịch hẹn → phải đối chiếu người bệnh trước khi tiếp nhận → trả kết quả
  const lab = await staffPage(browser, ACCOUNTS.labTech);
  await expect(lab.getByText(PATIENT.name).first()).toBeVisible();
  await lab.getByPlaceholder('Quét QR hoặc nhập mã lịch hẹn').fill(code);
  await lab.getByPlaceholder('Quét QR hoặc nhập mã lịch hẹn').press('Enter');
  await lab.getByRole('button', { name: 'Tiếp nhận người bệnh' }).click();
  await lab.getByRole('button', { name: 'Đã đối chiếu, tiếp nhận' }).click();
  await lab.getByPlaceholder('Các chỉ số chính hoặc nhận định của kỹ thuật viên').fill('Glucose 7,8 mmol/L (tăng)');
  await lab.getByRole('button', { name: 'Trả kết quả' }).click();
  await expect(lab.getByText('kết quả đã khóa')).toBeVisible();
  await expect(app.screen).toContainText('đã xong 1/2');

  // 5b. KTV chẩn đoán hình ảnh: quét mã QR trên app (máy quét gõ nội dung QR + Enter) → tiếp nhận ngay
  const patientToken = await login(request, PATIENT.phone, '123456');
  const { body: visit } = await api(request, 'GET', '/patient/visits/current', { token: patientToken });
  const imaging = await staffPage(browser, ACCOUNTS.imagingTech);
  await imaging.getByPlaceholder('Quét QR hoặc nhập mã lịch hẹn').fill(visit.clsQrToken);
  await imaging.getByPlaceholder('Quét QR hoặc nhập mã lịch hẹn').press('Enter');
  await imaging.getByRole('button', { name: 'Tiếp nhận người bệnh' }).click();
  await imaging.getByPlaceholder('Các chỉ số chính hoặc nhận định của kỹ thuật viên').fill('Gan nhiễm mỡ độ I');
  const lastResultAt = Date.now();
  await imaging.getByRole('button', { name: 'Trả kết quả' }).click();

  // 6. Đủ kết quả → người bệnh tự về hàng đợi bác sĩ (khám lần 2), hiện trên màn bác sĩ trong ≤ 5 giây
  await expect(doctor.getByText('Đã có KQ CLS').first()).toBeVisible({ timeout: REALTIME_LIMIT_MS });
  test.info().annotations.push({ type: 'Độ trễ trả kết quả cuối → hàng đợi bác sĩ', description: `${Date.now() - lastResultAt} ms` });
  await expect(app.screen).toContainText('Chờ bác sĩ gọi lại');

  // 7. Bác sĩ gọi lại, đọc kết quả theo từng chỉ định, kết luận và hoàn tất
  await doctor.getByRole('button', { name: /Gọi số tiếp theo/ }).click();
  await doctor.getByRole('button', { name: /Có mặt — vào khám/ }).click();
  await expect(doctor.getByText('Glucose 7,8 mmol/L (tăng)')).toBeVisible();
  await expect(doctor.getByText('Gan nhiễm mỡ độ I')).toBeVisible();
  await doctor.getByLabel('Kết luận').fill('Đái tháo đường type 2 mới phát hiện; gan nhiễm mỡ độ I');
  await doctor.getByPlaceholder(/Omeprazole/).fill('1. Metformin 500mg — 60 viên — sáng 1 viên, tối 1 viên sau ăn');
  await doctor.getByRole('button', { name: 'Hoàn tất lượt khám' }).click();
  await doctor.getByRole('button', { name: 'Hoàn tất', exact: true }).click();
  await expect(doctor.getByText(/hoàn tất/).first()).toBeVisible(); // thông báo "Số 01 hoàn tất", về hàng đợi
  await expect(doctor).toHaveURL(/\/doctor\/queue/);

  // 8. Người bệnh xem kết luận, đơn thuốc và kết quả cận lâm sàng ngay trên app
  await app.reload();
  await app.openJourney();
  await app.tap(/Xem kết quả & đơn thuốc/);
  await expect(app.screen).toContainText('Đái tháo đường type 2');
  await app.tap(/^Cận lâm sàng/);
  await expect(app.screen).toContainText('Gan nhiễm mỡ độ I');
  await expect(app.screen).toContainText('Glucose 7,8 mmol/L (tăng)');
  await app.tap(/^Đơn thuốc/);
  await expect(app.screen).toContainText('Metformin');
});
