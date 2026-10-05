import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router-dom';
import { Icon } from '../../ui/Icon.jsx';
import { Alert, Badge, Button, Card, ConfirmDialog, Field, IconButton, INPUT, Input, Skeleton, StatusBadge, Textarea, showToast, cn, ErrorNotice } from '../../ui/kit.jsx';
import { api } from '../../lib/api.js';
import { toastError, useAction, useHotkey, useLoad } from '../../lib/hooks.js';
import { ageGender, fmtDate, fmtTime, queueNo, toDateOnly } from '../../lib/format.js';
import { PatientDrawer, PatientSummary } from '../../components/patient.jsx';
import { FileLink, VisitDetailModal, VisitDetailView, VITALS } from '../../components/visit.jsx';
import { CLSPickerModal, CLSSlipModal, UploadZone, uploadFiles } from './cls.jsx';

/* ---------- Chuyển đổi dữ liệu form ⇄ API ---------- */
const TEXT = ['symptoms', 'diagnosis', 'conclusion', 'advice', 'prescription', 'recheckDate', 'recheckNote'];
const NUM = { pulse: [20, 250, 'int'], temperature: [30, 45], bpSystolic: [50, 300, 'int'], bpDiastolic: [20, 200, 'int'], respiratoryRate: [5, 80, 'int'], spO2: [50, 100, 'int'], weightKg: [0.5, 400], heightCm: [30, 250] };

function fromExam(e) {
  const f = {};
  for (const k of TEXT) f[k] = e?.[k] ?? '';
  for (const k of Object.keys(NUM)) f[k] = e?.[k] != null ? String(e[k]).replace('.', ',') : '';
  return f;
}
const INT_RE = /^\d+$/;
const DECIMAL_RE = /^\d+([.,]\d+)?$/;

/** "" → null; "36,5" → 36.5; chuỗi không phải số → NaN. */
function parseNum(s) {
  const t = String(s).trim();
  if (t === '') return null;
  return DECIMAL_RE.test(t) ? Number(t.replace(',', '.')) : NaN;
}
function toRequest(f) {
  const r = {};
  for (const k of TEXT) r[k] = f[k].trim() || null;
  for (const k of Object.keys(NUM)) r[k] = parseNum(f[k]);
  return r;
}
function validateVitals(f) {
  const e = {};
  for (const [k, [min, max, kind]] of Object.entries(NUM)) {
    const raw = String(f[k]).trim();
    if (raw === '') continue;
    const isInt = kind === 'int';
    if (!(isInt ? INT_RE : DECIMAL_RE).test(raw)) {
      e[k] = isInt ? 'Nhập số nguyên' : 'Nhập số';
      continue;
    }
    const v = parseNum(raw);
    if (v < min || v > max) e[k] = `${min}–${max}`;
  }
  const s = parseNum(f.bpSystolic);
  const d = parseNum(f.bpDiastolic);
  if (!e.bpSystolic && !e.bpDiastolic) {
    if ((s == null) !== (d == null)) e[s == null ? 'bpSystolic' : 'bpDiastolic'] = 'Nhập đủ tâm thu và tâm trương';
    else if (s != null && d >= s) e.bpDiastolic = 'Phải nhỏ hơn tâm thu';
  }
  return e;
}

/** Phân loại BMI theo ngưỡng WHO cho người châu Á. */
function bmiCategory(bmi) {
  if (bmi < 18.5) return { label: 'Thiếu cân', abnormal: true };
  if (bmi < 23) return { label: 'Bình thường', abnormal: false };
  if (bmi < 25) return { label: 'Thừa cân', abnormal: false };
  return { label: 'Béo phì', abnormal: true };
}

function saveStateText(busy, dirty, savedAt) {
  if (busy === 'save') return 'Đang lưu…';
  if (dirty) return 'Chưa lưu';
  return savedAt ? `Đã lưu ${fmtTime(savedAt)}` : null;
}

