// Kịch bản 8 — giờ hẹn và quy tắc đến trễ trên hệ thống đang chạy: lịch vừa đặt có giờ có mặt = giờ hẹn − 5 phút
// và hạn giữ lượt = giờ hẹn + 5 phút (LateGraceMinutes mặc định); check-in trong hạn không bị tính trễ.
// Các mốc trễ chính xác (07:35 giữ lượt, trễ 6 phút xếp theo giờ check-in) được kiểm bằng đồng hồ giả lập ở test backend.
import { test, expect } from '@playwright/test';
import { ACCOUNTS, api, login } from './helpers.mjs';
import { demoNow } from '../scripts/env.mjs';

const TODAY = demoNow().slice(0, 10);
const minutes = (a, b) => (new Date(a) - new Date(b)) / 60000;

test('lịch vừa đặt: có mặt trước giờ hẹn 5 phút, giữ lượt đến giờ hẹn + 5 phút; check-in trong hạn không tính trễ', async ({ request }) => {
  // Người bệnh mới đăng ký app (không trùng các kịch bản khác, chưa có lịch trong buổi)
  const phone = `09${String(Date.now()).slice(-8)}`;
  const reg = await api(request, 'POST', '/auth/register', { data: { phone, password: 'Hen@2026', fullName: 'Lê Thị Hẹn' } });
  expect(reg.status, 'đăng ký').toBe(200);
  const patient = reg.body.token;
  const { body: specialties } = await api(request, 'GET', '/booking/specialties', { token: patient });
  const noi = specialties.find((s) => s.name === 'Nội tổng quát');
  const booked = await api(request, 'POST', '/booking/appointments', { token: patient, data: { specialtyId: noi.id, date: TODAY, session: 'Morning' } });
  expect(booked.status, 'đặt lịch').toBe(200);
  const a = booked.body;
  expect(minutes(a.expectedAt, a.arriveAt)).toBe(5);
  expect(minutes(a.keepSlotUntil, a.expectedAt)).toBe(5);

  const reception = await login(request, ACCOUNTS.reception);
  const checkin = await api(request, 'POST', '/reception/checkin', { token: reception, data: { token: a.qrToken } });
  expect(checkin.status, 'check-in').toBe(200);
  expect(checkin.body.arrivedLate).toBe(false);
  expect(checkin.body.priorityAt).toBe(a.expectedAt);  // mốc xếp hàng = giờ hẹn
  expect(checkin.body.ahead).toBeGreaterThanOrEqual(0);
  expect(new Date(checkin.body.estimatedAt).getTime()).toBeGreaterThanOrEqual(new Date(checkin.body.checkedInAt).getTime() - 1000);
});
