import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore, UNAUTHORIZED_EVENT } from './api.js';
import { stopQueueHub } from './useQueueHub.js';

const AuthContext = createContext(null);

/** Trang mặc định theo vai trò sau khi đăng nhập. */
export const HOME_BY_ROLE = {
  Reception: '/reception/checkin',
  Doctor: '/doctor/queue',
  Admin: '/admin/accounts',
  ClsTech: '/cls/worklist',
};

export function AuthProvider({ children }) {
  // undefined = đang kiểm tra token cũ; null = chưa đăng nhập
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    if (!tokenStore.get()) { setUser(null); return; }
    api.get('/auth/me').then(setUser).catch(() => { tokenStore.clear(); setUser(null); });
  }, []);

  // Dùng chung cho nút Đăng xuất và khi máy chủ báo hết phiên (401): luôn đóng kết nối realtime
  const logout = useCallback(() => {
    stopQueueHub();
    tokenStore.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    window.addEventListener(UNAUTHORIZED_EVENT, logout);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, logout);
  }, [logout]);

  const login = useCallback(async (phone, password) => {
    const res = await api.post('/auth/login', { phone: phone.replace(/\s+/g, ''), password });
    if (res.user.role === 'Patient') {
      // Web chỉ dành cho nhân viên; bệnh nhân dùng ứng dụng di động
      throw new Error('Tài khoản bệnh nhân vui lòng dùng ứng dụng di động.');
    }
    tokenStore.set(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  // Giữ nguyên object khi user không đổi để các màn dùng useAuth() không render lại vô ích
  const value = useMemo(() => ({ user, login, logout }), [user, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
