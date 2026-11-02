import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Code, DotText, Drawer, EmptyState, IconButton, PageHeader, Skeleton, showToast, ErrorNotice } from '../../ui/kit.jsx';
import { DataTable } from '../../ui/DataTable.jsx';
import { api } from '../../lib/api.js';
import { toastError, useLoad } from '../../lib/hooks.js';
import { fmtDate, fmtTime, parseLocal, queueNo } from '../../lib/format.js';
import { serverNow } from '../../lib/serverClock.js';
import { FileLink } from '../../components/visit.jsx';
import { UploadZone, uploadFiles } from './cls.jsx';

const hoursLeft = (deadline) => Math.max(0, (parseLocal(deadline) - serverNow()) / 3_600_000);
function leftText(deadline) {
  const h = hoursLeft(deadline);
  if (h >= 24) return `${Math.floor(h / 24)} ngày`;
  if (h >= 1) return `${Math.floor(h)} giờ`;
  return 'dưới 1 giờ';
}
/** Màu hạn đính kèm: ≤ 2 ngày đỏ, ≤ 4 ngày vàng. */
function deadlineTone(hours) {
  if (hours <= 48) return 'text-danger font-semibold';
  return hours <= 96 ? 'text-warning font-semibold' : 'text-ink-2';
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
    <Drawer open={!!row} onClose={onClose} width={520} title="Bổ sung kết quả cận lâm sàng"
      subtitle={row ? `Số ${queueNo(row.queueNumber)} · ${row.patientName} · khám ${fmtDate(row.date)}` : ''}
      footer={<Button variant="secondary" onClick={onClose}>Đóng</Button>}>
      {row && (
        <div className="space-y-4 p-5">
          <div className="text-[13px] text-ink-2">
            Còn <b className={deadlineTone(hoursLeft(row.attachDeadline))}>{leftText(row.attachDeadline)}</b> để bổ sung (đến <span className="num">{fmtTime(row.attachDeadline)} {fmtDate(row.attachDeadline)}</span>). Kết luận đã chốt, không chỉnh sửa được.
          </div>
          {!d && !detail.error && <Skeleton h={90} />}
          {detail.error && <ErrorNotice error={detail.error} />}
          {d && (
            <>
              {d.exam?.conclusion && (
                <div><div className="text-[12.5px] font-medium text-ink-2">Kết luận</div><div className="mt-0.5 text-[13.5px]">{d.exam.conclusion}</div></div>
              )}
              {d.clsOrders.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[12.5px] font-medium text-ink-2">Dịch vụ đã chỉ định{d.clsSlipNo && <> · phiếu <Code>{d.clsSlipNo}</Code></>}</div>
                  <DataTable minWidth={0} rows={d.clsOrders} columns={[
                    { key: 'code', label: 'Mã', width: 64, render: (o) => <Code>{o.code}</Code> },
                    { key: 'name', label: 'Dịch vụ', wrap: true },
                  ]} />
                </div>
              )}
              <div>
                <div className="mb-1.5 text-[12.5px] font-medium text-ink-2">File kết quả ({d.clsFiles.length})</div>
                {d.clsFiles.length > 0 && <div className="mb-3 space-y-2">{d.clsFiles.map((f) => <FileLink key={f.id} f={f} onRemove={d.canAttachFiles && <IconButton icon="trash" tip="Xóa file" danger size={30} onClick={() => remove(f)} />} />)}</div>}
                {d.canAttachFiles ? <UploadZone onFiles={addFiles} uploading={uploading} /> : <Alert tone="danger">Đã hết hạn đính kèm bổ sung.</Alert>}
              </div>
            </>
          )}
        </div>
      )}
    </Drawer>
  );
}

export default function AttachPage() {
  const navigate = useNavigate();
  const rows = useLoad(() => api.get('/doctor/visits/attachable'));
  const [target, setTarget] = useState(null);
  const data = rows.data || [];
  const missing = data.filter((r) => r.clsOrderCount > 0 && r.clsFileCount === 0).length;

  const columns = [
    { key: 'queueNumber', label: 'STT', width: 56, render: (r) => <span className="num font-bold">{queueNo(r.queueNumber)}</span> },
    { key: 'patientName', label: 'Bệnh nhân', width: 200, sortable: true, render: (r) => <span className="font-medium">{r.patientName}</span> },
    { key: 'conclusion', label: 'Kết luận', wrap: true, render: (r) => <span className="text-[13px] text-ink-2">{r.conclusion || r.diagnosis || '—'}</span> },
    { key: 'completedAt', label: 'Hoàn tất', width: 130, sortable: true, render: (r) => <span className="num">{fmtTime(r.completedAt)} {fmtDate(r.completedAt)}</span> },
    { key: 'clsOrderCount', label: 'Chỉ định', width: 80, align: 'right', render: (r) => (r.clsOrderCount ? <span className="num">{r.clsOrderCount}</span> : <span className="text-ink-3">—</span>) },
    { key: 'clsFileCount', label: 'File KQ', width: 110, sortable: true, render: (r) => (r.clsFileCount
      ? <DotText tone="green">{r.clsFileCount} file</DotText>
      : r.clsOrderCount ? <DotText tone="yellow">Chưa có</DotText> : <span className="text-ink-3">—</span>) },
    { key: 'attachDeadline', label: 'Còn hạn', width: 90, sortable: true, render: (r) => <span className={deadlineTone(hoursLeft(r.attachDeadline))}>{leftText(r.attachDeadline)}</span> },
    { key: 'act', label: '', align: 'right', width: 150, render: (r) => (
      <span className="inline-flex gap-3" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant="link" onClick={() => navigate(`/doctor/visits/${r.id}`)}>Xem phiếu</Button>
        <Button size="sm" variant="link" onClick={() => setTarget(r)}>Đính kèm</Button>
      </span>
    ) },
  ];

  return (
    <div>
      <PageHeader title="Bổ sung kết quả cận lâm sàng" meta="Lượt đã hoàn tất còn trong thời hạn đính kèm" />
      {missing > 0 && <div className="mb-3 rounded-md border border-warning/25 bg-warning-tint px-3 py-2 text-[13px]"><b className="font-semibold text-warning">{missing} lượt khám</b> có chỉ định CLS nhưng chưa đính kèm file kết quả.</div>}
      {rows.error
        ? <ErrorNotice error={rows.error} onRetry={rows.reload} />
        : <DataTable columns={columns} rows={data} loading={rows.loading} onRowClick={setTarget} rowLabel={(r) => `Đính kèm cho ${r.patientName}`} selected={target?.id}
          empty={<EmptyState title="Không có lượt khám cần bổ sung" desc="các lượt hoàn tất trong thời hạn đính kèm sẽ hiện ở đây." />} />}
      <AttachModal row={target} onClose={() => setTarget(null)} onChanged={rows.reload} />
    </div>
  );
}
