// Thành phần hồ sơ bệnh nhân dùng chung: tiếp nhận, bác sĩ, quản trị.
import { useEffect, useState } from 'react';
import { Icon } from '../ui/Icon.jsx';
import { Alert, Badge, Button, Drawer, Field, Input, Modal, Select, Skeleton, StatusBadge, Tabs, Textarea, showToast, cn, ErrorNotice } from '../ui/kit.jsx';
import { api } from '../lib/api.js';
import { toastError, useLoad } from '../lib/hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { ageGender, fmtDate, fmtDateTime, fmtPhone, fmtTime, GENDER_LABEL, queueNo, SESSION_LABEL, toDateOnly } from '../lib/format.js';
import { AppointmentSlip } from './AppointmentSlip.jsx';

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const RELATIONS = ['Vợ', 'Chồng', 'Bố', 'Mẹ', 'Con', 'Anh/Chị/Em', 'Người thân khác'];

/** Dòng thông tin nhãn – giá trị. */
function Info({ label, children, className, mono, pre }) {
  const empty = children == null || children === '' || children === false;
  return (
    <div className={className}>
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className={cn('mt-0.5 text-sm', empty ? 'text-ink-3' : 'text-ink', mono && 'font-mono', pre && 'whitespace-pre-wrap')}>{empty ? 'Chưa cập nhật' : children}</dd>
    </div>
  );
}

/** Thẻ tóm tắt bệnh nhân — cột phải màn khám, kết quả check-in… */
export function PatientSummary({ patientId, compact, onOpen, className }) {
  const rec = useLoad(() => api.get(`/patients/${patientId}`), [patientId]);
  const p = rec.data;
  // Thẻ này mang cảnh báo dị ứng — lỗi tải phải hiện rõ, không để khung chờ mãi
  if (rec.error) return <ErrorNotice error={rec.error} onRetry={rec.reload} className={className} />;
  if (!p) return <div className={cn('rounded-md border border-line bg-white p-3', className)}><Skeleton h={40} /><Skeleton h={14} className="mt-3" /></div>;
  return (
    <div className={cn('overflow-hidden rounded-md border border-line bg-white', className)}>
      <div className="flex items-center gap-3 border-b border-line bg-subtle px-3 py-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] font-semibold">{p.fullName}</div>
          <div className="text-xs text-ink-2"><span className="font-mono text-ink">{p.code}</span> · {ageGender(p.age, p.gender) || '—'}</div>
        </div>
        {onOpen && <Button size="sm" variant="outline" onClick={() => onOpen(p.id)}>Hồ sơ</Button>}
      </div>
      <div className="space-y-3 p-3">
        {p.allergyNote
          ? <Alert tone="danger" title="Dị ứng">{p.allergyNote}</Alert>
          : <div className="flex items-center gap-2 text-[13px] text-ink-2"><Icon name="check" size={15} className="text-success" />Không ghi nhận dị ứng</div>}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          <Info label="Ngày sinh">{p.dateOfBirth && fmtDate(p.dateOfBirth)}</Info>
          <Info label="Nhóm máu">{p.bloodType && <Badge variant="red" size="sm">{p.bloodType}</Badge>}</Info>
          <Info label="Điện thoại">{p.phone ? fmtPhone(p.phone) : 'Không có (không dùng ứng dụng)'}</Info>
          <Info label="Nghề nghiệp">{p.occupation}</Info>
        </dl>
        {!compact && (
          <>
            <Info label="Tiền sử bản thân" pre>{p.medicalHistory}</Info>
            <Info label="Tiền sử gia đình" pre>{p.familyHistory}</Info>
            <Info label="Liên hệ khẩn cấp">
              {p.emergencyContactName && `${p.emergencyContactName}${p.emergencyContactRelation ? ` (${p.emergencyContactRelation})` : ''} · ${fmtPhone(p.emergencyContactPhone)}`}
            </Info>
          </>
        )}
      </div>
    </div>
  );
}

