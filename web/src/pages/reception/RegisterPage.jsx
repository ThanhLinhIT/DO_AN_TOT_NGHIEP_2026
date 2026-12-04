import { useEffect, useState } from 'react';
import { Badge, Button, Code, EmptyState, ErrorNotice, Field, Input, Panel, SearchInput, Select, cn, showToast } from '../../ui/kit.jsx';
import { api, describeError } from '../../lib/api.js';
import { useLoad } from '../../lib/hooks.js';
import { clinicName, serverNow } from '../../lib/serverClock.js';
import { ageGender, fmtDate, fmtDow, fmtPhone, fmtTime, GENDER_LABEL, queueNo, sessionNow, SESSION_LABEL } from '../../lib/format.js';
import { PrintTicket, TicketPreview } from './CheckinPage.jsx';
import { AppointmentSlip, arriveText } from '../../components/AppointmentSlip.jsx';

/**
 * Đăng ký khám tại quầy — người bệnh không đặt lịch trước.
 * Thứ tự thao tác: (1) hỏi khoa, chọn buổi còn suất → (2) tra hoặc tạo hồ sơ (SĐT không bắt buộc) → (3) đăng ký:
 * hệ thống cấp số liền sau người đăng ký cuối cùng của khoa-buổi (chung hạn mức, chung hàng đợi với người đặt trên ứng dụng),
 * in phiếu hẹn mã TQ…; buổi đang diễn ra thì check-in ngay để vào hàng đợi bác sĩ.
 */

const pad = (n) => String(n).padStart(2, '0');
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const SLOT_TEXT = { Open: 'Còn suất', Full: 'Hết suất', NoShift: 'Không có lịch trực', Past: 'Đã kết thúc' };
const EMPTY_FORM = { fullName: '', dateOfBirth: '', gender: '', phone: '', noPhone: false, identityNumber: '', address: '' };

function Step({ n, title, done, children, right }) {
  return (
    <section className="rounded-md border border-line bg-white">
      <div className="flex h-10 items-center gap-2 border-b border-line px-3.5">
        <span className={cn('inline-flex size-5 items-center justify-center rounded-full text-[11px] font-bold',
          done ? 'bg-success text-white' : 'bg-primary text-white')}>{done ? '✓' : n}</span>
        <h2 className="flex-1 text-[14px] font-semibold">{title}</h2>
        {right}
      </div>
      <div className="p-3.5">{children}</div>
    </section>
  );
}

