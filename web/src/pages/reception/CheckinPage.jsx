import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { Alert, AllergyTag, Badge, Button, CounterTag, LateTag, Code, EmptyState, INPUT, Input, Kbd, Modal, Panel, PriorityTag, SearchInput, Select, StatusBadge, Tabs, showToast, cn, ErrorNotice } from '../../ui/kit.jsx';
import { DataTable } from '../../ui/DataTable.jsx';
import { api, describeError } from '../../lib/api.js';
import { toastError, useHotkey, useLoad, useNow } from '../../lib/hooks.js';
import { useQueueHub } from '../../lib/useQueueHub.js';
import { clinicName } from '../../lib/serverClock.js';
import { ageGender, fmtDate, fmtDateTime, fmtPhone, fmtTime, GENDER_LABEL, parseLocal, PRIORITY_REASONS, priorityByAge, queueNo, sessionNow, SESSION_LABEL, SESSION_TIME } from '../../lib/format.js';

/** Tiêu đề ngắn cho từng mã lỗi check-in; chi tiết lấy từ thông báo của máy chủ. */
const CHECKIN_REASON = {
  QR_NOT_FOUND: 'Không tìm thấy lịch hẹn',
  QR_USED: 'Mã đã được sử dụng',
  QR_WRONG_SESSION: 'Chưa đến buổi của lịch hẹn',
  LATE_CHECKIN_CLOSED: 'Quá giờ nhận người đến trễ',
  SPECIALTY_REQUIRED: 'Lịch hẹn chưa xác định khoa',
  QUOTA_FULL: 'Khoa đã đủ ngưỡng',
  DUPLICATE_BOOKING: 'Trùng lịch hẹn ở khoa đích',
  QR_EXPIRED: 'Lịch hẹn đã hết hạn',
  QR_CANCELLED: 'Lịch hẹn đã bị hủy',
  NO_DOCTOR_ON_DUTY: 'Không có bác sĩ trực',
  VALIDATION: 'Thiếu mã lịch hẹn',
};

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

function CameraModal({ open, onClose, onDetect }) {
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
    <Modal open={open} onClose={onClose} width={560} title="Quét mã QR bằng camera" subtitle="Đưa mã QR trên điện thoại bệnh nhân vào giữa khung">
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


/* ---------- Chọn khoa & check-in / Đổi khoa ---------- */
/**
 * Lịch chưa xác định khoa: chọn khoa, giữ số 50x, khoa đầy vẫn nhận (máy chủ trả cảnh báo).
 * Lịch đã có khoa (chọn nhầm): đổi sang khoa còn chỗ, cấp số mới ở khoa đích. Cả hai check-in luôn.
 */
function SpecialtyModal({ appt, busy, onClose, onSubmit }) {
  const list = useLoad(() => (appt ? api.get('/reception/specialties') : Promise.resolve([])), [appt?.id]);
  const [picked, setPicked] = useState(null);
  if (!appt) return null;
  const change = appt.specialtyId != null;
  const full = (s) => s.maxBookings == null || s.booked >= s.maxBookings;
  const disabledWhy = (s) => s.id === appt.specialtyId ? 'Khoa hiện tại' : !s.doctorsOnDuty ? 'Không có bác sĩ trực' : change && full(s) ? 'Đã đủ ngưỡng' : null;
  const target = list.data?.find((s) => s.id === picked);
  return (
    <Modal open onClose={onClose} width={560} title={change ? 'Đổi khoa & check-in' : 'Chọn khoa & check-in'}
      subtitle={`${appt.patientName} · ${appt.code} · số ${queueNo(appt.bookingNo)}`}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Hủy bỏ</Button>
        <Button loading={busy} disabled={!target} onClick={() => onSubmit(appt, target)}>{target ? `Check-in vào ${target.name}` : 'Chọn một khoa'}</Button>
      </>}>
      {appt.symptomNote && (
        <div className="mb-3 rounded-md border border-violet/25 bg-violet-tint px-3 py-2 text-[13px]">
          <b className="font-semibold text-violet">Triệu chứng bệnh nhân ghi:</b> {appt.symptomNote}
        </div>
      )}
      <div className="mb-2 text-xs text-ink-2">
        {change
          ? `Đang ở khoa ${appt.specialtyName}. Đổi khoa sẽ cấp số mới ở cuối dãy khoa đích; mã lịch hẹn giữ nguyên.`
          : `Bệnh nhân giữ số ${queueNo(appt.bookingNo)}. Khoa đã đủ ngưỡng vẫn nhận được (vượt hạn mức).`}
      </div>
      {list.error ? <ErrorNotice error={list.error} onRetry={list.reload} /> : (
        <div role="radiogroup" aria-label="Khoa" className="max-h-[50vh] overflow-auto rounded-md border border-line">
          {(list.data || []).map((s) => {
            const why = disabledWhy(s);
            return (
              <label key={s.id} className={cn('flex cursor-pointer items-center gap-3 border-b border-line px-3 py-2 text-[13.5px] last:border-b-0',
                why ? 'cursor-not-allowed text-ink-3' : 'hover:bg-[#f4f7fa]', picked === s.id && 'bg-primary-tint')}>
                <input type="radio" name="specialty" disabled={!!why} checked={picked === s.id} onChange={() => setPicked(s.id)} />
                <span className="flex-1 font-medium">{s.name}</span>
                <span className="num text-xs text-ink-2">{s.doctorsOnDuty} BS trực · {s.booked}/{s.maxBookings ?? '—'}</span>
                {why ? <span className="w-[140px] text-right text-xs">{why}</span>
                  : <span className="w-[140px] text-right">{full(s) && <Badge size="sm" variant="orange">Vượt hạn mức</Badge>}</span>}
              </label>
            );
          })}
          {list.data?.length === 0 && <EmptyState title="Ngoài giờ khám — không có khoa nào đang nhận" />}
        </div>
      )}
    </Modal>
  );
}

