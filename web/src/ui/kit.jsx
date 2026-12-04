// Bộ thành phần giao diện dùng chung (xem web/DESIGN.md).
// Mọi màn hình chỉ dùng các thành phần này để giữ nhất quán.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Icon } from './Icon.jsx';
import { APPT_STATUS, CLS_ORDER_STATUS, VISIT_STATUS, fmtTime } from '../lib/format.js';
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
  const m = (map === 'appt' ? APPT_STATUS : map === 'cls' ? CLS_ORDER_STATUS : VISIT_STATUS)[value];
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
  primary: 'bg-primary text-white hover:bg-primary-hover active:bg-primary-dark',
  secondary: 'border-line-strong bg-white text-ink hover:bg-hover',
  outline: 'border-primary/40 bg-white text-primary hover:border-primary hover:bg-primary-tint',
  link: 'h-auto! border-0 px-0! text-primary hover:underline',
  ghost: 'text-primary hover:bg-primary-tint',
  success: 'bg-success text-white hover:bg-success-hover',
  danger: 'bg-danger text-white hover:bg-danger-hover',
  dangerLink: 'h-auto! border-0 px-0! text-danger hover:underline',
  dangerOutline: 'border-danger/40 bg-white text-danger hover:border-danger hover:bg-danger-tint',
  warningOutline: 'border-warning/40 bg-white text-warning hover:border-warning hover:bg-warning-tint',
};
const BTN_SIZE = {
  sm: 'h-7 gap-1.5 px-2.5 text-[13px]',
  md: 'h-[34px] gap-2 px-3 text-[13.5px]',
  lg: 'h-10 gap-2 px-4 text-sm',
  xl: 'h-11 gap-2 px-4 text-[15px]',
};
const ICON_SIZE = { sm: 14, md: 15, lg: 16, xl: 17 };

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

