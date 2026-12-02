// Xóa CSDL E2E cũ rồi chạy Web API (tự migrate + nạp dữ liệu mẫu).
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { API_PORT, APP_PORT, WEB_PORT, SQL_SERVER, DB_NAME, demoNow } from './env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dropSql = `IF DB_ID('${DB_NAME}') IS NOT NULL BEGIN ALTER DATABASE [${DB_NAME}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${DB_NAME}]; END`;
execFileSync('sqlcmd', ['-S', SQL_SERVER, '-E', '-b', '-Q', dropSql], { stdio: 'inherit' });

const env = {
  ...process.env,
  ASPNETCORE_ENVIRONMENT: 'Development',
  ASPNETCORE_URLS: `http://localhost:${API_PORT}`,
  ConnectionStrings__Default: `Server=${SQL_SERVER};Database=${DB_NAME};Trusted_Connection=True;TrustServerCertificate=True`,
  Clinic__DemoNow: demoNow(),
  Clinic__SeedDemoData: 'true',
  Clinic__AuthRateLimitPerMinute: '200', // bộ kiểm thử đăng nhập nhiều tài khoản từ cùng một máy
  Firebase__CredentialsPath: 'App_Data/__khong_dung_trong_e2e.json', // tắt thông báo đẩy thật
  Clinic__Cors__0: `http://localhost:${WEB_PORT}`,
  Clinic__Cors__1: `http://localhost:${APP_PORT}`,
};
console.log(`[e2e] API ${env.ASPNETCORE_URLS}, DemoNow=${env.Clinic__DemoNow}, DB=${DB_NAME}`);
// Build ra thư mục riêng để không đụng bin/ của API dev có thể đang chạy (file .exe bị khóa trên Windows)
const out = path.join(root, 'e2e/.api-build');
execFileSync('dotnet', ['build', path.join(root, 'backend/src/Clinic.Api'), '-c', 'Debug', '-o', out, '--nologo', '-v', 'q'], { stdio: 'inherit' });
const p = spawn('dotnet', [path.join(out, 'Clinic.Api.dll')], { env, cwd: out, stdio: 'inherit' });
const stop = () => p.kill();
process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('exit', stop);
p.on('exit', (c) => process.exit(c ?? 0));
