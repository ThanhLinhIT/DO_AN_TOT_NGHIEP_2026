// E2 — Tải đọc: C người dùng ảo liên tục gọi các API được dùng nhiều nhất (theo dõi tiến độ, lượt khám hiện tại,
// hàng đợi bác sĩ, danh sách chờ check-in) trong D giây. Dùng dữ liệu còn lại sau E3 (khoa TMH, 23/11 sáng).
import { call, patientToken, receptionToken, doctorToken, sql, pct, mean, r1 } from './lib.mjs';
import fs from 'node:fs';

const D = Number(process.env.D || 20) * 1000;
const levels = (process.env.LEVELS || '25,50,100,200').split(',').map(Number);
const rowsDb = sql(`select a.Id, a.PatientId from Appointments a where a.PatientId between 11 and 2010 and a.Date='2026-11-23' and a.Status=1`)
  .split(/\r?\n/).map((l) => l.trim().split(/\s+/).map(Number)).filter((x) => x.length === 2);
const dt = doctorToken(8, 7), rt = receptionToken();
const out = [];
for (const C of levels) {
  const lat = { progress: [], current: [], queue: [], pending: [] };
  let n = 0, errors = 0;
  const end = performance.now() + D;
  const t0 = performance.now();
  await Promise.all(Array.from({ length: C }, async (_, u) => {
    const [apptId, pid] = rowsDb[u % rowsDb.length];
    const pt = patientToken(pid - 10);
    let j = 0;
    while (performance.now() < end) {
      // Tỉ lệ: 50% tiến độ đặt lịch, 30% lượt khám hiện tại, 10% hàng đợi bác sĩ, 10% danh sách chờ quầy
      const x = (u + j++) % 10;
      const [kind, r] = x < 5 ? ['progress', await call('GET', `/api/booking/appointments/${apptId}/progress`, pt)]
        : x < 8 ? ['current', await call('GET', '/api/patient/visits/current', pt)]
        : x < 9 ? ['queue', await call('GET', '/api/doctor/queue', dt)]
        : ['pending', await call('GET', '/api/reception/pending', rt)];
      n++;
      if (r.status >= 400 || r.err) errors++;
      lat[kind].push(r.ms);
    }
  }));
  const wall = (performance.now() - t0) / 1000;
  const all = Object.values(lat).flat();
  const row = {
    C, requests: n, rps: r1(n / wall), errors, errRate: r1((100 * errors) / n),
    p50: r1(pct(all, 50)), p95: r1(pct(all, 95)), p99: r1(pct(all, 99)), mean: r1(mean(all)),
    byKind: Object.fromEntries(Object.entries(lat).map(([k, v]) => [k, { p50: r1(pct(v, 50)), p95: r1(pct(v, 95)) }])),
  };
  out.push(row);
  console.log(JSON.stringify(row));
}
fs.writeFileSync(new URL('./e2_result.json', import.meta.url), JSON.stringify(out, null, 2));
