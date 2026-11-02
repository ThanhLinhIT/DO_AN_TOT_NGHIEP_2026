import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router-dom';
import { Icon } from '../../ui/Icon.jsx';
import { Button, Code, ConfirmDialog, Field, IconButton, INPUT, Input, PriorityTag, Skeleton, StatusBadge, Textarea, showToast, cn, ErrorNotice } from '../../ui/kit.jsx';
import { DataTable } from '../../ui/DataTable.jsx';
import { useOpenVisitTab, useStatusHints } from '../../layout/Shell.jsx';
import { api } from '../../lib/api.js';
import { useAction, useHotkey, useLoad } from '../../lib/hooks.js';
import { ageGender, fmtDate, fmtTime, queueNo, toDateOnly } from '../../lib/format.js';
import { clinicName, serverNow } from '../../lib/serverClock.js';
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
const vitalCls = (error, warn) => cn(INPUT, 'num h-[34px] text-sm font-semibold', error ? 'border-danger focus:border-danger focus:ring-danger/15' : warn && 'border-danger/50 bg-danger-tint text-danger');

function VitalInput({ label, unit, value, onChange, error, disabled, warn, id }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[12.5px] font-medium text-ink-2">{label}</label>
      <div className="relative">
        <input id={id} value={value} onChange={onChange} disabled={disabled} inputMode="decimal" autoComplete="off"
          aria-invalid={!!error || undefined} className={cn(vitalCls(error, warn), 'pl-2.5 pr-12')} />
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-ink-3">{unit}</span>
      </div>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}

/** Mục của phiếu khám: tiêu đề đánh số, ngăn cách bằng đường kẻ — đọc liền như một văn bản. */
function Section({ id, n, title, extra, children }) {
  return (
    <section id={id} data-section className="scroll-mt-3 border-b border-line px-6 py-4 last:border-b-0">
      <div className="mb-3 flex items-center gap-2">
        <span className="num text-[13px] font-semibold text-ink-3">{n}.</span>
        <h3 className="flex-1 text-[14.5px]">{title}</h3>
        {extra}
      </div>
      {children}
    </section>
  );
}

/** Mục lục bên trái: nhảy tới mục, đánh dấu mục đã nhập. */
function Toc({ items, active, onGo }) {
  return (
    <nav aria-label="Mục lục phiếu khám" className="scroll-thin min-h-0 flex-1 overflow-y-auto border-r border-line bg-white py-2">
      <div className="px-4 pb-1.5 pt-1 text-[11.5px] font-semibold text-ink-3">PHIẾU KHÁM</div>
      {items.map((it, i) => (
        <button key={it.id} type="button" onClick={() => onGo(it.id)}
          className={cn('flex h-8 w-full items-center gap-2 border-l-[3px] pl-3.5 pr-3 text-left text-[13px]',
            active === it.id ? 'border-primary bg-primary-tint font-semibold text-ink' : 'border-transparent text-ink-2 hover:bg-hover hover:text-ink')}>
          <span className="num w-4 text-xs text-ink-3">{i + 1}</span>
          <span className="min-w-0 flex-1 truncate">{it.label}{it.required && <span className="text-danger"> *</span>}</span>
          {it.done && <Icon name="check" size={13} strokeWidth={2.4} className="text-success" />}
        </button>
      ))}
    </nav>
  );
}

