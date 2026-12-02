// Chụp ảnh màn hình cho tài liệu / quyển thuyết minh từ giao diện thật (không phải bộ kiểm thử).
// Chạy: npx playwright test --config playwright.shots.config.mjs
import base from './playwright.config.mjs';
export default { ...base, testDir: './shots', reporter: 'list' };
