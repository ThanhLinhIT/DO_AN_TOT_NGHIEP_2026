import { Component, Fragment, Suspense, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../ui/Icon.jsx';
import { Button, Field, Input, Kbd, Modal, Spinner, ToastHost, cn, showToast } from '../ui/kit.jsx';
import { useAuth } from '../lib/auth.jsx';
import { api, describeError } from '../lib/api.js';
import { syncServerClock } from '../lib/serverClock.js';
import { useQueueHub } from '../lib/useQueueHub.js';
import { useNow } from '../lib/hooks.js';
import { fmtDate, fmtPhone, queueNo, ROLE_LABEL, SESSION_LABEL, SESSION_TIME, sessionNow } from '../lib/format.js';

/**
 * Điều hướng theo vai trò. Mục có `children` là menu thả xuống (nhóm chức năng quản trị);
 * không dùng thanh bên trái để vùng làm việc rộng tối đa.
 */
export const NAV = {
  Reception: [
    { to: '/reception/checkin', label: 'Check-in & cấp số' },
    { to: '/reception/register', label: 'Đăng ký khám tại quầy' },
    { to: '/patients', label: 'Bệnh nhân' },
    { to: '/display', label: 'Màn hình gọi số' },
  ],
  Doctor: [
    { to: '/doctor/queue', label: 'Hàng đợi' },
    { to: '/patients', label: 'Bệnh nhân' },
  ],
  ClsTech: [
    { to: '/cls/worklist', label: 'Danh sách chờ cận lâm sàng' },
  ],
  Admin: [
    { label: 'Nhân sự', children: [
      { to: '/admin/accounts', label: 'Tài khoản nhân viên', desc: 'Tạo, sửa, khóa tài khoản đăng nhập' },
      { to: '/admin/doctors', label: 'Bác sĩ', desc: 'Hồ sơ bác sĩ, chức danh, chuyên khoa' },
    ] },
    { label: 'Danh mục', children: [
      { to: '/admin/specialties', label: 'Chuyên khoa', desc: 'Chuyên khoa hiển thị khi đặt lịch' },
      { to: '/admin/cls-services', label: 'Dịch vụ CLS', desc: 'Danh mục xét nghiệm, chẩn đoán hình ảnh' },
    ] },
    { label: 'Vận hành', children: [
      { to: '/admin/shifts', label: 'Lịch trực & ngưỡng', desc: 'Xếp bác sĩ trực, ngưỡng lượt đặt mỗi buổi' },
      { to: '/admin/transfer', label: 'Chuyển hàng đợi', desc: 'Xử lý bác sĩ nghỉ đột xuất giữa buổi' },
      { to: '/reception/checkin', label: 'Check-in & cấp số', desc: 'Thao tác thay quầy tiếp nhận' },
      { to: '/reception/register', label: 'Đăng ký khám tại quầy', desc: 'Người bệnh không đặt lịch trước' },
      { to: '/patients', label: 'Bệnh nhân', desc: 'Tra cứu hồ sơ, lịch sử khám' },
      { to: '/display', label: 'Màn hình gọi số', desc: 'Mở trên TV sảnh chờ: hiện số, đọc loa' },
    ] },
    { label: 'Hệ thống', children: [
      { to: '/admin/config', label: 'Tham số hệ thống', desc: 'Giờ có mặt, đến trễ, vắng mặt, thông báo, dung lượng file' },
    ] },
  ],
};

/** Phím tắt hiện ở thanh trạng thái theo màn đang mở. */
const HINTS = [
  [/^\/reception\/checkin/, [['F2', 'Nhập mã'], ['F4', 'Camera'], ['Ctrl+P', 'In phiếu']]],
  [/^\/doctor\/queue/, [['F9', 'Gọi số tiếp theo']]],
  [/^\/cls\/worklist/, [['F2', 'Nhập mã'], ['F4', 'Camera']]],
  [/^\/doctor\/visits\//, [['Ctrl+S', 'Lưu nháp'], ['Esc', 'Về hàng đợi']]],
  [/^\/patients/, [['/', 'Tìm bệnh nhân']]],
];

/** Biểu trưng: chữ thập y tế trong ô vuông. */
export function LogoMark({ size = 26, inverse }) {
  return (
    <span className={cn('flex shrink-0 items-center justify-center rounded-[5px]', inverse ? 'bg-white' : 'bg-primary')} style={{ width: size, height: size }}>
      <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" fill={inverse ? 'var(--color-primary)' : '#fff'} />
      </svg>
    </span>
  );
}

/* ---------- Gợi ý phím tắt do màn đang mở quyết định ---------- */
const HintsCtx = createContext(null);

/**
 * Màn gọi hook này để thay gợi ý phím tắt mặc định ở thanh trạng thái (ví dụ phiếu đã hoàn tất không còn Ctrl+S).
 * hints: [['Esc', 'Về hàng đợi'], …]; null = dùng mặc định theo đường dẫn.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useStatusHints(hints) {
  const set = useContext(HintsCtx);
  const key = JSON.stringify(hints);
  useEffect(() => {
    set?.(hints);
    return () => set?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set, key]);
}

/* ---------- Tab bệnh nhân đang mở (bác sĩ) ---------- */
const OpenVisitsCtx = createContext(null);
const OPEN_KEY = 'clinic_open_visits';

function useOpenVisitsState() {
  const [list, setList] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(OPEN_KEY) || '[]'); } catch { return []; }
  });
  useEffect(() => {
    try { sessionStorage.setItem(OPEN_KEY, JSON.stringify(list)); } catch { /* bỏ qua */ }
  }, [list]);
  const upsert = useCallback((v) => setList((p) => {
    const i = p.findIndex((x) => x.id === v.id);
    if (i < 0) return [...p, v].slice(-6);
    const same = p[i].no === v.no && p[i].name === v.name && p[i].allergy === v.allergy;
    return same ? p : p.map((x) => (x.id === v.id ? v : x));
  }), []);
  const remove = useCallback((id) => setList((p) => p.filter((x) => x.id !== id)), []);
  return useMemo(() => ({ list, upsert, remove }), [list, upsert, remove]);
}