export default function RegisterPage() {
  const now = serverNow();
  const today = isoDay(now);
  const ses = sessionNow(now);
  const specialties = useLoad(() => api.get('/reception/booking-specialties'));
  const [specialtyId, setSpecialtyId] = useState('');
  const [slot, setSlot] = useState(null);           // { date, session }
  const slots = useLoad(() => (specialtyId ? api.get(`/reception/availability?specialtyId=${specialtyId}&days=7`) : Promise.resolve([])), [specialtyId]);

  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [patient, setPatient] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState(null);
  const [matches, setMatches] = useState(null);     // hồ sơ trùng họ tên + ngày sinh, chờ nhân viên xác nhận

  const [appt, setAppt] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Đổi khoa → chọn lại buổi
  useEffect(() => { setSlot(null); }, [specialtyId]);

  // Tra cứu hồ sơ khi gõ (≥ 2 ký tự): tên có/không dấu, SĐT, CCCD, mã BN
  useEffect(() => {
    const kw = q.trim();
    if (kw.length < 2) { setResults(null); return; }
    const t = setTimeout(() => api.get(`/patients?q=${encodeURIComponent(kw)}&take=8`).then(setResults).catch(() => setResults([])), 250);
    return () => clearTimeout(t);
  }, [q]);

  const spec = (specialties.data || []).find((s) => String(s.id) === String(specialtyId));
  const isCurrent = (s) => s && s.date === today && ses.open && s.session === ses.session;

  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(e); } finally { setBusy(false); }
  }

  async function pickPatient(id) {
    const p = await api.get(`/patients/${id}`);
    setPatient(p); setCreating(false); setMatches(null); setResults(null); setQ('');
  }

  function setF(k, v) { setForm((f) => ({ ...f, [k]: v })); }

  function createPatient(confirmNew = false) {
    setFormError(null);
    if (!form.fullName.trim() || !form.dateOfBirth || !form.gender) { setFormError('Nhập đủ họ tên, ngày sinh, giới tính'); return; }
    if (!form.noPhone && !/^0\d{9}$/.test(form.phone.replace(/\s/g, ''))) {
      setFormError('Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0 — người bệnh không có thì đánh dấu "Không có số điện thoại"');
      return;
    }
    run(async () => {
      try {
        const p = await api.post('/reception/patients', {
          fullName: form.fullName.trim(), dateOfBirth: form.dateOfBirth, gender: form.gender,
          phone: form.noPhone ? null : form.phone.replace(/\s/g, ''), identityNumber: form.identityNumber.trim() || null,
          address: form.address.trim() || null, confirmNew,
        });
        setPatient(p); setCreating(false); setMatches(null); setForm(EMPTY_FORM);
        showToast({ type: 'success', title: `Đã tạo hồ sơ ${p.code}`, msg: p.fullName });
      } catch (e) {
        if ((e.code === 'PHONE_EXISTS' || e.code === 'PATIENT_EXISTS') && e.data?.patientId) {
          await pickPatient(e.data.patientId);
          showToast({ type: 'warning', title: 'Đã có hồ sơ — dùng hồ sơ cũ', msg: e.message });
        } else if (e.code === 'POSSIBLE_DUPLICATE') {
          setMatches(e.data?.matches || []);
        } else throw e;
      }
    });
  }

  function register() {
    run(async () => {
      const a = await api.post('/reception/appointments', { patientId: patient.id, specialtyId: Number(specialtyId), date: slot.date, session: slot.session });
      setAppt(a); setTicket(null);
      slots.reload();
      showToast({ type: 'success', title: `Đã đăng ký số ${queueNo(a.bookingNo)} · ${a.specialtyName}`, msg: `Mã ${a.code} · có mặt tại quầy: ${arriveText(a)}` });
    });
  }

  function checkinNow() {
    run(async () => {
      const r = await api.post('/reception/checkin', { code: appt.code });
      setTicket(r);
      showToast({ type: 'success', title: `Số ${queueNo(r.queueNumber)} · BS. ${r.doctorName}${r.doctorRoom ? ` · ${r.doctorRoom}` : ''}`, msg: `${r.patientName} đã vào hàng đợi bác sĩ.` });
    });
  }

  function reset() {
    setAppt(null); setTicket(null); setPatient(null); setSlot(null); setSpecialtyId(''); setError(null); setCreating(false); setForm(EMPTY_FORM); setMatches(null);
  }

  const errInfo = error && describeError(error);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line bg-white px-5 py-2.5">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg">Đăng ký khám tại quầy</h1>
          <div className="text-[12.5px] text-ink-2">
            Người bệnh không đặt lịch trước · hỏi khoa → chọn buổi → hồ sơ → cấp số liền sau người đăng ký cuối cùng
          </div>
        </div>
        {(appt || patient || specialtyId) && <Button variant="outline" onClick={reset}>Người bệnh tiếp theo</Button>}
      </div>

      {errInfo && (
        <div role="alert" className="shrink-0 border-b border-danger/20 bg-danger-tint px-5 py-2 text-[13.5px]">
          <b className="font-semibold text-danger">Không thực hiện được: {errInfo.title}.</b> {errInfo.message}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-auto px-5 py-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-3">
          {/* Bước 1 */}
          <Step n={1} title="Chuyên khoa và buổi khám" done={!!slot}>
            {specialties.error ? <ErrorNotice error={specialties.error} onRetry={specialties.reload} /> : (
              <Field label="Chuyên khoa người bệnh muốn khám" required className="max-w-sm">
                <Select value={specialtyId} onChange={(e) => setSpecialtyId(e.target.value)} disabled={!!appt} aria-label="Chuyên khoa"
                  placeholder="— Chọn chuyên khoa —" options={(specialties.data || []).map((s) => ({ value: String(s.id), label: s.name }))} />
              </Field>
            )}
            {specialtyId && (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7" data-testid="slot-grid">
                {(slots.data || []).filter((s) => s.status !== 'Past').map((s) => {
                  const open = s.status === 'Open';
                  const chosen = slot && slot.date === s.date && slot.session === s.session;
                  return (
                    <button key={`${s.date}-${s.session}`} type="button" disabled={!open || !!appt} onClick={() => setSlot({ date: s.date, session: s.session })}
                      aria-pressed={chosen} aria-label={`Buổi ${SESSION_LABEL[s.session].toLowerCase()} ${fmtDate(s.date)}: ${SLOT_TEXT[s.status]}`}
                      className={cn('rounded-md border px-2 py-1.5 text-left text-xs transition-colors',
                        chosen ? 'border-primary bg-primary-tint ring-2 ring-primary/20' : open ? 'border-line-strong bg-white hover:border-primary' : 'cursor-not-allowed border-line bg-canvas text-ink-3')}>
                      <div className="font-semibold">{SESSION_LABEL[s.session]} · {fmtDow(s.date, true)} {fmtDate(s.date).slice(0, 5)}</div>
                      <div className={cn(open ? 'text-success' : 'text-ink-3')}>
                        {open ? `Còn ${s.remaining}/${s.maxBookings} suất` : SLOT_TEXT[s.status]}
                      </div>
                      {isCurrent(s) && <Badge size="sm" variant="blue" className="mt-0.5">Đang diễn ra</Badge>}
                    </button>
                  );
                })}
                {slots.data && !slots.data.some((s) => s.status === 'Open') && (
                  <div className="col-span-full text-[13px] text-warning">Khoa {spec?.name} không còn buổi nào nhận đăng ký trong 7 ngày tới.</div>
                )}
              </div>
            )}
            {slot && !isCurrent(slot) && (
              <p className="mt-2 text-xs text-ink-2">Không phải buổi đang diễn ra — in phiếu hẹn để người bệnh quay lại check-in đúng buổi.</p>
            )}
          </Step>

          {/* Bước 2 */}
          <Step n={2} title="Hồ sơ người bệnh" done={!!patient}
            right={patient && !appt && <Button size="sm" variant="link" onClick={() => setPatient(null)}>Chọn hồ sơ khác</Button>}>
            {patient ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px]" data-testid="chosen-patient">
                <Code strong>{patient.code}</Code>
                <b>{patient.fullName}</b>
                <span>{ageGender(patient.age, patient.gender)}</span>
                <span className="num">{patient.phone ? fmtPhone(patient.phone) : 'Không có SĐT'}</span>
                {patient.identityNumber && <span>CCCD {patient.identityNumber}</span>}
              </div>
            ) : !creating ? (
              <>
                <div className="flex items-center gap-2">
                  <SearchInput value={q} onChange={(e) => setQ(e.target.value)} className="w-96" placeholder="Tìm SĐT, CCCD, họ tên (không dấu được), mã BN" aria-label="Tìm hồ sơ" />
                  <Button variant="outline" onClick={() => { setCreating(true); setForm((f) => ({ ...f, fullName: /\d/.test(q) ? '' : q.trim(), phone: /^\d+$/.test(q.trim()) ? q.trim() : '' })); }}>Tạo hồ sơ mới</Button>
                </div>
                {results && (
                  <div className="mt-2 divide-y divide-line rounded-md border border-line">
                    {results.length === 0 && <EmptyState compact title="Không tìm thấy hồ sơ" desc="bấm Tạo hồ sơ mới" />}
                    {results.map((p) => (
                      <div key={p.id} className="flex items-center gap-3 px-3 py-1.5 text-[13px]">
                        <Code>{p.code}</Code><span className="min-w-0 flex-1 font-medium">{p.fullName}</span>
                        <span>{p.dateOfBirth ? fmtDate(p.dateOfBirth) : '—'}</span>
                        <span className="num w-28">{fmtPhone(p.phone) || 'Không có SĐT'}</span>
                        <Button size="sm" onClick={() => run(() => pickPatient(p.id))}>Chọn</Button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); createPatient(false); }} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="Họ tên" required className="sm:col-span-2"><Input value={form.fullName} onChange={(e) => setF('fullName', e.target.value)} autoFocus /></Field>
                <Field label="Ngày sinh" required><Input type="date" value={form.dateOfBirth} max={today} onChange={(e) => setF('dateOfBirth', e.target.value)} /></Field>
                <Field label="Giới tính" required>
                  <Select value={form.gender} onChange={(e) => setF('gender', e.target.value)} placeholder="— Chọn —"
                    options={Object.entries(GENDER_LABEL).map(([value, label]) => ({ value, label }))} />
                </Field>
                <Field label="Số điện thoại (người bệnh hoặc người nhà)" hint="Có SĐT thì sau này quầy cấp mật khẩu là dùng được ứng dụng">
                  <Input value={form.phone} disabled={form.noPhone} inputMode="numeric" onChange={(e) => setF('phone', e.target.value)} />
                </Field>
                <label className="mt-6 flex items-center gap-2 text-[13px]">
                  <input type="checkbox" checked={form.noPhone} onChange={(e) => setF('noPhone', e.target.checked)} /> Không có số điện thoại
                </label>
                <Field label="Số CCCD (nếu mang theo)"><Input value={form.identityNumber} inputMode="numeric" maxLength={12} onChange={(e) => setF('identityNumber', e.target.value)} /></Field>
                <Field label="Địa chỉ" className="sm:col-span-2"><Input value={form.address} onChange={(e) => setF('address', e.target.value)} /></Field>
                {formError && <p className="text-xs text-danger sm:col-span-3">{formError}</p>}
                {matches && (
                  <div className="rounded-md border border-warning/40 bg-warning-tint p-2.5 text-[13px] sm:col-span-3" role="alert">
                    <b className="text-warning">Đã có {matches.length} hồ sơ trùng họ tên và ngày sinh.</b> Hỏi lại người bệnh (địa chỉ, SĐT) để tránh tạo trùng hồ sơ:
                    {matches.map((m) => (
                      <div key={m.id} className="mt-1 flex items-center gap-3">
                        <Code>{m.code}</Code><span className="flex-1">{m.fullName} · {fmtDate(m.dateOfBirth)} · {fmtPhone(m.phone) || 'không có SĐT'}</span>
                        <Button size="sm" onClick={() => run(() => pickPatient(m.id))}>Đúng người này</Button>
                      </div>
                    ))}
                    <div className="mt-2 text-right"><Button size="sm" variant="warningOutline" disabled={busy} onClick={() => createPatient(true)}>Là người khác — vẫn tạo hồ sơ mới</Button></div>
                  </div>
                )}
                <div className="flex gap-2 sm:col-span-3">
                  <Button type="submit" loading={busy}>Lưu hồ sơ</Button>
                  <Button variant="ghost" onClick={() => { setCreating(false); setMatches(null); setFormError(null); }}>Quay lại tìm kiếm</Button>
                </div>
              </form>
            )}
          </Step>

          {/* Bước 3 */}
          <Step n={3} title="Đăng ký khám" done={!!appt}>
            {!appt ? (
              <div className="flex flex-wrap items-center gap-3 text-[13.5px]">
                <span className="flex-1 text-ink-2">
                  {slot && patient
                    ? <>Đăng ký <b className="text-ink">{patient.fullName}</b> khám <b className="text-ink">{spec?.name}</b>, buổi {SESSION_LABEL[slot.session].toLowerCase()} {fmtDate(slot.date)}. Số được cấp liền sau người đăng ký cuối cùng.</>
                    : 'Chọn khoa, buổi và hồ sơ người bệnh trước.'}
                </span>
                <Button size="lg" disabled={!slot || !patient} loading={busy} onClick={register}>Đăng ký khám</Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-[13.5px]">
                <span className="flex-1">
                  Số <b className="num">{queueNo(appt.bookingNo)}</b> · mã <Code strong>{appt.code}</Code> · có mặt tại quầy: <b>{arriveText(appt)}</b>
                  {ticket && <> · <Badge variant="green" size="sm">Đã check-in — số {queueNo(ticket.queueNumber)}, {ticket.doctorRoom || `BS. ${ticket.doctorName}`}</Badge></>}
                </span>
                <Button variant="outline" onClick={() => window.print()}>{ticket ? 'In phiếu số thứ tự' : 'In phiếu hẹn'}</Button>
                {!ticket && isCurrent(appt) && <Button loading={busy} onClick={checkinNow}>Check-in ngay</Button>}
              </div>
            )}
          </Step>
        </div>

        <Panel title={ticket ? 'Phiếu số thứ tự' : 'Phiếu hẹn'} bodyClassName="overflow-auto bg-[#f1f4f7]">
          {ticket ? <TicketPreview r={ticket} />
            : appt ? <AppointmentSlip appt={appt} patient={patient} />
              : <div className="mx-auto w-[252px] rounded-[2px] border border-dashed border-line-strong bg-[#fbfcfd] px-4 py-10 text-center text-[13px] text-ink-3">Chưa có phiếu.<br />Đăng ký khám để in phiếu hẹn.</div>}
        </Panel>
      </div>

      {ticket ? <PrintTicket r={ticket} /> : appt && <AppointmentSlip appt={appt} patient={patient} print />}
    </div>
  );
}