/* ---------- Ô nhập sinh hiệu ---------- */
// Chỉ số bất thường: nền đỏ nhạt + chữ đỏ; lỗi nhập: viền đỏ
const vitalCls = (error, warn) => cn(INPUT, 'num h-10 text-[15px] font-semibold', error ? 'border-danger focus:border-danger focus:ring-danger/15' : warn && 'border-danger/50 bg-danger-tint text-danger');

function VitalInput({ label, unit, value, onChange, error, disabled, warn, id }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-ink-2">{label}</label>
      <div className="relative">
        <input id={id} value={value} onChange={onChange} disabled={disabled} inputMode="decimal" autoComplete="off"
          aria-invalid={!!error || undefined} className={cn(vitalCls(error, warn), 'pl-3 pr-14')} />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-3">{unit}</span>
      </div>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}

function Section({ n, title, extra, children, className }) {
  return (
    <Card pad={false} className={className}>
      <div className="flex min-h-12 items-center gap-3 border-b border-line px-5 py-1.5">
        <span className="num flex size-6 items-center justify-center rounded-full bg-primary-tint text-xs font-semibold text-primary">{n}</span>
        <h3 className="flex-1 text-[15px]">{title}</h3>
        {extra}
      </div>
      <div className="p-5">{children}</div>
    </Card>
  );
}

/* ---------- Thanh bệnh nhân + thao tác (cố định) ---------- */
function StickyBar({ v, onBack, saveState, children }) {
  return (
    <div className="sticky top-0 z-30 -mx-6 -mt-6 mb-5 border-b border-line bg-white px-6 py-3 shadow-card xl:-mx-8 xl:px-8">
      <div className="flex flex-wrap items-center gap-3">
        <IconButton icon="chevronLeft" tip="Về hàng đợi" onClick={onBack} size={36} className="rounded-lg border border-line" />
        <div className="num flex h-11 min-w-11 items-center justify-center rounded-lg bg-primary px-2 text-xl font-semibold text-white">{queueNo(v.queueNumber)}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-[17px] font-semibold">{v.patientName}</span>
            <StatusBadge map="visit" value={v.status} size="sm" />
            {v.returnedFromCls && v.status !== 'Done' && <Badge variant="orange" size="sm">Khám lần 2 · đã có KQ CLS</Badge>}
          </div>
          <div className="text-xs text-ink-2">
            <span className="font-mono text-ink">{v.patientCode}</span>
            {' · '}{ageGender(v.patientAge, v.patientGender)}
            {' · '}{fmtDate(v.date)}
          </div>
        </div>
        {v.allergyNote && (
          <div className="flex max-w-xs items-center gap-2 rounded-md border border-danger/25 bg-danger-tint px-3 py-1.5 text-[13px]">
            <Icon name="warning" size={16} className="shrink-0 text-danger" /><span className="truncate"><b className="font-semibold">Dị ứng:</b> {v.allergyNote}</span>
          </div>
        )}
        {saveState && <span className="text-xs text-ink-3" aria-live="polite">{saveState}</span>}
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    </div>
  );
}