/**
 * Màn khám gọi hook này để bệnh nhân đang mở hiện thành tab trên thanh điều hướng.
 * visit: { id, queueNumber, patientName, allergyNote } — bỏ qua khi chưa tải xong.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useOpenVisitTab(visit) {
  const ctx = useContext(OpenVisitsCtx);
  const upsert = ctx?.upsert;
  const id = visit?.id;
  const no = visit?.queueNumber;
  const name = visit?.patientName;
  const allergy = visit?.allergyNote || '';
  useEffect(() => {
    if (upsert && id != null) upsert({ id, no, name, allergy });
  }, [upsert, id, no, name, allergy]);
  return ctx;
}

function PatientTabs() {
  const ctx = useContext(OpenVisitsCtx);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (!ctx?.list.length) return <div className="flex-1" />;
  const activeId = pathname.match(/^\/doctor\/visits\/([^/]+)/)?.[1];
  function close(v) {
    ctx.remove(v.id);
    if (String(v.id) === activeId) navigate('/doctor/queue');
  }
  return (
    <div className="ml-1 flex min-w-0 flex-1 items-end gap-0.5 overflow-hidden border-l border-white/12 pl-2">
      {ctx.list.map((v) => {
        const on = String(v.id) === activeId;
        return (
          <div key={v.id} className={cn('group flex h-9 min-w-[96px] max-w-[220px] shrink items-center rounded-t-md',
            on ? 'bg-canvas text-ink' : 'bg-white/6 text-white/85 hover:bg-nav-hover')}>
            <button type="button" onClick={() => navigate(`/doctor/visits/${v.id}`)} title={`${v.name} — số ${queueNo(v.no)}`}
              className="flex h-full min-w-0 items-center gap-1.5 pl-2.5 pr-1">
              <span className={cn('num text-xs font-bold', on ? 'text-primary-dark' : 'text-[#9fd0ff]')}>{queueNo(v.no)}</span>
              <span className={cn('truncate text-[13px]', on ? 'font-semibold' : 'font-medium')}>{v.name}</span>
              {v.allergy && <span title={`Dị ứng: ${v.allergy}`} className="size-1.5 shrink-0 rounded-full bg-[#ff7b84]" />}
            </button>
            <button type="button" onClick={() => close(v)} aria-label={`Đóng ${v.name}`} title="Đóng tab"
              className="mr-1 flex size-[22px] shrink-0 items-center justify-center rounded-sm opacity-60 hover:opacity-100">
              <Icon name="x" size={12} strokeWidth={2.2} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Thanh điều hướng ngang ---------- */
