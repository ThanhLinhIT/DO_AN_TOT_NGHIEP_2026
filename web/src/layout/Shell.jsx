import { Component, Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Icon } from '../ui/Icon.jsx';
import { Avatar, Button, Spinner, ToastHost, cn } from '../ui/kit.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useQueueHub } from '../lib/useQueueHub.js';
import { useNow } from '../lib/hooks.js';
import { fmtLongDate, fmtPhone, ROLE_LABEL, SESSION_LABEL, SESSION_TIME, sessionNow } from '../lib/format.js';

export const NAV = {
  Reception: [
    { to: '/reception/checkin', label: 'Check-in & cấp số', icon: 'pulse' },
    { to: '/patients', label: 'Bệnh nhân', icon: 'symptom' },
  ],
  Doctor: [
    { to: '/doctor/queue', label: 'Hàng đợi của tôi', icon: 'users' },
    { to: '/patients', label: 'Bệnh nhân', icon: 'symptom' },
    { to: '/doctor/attach', label: 'Bổ sung kết quả CLS', icon: 'cls' },
  ],
  Admin: [
    { group: 'Nhân sự' },
    { to: '/admin/accounts', label: 'Tài khoản nhân viên', icon: 'users' },
    { to: '/admin/doctors', label: 'Bác sĩ', icon: 'doctor' },
    { group: 'Danh mục' },
    { to: '/admin/specialties', label: 'Chuyên khoa', icon: 'specialty' },
    { to: '/admin/cls-services', label: 'Dịch vụ CLS', icon: 'cls' },
    { group: 'Vận hành' },
    { to: '/admin/shifts', label: 'Lịch trực & ngưỡng', icon: 'schedule' },
    { to: '/admin/transfer', label: 'Chuyển hàng đợi', icon: 'pulse' },
    { to: '/reception/checkin', label: 'Check-in & cấp số', icon: 'check' },
    { to: '/patients', label: 'Bệnh nhân', icon: 'symptom' },
    { group: 'Hệ thống' },
    { to: '/admin/config', label: 'Cấu hình', icon: 'policy' },
  ],
};

/** Biểu trưng: chữ thập y tế trong ô vuông bo góc. */
export function LogoMark({ size = 32, inverse }) {
  return (
    <span className={cn('flex shrink-0 items-center justify-center rounded-lg', inverse ? 'bg-white' : 'bg-primary')} style={{ width: size, height: size }}>
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" fill={inverse ? 'var(--color-primary)' : '#fff'} />
      </svg>
    </span>
  );
}

