// API client mỏng bọc fetch: gắn JWT, đổi lỗi { code, message } của backend thành ApiError.
// sessionStorage: mỗi tab một phiên đăng nhập (demo tiếp nhận + bác sĩ song song trên cùng trình duyệt)
const TOKEN_KEY = 'clinic_token';
const TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 120_000;

export const tokenStore = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (t) => sessionStorage.setItem(TOKEN_KEY, t),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  /** data: thông tin kèm lỗi nghiệp vụ (ví dụ { appointmentId } khi lịch chưa xác định khoa). */
  constructor(status, code, message, data = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

/** Phát khi token hết hạn / bị thu hồi để AuthProvider đăng xuất. */
export const UNAUTHORIZED_EVENT = 'clinic-unauthorized';

// Thông báo mặc định khi máy chủ không trả nội dung lỗi (lỗi hạ tầng, proxy, máy chủ dừng)
const STATUS_MESSAGE = {
  400: 'Dữ liệu gửi lên không hợp lệ. Vui lòng kiểm tra lại thông tin đã nhập.',
  403: 'Tài khoản của bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy dữ liệu yêu cầu. Dữ liệu có thể đã bị xóa hoặc thay đổi.',
  409: 'Dữ liệu vừa được thay đổi bởi người khác. Vui lòng tải lại và thực hiện lại thao tác.',
  413: 'Tệp tải lên vượt quá dung lượng cho phép.',
  429: 'Bạn thao tác quá nhanh. Vui lòng đợi vài giây rồi thử lại.',
  500: 'Máy chủ gặp sự cố khi xử lý yêu cầu. Vui lòng thử lại sau ít phút.',
  502: 'Máy chủ ứng dụng hiện không phản hồi. Vui lòng thử lại sau hoặc liên hệ bộ phận kỹ thuật.',
  503: 'Hệ thống đang bảo trì hoặc quá tải. Vui lòng thử lại sau ít phút.',
  504: 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.',
};

async function request(method, url, body, { timeout = TIMEOUT_MS } = {}) {
  const headers = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch(`/api${url}`, { method, headers, body: payload, signal: ctrl.signal });
  } catch (e) {
    if (e.name === 'AbortError') throw new ApiError(0, 'TIMEOUT', 'Máy chủ không phản hồi trong thời gian cho phép. Kiểm tra kết nối mạng rồi thử lại.');
    throw new ApiError(0, 'NETWORK', 'Không kết nối được tới máy chủ. Kiểm tra kết nối mạng của máy trạm hoặc liên hệ bộ phận kỹ thuật.');
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 401) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new ApiError(401, 'UNAUTHORIZED', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  }
  if (!res.ok) {
    let code = null, message = null, data = null;
    try {
      const j = await res.json();
      code = j.code || null;
      message = j.message || null;
      data = j.data || null;
    } catch { /* body rỗng hoặc không phải JSON — thường do proxy / máy chủ dừng */ }
    if (!code) code = res.status >= 500 ? 'SERVER_UNAVAILABLE' : `HTTP_${res.status}`;
    if (!message) message = STATUS_MESSAGE[res.status] || (res.status >= 500 ? STATUS_MESSAGE[500] : STATUS_MESSAGE[400]);
    // Vite proxy trả 500 rỗng khi không kết nối được backend
    if (code === 'SERVER_UNAVAILABLE' && res.status === 500) message = STATUS_MESSAGE[502];
    throw new ApiError(res.status, code, message, data);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(res.status, 'BAD_RESPONSE', 'Máy chủ trả về dữ liệu không đúng định dạng. Vui lòng tải lại trang.');
  }
}

// Tiêu đề ngắn theo mã lỗi — nội dung chi tiết lấy từ máy chủ
const ERROR_TITLE = {
  NETWORK: 'Mất kết nối máy chủ',
  TIMEOUT: 'Quá thời gian chờ',
  SERVER_UNAVAILABLE: 'Máy chủ không phản hồi',
  SERVER_ERROR: 'Lỗi hệ thống',
  BAD_RESPONSE: 'Dữ liệu trả về không hợp lệ',
  UNAUTHORIZED: 'Hết phiên đăng nhập',
  FORBIDDEN: 'Không có quyền truy cập',
  NOT_FOUND: 'Không tìm thấy dữ liệu',
  CONFLICT: 'Xung đột dữ liệu',
  VALIDATION: 'Dữ liệu không hợp lệ',
  INVALID_STATE: 'Trạng thái không cho phép',
  FILE_TYPE: 'Định dạng tệp không hỗ trợ',
  FILE_TOO_LARGE: 'Tệp quá lớn',
  TOO_MANY_REQUESTS: 'Thao tác quá nhiều lần',
  ACCOUNT_LOCKED: 'Tài khoản đã bị khóa',
};
const STATUS_TITLE = { 403: 'Không có quyền truy cập', 404: 'Không tìm thấy dữ liệu', 409: 'Xung đột dữ liệu', 429: 'Thao tác quá nhanh' };

/**
 * Chuẩn hóa một lỗi bất kỳ để hiển thị: { title, message, ref }.
 * ref: mã lỗi kèm HTTP status — người dùng đọc lại cho bộ phận kỹ thuật khi cần hỗ trợ.
 */
export function describeError(e, fallbackTitle = 'Không thực hiện được thao tác') {
  if (!(e instanceof ApiError)) {
    return { title: fallbackTitle, message: e?.message || 'Đã xảy ra lỗi không xác định. Vui lòng thử lại.', ref: null };
  }
  const title = ERROR_TITLE[e.code] || STATUS_TITLE[e.status] || (e.status >= 500 ? 'Lỗi hệ thống' : fallbackTitle);
  const ref = e.status ? `Mã lỗi: ${e.code} · HTTP ${e.status}` : `Mã lỗi: ${e.code}`;
  return { title, message: e.message, ref };
}

export const api = {
  get: (url, opts) => request('GET', url, undefined, opts),
  post: (url, body) => request('POST', url, body ?? {}),
  put: (url, body) => request('PUT', url, body ?? {}),
  del: (url) => request('DELETE', url),
  upload: (url, file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('POST', url, fd, { timeout: UPLOAD_TIMEOUT_MS });
  },
};

/** Dựng query string, bỏ qua giá trị rỗng. */
export function qs(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.append(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}
