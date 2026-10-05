// Bộ thành phần giao diện dùng chung (xem web/DESIGN.md).
// Mọi màn hình chỉ dùng các thành phần này để giữ nhất quán.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Icon } from './Icon.jsx';
import { APPT_STATUS, VISIT_STATUS } from '../lib/format.js';
import { describeError } from '../lib/api.js';

export const cn = (...a) => twMerge(clsx(a));

/* ---------- Avatar ---------- */
function initials(name = '') {
  const p = name.trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '';
  return ((p.length > 1 ? p[p.length - 2][0] : '') + p[p.length - 1][0]).toUpperCase();
}
export function Avatar({ name = '', size = 32, className }) {
  return (
    <div aria-hidden className={cn('flex shrink-0 items-center justify-center rounded-full bg-primary-tint font-semibold text-primary-dark', className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      {initials(name)}
    </div>
  );
}

/* ---------- Tag ---------- */
const BADGE = {
  gray: 'bg-[#eef2f6] text-ink-2',
  blue: 'bg-primary-tint text-primary-dark',
  cyan: 'bg-primary-tint text-primary-dark',
  green: 'bg-success-tint text-success',
  yellow: 'bg-warning-tint text-warning',
  orange: 'bg-orange-tint text-orange',
  red: 'bg-danger-tint text-danger',
  violet: 'bg-violet-tint text-violet',
};
export function Badge({ children, variant = 'gray', icon, dot, className, size = 'md' }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-sm font-medium',
      size === 'sm' ? 'h-5 px-1.5 text-[11px]' : 'h-6 px-2 text-xs', BADGE[variant] || BADGE.gray, className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {icon && <Icon name={icon} size={12} strokeWidth={2} />}
      {children}
    </span>
  );
}
export function StatusBadge({ map, value, size }) {
  const m = (map === 'appt' ? APPT_STATUS : VISIT_STATUS)[value];
  if (!m) return <Badge size={size}>{value}</Badge>;
  return <Badge size={size} variant={m.variant} icon={m.icon} dot={!m.icon}>{m.label}</Badge>;
}

/* ---------- Spinner / Kbd ---------- */
export function Spinner({ className }) {
  return <span aria-hidden className={cn('inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent opacity-80', className)} />;
}
export function Kbd({ children, className }) {
  return <kbd className={cn('inline-flex h-5 items-center rounded-sm border border-line bg-canvas px-1.5 font-mono text-[11px] text-ink-2', className)}>{children}</kbd>;
}

/* ---------- Button ---------- */
const BTN_VARIANT = {
  primary: 'bg-primary text-white shadow-card hover:bg-primary-hover active:bg-primary-dark',
  secondary: 'border-line-strong bg-white text-ink shadow-card hover:bg-hover',
  outline: 'border-primary/40 bg-white text-primary hover:border-primary hover:bg-primary-tint',
  ghost: 'text-primary hover:bg-primary-tint',
  success: 'bg-success text-white shadow-card hover:bg-success-hover',
  danger: 'bg-danger text-white shadow-card hover:bg-danger-hover',
  dangerOutline: 'border-danger/40 bg-white text-danger hover:border-danger hover:bg-danger-tint',
  warningOutline: 'border-warning/40 bg-white text-warning hover:border-warning hover:bg-warning-tint',
};
const BTN_SIZE = {
  sm: 'h-8 gap-1.5 px-3 text-[13px]',
  md: 'h-9 gap-2 px-3.5 text-sm',
  lg: 'h-10 gap-2 px-4 text-sm',
  xl: 'h-11 gap-2 px-5 text-[15px]',
};
const ICON_SIZE = { sm: 15, md: 16, lg: 17, xl: 18 };

/** kbd: phím tắt — hiện trong tooltip của trình duyệt, không chiếm chỗ trên nút. */
export function Button({ variant = 'primary', size = 'md', icon, iconRight, children, loading, full, className, disabled, type = 'button', kbd, title, ...rest }) {
  return (
    <button type={type} disabled={disabled || loading} title={title ?? (kbd ? `Phím tắt: ${kbd}` : undefined)} {...rest}
      className={cn('inline-flex select-none items-center justify-center whitespace-nowrap rounded-md border border-transparent font-medium transition-colors duration-100',
        'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/30',
        'disabled:pointer-events-none disabled:opacity-50',
        BTN_VARIANT[variant] || BTN_VARIANT.primary, BTN_SIZE[size], full && 'w-full', className)}>
      {loading ? <Spinner /> : icon && <Icon name={icon} size={ICON_SIZE[size]} strokeWidth={1.9} />}
      {children}
      {iconRight && <Icon name={iconRight} size={ICON_SIZE[size]} strokeWidth={1.9} />}
    </button>
  );
}

export function IconButton({ icon, onClick, tip, danger, size = 32, className, disabled, ...rest }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={tip} title={tip} {...rest}
      className={cn('inline-flex items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/30 disabled:opacity-40',
        danger ? 'text-danger hover:bg-danger-tint' : 'text-ink-3 hover:bg-hover hover:text-ink', className)}
      style={{ width: size, height: size }}>
      <Icon name={icon} size={17} />
    </button>
  );
}