export function IconButton({ icon, onClick, tip, danger, size = 30, className, disabled, ...rest }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={tip} title={tip} {...rest}
      className={cn('inline-flex items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/30 disabled:opacity-40',
        danger ? 'text-danger hover:bg-danger-tint' : 'text-ink-3 hover:bg-hover hover:text-ink', className)}
      style={{ width: size, height: size }}>
      <Icon name={icon} size={16} />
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
          <label htmlFor={id} className="mb-1 flex items-center gap-1 text-[12.5px] font-medium text-ink-2">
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
export const INPUT = 'w-full rounded-md border border-line-strong bg-white text-ink transition-[border-color,box-shadow] duration-100 hover:border-[#b8c4d3] focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-primary/15 disabled:bg-canvas disabled:text-ink-3 read-only:bg-canvas';
const INVALID = 'border-danger hover:border-danger focus:border-danger focus:ring-danger/15';
function useFieldProps(props) {
  const f = useContext(FieldCtx);
  const invalid = props.invalid ?? f?.invalid;
  return { id: props.id ?? f?.id, 'aria-invalid': invalid || undefined, 'aria-describedby': f?.describedBy, invalid };
}
export function Input({ className, invalid: _i, size, ...props }) {
  const { invalid, ...a } = useFieldProps({ ...props, invalid: _i });
  return <input {...a} {...props} className={cn(INPUT, size === 'lg' ? 'h-11 px-3.5 text-base' : 'h-[34px] px-2.5 text-[13.5px]', invalid && INVALID, className)} />;
}
export function Textarea({ className, invalid: _i, ...props }) {
  const { invalid, ...a } = useFieldProps({ ...props, invalid: _i });
  return <textarea {...a} {...props} className={cn(INPUT, 'min-h-[80px] resize-y px-2.5 py-2 text-[13.5px] leading-relaxed', invalid && INVALID, className)} />;
}
export function Select({ value, onChange, options, placeholder, className, invalid: _i, ...props }) {
  const { invalid, ...a } = useFieldProps({ ...props, invalid: _i });
  return (
    <div className={cn('relative', className)}>
      <select {...a} {...props} value={value} onChange={onChange}
        className={cn(INPUT, 'h-[34px] cursor-pointer appearance-none pl-2.5 pr-8 text-[13.5px]', !value && 'text-ink-3', invalid && INVALID)}>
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
      className={cn('relative h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/30', checked ? 'bg-primary' : 'bg-line-strong')}>
      <span className={cn('block size-4 rounded-full bg-white transition-transform', checked && 'translate-x-4')} />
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
    <div role={tone === 'danger' ? 'alert' : undefined} className={cn('flex items-start gap-2.5 rounded-md border px-3 py-2 text-[13.5px] text-ink', box, className)}>
      <Icon name={icon || ic} size={16} strokeWidth={2} className={cn('mt-0.5 shrink-0', icColor)} />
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
    <div className="fixed inset-0 z-[1000] flex items-start justify-center bg-[#0d253d]/40 px-6 pt-[10vh]"
      onMouseDown={(e) => { if (e.target === e.currentTarget && dismissible) onClose?.(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} tabIndex={-1}
        className="flex max-h-[84vh] w-full flex-col overflow-hidden rounded-lg border border-line bg-white shadow-modal outline-none" style={{ maxWidth: width }}>
        {title && (
          <div className="flex shrink-0 items-start gap-3 border-b border-line px-5 py-3">
            <div className="min-w-0 flex-1">
              <h3 id={titleId} className="text-base">{title}</h3>
              {subtitle && <p className="mt-0.5 text-[13px] text-ink-2">{subtitle}</p>}
            </div>
            {dismissible && <IconButton icon="x" tip="Đóng (Esc)" onClick={onClose} className="-mr-2" />}
          </div>
        )}
        <div className="modal-body scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="modal-foot flex shrink-0 items-center justify-end gap-2 border-t border-line bg-canvas px-5 py-2.5">{footer}</div>}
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
    <div className="fixed inset-0 z-[900] flex justify-end bg-[#0d253d]/20" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={ref} role="dialog" aria-modal="true" data-drawer aria-labelledby={titleId} tabIndex={-1}
        className="flex h-full w-full flex-col border-l border-line bg-white shadow-modal outline-none" style={{ maxWidth: width }}>
        <div className="flex shrink-0 items-start gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0 flex-1">
            <h3 id={titleId} className="text-base">{title}</h3>
            {subtitle && <div className="mt-0.5 text-[13px] text-ink-2">{subtitle}</div>}
          </div>
          {headerExtra}
          <IconButton icon="x" tip="Đóng (Esc)" onClick={onClose} className="-mr-2" />
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-canvas px-5 py-2.5">{footer}</div>}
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
    <div aria-live="polite" className="pointer-events-none fixed bottom-9 right-4 z-[2000] flex w-[360px] max-w-[calc(100vw-32px)] flex-col-reverse gap-2">
      {items.map((t) => {
        const [bar, ic, icColor] = TOAST[t.type] || TOAST.success;
        return (
          <div key={t.id} role={t.type === 'error' ? 'alert' : 'status'}
            className={cn('pointer-events-auto flex items-start gap-2.5 rounded-md border border-line border-l-[3px] bg-white py-2.5 pl-3 pr-1.5 shadow-pop', bar)}>
            <Icon name={ic} size={16} strokeWidth={2} className={cn('mt-0.5 shrink-0', icColor)} />
            <div className="min-w-0 flex-1 text-[13.5px]">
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
/** Tiêu đề trang gọn: 18px, đường dẫn nhỏ phía trên, số liệu tóm tắt bên cạnh, thao tác căn phải. */
export function PageHeader({ title, subtitle, meta, crumb, actions, back }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="flex min-w-0 items-center gap-2">
        {back}
        <div className="min-w-0">
          {crumb && <div className="mb-0.5 text-xs text-ink-3">{crumb}</div>}
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h1 className="text-lg">{title}</h1>
            {meta && <span className="text-[13px] text-ink-2">{meta}</span>}
          </div>
          {subtitle && <p className="mt-0.5 max-w-3xl text-[13px] text-ink-2">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
export function Card({ children, className, pad = true, ...rest }) {
  return <div {...rest} className={cn('rounded-md border border-line bg-white', pad && 'p-4', className)}>{children}</div>;
}
export function CardHeader({ icon, iconClass, title, children, className }) {
  return (
    <div className={cn('flex h-10 shrink-0 items-center gap-2 border-b border-line px-3.5', className)}>
      {icon && <Icon name={icon} size={15} className={cn('text-ink-3', iconClass)} />}
      <h3 className="min-w-0 flex-1 truncate text-[13.5px]">{title}</h3>
      {children}
    </div>
  );
}
/** Khối nội dung có thanh tiêu đề 40px — đơn vị bố cục chính của mọi màn. */
export function Panel({ title, right, children, className, bodyClassName, flush, ...rest }) {
  return (
    <section {...rest} className={cn('flex min-w-0 flex-col rounded-md border border-line bg-white', className)}>
      {(title || right) && (
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-3.5">
          <h3 className="min-w-0 flex-1 truncate text-[13.5px]">{title}</h3>
          {right}
        </div>
      )}
      <div className={cn('min-h-0 flex-1', !flush && 'p-3.5', bodyClassName)}>{children}</div>
    </section>
  );
}
export function SectionTitle({ children, className }) {
  return <div className={cn('text-[13px] font-semibold text-ink', className)}>{children}</div>;
}
export function SearchInput({ value, onChange, placeholder = 'Tìm kiếm…', className, inputClassName, inputRef, ...rest }) {
  return (
    <div className={cn('relative w-64', className)}>
      <Icon name="search" size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
      <input ref={inputRef} type="search" value={value} onChange={onChange} placeholder={placeholder} aria-label={placeholder} {...rest}
        className={cn(INPUT, 'h-[30px] pl-8 pr-2.5 text-[13px]', inputClassName)} />
    </div>
  );
}
/** Tab gạch chân; số đếm ghi trong ngoặc ngay sau nhãn. */
export function Tabs({ tabs, active, onChange, className }) {
  return (
    <div role="tablist" className={cn('flex flex-wrap gap-4 border-b border-line', className)}>
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.id)}
            className={cn('-mb-px inline-flex h-9 shrink-0 items-center gap-1 border-b-2 text-[13.5px] transition-colors',
              on ? 'border-primary font-semibold text-ink' : 'border-transparent text-ink-2 hover:text-ink')}>
            {t.label}
            {t.count != null && <span className={cn('num', on ? 'text-ink-2' : 'text-ink-3')}>({t.count})</span>}
          </button>
        );
      })}
    </div>
  );
}
/** Trạng thái trống: một dòng chữ, kèm thao tác nếu có. */
export function EmptyState({ title, desc, action, compact }) {
  return (
    <div className={cn('px-4 text-center text-[13px] text-ink-3', compact ? 'py-6' : 'py-10')}>
      <span className="text-ink-2">{title}</span>{desc && <> — {desc}</>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
export function Skeleton({ w = '100%', h = 14, className }) {
  return <div className={cn('skeleton rounded-sm', className)} style={{ width: w, height: h }} />;
}
/** Chỉ số dạng ô nhỏ (đếm hàng đợi…). */
export function Stat({ label, value, tone = 'text-ink', className }) {
  return (
    <div className={cn('rounded-md border border-line bg-white px-3 py-2', className)}>
      <div className="text-xs text-ink-2">{label}</div>
      <div className={cn('num text-xl font-semibold', tone)}>{value}</div>
    </div>
  );
}
/** Mã định danh (mã BS, mã lịch hẹn, mã dịch vụ) — chữ đơn cách. */
export function Code({ children, strong, className }) {
  return <span className={cn('font-mono text-[12.5px]', strong ? 'font-semibold text-ink' : 'text-ink-2', className)}>{children}</span>;
}
/** Chấm màu + chữ — trạng thái nhẹ trong bảng. */
export function DotText({ tone = 'gray', children }) {
  const c = { gray: 'bg-ink-3', green: 'bg-success', red: 'bg-danger', yellow: 'bg-[#d4a017]', blue: 'bg-primary', orange: 'bg-orange' }[tone];
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px]"><span className={cn('size-1.5 rounded-full', c)} />{children}</span>;
}
/** Nhãn cảnh báo dị ứng trong bảng/hàng đợi; nội dung đầy đủ ở tooltip. */
export function AllergyTag({ note }) {
  if (!note) return null;
  return <span title={`Dị ứng: ${note}`} className="inline-flex h-[18px] shrink-0 items-center rounded-[3px] border border-danger/35 px-1 text-[11px] font-semibold tracking-wide text-danger">DỊ ỨNG</span>;
}
/** Nhãn "đến trễ": check-in sau giờ dự kiến + thời gian cho phép trễ → mất chỗ giữ, xếp theo giờ có mặt. */
export function LateTag({ expectedAt }) {
  return <span title={expectedAt ? `Giờ hẹn ${fmtTime(expectedAt)} — đến trễ nên xếp theo giờ check-in` : 'Đến trễ — xếp theo giờ check-in'}
    className="inline-flex h-[18px] shrink-0 items-center rounded-[3px] border border-warning/40 px-1 text-[11px] font-semibold tracking-wide text-warning">ĐẾN TRỄ</span>;
}

/** Khoa do lễ tân chọn / đổi tại quầy (bệnh nhân chưa xác định khoa hoặc chọn nhầm). */
/** Lịch hẹn do quầy đăng ký hộ (người bệnh không đặt lịch trước, mã TQ…). */
export function WalkInTag() {
  return <span title="Người bệnh không đặt lịch trước — quầy tiếp nhận đăng ký khám hộ (mã TQ…)"
    className="inline-flex h-[18px] shrink-0 items-center rounded-[3px] border border-primary/40 px-1 text-[11px] font-semibold tracking-wide text-primary-dark">ĐĂNG KÝ TẠI QUẦY</span>;
}

export function CounterTag({ symptom }) {
  return <span title={symptom ? `Triệu chứng: ${symptom}` : 'Khoa do quầy tiếp nhận chọn'}
    className="inline-flex h-[18px] shrink-0 items-center rounded-[3px] border border-violet/40 px-1 text-[11px] font-semibold tracking-wide text-violet">PHÂN KHOA TẠI QUẦY</span>;
}

/** Đối tượng ưu tiên (Luật Khám bệnh, chữa bệnh) — xếp trước người không ưu tiên. */
export function PriorityTag({ reason }) {
  return <span title={reason ? `Ưu tiên: ${reason}` : 'Đối tượng ưu tiên'}
    className="inline-flex h-[18px] shrink-0 items-center rounded-[3px] bg-primary px-1 text-[11px] font-semibold tracking-wide text-white">ƯU TIÊN</span>;
}