/* ---------- Phiếu khám (đang khám / chờ CLS) ---------- */
function ExamForm({ v, catalog, reload }) {
  const navigate = useNavigate();
  const [f, setF] = useState(() => fromExam(v.exam));
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState(v.exam?.updatedAt || null);
  const [errors, setErrors] = useState({});
  const [orders, setOrders] = useState([]); // chỉ định mới chọn, chưa gửi
  const [files, setFiles] = useState(v.clsFiles);
  const [uploading, setUploading] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [slipOpen, setSlipOpen] = useState(false);
  const [patientOpen, setPatientOpen] = useState(false);
  const [historyUrl, setHistoryUrl] = useState(null);
  const [busy, run] = useAction();
  const fRef = useRef(f);
  fRef.current = f;

  const isSecond = v.returnedFromCls;
  const canOrder = v.status === 'Examining' && !isSecond && v.clsOrders.length === 0;
  const canComplete = v.status === 'Examining';
  const hasConclusion = f.conclusion.trim().length > 0;
  const tomorrow = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return toDateOnly(d); })();
  const set = (k) => (e) => { const val = e.target.value; setF((s) => ({ ...s, [k]: val })); setDirty(true); setErrors((x) => ({ ...x, [k]: undefined })); };

  const save = useCallback(async (silent) => {
    const e = validateVitals(fRef.current);
    setErrors(e);
    if (Object.keys(e).length) { if (!silent) showToast({ type: 'error', msg: 'Sinh hiệu chưa hợp lệ — kiểm tra các ô tô đỏ.' }); return null; }
    const snapshot = fRef.current;
    const res = await run('save', () => api.put(`/doctor/visits/${v.id}/exam`, toRequest(snapshot)), { errorTitle: 'Không lưu được nháp' });
    if (res) {
      if (fRef.current === snapshot) setDirty(false);
      setSavedAt(res.exam?.updatedAt || new Date());
      if (!silent) showToast({ type: 'success', msg: 'Đã lưu phiếu khám.' });
    }
    return res;
  }, [run, v.id]);

  // Tự lưu nháp 4 giây sau lần gõ cuối. Tạm dừng khi đang có thao tác khác hoặc đang mở hộp
  // xác nhận hoàn tất — tránh lưu nháp chạy song song rồi bị từ chối vì phiếu vừa khóa.
  useEffect(() => {
    if (!dirty || busy || confirm) return undefined;
    const t = setTimeout(() => save(true), 4000);
    return () => clearTimeout(t);
  }, [f, dirty, busy, confirm, save]);

  // Chặn rời trang khi còn nội dung chưa lưu
  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);

  useHotkey('ctrl+s', () => save(false), { allowInInput: true });
  useHotkey('ctrl+enter', () => { if (canComplete && hasConclusion) setConfirm(true); }, { allowInInput: true });

  async function sendCls() {
    if (!(await save(true))) return;
    const res = await run('cls', () => api.post(`/doctor/visits/${v.id}/cls-orders`, orders.map((o) => ({ clsServiceId: o.id, note: o.note?.trim() || null }))), { errorTitle: 'Không gửi được chỉ định' });
    if (res) {
      showToast({ type: 'info', title: `Số ${queueNo(v.queueNumber)} chờ kết quả CLS`, msg: 'Đã gửi chỉ định · bệnh nhân nhận thông báo trên ứng dụng.' });
      setSlipOpen(false);
      navigate('/doctor/queue');
    }
  }

  async function finish() {
    const e = validateVitals(f);
    setErrors(e);
    if (Object.keys(e).length) { setConfirm(false); return; }
    const res = await run('complete', () => api.post(`/doctor/visits/${v.id}/complete`, toRequest(f)), { errorTitle: 'Chưa hoàn tất được' });
    setConfirm(false);
    if (res) {
      setDirty(false);
      showToast({ type: 'success', title: `Số ${queueNo(v.queueNumber)} hoàn tất`, msg: `${v.patientName} đã xem được kết luận trên ứng dụng.` });
      setTimeout(() => navigate('/doctor/queue'), 0);
    }
  }

  async function addFiles(list) {
    setUploading(true);
    const saved = await uploadFiles(v.id, list);
    setUploading(false);
    if (saved.length) { setFiles((fs) => [...fs, ...saved]); showToast({ type: 'success', msg: `Đã đính kèm ${saved.length} file.` }); }
  }
  async function removeFile(file) {
    try {
      await api.del(`/doctor/files/${file.id}`);
      setFiles((fs) => fs.filter((x) => x.id !== file.id));
    } catch (e) { toastError(e, 'Không xóa được file'); }
  }

  const liveExam = toRequest(f);
  const bmi = liveExam.weightKg > 0 && liveExam.heightCm > 0 ? Math.round((liveExam.weightKg / (liveExam.heightCm / 100) ** 2) * 10) / 10 : null;
  const warnOf = (key) => {
    const def = VITALS.find((x) => x.key === key);
    const val = liveExam[key];
    return def?.warn && val != null && !Number.isNaN(val) ? def.warn(val, liveExam) : false;
  };
  const bpWarn = liveExam.bpSystolic != null && liveExam.bpDiastolic != null && VITALS.find((x) => x.key === 'bp').warn(null, liveExam);
  const bmiInfo = bmi == null ? null : bmiCategory(bmi);
  const saveState = saveStateText(busy, dirty, savedAt);

  return (
    <div>
      <StickyBar v={v} onBack={() => navigate('/doctor/queue')} saveState={saveState}>
        <Button variant="secondary" kbd="Ctrl+S" disabled={!dirty || !!busy} onClick={() => save(false)}>Lưu nháp</Button>
        {canOrder && <Button variant="outline" icon="cls" disabled={!orders.length || !!busy} onClick={() => setSlipOpen(true)}>Gửi chỉ định CLS ({orders.length})</Button>}
        {canComplete && <Button icon="check" disabled={!hasConclusion || !!busy} onClick={() => setConfirm(true)} kbd="Ctrl+Enter">Hoàn tất khám</Button>}
      </StickyBar>

      {v.status === 'WaitingCls' && <Alert tone="cls" className="mb-4" title="Bệnh nhân đang đi làm cận lâm sàng">Bạn vẫn có thể ghi chép và đính kèm kết quả. Khi bệnh nhân quay lại hàng đợi, gọi lại để kết luận.</Alert>}
      {isSecond && v.status === 'Examining' && <Alert tone="cls" className="mb-4" title="Khám lần 2 — bệnh nhân đã có kết quả CLS">Đính kèm file kết quả, đọc kết quả rồi nhập kết luận để hoàn tất.</Alert>}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Section n={1} title="Sinh hiệu" extra={<span className="pr-3 text-xs text-ink-2">Chỉ số bất thường hiển thị màu đỏ</span>}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <VitalInput id="vs-pulse" label="Mạch" unit="lần/ph" value={f.pulse} onChange={set('pulse')} error={errors.pulse} warn={warnOf('pulse')} />
              <VitalInput id="vs-temp" label="Nhiệt độ" unit="°C" value={f.temperature} onChange={set('temperature')} error={errors.temperature} warn={warnOf('temperature')} />
              <div>
                <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Huyết áp</span>
                <div className="flex items-center gap-1">
                  <input aria-label="Huyết áp tâm thu" value={f.bpSystolic} onChange={set('bpSystolic')} inputMode="numeric" placeholder="120"
                    className={cn(vitalCls(errors.bpSystolic, bpWarn), 'min-w-0 px-2 text-center')} />
                  <span className="text-ink-3">/</span>
                  <input aria-label="Huyết áp tâm trương" value={f.bpDiastolic} onChange={set('bpDiastolic')} inputMode="numeric" placeholder="80"
                    className={cn(vitalCls(errors.bpDiastolic, bpWarn), 'min-w-0 px-2 text-center')} />
                </div>
                {(errors.bpSystolic || errors.bpDiastolic) && <p className="mt-1 text-xs text-danger">{errors.bpSystolic || errors.bpDiastolic}</p>}
                {!errors.bpSystolic && !errors.bpDiastolic && <p className="mt-1 text-xs text-ink-3">mmHg · tâm thu / tâm trương</p>}
              </div>
              <VitalInput id="vs-rr" label="Nhịp thở" unit="lần/ph" value={f.respiratoryRate} onChange={set('respiratoryRate')} error={errors.respiratoryRate} warn={warnOf('respiratoryRate')} />
              <VitalInput id="vs-spo2" label="SpO₂" unit="%" value={f.spO2} onChange={set('spO2')} error={errors.spO2} warn={warnOf('spO2')} />
              <VitalInput id="vs-w" label="Cân nặng" unit="kg" value={f.weightKg} onChange={set('weightKg')} error={errors.weightKg} />
              <VitalInput id="vs-h" label="Chiều cao" unit="cm" value={f.heightCm} onChange={set('heightCm')} error={errors.heightCm} />
              <div>
                <span className="mb-1.5 block text-[13px] font-medium text-ink-2">BMI (tự tính)</span>
                {bmiInfo ? (
                  <div className={cn('num flex h-10 items-center rounded-md border border-dashed px-3 text-[15px] font-semibold',
                    bmiInfo.abnormal ? 'border-danger/40 bg-danger-tint text-danger' : 'border-success/40 bg-success-tint text-success')}>
                    {String(bmi).replace('.', ',')}
                    <span className="ml-2 text-xs font-normal">{bmiInfo.label}</span>
                  </div>
                ) : (
                  <div className="num flex h-10 items-center rounded-md border border-dashed border-line-strong px-3 text-[15px] font-semibold text-ink-3">—</div>
                )}
              </div>
            </div>
          </Section>

          <Section n={2} title="Khám lâm sàng">
            <div className="space-y-4">
              <Field label="Lý do khám / triệu chứng"><Textarea value={f.symptoms} onChange={set('symptoms')} maxLength={2000} className="min-h-[84px]" placeholder="VD: Đau bụng vùng thượng vị 3 ngày, ăn kém, không sốt…" /></Field>
              <Field label="Chẩn đoán sơ bộ"><Textarea value={f.diagnosis} onChange={set('diagnosis')} maxLength={1000} className="min-h-[64px]" placeholder="Chẩn đoán lâm sàng ban đầu" /></Field>
            </div>
          </Section>

          <Section n={3} title="Cận lâm sàng"
            extra={v.clsOrders.length > 0
              ? <Button variant="ghost" onClick={() => setSlipOpen(true)}>Chi tiết chỉ định</Button>
              : canOrder && <Button variant="ghost" icon="plus" onClick={() => setPickOpen(true)}>Chọn dịch vụ</Button>}>
            {v.clsOrders.length > 0 ? (
              <div className="mb-4">
                <div className="mb-2 text-xs text-ink-2">Đã chỉ định lúc {fmtTime(v.clsOrderedAt)}{v.clsSlipNo && <> · phiếu <span className="font-mono">{v.clsSlipNo}</span></>}</div>
                <div className="flex flex-wrap gap-1.5">{v.clsOrders.map((o) => <Badge key={o.id} variant="orange">{o.code} · {o.name}</Badge>)}</div>
              </div>
            ) : orders.length > 0 ? (
              <ul className="mb-4 divide-y divide-line overflow-hidden rounded-lg border border-line">
                {orders.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center gap-3 py-1 pl-3 pr-1">
                    <span className="font-mono text-xs text-ink-2">{o.code}</span>
                    <div className="min-w-[160px] flex-1"><div className="text-sm font-semibold">{o.name}</div><div className="text-xs text-ink-2">{o.place || o.group}</div></div>
                    <input value={o.note || ''} maxLength={300} placeholder="Yêu cầu cụ thể (tùy chọn)" aria-label={`Ghi chú cho ${o.name}`}
                      onChange={(e) => setOrders((os) => os.map((x) => (x.id === o.id ? { ...x, note: e.target.value } : x)))}
                      className={cn(INPUT, 'h-8 min-w-[180px] flex-1 px-3 text-sm')} />
                    <IconButton icon="trash" tip="Bỏ chỉ định" danger size={30} onClick={() => setOrders((os) => os.filter((x) => x.id !== o.id))} />
                  </li>
                ))}
              </ul>
            ) : canOrder ? (
              <p className="mb-4 text-sm text-ink-2">Chưa có chỉ định. Nếu cần xét nghiệm/chẩn đoán hình ảnh, chọn dịch vụ rồi bấm <b className="font-semibold">Gửi chỉ định CLS</b> — bệnh nhân rời hàng đợi, chưa cần kết luận.</p>
            ) : null}
            <div className="mb-2 text-xs text-ink-2">File kết quả</div>
            {files.length > 0 && <div className="mb-3 space-y-2">{files.map((file) => <FileLink key={file.id} f={file} onRemove={<IconButton icon="trash" tip="Xóa file" danger size={30} onClick={() => removeFile(file)} />} />)}</div>}
            <UploadZone onFiles={addFiles} uploading={uploading} />
          </Section>

          <Section n={4} title="Kết luận & điều trị">
            <div className="space-y-4">
              <Field label="Kết luận / chẩn đoán xác định" required={canComplete}
                hint={canOrder && orders.length ? 'Chưa cần nhập nếu gửi bệnh nhân đi làm CLS — nhập khi bệnh nhân quay lại.' : 'Bắt buộc để hoàn tất · bệnh nhân xem được trên ứng dụng.'}>
                <Textarea value={f.conclusion} onChange={set('conclusion')} maxLength={2000} className="min-h-[76px]" placeholder="Kết luận sau khi khám và đọc kết quả" />
              </Field>
              <Field label="Đơn thuốc" hint="Mỗi thuốc một dòng: tên – hàm lượng – số lượng – cách dùng.">
                <Textarea value={f.prescription} onChange={set('prescription')} maxLength={4000} className="min-h-[110px] font-mono text-[13px] leading-7"
                  placeholder={'1. Omeprazole 20mg — 14 viên — sáng 1 viên trước ăn 30 phút\n2. Paracetamol 500mg — 10 viên — uống khi đau, cách nhau ≥ 6 giờ'} />
              </Field>
              <Field label="Lời dặn"><Textarea value={f.advice} onChange={set('advice')} maxLength={2000} className="min-h-[64px]" placeholder="Chế độ ăn uống, sinh hoạt, dấu hiệu cần tái khám ngay…" /></Field>
            </div>
          </Section>

          <Section n={5} title="Hẹn tái khám" extra={<span className="pr-3 text-xs text-ink-2">Tùy chọn</span>}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
              <Field label="Ngày tái khám"><Input type="date" min={tomorrow} value={f.recheckDate} onChange={set('recheckDate')} /></Field>
              <Field label="Ghi chú"><Input value={f.recheckNote} onChange={set('recheckNote')} maxLength={300} placeholder="VD: Tái khám sau 2 tuần, mang theo kết quả xét nghiệm" /></Field>
            </div>
            {f.recheckDate && <Alert tone="info" icon="bell" className="mt-3">Bệnh nhân nhận thông báo nhắc trước ngày hẹn và đặt lịch tái khám nhanh trên ứng dụng.</Alert>}
          </Section>
        </div>

        <aside className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-20">
          <PatientSummary patientId={v.patientId} onOpen={() => setPatientOpen(true)} />
          <Card pad={false}>
            <div className="flex min-h-12 items-center border-b border-line px-5"><h3 className="text-[15px]">Lượt khám trước</h3></div>
            <div className="scroll-thin max-h-[360px] overflow-y-auto p-4">
              <VisitHistoryListExcluding patientId={v.patientId} excludeId={v.id} onOpen={(id) => setHistoryUrl(`/doctor/visits/${id}`)} />
            </div>
          </Card>
        </aside>
      </div>

      <CLSPickerModal open={pickOpen} onClose={() => setPickOpen(false)} catalog={catalog} chosen={orders.map((o) => o.id)}
        onAdd={(list) => setOrders((os) => [...os, ...list.map((c) => ({ ...c, note: '' }))])} />
      <CLSSlipModal open={slipOpen} onClose={() => setSlipOpen(false)} visit={v}
        orders={v.clsOrders.length ? v.clsOrders : orders} slipNo={v.clsSlipNo} orderedAt={v.clsOrderedAt}
        onConfirm={canOrder ? sendCls : null} busy={busy === 'cls' || busy === 'save'} />

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={finish} busy={busy === 'complete'}
        tone="success" title="Hoàn tất lượt khám?" subtitle={`Số ${queueNo(v.queueNumber)} · ${v.patientName}`} confirmLabel="Hoàn tất">
        Bệnh nhân sẽ xem được kết luận, lời dặn, đơn thuốc{files.length > 0 && <> và {files.length} file kết quả</>} trên ứng dụng.
        Sau khi hoàn tất, <b className="text-ink">phiếu khám bị khóa</b>; bạn vẫn đính kèm bổ sung file CLS được trong thời hạn cấu hình.
      </ConfirmDialog>

      <ConfirmDialog open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} tone="warning" title="Rời phiếu khám?"
        confirmLabel="Lưu và rời trang" onConfirm={async () => { if (await save(true)) blocker.proceed?.(); else blocker.reset?.(); }}>
        Phiếu khám có thay đổi chưa lưu. Chọn <b className="text-ink">Lưu và rời trang</b> để không mất dữ liệu.
      </ConfirmDialog>

      <PatientDrawer patientId={patientOpen ? v.patientId : null} onClose={() => setPatientOpen(false)} onChanged={reload}
        onOpenVisit={(id) => setHistoryUrl(`/patients/${v.patientId}/visits/${id}`)} />
      <VisitDetailModal url={historyUrl} onClose={() => setHistoryUrl(null)} />
    </div>
  );
}

