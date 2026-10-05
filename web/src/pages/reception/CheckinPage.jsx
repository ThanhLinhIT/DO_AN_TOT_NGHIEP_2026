import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { Alert, Avatar, Badge, Button, Card, CardHeader, EmptyState, INPUT, Modal, SearchInput, Skeleton, showToast, cn, ErrorNotice } from '../../ui/kit.jsx';
import { api, describeError } from '../../lib/api.js';
import { useHotkey, useLoad } from '../../lib/hooks.js';
import { useQueueHub } from '../../lib/useQueueHub.js';
import { ageGender, fmtDate, fmtDateTime, fmtPhone, fmtTime, queueNo, SESSION_LABEL } from '../../lib/format.js';

/** Tiêu đề ngắn cho từng mã lỗi check-in; chi tiết lấy từ thông báo của máy chủ. */
const CHECKIN_REASON = {
  QR_NOT_FOUND: 'Không tìm thấy lịch hẹn',
  QR_USED: 'Mã đã được sử dụng',
  QR_WRONG_SESSION: 'Lịch hẹn không thuộc buổi này',
  QR_EXPIRED: 'Lịch hẹn đã hết hạn',
  QR_CANCELLED: 'Lịch hẹn đã bị hủy',
  NO_DOCTOR_ON_DUTY: 'Không có bác sĩ trực',
  VALIDATION: 'Thiếu mã lịch hẹn',
};

/* ---------- Camera quét QR (hộp thoại) ---------- */
function CameraModal({ open, onClose, onDetect }) {
  const videoRef = useRef(null);
  const detectRef = useRef(onDetect);
  detectRef.current = onDetect;
  const [error, setError] = useState('');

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
      const c = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => {
        if (result && !stopped) {
          stopped = true;
          controls?.stop();
          detectRef.current(result.getText());
        }
      });
      controls = c;
      if (stopped) c.stop();
    }
    // Chờ Modal gắn <video> vào DOM
    const t = setTimeout(() => {
      startCamera().catch(() => setError('Không mở được camera. Kiểm tra quyền truy cập camera của trình duyệt, hoặc dùng máy quét / nhập mã.'));
    }, 50);
    return () => { clearTimeout(t); stopped = true; controls?.stop(); };
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} width={560} title="Quét mã QR bằng camera" subtitle="Đưa mã QR trên điện thoại bệnh nhân vào giữa khung">
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-[#0d253d]">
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

/* ---------- Phiếu số thứ tự để in (máy in nhiệt 80mm) ---------- */
function PrintTicket({ r }) {
  if (!r) return null;
  const line = { borderTop: '1px dashed #000', margin: '6px 0' };
  return (
    <div className="print-only print-ticket" style={{ fontFamily: "Arial, sans-serif", color: "#000", textAlign: "center" }}>
      <div style={{ fontSize: 15, fontWeight: 700 }}>PHÒNG KHÁM ĐA KHOA</div>
      <div style={{ fontSize: 11 }}>PHIẾU SỐ THỨ TỰ KHÁM BỆNH</div>
      <div style={line} />
      <div style={{ fontSize: 12 }}>{r.specialtyName}</div>
      <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1.05 }}>{queueNo(r.queueNumber)}</div>
      <div style={{ fontSize: 13, fontWeight: 700 }}>BS. {r.doctorName} ({r.doctorCode})</div>
      <div style={line} />
      <div style={{ fontSize: 12, textAlign: 'left' }}>
        <div>Bệnh nhân: <b>{r.patientName}</b></div>
        <div>Mã lịch hẹn: {r.appointmentCode}</div>
        <div>Check-in: {fmtDateTime(r.checkedInAt)}</div>
      </div>
      <div style={line} />
      <div style={{ fontSize: 11 }}>Theo dõi lượt khám trên ứng dụng. Vui lòng có mặt khi được gọi — vắng mặt nhiều lần sẽ bị bỏ lượt.</div>
    </div>
  );
}

