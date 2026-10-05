import { useState } from 'react';
import { Icon } from '../ui/Icon.jsx';
import { Alert, Button, Field, Input } from '../ui/kit.jsx';
import { useAuth } from '../lib/auth.jsx';
import { describeError } from '../lib/api.js';
import { LogoMark } from '../layout/Shell.jsx';

const LAST_PHONE = 'clinic_last_phone';
// Tài khoản mẫu từ DbSeeder — chỉ hiện khi chạy môi trường phát triển (npm run dev), không có trong bản build triển khai
const DEMO = import.meta.env.DEV
  ? [{ label: 'Tiếp nhận', phone: '0901111222' }, { label: 'Bác sĩ BS01', phone: '0902222111' }, { label: 'Quản trị', phone: '0900000001' }]
  : [];

const FEATURES = [
  'Check-in bằng mã QR, cấp số thứ tự tự động',
  'Phân bác sĩ theo tải thực tế của từng buổi',
  'Hàng đợi cập nhật thời gian thực cho bác sĩ và bệnh nhân',
];

export default function LoginPage() {
  const { login } = useAuth();
  const [phone, setPhone] = useState(() => { try { return localStorage.getItem(LAST_PHONE) || ''; } catch { return ''; } });
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [caps, setCaps] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErr, setFieldErr] = useState({});
  const [err, setErr] = useState(null);

  async function submit(e) {
    e.preventDefault();
    const p = phone.replace(/\s+/g, '');
    const fe = {};
    if (!p) fe.phone = 'Nhập số điện thoại đăng nhập';
    else if (!/^0\d{9}$/.test(p)) fe.phone = 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0';
    if (!pw) fe.pw = 'Nhập mật khẩu';
    setFieldErr(fe);
    if (Object.keys(fe).length) return;
    setErr(null); setLoading(true);
    try {
      await login(p, pw);
      try { localStorage.setItem(LAST_PHONE, p); } catch { /* bỏ qua */ }
    } catch (ex) {
      setErr(describeError(ex, 'Đăng nhập không thành công'));
      setPw('');
      setLoading(false);
    }
  }
  const checkCaps = (e) => setCaps(e.getModifierState?.('CapsLock'));

  return (
    <div className="flex min-h-screen bg-white">
      <aside className="hidden w-[42%] max-w-[560px] flex-col justify-between bg-nav p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <LogoMark size={40} inverse />
          <div className="leading-tight">
            <div className="text-base font-semibold">Phòng khám đa khoa</div>
            <div className="text-xs text-white/60">Hệ thống đặt lịch & hàng đợi khám bệnh</div>
          </div>
        </div>
        <div>
          <h1 className="text-[32px] font-light leading-tight">Tiếp đón theo lịch hẹn,<br />khám đúng lượt.</h1>
          <ul className="mt-8 space-y-3 text-sm text-white/80">
            {FEATURES.map((t) => (
              <li key={t} className="flex items-start gap-3">
                <Icon name="check" size={16} strokeWidth={2.2} className="mt-0.5 shrink-0 text-[#5fb0ff]" />{t}
              </li>
            ))}
          </ul>
        </div>
        <div className="text-xs text-white/50">© 2026 Phòng khám đa khoa · Hệ thống nội bộ dành cho nhân viên</div>
      </aside>

      <main className="flex flex-1 items-center justify-center bg-canvas p-6 sm:p-10">
        <div className="w-full max-w-[400px] rounded-2xl border border-line bg-white p-8 shadow-pop">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <LogoMark size={32} />
            <span className="text-sm font-semibold">Phòng khám đa khoa</span>
          </div>
          <h2 className="text-2xl">Đăng nhập</h2>
          <p className="mt-1 text-sm text-ink-2">Dùng số điện thoại và mật khẩu được cấp.</p>

          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            {err && (
              <Alert tone="danger" title={err.title}>
                {err.message}
                {err.ref && <div className="mt-1 font-mono text-xs text-ink-3">{err.ref}</div>}
              </Alert>
            )}
            <Field label="Số điện thoại" error={fieldErr.phone}>
              <Input value={phone} autoFocus={!phone} inputMode="tel" autoComplete="username" name="username" size="lg"
                onChange={(e) => { setPhone(e.target.value); setFieldErr((s) => ({ ...s, phone: undefined })); }} placeholder="0901 234 567" />
            </Field>
            <Field label="Mật khẩu" error={fieldErr.pw} hint={caps ? 'Caps Lock đang bật' : undefined}>
              <div className="relative">
                <Input type={showPw ? 'text' : 'password'} value={pw} autoFocus={!!phone} autoComplete="current-password" name="password" size="lg"
                  onChange={(e) => { setPw(e.target.value); setFieldErr((s) => ({ ...s, pw: undefined })); }} onKeyUp={checkCaps} onKeyDown={checkCaps}
                  placeholder="Nhập mật khẩu" className="pr-11" />
                <button type="button" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={showPw} title={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-ink-3 hover:bg-hover hover:text-ink">
                  <Icon name="eye" size={17} />
                </button>
              </div>
            </Field>

            <Button type="submit" size="xl" full loading={loading} className="mt-2">{loading ? 'Đang đăng nhập…' : 'Đăng nhập'}</Button>
            <p className="text-center text-xs text-ink-3">Quên mật khẩu hoặc tài khoản bị khóa, vui lòng liên hệ quản trị viên.</p>
          </form>

          {DEMO.length > 0 && (
            <div className="mt-6 border-t border-dashed border-line pt-4 text-xs text-ink-2">
              <div className="mb-2">Môi trường phát triển — tài khoản mẫu, mật khẩu <span className="font-mono text-ink">clinic@2026</span></div>
              <div className="flex flex-wrap gap-2">
                {DEMO.map((d) => (
                  <button key={d.phone} type="button" onClick={() => { setPhone(d.phone); setPw('clinic@2026'); setErr(null); setFieldErr({}); }}
                    className="h-7 rounded-md border border-line px-2.5 font-medium text-primary hover:border-primary/40 hover:bg-primary-tint">
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