function NavGroup({ item, open, onToggle, onClose }) {
  const { pathname } = useLocation();
  const on = item.children.some((c) => pathname.startsWith(c.to));
  return (
    <div className="relative h-full">
      <button type="button" onClick={onToggle} aria-haspopup="menu" aria-expanded={open}
        className={cn('relative inline-flex h-full items-center gap-1.5 px-3 text-[13.5px] hover:bg-nav-hover',
          on ? 'font-semibold text-white' : 'font-medium text-white/78', open && 'bg-nav-hover')}>
        {item.label}
        <Icon name="chevronDown" size={13} className="opacity-70" />
        {on && <span className="absolute inset-x-2.5 bottom-0 h-[3px] rounded-t-sm bg-[#5fb0ff]" />}
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-30 min-w-[280px] rounded-b-md border border-t-0 border-line bg-white p-1 shadow-pop">
          {item.children.map((c) => (
            <NavLink key={c.to} to={c.to} role="menuitem" onClick={onClose}
              className={({ isActive }) => cn('block rounded-sm px-2.5 py-2 no-underline hover:bg-hover', isActive && 'bg-primary-tint')}>
              {({ isActive }) => (
                <>
                  <div className={cn('text-[13.5px] font-medium', isActive ? 'text-primary-dark' : 'text-ink')}>{c.label}</div>
                  {c.desc && <div className="mt-px text-xs text-ink-3">{c.desc}</div>}
                </>
              )}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

function SessionChip() {
  const now = useNow(15_000);
  const s = sessionNow(now);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return (
    <div className="hidden items-center gap-2 px-2.5 text-[12.5px] text-white/85 xl:flex">
      <span className="rounded-sm bg-white/12 px-2 py-0.5 font-medium">
        {s.open ? `${SESSION_LABEL[s.session]} · ${SESSION_TIME[s.session].replace(/\s/g, '')}` : 'Ngoài giờ khám'}
      </span>
      <span className="num"><b className="font-semibold text-white">{hh}:{mm}</b> · {fmtDate(now)}</span>
    </div>
  );
}

/** Nhân viên tự đổi mật khẩu (tối thiểu 8 ký tự, khác mật khẩu cũ — kiểm tra ở máy chủ). */
function ChangePasswordModal({ open, onClose }) {
  const empty = { current: '', next: '', confirm: '' };
  const [f, setF] = useState(empty);
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setF(empty); setErr({}); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErr((x) => ({ ...x, [k]: undefined, server: undefined })); };

  async function submit(e) {
    e.preventDefault();
    const x = {};
    if (!f.current) x.current = 'Nhập mật khẩu hiện tại';
    if (f.next.length < 8) x.next = 'Tối thiểu 8 ký tự';
    else if (f.next === f.current) x.next = 'Phải khác mật khẩu hiện tại';
    if (f.confirm !== f.next) x.confirm = 'Không khớp với mật khẩu mới';
    setErr(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    try {
      await api.post('/auth/change-password', { currentPassword: f.current, newPassword: f.next });
      showToast({ type: 'success', msg: 'Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới.' });
      onClose();
    } catch (ex) {
      if (ex.code === 'WRONG_PASSWORD') setErr({ current: ex.message });
      else if (ex.code === 'WEAK_PASSWORD') setErr({ next: ex.message });
      else setErr({ server: describeError(ex).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} width={420} title="Đổi mật khẩu" subtitle="Mật khẩu mới có ít nhất 8 ký tự"
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Hủy bỏ</Button>
        <Button type="submit" form="change-pw" loading={busy}>Đổi mật khẩu</Button></>}>
      <form id="change-pw" onSubmit={submit} className="space-y-3">
        {err.server && <p className="text-[13px] text-danger">{err.server}</p>}
        <Field label="Mật khẩu hiện tại" required error={err.current}>
          <Input type="password" autoComplete="current-password" value={f.current} onChange={set('current')} autoFocus />
        </Field>
        <Field label="Mật khẩu mới" required error={err.next}>
          <Input type="password" autoComplete="new-password" value={f.next} onChange={set('next')} />
        </Field>
        <Field label="Nhập lại mật khẩu mới" required error={err.confirm}>
          <Input type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} />
        </Field>
      </form>
    </Modal>
  );
}

function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  const name = (user.role === 'Doctor' ? 'BS. ' : '') + user.fullName;
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}
        className={cn('flex h-[34px] items-center gap-2 rounded-md px-2 text-left text-white hover:bg-nav-hover', open && 'bg-nav-hover')}>
        <span className="leading-tight">
          <span className="block text-[13px] font-medium">{name}</span>
          <span className="block text-[11px] text-white/60">{user.specialtyName || (user.clsGroup ? `KTV · ${user.clsGroup}` : ROLE_LABEL[user.role])}</span>
        </span>
        <Icon name="chevronDown" size={13} className="opacity-70" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 top-10 z-20 w-60 rounded-md border border-line bg-white p-1 text-ink shadow-pop">
            <div className="px-2.5 pb-2 pt-1.5">
              <div className="text-[13.5px] font-medium">{user.fullName}</div>
              <div className="text-xs text-ink-3">{ROLE_LABEL[user.role]} · {fmtPhone(user.phone)}</div>
            </div>
            <div className="my-1 h-px bg-line" />
            <button type="button" role="menuitem" onClick={() => { setOpen(false); setPwOpen(true); }}
              className="flex h-8 w-full items-center gap-2 rounded-sm px-2.5 text-left text-[13.5px] hover:bg-hover">
              <Icon name="lock" size={15} />Đổi mật khẩu
            </button>
            <button type="button" role="menuitem" onClick={onLogout}
              className="flex h-8 w-full items-center gap-2 rounded-sm px-2.5 text-left text-[13.5px] text-danger hover:bg-danger-tint">
              <Icon name="logout" size={15} />Đăng xuất
            </button>
          </div>
        </>
      )}
      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
    </div>
  );
}