const EMPTY = {
  fullName: '', dateOfBirth: '', gender: '', address: '', identityNumber: '', occupation: '', bloodType: '',
  emergencyContactName: '', emergencyContactPhone: '', emergencyContactRelation: '', allergyNote: '', medicalHistory: '', familyHistory: '',
};

function validate(f) {
  const e = {};
  if (!f.fullName.trim()) e.fullName = 'Nhập họ tên';
  // So sánh chuỗi yyyy-mm-dd theo giờ máy (new Date('yyyy-mm-dd') là nửa đêm UTC)
  if (f.dateOfBirth && f.dateOfBirth > toDateOnly(new Date())) e.dateOfBirth = 'Ngày sinh không được ở tương lai';
  if (f.identityNumber && !/^\d{12}$/.test(f.identityNumber.trim())) e.identityNumber = 'CCCD gồm đúng 12 chữ số';
  const ec = f.emergencyContactPhone.replace(/\s/g, '');
  if (ec && !/^0\d{9}$/.test(ec)) e.emergencyContactPhone = 'SĐT gồm 10 chữ số, bắt đầu bằng 0';
  if (ec && !f.emergencyContactName.trim()) e.emergencyContactName = 'Nhập tên người liên hệ';
  return e;
}

/** Sửa hồ sơ bệnh nhân (hành chính + liên hệ + tiền sử). */
export function PatientEditModal({ open, record, onClose, onSaved }) {
  const [f, setF] = useState(EMPTY);
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const [serverErr, setServerErr] = useState(null);
  useEffect(() => {
    if (open && record) {
      const x = {};
      for (const k of Object.keys(EMPTY)) x[k] = record[k] ?? '';
      setF(x); setErr({}); setServerErr(null);
    }
  }, [open, record]);
  const set = (k) => (e) => { setF((s) => ({ ...s, [k]: e.target.value })); setErr((s) => ({ ...s, [k]: undefined })); };

  async function save() {
    const e = validate(f);
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true); setServerErr(null);
    // Cắt khoảng trắng thừa; ô bỏ trống gửi null
    const body = { ...f, emergencyContactPhone: f.emergencyContactPhone.replace(/\s/g, '') };
    for (const k of Object.keys(body)) body[k] = String(body[k]).trim() || null;
    try {
      const res = await api.put(`/patients/${record.id}`, body);
      showToast({ type: 'success', msg: `Đã cập nhật hồ sơ ${res.fullName}.` });
      onSaved?.(res);
      onClose();
    } catch (ex) {
      setServerErr(ex);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} width={760} title="Cập nhật hồ sơ bệnh nhân"
      subtitle={record ? `${record.code} · ${record.fullName}` : ''}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Hủy bỏ</Button><Button loading={busy} icon="check" onClick={save}>Lưu hồ sơ</Button></>}>
      {serverErr && <ErrorNotice error={serverErr} className="mb-4" />}
      <section>
        <h4 className="mb-2.5 text-[13.5px] font-semibold">Thông tin hành chính</h4>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
          <Field label="Họ và tên" required error={err.fullName} className="sm:col-span-3"><Input value={f.fullName} onChange={set('fullName')} maxLength={120} data-autofocus /></Field>
          <Field label="Ngày sinh" error={err.dateOfBirth} className="sm:col-span-2"><Input type="date" value={f.dateOfBirth} onChange={set('dateOfBirth')} max={toDateOnly(new Date())} /></Field>
          <Field label="Giới tính" className="sm:col-span-1">
            <Select value={f.gender} onChange={set('gender')} placeholder="—" options={Object.entries(GENDER_LABEL).map(([value, label]) => ({ value, label }))} />
          </Field>
          <Field label="Số CCCD" error={err.identityNumber} hint="12 chữ số" className="sm:col-span-3"><Input value={f.identityNumber} onChange={set('identityNumber')} inputMode="numeric" maxLength={12} className="font-mono" /></Field>
          <Field label="Nghề nghiệp" className="sm:col-span-2"><Input value={f.occupation} onChange={set('occupation')} maxLength={100} /></Field>
          <Field label="Nhóm máu" className="sm:col-span-1">
            <Select value={f.bloodType} onChange={set('bloodType')} placeholder="—" options={BLOOD_TYPES} />
          </Field>
          <Field label="Địa chỉ" className="sm:col-span-6"><Input value={f.address} onChange={set('address')} maxLength={250} placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành phố" /></Field>
        </div>
      </section>
      <section className="mt-6">
        <h4 className="mb-2.5 text-[13.5px] font-semibold">Người liên hệ khi cần</h4>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
          <Field label="Họ tên" error={err.emergencyContactName} className="sm:col-span-3"><Input value={f.emergencyContactName} onChange={set('emergencyContactName')} maxLength={120} /></Field>
          <Field label="Quan hệ" className="sm:col-span-1">
            <Select value={f.emergencyContactRelation} onChange={set('emergencyContactRelation')} placeholder="—" options={RELATIONS} />
          </Field>
          <Field label="Số điện thoại" error={err.emergencyContactPhone} className="sm:col-span-2"><Input value={f.emergencyContactPhone} onChange={set('emergencyContactPhone')} inputMode="tel" /></Field>
        </div>
      </section>
      <section className="mt-6">
        <h4 className="mb-2.5 text-[13.5px] font-semibold">Dị ứng & tiền sử</h4>
        <div className="grid grid-cols-1 gap-4">
          <Field label="Dị ứng" hint="Thuốc, thức ăn, hóa chất… — hiển thị cảnh báo đỏ ở mọi màn hình"><Input value={f.allergyNote} onChange={set('allergyNote')} maxLength={500} placeholder="VD: Penicillin, hải sản" /></Field>
          <Field label="Tiền sử bệnh bản thân" hint="Bệnh mạn tính, phẫu thuật, thuốc đang dùng"><Textarea value={f.medicalHistory} onChange={set('medicalHistory')} maxLength={2000} className="min-h-[76px]" /></Field>
          <Field label="Tiền sử gia đình"><Textarea value={f.familyHistory} onChange={set('familyHistory')} maxLength={1000} className="min-h-[60px]" /></Field>
        </div>
      </section>
    </Modal>
  );
}

