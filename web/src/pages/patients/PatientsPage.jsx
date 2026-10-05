import { useEffect, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { Avatar, EmptyState, PageHeader, Tooltip, ErrorNotice, INPUT, Kbd, cn } from '../../ui/kit.jsx';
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
    { key: 'code', label: 'Mã BN', sortable: true, nowrap: true, width: 110,
      render: (r) => <span className="font-mono text-[13px]">{r.code}</span> },
    { key: 'fullName', label: 'Bệnh nhân', sortable: true, sortVal: (r) => r.fullName.split(' ').pop(),
      render: (r) => (
        <div className="flex items-center gap-3">
          <Avatar name={r.fullName} size={34} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-semibold">
              {r.fullName}
              {r.allergyNote && <Tooltip text={`Dị ứng: ${r.allergyNote}`}><Icon name="warning" size={15} className="text-danger" /></Tooltip>}
            </div>
            <div className="text-xs text-ink-2">{ageGender(r.age, r.gender) || '—'}</div>
          </div>
        </div>
      ) },
    { key: 'dateOfBirth', label: 'Ngày sinh', nowrap: true, sortable: true, render: (r) => (r.dateOfBirth ? fmtDate(r.dateOfBirth) : <span className="text-ink-3">—</span>) },
    { key: 'phone', label: 'Điện thoại', nowrap: true, render: (r) => <span className="num">{fmtPhone(r.phone)}</span> },
    { key: 'identityNumber', label: 'CCCD', nowrap: true, render: (r) => (r.identityNumber ? <span className="font-mono text-[13px]">{r.identityNumber}</span> : <span className="text-ink-3">—</span>) },
    { key: 'lastVisitDate', label: 'Khám gần nhất', nowrap: true, sortable: true,
      render: (r) => (r.lastVisitDate ? fmtDate(r.lastVisitDate) : <span className="text-ink-3">Chưa khám</span>) },
    { key: 'visitCount', label: 'Lượt khám', align: 'center', sortable: true, render: (r) => <span className="num">{r.visitCount}</span> },
    { key: 'act', label: '', align: 'right', render: () => <Icon name="chevronRight" size={18} className="text-ink-3" /> },
  ];

  return (
    <div>
      <PageHeader title="Bệnh nhân" subtitle="Tra cứu và cập nhật hồ sơ bệnh nhân. Bệnh nhân tự tạo tài khoản khi đặt lịch trên ứng dụng." />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xl">
          <Icon name="search" size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" />
          <input id="patient-search" type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm theo họ tên (có/không dấu), số điện thoại, mã BN hoặc CCCD…" aria-label="Tìm bệnh nhân"
            className={cn(INPUT, 'h-11 pl-10 pr-12 text-sm')} />
          <Kbd className="absolute right-3 top-1/2 -translate-y-1/2">/</Kbd>
        </div>
        <span className="text-[13px] text-ink-2">
          {list.loading ? 'Đang tìm…' : query ? <>Tìm thấy <b className="text-ink">{rows.length}</b> bệnh nhân</> : <>{rows.length} hồ sơ cập nhật gần đây</>}
        </span>
      </div>

      {list.error
        ? <ErrorNotice error={list.error} onRetry={list.reload} />
        : (
          <DataTable columns={columns} rows={rows} loading={list.loading && !list.data} onRowClick={(r) => setOpenId(r.id)}
            rowLabel={(r) => `Mở hồ sơ ${r.fullName}`}
            empty={<EmptyState compact title={query ? 'Không tìm thấy bệnh nhân' : 'Chưa có bệnh nhân'}
              desc={query ? 'Kiểm tra lại chính tả, thử tìm bằng số điện thoại hoặc mã BN.' : 'Hồ sơ được tạo khi bệnh nhân đăng ký trên ứng dụng.'} />} />
        )}

      <PatientDrawer patientId={openId} onClose={() => setOpenId(null)}
        onChanged={() => list.reload()}
        onOpenVisit={isDoctor ? (vid) => setVisitUrl(`/patients/${openId}/visits/${vid}`) : undefined} />
      <VisitDetailModal url={visitUrl} onClose={() => setVisitUrl(null)} />
    </div>
  );
}