function TopNav({ user, onLogout }) {
  const [open, setOpen] = useState(null);
  const { pathname } = useLocation();
  useEffect(() => {
    if (open == null) return undefined;
    const esc = (e) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  const items = NAV[user.role] || [];
  const inVisit = pathname.startsWith('/doctor/visits/');
  return (
    <header className="relative z-50 flex h-11 shrink-0 items-stretch bg-nav text-white">
      {open != null && <div className="fixed inset-0 z-20" onClick={() => setOpen(null)} />}
      <div className="flex shrink-0 items-center gap-2 whitespace-nowrap border-r border-white/10 pl-3 pr-3.5">
        <LogoMark inverse />
        <div className="leading-tight">
          <div className="text-[13.5px] font-bold">PK Đa khoa</div>
          <div className="text-[11px] text-white/60">{user.role === 'Admin' ? 'Quản trị hệ thống' : user.role === 'Doctor' ? 'Phân hệ bác sĩ' : user.role === 'ClsTech' ? 'Phân hệ cận lâm sàng' : 'Phân hệ tiếp nhận'}</div>
        </div>
      </div>
      <nav aria-label="Điều hướng chính" className="relative z-25 flex shrink-0 items-stretch whitespace-nowrap px-1">
        {items.map((it, i) => it.children
          ? <NavGroup key={it.label} item={it} open={open === i} onToggle={() => setOpen(open === i ? null : i)} onClose={() => setOpen(null)} />
          : (
            <NavLink key={it.to} to={it.to}
              className={({ isActive }) => cn('relative inline-flex h-full items-center px-3 text-[13.5px] no-underline hover:bg-nav-hover',
                isActive && !inVisit ? 'font-semibold text-white' : 'font-medium text-white/78')}>
              {({ isActive }) => <>{it.label}{isActive && !inVisit && <span className="absolute inset-x-2.5 bottom-0 h-[3px] rounded-t-sm bg-[#5fb0ff]" />}</>}
            </NavLink>
          ))}
      </nav>
      {user.role === 'Doctor' ? <PatientTabs /> : <div className="flex-1" />}
      <div className="relative z-25 flex shrink-0 items-center gap-1 whitespace-nowrap pl-2 pr-2">
        <SessionChip />
        <UserMenu user={user} onLogout={onLogout} />
      </div>
    </header>
  );
}

/* ---------- Thanh trạng thái dưới đáy ---------- */
const HUB = {
  connected: ['bg-success', 'Trực tuyến', 'Dữ liệu đang đồng bộ thời gian thực'],
  connecting: ['bg-[#d4a017]', 'Đang kết nối', 'Đang kết nối tới máy chủ…'],
  reconnecting: ['bg-[#d4a017]', 'Đang kết nối lại', 'Mất kết nối — đang tự kết nối lại'],
  disconnected: ['bg-danger', 'Mất kết nối', 'Không kết nối được máy chủ thời gian thực'],
};

function StatusBar({ user, override }) {
  const hub = useQueueHub({});
  const { pathname } = useLocation();
  const [dot, label, tip] = HUB[hub] || HUB.disconnected;
  const hints = override || HINTS.find(([re]) => re.test(pathname))?.[1] || [];
  const left = [
    <span key="who">{user.role === 'Doctor' ? `BS. ${user.fullName}${user.specialtyName ? ` · ${user.specialtyName}` : ''}` : user.role === 'ClsTech' && user.clsGroup ? `${ROLE_LABEL.ClsTech} · ${user.clsGroup}` : ROLE_LABEL[user.role]}</span>,
    <span key="hub" role="status" title={tip} className="inline-flex items-center gap-1.5"><span className={cn('size-[7px] rounded-full', dot)} />{label}</span>,
  ];
  const right = hints.map(([k, t]) => <span key={k} className="inline-flex items-center gap-1.5"><Kbd className="h-4 px-1 text-[10.5px]">{k}</Kbd>{t}</span>);
  const sep = (arr) => arr.map((n, i) => <Fragment key={i}>{i > 0 && <span className="h-3 w-px bg-line-strong" />}{n}</Fragment>);
  return (
    <footer className="flex h-[26px] shrink-0 items-center gap-2.5 overflow-hidden whitespace-nowrap border-t border-line bg-[#e9eef3] px-3 text-xs text-ink-2">
      {sep(left)}
      <div className="flex-1" />
      {sep(right)}
    </footer>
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
    <div role="alert" className="flex items-center gap-3 border-b border-warning/25 bg-warning-tint px-5 py-1.5 text-[13px]">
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
      <div className="mx-auto mt-12 max-w-lg rounded-md border border-line bg-white p-5">
        <h2 className="text-base text-danger">Màn hình gặp sự cố hiển thị</h2>
        <p className="mt-1.5 text-[13.5px] text-ink-2">
          Dữ liệu đã lưu trên máy chủ không bị ảnh hưởng. Vui lòng tải lại trang. Nếu lỗi lặp lại, báo cho bộ phận kỹ thuật kèm thông tin bên dưới.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-sm bg-canvas px-3 py-2 font-mono text-xs text-ink-2">{String(this.state.error?.message || this.state.error)}</pre>
        <Button className="mt-4" icon="refresh" onClick={() => window.location.reload()}>Tải lại trang</Button>
      </div>
    );
  }
}

function PageLoading() {
  return <div className="flex items-center gap-2.5 p-5 text-[13.5px] text-ink-2"><Spinner />Đang tải…</div>;
}

/** Màn tự quản lý bố cục toàn khung (thanh công cụ dính trên, cột cuộn riêng). */
const FULL_BLEED = [/^\/reception\/checkin/, /^\/doctor\/visits\//];

export function Shell() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const openVisits = useOpenVisitsState();
  const [hints, setHints] = useState(null);
  const full = FULL_BLEED.some((re) => re.test(pathname));
  // Giờ máy chủ + khung buổi: đồng bộ khi vào và mỗi 5 phút (máy trạm có thể lệch giờ; demo dùng Clinic:DemoNow)
  useEffect(() => {
    const sync = () => syncServerClock().catch(() => { /* giữ giờ máy trạm, lần sau thử lại */ });
    sync();
    const t = setInterval(sync, 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  function onLogout() {
    try { sessionStorage.removeItem(OPEN_KEY); } catch { /* bỏ qua */ }
    logout();
  }

  return (
    <HintsCtx.Provider value={setHints}>
    <OpenVisitsCtx.Provider value={openVisits}>
      <div className="flex h-screen flex-col overflow-hidden bg-canvas">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[3000] focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:shadow-pop">Bỏ qua tới nội dung chính</a>
        <TopNav user={user} onLogout={onLogout} />
        <ConnectionBanner />
        <main id="main" className={cn('min-h-0 flex-1', full ? 'flex flex-col overflow-hidden' : 'scroll-thin overflow-y-auto px-5 pb-6 pt-3.5')}>
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<PageLoading />}><Outlet /></Suspense>
          </ErrorBoundary>
        </main>
        <StatusBar user={user} override={hints} />
        <ToastHost />
      </div>
    </OpenVisitsCtx.Provider>
    </HintsCtx.Provider>
  );
}

export function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <div className="num text-5xl font-light text-ink-3">404</div>
      <h2 className="mt-2 text-base">Không tìm thấy trang</h2>
      <p className="mt-1.5 text-[13.5px] text-ink-2">Đường dẫn không tồn tại hoặc tài khoản của bạn không có quyền truy cập trang này.</p>
      <NavLink to="/" className="mt-4 inline-flex h-[34px] items-center rounded-md bg-primary px-3.5 text-[13.5px] font-medium text-white no-underline hover:bg-primary-hover">Về trang chính</NavLink>
    </div>
  );
}