/* ---------- Đánh dấu đối tượng ưu tiên ---------- */
function PriorityModal({ visit, busy, onClose, onSubmit }) {
  const suggested = visit ? priorityByAge(visit.patientAge) : null;
  const [reason, setReason] = useState(suggested || '');
  if (!visit) return null;
  return (
    <Modal open onClose={onClose} width={480} title="Đánh dấu đối tượng ưu tiên"
      subtitle={`Số ${queueNo(visit.queueNumber)} · ${visit.patientName}${visit.patientAge != null ? ` · ${visit.patientAge} tuổi` : ''}`}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Hủy bỏ</Button>
        <Button loading={busy} disabled={!reason} onClick={() => onSubmit(visit, reason)}>Xếp ưu tiên</Button>
      </>}>
      <p className="mb-2.5 text-[13px] text-ink-2">
        Theo Luật Khám bệnh, chữa bệnh. Bệnh nhân được xếp lên trước những người không ưu tiên trong hàng đợi của BS. {visit.doctorName}. Kiểm tra giấy tờ khi cần.
      </p>
      <div role="radiogroup" aria-label="Đối tượng ưu tiên" className="rounded-md border border-line">
        {PRIORITY_REASONS.map((r) => (
          <label key={r} className={cn('flex cursor-pointer items-center gap-3 border-b border-line px-3 py-2 text-[13.5px] last:border-b-0 hover:bg-[#f4f7fa]', reason === r && 'bg-primary-tint')}>
            <input type="radio" name="priority" checked={reason === r} onChange={() => setReason(r)} />
            <span className="flex-1">{r}</span>
            {r === suggested && <span className="text-xs text-ink-3">theo tuổi trong hồ sơ</span>}
          </label>
        ))}
      </div>
    </Modal>
  );
}

/* ---------- Hủy lịch hộ bệnh nhân ---------- */
const CANCEL_REASONS = ['Bệnh nhân gọi điện báo không đến', 'Bệnh nhân đặt nhầm ngày / buổi', 'Bệnh nhân đặt trùng lịch'];

