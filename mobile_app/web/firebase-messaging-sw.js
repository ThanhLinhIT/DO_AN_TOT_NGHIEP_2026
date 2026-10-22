// Service worker nhận thông báo đẩy FCM cho bản web khi trang đã đóng hoặc đang ẩn.
// Firebase JS SDK tự đăng ký file này (đường dẫn mặc định /firebase-messaging-sw.js) khi app gọi getToken().
// Phiên bản phải trùng với Firebase JS SDK mà firebase_core_web nạp (supportedFirebaseJsSdkVersion).

// Đăng ký TRƯỚC importScripts để xử lý chạm thông báo theo cách của app (thay cho xử lý mặc định của SDK):
// có tab đang mở → đưa lên trước và báo cho app; chưa có → mở app kèm tham số để app tự điều hướng.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.stopImmediatePropagation();
  const msg = (event.notification.data && event.notification.data.FCM_MSG) || {};
  const data = msg.data || {};
  const appRoot = new URL('./', self.location.href);
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((c) => c.url.startsWith(appRoot.href));
    if (open) {
      await open.focus();
      open.postMessage({ type: 'clinic-push-tap', data });
      return;
    }
    const url = new URL(appRoot.href);
    url.searchParams.set('push', '1');
    for (const [k, v] of Object.entries(data)) if (v) url.searchParams.set(k, v);
    await clients.openWindow(url.href);
  })());
});

importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-messaging-compat.js');

// Cấu hình Web app trên Firebase nằm ở firebase-config.js (không commit — chép từ firebase-config.example.js)
importScripts('firebase-config.js');
firebase.initializeApp(self.FIREBASE_CONFIG);

// Thông điệp có phần "notification" được SDK tự hiển thị khi trang không ở tiền cảnh.
firebase.messaging();
