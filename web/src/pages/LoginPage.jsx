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
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="flex h-11 shrink-0 items-center gap-2 bg-nav px-4 text-white">
        <LogoMark inverse />
        <span className="text-[13.5px] font-bold">PK Đa khoa</span>
        <span className="text-xs text-white/60">· Hệ thống đặt lịch & hàng đợi khám bệnh</span>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 pt-[12vh]">
        <div className="w-full max-w-[360px] rounded-md border border-line bg-white px-6 py-6">
          <h1 className="text-lg">Đăng nhập nhân viên</h1>
          <p className="mt-0.5 text-[13px] text-ink-2">Dùng số điện thoại và mật khẩu được cấp.</p>

          <form onSubmit={submit} noValidate className="mt-5 space-y-3.5">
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

            <Button type="submit" size="lg" full loading={loading} className="mt-1">{loading ? 'Đang đăng nhập…' : 'Đăng nhập'}</Button>
            <p className="text-center text-xs text-ink-3">Quên mật khẩu hoặc tài khoản bị khóa, vui lòng liên hệ quản trị viên.</p>
          </form>

          {DEMO.length > 0 && (
            <div className="mt-5 border-t border-dashed border-line pt-3.5 text-xs text-ink-2">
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
      <footer className="py-4 text-center text-xs text-ink-3">© 2026 Phòng khám đa khoa · Hệ thống nội bộ dành cho nhân viên</footer>
    </div>
  );
}