function CancelModal({ appt, busy, onClose, onSubmit }) {
  const [preset, setPreset] = useState(CANCEL_REASONS[0]);
  const [other, setOther] = useState('');
  if (!appt) return null;
  const reason = preset === 'other' ? other.trim() : preset;
  return (
    <Modal open onClose={onClose} width={480} title="Hủy lịch hẹn"
      subtitle={`${appt.patientName} · ${appt.code} · số ${queueNo(appt.bookingNo)} · ${appt.specialtyName}`}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Không hủy</Button>
        <Button variant="danger" loading={busy} disabled={!reason} onClick={() => onSubmit(appt, reason)}>Hủy lịch hẹn</Button>
      </>}>
      <p className="mb-2.5 text-[13px] text-ink-2">Bệnh nhân nhận thông báo kèm lý do; mã QR hết hiệu lực. Không hoàn tác được.</p>
      <div role="radiogroup" aria-label="Lý do hủy" className="rounded-md border border-line">
        {[...CANCEL_REASONS, 'other'].map((r) => (
          <label key={r} className={cn('flex cursor-pointer items-center gap-3 border-b border-line px-3 py-2 text-[13.5px] last:border-b-0 hover:bg-[#f4f7fa]', preset === r && 'bg-primary-tint')}>
            <input type="radio" name="cancel-reason" checked={preset === r} onChange={() => setPreset(r)} />
            <span className="flex-1">{r === 'other' ? 'Lý do khác' : r}</span>
          </label>
        ))}
      </div>
      {preset === 'other' && (
        <Input className="mt-2.5" autoFocus value={other} onChange={(e) => setOther(e.target.value)} maxLength={300} placeholder="Nhập lý do hủy" />
      )}
    </Modal>
  );
}

/* ---------- Phiếu số thứ tự ---------- */
/** "Khám dự kiến khoảng 08:50 · 3 người phía trước" — chỉ khi còn đang chờ. */
function estimateText(r) {
  if (r.status !== 'Waiting' || r.estimatedAt == null) return null;
  return `Khám dự kiến khoảng ${fmtTime(r.estimatedAt)} · ${r.ahead ? `${r.ahead} người phía trước` : 'bạn là người tiếp theo'}`;
}

/** Bản in (máy in nhiệt 80mm). */
function PrintTicket({ r }) {
  if (!r) return null;
  const line = { borderTop: '1px dashed #000', margin: '6px 0' };
  const est = estimateText(r);
  return (
    <div className="print-only print-ticket" style={{ fontFamily: "Arial, sans-serif", color: "#000", textAlign: "center" }}>
      <div style={{ fontSize: 15, fontWeight: 700 }}>{clinicName().toUpperCase()}</div>
      <div style={{ fontSize: 11 }}>PHIẾU SỐ THỨ TỰ KHÁM BỆNH</div>
      <div style={line} />
      <div style={{ fontSize: 12 }}>{r.specialtyName}</div>
      <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1.05 }}>{queueNo(r.queueNumber)}</div>
      <div style={{ fontSize: 13, fontWeight: 700 }}>BS. {r.doctorName} ({r.doctorCode})</div>
      {r.doctorRoom && <div style={{ fontSize: 15, fontWeight: 700 }}>{r.doctorRoom}</div>}
      {r.isPriority && <div style={{ fontSize: 12, fontWeight: 700 }}>ƯU TIÊN · {r.priorityReason}</div>}
      <div style={line} />
      <div style={{ fontSize: 12, textAlign: 'left' }}>
        <div>Bệnh nhân: <b>{r.patientName}</b></div>
        <div>Mã lịch hẹn: {r.appointmentCode}</div>
        {est && <div>{est}</div>}
        <div>Check-in: {fmtDateTime(r.checkedInAt)}</div>
      </div>
      <div style={line} />
      <div style={{ fontSize: 11 }}>Theo dõi lượt khám trên ứng dụng. Vui lòng có mặt khi được gọi — vắng mặt nhiều lần sẽ bị bỏ lượt.</div>
    </div>
  );
}

