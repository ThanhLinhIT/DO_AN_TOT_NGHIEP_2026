import { useEffect, useState } from 'react';

import { Alert, Button, Code, ConfirmDialog, DotText, EmptyState, Input, Modal, PageHeader, Select, Skeleton, showToast, ErrorNotice } from '../../ui/kit.jsx';
import { DataTable } from '../../ui/DataTable.jsx';
import { api, qs } from '../../lib/api.js';
import { useAction, useLoad } from '../../lib/hooks.js';
import { useQueueHub } from '../../lib/useQueueHub.js';
import { currentSessionGuess, fmtTime, queueNo, SESSION_LABEL, toDateOnly } from '../../lib/format.js';
import { serverNow } from '../../lib/serverClock.js';

export default function TransferPage() {
  const specialties = useLoad(() => api.get('/admin/specialties'));
  const [specId, setSpecId] = useState('');
  const [date, setDate] = useState(() => toDateOnly(serverNow()));
  const [session, setSession] = useState(() => currentSessionGuess());
  const [leaveTarget, setLeaveTarget] = useState(null);
  const [transferTarget, setTransferTarget] = useState(null);
  const [undoTarget, setUndoTarget] = useState(null);
  const [selId, setSelId] = useState(null);
  const [busy, run] = useAction();

  useEffect(() => {
    if (!specId && specialties.data?.length) setSpecId(String(specialties.data.find((s) => s.isActive)?.id ?? specialties.data[0].id));
  }, [specialties.data, specId]);

  const queues = useLoad(() => (specId ? api.get(`/admin/queues${qs({ specialtyId: specId, date, session })}`) : Promise.resolve(null)), [specId, date, session]);
  useQueueHub({ QueueChanged: () => queues.reload() }, () => queues.reload());

  const docs = (queues.data || []).filter((d) => d.onDuty);
  const receivers = (from) => docs.filter((d) => d.doctorId !== from.doctorId && !d.isOnLeave);
  const totalWaiting = docs.reduce((s, d) => s + d.waiting.length, 0);
  // Lượt được chuyển khi bác sĩ nghỉ: đang chờ + đang làm cận lâm sàng
  const movable = (d) => d.waiting.length + d.clsCount;

  const post = (url, body) => run('act', async () => { await api.post(url, body); return true; });

  async function markLeave() {
    const d = leaveTarget;
    setLeaveTarget(null);
    if (movable(d)) { setTransferTarget(d); return; }
    if (await post(`/admin/doctors/${d.doctorId}/leave`, { date, session, onLeave: true })) {
      showToast({ type: 'warning', msg: `Đã đánh dấu BS. ${d.doctorName} nghỉ — không có lượt chờ cần chuyển.` });
      queues.reload();
    }
  }
  async function doTransfer() {
    const from = transferTarget;
    const res = await run('transfer', () => api.post(`/admin/doctors/${from.doctorId}/transfer-queue`, { date, session }), { errorTitle: 'Không chuyển được hàng đợi' });
    setTransferTarget(null);
    if (res) { showToast({ type: 'success', title: 'Đã chuyển hàng đợi', msg: `${res.moved} lượt khám được phân lại, giữ thứ tự theo giờ check-in.` }); queues.reload(); }
  }
  async function leaveOnly(d) {
    setTransferTarget(null);
    if (await post(`/admin/doctors/${d.doctorId}/leave`, { date, session, onLeave: true })) {
      showToast({ type: 'warning', msg: `Đã đánh dấu BS. ${d.doctorName} nghỉ — ${movable(d)} lượt chưa được chuyển.` });
      queues.reload();
    }
  }
  async function undo() {
    const d = undoTarget;
    setUndoTarget(null);
    if (await post(`/admin/doctors/${d.doctorId}/leave`, { date, session, onLeave: false })) { showToast({ type: 'info', msg: `BS. ${d.doctorName} trở lại nhận khám.` }); queues.reload(); }
  }

  const noReceiver = transferTarget && receivers(transferTarget).length === 0;
  const sel = docs.find((d) => d.doctorId === selId) || docs[0];

  const docCols = [
    { key: 'doctorCode', label: 'Mã', width: 64, render: (d) => <Code strong>{d.doctorCode}</Code> },
    { key: 'doctorName', label: 'Bác sĩ', render: (d) => <span className="font-medium">BS. {d.doctorName}</span> },
    { key: 'st', label: 'Trạng thái', width: 110, render: (d) => (d.isOnLeave ? <DotText tone="yellow">Nghỉ</DotText> : <DotText tone="green">Đang khám</DotText>) },
    { key: 'w', label: 'Chờ', width: 56, align: 'right', render: (d) => <span className="num font-semibold">{d.waiting.length}</span> },
    { key: 'e', label: 'Đang khám', width: 84, align: 'right', render: (d) => <span className="num">{d.examiningCount}</span> },
    { key: 'c', label: 'Làm CLS', width: 72, align: 'right', render: (d) => <span className="num">{d.clsCount}</span> },
    { key: 'x', label: 'Xong', width: 56, align: 'right', render: (d) => <span className="num">{d.doneCount}</span> },
    { key: 'act', label: '', width: 170, align: 'right', render: (d) => (
      <span className="inline-flex gap-3" onClick={(e) => e.stopPropagation()}>
        {d.isOnLeave ? (
          <>
            {movable(d) > 0 && <Button size="sm" variant="link" disabled={!!busy} onClick={() => setTransferTarget(d)}>Chuyển {movable(d)} lượt</Button>}
            <Button size="sm" variant="link" disabled={!!busy} onClick={() => setUndoTarget(d)}>Trở lại nhận khám</Button>
          </>
        ) : <Button size="sm" variant="dangerLink" disabled={!!busy} onClick={() => setLeaveTarget(d)}>Đánh dấu nghỉ…</Button>}
      </span>
    ) },
  ];
  const waitCols = [
    { key: 'queueNumber', label: 'STT', width: 56, render: (v) => <span className="num font-bold">{queueNo(v.queueNumber)}</span> },
    { key: 'patientName', label: 'Bệnh nhân', render: (v) => <span className="font-medium">{v.patientName}</span> },
    { key: 'checkedInAt', label: 'Check-in', width: 80, render: (v) => <span className="num">{fmtTime(v.checkedInAt)}</span> },
  ];

  return (
    <div>
      <PageHeader crumb="Vận hành" title="Chuyển hàng đợi" meta={`${docs.length} bác sĩ trực · ${totalWaiting} lượt đang chờ`}
        actions={<>
          <Select value={specId} onChange={(e) => setSpecId(e.target.value)} aria-label="Chuyên khoa" options={(specialties.data || []).map((s) => ({ value: String(s.id), label: s.name }))} className="w-52" />
          <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Ngày" className="w-40" />
          <Select value={session} onChange={(e) => setSession(e.target.value)} aria-label="Buổi" options={['Morning', 'Afternoon'].map((s) => ({ value: s, label: `Buổi ${SESSION_LABEL[s].toLowerCase()}` }))} className="w-32" />
        </>} />

      {queues.error && <ErrorNotice error={queues.error} onRetry={queues.reload} />}
      {!queues.error && queues.loading && <Skeleton h={300} />}
      {!queues.error && !queues.loading && docs.length === 0 && <div className="rounded-md border border-line bg-white"><EmptyState title="Không có bác sĩ trực" desc="chuyên khoa chưa có lịch trực trong buổi đã chọn." /></div>}

      {!queues.error && !queues.loading && docs.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section className="rounded-md border border-line bg-white">
            <div className="flex h-10 items-center border-b border-line px-3.5"><h3 className="text-[13.5px]">Bác sĩ trực buổi này</h3></div>
            <DataTable bare minWidth={600} columns={docCols} rows={docs} rowKey={(d) => d.doctorId} selected={sel?.doctorId}
              onRowClick={(d) => setSelId(d.doctorId)} rowClassName={(d) => d.isOnLeave && 'bg-warning-tint/50'} />
            <div className="border-t border-line px-3 py-1.5 text-xs text-ink-3">
              Khi chuyển, các lượt được trộn vào hàng đợi bác sĩ nhận theo giờ check-in gốc — bệnh nhân đến sớm vẫn đứng trước. Bệnh nhân giữ nguyên số thứ tự và được thông báo. Người đang làm cận lâm sàng cũng chuyển theo, có kết quả thì khám lần 2 với bác sĩ nhận.
            </div>
          </section>
          <section className="rounded-md border border-line bg-white">
            <div className="flex h-10 items-center gap-2 border-b border-line px-3.5">
              <h3 className="min-w-0 flex-1 truncate text-[13.5px]">Hàng đợi · BS. {sel.doctorName}</h3>
              <span className="text-xs text-ink-3">({sel.waiting.length} chờ)</span>
            </div>
            <DataTable bare minWidth={0} maxHeight={420} columns={waitCols} rows={sel.waiting}
              empty={<EmptyState compact title="Không có lượt chờ" />} />
          </section>
        </div>
      )}

      <ConfirmDialog open={!!leaveTarget} onClose={() => setLeaveTarget(null)} onConfirm={markLeave} tone="warning" title="Đánh dấu bác sĩ nghỉ?"
        subtitle="Áp dụng cho phần còn lại của buổi" confirmLabel="Xác nhận nghỉ">
        {leaveTarget && <><b className="text-ink">BS. {leaveTarget.doctorName}</b> sẽ không nhận thêm bệnh nhân trong buổi này.
          {leaveTarget.waiting.length > 0 && <> Bước tiếp theo, bạn chọn cách xử lý <b className="text-ink">{leaveTarget.waiting.length} lượt đang chờ</b>.</>}</>}
      </ConfirmDialog>

      <ConfirmDialog open={!!undoTarget} onClose={() => setUndoTarget(null)} onConfirm={undo} tone="primary" title="Bác sĩ trở lại nhận khám?" confirmLabel="Xác nhận">
        {undoTarget && <><b className="text-ink">BS. {undoTarget.doctorName}</b> sẽ được phân bệnh nhân mới khi check-in. Các lượt đã chuyển đi không tự quay lại.</>}
      </ConfirmDialog>

      <Modal open={!!transferTarget} onClose={() => setTransferTarget(null)} width={500}
        title={noReceiver ? 'Không thể tự chuyển' : 'Chuyển hàng đợi?'}
        subtitle={transferTarget ? `${transferTarget.waiting.length} lượt đang chờ${transferTarget.clsCount ? `, ${transferTarget.clsCount} lượt đang làm CLS` : ''} của BS. ${transferTarget.doctorName}` : ''}
        footer={noReceiver
          ? <><Button variant="secondary" onClick={() => setTransferTarget(null)}>Đóng</Button>{!transferTarget?.isOnLeave && <Button onClick={() => leaveOnly(transferTarget)}>Vẫn đánh dấu nghỉ</Button>}</>
          : <><Button variant="secondary" onClick={() => (transferTarget?.isOnLeave ? setTransferTarget(null) : leaveOnly(transferTarget))}>{transferTarget?.isOnLeave ? 'Hủy bỏ' : 'Chỉ đánh dấu nghỉ'}</Button>
            <Button icon="check" loading={busy === 'transfer'} onClick={doTransfer}>Nghỉ và chuyển hàng đợi</Button></>}>
        {transferTarget && (noReceiver ? (
          <Alert tone="danger">Không còn bác sĩ nào cùng chuyên khoa đang trực buổi này. Hệ thống <b>không tự chuyển</b> — phòng khám cần xử lý trực tiếp với bệnh nhân.</Alert>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-ink-2">Các lượt sẽ được chia cho: {receivers(transferTarget).map((r) => <b key={r.doctorId} className="text-ink">BS. {r.doctorName}</b>).reduce((a, b) => [a, ', ', b])}.</p>
            <DataTable minWidth={0} maxHeight={260} columns={waitCols} rows={transferTarget.waiting} />
            <p className="text-xs text-ink-3">Bệnh nhân giữ nguyên số đặt lịch và mốc ưu tiên, nên tự xếp đúng chỗ trong hàng đợi bác sĩ nhận. Bệnh nhân nhận thông báo về bác sĩ mới.</p>
          </div>
        ))}
      </Modal>
    </div>
  );
}
