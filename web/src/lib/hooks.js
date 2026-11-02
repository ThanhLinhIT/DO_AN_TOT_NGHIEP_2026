import { useCallback, useEffect, useRef, useState } from 'react';
import { showToast } from '../ui/kit.jsx';
import { ApiError, describeError } from './api.js';
import { onServerClock, serverNow } from './serverClock.js';

/**
 * Hiển thị lỗi dạng toast. Lỗi nghiệp vụ (4xx có mã) dùng tiêu đề của màn hình gọi;
 * lỗi hạ tầng (mất mạng, máy chủ dừng, hết phiên) dùng tiêu đề theo loại lỗi để người dùng biết nguyên nhân.
 */
export function toastError(e, title) {
  const d = describeError(e, title);
  const infra = e instanceof ApiError && (e.status === 0 || e.status >= 500 || e.status === 401 || e.status === 403);
  showToast({ type: 'error', title: infra || !title ? d.title : title, msg: d.message, ref: d.ref });
}

/**
 * Tải dữ liệu bằng hàm async; trả { data, loading, error, reload, setData }.
 * reload() có thể gọi nhiều lần liên tiếp (sự kiện realtime) — chỉ kết quả của lần gọi mới nhất được giữ.
 */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: undefined, loading: true, error: null });
  const seq = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const reload = useCallback(async () => {
    const my = ++seq.current;
    setState((s) => ({ ...s, loading: s.data === undefined }));
    try {
      const data = await fnRef.current();
      if (my === seq.current) setState({ data, loading: false, error: null });
      return data;
    } catch (e) {
      if (my === seq.current) setState((s) => ({ ...s, loading: false, error: e }));
      return undefined;
    }
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, deps);

  const setData = useCallback((data) => setState((s) => ({ ...s, data: typeof data === 'function' ? data(s.data) : data })), []);
  return { ...state, reload, setData };
}

/**
 * Bọc thao tác async: chặn bấm lặp, báo lỗi bằng toast.
 * busy = khóa của thao tác đang chạy. Thao tác kết thúc chỉ xóa busy nếu busy vẫn là của nó,
 * để một thao tác chạy nền (tự lưu) không xóa trạng thái của thao tác chính (hoàn tất).
 */
export function useAction() {
  const [busy, setBusy] = useState(null);
  const run = useCallback(async (key, fn, { errorTitle } = {}) => {
    setBusy(key);
    try {
      return await fn();
    } catch (e) {
      toastError(e, errorTitle);
      return undefined;
    } finally {
      setBusy((current) => (current === key ? null : current));
    }
  }, []);
  return [busy, run];
}

/** Thời điểm hiện tại theo giờ máy chủ, cập nhật mỗi `ms` (mặc định 30 giây) và khi đồng bộ đồng hồ — cho đồng hồ, "chờ bao lâu". */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const t = setInterval(() => setNow(serverNow()), ms);
    const off = onServerClock(() => setNow(serverNow()));
    return () => { clearInterval(t); off(); };
  }, [ms]);
  return now;
}

const MODIFIER = {
  ctrl: (e) => e.ctrlKey || e.metaKey,
  alt: (e) => e.altKey,
  shift: (e) => e.shiftKey,
};

/** Phím tắt toàn cục ("F2", "ctrl+s"); bỏ qua khi đang gõ trong ô nhập (trừ khi allowInInput). */
export function useHotkey(combo, handler, { enabled = true, allowInInput = false } = {}) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return undefined;
    const [mod, key] = combo.includes('+') ? combo.split('+') : [null, combo];
    function on(e) {
      if (document.querySelector('[role="dialog"]')) return;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
      if (typing && !allowInInput) return;
      const modOk = !mod || (MODIFIER[mod]?.(e) ?? false);
      if (modOk && e.key.toLowerCase() === key.toLowerCase()) { e.preventDefault(); ref.current(e); }
    }
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [combo, enabled, allowInInput]);
}
