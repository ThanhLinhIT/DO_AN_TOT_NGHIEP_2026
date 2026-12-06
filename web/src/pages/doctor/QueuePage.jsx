import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AllergyTag, Button, CounterTag, DotText, LateTag, Code, ConfirmDialog, EmptyState, ErrorNotice, PageHeader, PriorityTag, Skeleton, StatusBadge, Tabs, showToast, cn } from '../../ui/kit.jsx';
import { DataTable } from '../../ui/DataTable.jsx';
import { api } from '../../lib/api.js';
import { useAction, useHotkey, useLoad, useNow } from '../../lib/hooks.js';
import { useQueueHub } from '../../lib/useQueueHub.js';
import { ageGender, fmtDate, fmtTime, minutesSince, parseLocal, queueNo, SESSION_LABEL, SESSION_TIME } from '../../lib/format.js';
import { CLSSlipModal } from './cls.jsx';

const who = (v) => ageGender(v.patientAge, v.patientGender);

/** Thanh "đang phục vụ": người đang khám / đã gọi, thao tác tương ứng và nút gọi số tiếp theo. */
function ServingBar({ examining, called, next, peersWaiting = 0, absentLimit, canCall, busy, onCall, onOpen, onArrived, onAbsent, onRecall, onLeave }) {
  const v = examining || called;
  const tone = examining
    ? ['bg-[#f1f9fb] shadow-[inset_3px_0_0_var(--color-accent)]', 'text-accent', 'ĐANG KHÁM']
    : called ? ['bg-warning-tint shadow-[inset_3px_0_0_var(--color-warning)]', 'text-warning', 'ĐÃ GỌI · CHỜ VÀO PHÒNG'] : ['bg-white', 'text-ink-3', ''];
  const why = examining ? `Hoàn tất hoặc chuyển chờ KQ CLS cho số ${queueNo(examining.queueNumber)} trước khi gọi người tiếp theo`
    : called ? 'Xác nhận có mặt hoặc vắng mặt trước' : onLeave ? 'Bạn đang được đánh dấu nghỉ buổi này' : 'Không còn người chờ';
  return (
    <div className="mb-3 flex items-stretch overflow-hidden rounded-md border border-line bg-white">
      <div className={cn('flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5', tone[0])}>
        {v ? (
          <>
            <div className="num text-[34px] font-light leading-none tracking-tight">{queueNo(v.queueNumber)}</div>
            <div className="min-w-0 flex-1">
              <div className={cn('text-[11px] font-semibold tracking-wider', tone[1])}>{tone[2]}</div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold">{v.patientName}</span>
                {who(v) && <span className="text-[13px] text-ink-2">{who(v)}</span>}
                <AllergyTag note={v.allergyNote} />
                {v.isPriority && <PriorityTag reason={v.priorityReason} />}
                {v.arrivedLate && <LateTag expectedAt={v.expectedAt} />}
                {v.assignedAtCounter && <CounterTag symptom={v.symptomNote} />}
                {v.returnedFromCls && <span className="text-xs font-medium text-orange">Khám lần 2 · đã có KQ CLS</span>}
                {called && v.absentCount > 0 && <span className="text-[12.5px] font-semibold text-danger">đã vắng {v.absentCount}/{absentLimit}</span>}
                <span className="num text-xs text-ink-3">{examining ? `vào khám ${fmtTime(v.startedAt)}` : `gọi lúc ${fmtTime(v.calledAt)}`}</span>
              </div>
            </div>
            {examining
              ? <Button onClick={() => onOpen(examining)}>Mở bệnh án</Button>
              : <div className="flex gap-2">
                  <Button variant="success" icon="check" loading={busy === 'confirm'} disabled={!!busy} onClick={onArrived}>Có mặt — vào khám</Button>
                  <Button variant="secondary" icon="bell" loading={busy === 'recall'} disabled={!!busy} onClick={onRecall}
                    title="Màn hình sảnh chờ đọc loa lại, ứng dụng người bệnh nhận lại thông báo">Gọi lại</Button>
                  <Button variant="dangerOutline" disabled={!!busy} onClick={onAbsent}>Vắng mặt</Button>
                </div>}
          </>
        ) : (
          <div className="text-[13.5px] text-ink-2">
            Chưa có bệnh nhân trong phòng.
            {next && <> Tiếp theo: <b className="num text-ink">{queueNo(next.queueNumber)}</b> <b className="font-semibold text-ink">{next.patientName}</b></>}
            {!next && peersWaiting > 0 && <> Hàng của bạn đang trống; bác sĩ cùng khoa còn {peersWaiting} người chờ — bấm Gọi số tiếp theo để nhận người đứng đầu.</>}
          </div>
        )}
      </div>
      <div className="flex items-center border-l border-line bg-subtle px-3.5">
        <Button size="lg" icon="bell" kbd="F9" disabled={!canCall || !!busy} loading={busy === 'call'} onClick={onCall}
          title={canCall ? 'Phím tắt: F9' : why}>Gọi số tiếp theo</Button>
      </div>
    </div>
  );
}

