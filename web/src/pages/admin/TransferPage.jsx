import { useEffect, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { Alert, Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, PageHeader, Select, Skeleton, showToast, cn, ErrorNotice } from '../../ui/kit.jsx';
import { api, qs } from '../../lib/api.js';
import { useAction, useLoad } from '../../lib/hooks.js';
import { useQueueHub } from '../../lib/useQueueHub.js';
import { currentSessionGuess, fmtTime, queueNo, SESSION_LABEL, toDateOnly } from '../../lib/format.js';

export default function TransferPage() {
  const specialties = useLoad(() => api.get('/admin/specialties'));
  const [specId, setSpecId] = useState('');
  const [date, setDate] = useState(() => toDateOnly(new Date()));
  const [session, setSession] = useState(() => currentSessionGuess());
  const [leaveTarget, setLeaveTarget] = useState(null);
  const [transferTarget, setTransferTarget] = useState(null);
  const [undoTarget, setUndoTarget] = useState(null);
  const [busy, run] = useAction();

  useEffect(() => {
    if (!specId && specialties.data?.length) setSpecId(String(specialties.data.find((s) => s.isActive)?.id ?? specialties.data[0].id));
  }, [specialties.data, specId]);

  const queues = useLoad(() => (specId ? api.get(`/admin/queues${qs({ specialtyId: specId, date, session })}`) : Promise.resolve(null)), [specId, date, session]);
  useQueueHub({ QueueChanged: () => queues.reload() }, () => queues.reload());

  const docs = (queues.data || []).filter((d) => d.onDuty);
  const receivers = (from) => docs.filter((d) => d.doctorId !== from.doctorId && !d.isOnLeave);
  const totalWaiting = docs.reduce((s, d) => s + d.waiting.length, 0);

  const post = (url, body) => run('act', async () => { await api.post(url, body); return true; });

  async function markLeave() {
    const d = leaveTarget;
    setLeaveTarget(null);
    if (d.waiting.length) { setTransferTarget(d); return; }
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
      showToast({ type: 'warning', msg: `Đã đánh dấu BS. ${d.doctorName} nghỉ — ${d.waiting.length} lượt chờ chưa được chuyển.` });
      queues.reload();
    }
  }
  async function undo() {
    const d = undoTarget;
    setUndoTarget(null);
    if (await post(`/admin/doctors/${d.doctorId}/leave`, { date, session, onLeave: false })) { showToast({ type: 'info', msg: `BS. ${d.doctorName} trở lại nhận khám.` }); queues.reload(); }
  }

  const noReceiver = transferTarget && receivers(transferTarget).length === 0;

  return (
    <div>
      <PageHeader title="Chuyển hàng đợi" subtitle="Xử lý bác sĩ nghỉ đột xuất giữa buổi: đánh dấu nghỉ và phân lại các lượt đang chờ cho bác sĩ còn trực cùng chuyên khoa." />

      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-ink-2">Chuyên khoa</span>
            <Select value={specId} onChange={(e) => setSpecId(e.target.value)} options={(specialties.data || []).map((s) => ({ value: String(s.id), label: s.name }))} className="w-60" /></label>
          <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-ink-2">Ngày</span>
            <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-44" /></label>
          <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-ink-2">Buổi</span>
            <Select value={session} onChange={(e) => setSession(e.target.value)} options={['Morning', 'Afternoon'].map((s) => ({ value: s, label: SESSION_LABEL[s] }))} className="w-32" /></label>
          <div className="ml-auto text-[13px] text-ink-2">{docs.length} bác sĩ trực · <b className="text-ink">{totalWaiting}</b> lượt đang chờ</div>
        </div>
      </Card>

      <Alert tone="info" className="mb-4">
        Khi chuyển, các lượt khám được <b>trộn vào hàng đợi bác sĩ nhận theo giờ check-in gốc</b> — bệnh nhân đến sớm vẫn đứng trước. Bệnh nhân nhận thông báo về bác sĩ mới.
      </Alert>

      {queues.error && <ErrorNotice error={queues.error} onRetry={queues.reload} />}
      {!queues.error && queues.loading && <div className="grid grid-cols-1 gap-4 md:grid-cols-3"><Skeleton h={260} /><Skeleton h={260} /><Skeleton h={260} /></div>}
      {!queues.error && !queues.loading && docs.length === 0 && <EmptyState icon="users" title="Không có bác sĩ trực" desc="Chuyên khoa chưa có lịch trực trong buổi đã chọn." />}

      {!queues.error && !queues.loading && docs.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
          {docs.map((d) => (
            <Card key={d.doctorId} pad={false} className={cn('flex flex-col overflow-hidden', d.isOnLeave && 'border-[#f1c21b]')}>
              <div className={cn('border-b border-line px-4 py-3', d.isOnLeave ? 'bg-warning-tint' : 'bg-subtle')}>
                <div className="flex items-center gap-3">
                  <Avatar name={d.doctorName} size={36} />
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">BS. {d.doctorName}</div><div className="font-mono text-xs text-ink-2">{d.doctorCode}</div></div>
                  {d.isOnLeave ? <Badge variant="yellow" icon="warning">Nghỉ</Badge> : <Badge variant="green" dot>Đang khám</Badge>}
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                  {[['Chờ', d.waiting.length, 'text-primary'], ['Đang khám', d.examiningCount, 'text-accent'], ['Xong', d.doneCount, 'text-success']].map(([l, n, c]) => (
                    <div key={l} className="bg-white px-1 py-1"><div className={cn('num text-base font-semibold', c)}>{n}</div><div className="text-[11px] text-ink-2">{l}</div></div>
                  ))}
                </div>
              </div>
              <div className="scroll-thin max-h-72 min-h-[120px] flex-1 overflow-y-auto p-2.5">
                {d.waiting.length === 0
                  ? <p className="py-8 text-center text-sm text-ink-3">Không có lượt chờ</p>
                  : <ol className="space-y-1.5">
                    {d.waiting.map((v) => (
                      <li key={v.id} className="rounded-lg flex items-center gap-2.5 border border-line bg-subtle px-2.5 py-1.5">
                        <span className="num min-w-6 text-[13px] font-semibold text-primary">{queueNo(v.queueNumber)}</span>
                        <span className="min-w-0 flex-1 truncate text-xs font-medium">{v.patientName}</span>
                        <span className="num text-[11px] text-ink-3">{fmtTime(v.checkedInAt)}</span>
                      </li>
                    ))}
                  </ol>}
              </div>
              <div className="flex flex-col gap-1.5 border-t border-line p-2.5">
                {d.isOnLeave ? (
                  <>
                    {d.waiting.length > 0 && <Button size="sm" full icon="pulse" disabled={!!busy} onClick={() => setTransferTarget(d)}>Chuyển {d.waiting.length} lượt chờ</Button>}
                    <Button size="sm" variant="secondary" full disabled={!!busy} onClick={() => setUndoTarget(d)}>Trở lại nhận khám</Button>
                  </>
                ) : (
                  <Button size="sm" variant="warningOutline" full icon="warning" disabled={!!busy} onClick={() => setLeaveTarget(d)}>Đánh dấu nghỉ đột xuất</Button>
                )}
              </div>
            </Card>
          ))}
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
        subtitle={transferTarget ? `${transferTarget.waiting.length} lượt đang chờ của BS. ${transferTarget.doctorName}` : ''}
        footer={noReceiver
          ? <><Button variant="secondary" onClick={() => setTransferTarget(null)}>Đóng</Button>{!transferTarget?.isOnLeave && <Button onClick={() => leaveOnly(transferTarget)}>Vẫn đánh dấu nghỉ</Button>}</>
          : <><Button variant="secondary" onClick={() => (transferTarget?.isOnLeave ? setTransferTarget(null) : leaveOnly(transferTarget))}>{transferTarget?.isOnLeave ? 'Hủy bỏ' : 'Chỉ đánh dấu nghỉ'}</Button>
            <Button icon="check" loading={busy === 'transfer'} onClick={doTransfer}>Nghỉ và chuyển hàng đợi</Button></>}>
        {transferTarget && (noReceiver ? (
          <Alert tone="danger">Không còn bác sĩ nào cùng chuyên khoa đang trực buổi này. Hệ thống <b>không tự chuyển</b> — phòng khám cần xử lý trực tiếp với bệnh nhân.</Alert>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-ink-2">Các lượt sẽ được chia cho: {receivers(transferTarget).map((r) => <b key={r.doctorId} className="text-ink">BS. {r.doctorName}</b>).reduce((a, b) => [a, ', ', b])}.</p>
            <ol className="scroll-thin max-h-64 divide-y divide-line overflow-y-auto border border-line">
              {transferTarget.waiting.map((v) => (
                <li key={v.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="num min-w-6 font-semibold text-primary">{queueNo(v.queueNumber)}</span>
                  <span className="flex-1">{v.patientName}</span>
                  <span className="num text-xs text-ink-2">{fmtTime(v.checkedInAt)}</span>
                </li>
              ))}
            </ol>
            <p className="flex gap-2 text-xs text-ink-2"><Icon name="info" size={14} className="mt-0.5 shrink-0" />Số thứ tự của bệnh nhân không đổi; thời điểm check-in gốc được giữ để xếp thứ tự.</p>
          </div>
        ))}
      </Modal>
    </div>
  );
}
