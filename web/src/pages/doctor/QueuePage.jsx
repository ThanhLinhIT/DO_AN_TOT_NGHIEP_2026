import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../ui/Icon.jsx';
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Skeleton, StatusBadge, Tooltip, showToast, cn, ErrorNotice } from '../../ui/kit.jsx';
import { api } from '../../lib/api.js';
import { useAction, useHotkey, useLoad, useNow } from '../../lib/hooks.js';
import { useQueueHub } from '../../lib/useQueueHub.js';
import { ageGender, fmtDate, fmtTime, fmtWait, minutesSince, queueNo, SESSION_LABEL } from '../../lib/format.js';
import { CLSSlipModal } from './cls.jsx';

const who = (v) => ageGender(v.patientAge, v.patientGender);

function AllergyFlag({ note }) {
  if (!note) return null;
  return <Tooltip text={`Dị ứng: ${note}`}><Badge variant="red" icon="warning" size="sm">Dị ứng</Badge></Tooltip>;
}

/** Ô trạng thái bàn khám: số thứ tự + bệnh nhân + thao tác; viền trái theo trạng thái. */
function CallPanel({ tone, label, number, v, meta, children }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4', tone)}>
      <div className="num flex size-16 flex-col items-center justify-center rounded-xl bg-white text-[34px] font-light leading-none text-primary-dark shadow-card ring-1 ring-line">{queueNo(number)}</div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-ink-2">{label}</div>
        <div className="mt-0.5 flex items-center gap-2"><span className="truncate text-lg font-semibold">{v.patientName}</span><AllergyFlag note={v.allergyNote} /></div>
        <div className="text-[13px] text-ink-2">{meta}</div>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Một dòng trong hàng đợi chờ. */
function WaitingRow({ v, index, now, nearTurn, absentLimit }) {
  const mins = minutesSince(v.queuedAt, now);
  return (
    <li className={cn('flex items-center gap-3 px-5 py-3', index === 0 && 'bg-primary-tint/50')}>
      <span className="num w-9 text-lg font-semibold text-primary-dark">{queueNo(v.queueNumber)}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-sm font-semibold">{v.patientName}</span>
          <AllergyFlag note={v.allergyNote} />
          {v.returnedFromCls && <Badge variant="orange" icon="cls" size="sm">Đã có KQ CLS</Badge>}
          {v.absentCount > 0 && <Badge variant="yellow" size="sm">Vắng {v.absentCount}/{absentLimit}</Badge>}
        </div>
        <div className="mt-0.5 text-xs text-ink-2">
          {[who(v), v.returnedFromCls ? `quay lại ${fmtTime(v.queuedAt)}` : `check-in ${fmtTime(v.checkedInAt)}`].filter(Boolean).join(' · ')}
          {nearTurn && v.nearTurnNotified && ' · đã báo sắp đến lượt'}
        </div>
      </div>
      <div className="text-right">
        <div className={cn('num text-[13px] font-semibold', mins >= 45 ? 'text-danger' : mins >= 25 ? 'text-warning' : 'text-ink-2')}>{fmtWait(v.queuedAt, now)}</div>
        <div className="text-[11px] text-ink-3">đang chờ</div>
      </div>
    </li>
  );
}

/** Bệnh nhân đang đi làm CLS — không tính vào hàng đợi. */
function ClsRow({ v, now, onReturn, onSlip }) {
  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="num w-8 text-lg font-semibold text-orange">{queueNo(v.queueNumber)}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5"><span className="truncate text-sm font-semibold">{v.patientName}</span><AllergyFlag note={v.allergyNote} /></div>
          <div className="text-xs text-ink-2">{v.clsOrders.length} dịch vụ · gửi {fmtTime(v.clsOrderedAt)} · {fmtWait(v.clsOrderedAt, now)}</div>
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1 pl-11">
        {v.clsOrders.map((o) => <Badge key={o.id} size="sm">{o.name}</Badge>)}
      </div>
      <div className="mt-2 flex gap-2 pl-11">
        <Button size="sm" variant="ghost" onClick={() => onSlip(v)}>Xem chỉ định</Button>
        <Button size="sm" variant="outline" onClick={() => onReturn(v)}>Đưa về hàng đợi</Button>
      </div>
    </li>
  );
}

