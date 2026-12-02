// Điều khiển app người bệnh (Flutter web). Flutter vẽ giao diện lên canvas; bật lớp ngữ nghĩa (accessibility)
// để có các phần tử DOM theo vai trò / nhãn mà Playwright tìm được.
import { expect } from '@playwright/test';
import { APP, PATIENT_PASSWORD } from './helpers.mjs';

export class PatientApp {
  constructor(page) {
    this.page = page;
    this.screen = page.locator('flt-semantics-host');
  }

  static async open(browser, phone) {
    const context = await browser.newContext({ viewport: { width: 414, height: 896 } });
    const app = new PatientApp(await context.newPage());
    await app.page.goto(APP);
    await app.enableSemantics();
    // Màn đăng nhập có đúng hai ô: số điện thoại, mật khẩu
    const inputs = app.page.locator('flt-semantics-host input');
    await app.type(inputs.nth(0), phone);
    await app.type(inputs.nth(1), PATIENT_PASSWORD);
    await app.tap('Đăng nhập');
    // Trang chủ: thanh điều hướng dưới luôn có "Hành trình" (thẻ đặt lịch chỉ hiện khi chưa có lịch hôm nay)
    await expect(app.screen).toContainText('Hành trình');
    return app;
  }

  async enableSemantics() {
    await this.page.waitForSelector('flt-semantics-placeholder', { state: 'attached', timeout: 60_000 });
    await this.page.evaluate(() => document.querySelector('flt-semantics-placeholder')?.click());
  }

  /** Nhập vào ô; Flutter có thể dựng lại ô khi đổi tiêu điểm nên kiểm tra giá trị đã nhận, chưa nhận thì nhập lại. */
  async type(input, value) {
    await expect(async () => {
      await input.click();
      await input.fill(value);
      await expect(input).toHaveValue(value, { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
  }

  /** Tải lại app (phiên đăng nhập được giữ) — đóng các màn phủ như "Đến lượt bạn". */
  async reload() {
    await this.page.goto(APP);
    await this.enableSemantics();
    await expect(this.screen).toContainText('Hành trình');
  }

  /** Bấm nút theo tên (chuỗi = bắt đầu bằng, RegExp = khớp mẫu). */
  async tap(name) {
    const pattern = typeof name === 'string' ? new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : name;
    await this.page.getByRole('button', { name: pattern }).first().click();
  }

  /** Đặt lịch buổi sáng hôm nay; trả về mã lịch hẹn hiển thị trên phiếu hẹn. */
  async bookMorning(specialty) {
    await this.tap(specialty);
    await this.tap('Buổi sáng');
    await this.tap('Tiếp tục');
    await this.tap('Xác nhận đặt lịch');
    await expect(this.screen).toContainText('Đặt lịch thành công');
    const code = (await this.screen.innerText()).match(/LH\d{10}/)?.[0];
    expect(code, 'mã lịch hẹn trên phiếu').toBeTruthy();
    await this.tap('Về trang chủ');
    return code;
  }

  async openJourney() {
    await this.tap('Hành trình');
  }
}
