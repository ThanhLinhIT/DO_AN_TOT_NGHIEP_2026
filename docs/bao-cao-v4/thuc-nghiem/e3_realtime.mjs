// E3 — Độ trễ cập nhật thời gian thực (TV-04): bác sĩ gọi số → ứng dụng bệnh nhân nhận sự kiện và tải lại trạng thái.
// P bệnh nhân đặt lịch buổi sáng 23/11 (khoa Tai Mũi Họng, 1 bác sĩ), K người đã check-in, tất cả mở kết nối SignalR.
import { call, patientToken, receptionToken, doctorToken, setShift, sql, pct, mean, r1, BASE, signalR } from './lib.mjs';
import fs from 'node:fs';

const P = Number(process.env.P || 300), K = Number(process.env.K || 60), ROUNDS = Number(process.env.ROUNDS || 50);
const SPEC = 4, DOC = 8, DOC_UID = 7, DATE = '2026-11-23';

sql(`update Appointments set Status=3 where PatientId between 11 and 2010 and Status=1`);
sql(`delete from Notifications where PatientId between 11 and 2010; delete from Visits where PatientId between 11 and 2010 and Date='${DATE}'; delete from Appointments where PatientId between 11 and 2010 and Date='${DATE}'`);
await setShift(SPEC, DATE, 'Morning', [DOC], 450);

// 1) Đặt lịch theo lô nhỏ (5 yêu cầu/lô)
const appts = [];
for (let i = 1; i <= P; i += 5) {
  const batch = [];
  for (let k = i; k < i + 5 && k <= P; k++) batch.push(call('POST', '/api/booking/appointments', patientToken(k), { specialtyId: SPEC, date: DATE, session: 'Morning' }).then((r) => ({ k, r })));
  for (const { k, r } of await Promise.all(batch)) {
    if (r.status >= 300) throw new Error(`book ${k}: ${r.status} ${JSON.stringify(r.json)}`);
    appts[k] = r.json;
  }
}
// 2) Check-in K người đầu
for (let k = 1; k <= K; k++) {
  const r = await call('POST', '/api/reception/checkin', receptionToken(), { code: appts[k].code });
  if (r.status >= 300) throw new Error(`checkin ${k}: ${r.status} ${JSON.stringify(r.json)}`);
}
console.log(`booked ${P}, checked-in ${K}`);

// 3) Mở P kết nối SignalR
const visitEvt = new Map();   // patient k -> callback
const fanout = [];            // {round, ms}
let round = 0, tSend = 0;
const conns = [];
for (let k = 1; k <= P; k++) {
  const tk = patientToken(k);
  const c = new signalR.HubConnectionBuilder()
    .withUrl(`${BASE}/hubs/queue`, { accessTokenFactory: () => tk, transport: signalR.HttpTransportType.WebSockets, skipNegotiation: true })
    .configureLogging(signalR.LogLevel.None).build();
  c.on('VisitChanged', () => { const cb = visitEvt.get(k); if (cb) cb(performance.now()); });
  c.on('BookingQueueChanged', () => { if (tSend) fanout.push({ round, ms: performance.now() - tSend }); });
  c.on('Notification', () => {});
  conns.push(c);
}
const tc0 = performance.now();
for (let i = 0; i < conns.length; i += 50) await Promise.all(conns.slice(i, i + 50).map((c) => c.start()));
const connectMs = performance.now() - tc0;
console.log(`connected ${conns.length} in ${r1(connectMs)} ms`);

// 4) Vòng đo: gọi số → đo sự kiện tới bệnh nhân được gọi, rồi tải lại trạng thái
const dt = doctorToken(DOC, DOC_UID);
const rows = [];
const pidToK = (pid) => pid - 10;
for (round = 1; round <= ROUNDS; round++) {
  const q = await call('GET', '/api/doctor/queue', dt);
  const next = q.json.waiting[0];
  if (!next) break;
  const k = pidToK(next.patientId);
  let resolveEvt;
  const evt = new Promise((res) => { resolveEvt = res; });
  visitEvt.set(k, resolveEvt);
  tSend = performance.now();
  const callRes = await call('POST', '/api/doctor/queue/call-next', dt);
  const tEvt = await Promise.race([evt, new Promise((res) => setTimeout(() => res(null), 5000))]);
  const reload = await call('GET', '/api/patient/visits/current', patientToken(k));
  const tShown = performance.now();
  rows.push({ round, httpMs: callRes.ms, eventMs: tEvt ? tEvt - tSend : null, shownMs: tShown - tSend, reloadMs: reload.ms, status: reload.json?.status });
  visitEvt.delete(k);
  await new Promise((r) => setTimeout(r, 300)); // chờ hết sự kiện lan tỏa của vòng này
  tSend = 0;
  const vid = next.id;
  await call('POST', `/api/doctor/visits/${vid}/confirm`, dt);
  await call('POST', `/api/doctor/visits/${vid}/complete`, dt, { conclusion: 'Bench' });
}
await Promise.all(conns.map((c) => c.stop()));

const ev = rows.map((r) => r.eventMs).filter((x) => x != null);
const sh = rows.map((r) => r.shownMs);
const fo = fanout.map((f) => f.ms);
const fanPerRound = fanout.length / rows.length;
const summary = {
  P, K, rounds: rows.length, connectMs: r1(connectMs), missedEvents: rows.filter((r) => r.eventMs == null).length,
  callHttp: { p50: r1(pct(rows.map((r) => r.httpMs), 50)), p95: r1(pct(rows.map((r) => r.httpMs), 95)) },
  event: { p50: r1(pct(ev, 50)), p95: r1(pct(ev, 95)), max: r1(Math.max(...ev)), mean: r1(mean(ev)) },
  shown: { p50: r1(pct(sh, 50)), p95: r1(pct(sh, 95)), max: r1(Math.max(...sh)) },
  fanout: { perRound: r1(fanPerRound), p50: r1(pct(fo, 50)), p95: r1(pct(fo, 95)), max: r1(Math.max(...fo)) },
};
console.log(JSON.stringify(summary, null, 1));
fs.writeFileSync(new URL(`./e3_result_P${P}.json`, import.meta.url), JSON.stringify({ summary, rows }, null, 2));
process.exit(0);
