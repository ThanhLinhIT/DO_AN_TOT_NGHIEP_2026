// E1 — Đặt lịch đồng thời: C bệnh nhân cùng đặt một buổi có ngưỡng Q = C/2.
// Đo độ trễ (p50/p95/p99), thông lượng, tỉ lệ lỗi; kiểm tra bất biến: không vượt ngưỡng, không trùng số.
import { call, patientToken, setShift, sql, pct, mean, r1 } from './lib.mjs';
import fs from 'node:fs';

const levels = [5, 10];
const reps = 5;
// Buổi dùng cho mỗi lần chạy: (ngày, buổi) khác nhau để không ảnh hưởng nhau. Chuyên khoa Nội (3 bác sĩ).
const slots = [];
for (const d of ['2026-12-09','2026-12-10','2026-12-11','2026-12-12','2026-12-14','2026-12-15','2026-12-16'])
  for (const s of ['Morning', 'Afternoon']) slots.push([d, s]);

const out = [];
let slotIdx = 0;
for (const C of levels) {
  for (let rep = 1; rep <= reps; rep++) {
    const [date, session] = slots[slotIdx++];
    const Q = Math.ceil(C / 2);
    // Giải phóng BR-01 của lần chạy trước (bệnh nhân thử nghiệm chỉ giữ một lịch mỗi khoa)
    sql(`update Appointments set Status=3 where PatientId between 11 and 2010 and Status=1`);
    await setShift(1, date, session, [1, 2, 3], Q);
    const tokens = Array.from({ length: C }, (_, k) => patientToken(k + 1));
    const t0 = performance.now();
    const res = await Promise.all(tokens.map((tk) => call('POST', '/api/booking/appointments', tk, { specialtyId: 1, date, session })));
    const wall = performance.now() - t0;
    const ok = res.filter((r) => r.status === 200 || r.status === 201);
    const full = res.filter((r) => r.json?.code === 'QUOTA_FULL');
    const other = res.filter((r) => !(r.status === 200 || r.status === 201) && r.json?.code !== 'QUOTA_FULL');
    const s = session === 'Morning' ? 1 : 2;
    const [cnt, dist] = sql(`select count(*), count(distinct BookingNo) from Appointments where SpecialtyId=1 and Date='${date}' and Session=${s} and Status in (1,2)`).split(/\s+/).map(Number);
    const lat = res.map((r) => r.ms);
    const row = {
      C, rep, Q, date, session, ok: ok.length, full: full.length, other: other.length,
      otherCodes: [...new Set(other.map((r) => r.json?.code || r.status || r.err))].join(','),
      dbCount: cnt, distinctNo: dist, overQuota: cnt > Q, dupNo: cnt !== dist,
      p50: r1(pct(lat, 50)), p95: r1(pct(lat, 95)), p99: r1(pct(lat, 99)), max: r1(Math.max(...lat)), mean: r1(mean(lat)),
      wallMs: r1(wall), rps: r1(C / (wall / 1000)),
    };
    out.push(row);
    console.log(JSON.stringify(row));
  }
}
fs.writeFileSync(new URL('./e1_final_result.json', import.meta.url), JSON.stringify(out, null, 2));
