import { useEffect, useRef, useState } from 'react';
import { HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { tokenStore } from './api.js';

// Một kết nối SignalR dùng chung cho cả ứng dụng (server tự gán group theo JWT — BR-13).
let conn = null;
let connToken = null;
let retryTimer = null;
const statusListeners = new Set();
const resyncListeners = new Set();

function setStatus(s) {
  statusListeners.forEach((fn) => fn(s));
}

function currentStatus() {
  if (!conn) return 'disconnected';
  return {
    [HubConnectionState.Connected]: 'connected',
    [HubConnectionState.Connecting]: 'connecting',
    [HubConnectionState.Reconnecting]: 'reconnecting',
  }[conn.state] || 'disconnected';
}

async function start(c) {
  if (c !== conn) return;
  try {
    setStatus('connecting');
    await c.start();
    setStatus('connected');
    resyncListeners.forEach((fn) => fn());
  } catch {
    setStatus('disconnected');
    // withAutomaticReconnect không áp dụng cho lần start đầu → tự thử lại
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => start(c), 5000);
  }
}

function ensureConnection() {
  const token = tokenStore.get();
  if (!token) return null;
  if (conn && connToken === token) return conn;
  stopQueueHub();
  connToken = token;
  const c = new HubConnectionBuilder()
    .withUrl('/hubs/queue', { accessTokenFactory: () => tokenStore.get() })
    .withAutomaticReconnect([0, 2000, 5000, 10000, 15000, 30000])
    .configureLogging(LogLevel.Warning)
    .build();
  // Nhóm nhân viên nhận cả sự kiện của màn hình gọi số; trang khác không xử lý → đăng ký sẵn để SignalR không cảnh báo
  c.on('CallAnnounced', () => {});
  c.onreconnecting(() => setStatus('reconnecting'));
  // Sự kiện có thể bị lỡ khi mất kết nối → luôn gọi lại REST để đồng bộ
  c.onreconnected(() => { setStatus('connected'); resyncListeners.forEach((fn) => fn()); });
  c.onclose(() => { setStatus('disconnected'); if (c === conn) { clearTimeout(retryTimer); retryTimer = setTimeout(() => start(c), 5000); } });
  conn = c;
  start(c);
  return c;
}

export function stopQueueHub() {
  clearTimeout(retryTimer);
  const c = conn;
  conn = null;
  connToken = null;
  if (c) c.stop().catch(() => {});
}

/**
 * Đăng ký nhận sự kiện realtime.
 * @param {Record<string, Function>} events  ví dụ { QueueChanged: (p) => reload() }
 * @param {Function} [onResync]  gọi khi kết nối (lại) thành công — trang nên tải lại dữ liệu qua REST.
 * @returns trạng thái kết nối: 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
 */
export function useQueueHub(events, onResync) {
  const eventsRef = useRef(events);
  const resyncRef = useRef(onResync);
  eventsRef.current = events;
  resyncRef.current = onResync;
  const [status, setLocalStatus] = useState(currentStatus);
  const names = Object.keys(events || {}).sort().join(',');

  useEffect(() => {
    const c = ensureConnection();
    if (!c) return undefined;
    const handlers = names ? names.split(',').map((name) => {
      // Không trả về giá trị: SignalR coi giá trị trả về là kết quả của lời gọi từ server và báo lỗi "Result given…"
      const h = (...args) => { eventsRef.current[name]?.(...args); };
      c.on(name, h);
      return [name, h];
    }) : [];
    const resync = () => resyncRef.current?.();
    statusListeners.add(setLocalStatus);
    resyncListeners.add(resync);
    setLocalStatus(currentStatus());
    return () => {
      handlers.forEach(([name, h]) => c.off(name, h));
      statusListeners.delete(setLocalStatus);
      resyncListeners.delete(resync);
    };
  }, [names]);

  return status;
}