function SideNav({ user, collapsed, onToggle }) {
  const items = NAV[user.role] || [];
  return (
    <aside className={cn('flex h-full shrink-0 flex-col bg-nav text-white transition-[width] duration-150', collapsed ? 'w-16' : 'w-60')}>
      <div className={cn('flex h-14 shrink-0 items-center gap-3 border-b border-white/10', collapsed ? 'justify-center' : 'px-4')}>
        <LogoMark size={30} inverse />
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold">Phòng khám đa khoa</div>
            <div className="truncate text-xs text-white/60">{user.role === 'Admin' ? 'Quản trị hệ thống' : 'Hệ thống nghiệp vụ'}</div>
          </div>
        )}
      </div>
      <nav aria-label="Điều hướng chính" className="scroll-thin flex flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden p-3">
        {items.map((item, i) => item.group
          ? (collapsed
            ? <div key={i} className="mx-2 my-2 h-px bg-white/10" />
            : <div key={i} className={cn('px-3 pb-1 text-[11px] font-medium text-white/45', i === 0 ? 'pt-1' : 'pt-4')}>{item.group}</div>)
          : (
            <NavLink key={item.to + i} to={item.to} title={collapsed ? item.label : undefined} aria-label={collapsed ? item.label : undefined}
              className={({ isActive }) => cn('relative flex h-9 w-full shrink-0 items-center gap-3 overflow-hidden whitespace-nowrap rounded-md text-sm no-underline transition-colors',
                collapsed ? 'justify-center' : 'px-3',
                isActive ? 'bg-white/12 font-medium text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r before:bg-[#5fb0ff]' : 'text-white/75 hover:bg-nav-hover hover:text-white')}>
              <Icon name={item.icon} size={17} />
              {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
            </NavLink>
          ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <button type="button" onClick={onToggle} aria-label={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'} title={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
          className={cn('flex h-8 w-full items-center gap-3 rounded-md text-[13px] text-white/60 hover:bg-nav-hover hover:text-white', collapsed ? 'justify-center' : 'px-3')}>
          <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={16} />
          {!collapsed && 'Thu gọn'}
        </button>
      </div>
    </aside>
  );
}

const HUB = {
  connected: ['bg-success', 'Trực tuyến', 'Dữ liệu đang đồng bộ thời gian thực'],
  connecting: ['bg-[#d4a017]', 'Đang kết nối', 'Đang kết nối tới máy chủ…'],
  reconnecting: ['bg-[#d4a017]', 'Đang kết nối lại', 'Mất kết nối — đang tự kết nối lại'],
  disconnected: ['bg-danger', 'Mất kết nối', 'Không kết nối được máy chủ thời gian thực'],
};

function SessionInfo() {
  const now = useNow(15_000);
  const s = sessionNow(now);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return (
    <div className="flex min-w-0 items-center gap-3 text-sm">
      <span className={cn('inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 font-medium', s.open ? 'bg-primary-tint text-primary-dark' : 'bg-canvas text-ink-2')}>
        <Icon name="clock" size={15} />
        {s.open ? `Buổi ${SESSION_LABEL[s.session].toLowerCase()} · ${SESSION_TIME[s.session]}` : 'Ngoài giờ khám'}
      </span>
      <span className="num hidden text-ink-2 md:inline"><b className="font-semibold text-ink">{hh}:{mm}</b> · {fmtLongDate(now)}</span>
    </div>
  );
}

function Header({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const hub = useQueueHub({});
  const [dot, label, tip] = HUB[hub] || HUB.disconnected;

  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  return (
    <header className="relative z-50 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-white px-6">
      <SessionInfo />
      <div className="flex items-center gap-4">
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-2" role="status" title={tip}>
          <span className={cn('size-2 rounded-full', dot)} />{label}
        </span>
        <span className="h-6 w-px bg-line" />
        <div className="relative">
          <button type="button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}
            className={cn('flex items-center gap-2.5 rounded-md py-1 pl-1 pr-2 text-left hover:bg-hover', open && 'bg-hover')}>
            <Avatar name={user.fullName} size={32} />
            <span className="hidden leading-tight sm:block">
              <span className="block text-sm font-medium">{(user.role === 'Doctor' ? 'BS. ' : '') + user.fullName}</span>
              <span className="block text-xs text-ink-3">{user.specialtyName || ROLE_LABEL[user.role]}</span>
            </span>
            <Icon name="chevronDown" size={15} className="text-ink-3" />
          </button>
          {open && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
              <div role="menu" className="absolute right-0 top-12 z-20 w-64 rounded-lg border border-line bg-white p-1.5 shadow-pop">
                <div className="px-2.5 pb-2 pt-1.5">
                  <div className="text-sm font-medium">{user.fullName}</div>
                  <div className="text-xs text-ink-3">{ROLE_LABEL[user.role]} · {fmtPhone(user.phone)}</div>
                </div>
                <div className="my-1 h-px bg-line" />
                <button type="button" role="menuitem" onClick={onLogout}
                  className="flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-danger hover:bg-danger-tint">
                  <Icon name="logout" size={16} />Đăng xuất
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/** Thanh cảnh báo khi mất kết nối realtime quá vài giây — nhân viên biết dữ liệu có thể chưa mới. */
function ConnectionBanner() {
  const hub = useQueueHub({});
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (hub === 'connected' || hub === 'connecting') { setShow(false); return undefined; }
    const t = setTimeout(() => setShow(true), 4000);
    return () => clearTimeout(t);
  }, [hub]);
  if (!show) return null;
  return (
    <div role="alert" className="flex items-center gap-3 border-b border-warning/25 bg-warning-tint px-6 py-2 text-sm">
      <Spinner className="size-3.5 text-warning" />
      <span><b className="font-semibold">Mất kết nối thời gian thực.</b> Hệ thống đang tự kết nối lại; dữ liệu trên màn hình có thể chưa được cập nhật.</span>
      <button type="button" onClick={() => window.location.reload()} className="ml-auto font-medium text-primary hover:underline">Tải lại trang</button>
    </div>
  );
}

/** Lỗi hiển thị bất ngờ trong một màn: không làm trắng toàn bộ ứng dụng. */
export class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('UI error', error, info); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto mt-12 max-w-lg rounded-xl border border-line bg-white p-6 shadow-card">
        <div className="flex size-10 items-center justify-center rounded-full bg-danger-tint text-danger"><Icon name="warning" size={20} /></div>
        <h2 className="mt-4 text-lg">Màn hình gặp sự cố hiển thị</h2>
        <p className="mt-1.5 text-sm text-ink-2">
          Dữ liệu đã lưu trên máy chủ không bị ảnh hưởng. Vui lòng tải lại trang. Nếu lỗi lặp lại, báo cho bộ phận kỹ thuật kèm thông tin bên dưới.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md bg-canvas px-3 py-2 font-mono text-xs text-ink-2">{String(this.state.error?.message || this.state.error)}</pre>
        <Button className="mt-4" icon="refresh" onClick={() => window.location.reload()}>Tải lại trang</Button>
      </div>
    );
  }
}

function PageLoading() {
  return <div className="flex items-center gap-2.5 text-sm text-ink-2"><Spinner />Đang tải…</div>;
}

const COLLAPSE_KEY = 'clinic_sidebar_collapsed';

export function Shell() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try { const v = localStorage.getItem(COLLAPSE_KEY); return v != null ? v === '1' : window.innerWidth < 1200; } catch { return window.innerWidth < 1200; }
  });
  function toggle() {
    setCollapsed((c) => { try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1'); } catch { /* bỏ qua */ } return !c; });
  }

  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[3000] focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:shadow-pop">Bỏ qua tới nội dung chính</a>
      <SideNav user={user} collapsed={collapsed} onToggle={toggle} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header user={user} onLogout={logout} />
        <ConnectionBanner />
        <main id="main" className="scroll-thin flex-1 overflow-y-auto px-6 pb-10 pt-6 xl:px-8">
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<PageLoading />}><Outlet /></Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <ToastHost />
    </div>
  );
}

export function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <div className="num text-6xl font-light text-primary/40">404</div>
      <h2 className="mt-2 text-lg">Không tìm thấy trang</h2>
      <p className="mt-1.5 text-sm text-ink-2">Đường dẫn không tồn tại hoặc tài khoản của bạn không có quyền truy cập trang này.</p>
      <NavLink to="/" className="mt-5 inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-white no-underline hover:bg-primary-hover">Về trang chính</NavLink>
    </div>
  );
}