/* ---------- Tooltip (CSS thuần, hiện cả khi focus bàn phím) ---------- */
export function Tooltip({ text, children, pos = 'top', className }) {
  if (!text) return children;
  return (
    <span className={cn('group/tip relative inline-flex', className)}>
      {children}
      <span role="tooltip" className={cn('pointer-events-none absolute left-1/2 z-[300] w-max max-w-[240px] -translate-x-1/2 rounded-md bg-ink px-2.5 py-1.5 text-xs leading-snug text-white opacity-0 shadow-pop transition-opacity delay-150',
        'group-hover/tip:opacity-100 group-focus-within/tip:opacity-100',
        pos === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5')}>{text}</span>
    </span>
  );
}

/* ---------- Form ---------- */
const FieldCtx = createContext(null);
export function Field({ label, children, hint, error, required, tip, className, id: idProp }) {
  const auto = useId();
  const id = idProp || auto;
  return (
    <FieldCtx.Provider value={{ id, invalid: !!error, describedBy: error || hint ? `${id}-desc` : undefined }}>
      <div className={className}>
        {label && (
          <label htmlFor={id} className="mb-1.5 flex items-center gap-1 text-[13px] font-medium text-ink-2">
            {label}{required && <span className="text-danger" aria-hidden>*</span>}
            {tip && <Tooltip text={tip}><Icon name="info" size={14} className="text-ink-3" /></Tooltip>}
          </label>
        )}
        {children}
        {error
          ? <p id={`${id}-desc`} className="mt-1.5 flex items-center gap-1 text-xs text-danger"><Icon name="warning" size={13} />{error}</p>
          : hint && <p id={`${id}-desc`} className="mt-1.5 text-xs text-ink-3">{hint}</p>}
      </div>
    </FieldCtx.Provider>
  );
}
export const INPUT = 'w-full rounded-md border border-line-strong bg-white text-ink shadow-[0_1px_1px_rgba(0,55,112,.04)] transition-[border-color,box-shadow] duration-100 hover:border-[#b8c4d3] focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-primary/15 disabled:bg-canvas disabled:text-ink-3 read-only:bg-canvas';
const INVALID = 'border-danger hover:border-danger focus:border-danger focus:ring-danger/15';
function useFieldProps(props) {
  const f = useContext(FieldCtx);
  const invalid = props.invalid ?? f?.invalid;
  return { id: props.id ?? f?.id, 'aria-invalid': invalid || undefined, 'aria-describedby': f?.describedBy, invalid };
}
export function Input({ className, invalid: _i, size, ...props }) {
  const { invalid, ...a } = useFieldProps({ ...props, invalid: _i });
  return <input {...a} {...props} className={cn(INPUT, size === 'lg' ? 'h-11 px-3.5 text-base' : 'h-9 px-3 text-sm', invalid && INVALID, className)} />;
}
export function Textarea({ className, invalid: _i, ...props }) {
  const { invalid, ...a } = useFieldProps({ ...props, invalid: _i });
  return <textarea {...a} {...props} className={cn(INPUT, 'min-h-[88px] resize-y px-3 py-2 text-sm leading-relaxed', invalid && INVALID, className)} />;
}
export function Select({ value, onChange, options, placeholder, className, invalid: _i, ...props }) {
  const { invalid, ...a } = useFieldProps({ ...props, invalid: _i });
  return (
    <div className={cn('relative', className)}>
      <select {...a} {...props} value={value} onChange={onChange}
        className={cn(INPUT, 'h-9 cursor-pointer appearance-none pl-3 pr-9 text-sm', !value && 'text-ink-3', invalid && INVALID)}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => typeof o === 'string'
          ? <option key={o} value={o}>{o}</option>
          : <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Icon name="chevronDown" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3" />
    </div>
  );
}
export function Toggle({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={!!checked} aria-label={label} onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/30', checked ? 'bg-primary' : 'bg-line-strong')}>
      <span className={cn('block size-5 rounded-full bg-white shadow-card transition-transform', checked && 'translate-x-5')} />
    </button>
  );
}
export function CheckMark({ on, disabled }) {
  return (
    <span aria-hidden className={cn('flex size-4 shrink-0 items-center justify-center rounded-sm border',
      on ? 'border-primary bg-primary' : 'border-line-strong bg-white', disabled && 'opacity-50')}>
      {on && <Icon name="check" size={12} className="text-white" strokeWidth={2.6} />}
    </span>
  );
}

/* ---------- Thông báo nội tuyến ---------- */
const ALERT = {
  info: ['bg-primary-tint border-primary/20', 'info', 'text-primary'],
  warning: ['bg-warning-tint border-warning/25', 'warning', 'text-warning'],
  danger: ['bg-danger-tint border-danger/20', 'warning', 'text-danger'],
  success: ['bg-success-tint border-success/20', 'check', 'text-success'],
  cls: ['bg-orange-tint border-orange/20', 'cls', 'text-orange'],
  neutral: ['bg-canvas border-line', 'info', 'text-ink-3'],
};
export function Alert({ tone = 'info', icon, title, children, className, action }) {
  const [box, ic, icColor] = ALERT[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : undefined} className={cn('flex items-start gap-3 rounded-lg border px-4 py-3 text-sm text-ink', box, className)}>
      <Icon name={icon || ic} size={18} strokeWidth={2} className={cn('mt-px shrink-0', icColor)} />
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold">{title}</div>}
        <div className={cn(title && 'text-ink-2')}>{children}</div>
      </div>
      {action && <div className="-my-1 shrink-0">{action}</div>}
    </div>
  );
}

/** Thông báo lỗi tải hoặc lưu dữ liệu: nêu rõ nguyên nhân, mã lỗi để tra cứu, nút thử lại. */
export function ErrorNotice({ error, onRetry, className }) {
  const d = describeError(error);
  return (
    <Alert tone="danger" title={d.title} className={className}
      action={onRetry && <Button size="sm" variant="secondary" icon="refresh" onClick={onRetry}>Thử lại</Button>}>
      <div>{d.message}</div>
      {d.ref && <div className="mt-1 font-mono text-xs text-ink-3">{d.ref}</div>}
    </Alert>
  );
}

/* ---------- Modal ---------- */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ open, onClose, title, subtitle, children, footer, width = 520, dismissible = true }) {
  const ref = useRef(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const prevFocus = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Ưu tiên ô nhập đầu tiên, sau đó nút chính ở footer
    const t = setTimeout(() => {
      const root = ref.current;
      if (!root) return;
      const el = root.querySelector('[data-autofocus]') || root.querySelector('.modal-body input:not([disabled]), .modal-body textarea:not([disabled]), .modal-body select:not([disabled])')
        || root.querySelector('.modal-foot button:last-child:not([disabled])') || root;
      el.focus();
    }, 30);
    function onKey(e) {
      // Chỉ hộp thoại nằm trên cùng xử lý phím (trường hợp hộp xác nhận mở chồng lên hộp thoại khác)
      const all = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (all[all.length - 1] !== ref.current) return;
      if (e.key === 'Escape' && dismissible) { e.stopPropagation(); closeRef.current?.(); }
      if (e.key === 'Tab' && ref.current) {
        const els = [...ref.current.querySelectorAll(FOCUSABLE)];
        if (!els.length) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    window.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [open, dismissible]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-[#0d253d]/40 p-6"
      onMouseDown={(e) => { if (e.target === e.currentTarget && dismissible) onClose?.(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} tabIndex={-1}
        className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-modal outline-none" style={{ maxWidth: width }}>
        {title && (
          <div className="flex shrink-0 items-start gap-3 border-b border-line px-6 py-4">
            <div className="min-w-0 flex-1">
              <h3 id={titleId} className="text-lg">{title}</h3>
              {subtitle && <p className="mt-0.5 text-[13px] text-ink-2">{subtitle}</p>}
            </div>
            {dismissible && <IconButton icon="x" tip="Đóng (Esc)" onClick={onClose} className="-mr-2" />}
          </div>
        )}
        <div className="modal-body scroll-thin min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="modal-foot flex shrink-0 items-center justify-end gap-2 border-t border-line bg-canvas px-6 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Bảng trượt từ phải — xem/sửa chi tiết mà không rời danh sách. */
export function Drawer({ open, onClose, title, subtitle, children, footer, width = 640, headerExtra }) {
  const ref = useRef(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const prevFocus = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => ref.current?.focus(), 30);
    const onKey = (e) => {
      const all = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (e.key === 'Escape' && all[all.length - 1] === ref.current) { e.stopPropagation(); closeRef.current?.(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; prevFocus?.focus?.(); };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[900] flex justify-end bg-[#0d253d]/30" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={ref} role="dialog" aria-modal="true" data-drawer aria-labelledby={titleId} tabIndex={-1}
        className="flex h-full w-full flex-col bg-white shadow-modal outline-none" style={{ maxWidth: width }}>
        <div className="flex shrink-0 items-start gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0 flex-1">
            <h3 id={titleId} className="text-lg">{title}</h3>
            {subtitle && <div className="mt-0.5 text-[13px] text-ink-2">{subtitle}</div>}
          </div>
          {headerExtra}
          <IconButton icon="x" tip="Đóng (Esc)" onClick={onClose} className="-mr-2" />
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-canvas px-6 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Hộp xác nhận thao tác (thay window.confirm). */
export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel = 'Xác nhận', tone = 'primary', busy, subtitle, width = 460 }) {
  const btn = { danger: 'danger', success: 'primary', warning: 'primary', primary: 'primary' }[tone];
  return (
    <Modal open={open} onClose={busy ? undefined : onClose} title={title} subtitle={subtitle} width={width}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Hủy bỏ</Button><Button variant={btn} loading={busy} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <div className="text-sm leading-relaxed text-ink-2">{children}</div>
    </Modal>
  );
}

/* ---------- Toast ---------- */
export function showToast(opts) {
  window.dispatchEvent(new CustomEvent('app-toast', { detail: typeof opts === 'string' ? { msg: opts } : opts }));
}
const TOAST = {
  success: ['border-l-success', 'check', 'text-success'],
  error: ['border-l-danger', 'warning', 'text-danger'],
  warning: ['border-l-[#d4a017]', 'warning', 'text-warning'],
  info: ['border-l-primary', 'info', 'text-primary'],
};
export function ToastHost() {
  const [items, setItems] = useState([]);
  const dismiss = useCallback((id) => setItems((p) => p.filter((x) => x.id !== id)), []);
  useEffect(() => {
    function on(e) {
      const id = Math.random().toString(36).slice(2);
      const t = { id, type: 'success', ...e.detail };
      setItems((p) => [...p.slice(-3), t]);
      // Lỗi hiển thị lâu hơn để người dùng kịp đọc
      setTimeout(() => dismiss(id), t.duration || (t.type === 'error' ? 10000 : 5000));
    }
    window.addEventListener('app-toast', on);
    return () => window.removeEventListener('app-toast', on);
  }, [dismiss]);
  return createPortal(
    <div aria-live="polite" className="pointer-events-none fixed right-5 top-5 z-[2000] flex w-[380px] max-w-[calc(100vw-32px)] flex-col gap-2">
      {items.map((t) => {
        const [bar, ic, icColor] = TOAST[t.type] || TOAST.success;
        return (
          <div key={t.id} role={t.type === 'error' ? 'alert' : 'status'}
            className={cn('pointer-events-auto flex items-start gap-3 rounded-lg border border-line border-l-[3px] bg-white py-3 pl-3.5 pr-2 shadow-pop', bar)}>
            <Icon name={ic} size={18} strokeWidth={2} className={cn('mt-px shrink-0', icColor)} />
            <div className="min-w-0 flex-1 text-sm">
              {t.title && <div className="font-semibold">{t.title}</div>}
              <div className={t.title ? 'text-ink-2' : 'text-ink'}>{t.msg}</div>
              {t.ref && <div className="mt-1 font-mono text-xs text-ink-3">{t.ref}</div>}
            </div>
            <button type="button" aria-label="Đóng thông báo" onClick={() => dismiss(t.id)} className="flex size-7 shrink-0 items-center justify-center rounded-md text-ink-3 hover:bg-hover hover:text-ink"><Icon name="x" size={15} /></button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}

/* ---------- Bố cục trang ---------- */
export function PageHeader({ title, subtitle, actions, back }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 items-center gap-3">
        {back}
        <div className="min-w-0">
          <h1 className="text-2xl">{title}</h1>
          {subtitle && <p className="mt-1 max-w-3xl text-sm text-ink-2">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
export function Card({ children, className, pad = true, ...rest }) {
  return <div {...rest} className={cn('rounded-xl border border-line bg-white shadow-card', pad && 'p-5', className)}>{children}</div>;
}
export function CardHeader({ icon, iconClass, title, children, className }) {
  return (
    <div className={cn('flex min-h-12 items-center gap-2.5 border-b border-line px-5 py-2', className)}>
      {icon && <Icon name={icon} size={17} className={cn('text-primary', iconClass)} />}
      <h3 className="flex-1 text-[15px]">{title}</h3>
      {children}
    </div>
  );
}
export function SectionTitle({ children, className }) {
  return <div className={cn('text-sm font-semibold text-ink', className)}>{children}</div>;
}
export function SearchInput({ value, onChange, placeholder = 'Tìm kiếm…', className, inputClassName, ...rest }) {
  return (
    <div className={cn('relative w-72', className)}>
      <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
      <input type="search" value={value} onChange={onChange} placeholder={placeholder} aria-label={placeholder} {...rest}
        className={cn(INPUT, 'h-9 pl-9 pr-3 text-sm', inputClassName)} />
    </div>
  );
}
export function Tabs({ tabs, active, onChange }) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.id)}
            className={cn('-mb-px inline-flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors',
              on ? 'border-primary text-primary' : 'border-transparent text-ink-2 hover:border-line-strong hover:text-ink')}>
            {t.icon && <Icon name={t.icon} size={16} />}
            {t.label}
            {t.count != null && <span className={cn('num rounded-sm px-1.5 text-xs', on ? 'bg-primary-tint text-primary' : 'bg-[#eef2f6] text-ink-2')}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
export function EmptyState({ title, desc, action, icon = 'search', compact }) {
  return (
    <div className={cn('flex flex-col items-center px-6 text-center', compact ? 'py-10' : 'py-14')}>
      <div className="flex size-11 items-center justify-center rounded-full bg-canvas text-ink-3"><Icon name={icon} size={20} /></div>
      <h3 className="mt-3 text-[15px]">{title}</h3>
      {desc && <p className="mt-1 max-w-sm text-sm text-ink-2">{desc}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function Skeleton({ w = '100%', h = 14, className }) {
  return <div className={cn('skeleton rounded-md', className)} style={{ width: w, height: h }} />;
}
/** Chỉ số dạng ô nhỏ (đếm hàng đợi…). */
export function Stat({ label, value, tone = 'text-ink', className }) {
  return (
    <div className={cn('rounded-xl border border-line bg-white px-4 py-3 shadow-card', className)}>
      <div className="text-xs text-ink-2">{label}</div>
      <div className={cn('num mt-0.5 text-2xl font-semibold', tone)}>{value}</div>
    </div>
  );
}
