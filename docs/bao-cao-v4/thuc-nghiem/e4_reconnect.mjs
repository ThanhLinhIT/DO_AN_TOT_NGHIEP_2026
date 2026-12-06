// E4 — Khôi phục sau mất kết nối (TV-05). Client SignalR cấu hình lịch kết nối lại giống website (0, 2, 5, 10, 15, 30 s)
// cộng cơ chế thử lại 5 s khi lần kết nối đầu thất bại. Song song, một vòng thăm dò /health mỗi 100 ms ghi lại lúc máy chủ
// sống lại. Độ trễ khôi phục = lúc client đã tải lại xong trạng thái − lúc máy chủ sẵn sàng.
import { BASE, signalR, patientToken, call } from './lib.mjs';
import fs from 'node:fs';

const tk = patientToken(1);
const log = [];
const ev = (type, extra = {}) => { const e = { t: Date.now(), type, ...extra }; log.push(e); console.log(JSON.stringify(e)); };
let up = true;
setInterval(async () => {
  try { const r = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(500) }); if (r.ok && !up) { up = true; ev('server_up'); } }
  catch { if (up) { up = false; ev('server_down'); } }
}, 100);

const policy = [0, 2000, 5000, 10000, 15000, 30000];
function build() {
  const c = new signalR.HubConnectionBuilder()
    .withUrl(`${BASE}/hubs/queue`, { accessTokenFactory: () => tk, transport: signalR.HttpTransportType.WebSockets, skipNegotiation: true })
    .withAutomaticReconnect(policy).configureLogging(signalR.LogLevel.None).build();
  c.onreconnecting(() => ev('reconnecting'));
  c.onreconnected(async () => { ev('reconnected'); const r = await call('GET', '/api/patient/visits/current', tk); ev('resynced', { status: r.status }); });
  c.onclose(() => { ev('closed'); setTimeout(startLoop, 5000); });
  return c;
}
let conn;
async function startLoop() {
  conn = build();
  try { await conn.start(); ev('connected'); const r = await call('GET', '/api/patient/visits/current', tk); ev('resynced', { status: r.status }); }
  catch { ev('start_failed'); setTimeout(startLoop, 5000); }
}
await startLoop();
setTimeout(() => { fs.writeFileSync(new URL('./e4_log.json', import.meta.url), JSON.stringify(log, null, 1)); process.exit(0); }, Number(process.env.RUN_S || 240) * 1000);
