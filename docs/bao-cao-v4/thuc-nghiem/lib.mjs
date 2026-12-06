// Thư viện dùng chung cho các phép đo hiệu năng (chạy với API cục bộ, CSDL ClinicQueue_Bench).
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

export const BASE = process.env.BASE || 'http://localhost:5199';
const KEY = 'doi-khoa-nay-truoc-khi-trien-khai-that-32-ky-tu-tro-len';
const require = createRequire('E:/Code_Do_An_TN/web/package.json');
export const signalR = require('@microsoft/signalr');

const b64u = (s) => Buffer.from(s).toString('base64url');
export function jwt(uid, role, extra = {}) {
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify({
    uid: String(uid),
    'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name': 'bench',
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': role,
    ...extra,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600, iss: 'clinic-queue', aud: 'clinic-queue',
  }));
  const sig = crypto.createHmac('sha256', KEY).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}
// Bệnh nhân thử nghiệm thứ i (1..2000): pid = 10 + i, uid = 21 + i
export const patientToken = (i) => jwt(21 + i, 'Patient', { pid: String(10 + i) });
export const adminToken = () => jwt(9, 'Admin');
export const receptionToken = () => jwt(10, 'Reception');
export const doctorToken = (doctorId, userId) => jwt(userId, 'Doctor', { did: String(doctorId) });

export async function call(method, path, token, body) {
  const t0 = performance.now();
  let status = 0, json = null, err = null;
  try {
    const r = await fetch(BASE + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    status = r.status;
    const text = await r.text();
    try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  } catch (e) { err = String(e.cause?.code || e.message); }
  return { ms: performance.now() - t0, status, json, err };
}

export function pct(arr, p) {
  if (!arr.length) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[i];
}
export const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
export const r1 = (x) => Math.round(x * 10) / 10;

export function sql(q) {
  return execFileSync('sqlcmd', ['-S', 'localhost\\SQLEXPRESS01', '-E', '-I', '-d', 'ClinicQueue_Bench', '-W', '-h', '-1', '-Q', `set nocount on; ${q}`], { encoding: 'utf8' }).trim();
}

export async function setShift(specialtyId, date, session, doctorIds, maxBookings) {
  const r = await call('PUT', '/api/admin/shifts', adminToken(), { specialtyId, date, session, doctorIds, maxBookings });
  if (r.status >= 300) throw new Error(`setShift ${r.status} ${JSON.stringify(r.json)}`);
}