/** Xem trước phiếu trên màn hình (đúng khổ 80mm). */
function TicketPreview({ r }) {
  if (!r) {
    return (
      <div className="mx-auto w-[252px] rounded-[2px] border border-dashed border-line-strong bg-[#fbfcfd] px-4 py-10 text-center text-[13px] text-ink-3">
        Chưa có phiếu.<br />Check-in một lịch hẹn để in số thứ tự.
      </div>
    );
  }
  const dash = 'my-2 border-t border-dashed border-[#9aa6b2]';
  const est = estimateText(r);
  return (
    <div className="mx-auto w-[252px] bg-white px-4 pb-4 pt-3.5 text-center text-[#111] shadow-[0_1px_2px_rgba(0,0,0,.08),0_0_0_1px_#e1e6eb]" style={{ fontFamily: 'Arial, sans-serif' }}>
      <div className="text-[13px] font-bold tracking-wide">{clinicName().toUpperCase()}</div>
      <div className="text-[10.5px]">PHIẾU SỐ THỨ TỰ KHÁM BỆNH</div>
      <div className={dash} />
      <div className="text-xs">{r.specialtyName.toUpperCase()}</div>
      <div className="num text-[60px] font-extrabold leading-[1.05] tracking-tight">{queueNo(r.queueNumber)}</div>
      <div className="text-[12.5px] font-bold">BS. {r.doctorName} ({r.doctorCode})</div>
      {r.doctorRoom && <div className="text-[14px] font-bold">{r.doctorRoom}</div>}
      {r.isPriority && <div className="mt-0.5 text-[11px] font-bold">ƯU TIÊN · {r.priorityReason}</div>}
      <div className={dash} />
      <div className="text-left font-mono text-[11px] leading-relaxed">
        <div>BN : <b>{r.patientName.toUpperCase()}</b></div>
        {(r.patientAge != null || r.patientGender) && <div>TT : {ageGender(r.patientAge, r.patientGender)}</div>}
        <div>Mã : {r.appointmentCode}</div>
        {est && <div>DK : ~{fmtTime(r.estimatedAt)} · trước {r.ahead} người</div>}
        <div>Giờ: {fmtDateTime(r.checkedInAt)}</div>
      </div>
      <div className={dash} />
      <div className="text-[10px] leading-snug">Theo dõi lượt khám trên ứng dụng. Có mặt khi được gọi — vắng mặt nhiều lần sẽ bị bỏ lượt.</div>
    </div>
  );
}