/** Mốc tính thời gian chờ: giờ check-in; sau khi về cuối hàng (vắng mặt / quay lại từ CLS) thì tính từ lúc đó. */
const waitSince = (v, now) => ((v.returnedFromCls || v.absentCount > 0) && parseLocal(v.queuedAt) <= now ? v.queuedAt : v.checkedInAt);
const waitTone = (m) => (m >= 45 ? 'text-danger' : m >= 25 ? 'text-warning' : 'text-ink-2');

/** Vì sao lượt khám đứng ở vị trí này — cùng quy tắc với máy chủ (VisitMapper.InQueueOrder). */
function orderReason(v) {
  if (v.isPriority) return { text: 'Ưu tiên', tip: `Đối tượng ưu tiên: ${v.priorityReason}` };
  if (v.returnedFromCls) return { text: fmtTime(v.queuedAt), tip: 'Quay lại sau cận lâm sàng — xếp cuối hàng từ lúc quay lại' };
  if (v.absentCount > 0) return { text: fmtTime(v.queuedAt), tip: 'Vắng mặt khi được gọi — xếp cuối hàng từ lúc đó' };
  if (v.arrivedLate) return { text: fmtTime(v.queuedAt), tip: `Đến trễ so với giờ hẹn ${fmtTime(v.expectedAt)} — xếp theo giờ check-in` };
  return { text: fmtTime(v.queuedAt), tip: 'Đến đúng giờ — xếp theo giờ hẹn của số' };
}

