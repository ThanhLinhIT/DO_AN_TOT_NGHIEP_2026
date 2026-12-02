// Build app người bệnh (Flutter web) trỏ tới API E2E rồi phục vụ tĩnh.
// Build lại khi chưa có bản build hoặc đặt E2E_REBUILD_APP=1.
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { API_PORT, APP_PORT } from './env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'e2e/.app-build');
if (!existsSync(path.join(out, 'index.html')) || process.env.E2E_REBUILD_APP) {
  console.log('[e2e] flutter build web ...');
  execSync(`flutter build web --release --no-tree-shake-icons --dart-define=API_BASE_URL=http://localhost:${API_PORT} --output "${out}"`,
    { cwd: path.join(root, 'mobile_app'), stdio: 'inherit' });
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.otf': 'font/otf', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
createServer((req, res) => {
  let f = path.join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(out) || !existsSync(f) || statSync(f).isDirectory()) f = path.join(out, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
}).listen(APP_PORT, () => console.log(`[e2e] app http://localhost:${APP_PORT}`));