export default function CheckinPage() {
  const [code, setCode] = useState('');
  const [camOpen, setCamOpen] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('pending');
  const [assign, setAssign] = useState(null);         // lịch hẹn đang chọn / đổi khoa
  const [cancelTarget, setCancelTarget] = useState(null);
  const [priorityTarget, setPriorityTarget] = useState(null);
  const [q, setQ] = useState('');
  const inputRef = useRef(null);
  const busyRef = useRef(false);
  const now = useNow(30_000);
  const pending = useLoad(() => api.get('/reception/pending'));
  const checked = useLoad(() => api.get('/reception/checked-in'));
  const reloadPending = pending.reload;
  const reloadChecked = checked.reload;
  const reloadAll = useCallback(() => { reloadPending(); reloadChecked(); }, [reloadPending, reloadChecked]);

  // Check-in ở quầy khác / bác sĩ thay đổi hàng đợi → danh sách cập nhật ngay
  useQueueHub({ QueueChanged: () => reloadAll() }, () => reloadAll());
  // Bệnh nhân đặt / hủy lịch trên app không phát sự kiện cho nhân viên → làm mới định kỳ
  useEffect(() => {
    const t = setInterval(reloadPending, 30_000);
    return () => clearInterval(t);
  }, [reloadPending]);

  // Phiếu đang xem lấy bản mới nhất từ danh sách đã check-in (trạng thái, số người phía trước, ưu tiên)
  const ticketId = ticket?.visitId;
  const doneList = checked.data || [];
  const shownTicket = (ticketId && doneList.find((r) => r.visitId === ticketId)) || ticket;

  const focusInput = () => setTimeout(() => inputRef.current?.focus(), 0);
  useHotkey('F2', focusInput, { allowInInput: true });
  useHotkey('F4', () => setCamOpen(true), { allowInInput: true });
  // Chỉ chiếm Ctrl+P khi có phiếu để in; ngoài ra để trình duyệt xử lý bình thường
  useHotkey('ctrl+p', () => window.print(), { allowInInput: true, enabled: !!ticket });

  const list = pending.data || [];

  async function guarded(fn) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try { await fn(); } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function doCheckin(raw, kind) {
    const value = raw.trim();
    if (!value) return;
    setCamOpen(false);
    guarded(async () => {
      // Nội dung QR là token hex 32 ký tự (máy quét/camera); mã hiển thị dạng LH… khi nhập tay
      const body = kind === 'token' || /^[0-9a-f]{32}$/i.test(value) ? { token: value } : { code: value.toUpperCase() };
      try {
        onCheckedIn(await api.post('/reception/checkin', body));
      } catch (e) {
        // Lịch chưa xác định khoa (quét QR hoặc nhập mã) → mở luôn hộp thoại chọn khoa
        const row = e.code === 'SPECIALTY_REQUIRED' && list.find((a) => a.id === e.data?.appointmentId || a.code === value.toUpperCase());
        if (row) { setError(null); setAssign(row); } else checkinError(e, value);
      }
      setTimeout(() => inputRef.current?.select(), 0);
    });
  }

  function onCheckedIn(data) {
    setTicket(data);
    setError(null);
    setCode('');
    const est = estimateText(data);
    showToast({
      type: data.arrivedLate || data.warning ? 'warning' : 'success',
      title: `Số ${queueNo(data.queueNumber)} · ${data.specialtyName} · BS. ${data.doctorName}${data.doctorRoom ? ` · ${data.doctorRoom}` : ''}`,
      msg: [data.arrivedLate
        ? `${data.patientName} đến trễ (giờ hẹn ${fmtTime(data.expectedAt)}) — xếp theo giờ check-in.`
        : `${data.patientName} đã vào hàng đợi theo số.`, est && `${est}.`, data.warning].filter(Boolean).join(' '),
    });
    reloadAll();
  }

  function checkinError(e, input) {
    const d = describeError(e);
    setError({ input, reason: CHECKIN_REASON[e.code] || d.title, detail: d.message, ref: d.ref });
  }

  function checkinToSpecialty(a, s) {
    guarded(async () => {
      try {
        onCheckedIn(await api.post(`/reception/appointments/${a.id}/checkin`, { specialtyId: s.id }));
      } catch (e) {
        checkinError(e, a.code);
      }
      setAssign(null);
      focusInput();
    });
  }

  function setPriority(v, reason) {
    guarded(async () => {
      try {
        const r = await api.post(`/reception/visits/${v.visitId}/priority`, { reason });
        setTicket(r);
        setPriorityTarget(null);
        showToast({ type: 'success', title: reason ? `Số ${queueNo(r.queueNumber)} được xếp ưu tiên` : `Đã bỏ ưu tiên số ${queueNo(r.queueNumber)}`,
          msg: reason ? `${r.patientName} — ${reason}. ${r.ahead ? `Còn ${r.ahead} người phía trước.` : 'Là người tiếp theo.'}` : `${r.patientName} về lại thứ tự theo giờ.` });
        reloadChecked();
      } catch (e) {
        toastError(e, 'Không đổi được ưu tiên');
        setPriorityTarget(null);
      }
    });
  }

  function cancelAppt(a, reason) {
    guarded(async () => {
      try {
        await api.post(`/reception/appointments/${a.id}/cancel`, { reason });
        showToast({ type: 'info', title: `Đã hủy lịch ${a.code}`, msg: `${a.patientName} nhận thông báo kèm lý do: ${reason}.` });
        if (code.trim().toUpperCase() === a.code) setCode('');
        reloadPending();
      } catch (e) {
        toastError(e, 'Không hủy được lịch hẹn');
      }
      setCancelTarget(null);
    });
  }

  const kw = q.trim().toLowerCase();
  const kwDigits = kw.replace(/\s/g, '');
  const match = (name, c, phone) => !kw || name.toLowerCase().includes(kw) || c.toLowerCase().includes(kw) || (kwDigits && (phone || '').includes(kwDigits));
  // Qua giờ hẹn mà chưa check-in → tab "Check-in muộn" (vẫn nhận, xếp theo giờ check-in; sát cuối buổi thì quầy ngừng nhận)
  const isLate = (a) => a.lateClosed || parseLocal(a.expectedAt) < now;
  const onTime = list.filter((a) => !isLate(a));
  const late = list.filter(isLate);
  const shown = (tab === 'late' ? late : onTime).filter((a) => match(a.patientName, a.code, a.phone));
  const doneShown = doneList.filter((r) => match(r.patientName, r.appointmentCode, ''));
  const ses = sessionNow(now);
  const priorityHint = shownTicket && shownTicket.status === 'Waiting' && !shownTicket.isPriority && priorityByAge(shownTicket.patientAge);

  const pendingCols = [
    { key: 'bookingNo', label: 'Số', width: 56, sortable: true, render: (a) => <span className="num font-bold">{queueNo(a.bookingNo)}</span> },
    { key: 'expectedAt', label: 'Giờ hẹn', width: 76, sortable: true, render: (a) => (
      <span className={cn('num', isLate(a) && 'font-semibold text-warning')}>{fmtTime(a.expectedAt)}</span>
    ) },
    { key: 'code', label: 'Mã lịch hẹn', width: 128, render: (a) => <Code strong>{a.code}</Code> },
    { key: 'patientName', label: 'Họ tên', sortable: true, render: (a) => <span className="font-medium">{a.patientName}</span> },
    { key: 'age', label: 'Tuổi', width: 52, render: (a) => <span className="num">{a.patientAge ?? '—'}</span> },
    { key: 'gender', label: 'Giới', width: 52, render: (a) => GENDER_LABEL[a.patientGender] || '—' },
    { key: 'phone', label: 'Điện thoại', width: 116, render: (a) => <span className="num">{fmtPhone(a.phone) || '—'}</span> },
    { key: 'specialtyName', label: 'Chuyên khoa', width: 180, sortable: true, render: (a) => a.specialtyId != null ? a.specialtyName : (
      <div className="min-w-0 py-0.5">
        <Badge size="sm" variant="violet">Chưa xác định khoa</Badge>
        {a.symptomNote && <div className="mt-0.5 truncate text-xs text-ink-2" title={a.symptomNote}>{a.symptomNote}</div>}
      </div>
    ) },
    { key: 'act', label: '', width: 210, align: 'right', render: (a) => (
      <span className="inline-flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant="dangerLink" disabled={busy} onClick={() => setCancelTarget(a)}>Hủy lịch</Button>
        {a.lateClosed ? (
          <span title="Đã quá giờ hẹn và sát giờ kết thúc buổi — hướng dẫn bệnh nhân đặt lịch buổi khác"
            className="inline-flex h-7 items-center rounded-md border border-line px-2 text-xs font-medium text-ink-3">Quá giờ nhận</span>
        ) : (
          <>
            {a.specialtyId != null && <Button size="sm" variant="link" disabled={busy} onClick={() => setAssign(a)}>Đổi khoa</Button>}
            {a.specialtyId == null ? (
              <Button size="sm" variant={isLate(a) ? 'warningOutline' : 'primary'} disabled={busy} onClick={() => setAssign(a)} title="Chọn chuyên khoa rồi check-in">Chọn khoa</Button>
            ) : (
              <Button size="sm" variant={isLate(a) ? 'warningOutline' : 'primary'} disabled={busy} onClick={() => doCheckin(a.code, 'code')}>
                {isLate(a) ? 'Check-in muộn' : 'Check-in'}
              </Button>
            )}
          </>
        )}
      </span>
    ) },
  ];
  const doneCols = [
    { key: 'queueNumber', label: 'STT', width: 60, render: (r) => <span className="num font-bold">{queueNo(r.queueNumber)}</span> },
    { key: 'patientName', label: 'Họ tên', render: (r) => (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 py-0.5"><span className="font-medium">{r.patientName}</span>{r.isPriority && <PriorityTag reason={r.priorityReason} />}{r.arrivedLate && <LateTag expectedAt={r.expectedAt} />}{r.assignedAtCounter && <CounterTag />}{r.allergyNote && <AllergyTag note={r.allergyNote} />}</span>
    ) },
    { key: 'specialtyName', label: 'Chuyên khoa', width: 120 },
    { key: 'doctor', label: 'Bác sĩ · phòng', width: 210, render: (r) => (
      <div className="py-0.5"><Code>{r.doctorCode}</Code> BS. {r.doctorName}{r.doctorRoom && <div className="text-xs text-ink-2">{r.doctorRoom}</div>}</div>
    ) },
    { key: 'status', label: 'Trạng thái', width: 116, render: (r) => <StatusBadge map="visit" value={r.status} size="sm" /> },
    { key: 'time', label: 'Check-in', width: 72, render: (r) => <span className="num">{fmtTime(r.checkedInAt)}</span> },
    { key: 'act', label: '', width: 84, align: 'right', render: (r) => (
      <Button size="sm" variant="link" onClick={(e) => { e.stopPropagation(); setTicket(r); }}>Xem phiếu</Button>
    ) },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Thanh quét mã — luôn sẵn sàng cho máy quét cầm tay (gõ mã + Enter) */}
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line bg-white px-5 py-2.5">
        <div className="min-w-0">
          <h1 className="text-lg">Check-in & cấp số</h1>
          <div className="text-[12.5px] text-ink-2">
            {ses.open ? `Buổi ${SESSION_LABEL[ses.session].toLowerCase()} ${fmtDate(now)} (${SESSION_TIME[ses.session]})` : `${fmtDate(now)} · ngoài giờ nhận check-in`}
            {' · '}{list.length} chờ · {doneList.length} đã check-in
          </div>
        </div>
        <div className="flex-1" />
        <form onSubmit={(e) => { e.preventDefault(); doCheckin(code); }} className="flex items-center gap-2">
          <div className="relative">
            <Kbd className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2">F2</Kbd>
            <input id="checkin-code" ref={inputRef} autoFocus value={code} onChange={(e) => setCode(e.target.value)} readOnly={busy}
              placeholder="Quét QR hoặc nhập mã lịch hẹn" aria-label="Mã QR hoặc mã lịch hẹn"
              autoComplete="off" spellCheck={false}
              className={cn(INPUT, 'h-[38px] w-[340px] pl-11 pr-3 font-mono text-sm tracking-wide placeholder:font-sans placeholder:tracking-normal')} />
          </div>
          <Button type="submit" size="lg" loading={busy} disabled={!code.trim()}>Check-in</Button>
          <Button size="lg" variant="outline" kbd="F4" onClick={() => setCamOpen(true)}>Camera</Button>
        </form>
      </div>

      {error && (
        <div role="alert" className="flex shrink-0 items-center gap-2.5 border-b border-danger/20 bg-danger-tint px-5 py-2 text-[13.5px]">
          <Icon name="warning" size={16} strokeWidth={2} className="shrink-0 text-danger" />
          <span className="min-w-0"><b className="font-semibold text-danger">Check-in không thành công: {error.reason}.</b> {error.detail}</span>
          <span className="break-all font-mono text-xs text-ink-2">Mã: {error.input}{error.ref && ` · ${error.ref}`}</span>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={() => { setError(null); focusInput(); }}>Đóng</Button>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 px-5 py-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="flex min-h-0 min-w-0 flex-col rounded-md border border-line bg-white">
          <div className="flex h-10 shrink-0 items-center gap-3 border-b border-line pl-3.5 pr-2">
            <Tabs className="flex-1 border-b-0" active={tab} onChange={setTab}
              tabs={[{ id: 'pending', label: 'Chờ check-in', count: onTime.length }, { id: 'late', label: 'Check-in muộn', count: late.length },
                { id: 'done', label: 'Đã check-in', count: doneList.length }]} />
            <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên, SĐT, mã lịch hẹn" className="w-60" />
          </div>
          {tab !== 'done' ? (
            pending.error
              ? <div className="p-3"><ErrorNotice error={pending.error} onRetry={reloadPending} /></div>
              : <DataTable fill bare columns={pendingCols} rows={shown} loading={pending.loading} rowKey={(a) => a.id}
                  onRowClick={(a) => { if (!a.lateClosed) { setCode(a.code); focusInput(); } }} selected={list.find((a) => a.code === code.trim().toUpperCase())?.id}
                  rowLabel={(a) => `Chọn lịch hẹn ${a.code} — ${a.patientName}`}
                  rowClassName={(a) => a.lateClosed && 'text-ink-3'}
                  empty={<EmptyState title={kw && list.length ? 'Không tìm thấy lịch hẹn'
                    : !ses.open ? 'Ngoài giờ nhận check-in' : tab === 'late' ? 'Không có lịch hẹn nào quá giờ hẹn' : 'Không còn lịch hẹn chờ check-in trong buổi này'} />} />
          ) : (
            checked.error
              ? <div className="p-3"><ErrorNotice error={checked.error} onRetry={reloadChecked} /></div>
              : <DataTable fill bare columns={doneCols} rows={doneShown} loading={checked.loading} rowKey={(r) => r.visitId}
                  onRowClick={setTicket} selected={ticketId}
                  empty={<EmptyState title={kw && doneList.length ? 'Không tìm thấy lượt check-in' : 'Chưa có lượt check-in nào trong buổi'} />} />
          )}
          <div className="shrink-0 border-t border-line px-3 py-1.5 text-xs text-ink-3">
            {tab === 'done'
              ? 'Danh sách chung của mọi quầy trong buổi. Chọn một dòng để xem, in lại phiếu hoặc đánh dấu ưu tiên.'
              : 'Nhấn một dòng để đưa mã lên ô nhập, Enter để check-in. Đúng giờ xếp theo số; qua giờ hẹn thì xếp theo giờ check-in.'}
          </div>
        </section>

        <Panel title="Phiếu số thứ tự" className="min-h-0" bodyClassName="overflow-auto bg-[#f1f4f7]"
          right={<Button size="sm" variant="outline" icon="invoice" disabled={!shownTicket} kbd="Ctrl+P" onClick={() => window.print()}>In phiếu</Button>}>
          <TicketPreview r={shownTicket} />
          {priorityHint && (
            <div className="mt-3 rounded-md border border-primary/25 bg-primary-tint px-2.5 py-2 text-xs leading-normal">
              <b className="font-semibold text-primary-dark">{shownTicket.patientAge} tuổi — thuộc diện ưu tiên</b> ({priorityHint.toLowerCase()}).
              <Button size="sm" variant="link" className="ml-1" disabled={busy} onClick={() => setPriorityTarget(shownTicket)}>Xếp ưu tiên</Button>
            </div>
          )}
          {shownTicket?.status === 'Waiting' && (
            <div className="mt-2 flex items-center gap-2 px-1 text-xs text-ink-2">
              {shownTicket.isPriority
                ? <><span className="flex-1"><b className="font-semibold text-primary-dark">Ưu tiên:</b> {shownTicket.priorityReason}</span>
                    <Button size="sm" variant="link" disabled={busy} onClick={() => setPriority(shownTicket, null)}>Bỏ ưu tiên</Button></>
                : !priorityHint && <><span className="flex-1">Người cao tuổi, trẻ nhỏ, phụ nữ có thai…?</span>
                    <Button size="sm" variant="link" disabled={busy} onClick={() => setPriorityTarget(shownTicket)}>Đánh dấu ưu tiên</Button></>}
            </div>
          )}
          {shownTicket?.assignmentReason && (
            <div className="mt-2 px-1 text-xs leading-normal text-ink-2">
              <b className="font-semibold">Phân bác sĩ tự động:</b> {shownTicket.assignmentReason}
            </div>
          )}
          {shownTicket && (
            <div className={cn('mt-2 px-1 text-xs leading-normal', shownTicket.arrivedLate ? 'text-warning' : 'text-ink-2')}>
              <b className="font-semibold">Thứ tự:</b>{' '}
              {shownTicket.isPriority ? 'đối tượng ưu tiên — xếp trước người không ưu tiên.'
                : shownTicket.arrivedLate
                  ? `đến trễ so với giờ hẹn ${fmtTime(shownTicket.expectedAt)} — xếp theo giờ check-in ${fmtTime(shownTicket.priorityAt)}.`
                  : `theo số, giờ hẹn ${fmtTime(shownTicket.expectedAt)}.`}
            </div>
          )}
          {shownTicket?.allergyNote && (
            <div className="mt-2 px-1 text-xs text-danger"><b className="font-semibold">Dị ứng:</b> {shownTicket.allergyNote}</div>
          )}
        </Panel>
      </div>

      <SpecialtyModal key={assign?.id} appt={assign} busy={busy} onClose={() => { setAssign(null); focusInput(); }} onSubmit={checkinToSpecialty} />
      <PriorityModal key={`p${priorityTarget?.visitId}`} visit={priorityTarget} busy={busy} onClose={() => setPriorityTarget(null)} onSubmit={setPriority} />
      <CancelModal key={`c${cancelTarget?.id}`} appt={cancelTarget} busy={busy} onClose={() => { setCancelTarget(null); focusInput(); }} onSubmit={cancelAppt} />
      <CameraModal open={camOpen} onClose={() => { setCamOpen(false); focusInput(); }} onDetect={(t) => doCheckin(t, 'token')} />
      <PrintTicket r={shownTicket} />
    </div>
  );
}