function VisitHistoryListExcluding({ patientId, excludeId, onOpen }) {
  const hist = useLoad(() => api.get(`/doctor/patients/${patientId}/history?excludeVisitId=${excludeId}`), [patientId, excludeId]);
  if (hist.loading) return <Skeleton h={48} />;
  if (hist.error) return <ErrorNotice error={hist.error} />;
  if (!hist.data.length) return <p className="text-[13px] text-ink-3">Chưa có lượt khám nào trước đây.</p>;
  return (
    <ul className="space-y-2">
      {hist.data.map((h) => (
        <li key={h.id}>
          <button type="button" onClick={() => onOpen(h.id)} className="block w-full rounded-lg border border-line px-3 py-2 text-left transition-colors hover:border-primary/30 hover:bg-primary-tint/50">
            <div className="text-xs text-ink-2">{fmtDate(h.date)} · {h.specialtyName}</div>
            <div className="text-sm font-semibold">{h.conclusion || h.diagnosis || '—'}</div>
            <div className="text-xs text-ink-3">BS. {h.doctorName}{h.clsFileCount ? ` · ${h.clsFileCount} file CLS` : ''}</div>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Lượt đã hoàn tất: phiếu chỉ đọc + đính kèm bổ sung ---------- */
function DoneView({ v, reload }) {
  const navigate = useNavigate();
  const [uploading, setUploading] = useState(false);
  const [patientOpen, setPatientOpen] = useState(false);
  const [historyUrl, setHistoryUrl] = useState(null);

  async function addFiles(list) {
    setUploading(true);
    const saved = await uploadFiles(v.id, list);
    setUploading(false);
    if (saved.length) { showToast({ type: 'success', msg: `Đã đính kèm ${saved.length} file — bệnh nhân nhận thông báo.` }); reload(); }
  }

  return (
    <div>
      <StickyBar v={v} onBack={() => navigate('/doctor/queue')}>
        <Button variant="secondary" icon="invoice" onClick={() => window.print()}>In phiếu khám</Button>
      </StickyBar>
      <Alert tone="success" icon="lock" className="mb-4" title={`Hoàn tất lúc ${fmtTime(v.completedAt)} ${fmtDate(v.completedAt)}`}>
        Phiếu khám đã khóa, không chỉnh sửa được. {v.canAttachFiles ? 'Vẫn có thể đính kèm bổ sung file kết quả CLS.' : 'Đã hết hạn đính kèm bổ sung.'}
      </Alert>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card><VisitDetailView v={v} /></Card>
          {v.canAttachFiles && (
            <Card>
              <h3 className="mb-3 text-base font-semibold">Đính kèm bổ sung kết quả CLS</h3>
              <UploadZone onFiles={addFiles} uploading={uploading} />
            </Card>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-20">
          <PatientSummary patientId={v.patientId} onOpen={() => setPatientOpen(true)} />
        </aside>
      </div>
      <PatientDrawer patientId={patientOpen ? v.patientId : null} onClose={() => setPatientOpen(false)}
        onOpenVisit={(id) => setHistoryUrl(`/patients/${v.patientId}/visits/${id}`)} />
      <VisitDetailModal url={historyUrl} onClose={() => setHistoryUrl(null)} />
      <PrintExam v={v} />
    </div>
  );
}

/** Bản in phiếu khám (A5/A4) cho bệnh nhân. */
function PrintExam({ v }) {
  const e = v.exam || {};
  const row = (label, val) => (val ? <div style={{ margin: '4px 0' }}><b>{label}:</b> <span style={{ whiteSpace: 'pre-wrap' }}>{val}</span></div> : null);
  const vit = [e.pulse && `Mạch ${e.pulse} l/ph`, e.temperature && `Nhiệt độ ${e.temperature}°C`, e.bpSystolic && e.bpDiastolic && `HA ${e.bpSystolic}/${e.bpDiastolic} mmHg`,
    e.respiratoryRate && `Nhịp thở ${e.respiratoryRate} l/ph`, e.spO2 && `SpO2 ${e.spO2}%`, e.weightKg && `CN ${e.weightKg} kg`, e.heightCm && `CC ${e.heightCm} cm`, e.bmi && `BMI ${e.bmi}`].filter(Boolean).join(' · ');
  return (
    <div className="print-only" style={{ width: '180mm', fontFamily: 'Arial, sans-serif', fontSize: 12, color: '#000' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>PHÒNG KHÁM ĐA KHOA</b><span>Mã BN: {v.patientCode}</span></div>
      <h2 style={{ textAlign: 'center', margin: '10px 0' }}>PHIẾU KẾT QUẢ KHÁM BỆNH</h2>
      {row('Họ tên', [v.patientName, ageGender(v.patientAge, v.patientGender)].filter(Boolean).join(' — '))}
      {row('Ngày khám', `${fmtDate(v.date)} — ${v.specialtyName} — BS. ${v.doctorName}`)}
      {row('Dị ứng', v.allergyNote)}
      {row('Sinh hiệu', vit)}
      {row('Triệu chứng', e.symptoms)}
      {row('Chẩn đoán sơ bộ', e.diagnosis)}
      {v.clsOrders.length > 0 && row('Cận lâm sàng', v.clsOrders.map((o) => o.name).join(', '))}
      {row('Kết luận', e.conclusion)}
      {row('Đơn thuốc', e.prescription)}
      {row('Lời dặn', e.advice)}
      {e.recheckDate && row('Hẹn tái khám', `${fmtDate(e.recheckDate)}${e.recheckNote ? ` — ${e.recheckNote}` : ''}`)}
      <div style={{ marginTop: 30, textAlign: 'right' }}>Bác sĩ khám bệnh<br /><br /><br /><b>{v.doctorName}</b></div>
    </div>
  );
}

export default function ExamPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const detail = useLoad(() => api.get(`/doctor/visits/${id}`), [id]);
  const catalog = useLoad(() => api.get('/doctor/cls-services'));

  if (detail.error) {
    return (
      <div className="max-w-xl">
        <h1 className="mb-6 text-2xl">Không mở được lượt khám</h1>
        <ErrorNotice error={detail.error} onRetry={detail.reload} />
        <Button variant="secondary" icon="chevronLeft" className="mt-4" onClick={() => navigate('/doctor/queue')}>Về hàng đợi</Button>
      </div>
    );
  }
  const v = detail.data;
  if (!v) return <div className="space-y-4"><Skeleton h={64} /><Skeleton h={180} /><Skeleton h={220} /></div>;
  if (v.status === 'Done' || v.status === 'Skipped') return <DoneView v={v} reload={detail.reload} />;
  return <ExamForm key={`${v.id}-${v.status}`} v={v} catalog={catalog.data || []} reload={detail.reload} />;
}