export default function QueuePage() {
  const navigate = useNavigate();
  const queue = useLoad(() => api.get('/doctor/queue'));
  const [busy, run] = useAction();
  const [tab, setTab] = useState('waiting');
  const [absentTarget, setAbsentTarget] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [slipTarget, setSlipTarget] = useState(null);
  const now = useNow(30_000);

  // Check-in mới / quản trị chuyển hàng đợi / bệnh nhân quay lại từ CLS → cập nhật ngay, không cần tải lại trang
  useQueueHub({ QueueChanged: () => queue.reload() }, () => queue.reload());

  const q = queue.data;
  // Hàng của mình trống vẫn gọi được: máy chủ nhận người đứng đầu hàng của bác sĩ cùng khoa (BR-05b)
  const canCall = q && !q.examining && !q.called && (q.waiting.length > 0 || q.peersWaiting > 0) && !q.isOnLeave;
  useHotkey('F9', () => { if (canCall && !busy) callNext(); }, { allowInInput: true, enabled: !!q });

  if (!q) {
    return (
      <div>
        <PageHeader title="Hàng đợi của tôi" />
        {queue.error
          ? <ErrorNotice error={queue.error} onRetry={queue.reload} />
          : <div className="space-y-3"><Skeleton h={58} /><Skeleton h={320} /></div>}
      </div>
    );
  }

  const { examining, called, waiting, waitingCls, finished, absentLimit, nearTurnThreshold } = q;
  const lastAbsent = absentTarget && absentTarget.absentCount + 1 >= absentLimit;
  const openExam = (v) => navigate(`/doctor/visits/${v.id}`);

  async function act(key, fn, onOk) {
    const res = await run(key, fn);
    if (res) { queue.setData(res); onOk?.(res); }
  }
  function callNext() {
    act('call', () => api.post('/doctor/queue/call-next'), (res) => {
      const v = res.called;
      if (v) showToast({ type: 'info', title: `Đã gọi số ${queueNo(v.queueNumber)}`, msg: `${v.patientName} — màn hình sảnh chờ và ứng dụng bệnh nhân đã báo.` });
    });
  }
  const recall = () => act('recall', () => api.post(`/doctor/visits/${called.id}/recall`), () =>
    showToast({ type: 'info', title: `Đã gọi lại số ${queueNo(called.queueNumber)}`, msg: 'Màn hình sảnh chờ đọc loa lại.' }));
  const confirmArrived = () => act('confirm', () => api.post(`/doctor/visits/${called.id}/confirm`), () => openExam(called));
  const markAbsent = () => {
    const v = absentTarget;
    act('absent', () => api.post(`/doctor/visits/${v.id}/absent`), () => {
      showToast(lastAbsent
        ? { type: 'error', title: `Số ${queueNo(v.queueNumber)} — bỏ lượt`, msg: `${v.patientName} vắng mặt ${v.absentCount + 1} lần trong buổi.` }
        : { type: 'warning', title: `Số ${queueNo(v.queueNumber)} vắng mặt lần ${v.absentCount + 1}`, msg: `${v.patientName} được đưa về cuối hàng đợi.` });
      setAbsentTarget(null);
    });
  };
  const doReturn = () => {
    const v = returnTarget;
    act('return', () => api.post(`/doctor/visits/${v.id}/return-to-queue`), () => {
      showToast({ type: 'success', title: `Số ${queueNo(v.queueNumber)} về hàng đợi`, msg: `${v.patientName} xếp cuối hàng đợi, tính từ lúc quay lại.` });
      setReturnTarget(null);
    });
  };

  const doneCount = finished.filter((v) => v.status === 'Done').length;
  const skippedCount = finished.filter((v) => v.status === 'Skipped').length;
  const sessionText = q.session ? `Buổi ${SESSION_LABEL[q.session].toLowerCase()} ${fmtDate(q.date)}${q.sessionEnded ? ' (đã hết giờ)' : ''}` : `${fmtDate(q.date)} · ngoài giờ khám`;
  const remaining = waiting.length + (called ? 1 : 0) + (examining ? 1 : 0);

  const waitCols = [
    { key: 'pos', label: '#', width: 40, render: (v) => <span className="num text-ink-3">{waiting.indexOf(v) + 1}</span> },
    { key: 'queueNumber', label: 'STT', width: 60, render: (v) => <span className="num font-bold">{queueNo(v.queueNumber)}</span> },
    { key: 'patientName', label: 'Họ tên', render: (v) => (
      <span className="inline-flex items-center gap-2"><span className="font-medium">{v.patientName}</span>{v.isPriority && <PriorityTag reason={v.priorityReason} />}{v.arrivedLate && <LateTag expectedAt={v.expectedAt} />}{v.assignedAtCounter && <CounterTag symptom={v.symptomNote} />}<AllergyTag note={v.allergyNote} /></span>
    ) },
    { key: 'ag', label: 'Tuổi · Giới', width: 110, render: (v) => <span className="text-ink-2">{who(v) || '—'}</span> },
    { key: 'expectedAt', label: 'Giờ hẹn', width: 76, render: (v) => <span className="num text-ink-2">{fmtTime(v.expectedAt)}</span> },
    { key: 'checkedInAt', label: 'Có mặt', width: 76, render: (v) => <span className={cn('num', v.arrivedLate && 'font-semibold text-warning')}>{fmtTime(v.checkedInAt)}</span> },
    { key: 'queuedAt', label: 'Xếp theo', width: 84, render: (v) => {
      const r = orderReason(v);
      return <span title={r.tip} className={cn('num cursor-help border-b border-dotted border-line-strong', v.isPriority && 'font-semibold text-primary-dark')}>{r.text}</span>;
    } },
    { key: 'wait', label: 'Đã chờ', width: 76, align: 'right', render: (v) => {
      const m = minutesSince(waitSince(v, now), now);
      return <span className={cn('num font-semibold', waitTone(m))}>{m}′</span>;
    } },
    { key: 'note', label: 'Ghi chú', width: 240, render: (v) => {
      const notes = [];
      if (v.returnedFromCls) notes.push(<span key="r" className="text-orange">Đã có KQ CLS</span>);
      if (v.absentCount > 0) notes.push(<span key="a" className="text-warning">Vắng {v.absentCount}/{absentLimit}</span>);
      if (waiting.indexOf(v) < nearTurnThreshold && v.nearTurnNotified) notes.push(<span key="n" className="text-ink-3">đã báo sắp đến lượt</span>);
      return notes.length ? <span className="inline-flex gap-2 text-[12.5px]">{notes}</span> : null;
    } },
  ];
  const clsCols = [
    { key: 'queueNumber', label: 'STT', width: 60, render: (v) => <span className="num font-bold">{queueNo(v.queueNumber)}</span> },
    { key: 'patientName', label: 'Họ tên', width: 190, render: (v) => <span className="inline-flex items-center gap-2"><span className="font-medium">{v.patientName}</span><AllergyTag note={v.allergyNote} /></span> },
    { key: 'slip', label: 'Mã chỉ định', width: 140, render: (v) => <Code>{v.clsSlipNo || '—'}</Code> },
    { key: 'orders', label: 'Dịch vụ', wrap: true, render: (v) => <span className="text-[13px] text-ink-2">{v.clsOrders.map((o) => o.name).join(', ')}</span> },
    { key: 'progress', label: 'Kết quả', width: 120, render: (v) => {
      const done = v.clsOrders.filter((o) => o.status === 'Done' || o.status === 'NotPerformed').length;
      const doing = v.clsOrders.some((o) => o.status === 'InProgress');
      return <DotText tone={done === v.clsOrders.length ? 'green' : doing ? 'yellow' : 'gray'}>{done}/{v.clsOrders.length} chỉ định</DotText>;
    } },
    { key: 'at', label: 'Gửi lúc', width: 110, render: (v) => <span className="num">{fmtTime(v.clsOrderedAt)} <span className="text-ink-3">({minutesSince(v.clsOrderedAt, now)}′)</span></span> },
    { key: 'act', label: '', width: 190, align: 'right', render: (v) => (
      <span className="inline-flex gap-3" onClick={(e) => e.stopPropagation()}>
        <Button variant="link" size="sm" onClick={() => setSlipTarget(v)}>Chi tiết</Button>
        <Button variant="link" size="sm" onClick={() => setReturnTarget(v)}>Đưa về hàng đợi</Button>
      </span>
    ) },
  ];
  const doneCols = [
    { key: 'queueNumber', label: 'STT', width: 60, render: (v) => <span className="num font-bold text-ink-2">{queueNo(v.queueNumber)}</span> },
    { key: 'patientName', label: 'Họ tên', render: (v) => <span className="font-medium">{v.patientName}</span> },
    { key: 'ag', label: 'Tuổi · Giới', width: 110, render: (v) => <span className="text-ink-2">{who(v) || '—'}</span> },
    { key: 'completedAt', label: 'Kết thúc', width: 90, render: (v) => <span className="num">{fmtTime(v.completedAt)}</span> },
    { key: 'status', label: 'Kết quả', width: 140, render: (v) => <StatusBadge map="visit" value={v.status} size="sm" /> },
    { key: 'act', label: '', width: 90, align: 'right', render: (v) => v.status === 'Done' && <Button variant="link" size="sm" onClick={(e) => { e.stopPropagation(); openExam(v); }}>Xem phiếu</Button> },
  ];

  return (
    <div>
      <PageHeader title="Hàng đợi của tôi" meta={`BS. ${q.doctorName} · ${q.specialtyName}${q.doctorRoom ? ` · ${q.doctorRoom}` : ''} · ${sessionText}`}
        actions={<span className="text-[13px] text-ink-2">
          Chờ <b className="num text-ink">{waiting.length}</b> · CLS <b className="num text-ink">{waitingCls.length}</b> · Hoàn tất <b className="num text-ink">{doneCount}</b> · Bỏ lượt <b className="num text-ink">{skippedCount}</b>
        </span>} />

      {q.isOnLeave && (
        <div className="mb-3 rounded-md border border-warning/25 bg-warning-tint px-3 py-2 text-[13px]">
          <b className="font-semibold text-warning">Bạn đang được đánh dấu nghỉ buổi này.</b> Quản trị viên đã chuyển hàng đợi; hệ thống không phân thêm bệnh nhân cho bạn.
        </div>
      )}

      {q.sessionEnded && q.session && remaining > 0 && (
        <div className="mb-3 rounded-md border border-primary/20 bg-primary-tint px-3 py-2 text-[13px]">
          <b className="font-semibold text-primary-dark">Đã hết giờ buổi {SESSION_LABEL[q.session].toLowerCase()} ({SESSION_TIME[q.session].split('–')[1].trim()}).</b> Quầy ngừng check-in; bạn vẫn gọi và khám tiếp {remaining} bệnh nhân còn lại trong hàng đợi.
        </div>
      )}

      <ServingBar examining={examining} called={called} next={waiting[0]} peersWaiting={q.peersWaiting ?? 0} absentLimit={absentLimit} canCall={canCall} busy={busy} onLeave={q.isOnLeave}
        onCall={callNext} onOpen={openExam} onArrived={confirmArrived} onAbsent={() => setAbsentTarget(called)} onRecall={recall} />

      <section className="rounded-md border border-line bg-white">
        <div className="flex h-10 items-center border-b border-line px-3.5">
          <Tabs className="border-b-0" active={tab} onChange={setTab} tabs={[
            { id: 'waiting', label: 'Chờ khám', count: waiting.length },
            { id: 'cls', label: 'Đang làm CLS', count: waitingCls.length },
            { id: 'done', label: 'Đã xử lý', count: finished.length },
          ]} />
        </div>
        {tab === 'waiting'
          ? <>
              <DataTable bare columns={waitCols} rows={waiting} rowClassName={(v) => waiting[0] === v && 'bg-[#f7fbff]'}
                empty={<EmptyState title="Không có bệnh nhân đang chờ" desc="bệnh nhân check-in tại quầy sẽ xuất hiện ngay." />} />
              {waiting.length > 0 && (
                <div className="border-t border-line px-3.5 py-1.5 text-xs text-ink-3">
                  Thứ tự gọi: đối tượng ưu tiên trước, sau đó theo cột <b className="font-medium text-ink-2">Xếp theo</b> — giờ hẹn nếu đến đúng giờ, giờ check-in nếu đến trễ, lúc quay lại nếu vắng mặt hoặc đi làm CLS.
                </div>
              )}
            </>
          : tab === 'cls'
            ? <DataTable bare columns={clsCols} rows={waitingCls} empty={<EmptyState title="Không có bệnh nhân đang làm cận lâm sàng" />} />
            : <DataTable bare columns={doneCols} rows={finished} onRowClick={(v) => v.status === 'Done' && openExam(v)}
                empty={<EmptyState title="Chưa có lượt nào kết thúc trong buổi" />} />}
      </section>

      <ConfirmDialog open={!!absentTarget} onClose={() => setAbsentTarget(null)} onConfirm={markAbsent} busy={busy === 'absent'}
        tone={lastAbsent ? 'danger' : 'warning'} title="Bệnh nhân không có mặt?"
        subtitle={absentTarget ? `Số ${queueNo(absentTarget.queueNumber)} · ${absentTarget.patientName}` : ''}
        confirmLabel={lastAbsent ? 'Bỏ lượt' : 'Đưa về cuối hàng đợi'}>
        {absentTarget && (lastAbsent
          ? <>Đây là lần vắng mặt thứ <b className="text-danger">{absentTarget.absentCount + 1}</b> trong buổi. Lượt khám chuyển sang <b className="text-ink">Bỏ lượt</b> và <b className="text-ink">không được gọi lại</b>.</>
          : <>Lần vắng mặt thứ <b className="text-ink">{absentTarget.absentCount + 1}</b>. Lượt khám về <b className="text-ink">cuối hàng đợi</b> và bệnh nhân nhận thông báo.</>)}
      </ConfirmDialog>

      <ConfirmDialog open={!!returnTarget} onClose={() => setReturnTarget(null)} onConfirm={doReturn} busy={busy === 'return'}
        title="Đưa bệnh nhân về hàng đợi trước?" subtitle="Bình thường hệ thống tự đưa về khi kỹ thuật viên trả đủ kết quả" confirmLabel="Đưa về hàng đợi">
        {returnTarget && <>Dùng khi <b className="text-ink">{returnTarget.patientName}</b> (số {queueNo(returnTarget.queueNumber)}) cần gặp lại bác sĩ trước khi có đủ kết quả. Lượt khám xếp <b className="text-ink">cuối hàng đợi</b>; kết quả còn thiếu vẫn được kỹ thuật viên trả sau.</>}
      </ConfirmDialog>

      <CLSSlipModal open={!!slipTarget} onClose={() => setSlipTarget(null)} visit={slipTarget}
        orders={slipTarget?.clsOrders || []} slipNo={slipTarget?.clsSlipNo} orderedAt={slipTarget?.clsOrderedAt} />
      <span className="sr-only" aria-live="polite">{called ? `Đang gọi số ${queueNo(called.queueNumber)}` : ''}</span>
    </div>
  );
}
