// Danh mục: chuyên khoa, bác sĩ, dịch vụ CLS — một màn CRUD dùng cấu hình.
import { useState } from 'react';
import { Avatar, Badge, Button, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, SearchInput, Select, Tabs, Textarea, Toggle, showToast, ErrorNotice } from '../../ui/kit.jsx';
import { DataTable, ActiveCell } from '../../ui/DataTable.jsx';
import { api } from '../../lib/api.js';
import { useAction, useLoad } from '../../lib/hooks.js';
import { fmtPhone } from '../../lib/format.js';

const TAB_FILTER = {
  active: (r) => r.isActive,
  inactive: (r) => !r.isActive,
  all: () => true,
};

function CrudPage({ cfg, extra = {} }) {
  const list = useLoad(() => api.get(cfg.url));
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('active');
  const [modal, setModal] = useState(null); // { id?, data }
  const [err, setErr] = useState({});
  const [serverErr, setServerErr] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [busy, run] = useAction();

  const rows = list.data || [];
  const kw = q.trim().toLowerCase();
  const filtered = rows
    .filter((r) => TAB_FILTER[tab](r))
    .filter((r) => !kw || cfg.searchKeys.some((k) => String(r[k] ?? '').toLowerCase().includes(kw)));
  const tabs = [
    { id: 'active', label: 'Đang hoạt động', count: rows.filter((r) => r.isActive).length },
    { id: 'inactive', label: 'Ngừng hoạt động', count: rows.filter((r) => !r.isActive).length },
    { id: 'all', label: 'Tất cả', count: rows.length },
  ];

  const open = (row) => { setErr({}); setServerErr(null); setModal(row ? { id: row.id, data: cfg.toForm(row) } : { data: { ...cfg.newItem } }); };
  const setF = (k, v) => { setModal((m) => ({ ...m, data: { ...m.data, [k]: v } })); setErr((e) => ({ ...e, [k]: undefined })); };

  async function save() {
    const data = modal.data;
    const e = {};
    for (const f of cfg.fields) if (f.required && !String(data[f.key] ?? '').trim()) e[f.key] = `Nhập ${f.label.toLowerCase()}`;
    setErr(e);
    if (Object.keys(e).length) return;
    setServerErr(null);
    const body = cfg.toBody(data);
    const res = await run('save', async () => {
      try { return await (modal.id ? api.put(`${cfg.url}/${modal.id}`, body) : api.post(cfg.url, body)); }
      catch (ex) { setServerErr(ex); return undefined; }
    });
    if (res) {
      showToast({ type: 'success', msg: modal.id ? `Đã cập nhật ${cfg.entity.toLowerCase()}.` : `Đã thêm ${cfg.entity.toLowerCase()}.` });
      setModal(null);
      list.reload();
    }
  }

  async function doToggle() {
    const row = toggleTarget;
    const res = await run('toggle', () => api.put(`${cfg.url}/${row.id}`, cfg.toBody({ ...cfg.toForm(row), isActive: !row.isActive })));
    setToggleTarget(null);
    if (res) {
      showToast({ type: row.isActive ? 'warning' : 'success', msg: row.isActive ? `Đã ngừng hoạt động “${row[cfg.nameKey]}”.` : `Đã kích hoạt lại “${row[cfg.nameKey]}”.` });
      list.reload();
    }
  }

  const columns = [
    ...cfg.columns,
    { key: 'isActive', label: 'Trạng thái', render: (r) => <ActiveCell active={r.isActive} on="Hoạt động" off="Ngừng" /> },
    { key: 'act', label: '', align: 'right', nowrap: true, render: (r) => (
      <div className="inline-flex gap-0.5" onClick={(e) => e.stopPropagation()}>
        <IconButton icon="edit" tip="Chỉnh sửa" onClick={() => open(r)} />
        <IconButton icon={r.isActive ? 'lock' : 'unlock'} tip={r.isActive ? 'Ngừng hoạt động' : 'Kích hoạt lại'} danger={r.isActive} onClick={() => setToggleTarget(r)} />
      </div>
    ) },
  ];

  return (
    <div>
      <PageHeader title={cfg.title} subtitle={cfg.subtitle} actions={<Button icon="plus" onClick={() => open(null)}>{cfg.addLabel}</Button>} />
      <div className="mb-4"><Tabs tabs={tabs} active={tab} onChange={setTab} /></div>
      <div className="mb-3 flex items-center gap-3">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={cfg.searchPlaceholder} />
        <span className="ml-auto text-[13px] text-ink-2">{filtered.length} {cfg.entity.toLowerCase()}</span>
      </div>
      {list.error
        ? <ErrorNotice error={list.error} onRetry={list.reload} />
        : <DataTable columns={columns} rows={filtered} loading={list.loading} onRowClick={open} rowLabel={(r) => `Sửa ${r[cfg.nameKey]}`}
          empty={<EmptyState compact title={kw ? 'Không tìm thấy kết quả' : `Chưa có ${cfg.entity.toLowerCase()}`} desc={kw ? 'Thử từ khóa khác.' : cfg.emptyDesc}
            action={!kw && <Button icon="plus" onClick={() => open(null)}>{cfg.addLabel}</Button>} />} />}

      <Modal open={!!modal} onClose={() => setModal(null)} width={520}
        title={modal?.id ? `Sửa ${cfg.entity.toLowerCase()}` : cfg.addLabel}
        footer={<><Button variant="secondary" onClick={() => setModal(null)}>Hủy bỏ</Button>
          <Button icon="check" loading={busy === 'save'} onClick={save}>{modal?.id ? 'Lưu thay đổi' : 'Thêm mới'}</Button></>}>
        {modal && (
          <div className="space-y-4">
            {serverErr && <ErrorNotice error={serverErr} />}
            {cfg.fields.map((f) => {
              const v = modal.data[f.key] ?? '';
              const onChange = (e) => setF(f.key, e.target.value);
              return (
                <Field key={f.key} label={f.label} required={f.required} error={err[f.key]} hint={f.hint}>
                  {f.type === 'textarea' ? <Textarea value={v} onChange={onChange} maxLength={f.max} placeholder={f.placeholder} className="min-h-[70px]" />
                    : f.type === 'select' ? <Select value={String(v)} onChange={onChange} placeholder={f.placeholder} options={f.options(extra)} />
                      : <Input value={v} onChange={onChange} maxLength={f.max} placeholder={f.placeholder} className={f.mono ? 'font-mono uppercase' : undefined} />}
                </Field>
              );
            })}
            <div className="rounded-lg flex items-center justify-between border border-line bg-subtle px-3.5 py-3">
              <div>
                <div className="text-sm font-semibold">Trạng thái hoạt động</div>
                <div className="text-xs text-ink-2">{modal.data.isActive ? cfg.activeText : cfg.inactiveText}</div>
              </div>
              <Toggle checked={!!modal.data.isActive} onChange={(val) => setF('isActive', val)} label="Trạng thái hoạt động" />
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog open={!!toggleTarget} onClose={() => setToggleTarget(null)} onConfirm={doToggle} busy={busy === 'toggle'}
        tone={toggleTarget?.isActive ? 'danger' : 'success'}
        title={toggleTarget?.isActive ? `Ngừng hoạt động ${cfg.entity.toLowerCase()}?` : `Kích hoạt lại ${cfg.entity.toLowerCase()}?`}
        confirmLabel={toggleTarget?.isActive ? 'Ngừng hoạt động' : 'Kích hoạt lại'}>
        {toggleTarget && <><b className="text-ink">{toggleTarget[cfg.nameKey]}</b> — {toggleTarget.isActive ? cfg.inactiveText : cfg.activeText}.</>}
      </ConfirmDialog>
    </div>
  );
}

const SPECIALTY = {
  url: '/admin/specialties', entity: 'Chuyên khoa', nameKey: 'name',
  title: 'Chuyên khoa', subtitle: 'Danh mục chuyên khoa bệnh nhân chọn khi đặt lịch trên ứng dụng.',
  addLabel: 'Thêm chuyên khoa', searchPlaceholder: 'Tìm chuyên khoa…', searchKeys: ['name', 'description'],
  emptyDesc: 'Thêm chuyên khoa đầu tiên để bệnh nhân có thể đặt lịch.',
  activeText: 'Đang nhận đặt lịch', inactiveText: 'Ngừng nhận đặt lịch, ẩn khỏi ứng dụng bệnh nhân',
  newItem: { name: '', description: '', isActive: true },
  toForm: (r) => ({ name: r.name, description: r.description || '', isActive: r.isActive }),
  toBody: (d) => ({ name: d.name.trim(), description: d.description.trim() || null, isActive: !!d.isActive }),
  fields: [
    { key: 'name', label: 'Tên chuyên khoa', required: true, max: 100, placeholder: 'VD: Nội tổng quát' },
    { key: 'description', label: 'Mô tả', type: 'textarea', max: 300, placeholder: 'Mô tả ngắn hiển thị trên ứng dụng' },
  ],
  columns: [
    { key: 'name', label: 'Chuyên khoa', sortable: true, render: (r) => (
      <div><div className="font-semibold">{r.name}</div>{r.description && <div className="text-xs text-ink-2">{r.description}</div>}</div>
    ) },
    { key: 'activeDoctorCount', label: 'Bác sĩ', align: 'center', sortable: true, render: (r) => <Badge variant={r.activeDoctorCount ? 'blue' : 'yellow'}>{r.activeDoctorCount} bác sĩ</Badge> },
  ],
};

const DOCTOR = {
  url: '/admin/doctors', entity: 'Bác sĩ', nameKey: 'fullName',
  title: 'Bác sĩ', subtitle: 'Hồ sơ bác sĩ theo chuyên khoa. Tài khoản đăng nhập gắn ở mục Tài khoản nhân viên.',
  addLabel: 'Thêm bác sĩ', searchPlaceholder: 'Tìm tên, mã bác sĩ, chuyên khoa…', searchKeys: ['fullName', 'code', 'specialtyName'],
  emptyDesc: 'Thêm bác sĩ rồi xếp lịch trực.',
  activeText: 'Đang làm việc, được xếp lịch trực', inactiveText: 'Ngừng làm việc, không xếp lịch trực',
  newItem: { fullName: '', title: '', specialtyId: '', isActive: true },
  toForm: (r) => ({ fullName: r.fullName, title: r.title || '', specialtyId: r.specialtyId, isActive: r.isActive }),
  toBody: (d) => ({ fullName: d.fullName.trim(), title: String(d.title).trim() || null, specialtyId: Number(d.specialtyId), isActive: !!d.isActive }),
  fields: [
    { key: 'fullName', label: 'Họ và tên', required: true, max: 120, placeholder: 'VD: Nguyễn Văn An' },
    { key: 'title', label: 'Học hàm / học vị / chức danh', max: 60, placeholder: 'VD: ThS.BS, BSCKI, Trưởng khoa' },
    { key: 'specialtyId', label: 'Chuyên khoa', required: true, type: 'select', placeholder: 'Chọn chuyên khoa',
      options: ({ specialties = [] }) => specialties.map((s) => ({ value: String(s.id), label: s.name + (s.isActive ? '' : ' (ngừng)') })) },
  ],
  columns: [
    { key: 'fullName', label: 'Bác sĩ', sortable: true, render: (r) => (
      <div className="flex items-center gap-3">
        <Avatar name={r.fullName} size={34} />
        <div><div className="font-semibold">BS. {r.fullName}</div><div className="text-xs text-ink-2">{r.title || '—'}</div></div>
      </div>
    ) },
    { key: 'code', label: 'Mã', sortable: true, render: (r) => <span className="font-mono text-ink">{r.code}</span> },
    { key: 'specialtyName', label: 'Chuyên khoa', sortable: true },
    { key: 'phone', label: 'Tài khoản', render: (r) => (r.userId ? <span className="num text-sm">{fmtPhone(r.phone)}</span> : <Badge variant="yellow">Chưa có tài khoản</Badge>) },
  ],
};

const CLS = {
  url: '/admin/cls-services', entity: 'Dịch vụ', nameKey: 'name',
  title: 'Dịch vụ cận lâm sàng', subtitle: 'Danh mục xét nghiệm, chẩn đoán hình ảnh, thăm dò chức năng để bác sĩ chỉ định.',
  addLabel: 'Thêm dịch vụ', searchPlaceholder: 'Tìm tên, mã, nhóm…', searchKeys: ['name', 'code', 'group', 'place'],
  emptyDesc: 'Thêm dịch vụ để bác sĩ có thể chỉ định cận lâm sàng.',
  activeText: 'Đang cung cấp, bác sĩ chỉ định được', inactiveText: 'Tạm ngừng, ẩn khỏi danh mục chỉ định',
  newItem: { code: '', name: '', group: '', place: '', isActive: true },
  toForm: (r) => ({ code: r.code, name: r.name, group: r.group, place: r.place || '', isActive: r.isActive }),
  toBody: (d) => ({ code: d.code.trim().toUpperCase(), name: d.name.trim(), group: d.group.trim(), place: d.place.trim() || null, isActive: !!d.isActive }),
  fields: [
    { key: 'code', label: 'Mã dịch vụ', required: true, max: 10, placeholder: 'VD: XN01', mono: true },
    { key: 'name', label: 'Tên dịch vụ', required: true, max: 150, placeholder: 'VD: Xét nghiệm máu tổng quát' },
    { key: 'group', label: 'Nhóm', required: true, type: 'select', placeholder: 'Chọn nhóm',
      options: () => ['Xét nghiệm', 'Chẩn đoán hình ảnh', 'Thăm dò chức năng'].map((g) => ({ value: g, label: g })) },
    { key: 'place', label: 'Nơi thực hiện', max: 150, placeholder: 'VD: Phòng Xét nghiệm · Tầng 1', hint: 'Hiển thị cho bệnh nhân trên ứng dụng khi được chỉ định.' },
  ],
  columns: [
    { key: 'code', label: 'Mã', sortable: true, render: (r) => <span className="font-mono text-ink">{r.code}</span> },
    { key: 'name', label: 'Dịch vụ', sortable: true, render: (r) => <span className="font-semibold">{r.name}</span> },
    { key: 'group', label: 'Nhóm', sortable: true, render: (r) => <Badge variant="cyan">{r.group}</Badge> },
    { key: 'place', label: 'Nơi thực hiện', render: (r) => r.place || <span className="text-ink-3">—</span> },
  ],
};

export function SpecialtiesPage() {
  return <CrudPage cfg={SPECIALTY} />;
}

export function DoctorsPage() {
  const specialties = useLoad(() => api.get('/admin/specialties'));
  return <CrudPage cfg={DOCTOR} extra={{ specialties: specialties.data || [] }} />;
}

export function ClsServicesPage() {
  return <CrudPage cfg={CLS} />;
}
