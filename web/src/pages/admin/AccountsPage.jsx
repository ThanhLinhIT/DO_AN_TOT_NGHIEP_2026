import { useEffect, useState } from 'react';
import { Avatar, Badge, Button, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, SearchInput, Select, Tabs, showToast, ErrorNotice } from '../../ui/kit.jsx';
import { DataTable, ActiveCell } from '../../ui/DataTable.jsx';
import { api } from '../../lib/api.js';
import { useAction, useLoad } from '../../lib/hooks.js';
import { fmtDate, fmtPhone, ROLE_LABEL } from '../../lib/format.js';
import { useAuth } from '../../lib/auth.jsx';

const ROLE_VARIANT = { Admin: 'violet', Reception: 'blue', Doctor: 'green' };
const MIN_PASSWORD = 8;
// Bỏ ký tự dễ nhầm khi đọc cho nhân viên (0/O, 1/l/I)
const PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/** Mật khẩu ban đầu ngẫu nhiên, mỗi tài khoản một mật khẩu riêng. */
function randomPassword(length = 10) {
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(bytes, (b) => PASSWORD_CHARS[b % PASSWORD_CHARS.length]).join('');
}

function AccountModal({ open, onClose, edit, doctors, onSaved }) {
  const [f, setF] = useState({});
  const [err, setErr] = useState({});
  const [serverErr, setServerErr] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setF(edit
        ? { fullName: edit.fullName, phone: edit.phone, role: edit.role, doctorId: edit.doctorId ? String(edit.doctorId) : '', password: '' }
        : { fullName: '', phone: '', role: 'Reception', doctorId: '', password: randomPassword() });
      setErr({}); setServerErr(null);
    }
  }, [open, edit]);
  const set = (k) => (e) => { setF((s) => ({ ...s, [k]: e.target.value })); setErr((s) => ({ ...s, [k]: undefined })); };

  // Bác sĩ chưa có tài khoản (hoặc đang gắn với chính tài khoản này)
  const freeDoctors = doctors.filter((d) => d.isActive && (d.userId == null || (edit && d.userId === edit.id)));

  async function submit() {
    const e = {};
    const phone = (f.phone || '').replace(/\s+/g, '');
    if (!f.fullName.trim()) e.fullName = 'Nhập họ tên';
    if (!/^0\d{9}$/.test(phone)) e.phone = 'Gồm 10 chữ số, bắt đầu bằng 0';
    if (f.role === 'Doctor' && !f.doctorId) e.doctorId = 'Chọn hồ sơ bác sĩ tương ứng';
    if (!edit && !f.password) e.password = 'Nhập mật khẩu ban đầu';
    else if (f.password && f.password.length < MIN_PASSWORD) e.password = `Tối thiểu ${MIN_PASSWORD} ký tự`;
    setErr(e);
    if (Object.keys(e).length) return;
    setServerErr(null);
    setSaving(true);
    const doctorId = f.role === 'Doctor' ? Number(f.doctorId) : null;
    try {
      const res = await (edit
        ? api.put(`/admin/accounts/${edit.id}`, { phone, fullName: f.fullName.trim(), doctorId, newPassword: f.password || null })
        : api.post('/admin/accounts', { phone, fullName: f.fullName.trim(), role: f.role, doctorId, password: f.password }));
      showToast({ type: 'success', msg: edit ? `Đã cập nhật tài khoản ${res.fullName}.` : `Đã tạo tài khoản ${res.fullName}.` });
      onSaved();
      onClose();
    } catch (ex) { setServerErr(ex); } finally { setSaving(false); }
  }

  return (
    <Modal open={open} onClose={onClose} width={500}
      title={edit ? 'Sửa tài khoản nhân viên' : 'Tạo tài khoản nhân viên'} subtitle="Nhân viên đăng nhập bằng số điện thoại và mật khẩu"
      footer={<><Button variant="secondary" onClick={onClose}>Hủy bỏ</Button><Button loading={saving} icon="check" onClick={submit}>{edit ? 'Lưu thay đổi' : 'Tạo tài khoản'}</Button></>}>
      {serverErr && <ErrorNotice error={serverErr} className="mb-4" />}
      <div className="space-y-4">
        <Field label="Họ và tên" required error={err.fullName}><Input value={f.fullName || ''} onChange={set('fullName')} maxLength={120} placeholder="VD: Nguyễn Thị Hoa" /></Field>
        <Field label="Số điện thoại đăng nhập" required error={err.phone}><Input value={f.phone || ''} onChange={set('phone')} inputMode="tel" placeholder="09xxxxxxxx" /></Field>
        <Field label="Vai trò" required hint={edit ? 'Không đổi được vai trò sau khi tạo.' : undefined}>
          {edit
            ? <Input value={ROLE_LABEL[f.role] || ''} disabled />
            : <Select value={f.role} onChange={(e) => setF((s) => ({ ...s, role: e.target.value, doctorId: '' }))}
                options={[{ value: 'Reception', label: 'Nhân viên tiếp nhận' }, { value: 'Doctor', label: 'Bác sĩ' }]} />}
        </Field>
        {f.role === 'Doctor' && (
          <Field label="Hồ sơ bác sĩ" required error={err.doctorId} hint={freeDoctors.length ? 'Tài khoản sẽ thấy hàng đợi của bác sĩ này.' : 'Tất cả bác sĩ đã có tài khoản — tạo hồ sơ bác sĩ mới ở mục Bác sĩ.'}>
            <Select value={f.doctorId} onChange={set('doctorId')} placeholder="Chọn bác sĩ"
              options={freeDoctors.map((d) => ({ value: String(d.id), label: `${d.code} · BS. ${d.fullName} — ${d.specialtyName}` }))} />
          </Field>
        )}
        <Field label={edit ? 'Đặt lại mật khẩu' : 'Mật khẩu ban đầu'} required={!edit} error={err.password}
          hint={edit ? 'Để trống nếu không đổi mật khẩu.' : 'Mật khẩu được tạo ngẫu nhiên. Ghi lại để giao cho nhân viên.'}>
          <div className="flex gap-2">
            <Input value={f.password || ''} onChange={set('password')} autoComplete="new-password" spellCheck={false}
              className="font-mono" placeholder={edit ? 'Mật khẩu mới (tùy chọn)' : `Tối thiểu ${MIN_PASSWORD} ký tự`} />
            <Button variant="secondary" icon="refresh" onClick={() => { setF((s) => ({ ...s, password: randomPassword() })); setErr((s) => ({ ...s, password: undefined })); }}>Tạo mới</Button>
          </div>
        </Field>
      </div>
    </Modal>
  );
}

