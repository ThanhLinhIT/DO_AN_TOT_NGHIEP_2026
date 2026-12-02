// Kịch bản 2 — quy tắc nghiệp vụ và tình huống biên, kiểm tra qua Web API đang chạy thật (CSDL, SignalR, job nền):
// phân quyền theo vai trò, KTV chỉ làm việc với phòng mình, vắng mặt hai lần thì bỏ lượt,
// bác sĩ nghỉ đột xuất thì người đang làm cận lâm sàng chuyển theo sang bác sĩ nhận.
import { test, expect } from '@playwright/test';
import { ACCOUNTS, DOCTOR_PHONE, PATIENT_PASSWORD, api, login } from './helpers.mjs';
import { demoNow } from '../scripts/env.mjs';

const TODAY = demoNow().slice(0, 10);

/** Người bệnh đặt lịch Nội tổng quát buổi sáng và check-in tại quầy; trả lượt khám vừa tạo. */
async function bookAndCheckin(request, patientPhone) {
  const patient = await login(request, patientPhone, PATIENT_PASSWORD);
  const { body: specialties } = await api(request, 'GET', '/booking/specialties', { token: patient });
  const noi = specialties.find((s) => s.name === 'Nội tổng quát');
  const booked = await api(request, 'POST', '/booking/appointments', { token: patient, data: { specialtyId: noi.id, date: TODAY, session: 'Morning' } });
  expect(booked.status, 'đặt lịch').toBe(200);
  const reception = await login(request, ACCOUNTS.reception);
  const checkin = await api(request, 'POST', '/reception/checkin', { token: reception, data: { token: booked.body.qrToken } });
  expect(checkin.status, 'check-in').toBe(200);
  return { ...checkin.body, patientToken: patient, qrToken: booked.body.qrToken };
}

/** Bác sĩ gọi đúng lượt khám này (gọi lần lượt từ đầu hàng) và xác nhận có mặt. */
async function callUntil(request, doctorToken, visitId) {
  for (let i = 0; i < 10; i++) {
    const { body } = await api(request, 'POST', '/doctor/queue/call-next', { token: doctorToken });
    if (body.called.id === visitId) return;
    await api(request, 'POST', `/doctor/visits/${body.called.id}/absent`, { token: doctorToken }); // người khác: cho qua
  }
  throw new Error(`không gọi tới lượt ${visitId}`);
}

test('phân quyền: mỗi vai trò chỉ gọi được API của mình', async ({ request }) => {
  const tech = await login(request, ACCOUNTS.labTech);
  const doctor = await login(request, DOCTOR_PHONE.BS02);
  const patient = await login(request, '0912345678', PATIENT_PASSWORD);

  expect((await api(request, 'GET', '/cls/worklist')).status).toBe(401);
  expect((await api(request, 'GET', '/doctor/queue', { token: tech })).status).toBe(403);
  expect((await api(request, 'GET', '/cls/worklist', { token: doctor })).status).toBe(403);
  expect((await api(request, 'GET', '/cls/worklist', { token: patient })).status).toBe(403);
  expect((await api(request, 'GET', '/cls/worklist', { token: tech })).status).toBe(200);
});

test('KTV chỉ mở được phiếu có chỉ định thuộc phòng mình', async ({ request }) => {
  const visit = await bookAndCheckin(request, '0912345678');
  const doctor = await login(request, DOCTOR_PHONE[visit.doctorCode]);
  await callUntil(request, doctor, visit.visitId);
  await api(request, 'POST', `/doctor/visits/${visit.visitId}/confirm`, { token: doctor });
  const { body: catalog } = await api(request, 'GET', '/doctor/cls-services', { token: doctor });
  const ultrasound = catalog.find((c) => c.code === 'SA01');
  await api(request, 'POST', `/doctor/visits/${visit.visitId}/cls-orders`, { token: doctor, data: [{ clsServiceId: ultrasound.id, note: null }] });

  const lab = await login(request, ACCOUNTS.labTech);
  const wrongRoom = await api(request, 'POST', '/cls/lookup', { token: lab, data: { token: visit.qrToken } });
  expect(wrongRoom.status).toBe(400);
  expect(wrongRoom.body.code).toBe('NO_CLS_ORDER');

  const imaging = await login(request, ACCOUNTS.imagingTech);
  const rightRoom = await api(request, 'POST', '/cls/lookup', { token: imaging, data: { token: visit.qrToken } });
  expect(rightRoom.status).toBe(200);
  expect(rightRoom.body.orders.map((o) => o.code)).toEqual(['SA01']);
});

test('vắng mặt hai lần thì bị bỏ lượt', async ({ request }) => {
  const visit = await bookAndCheckin(request, '0901234567');
  const doctor = await login(request, DOCTOR_PHONE[visit.doctorCode]);

  await callUntil(request, doctor, visit.visitId);
  const first = await api(request, 'POST', `/doctor/visits/${visit.visitId}/absent`, { token: doctor });
  expect(first.body.waiting.map((v) => v.id)).toContain(visit.visitId); // lần 1: xuống cuối hàng

  await callUntil(request, doctor, visit.visitId);
  await api(request, 'POST', `/doctor/visits/${visit.visitId}/absent`, { token: doctor });
  const { body: current } = await api(request, 'GET', '/patient/visits/current', { token: visit.patientToken });
  expect(current.status).toBe('Skipped');
});

test('bác sĩ nghỉ đột xuất: người đang làm cận lâm sàng chuyển theo, có kết quả thì khám với bác sĩ nhận', async ({ request }) => {
  const visit = await bookAndCheckin(request, '0923456789');
  const doctor = await login(request, DOCTOR_PHONE[visit.doctorCode]);
  await callUntil(request, doctor, visit.visitId);
  await api(request, 'POST', `/doctor/visits/${visit.visitId}/confirm`, { token: doctor });
  const { body: catalog } = await api(request, 'GET', '/doctor/cls-services', { token: doctor });
  const bloodTest = catalog.find((c) => c.code === 'XN01');
  await api(request, 'POST', `/doctor/visits/${visit.visitId}/cls-orders`, { token: doctor, data: [{ clsServiceId: bloodTest.id, note: null }] });

  // Quản trị chuyển hàng đợi của bác sĩ nghỉ
  const admin = await login(request, ACCOUNTS.admin);
  const transfer = await api(request, 'POST', `/admin/doctors/${visit.doctorId}/transfer-queue`, { token: admin, data: { date: TODAY, session: 'Morning' } });
  expect(transfer.status).toBe(200);
  const move = transfer.body.moves.find((m) => m.visitId === visit.visitId);
  expect(move, 'người đang làm CLS được chuyển').toBeTruthy();

  // KTV trả kết quả → người bệnh vào hàng đợi khám lần 2 của bác sĩ nhận
  const lab = await login(request, ACCOUNTS.labTech);
  const { body: slip } = await api(request, 'POST', `/cls/visits/${visit.visitId}/receive`, { token: lab });
  await api(request, 'POST', `/cls/orders/${slip.orders[0].id}/complete`, { token: lab, data: { resultNote: 'Bình thường' } });

  const { body: current } = await api(request, 'GET', '/patient/visits/current', { token: visit.patientToken });
  expect(current.status).toBe('Waiting');
  expect(current.returnedFromCls).toBe(true);
  expect(current.doctorName).toBe(move.toDoctorName);
});
