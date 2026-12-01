// Phân hệ kỹ thuật viên cận lâm sàng: danh sách chờ của phòng, tiếp nhận người bệnh bằng mã QR, trả kết quả từng chỉ định.
import { useRef, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { Alert, AllergyTag, Button, Code, ConfirmDialog, DotText, Drawer, EmptyState, ErrorNotice, Field, INPUT, IconButton, Kbd, Modal, Skeleton, StatusBadge, Tabs, Textarea, cn, showToast } from '../../ui/kit.jsx';
import { DataTable } from '../../ui/DataTable.jsx';
import { api, describeError } from '../../lib/api.js';
import { useAction, useHotkey, useLoad, useNow } from '../../lib/hooks.js';
import { useQueueHub } from '../../lib/useQueueHub.js';
import { ageGender, fmtDate, fmtTime, minutesSince, queueNo } from '../../lib/format.js';
import { FileLink } from '../../components/visit.jsx';
import { QrCameraModal } from '../../components/QrCameraModal.jsx';
import { UploadZone, uploadFiles } from '../doctor/cls.jsx';

const isFinal = (o) => o.status === 'Done' || o.status === 'NotPerformed';

/** Tóm tắt tình trạng các chỉ định của phòng cho một người bệnh. */
function Progress({ orders }) {
  const done = orders.filter(isFinal).length;
  if (done === orders.length) return <DotText tone="green">Đã trả {done}/{orders.length}</DotText>;
  if (orders.some((o) => o.status === 'InProgress')) return <DotText tone="yellow">Đang thực hiện · {done}/{orders.length}</DotText>;
  return <DotText tone="gray">Chờ tiếp nhận</DotText>;
}

/* ---------- Một chỉ định trong phiếu ---------- */
function OrderCard({ o, files, onChanged, onSkip }) {
  const [note, setNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [busy, run] = useAction();
  const mine = files.filter((f) => f.clsOrderId === o.id);

  async function addFiles(list) {
    setUploading(true);
    const saved = await uploadFiles(`/cls/orders/${o.id}/files`, list);
    setUploading(false);
    if (saved.length) {
      showToast({ type: 'success', msg: o.status === 'Done' ? `Đã bổ sung ${saved.length} file — người bệnh nhận thông báo.` : `Đã tải lên ${saved.length} file.` });
      onChanged();
    }
  }
  async function removeFile(f) {
    const ok = await run('rm', async () => { await api.del(`/cls/files/${f.id}`); return true; }, { errorTitle: 'Không xóa được file' });
    if (ok) onChanged();
  }
  async function complete() {
    const res = await run('done', () => api.post(`/cls/orders/${o.id}/complete`, { resultNote: note.trim() || null }), { errorTitle: 'Chưa trả được kết quả' });
    if (res) onChanged(res, o);
  }

  return (
    <div className={cn('rounded-md border bg-white', o.status === 'InProgress' ? 'border-warning/40' : 'border-line')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3.5 py-2.5">
        <Code>{o.code}</Code>
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold">{o.name}</div>
          {o.note && <div className="text-xs text-ink-2">Yêu cầu của bác sĩ: {o.note}</div>}
        </div>
        <StatusBadge map="cls" value={o.status} />
      </div>
      <div className="space-y-3 px-3.5 py-3 text-[13px]">
        {o.status === 'Pending' && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex-1 text-ink-2">Chưa tiếp nhận — tiếp nhận người bệnh ở đầu phiếu để bắt đầu thực hiện.</span>
            <Button size="sm" variant="dangerLink" onClick={() => onSkip(o)}>Không thực hiện</Button>
          </div>
        )}

        {o.status === 'InProgress' && (
          <>
            <div className="text-xs text-ink-3">Tiếp nhận lúc {fmtTime(o.startedAt)}{o.performedByName && ` · ${o.performedByName}`}</div>
            {mine.length > 0 && <div className="space-y-1.5">{mine.map((f) => <FileLink key={f.id} f={f} onRemove={<IconButton icon="trash" tip="Xóa file tải nhầm" danger size={28} disabled={!!busy} onClick={() => removeFile(f)} />} />)}</div>}
            <UploadZone onFiles={addFiles} uploading={uploading} />
            <Field label="Kết quả tóm tắt" hint="Bắt buộc nếu chưa có file kết quả. Sau khi trả, kết quả bị khóa — chỉ bổ sung được file.">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className="min-h-[64px]"
                placeholder="Các chỉ số chính hoặc nhận định của kỹ thuật viên" />
            </Field>
            <div className="flex items-center gap-3">
              <Button icon="check" loading={busy === 'done'} disabled={!!busy || (!note.trim() && mine.length === 0)} onClick={complete}>Trả kết quả</Button>
              <Button variant="dangerLink" onClick={() => onSkip(o)}>Không thực hiện</Button>
            </div>
          </>
        )}

        {o.status === 'Done' && (
          <>
            {o.resultNote && <div className="whitespace-pre-wrap"><b className="font-semibold">Kết quả:</b> {o.resultNote}</div>}
            <div className="text-xs text-ink-3">Trả lúc {fmtTime(o.completedAt)} {fmtDate(o.completedAt)}{o.performedByName && ` · ${o.performedByName}`} · kết quả đã khóa</div>
            {mine.length > 0 && <div className="space-y-1.5">{mine.map((f) => <FileLink key={f.id} f={f} />)}</div>}
            <details className="rounded-md border border-line px-3 py-2">
              <summary className="cursor-pointer text-[13px] font-medium text-primary">Bổ sung file kết quả</summary>
              <div className="mt-2"><UploadZone onFiles={addFiles} uploading={uploading} /></div>
            </details>
          </>
        )}

        {o.status === 'NotPerformed' && (
          <div className="text-danger"><b className="font-semibold">Không thực hiện:</b> {o.resultNote} <span className="text-xs text-ink-3">· {fmtTime(o.completedAt)} {fmtDate(o.completedAt)}</span></div>
        )}
      </div>
    </div>
  );
}

/* ---------- Phiếu chỉ định của một người bệnh ---------- */
function VisitDrawer({ visitId, scanned, onClose, onChanged }) {
  const detail = useLoad(() => (visitId ? api.get(`/cls/visits/${visitId}`) : Promise.resolve(null)), [visitId]);
  const [busy, run] = useAction();
  const [verify, setVerify] = useState(false);
  const [skipTarget, setSkipTarget] = useState(null);
  const [reason, setReason] = useState('');
  const v = detail.data;
  useQueueHub({ ClsQueueChanged: () => visitId && detail.reload() });

  const pending = v?.orders.filter((o) => o.status === 'Pending') || [];

  async function receive() {
    const res = await run('receive', () => api.post(`/cls/visits/${v.visitId}/receive`), { errorTitle: 'Chưa tiếp nhận được' });
    setVerify(false);
    if (res) {
      detail.setData(res);
      showToast({ type: 'info', msg: `Đã tiếp nhận số ${queueNo(res.queueNumber)} · ${res.patientName}.` });
      onChanged();
    }
  }
  function changed(res, order) {
    if (res) {
      detail.setData(res);
      if (res.orders.every(isFinal) && res.otherRoomsUnfinished === 0 && res.visitStatus === 'Waiting')
        showToast({ type: 'success', title: 'Đã trả đủ kết quả', msg: `${res.patientName} được đưa về hàng đợi BS. ${res.doctorName}${res.doctorRoom ? ` (${res.doctorRoom})` : ''}.` });
      else if (order) showToast({ type: 'success', msg: `Đã trả kết quả ${order.name}.` });
    } else detail.reload();
    onChanged();
  }
  async function skip() {
    const o = skipTarget;
    const res = await run('skip', () => api.post(`/cls/orders/${o.id}/skip`, { reason: reason.trim() }), { errorTitle: 'Chưa ghi nhận được' });
    if (res) { setSkipTarget(null); setReason(''); changed(res); }
  }

  return (
    <Drawer open={!!visitId} onClose={onClose} width={720}
      title={v ? `Số ${queueNo(v.queueNumber)} · ${v.patientName}` : 'Phiếu chỉ định cận lâm sàng'}
      subtitle={v ? [v.patientCode, ageGender(v.patientAge, v.patientGender), `BS. ${v.doctorName} — ${v.specialtyName}`].filter(Boolean).join(' · ') : 'Đang tải…'}
      footer={<Button variant="secondary" onClick={onClose}>Đóng</Button>}>
      {detail.error && <div className="p-5"><ErrorNotice error={detail.error} onRetry={detail.reload} /></div>}
      {!v && !detail.error && <div className="space-y-3 p-5"><Skeleton h={60} /><Skeleton h={140} /></div>}
      {v && (
        <div className="space-y-3 p-5">
          {v.allergyNote && <Alert tone="danger" icon="warning" title="Dị ứng">{v.allergyNote}</Alert>}
          <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 rounded-md border border-line bg-subtle px-3.5 py-2.5 text-[13px] sm:grid-cols-2">
            <div><span className="text-ink-2">Phiếu chỉ định:</span> <Code>{v.clsSlipNo || '—'}</Code> · {fmtTime(v.clsOrderedAt)} {fmtDate(v.clsOrderedAt)}</div>
            <div><span className="text-ink-2">Phòng khám trả về:</span> {v.doctorRoom || '—'}</div>
            <div className="sm:col-span-2"><span className="text-ink-2">Chẩn đoán sơ bộ:</span> {v.diagnosis || <span className="text-ink-3">bác sĩ chưa ghi</span>}</div>
            {v.otherRoomsUnfinished > 0 && <div className="text-orange sm:col-span-2">Người bệnh còn {v.otherRoomsUnfinished} chỉ định ở phòng khác chưa xong.</div>}
          </div>

          {pending.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-primary/25 bg-primary-tint px-3.5 py-2.5">
              <Icon name="cls" size={18} className="text-primary" />
              <div className="min-w-0 flex-1 text-[13px]">
                <b className="font-semibold text-primary-dark">{scanned ? 'Đã xác định người bệnh bằng mã QR.' : 'Đối chiếu người bệnh trước khi tiếp nhận.'}</b>{' '}
                Tiếp nhận {pending.length} chỉ định: {pending.map((o) => o.name).join(', ')}.
              </div>
              <Button icon="check" loading={busy === 'receive'} onClick={() => (scanned ? receive() : setVerify(true))}>Tiếp nhận người bệnh</Button>
            </div>
          )}

          {v.orders.map((o) => <OrderCard key={o.id} o={o} files={v.files} onChanged={changed} onSkip={(x) => { setReason(''); setSkipTarget(x); }} />)}
        </div>
      )}

      <ConfirmDialog open={verify} onClose={() => setVerify(false)} onConfirm={receive} busy={busy === 'receive'}
        title="Tiếp nhận không qua quét mã?" confirmLabel="Đã đối chiếu, tiếp nhận">
        {v && <>Hỏi và đối chiếu <b className="text-ink">họ tên, năm sinh</b> với người bệnh: <b className="text-ink">{v.patientName}</b>{v.patientAge != null && <>, {v.patientAge} tuổi</>}, số khám {queueNo(v.queueNumber)}. Nên quét mã QR trên ứng dụng người bệnh để tránh nhầm người.</>}
      </ConfirmDialog>

      <Modal open={!!skipTarget} onClose={() => setSkipTarget(null)} width={460} title="Không thực hiện chỉ định?" subtitle={skipTarget?.name}
        footer={<>
          <Button variant="secondary" onClick={() => setSkipTarget(null)}>Hủy bỏ</Button>
          <Button variant="danger" loading={busy === 'skip'} disabled={!reason.trim()} onClick={skip}>Ghi nhận không thực hiện</Button>
        </>}>
        <Field label="Lý do" required hint="Bác sĩ chỉ định và người bệnh xem được lý do này.">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="min-h-[64px]" data-autofocus
            placeholder="VD: Người bệnh từ chối; chưa nhịn ăn đủ 8 giờ; máy đang bảo trì" />
        </Field>
      </Modal>
    </Drawer>
  );
}

/* ---------- Trang danh sách chờ ---------- */
export default function WorklistPage() {
  const list = useLoad(() => api.get('/cls/worklist'));
  const now = useNow();
  const [tab, setTab] = useState('waiting');
  const [code, setCode] = useState('');
  const [camOpen, setCamOpen] = useState(false);
  const [open, setOpen] = useState(null); // { id, scanned }
  const [error, setError] = useState(null);
  const [looking, setLooking] = useState(false);
  const inputRef = useRef(null);
  const hub = useQueueHub({ ClsQueueChanged: list.reload }, list.reload);

  const focusInput = () => setTimeout(() => inputRef.current?.focus(), 0);
  useHotkey('F2', focusInput, { allowInInput: true });
  useHotkey('F4', () => setCamOpen(true), { allowInInput: true });

  async function lookup(raw, kind) {
    const value = raw.trim();
    if (!value || looking) return;
    setCamOpen(false);
    setLooking(true);
    // Nội dung QR là token hex 32 ký tự (máy quét/camera); mã hiển thị dạng LH… khi nhập tay
    const body = kind === 'token' || /^[0-9a-f]{32}$/i.test(value) ? { token: value } : { code: value.toUpperCase() };
    try {
      const v = await api.post('/cls/lookup', body);
      setError(null);
      setCode('');
      setOpen({ id: v.visitId, scanned: 'token' in body });
    } catch (e) {
      const d = describeError(e);
      setError({ value, message: d.message });
    } finally {
      setLooking(false);
    }
  }

  const data = list.data;
  const rows = (tab === 'waiting' ? data?.waiting : data?.finished) || [];
  const columns = [
    { key: 'queueNumber', label: 'Số khám', width: 76, render: (v) => <span className="num font-bold">{queueNo(v.queueNumber)}</span> },
    { key: 'patientName', label: 'Người bệnh', render: (v) => (
      <span className="inline-flex items-center gap-2"><span className="font-medium">{v.patientName}</span><AllergyTag note={v.allergyNote} /></span>
    ) },
    { key: 'ag', label: 'Tuổi · Giới', width: 110, render: (v) => <span className="text-ink-2">{ageGender(v.patientAge, v.patientGender) || '—'}</span> },
    { key: 'orders', label: 'Chỉ định của phòng', wrap: true, render: (v) => <span className="text-[13px]">{v.orders.map((o) => o.name).join(', ')}</span> },
    { key: 'doctor', label: 'Bác sĩ chỉ định', width: 190, wrap: true, render: (v) => <span className="text-[12.5px] text-ink-2">BS. {v.doctorName}<br />{v.specialtyName}</span> },
    { key: 'at', label: tab === 'waiting' ? 'Chỉ định lúc' : 'Ngày khám', width: 110, render: (v) => (tab === 'waiting'
      ? <span className="num">{fmtTime(v.clsOrderedAt)} <span className="text-ink-3">({minutesSince(v.clsOrderedAt, now)}′)</span></span>
      : <span className="num">{fmtDate(v.date)}</span>) },
    { key: 'st', label: 'Tình trạng', width: 170, render: (v) => <Progress orders={v.orders} /> },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line bg-white px-5 py-2.5">
        <div className="min-w-0">
          <h1 className="text-lg">Danh sách chờ cận lâm sàng</h1>
          <div className="text-[12.5px] text-ink-2">
            {data ? <>Phòng {data.group} · {fmtDate(data.date)} · {data.waiting.length} chờ · {data.finished.length} đã trả</> : 'Đang tải…'}
            {hub !== 'connected' && <span className="ml-2 text-warning">· chưa đồng bộ thời gian thực</span>}
          </div>
        </div>
        <div className="flex-1" />
        <form onSubmit={(e) => { e.preventDefault(); lookup(code); }} className="flex items-center gap-2">
          <div className="relative">
            <Kbd className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2">F2</Kbd>
            <input ref={inputRef} autoFocus value={code} onChange={(e) => setCode(e.target.value)} readOnly={looking}
              placeholder="Quét QR hoặc nhập mã lịch hẹn" aria-label="Mã QR hoặc mã lịch hẹn của người bệnh"
              autoComplete="off" spellCheck={false}
              className={cn(INPUT, 'h-[38px] w-[320px] pl-11 pr-3 font-mono text-sm tracking-wide placeholder:font-sans placeholder:tracking-normal')} />
          </div>
          <Button type="submit" size="lg" loading={looking} disabled={!code.trim()}>Mở phiếu</Button>
          <Button size="lg" variant="outline" kbd="F4" onClick={() => setCamOpen(true)}>Camera</Button>
        </form>
      </div>

      {error && (
        <div role="alert" className="flex shrink-0 items-center gap-2.5 border-b border-danger/20 bg-danger-tint px-5 py-2 text-[13.5px]">
          <Icon name="warning" size={16} strokeWidth={2} className="shrink-0 text-danger" />
          <span className="min-w-0 flex-1"><b className="font-semibold text-danger">Không mở được phiếu ({error.value}).</b> {error.message}</span>
          <IconButton icon="x" tip="Đóng" size={26} onClick={() => setError(null)} />
        </div>
      )}

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
        <section className="rounded-md border border-line bg-white">
          <div className="flex h-10 items-center border-b border-line px-3.5">
            <Tabs className="border-b-0" active={tab} onChange={setTab} tabs={[
              { id: 'waiting', label: 'Đang chờ', count: data?.waiting.length ?? 0 },
              { id: 'finished', label: 'Đã trả trong ngày', count: data?.finished.length ?? 0 },
            ]} />
          </div>
          {list.error
            ? <div className="p-3"><ErrorNotice error={list.error} onRetry={list.reload} /></div>
            : <DataTable bare columns={columns} rows={rows} loading={list.loading} rowKey={(v) => v.visitId}
                onRowClick={(v) => setOpen({ id: v.visitId, scanned: false })} rowLabel={(v) => `Mở phiếu của ${v.patientName}`} selected={open?.id}
                empty={<EmptyState title={tab === 'waiting' ? 'Chưa có người bệnh chờ' : 'Chưa trả kết quả nào trong ngày'}
                  desc={tab === 'waiting' ? 'chỉ định mới của bác sĩ sẽ hiện ngay tại đây.' : 'người bệnh đã trả đủ kết quả của phòng sẽ hiện ở đây.'} />} />}
          {tab === 'waiting' && rows.length > 0 && (
            <div className="border-t border-line px-3.5 py-1.5 text-xs text-ink-3">
              Người bệnh đưa mã QR trên ứng dụng — quét để mở đúng phiếu và tiếp nhận. Khi mọi chỉ định của người bệnh có kết quả, hệ thống tự đưa họ về hàng đợi của bác sĩ.
            </div>
          )}
        </section>
      </div>

      <VisitDrawer visitId={open?.id} scanned={open?.scanned} onClose={() => { setOpen(null); focusInput(); }} onChanged={list.reload} />
      <QrCameraModal open={camOpen} onClose={() => { setCamOpen(false); focusInput(); }} onDetect={(t) => lookup(t, 'token')}
        subtitle="Đưa mã QR trên điện thoại người bệnh vào giữa khung" />
    </div>
  );
}
