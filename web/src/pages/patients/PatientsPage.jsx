import { useEffect, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { AllergyTag, Code, EmptyState, PageHeader, ErrorNotice, INPUT, Kbd, cn } from '../../ui/kit.jsx';
import { DataTable } from '../../ui/DataTable.jsx';
import { api, qs } from '../../lib/api.js';
import { useHotkey, useLoad } from '../../lib/hooks.js';
import { useAuth } from '../../lib/auth.jsx';
import { ageGender, fmtDate, fmtPhone } from '../../lib/format.js';
import { PatientDrawer } from '../../components/patient.jsx';
import { VisitDetailModal } from '../../components/visit.jsx';

/** Giá trị chỉ cập nhật sau khi người dùng ngừng gõ `ms` mili-giây. */
function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function PatientsPage() {
  const { user } = useAuth();
  const isDoctor = user.role === 'Doctor';
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim());
  const list = useLoad(() => api.get(`/patients${qs({ q: query, take: 50 })}`), [query]);
  const [openId, setOpenId] = useState(null);
  const [visitUrl, setVisitUrl] = useState(null);

  useHotkey('/', () => document.getElementById('patient-search')?.focus());

  const rows = list.data || [];
  const columns = [
    { key: 'code', label: 'Mã BN', sortable: true, width: 110, render: (r) => <Code strong>{r.code}</Code> },
    { key: 'fullName', label: 'Họ tên', sortable: true, sortVal: (r) => r.fullName.split(' ').pop(),
      render: (r) => <span className="inline-flex items-center gap-2"><span className="font-medium">{r.fullName}</span><AllergyTag note={r.allergyNote} /></span> },
    { key: 'ag', label: 'Tuổi · Giới', width: 110, render: (r) => <span className="text-ink-2">{ageGender(r.age, r.gender) || '—'}</span> },
    { key: 'dateOfBirth', label: 'Ngày sinh', width: 100, sortable: true, render: (r) => (r.dateOfBirth ? <span className="num">{fmtDate(r.dateOfBirth)}</span> : <span className="text-ink-3">—</span>) },
    { key: 'phone', label: 'Điện thoại', width: 124, render: (r) => <span className="num">{fmtPhone(r.phone)}</span> },
    { key: 'identityNumber', label: 'CCCD', width: 130, render: (r) => (r.identityNumber ? <Code>{r.identityNumber}</Code> : <span className="text-ink-3">—</span>) },
    { key: 'lastVisitDate', label: 'Khám gần nhất', width: 120, sortable: true,
      render: (r) => (r.lastVisitDate ? <span className="num">{fmtDate(r.lastVisitDate)}</span> : <span className="text-ink-3">Chưa khám</span>) },
    { key: 'visitCount', label: 'Lượt khám', width: 84, align: 'right', sortable: true, render: (r) => <span className="num">{r.visitCount}</span> },
  ];

  return (
    <div>
      <PageHeader title="Bệnh nhân" meta={list.loading ? 'Đang tìm…' : query ? `Tìm thấy ${rows.length} bệnh nhân` : `${rows.length} hồ sơ cập nhật gần đây`}
        actions={
          <div className="relative w-[420px] max-w-full">
            <Icon name="search" size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
            <input id="patient-search" type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Họ tên (có/không dấu), SĐT, mã BN hoặc CCCD" aria-label="Tìm bệnh nhân"
              className={cn(INPUT, 'h-[34px] pl-8 pr-9 text-[13.5px]')} />
            <Kbd className="absolute right-2 top-1/2 -translate-y-1/2">/</Kbd>
          </div>
        } />

      {list.error
        ? <ErrorNotice error={list.error} onRetry={list.reload} />
        : (
          <DataTable columns={columns} rows={rows} loading={list.loading && !list.data} onRowClick={(r) => setOpenId(r.id)}
            rowLabel={(r) => `Mở hồ sơ ${r.fullName}`} selected={openId}
            empty={<EmptyState title={query ? 'Không tìm thấy bệnh nhân' : 'Chưa có bệnh nhân'}
              desc={query ? 'kiểm tra lại chính tả, thử tìm bằng số điện thoại hoặc mã BN.' : 'hồ sơ được tạo khi bệnh nhân đăng ký trên ứng dụng.'} />} />
        )}

      <PatientDrawer patientId={openId} onClose={() => setOpenId(null)}
        onChanged={() => list.reload()}
        onOpenVisit={isDoctor ? (vid) => setVisitUrl(`/patients/${openId}/visits/${vid}`) : undefined} />
      <VisitDetailModal url={visitUrl} onClose={() => setVisitUrl(null)} />
    </div>
  );
}