export default function AccountsPage() {
  const { user } = useAuth();
  const accounts = useLoad(() => api.get('/admin/accounts'));
  const doctors = useLoad(() => api.get('/admin/doctors'));
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('all');
  const [modal, setModal] = useState(false);
  const [edit, setEdit] = useState(null);
  const [lockTarget, setLockTarget] = useState(null);
  const [busy, run] = useAction();

  const rows = accounts.data || [];
  const tabs = [
    { id: 'all', label: 'Tất cả', count: rows.length },
    { id: 'Reception', label: 'Tiếp nhận', count: rows.filter((r) => r.role === 'Reception').length },
    { id: 'Doctor', label: 'Bác sĩ', count: rows.filter((r) => r.role === 'Doctor').length },
    { id: 'locked', label: 'Đã khóa', count: rows.filter((r) => !r.isActive).length },
  ];
  const kw = q.trim().toLowerCase();
  const filtered = rows.filter((r) => (tab === 'all' || (tab === 'locked' ? !r.isActive : r.role === tab))
    && (!kw || r.fullName.toLowerCase().includes(kw) || r.phone.includes(kw.replace(/\s/g, ''))));
  const reloadAll = () => { accounts.reload(); doctors.reload(); };

  async function confirmLock() {
    const r = lockTarget;
    const res = await run('lock', () => api.post(`/admin/accounts/${r.id}/${r.isActive ? 'lock' : 'unlock'}`));
    if (res) {
      showToast({ type: r.isActive ? 'warning' : 'success', msg: r.isActive ? `Đã khóa tài khoản ${r.fullName}.` : `Đã mở khóa tài khoản ${r.fullName}.` });
      accounts.reload();
    }
    setLockTarget(null);
  }

  const columns = [
    { key: 'fullName', label: 'Nhân viên', sortable: true, render: (r) => (
      <div className="flex items-center gap-3">
        <Avatar name={r.fullName} size={34} />
        <div><div className="font-semibold">{r.role === 'Doctor' ? 'BS. ' : ''}{r.fullName}</div><div className="num text-xs text-ink-2">{fmtPhone(r.phone)}</div></div>
      </div>
    ) },
    { key: 'role', label: 'Vai trò', sortable: true, render: (r) => <Badge variant={ROLE_VARIANT[r.role]}>{ROLE_LABEL[r.role]}</Badge> },
    { key: 'specialtyName', label: 'Hồ sơ bác sĩ', render: (r) => (r.role === 'Doctor'
      ? <span className="text-sm"><span className="font-mono text-ink">{r.doctorCode}</span> · {r.specialtyName}</span>
      : <span className="text-ink-3">—</span>) },
    { key: 'createdAt', label: 'Ngày tạo', nowrap: true, sortable: true, render: (r) => fmtDate(r.createdAt) },
    { key: 'isActive', label: 'Trạng thái', render: (r) => <ActiveCell active={r.isActive} /> },
    { key: 'act', label: '', align: 'right', nowrap: true, render: (r) => (
      <div className="inline-flex gap-0.5" onClick={(e) => e.stopPropagation()}>
        <IconButton icon="edit" tip="Sửa" onClick={() => { setEdit(r); setModal(true); }} />
        {r.id !== user.userId && <IconButton icon={r.isActive ? 'lock' : 'unlock'} tip={r.isActive ? 'Khóa tài khoản' : 'Mở khóa'} danger={r.isActive} onClick={() => setLockTarget(r)} />}
      </div>
    ) },
  ];

  return (
    <div>
      <PageHeader title="Tài khoản nhân viên" subtitle="Tạo, sửa, khóa tài khoản đăng nhập của nhân viên tiếp nhận và bác sĩ."
        actions={<Button icon="plus" onClick={() => { setEdit(null); setModal(true); }}>Tạo tài khoản</Button>} />
      <div className="mb-4"><Tabs tabs={tabs} active={tab} onChange={setTab} /></div>
      <div className="mb-3 flex items-center gap-3">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên hoặc số điện thoại…" />
        <span className="ml-auto text-[13px] text-ink-2">{filtered.length} tài khoản</span>
      </div>
      {accounts.error
        ? <ErrorNotice error={accounts.error} onRetry={accounts.reload} />
        : <DataTable columns={columns} rows={filtered} loading={accounts.loading} onRowClick={(r) => { setEdit(r); setModal(true); }} rowLabel={(r) => `Sửa ${r.fullName}`}
          empty={<EmptyState compact title="Không tìm thấy tài khoản" desc="Thử thay đổi từ khóa hoặc bộ lọc." />} />}

      <AccountModal open={modal} onClose={() => setModal(false)} edit={edit} doctors={doctors.data || []} onSaved={reloadAll} />
      <ConfirmDialog open={!!lockTarget} onClose={() => setLockTarget(null)} onConfirm={confirmLock} busy={busy === 'lock'}
        tone={lockTarget?.isActive ? 'danger' : 'success'}
        title={lockTarget?.isActive ? 'Khóa tài khoản?' : 'Mở khóa tài khoản?'} confirmLabel={lockTarget?.isActive ? 'Khóa tài khoản' : 'Mở khóa'}>
        {lockTarget && (lockTarget.isActive
          ? <>Tài khoản <b className="text-ink">{lockTarget.fullName}</b> sẽ không đăng nhập được nữa.{lockTarget.role === 'Doctor' && ' Hàng đợi hiện tại của bác sĩ không bị ảnh hưởng — dùng "Chuyển hàng đợi" nếu cần.'}</>
          : <>Tài khoản <b className="text-ink">{lockTarget.fullName}</b> sẽ đăng nhập lại được bình thường.</>)}
      </ConfirmDialog>
    </div>
  );
}