/* ---------- Dải thông tin bệnh nhân (cố định trên cùng) ---------- */
function PatientBanner({ v, onBack, onOpenPatient }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white px-5 py-2.5">
      <IconButton icon="chevronLeft" tip="Về hàng đợi (Esc)" onClick={onBack} className="border border-line" />
      <div className="num flex h-9 min-w-12 items-center justify-center rounded-md bg-primary px-2 text-lg font-bold text-white">{queueNo(v.queueNumber)}</div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpenPatient} title="Xem hồ sơ bệnh nhân" className="truncate text-base font-semibold uppercase tracking-wide hover:text-primary">{v.patientName}</button>
          <StatusBadge map="visit" value={v.status} size="sm" />
          {v.priorityReason && <PriorityTag reason={v.priorityReason} />}
          {v.returnedFromCls && v.status !== 'Done' && <span className="text-xs font-medium text-orange">Khám lần 2 · đã có KQ CLS</span>}
        </div>
        <div className="flex flex-wrap gap-x-3 text-[12.5px] text-ink-2">
          <Code>{v.patientCode}</Code>
          {ageGender(v.patientAge, v.patientGender) && <span>{ageGender(v.patientAge, v.patientGender)}</span>}
          <span>{fmtDate(v.date)}</span>
          {v.specialtyName && <span>{v.specialtyName}</span>}
          {v.doctorRoom && <span>{v.doctorRoom}</span>}
          {v.priorityReason && <span className="font-medium text-primary-dark">Ưu tiên: {v.priorityReason}</span>}
        </div>
      </div>
      <div className="flex-1" />
      {v.allergyNote ? (
        <div className="flex max-w-sm items-center gap-2 rounded-md border border-danger/30 bg-danger-tint px-2.5 py-1 text-[13px]">
          <Icon name="warning" size={15} strokeWidth={2} className="shrink-0 text-danger" />
          <span className="truncate" title={v.allergyNote}><b className="font-semibold text-danger">DỊ ỨNG:</b> {v.allergyNote.replace(/^Dị ứng\s*/i, '')}</span>
        </div>
      ) : <span className="text-xs text-ink-3">Không ghi nhận dị ứng</span>}
    </div>
  );
}

/* ---------- Thanh thao tác (cố định dưới cùng) ---------- */
function ActionBar({ left, children }) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-t border-line bg-white px-5">
      <div className="min-w-0 flex-1 truncate text-[12.5px] text-ink-3" aria-live="polite">{left}</div>
      {children}
    </div>
  );
}

/** Theo dõi mục đang xem trong vùng cuộn để tô sáng mục lục. */
function useActiveSection(scrollRef, ids) {
  const [active, setActive] = useState(ids[0]);
  const lockUntil = useRef(0);
  const key = ids.join(',');
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    function on() {
      // Vừa bấm mục lục: giữ mục đã chọn trong lúc cuộn mượt (mục cuối không cuộn tới đỉnh được)
      if (Date.now() < lockUntil.current) return;
      const top = el.getBoundingClientRect().top + 24;
      let cur = ids[0];
      for (const s of el.querySelectorAll('[data-section]')) if (s.getBoundingClientRect().top <= top) cur = s.id;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) cur = ids[ids.length - 1];
      setActive(cur);
    }
    el.addEventListener('scroll', on, { passive: true });
    return () => el.removeEventListener('scroll', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollRef, key]);
  const go = (id) => {
    lockUntil.current = Date.now() + 800;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActive(id);
  };
  return [active, go];
}

/** Bố cục 3 cột của màn khám: mục lục · phiếu · tiền sử. */
function ExamLayout({ toc, aside, children, docRef }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[176px_minmax(0,1fr)] xl:grid-cols-[176px_minmax(0,1fr)_300px]">
      <div className="hidden min-h-0 lg:flex lg:flex-col">{toc}</div>
      <div ref={docRef} className="scroll-thin min-h-0 overflow-y-auto">
        <div className="mx-auto max-w-[920px] px-4 py-4">{children}</div>
      </div>
      <aside className="scroll-thin hidden min-h-0 overflow-y-auto border-l border-line bg-white xl:block">{aside}</aside>
    </div>
  );
}

