import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Avatar, Badge, Button, EmptyState, IconButton, Modal, PageHeader, Skeleton, showToast, ErrorNotice } from '../../ui/kit.jsx';
import { DataTable } from '../../ui/DataTable.jsx';
import { api } from '../../lib/api.js';
import { toastError, useLoad } from '../../lib/hooks.js';
import { fmtDate, fmtTime, parseLocal, queueNo } from '../../lib/format.js';
import { FileLink } from '../../components/visit.jsx';
import { UploadZone, uploadFiles } from './cls.jsx';

const hoursLeft = (deadline) => Math.max(0, (parseLocal(deadline) - new Date()) / 3_600_000);
function leftText(deadline) {
  const h = hoursLeft(deadline);
  if (h >= 24) return `${Math.floor(h / 24)} ngày`;
  if (h >= 1) return `${Math.floor(h)} giờ`;
  return 'dưới 1 giờ';
}
/** Màu nhãn hạn đính kèm: ≤ 2 ngày đỏ, ≤ 4 ngày vàng. */
function deadlineVariant(hours) {
  if (hours <= 48) return 'red';
  return hours <= 96 ? 'yellow' : 'gray';
}

/** Đính kèm bổ sung cho một lượt đã hoàn tất (trong thời hạn cấu hình). */
function AttachModal({ row, onClose, onChanged }) {
  const detail = useLoad(() => (row ? api.get(`/doctor/visits/${row.id}`) : Promise.resolve(null)), [row?.id]);
  const [uploading, setUploading] = useState(false);
  const d = detail.data;

  async function addFiles(list) {
    setUploading(true);
    const saved = await uploadFiles(row.id, list);
    setUploading(false);
    if (saved.length) {
      showToast({ type: 'success', msg: `Đã đính kèm ${saved.length} file — bệnh nhân nhận thông báo.` });
      detail.reload();
      onChanged();
    }
  }
  async function remove(f) {
    try {
      await api.del(`/doctor/files/${f.id}`);
      detail.reload();
      onChanged();
    } catch (e) { toastError(e, 'Không xóa được file'); }
  }

  return (
    <Modal open={!!row} onClose={onClose} width={560} title="Bổ sung kết quả cận lâm sàng"
      subtitle={row ? `Số ${queueNo(row.queueNumber)} · ${row.patientName} · khám ${fmtDate(row.date)}` : ''}
      footer={<Button variant="secondary" onClick={onClose}>Đóng</Button>}>
      {row && (
        <div className="space-y-4">
          <Alert tone="warning" icon="clock">
            Còn <b>{leftText(row.attachDeadline)}</b> để bổ sung (đến {fmtTime(row.attachDeadline)} {fmtDate(row.attachDeadline)}). Kết luận đã chốt, không chỉnh sửa được.
          </Alert>
          {!d && !detail.error && <Skeleton h={90} />}
          {detail.error && <ErrorNotice error={detail.error} />}
          {d && (
            <>
              {d.exam?.conclusion && (
                <div><div className="text-xs text-ink-2">Kết luận</div><div className="mt-0.5 text-sm font-medium">{d.exam.conclusion}</div></div>
              )}
              {d.clsOrders.length > 0 && (
                <div>
                  <div className="mb-1.5 text-xs text-ink-2">Dịch vụ đã chỉ định{d.clsSlipNo && ` · phiếu ${d.clsSlipNo}`}</div>
                  <div className="flex flex-wrap gap-1.5">{d.clsOrders.map((o) => <Badge key={o.id} variant="orange">{o.code} · {o.name}</Badge>)}</div>
                </div>
              )}
              <div>
                <div className="mb-1.5 text-xs text-ink-2">File kết quả ({d.clsFiles.length})</div>
                {d.clsFiles.length > 0 && <div className="mb-3 space-y-2">{d.clsFiles.map((f) => <FileLink key={f.id} f={f} onRemove={d.canAttachFiles && <IconButton icon="trash" tip="Xóa file" danger size={30} onClick={() => remove(f)} />} />)}</div>}
                {d.canAttachFiles ? <UploadZone onFiles={addFiles} uploading={uploading} /> : <Alert tone="danger">Đã hết hạn đính kèm bổ sung.</Alert>}
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

export default function AttachPage() {
  const navigate = useNavigate();
  const rows = useLoad(() => api.get('/doctor/visits/attachable'));
  const [target, setTarget] = useState(null);
  const data = rows.data || [];
  const missing = data.filter((r) => r.clsOrderCount > 0 && r.clsFileCount === 0).length;

  const columns = [
    { key: 'queueNumber', label: 'Số', width: 64, render: (r) => <span className="num font-semibold text-primary">{queueNo(r.queueNumber)}</span> },
    { key: 'patientName', label: 'Bệnh nhân', sortable: true, render: (r) => (
      <div className="flex items-center gap-3">
        <Avatar name={r.patientName} size={32} />
        <div className="min-w-0"><div className="font-semibold">{r.patientName}</div><div className="truncate text-xs text-ink-2">{r.conclusion || r.diagnosis || '—'}</div></div>
      </div>
    ) },
    { key: 'completedAt', label: 'Hoàn tất', nowrap: true, sortable: true, render: (r) => <div><div>{fmtDate(r.completedAt)}</div><div className="text-xs text-ink-2">{fmtTime(r.completedAt)}</div></div> },
    { key: 'clsOrderCount', label: 'Chỉ định', align: 'center', render: (r) => (r.clsOrderCount ? <Badge variant="orange">{r.clsOrderCount} dịch vụ</Badge> : <span className="text-ink-3">—</span>) },
    { key: 'clsFileCount', label: 'File kết quả', align: 'center', sortable: true, render: (r) => (r.clsFileCount
      ? <Badge variant="green" icon="check">{r.clsFileCount} file</Badge>
      : r.clsOrderCount ? <Badge variant="yellow" icon="warning">Chưa có</Badge> : <span className="text-ink-3">—</span>) },
    { key: 'attachDeadline', label: 'Còn hạn', nowrap: true, sortable: true, render: (r) => {
      return <Badge variant={deadlineVariant(hoursLeft(r.attachDeadline))}>{leftText(r.attachDeadline)}</Badge>;
    } },
    { key: 'act', label: '', align: 'right', nowrap: true, render: (r) => (
      <div className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
        <IconButton icon="eye" tip="Xem phiếu khám" onClick={() => navigate(`/doctor/visits/${r.id}`)} />
        <Button size="sm" variant="outline" icon="upload" onClick={() => setTarget(r)}>Đính kèm</Button>
      </div>
    ) },
  ];

  return (
    <div>
      <PageHeader title="Bổ sung kết quả cận lâm sàng" subtitle="Các lượt khám đã hoàn tất còn trong thời hạn đính kèm — dùng khi kết quả xét nghiệm/chẩn đoán hình ảnh về trễ." />
      {missing > 0 && <Alert tone="warning" className="mb-4">Có <b>{missing}</b> lượt khám có chỉ định CLS nhưng chưa đính kèm file kết quả.</Alert>}
      {rows.error
        ? <ErrorNotice error={rows.error} onRetry={rows.reload} />
        : <DataTable columns={columns} rows={data} loading={rows.loading} onRowClick={setTarget} rowLabel={(r) => `Đính kèm cho ${r.patientName}`}
          empty={<EmptyState compact icon="cls" title="Không có lượt khám cần bổ sung" desc="Các lượt hoàn tất trong thời hạn đính kèm sẽ hiện ở đây." />} />}
      <AttachModal row={target} onClose={() => setTarget(null)} onChanged={rows.reload} />
    </div>
  );
}
