import { useEffect, useRef, useState } from 'react';
import { Alert, Modal, Select, cn } from '../ui/kit.jsx';

/* ---------- Camera quét QR (hộp thoại) ---------- */
/** Lỗi getUserMedia → hướng dẫn cụ thể cho nhân viên quầy. */
function cameraErrorText(e) {
  switch (e?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Trình duyệt đang chặn camera. Bấm biểu tượng ổ khoá trên thanh địa chỉ, cho phép Camera rồi mở lại.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Không tìm thấy camera trên máy này. Dùng máy quét cầm tay hoặc nhập mã lịch hẹn.';
    case 'NotReadableError':
    case 'AbortError':
      return 'Camera không khởi động được hoặc đang được ứng dụng khác (Zoom, Teams, OBS…) sử dụng. Đóng ứng dụng đó, chọn camera khác hoặc nhập mã lịch hẹn.';
    default:
      return 'Không mở được camera. Dùng máy quét cầm tay hoặc nhập mã lịch hẹn.';
  }
}

/**
 * Quét mã QR trên điện thoại người bệnh bằng camera của máy tính (dùng ở quầy tiếp nhận và phòng cận lâm sàng).
 * Máy quét cầm tay không cần hộp thoại này: nó gõ mã vào ô nhập rồi Enter.
 */
export function QrCameraModal({ open, onClose, onDetect, subtitle = 'Đưa mã QR trên điện thoại bệnh nhân vào giữa khung' }) {
  const videoRef = useRef(null);
  const detectRef = useRef(onDetect);
  detectRef.current = onDetect;
  const [error, setError] = useState('');
  const [cameras, setCameras] = useState([]);
  const [selected, setSelected] = useState(''); // '' = tự chọn
  const [active, setActive] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    let controls;
    let stopped = false;
    setError('');
    // Thư viện quét QR (~400 KB) chỉ tải khi mở camera — quầy dùng máy quét cầm tay không phải tải
    async function startCamera() {
      const { BrowserQRCodeReader } = await import('@zxing/browser');
      if (stopped) return;
      const reader = new BrowserQRCodeReader(undefined, { delayBetweenScanAttempts: 200 });
      const open1 = async (deviceId) => {
        const c = await reader.decodeFromVideoDevice(deviceId, videoRef.current, (result) => {
          if (result && !stopped) {
            stopped = true;
            controls?.stop();
            detectRef.current(result.getText());
          }
        });
        controls = c;
        if (stopped) c.stop();
      };
      try {
        await open1(selected || undefined);
      } catch (e) {
        // Camera mặc định có thể là camera ảo không phát hình (NotReadableError) → thử lần lượt các camera còn lại
        if (selected || e?.name === 'NotAllowedError' || e?.name === 'SecurityError') throw e;
        let opened = false;
        for (const d of await BrowserQRCodeReader.listVideoInputDevices()) {
          if (stopped) return;
          try { await open1(d.deviceId); opened = true; break; } catch { /* thử camera tiếp theo */ }
        }
        if (!opened) throw e;
      }
      if (stopped) return;
      // Sau khi được cấp quyền mới đọc được tên camera
      setCameras(await BrowserQRCodeReader.listVideoInputDevices());
      setActive(videoRef.current?.srcObject?.getVideoTracks?.()[0]?.getSettings().deviceId ?? '');
    }
    // Chờ Modal gắn <video> vào DOM
    const t = setTimeout(() => {
      startCamera().catch((e) => { if (!stopped) setError(cameraErrorText(e)); });
    }, 50);
    return () => { clearTimeout(t); stopped = true; controls?.stop(); };
  }, [open, selected]);

  return (
    <Modal open={open} onClose={onClose} width={560} title="Quét mã QR bằng camera" subtitle={subtitle}>
      {cameras.length > 1 && (
        <div className="mb-3 flex items-center gap-2 text-[13px] text-ink-2">
          <span className="shrink-0">Camera</span>
          <Select className="flex-1" value={selected || active} onChange={(e) => setSelected(e.target.value)}
            options={cameras.map((c, i) => ({ value: c.deviceId, label: c.label || `Camera ${i + 1}` }))} />
        </div>
      )}
      <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-[#0d253d]">
        <video ref={videoRef} muted playsInline className={cn('absolute inset-0 size-full object-cover', error && 'hidden')} />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="relative size-52">
            {['left-0 top-0 border-l-[3px] border-t-[3px]', 'right-0 top-0 border-r-[3px] border-t-[3px]',
              'bottom-0 left-0 border-b-[3px] border-l-[3px]', 'bottom-0 right-0 border-b-[3px] border-r-[3px]'].map((c) => (
              <span key={c} className={cn('absolute size-9 border-white/90', c)} />
            ))}
            {!error && <span className="absolute inset-x-2 h-0.5 animate-scan bg-primary" />}
          </div>
        </div>
        {error && <div className="absolute inset-x-4 bottom-4"><Alert tone="danger">{error}</Alert></div>}
      </div>
    </Modal>
  );
}