export default function QueuePage() {
  const navigate = useNavigate();
  const queue = useLoad(() => api.get('/doctor/queue'));
  const [busy, run] = useAction();
  const [absentTarget, setAbsentTarget] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [slipTarget, setSlipTarget] = useState(null);
  const [showDone, setShowDone] = useState(false);
  const now = useNow(30_000);

  // Check-in mới / quản trị chuyển hàng đợi / bệnh nhân quay lại từ CLS → cập nhật ngay, không cần tải lại trang
  useQueueHub({ QueueChanged: () => queue.reload() }, () => queue.reload());

  const q = queue.data;
  const canCall = q && !q.examining && !q.called && q.waiting.length > 0 && !q.isOnLeave;
  useHotkey('F2', () => { if (canCall && !busy) callNext(); }, { allowInInput: true, enabled: !!q });

  if (!q) {
    return (
      <div>
        <h1 className="mb-6 text-2xl">Hàng đợi của tôi</h1>
        {queue.error
          ? <ErrorNotice error={queue.error} onRetry={queue.reload} />
          : <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"><Skeleton h={320} /><Skeleton h={320} /></div>}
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
      if (v) showToast({ type: 'info', title: `Đã gọi số ${queueNo(v.queueNumber)}`, msg: `${v.patientName} — ứng dụng bệnh nhân hiện "Đến lượt bạn".` });
    });
  }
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
  const sessionText = q.session ? `Buổi ${SESSION_LABEL[q.session].toLowerCase()} ${fmtDate(q.date)}` : `${fmtDate(q.date)} · ngoài giờ khám`;

  return (
    <div>
      {/* Tiêu đề + chỉ số nhanh */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl">Hàng đợi của tôi</h1>
          <p className="mt-1 text-sm text-ink-2">BS. {q.doctorName} · {q.specialtyName} · {sessionText}</p>
        </div>
        <dl className="flex overflow-hidden rounded-xl border border-line bg-white shadow-card">
          {[['Đang chờ', waiting.length, 'text-primary'], ['Chờ KQ CLS', waitingCls.length, 'text-orange'], ['Hoàn tất', doneCount, 'text-success'], ['Bỏ lượt', skippedCount, 'text-danger']].map(([l, n, c], i) => (
            <div key={l} className={cn('min-w-24 px-4 py-2', i > 0 && 'border-l border-line')}>
              <dt className="text-xs text-ink-2">{l}</dt>
              <dd className={cn('num text-2xl font-semibold leading-8', c)}>{n}</dd>
            </div>
          ))}
        </dl>
      </div>

      {q.isOnLeave && <Alert tone="warning" className="mb-4" title="Bạn đang được đánh dấu nghỉ buổi này">Quản trị viên đã chuyển hàng đợi; hệ thống không phân thêm bệnh nhân cho bạn.</Alert>}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Bảng điều khiển gọi bệnh nhân */}
          <Card pad={false}>
            {examining ? (
              <CallPanel tone="bg-primary-tint" label="Đang khám" number={examining.queueNumber} v={examining}
                meta={[who(examining), examining.returnedFromCls ? 'khám lần 2 — đọc kết quả CLS' : `vào khám ${fmtTime(examining.startedAt)}`].filter(Boolean).join(' · ')}>
                <Button size="lg" icon="edit" onClick={() => openExam(examining)}>Mở phiếu khám</Button>
              </CallPanel>
            ) : called ? (
              <CallPanel tone="bg-warning-tint" label="Đã gọi — chờ bệnh nhân vào phòng" number={called.queueNumber} v={called}
                meta={<>{who(called)} · gọi lúc {fmtTime(called.calledAt)}{called.absentCount > 0 && <b className="font-semibold text-warning"> · đã vắng {called.absentCount}/{absentLimit} lần</b>}</>}>
                <Button variant="dangerOutline" size="lg" disabled={!!busy} onClick={() => setAbsentTarget(called)}>Không có mặt</Button>
                <Button size="lg" icon="check" loading={busy === 'confirm'} disabled={!!busy} onClick={confirmArrived}>Bệnh nhân đã vào, bắt đầu khám</Button>
              </CallPanel>
            ) : waiting.length ? (
              <CallPanel tone="" label="Bệnh nhân tiếp theo" number={waiting[0].queueNumber} v={waiting[0]}
                meta={<>{who(waiting[0])}{waiting[0].returnedFromCls && ' · đã có KQ CLS'}</>}>
                <Button size="lg" icon="bell" kbd="F2" disabled={!canCall || !!busy} loading={busy === 'call'} onClick={callNext}>Gọi bệnh nhân tiếp theo</Button>
              </CallPanel>
            ) : (
              <div className="flex flex-wrap items-center gap-4 px-5 py-4">
                <p className="flex-1 text-sm text-ink-2">Không có bệnh nhân nào đang chờ.</p>
                <Button size="lg" icon="bell" disabled>Gọi bệnh nhân tiếp theo</Button>
              </div>
            )}
            {(examining || called) && waiting.length > 0 && (
              <div className="border-t border-line bg-subtle px-4 py-2 text-xs text-ink-2">
                {examining ? `Hoàn tất hoặc chuyển chờ kết quả CLS cho số ${queueNo(examining.queueNumber)} để gọi người tiếp theo.` : 'Xác nhận có mặt hoặc đánh dấu vắng mặt để gọi người tiếp theo.'}
              </div>
            )}
          </Card>

          {/* Danh sách chờ */}
          <Card pad={false}>
            <CardHeader title="Đang chờ khám"><Badge>{waiting.length}</Badge></CardHeader>
            {waiting.length === 0
              ? <EmptyState compact icon="users" title="Hàng đợi trống" desc="Bệnh nhân check-in tại quầy tiếp nhận sẽ xuất hiện ở đây ngay lập tức." />
              : <ol className="divide-y divide-line">{waiting.map((v, i) => <WaitingRow key={v.id} v={v} index={i} now={now} nearTurn={i < nearTurnThreshold} absentLimit={absentLimit} />)}</ol>}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card pad={false}>
            <CardHeader title="Đang làm cận lâm sàng"><Badge>{waitingCls.length}</Badge></CardHeader>
            {waitingCls.length === 0
              ? <p className="px-5 py-6 text-center text-sm text-ink-3">Không có bệnh nhân nào đang chờ kết quả.</p>
              : <ul className="divide-y divide-line">{waitingCls.map((v) => <ClsRow key={v.id} v={v} now={now} onReturn={setReturnTarget} onSlip={setSlipTarget} />)}</ul>}
          </Card>

          <Card pad={false}>
            <button type="button" onClick={() => setShowDone((s) => !s)} aria-expanded={showDone}
              className="flex min-h-12 w-full items-center gap-2 rounded-xl px-5 py-2 text-left hover:bg-canvas">
              <h3 className="flex-1 text-[15px]">Đã xử lý trong buổi</h3>
              <Badge>{finished.length}</Badge>
              <Icon name="chevronDown" size={16} className={cn('text-ink-2 transition-transform', showDone && 'rotate-180')} />
            </button>
            {showDone && (finished.length === 0
              ? <p className="border-t border-line px-5 py-6 text-center text-sm text-ink-3">Chưa có lượt nào.</p>
              : <ul className="divide-y divide-line border-t border-line">
                {finished.map((v) => (
                  <li key={v.id}>
                    <button type="button" disabled={v.status !== 'Done'} onClick={() => openExam(v)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left enabled:hover:bg-hover">
                      <span className="num w-8 text-ink-2">{queueNo(v.queueNumber)}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">{v.patientName}</span>
                      <span className="num text-xs text-ink-3">{fmtTime(v.completedAt)}</span>
                      <StatusBadge map="visit" value={v.status} size="sm" />
                    </button>
                  </li>
                ))}
              </ul>)}
          </Card>
        </div>
      </div>

      <ConfirmDialog open={!!absentTarget} onClose={() => setAbsentTarget(null)} onConfirm={markAbsent} busy={busy === 'absent'}
        tone={lastAbsent ? 'danger' : 'warning'} title="Bệnh nhân không có mặt?"
        subtitle={absentTarget ? `Số ${queueNo(absentTarget.queueNumber)} · ${absentTarget.patientName}` : ''}
        confirmLabel={lastAbsent ? 'Bỏ lượt' : 'Đưa về cuối hàng đợi'}>
        {absentTarget && (lastAbsent
          ? <>Đây là lần vắng mặt thứ <b className="text-danger">{absentTarget.absentCount + 1}</b> trong buổi. Lượt khám chuyển sang <b className="text-ink">Bỏ lượt</b> và <b className="text-ink">không được gọi lại</b>.</>
          : <>Lần vắng mặt thứ <b className="text-ink">{absentTarget.absentCount + 1}</b>. Lượt khám về <b className="text-ink">cuối hàng đợi</b> và bệnh nhân nhận thông báo.</>)}
      </ConfirmDialog>

      <ConfirmDialog open={!!returnTarget} onClose={() => setReturnTarget(null)} onConfirm={doReturn} busy={busy === 'return'}
        title="Đưa bệnh nhân về hàng đợi?" subtitle="Dùng khi bệnh nhân đã có kết quả nhưng không thao tác được trên ứng dụng" confirmLabel="Đưa về hàng đợi">
        {returnTarget && <>Xác nhận <b className="text-ink">{returnTarget.patientName}</b> (số {queueNo(returnTarget.queueNumber)}) đã có kết quả CLS. Lượt khám xếp <b className="text-ink">cuối hàng đợi</b>, thời gian chờ tính lại từ lúc này.</>}
      </ConfirmDialog>

      <CLSSlipModal open={!!slipTarget} onClose={() => setSlipTarget(null)} visit={slipTarget}
        orders={slipTarget?.clsOrders || []} slipNo={slipTarget?.clsSlipNo} orderedAt={slipTarget?.clsOrderedAt} />
      <span className="sr-only" aria-live="polite">{called ? `Đang gọi số ${queueNo(called.queueNumber)}` : ''}</span>
    </div>
  );
}