/* ---------- Kết quả check-in ---------- */
function ResultPanel({ result, onPrint }) {
  if (!result) {
    return (
      <EmptyState icon="pulse" title="Chưa có lượt check-in"
        desc="Quét mã QR, nhập mã lịch hẹn hoặc chọn bệnh nhân ở danh sách lịch hẹn chờ. Số thứ tự và bác sĩ được phân sẽ hiển thị tại đây." />
    );
  }

  if (!result.ok) {
    return (
      <div className="p-4">
        <div role="alert" className="rounded-lg border border-danger/25 bg-danger-tint p-4">
          <div className="flex items-start gap-3">
            <Icon name="warning" size={20} strokeWidth={2} className="mt-0.5 shrink-0 text-danger" />
            <div className="min-w-0">
              <div className="text-base font-semibold">Check-in không thành công: {result.reason}</div>
              <p className="mt-1 text-sm">{result.detail}</p>
              <div className="mt-3 break-all font-mono text-xs text-ink-2">Mã đã nhập: {result.input}{result.ref && ` · ${result.ref}`}</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const r = result.data;
  const info = ageGender(r.patientAge, r.patientGender);
  return (
    <div className="p-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-success/25 bg-success-tint py-2 pl-4 pr-2">
        <Icon name="check" size={20} strokeWidth={2.2} className="shrink-0 text-success" />
        <div className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">Check-in thành công.</span> Lịch hẹn <span className="font-mono">{r.appointmentCode}</span> đã vào hàng đợi.
        </div>
        <Button variant="secondary" size="sm" icon="invoice" onClick={onPrint} kbd="Ctrl+P">In phiếu</Button>
      </div>

      <div className="mt-4 grid grid-cols-[160px_minmax(0,1fr)] gap-3">
        <div className="flex flex-col items-center justify-center gap-1 rounded-xl bg-primary p-4 text-center text-white">
          <div className="text-xs text-white/80">Số thứ tự</div>
          <div className="num text-[64px] font-light leading-none">{queueNo(r.queueNumber)}</div>
          <div className="text-xs text-white/80">{r.specialtyName}</div>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="rounded-xl border border-line p-4">
            <div className="text-xs font-medium text-ink-3">Bệnh nhân</div>
            <div className="mt-2 flex items-center gap-3">
              <Avatar name={r.patientName} size={32} />
              <div className="min-w-0">
                <div className="truncate text-base font-semibold">{r.patientName}</div>
                {info && <div className="text-xs text-ink-2">{info}</div>}
              </div>
            </div>
            {r.allergyNote && (
              <div className="mt-3 flex items-center gap-2 rounded-md bg-danger-tint px-3 py-1.5 text-xs">
                <Icon name="warning" size={14} className="text-danger" /><span><b className="font-semibold">Dị ứng:</b> {r.allergyNote}</span>
              </div>
            )}
          </div>
          <div className="flex-1 rounded-xl border border-line p-4">
            <div className="text-xs font-medium text-ink-3">Bác sĩ được phân</div>
            <div className="mt-2 flex items-center gap-3">
              <Avatar name={r.doctorName} size={32} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-semibold">BS. {r.doctorName}</div>
                <div className="text-xs text-ink-2">{r.doctorTitle || r.specialtyName}</div>
              </div>
              <span className="font-mono text-sm text-ink-2">{r.doctorCode}</span>
            </div>
          </div>
        </div>
      </div>
      <p className="mt-3 flex gap-2 text-xs leading-relaxed text-ink-2">
        <Icon name="info" size={14} className="mt-px shrink-0 text-ink-3" />
        <span>Phân bác sĩ tự động: {r.assignmentReason}</span>
      </p>
    </div>
  );
}

export default function CheckinPage() {
  const [code, setCode] = useState('');
  const [camOpen, setCamOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState([]);
  const [q, setQ] = useState('');
  const inputRef = useRef(null);
  const busyRef = useRef(false);
  const pending = useLoad(() => api.get('/reception/pending'));
  const reloadPending = pending.reload;

  // Check-in ở quầy khác / bác sĩ thay đổi hàng đợi → danh sách chờ cập nhật ngay
  useQueueHub({ QueueChanged: () => reloadPending() }, () => reloadPending());
  // Bệnh nhân đặt lịch mới không phát sự kiện cho nhân viên → làm mới định kỳ
  useEffect(() => {
    const t = setInterval(() => reloadPending(), 30_000);
    return () => clearInterval(t);
  }, [reloadPending]);

  const focusInput = () => setTimeout(() => inputRef.current?.focus(), 0);
  useHotkey('F2', focusInput, { allowInInput: true });
  // Chỉ chiếm Ctrl+P khi có phiếu để in; ngoài ra để trình duyệt xử lý bình thường
  useHotkey('ctrl+p', () => window.print(), { allowInInput: true, enabled: !!result?.ok });

  async function doCheckin(raw, kind) {
    const value = raw.trim();
    if (!value || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setCamOpen(false);
    // Nội dung QR là token hex 32 ký tự (máy quét/camera); mã hiển thị dạng LH… khi nhập tay
    const body = kind === 'token' || /^[0-9a-f]{32}$/i.test(value) ? { token: value } : { code: value.toUpperCase() };
    try {
      const data = await api.post('/reception/checkin', body);
      // Giữ Date (giờ máy) — toISOString() là giờ UTC, hiển thị sẽ lệch 7 tiếng
      const withTime = { ...data, checkedInAt: new Date() };
      setResult({ ok: true, data: withTime });
      setRecent((rs) => [withTime, ...rs].slice(0, 20));
      setCode('');
      showToast({ type: 'success', title: `Số ${queueNo(data.queueNumber)} · BS. ${data.doctorName}`, msg: `${data.patientName} đã vào hàng đợi.` });
      reloadPending();
    } catch (e) {
      const d = describeError(e);
      setResult({ ok: false, input: value, reason: CHECKIN_REASON[e.code] || d.title, detail: d.message, ref: d.ref });
    } finally {
      busyRef.current = false;
      setBusy(false);
      setTimeout(() => inputRef.current?.select(), 0);
    }
  }

  const list = pending.data || [];
  const kw = q.trim().toLowerCase();
  const shown = kw ? list.filter((a) => a.patientName.toLowerCase().includes(kw) || a.code.toLowerCase().includes(kw) || (a.phone || '').includes(kw.replace(/\s/g, ''))) : list;
  const first = list[0];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl">Check-in & cấp số thứ tự</h1>
        <p className="mt-1 text-sm text-ink-2">
          {first ? `Buổi ${SESSION_LABEL[first.session].toLowerCase()} ${fmtDate(first.date)} · ` : ''}
          Còn <b className="font-semibold text-ink">{list.length}</b> lịch hẹn chờ · đã check-in tại quầy này <b className="font-semibold text-ink">{recent.length}</b>
        </p>
      </div>

      {/* Ô quét / nhập mã — luôn sẵn sàng cho máy quét cầm tay (gõ mã + Enter) */}
      <Card className="mb-4 p-4">
        <label htmlFor="checkin-code" className="mb-1.5 block text-[13px] font-medium text-ink-2">Mã QR hoặc mã lịch hẹn <span className="text-ink-3">(phím tắt F2)</span></label>
        <form onSubmit={(e) => { e.preventDefault(); doCheckin(code); }} className="flex flex-wrap items-stretch gap-2">
          <div className="relative min-w-[280px] flex-1">
            <Icon name="search" size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" />
            <input id="checkin-code" ref={inputRef} autoFocus value={code} onChange={(e) => setCode(e.target.value)} readOnly={busy}
              placeholder="Quét mã QR hoặc nhập mã lịch hẹn rồi nhấn Enter"
              autoComplete="off" spellCheck={false}
              className={cn(INPUT, 'h-11 pl-11 pr-4 font-mono text-base placeholder:font-sans placeholder:text-sm')} />
          </div>
          <Button type="submit" size="xl" loading={busy} disabled={!code.trim()} icon="check">Check-in</Button>
          <Button variant="secondary" size="xl" icon="eye" onClick={() => setCamOpen(true)}>Dùng camera</Button>
        </form>
      </Card>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card pad={false}>
            <CardHeader title="Kết quả check-in">
              {result && <Button variant="ghost" size="sm" onClick={() => { setResult(null); focusInput(); }}>Xóa</Button>}
            </CardHeader>
            <ResultPanel result={result} onPrint={() => window.print()} />
          </Card>

          {recent.length > 0 && (
            <Card pad={false}>
              <CardHeader title="Vừa check-in tại quầy này"><Badge>{recent.length}</Badge></CardHeader>
              <ul className="divide-y divide-line">
                {recent.map((r) => (
                  <li key={r.visitId} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="num w-10 text-lg font-semibold text-primary-dark">{queueNo(r.queueNumber)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{r.patientName}</div>
                      <div className="truncate text-xs text-ink-2">BS. {r.doctorName} · {r.specialtyName}</div>
                    </div>
                    <span className="num text-xs text-ink-3">{fmtTime(r.checkedInAt)}</span>
                    <Button variant="ghost" size="sm" icon="invoice" onClick={() => { setResult({ ok: true, data: r }); setTimeout(() => window.print(), 50); }}>In lại</Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <Card pad={false} className="flex max-h-[calc(100vh-260px)] min-h-[360px] flex-col xl:sticky xl:top-0">
          <CardHeader title="Lịch hẹn chờ check-in"><Badge>{list.length}</Badge></CardHeader>
          <div className="border-b border-line p-3">
            <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên, SĐT hoặc mã lịch hẹn…" className="w-full" />
          </div>
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
            {pending.loading ? (
              <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} h={44} />)}</div>
            ) : pending.error ? (
              <div className="p-4"><ErrorNotice error={pending.error} onRetry={reloadPending} /></div>
            ) : shown.length === 0 ? (
              <EmptyState compact icon={kw ? 'search' : 'calendar'} title={kw ? 'Không tìm thấy lịch hẹn' : 'Không còn lịch hẹn chờ'}
                desc={kw ? 'Thử tìm bằng số điện thoại hoặc mã lịch hẹn.' : 'Tất cả lịch hẹn của buổi này đã được check-in.'} />
            ) : (
              <ul className="divide-y divide-line">
                {shown.map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => doCheckin(a.code, 'code')} disabled={busy}
                      className="group flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-hover disabled:opacity-60">
                      <Avatar name={a.patientName} size={34} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{a.patientName}</div>
                        <div className="truncate text-xs text-ink-2"><span className="font-mono">{a.code}</span>{a.phone ? ` · ${fmtPhone(a.phone)}` : ''}</div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-xs text-ink-2">{a.specialtyName}</span>
                        <span className="text-xs text-primary opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">Check-in</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <CameraModal open={camOpen} onClose={() => { setCamOpen(false); focusInput(); }} onDetect={(t) => doCheckin(t, 'token')} />
      <PrintTicket r={result?.ok ? result.data : null} />
    </div>
  );
}