function HistoryAside({ v, onOpenPatient, onOpenVisit }) {
  return (
    <>
      <div className="flex h-10 items-center border-b border-line px-3.5"><h3 className="flex-1 text-[13.5px]">Hồ sơ bệnh nhân</h3>
        <Button size="sm" variant="link" onClick={onOpenPatient}>Mở hồ sơ</Button></div>
      <div className="p-3"><PatientSummary patientId={v.patientId} compact /></div>
      <div className="flex h-10 items-center border-y border-line px-3.5"><h3 className="text-[13.5px]">Lượt khám trước</h3></div>
      <VisitHistoryListExcluding patientId={v.patientId} excludeId={v.id} onOpen={onOpenVisit} />
    </>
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
  const [fileToRemove, setFileToRemove] = useState(null);
  const [busy, run] = useAction();
  const fRef = useRef(f);
  fRef.current = f;

  const isSecond = v.returnedFromCls;
  const canOrder = v.status === 'Examining' && !isSecond && v.clsOrders.length === 0;
  const canComplete = v.status === 'Examining';
  const hasConclusion = f.conclusion.trim().length > 0;
  const tomorrow = (() => { const d = serverNow(); d.setDate(d.getDate() + 1); return toDateOnly(d); })();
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
  // Sau khi gửi CLS / hoàn tất, phiếu đã lưu trên máy chủ — rời trang không cần hỏi (state dirty có thể chưa kịp cập nhật)
  const leaving = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !leaving.current && dirty && currentLocation.pathname !== nextLocation.pathname);

  useHotkey('ctrl+s', () => save(false), { allowInInput: true });
  useHotkey('ctrl+enter', () => { if (canComplete && hasConclusion) setConfirm(true); }, { allowInInput: true });

  async function sendCls() {
    if (!(await save(true))) return;
    const res = await run('cls', () => api.post(`/doctor/visits/${v.id}/cls-orders`, orders.map((o) => ({ clsServiceId: o.id, note: o.note?.trim() || null }))), { errorTitle: 'Không gửi được chỉ định' });
    if (res) {
      showToast({ type: 'info', title: `Số ${queueNo(v.queueNumber)} chờ kết quả CLS`, msg: 'Đã gửi chỉ định · bệnh nhân nhận thông báo trên ứng dụng.' });
      setSlipOpen(false);
      leaving.current = true;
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
      leaving.current = true;
      navigate('/doctor/queue');
    }
  }

  async function addFiles(list) {
    setUploading(true);
    const saved = await uploadFiles(v.id, list);
    setUploading(false);
    if (saved.length) { setFiles((fs) => [...fs, ...saved]); showToast({ type: 'success', msg: `Đã đính kèm ${saved.length} file.` }); }
  }
  async function removeFile() {
    const file = fileToRemove;
    const ok = await run('removeFile', async () => { await api.del(`/doctor/files/${file.id}`); return true; }, { errorTitle: 'Không xóa được file' });
    setFileToRemove(null);
    if (ok) setFiles((fs) => fs.filter((x) => x.id !== file.id));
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

  const docRef = useRef(null);
  const tocItems = [
    { id: 'sec-vitals', label: 'Sinh hiệu', done: ['pulse', 'temperature', 'bpSystolic', 'spO2', 'weightKg'].some((k) => String(f[k]).trim()) },
    { id: 'sec-clinical', label: 'Triệu chứng', done: !!(f.symptoms.trim() || f.diagnosis.trim()) },
    { id: 'sec-cls', label: 'Cận lâm sàng', done: v.clsOrders.length > 0 || orders.length > 0 || files.length > 0 },
    { id: 'sec-conclusion', label: 'Kết luận', required: canComplete, done: hasConclusion },
    { id: 'sec-rx', label: 'Đơn thuốc & dặn', done: !!(f.prescription.trim() || f.advice.trim()) },
    { id: 'sec-recheck', label: 'Hẹn tái khám', done: !!f.recheckDate },
  ];
  const [activeSec, goSec] = useActiveSection(docRef, tocItems.map((t) => t.id));
  const goQueue = () => navigate('/doctor/queue');
  useHotkey('Escape', goQueue);

  return (
    <>
      <PatientBanner v={v} onBack={goQueue} onOpenPatient={() => setPatientOpen(true)} />
      {v.status === 'WaitingCls' && <div className="shrink-0 border-b border-orange/20 bg-orange-tint px-5 py-1.5 text-[13px]"><b className="font-semibold text-orange">Bệnh nhân đang đi làm cận lâm sàng.</b> Vẫn ghi chép và đính kèm được kết quả; khi bệnh nhân quay lại hàng đợi, gọi lại để kết luận.</div>}
      {isSecond && v.status === 'Examining' && <div className="shrink-0 border-b border-orange/20 bg-orange-tint px-5 py-1.5 text-[13px]"><b className="font-semibold text-orange">Khám lần 2 — đã có kết quả CLS.</b> Đính kèm file kết quả, đọc kết quả rồi nhập kết luận để hoàn tất.</div>}

      <ExamLayout docRef={docRef}
        toc={<Toc items={tocItems} active={activeSec} onGo={goSec} />}
        aside={<HistoryAside v={v} onOpenPatient={() => setPatientOpen(true)} onOpenVisit={(id) => setHistoryUrl(`/doctor/visits/${id}`)} />}>
        <div className="rounded-md border border-line bg-white">
          <Section id="sec-vitals" n={1} title="Sinh hiệu" extra={<span className="text-xs text-ink-3">Chỉ số bất thường hiển thị màu đỏ</span>}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <VitalInput id="vs-pulse" label="Mạch" unit="lần/ph" value={f.pulse} onChange={set('pulse')} error={errors.pulse} warn={warnOf('pulse')} />
              <VitalInput id="vs-temp" label="Nhiệt độ" unit="°C" value={f.temperature} onChange={set('temperature')} error={errors.temperature} warn={warnOf('temperature')} />
              <div>
                <span className="mb-1 block text-[12.5px] font-medium text-ink-2">Huyết áp <span className="font-normal text-ink-3">mmHg</span></span>
                <div className="flex items-center gap-1">
                  <input aria-label="Huyết áp tâm thu" value={f.bpSystolic} onChange={set('bpSystolic')} inputMode="numeric" placeholder="120"
                    className={cn(vitalCls(errors.bpSystolic, bpWarn), 'min-w-0 px-2 text-center')} />
                  <span className="text-ink-3">/</span>
                  <input aria-label="Huyết áp tâm trương" value={f.bpDiastolic} onChange={set('bpDiastolic')} inputMode="numeric" placeholder="80"
                    className={cn(vitalCls(errors.bpDiastolic, bpWarn), 'min-w-0 px-2 text-center')} />
                </div>
                {(errors.bpSystolic || errors.bpDiastolic) && <p className="mt-1 text-xs text-danger">{errors.bpSystolic || errors.bpDiastolic}</p>}
              </div>
              <VitalInput id="vs-rr" label="Nhịp thở" unit="lần/ph" value={f.respiratoryRate} onChange={set('respiratoryRate')} error={errors.respiratoryRate} warn={warnOf('respiratoryRate')} />
              <VitalInput id="vs-spo2" label="SpO₂" unit="%" value={f.spO2} onChange={set('spO2')} error={errors.spO2} warn={warnOf('spO2')} />
              <VitalInput id="vs-w" label="Cân nặng" unit="kg" value={f.weightKg} onChange={set('weightKg')} error={errors.weightKg} />
              <VitalInput id="vs-h" label="Chiều cao" unit="cm" value={f.heightCm} onChange={set('heightCm')} error={errors.heightCm} />
              <div>
                <span className="mb-1 block text-[12.5px] font-medium text-ink-2">BMI (tự tính)</span>
                <div className={cn('num flex h-[34px] items-center rounded-md border border-dashed px-2.5 text-sm font-semibold',
                  !bmiInfo ? 'border-line-strong text-ink-3' : bmiInfo.abnormal ? 'border-danger/40 bg-danger-tint text-danger' : 'border-success/40 bg-success-tint text-success')}>
                  {bmiInfo ? <>{String(bmi).replace('.', ',')}<span className="ml-2 text-xs font-normal">{bmiInfo.label}</span></> : '—'}
                </div>
              </div>
            </div>
          </Section>

          <Section id="sec-clinical" n={2} title="Triệu chứng & chẩn đoán sơ bộ">
            <div className="space-y-3">
              {v.symptomNote && (
                <div className="flex items-start gap-3 rounded-md border border-violet/25 bg-violet-tint px-3 py-2 text-[13px]">
                  <div className="min-w-0 flex-1"><b className="font-semibold text-violet">Bệnh nhân ghi khi đặt lịch:</b> {v.symptomNote}</div>
                  {!f.symptoms.trim() && (
                    <Button size="sm" variant="link" className="shrink-0"
                      onClick={() => { setF((x) => ({ ...x, symptoms: v.symptomNote })); setDirty(true); }}>Chép vào ô triệu chứng</Button>
                  )}
                </div>
              )}
              <Field label="Lý do khám / triệu chứng"><Textarea value={f.symptoms} onChange={set('symptoms')} maxLength={2000} className="min-h-[76px]" placeholder="VD: Đau bụng vùng thượng vị 3 ngày, ăn kém, không sốt…" /></Field>
              <Field label="Chẩn đoán sơ bộ"><Textarea value={f.diagnosis} onChange={set('diagnosis')} maxLength={1000} className="min-h-[56px]" placeholder="Chẩn đoán lâm sàng ban đầu" /></Field>
            </div>
          </Section>

          <Section id="sec-cls" n={3} title="Cận lâm sàng"
            extra={v.clsOrders.length > 0
              ? <Button size="sm" variant="link" onClick={() => setSlipOpen(true)}>Chi tiết chỉ định</Button>
              : canOrder && <Button size="sm" variant="outline" icon="plus" onClick={() => setPickOpen(true)}>Thêm chỉ định</Button>}>
            {v.clsOrders.length > 0 ? (
              <>
                <div className="mb-2 text-xs text-ink-2">Đã gửi lúc {fmtTime(v.clsOrderedAt)}{v.clsSlipNo && <> · phiếu <Code>{v.clsSlipNo}</Code></>}</div>
                <DataTable minWidth={0} rows={v.clsOrders} columns={[
                  { key: 'code', label: 'Mã', width: 70, render: (o) => <Code>{o.code}</Code> },
                  { key: 'name', label: 'Dịch vụ', wrap: true, render: (o) => <div><div className="font-medium">{o.name}</div>{o.note && <div className="text-xs text-ink-2">{o.note}</div>}</div> },
                  { key: 'place', label: 'Nơi thực hiện', wrap: true, render: (o) => <span className="text-[12.5px] text-ink-2">{o.place || o.group}</span> },
                ]} />
              </>
            ) : orders.length > 0 ? (
              <DataTable minWidth={0} rows={orders} columns={[
                { key: 'code', label: 'Mã', width: 70, render: (o) => <Code>{o.code}</Code> },
                { key: 'name', label: 'Dịch vụ', wrap: true, render: (o) => <div><div className="font-medium">{o.name}</div><div className="text-xs text-ink-2">{o.place || o.group}</div></div> },
                { key: 'note', label: 'Yêu cầu cụ thể', width: 260, render: (o) => (
                  <input value={o.note || ''} maxLength={300} placeholder="Tùy chọn" aria-label={`Ghi chú cho ${o.name}`}
                    onChange={(e) => setOrders((os) => os.map((x) => (x.id === o.id ? { ...x, note: e.target.value } : x)))}
                    className={cn(INPUT, 'h-7 px-2 text-[13px]')} />
                ) },
                { key: 'rm', label: '', width: 44, align: 'right', render: (o) => <IconButton icon="trash" tip="Bỏ chỉ định" danger size={26} onClick={() => setOrders((os) => os.filter((x) => x.id !== o.id))} /> },
              ]} />
            ) : canOrder ? (
              <p className="text-[13px] text-ink-3">Chưa có chỉ định. Chọn dịch vụ rồi bấm <b className="font-semibold text-ink-2">Gửi chỉ định CLS</b> — bệnh nhân rời hàng đợi, chưa cần kết luận.</p>
            ) : null}
            <div className="mb-1.5 mt-4 text-[12.5px] font-medium text-ink-2">File kết quả</div>
            {files.length > 0 && <div className="mb-2 space-y-1.5">{files.map((file) => <FileLink key={file.id} f={file} onRemove={<IconButton icon="trash" tip="Xóa file" danger size={28} onClick={() => setFileToRemove(file)} />} />)}</div>}
            <UploadZone onFiles={addFiles} uploading={uploading} />
          </Section>

          <Section id="sec-conclusion" n={4} title={<>Kết luận / chẩn đoán xác định{canComplete && <span className="text-danger"> *</span>}</>}>
            <Field hint={canOrder && orders.length ? 'Chưa cần nhập nếu gửi bệnh nhân đi làm CLS — nhập khi bệnh nhân quay lại.' : 'Bắt buộc để hoàn tất · bệnh nhân xem được trên ứng dụng.'}>
              <Textarea aria-label="Kết luận" value={f.conclusion} onChange={set('conclusion')} maxLength={2000} className="min-h-[72px]" placeholder="Kết luận sau khi khám và đọc kết quả" />
            </Field>
          </Section>

          <Section id="sec-rx" n={5} title="Đơn thuốc & lời dặn">
            <div className="space-y-3">
              <Field label="Đơn thuốc" hint="Mỗi thuốc một dòng: tên – hàm lượng – số lượng – cách dùng.">
                <Textarea value={f.prescription} onChange={set('prescription')} maxLength={4000} className="min-h-[104px] font-mono text-[13px] leading-7"
                  placeholder={'1. Omeprazole 20mg — 14 viên — sáng 1 viên trước ăn 30 phút\n2. Paracetamol 500mg — 10 viên — uống khi đau, cách nhau ≥ 6 giờ'} />
              </Field>
              <Field label="Lời dặn"><Textarea value={f.advice} onChange={set('advice')} maxLength={2000} className="min-h-[56px]" placeholder="Chế độ ăn uống, sinh hoạt, dấu hiệu cần tái khám ngay…" /></Field>
            </div>
          </Section>

          <Section id="sec-recheck" n={6} title="Hẹn tái khám" extra={<span className="text-xs text-ink-3">Tùy chọn</span>}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
              <Field label="Ngày tái khám"><Input type="date" min={tomorrow} value={f.recheckDate} onChange={set('recheckDate')} /></Field>
              <Field label="Ghi chú"><Input value={f.recheckNote} onChange={set('recheckNote')} maxLength={300} placeholder="VD: Tái khám sau 2 tuần, mang theo kết quả xét nghiệm" /></Field>
            </div>
            {f.recheckDate && <p className="mt-2 text-xs text-ink-2">Bệnh nhân nhận thông báo nhắc trước ngày hẹn và đặt lịch tái khám nhanh trên ứng dụng.</p>}
          </Section>
        </div>
      </ExamLayout>

      <ActionBar left={saveState || 'Tự lưu nháp sau 4 giây kể từ lần gõ cuối'}>
        <Button variant="secondary" kbd="Ctrl+S" disabled={!dirty || !!busy} onClick={() => save(false)}>Lưu nháp</Button>
        {canOrder && <Button variant="outline" disabled={!orders.length || !!busy} onClick={() => setSlipOpen(true)}>Gửi chỉ định CLS ({orders.length})</Button>}
        {canComplete && <Button icon="check" disabled={!hasConclusion || !!busy} onClick={() => setConfirm(true)} kbd="Ctrl+Enter"
          title={hasConclusion ? 'Phím tắt: Ctrl+Enter' : 'Nhập kết luận để hoàn tất'}>Hoàn tất lượt khám</Button>}
      </ActionBar>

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

      <ConfirmDialog open={!!fileToRemove} onClose={() => setFileToRemove(null)} onConfirm={removeFile} busy={busy === 'removeFile'}
        tone="danger" title="Xóa file kết quả?" subtitle={fileToRemove?.fileName} confirmLabel="Xóa file">
        File bị xóa khỏi lượt khám, bệnh nhân không còn xem được trên ứng dụng.
      </ConfirmDialog>

      <ConfirmDialog open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} tone="warning" title="Rời phiếu khám?"
        confirmLabel="Lưu và rời trang" onConfirm={async () => { if (await save(true)) blocker.proceed?.(); else blocker.reset?.(); }}>
        Phiếu khám có thay đổi chưa lưu. Chọn <b className="text-ink">Lưu và rời trang</b> để không mất dữ liệu.
      </ConfirmDialog>

      <PatientDrawer patientId={patientOpen ? v.patientId : null} onClose={() => setPatientOpen(false)} onChanged={reload}
        onOpenVisit={(id) => setHistoryUrl(`/patients/${v.patientId}/visits/${id}`)} />
      <VisitDetailModal url={historyUrl} onClose={() => setHistoryUrl(null)} />
    </>
  );
}

