import { defineConfig } from '@playwright/test';
import { API_PORT, APP_PORT, WEB_PORT } from './scripts/env.mjs';

// E2E toàn hệ thống: app người bệnh (Flutter web) + web nghiệp vụ (React) + Web API + SignalR + SQL Server.
// Chạy: npm test   (lần đầu build app Flutter web mất vài phút)
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,               // các kịch bản dùng chung một CSDL và một buổi khám
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    channel: process.env.CI ? undefined : 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
  },
  webServer: [
    { command: 'node scripts/start-api.mjs', url: `http://localhost:${API_PORT}/health`, timeout: 240_000, reuseExistingServer: !process.env.CI, stdout: 'pipe' },
    { command: `npm --prefix ../web run dev -- --port ${WEB_PORT} --strictPort`, url: `http://localhost:${WEB_PORT}`, timeout: 120_000, reuseExistingServer: !process.env.CI,
      env: { VITE_API_URL: `http://localhost:${API_PORT}` } },
    { command: 'node scripts/serve-app.mjs', url: `http://localhost:${APP_PORT}`, timeout: 900_000, reuseExistingServer: !process.env.CI },
  ],
});