/** Danh sách lượt khám đã hoàn tất của bệnh nhân. */
export function VisitHistoryList({ patientId, onOpenVisit }) {
  const hist = useLoad(() => api.get(`/patients/${patientId}/visits`), [patientId]);
  if (hist.loading) return <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} h={56} />)}</div>;
  if (hist.error) return <ErrorNotice error={hist.error} />;
  if (!hist.data.length) return <div className="py-10 text-center text-sm text-ink-3">Chưa có lượt khám nào đã hoàn tất.</div>;
  return (
    <ol className="relative space-y-3 border-l-2 border-line pl-5">
      {hist.data.map((h) => {
        const Wrap = onOpenVisit ? 'button' : 'div';
        return (
          <li key={h.id} className="relative">
            <span className="absolute -left-[27px] top-3 size-3 rounded-full border-2 border-primary bg-white" />
            <Wrap type={onOpenVisit ? 'button' : undefined} onClick={onOpenVisit ? () => onOpenVisit(h.id) : undefined}
              className={cn('rounded-md block w-full border border-line bg-white px-4 py-3 text-left', onOpenVisit && 'transition-colors hover:bg-hover')}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-semibold">{fmtDate(h.date)}</span>
                <span className="text-xs text-ink-2">· Buổi {SESSION_LABEL[h.session].toLowerCase()} · {h.specialtyName} · BS. {h.doctorName}</span>
                <span className="ml-auto"><StatusBadge map="visit" value={h.status} size="sm" /></span>
              </div>
              {onOpenVisit
                ? <div className="mt-1 text-sm font-medium">{h.conclusion || h.diagnosis || 'Chưa có kết luận'}</div>
                : <div className="mt-1 text-xs italic text-ink-3">Nội dung chẩn đoán chỉ bác sĩ được xem</div>}
              <div className="mt-1 flex flex-wrap gap-3 text-xs text-ink-2">
                {h.clsOrderCount > 0 && <span className="inline-flex items-center gap-1"><Icon name="cls" size={12} />{h.clsOrderCount} chỉ định CLS</span>}
                {h.clsFileCount > 0 && <span className="inline-flex items-center gap-1 text-primary"><Icon name="upload" size={12} />{h.clsFileCount} file kết quả</span>}
                {h.recheckDate && <span className="inline-flex items-center gap-1"><Icon name="calendar" size={12} />Hẹn tái khám {fmtDate(h.recheckDate)}</span>}
              </div>
            </Wrap>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Đặt lại mật khẩu cho bệnh nhân quên mật khẩu (app hướng dẫn "liên hệ quầy tiếp nhận").
 * Bước 1 nhắc đối chiếu giấy tờ; bước 2 hiện mật khẩu tạm một lần để đọc cho bệnh nhân.
 */
function ResetPasswordModal({ patient, onClose }) {
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState(null);
  useEffect(() => { setPassword(null); }, [patient?.id]);
  if (!patient) return null;
  async function reset() {
    setBusy(true);
    try { setPassword((await api.post(`/patients/${patient.id}/reset-password`)).password); }
    catch (e) { toastError(e, 'Không đặt lại được mật khẩu'); }
    finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} width={460} title="Đặt lại mật khẩu ứng dụng" subtitle={`${patient.fullName} · ${fmtPhone(patient.phone)}`}
      footer={password
        ? <Button onClick={onClose}>Đã đưa cho bệnh nhân</Button>
        : <><Button variant="secondary" onClick={onClose} disabled={busy}>Hủy bỏ</Button><Button loading={busy} onClick={reset}>Tạo mật khẩu tạm</Button></>}>
      {password ? (
        <div className="space-y-3 text-[13.5px]">
          <p>Mật khẩu tạm (chỉ hiện một lần):</p>
          <div className="num select-all rounded-md border border-line bg-canvas py-3 text-center font-mono text-2xl font-bold tracking-widest">{password}</div>
          <p className="text-ink-2">Bệnh nhân đăng nhập bằng số điện thoại <b className="text-ink">{fmtPhone(patient.phone)}</b> và mật khẩu này, sau đó vào <b className="text-ink">Tài khoản → Đổi mật khẩu</b> để đặt mật khẩu riêng.</p>
        </div>
      ) : (
        <div className="space-y-2.5 text-[13.5px]">
          <Alert tone="warning" title="Đối chiếu trước khi đặt lại">Kiểm tra CCCD hoặc giấy tờ của bệnh nhân khớp với hồ sơ{patient.identityNumber ? ` (CCCD ${patient.identityNumber})` : ''}. Người khác cầm mã này sẽ xem được hồ sơ khám.</Alert>
          <p className="text-ink-2">Mật khẩu cũ hết hiệu lực ngay. Lịch hẹn và lịch sử khám không thay đổi.</p>
        </div>
      )}
    </Modal>
  );
}

const APPT_STATUS = { Booked: ['Chờ check-in', 'blue'], CheckedIn: ['Đã check-in', 'green'], Cancelled: ['Đã hủy', 'gray'], Expired: ['Hết hạn', 'gray'] };

/**
 * Lịch hẹn của người bệnh (quầy / quản trị): in lại phiếu hẹn khi người bệnh làm mất, hủy hộ lịch chưa check-in
 * khi người bệnh (thường là người không dùng ứng dụng) gọi điện báo không đến.
 */
function AppointmentsTab({ patient }) {
  const list = useLoad(() => api.get(`/patients/${patient.id}/appointments`), [patient.id]);
  const [printing, setPrinting] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const t = setTimeout(() => window.print(), 50);
    return () => clearTimeout(t);
  }, [printing]);
  async function cancel(a) {
    setBusy(true);
    try {
      await api.post(`/reception/appointments/${a.id}/cancel`, { reason: reason.trim() });
      showToast({ type: 'success', title: `Đã hủy lịch ${a.code}` });
      setCancelling(null); setReason(''); list.reload();
    } catch (e) { toastError(e, 'Không hủy được lịch hẹn'); } finally { setBusy(false); }
  }
  if (list.error) return <ErrorNotice error={list.error} onRetry={list.reload} />;
  if (!list.data) return <Skeleton h={80} />;
  if (!list.data.length) return <p className="text-[13px] text-ink-3">Chưa có lịch hẹn nào.</p>;
  return (
    <div className="divide-y divide-line rounded-md border border-line" data-testid="patient-appointments">
      {list.data.map((a) => {
        const [label, tone] = APPT_STATUS[a.status] || [a.status, 'gray'];
        return (
          <div key={a.id} className="px-3 py-2 text-[13px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-mono font-semibold">{a.code}</span>
              <span>{a.specialtyName}</span>
              <span>Buổi {SESSION_LABEL[a.session].toLowerCase()} {fmtDate(a.date)}</span>
              <span>Số <b className="num">{queueNo(a.bookingNo)}</b></span>
              {a.status === 'Booked' && <span className="text-ink-2">có mặt {fmtTime(a.arriveAt)}</span>}
              <Badge size="sm" variant={tone}>{label}</Badge>
              {a.source === 'Counter' && <Badge size="sm" variant="violet">Tại quầy</Badge>}
              <span className="flex-1" />
              {a.status === 'Booked' && cancelling?.id !== a.id && (
                <>
                  <Button size="sm" variant="link" onClick={() => setPrinting(a)}>In phiếu hẹn</Button>
                  <Button size="sm" variant="dangerLink" onClick={() => { setCancelling(a); setReason(''); }}>Hủy lịch</Button>
                </>
              )}
            </div>
            {cancelling?.id === a.id && (
              <div className="mt-2 flex items-center gap-2">
                <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Lý do hủy (VD: người bệnh gọi điện báo không đến)" aria-label="Lý do hủy" />
                <Button size="sm" variant="danger" loading={busy} disabled={!reason.trim()} onClick={() => cancel(a)}>Xác nhận hủy</Button>
                <Button size="sm" variant="ghost" onClick={() => setCancelling(null)}>Thôi</Button>
              </div>
            )}
          </div>
        );
      })}
      {printing && <AppointmentSlip appt={printing} patient={patient} print />}
    </div>
  );
}

/** Bảng trượt hồ sơ bệnh nhân đầy đủ: thông tin + lịch sử khám, có nút sửa. */
export function PatientDrawer({ patientId, onClose, onChanged, onOpenVisit, canEdit = true }) {
  const rec = useLoad(() => (patientId ? api.get(`/patients/${patientId}`) : Promise.resolve(null)), [patientId]);
  const [tab, setTab] = useState('info');
  const [editing, setEditing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const { user } = useAuth();
  const canReset = user?.role === 'Reception' || user?.role === 'Admin';
  useEffect(() => { setTab('info'); }, [patientId]);
  const p = rec.data;

  return (
    <Drawer open={!!patientId} onClose={onClose} width={680}
      title={p ? p.fullName : 'Hồ sơ bệnh nhân'}
      subtitle={p && <span><span className="font-mono text-ink">{p.code}</span>{p.age != null || p.gender ? ` · ${ageGender(p.age, p.gender)}` : ''}{p.phone ? ` · ${fmtPhone(p.phone)}` : ' · không có SĐT'}</span>}
      headerExtra={p && (canEdit || canReset) && (
        <span className="inline-flex gap-2">
          {canReset && p.phone && <Button size="sm" variant="secondary" icon="lock" onClick={() => setResetting(true)}>Đặt lại mật khẩu</Button>}
          {canEdit && <Button size="sm" variant="outline" icon="edit" onClick={() => setEditing(true)}>Sửa hồ sơ</Button>}
        </span>
      )}>
      {rec.error && <div className="p-5"><ErrorNotice error={rec.error} /></div>}
      {!p && !rec.error && <div className="space-y-3 p-6"><Skeleton h={60} /><Skeleton h={120} /></div>}
      {p && (
        <>
          <div className="px-5 pt-2">
            <Tabs tabs={[{ id: 'info', label: 'Thông tin hồ sơ' }, ...(canReset ? [{ id: 'appts', label: 'Lịch hẹn' }] : []),
              { id: 'visits', label: 'Lịch sử khám', count: p.visitCount }]} active={tab} onChange={setTab} />
          </div>
          <div className="p-5">
            {tab === 'info' ? (
              <div className="space-y-6">
                {p.allergyNote ? <Alert tone="danger" title="Dị ứng">{p.allergyNote}</Alert> : <Alert tone="neutral">Không ghi nhận dị ứng.</Alert>}
                <section>
                  <h4 className="mb-2.5 text-[13.5px] font-semibold">Hành chính</h4>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                    <Info label="Mã bệnh nhân" mono>{p.code}</Info>
                    <Info label="Ngày sinh">{p.dateOfBirth && `${fmtDate(p.dateOfBirth)} (${p.age} tuổi)`}</Info>
                    <Info label="Giới tính">{p.gender && GENDER_LABEL[p.gender]}</Info>
                    <Info label="Số CCCD" mono>{p.identityNumber}</Info>
                    <Info label="Điện thoại">{fmtPhone(p.phone)}</Info>
                    <Info label="Nhóm máu">{p.bloodType}</Info>
                    <Info label="Nghề nghiệp">{p.occupation}</Info>
                    <Info label="Địa chỉ" className="col-span-2">{p.address}</Info>
                  </dl>
                </section>
                <section>
                  <h4 className="mb-2.5 text-[13.5px] font-semibold">Người liên hệ khi cần</h4>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                    <Info label="Họ tên">{p.emergencyContactName}</Info>
                    <Info label="Quan hệ">{p.emergencyContactRelation}</Info>
                    <Info label="Điện thoại">{p.emergencyContactPhone && fmtPhone(p.emergencyContactPhone)}</Info>
                  </dl>
                </section>
                <section>
                  <h4 className="mb-2.5 text-[13.5px] font-semibold">Tiền sử</h4>
                  <dl className="space-y-4">
                    <Info label="Tiền sử bệnh bản thân" pre>{p.medicalHistory}</Info>
                    <Info label="Tiền sử gia đình" pre>{p.familyHistory}</Info>
                  </dl>
                </section>
                <p className="border-t border-line pt-3 text-xs text-ink-3">
                  Tạo hồ sơ {fmtDate(p.createdAt)}{p.updatedAt ? ` · cập nhật lần cuối ${fmtDateTime(p.updatedAt)}` : ''} · {p.visitCount} lượt khám hoàn tất
                  {p.lastVisitDate ? `, gần nhất ${fmtDate(p.lastVisitDate)}` : ''}
                </p>
              </div>
            ) : tab === 'appts' ? (
              <AppointmentsTab patient={p} />
            ) : (
              <VisitHistoryList patientId={p.id} onOpenVisit={onOpenVisit} />
            )}
          </div>
        </>
      )}
      <ResetPasswordModal patient={resetting ? p : null} onClose={() => setResetting(false)} />
      <PatientEditModal open={editing} record={p} onClose={() => setEditing(false)} onSaved={(r) => { rec.setData(r); onChanged?.(r); }} />
    </Drawer>
  );
}