function VisitHistoryListExcluding({ patientId, excludeId, onOpen }) {
  const hist = useLoad(() => api.get(`/doctor/patients/${patientId}/history?excludeVisitId=${excludeId}`), [patientId, excludeId]);
  if (hist.loading) return <div className="p-3"><Skeleton h={40} /></div>;
  if (hist.error) return <div className="p-3"><ErrorNotice error={hist.error} /></div>;
  if (!hist.data.length) return <p className="px-3.5 py-3 text-[13px] text-ink-3">Chưa có lượt khám nào trước đây.</p>;
  return (
    <ul className="divide-y divide-line">
      {hist.data.map((h) => (
        <li key={h.id}>
          <button type="button" onClick={() => onOpen(h.id)} className="block w-full px-3.5 py-2 text-left hover:bg-hover">
            <div className="num text-xs text-ink-3">{fmtDate(h.date)} · {h.specialtyName}</div>
            <div className="text-[13.5px] font-medium">{h.conclusion || h.diagnosis || '—'}</div>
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
  const goQueue = () => navigate('/doctor/queue');
  useHotkey('Escape', goQueue);
  // Phiếu đã khóa: không còn lưu nháp (Ctrl+S)
  useStatusHints([['Esc', 'Về hàng đợi']]);

  async function addFiles(list) {
    setUploading(true);
    const saved = await uploadFiles(v.id, list);
    setUploading(false);
    if (saved.length) { showToast({ type: 'success', msg: `Đã đính kèm ${saved.length} file — bệnh nhân nhận thông báo.` }); reload(); }
  }

  return (
    <>
      <PatientBanner v={v} onBack={goQueue} onOpenPatient={() => setPatientOpen(true)} />
      <div className="shrink-0 border-b border-success/20 bg-success-tint px-5 py-1.5 text-[13px]">
        <b className="font-semibold text-success">Hoàn tất lúc {fmtTime(v.completedAt)} {fmtDate(v.completedAt)}.</b> Phiếu khám đã khóa. {v.canAttachFiles ? 'Vẫn có thể đính kèm bổ sung file kết quả CLS.' : 'Đã hết hạn đính kèm bổ sung.'}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="scroll-thin min-h-0 overflow-y-auto">
          <div className="mx-auto max-w-[920px] space-y-3 px-4 py-4">
            <div className="rounded-md border border-line bg-white p-5"><VisitDetailView v={v} /></div>
            {v.canAttachFiles && (
              <div className="rounded-md border border-line bg-white p-4">
                <h3 className="mb-3 text-[14.5px]">Đính kèm bổ sung kết quả CLS</h3>
                <UploadZone onFiles={addFiles} uploading={uploading} />
              </div>
            )}
          </div>
        </div>
        <aside className="scroll-thin hidden min-h-0 overflow-y-auto border-l border-line bg-white xl:block">
          <HistoryAside v={v} onOpenPatient={() => setPatientOpen(true)} onOpenVisit={(id) => setHistoryUrl(`/doctor/visits/${id}`)} />
        </aside>
      </div>
      <ActionBar left="Phiếu chỉ đọc">
        <Button variant="secondary" icon="invoice" onClick={() => window.print()}>In phiếu khám</Button>
        <Button variant="outline" onClick={goQueue}>Về hàng đợi</Button>
      </ActionBar>
      <PatientDrawer patientId={patientOpen ? v.patientId : null} onClose={() => setPatientOpen(false)}
        onOpenVisit={(id) => setHistoryUrl(`/patients/${v.patientId}/visits/${id}`)} />
      <VisitDetailModal url={historyUrl} onClose={() => setHistoryUrl(null)} />
      <PrintExam v={v} />
    </>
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
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{clinicName().toUpperCase()}</b><span>Mã BN: {v.patientCode}</span></div>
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
  // Bệnh nhân đang mở hiện thành tab trên thanh điều hướng
  useOpenVisitTab(detail.data);

  if (detail.error) {
    return (
      <div className="max-w-xl p-5">
        <h1 className="mb-3 text-lg">Không mở được lượt khám</h1>
        <ErrorNotice error={detail.error} onRetry={detail.reload} />
        <Button variant="secondary" icon="chevronLeft" className="mt-3" onClick={() => navigate('/doctor/queue')}>Về hàng đợi</Button>
      </div>
    );
  }
  const v = detail.data;
  if (!v) return <div className="space-y-3 p-5"><Skeleton h={48} /><Skeleton h={180} /><Skeleton h={220} /></div>;
  if (v.status === 'Done' || v.status === 'Skipped') return <DoneView v={v} reload={detail.reload} />;
  return <ExamForm key={`${v.id}-${v.status}`} v={v} catalog={catalog.data || []} reload={detail.reload} />;
}
