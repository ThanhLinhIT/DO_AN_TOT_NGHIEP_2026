import { useEffect, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { Alert, Avatar, Badge, Button, Card, CheckMark, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, showToast, cn, ErrorNotice } from '../../ui/kit.jsx';
import { api, qs } from '../../lib/api.js';
import { useAction, useLoad } from '../../lib/hooks.js';
import { fmtDate, fmtDow, SESSION_LABEL, SESSION_TIME, toDateOnly } from '../../lib/format.js';

const SESSIONS = ['Morning', 'Afternoon'];
const DAYS = 7;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

function QuotaBar({ booked, quota }) {
  if (!quota) return <div className="text-xs font-semibold text-warning">Chưa đặt ngưỡng · {booked} đã đặt</div>;
  const pct = Math.min(100, (booked / quota) * 100);
  const tone = booked >= quota ? 'bg-danger text-danger' : pct >= 80 ? 'bg-[#f1c21b] text-warning' : 'bg-success text-success';
  return (
    <div className="flex items-center gap-2" title={`${booked} lượt đã đặt / ngưỡng ${quota}`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"><div className={cn('h-full rounded-full transition-[width]', tone.split(' ')[0])} style={{ width: `${pct}%` }} /></div>
      <span className={cn('num text-xs font-semibold', tone.split(' ')[1])}>{booked}/{quota}</span>
    </div>
  );
}

function ShiftCell({ cell, past, onClick, label }) {
  const empty = !cell || (!cell.doctors.length && !cell.maxBookings && !cell.bookedCount);
  if (empty) {
    if (past) return <div className="h-[84px] bg-subtle" />;
    return (
      <button type="button" onClick={onClick} aria-label={`Xếp trực ${label}`}
        className="rounded-lg flex h-[84px] w-full items-center justify-center gap-1 border border-dashed border-line-strong text-xs text-ink-3 transition-colors hover:border-primary hover:bg-primary-tint hover:text-primary">
        <Icon name="plus" size={14} />Xếp trực
      </button>
    );
  }
  const full = cell.maxBookings && cell.bookedCount >= cell.maxBookings;
  const Tag = past ? 'div' : 'button';
  return (
    <Tag type={past ? undefined : 'button'} onClick={past ? undefined : onClick} aria-label={past ? undefined : `Điều chỉnh ${label}`}
      className={cn('rounded-lg flex h-[84px] w-full flex-col border bg-white px-2.5 py-2 text-left transition-colors',
        full ? 'border-danger/40' : 'border-line', past ? 'opacity-60' : 'hover:bg-hover')}>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs text-ink-2">{cell.doctors.length} bác sĩ</span>
        {full && <Badge variant="red" size="sm">Đủ</Badge>}
      </div>
      <div className="mb-auto flex flex-wrap gap-1">
        {cell.doctors.map((d) => (
          <span key={d.doctorId} title={`BS. ${d.fullName}${d.isOnLeave ? ' — nghỉ đột xuất' : ''}`}
            className={cn('px-1.5 py-px font-mono text-[11px] font-semibold', d.isOnLeave ? 'bg-danger-tint text-danger line-through' : 'bg-primary-tint text-primary')}>{d.code}</span>
        ))}
      </div>
      <QuotaBar booked={cell.bookedCount} quota={cell.maxBookings} />
    </Tag>
  );
}

function ShiftModal({ ctx, onClose, doctors, onSaved }) {
  const [docs, setDocs] = useState([]);
  const [quota, setQuota] = useState('30');
  const [serverErr, setServerErr] = useState(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, run] = useAction();
  useEffect(() => {
    if (ctx) { setDocs(ctx.cell?.doctors.map((d) => d.doctorId) || []); setQuota(String(ctx.cell?.maxBookings ?? 30)); setServerErr(null); }
  }, [ctx]);
  if (!ctx) return null;

  const specDocs = doctors.filter((d) => d.specialtyId === ctx.specialty.id && (d.isActive || docs.includes(d.id)));
  const booked = ctx.cell?.bookedCount || 0;
  const qNum = parseInt(quota, 10) || 0;
  const belowBooked = qNum < booked;
  const exists = !!ctx.cell && (ctx.cell.doctors.length > 0 || ctx.cell.maxBookings);

  async function save() {
    setServerErr(null);
    const res = await run('save', async () => {
      try { return await api.put('/admin/shifts', { specialtyId: ctx.specialty.id, date: ctx.date, session: ctx.session, doctorIds: docs, maxBookings: qNum }); }
      catch (e) { setServerErr(e); return undefined; }
    });
    if (res) { showToast({ type: 'success', msg: 'Đã lưu lịch trực và ngưỡng.' }); onSaved(); onClose(); }
  }
  async function remove() {
    const ok = await run('del', async () => {
      try { await api.del(`/admin/shifts${qs({ specialtyId: ctx.specialty.id, date: ctx.date, session: ctx.session })}`); return true; }
      catch (e) { setServerErr(e); return undefined; }
    });
    setConfirmDel(false);
    if (ok) { showToast({ type: 'warning', msg: 'Đã xóa buổi trực.' }); onSaved(); onClose(); }
  }

  return (
    <>
      <Modal open onClose={onClose} width={520}
        title={exists ? 'Điều chỉnh buổi trực' : 'Xếp lịch trực'}
        subtitle={`${ctx.specialty.name} · ${fmtDow(ctx.date)} ${fmtDate(ctx.date)} · buổi ${SESSION_LABEL[ctx.session].toLowerCase()} (${SESSION_TIME[ctx.session]})`}
        footer={<>
          {exists && <Button variant="dangerOutline" icon="trash" disabled={!!busy} onClick={() => setConfirmDel(true)} className="mr-auto">Xóa buổi trực</Button>}
          <Button variant="secondary" onClick={onClose}>Hủy bỏ</Button>
          <Button icon="check" loading={busy === 'save'} disabled={!docs.length || qNum < 1 || belowBooked} onClick={save}>Lưu</Button>
        </>}>
        <div className="space-y-5">
          {serverErr && <ErrorNotice error={serverErr} />}
          <div>
            <div className="mb-2 text-[13px] font-semibold">Bác sĩ trực <span className="text-danger">*</span> <span className="font-normal text-ink-2">· đã chọn {docs.length}</span></div>
            {specDocs.length === 0
              ? <Alert tone="warning">Chuyên khoa này chưa có bác sĩ đang làm việc.</Alert>
              : <div className="space-y-1.5">
                {specDocs.map((d) => {
                  const on = docs.includes(d.id);
                  return (
                    <button key={d.id} type="button" aria-pressed={on} onClick={() => setDocs((p) => (on ? p.filter((x) => x !== d.id) : [...p, d.id]))}
                      className={cn('rounded-lg flex w-full items-center gap-3 border px-3 py-2 text-left transition-colors', on ? 'border-primary bg-primary-tint' : 'border-line hover:bg-hover')}>
                      <CheckMark on={on} />
                      <Avatar name={d.fullName} size={28} />
                      <div className="flex-1"><div className="text-sm font-semibold">BS. {d.fullName}</div><div className="text-xs text-ink-2">{d.title || '—'}{!d.isActive && ' · ngừng làm việc'}</div></div>
                      <span className="font-mono text-xs text-ink-2">{d.code}</span>
                    </button>
                  );
                })}
              </div>}
          </div>
          <Field label="Ngưỡng ước lượng số lượt đặt lịch" required error={belowBooked ? `Không được nhỏ hơn số lượt đã đặt (${booked})` : qNum < 1 ? 'Từ 1 đến 1000' : undefined}
            tip="Ứng dụng ngừng nhận đặt lịch cho buổi này khi đạt ngưỡng. Có thể điều chỉnh cả trong ngày."
            hint={booked ? `Đã có ${booked} lượt đặt cho buổi này.` : 'Gợi ý: khoảng 15 lượt mỗi bác sĩ mỗi buổi.'}>
            <Input type="number" min={1} max={1000} value={quota} onChange={(e) => setQuota(e.target.value)} className="num w-40" />
          </Field>
          {booked > 0 && <QuotaBar booked={booked} quota={qNum || 1} />}
        </div>
      </Modal>
      <ConfirmDialog open={confirmDel} onClose={() => setConfirmDel(false)} onConfirm={remove} busy={busy === 'del'} tone="danger"
        title="Xóa buổi trực?" confirmLabel="Xóa buổi trực">
        Xóa toàn bộ bác sĩ trực và ngưỡng của buổi này. Không xóa được nếu đã có bệnh nhân đặt lịch.
      </ConfirmDialog>
    </>
  );
}

export default function ShiftsPage() {
  const [from, setFrom] = useState(startOfToday);
  const [specF, setSpecF] = useState('');
  const [ctx, setCtx] = useState(null);
  const fromStr = toDateOnly(from);
  const toStr = toDateOnly(addDays(from, DAYS - 1));
  const grid = useLoad(() => api.get(`/admin/shifts${qs({ from: fromStr, to: toStr })}`), [fromStr]);
  const specialties = useLoad(() => api.get('/admin/specialties'));
  const doctors = useLoad(() => api.get('/admin/doctors'));

  const todayStr = toDateOnly(new Date());
  const dates = Array.from({ length: DAYS }, (_, i) => toDateOnly(addDays(from, i)));
  const cells = new Map((grid.data || []).map((c) => [`${c.specialtyId}_${c.date}_${c.session}`, c]));
  const specs = (specialties.data || []).filter((s) => s.isActive && (!specF || String(s.id) === specF));
  const doctorCount = (sid) => (doctors.data || []).filter((d) => d.specialtyId === sid && d.isActive).length;
  const loading = grid.loading || specialties.loading;

  return (
    <div>
      <PageHeader title="Lịch trực & ngưỡng đặt lịch" subtitle={`${fmtDate(fromStr)} – ${fmtDate(toStr)} · bấm vào ô để xếp bác sĩ trực và ngưỡng số lượt nhận đặt lịch của buổi.`}
        actions={<div className="rounded-lg flex overflow-hidden border border-line bg-white">
          <button type="button" onClick={() => setFrom((d) => addDays(d, -DAYS))} className="flex h-10 items-center gap-1 px-3 text-sm font-semibold text-ink-2 hover:bg-subtle"><Icon name="chevronLeft" size={16} />Tuần trước</button>
          <button type="button" onClick={() => setFrom(startOfToday())} className="h-10 border-x border-line px-3 text-sm font-semibold text-primary hover:bg-primary-tint">Hôm nay</button>
          <button type="button" onClick={() => setFrom((d) => addDays(d, DAYS))} className="flex h-10 items-center gap-1 px-3 text-sm font-semibold text-ink-2 hover:bg-subtle">Tuần sau<Icon name="chevronRight" size={16} /></button>
        </div>} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select value={specF} onChange={(e) => setSpecF(e.target.value)} placeholder="Tất cả chuyên khoa" className="w-60"
          options={(specialties.data || []).filter((s) => s.isActive).map((s) => ({ value: String(s.id), label: s.name }))} />
        <div className="ml-auto flex flex-wrap items-center gap-4 text-xs text-ink-2">
          {[['Còn nhận', 'bg-success'], ['Gần đầy (≥80%)', 'bg-[#f1c21b]'], ['Đủ ngưỡng', 'bg-danger']].map(([l, c]) => (
            <span key={l} className="inline-flex items-center gap-1.5"><span className={cn('size-2.5', c)} />{l}</span>
          ))}
          <span className="inline-flex items-center gap-1.5"><span className="bg-danger-tint px-1 font-mono text-[10px] text-danger line-through">BS</span>Nghỉ đột xuất</span>
        </div>
      </div>

      {grid.error && <ErrorNotice error={grid.error} onRetry={grid.reload} />}
      {!grid.error && loading && <div className="space-y-4"><Skeleton h={220} /><Skeleton h={220} /></div>}
      {!grid.error && !loading && specs.length === 0 && <EmptyState icon="calendar" title="Chưa có chuyên khoa đang hoạt động" desc="Thêm chuyên khoa trước khi xếp lịch trực." />}

      {!grid.error && !loading && (
        <div className="space-y-4">
          {specs.map((sp) => (
            <Card key={sp.id} pad={false} className="overflow-hidden">
              <div className="flex items-center gap-2.5 border-b border-line bg-subtle px-4 py-2.5">
                <span className="flex size-7 items-center justify-center bg-primary-tint text-primary"><Icon name="specialty" size={16} /></span>
                <span className="text-base font-semibold">{sp.name}</span>
                <span className="text-xs text-ink-2">· {doctorCount(sp.id)} bác sĩ đang làm việc</span>
              </div>
              <div className="scroll-thin overflow-x-auto">
                <div className="min-w-[980px]">
                  <div className="grid border-b border-line" style={{ gridTemplateColumns: `92px repeat(${DAYS}, minmax(0,1fr))` }}>
                    <div />
                    {dates.map((d) => {
                      const today = d === todayStr;
                      return (
                        <div key={d} className={cn('border-l border-line px-2 py-2 text-center', today && 'bg-primary-tint')}>
                          <div className={cn('text-xs font-semibold', today ? 'text-primary' : 'text-ink')}>{fmtDow(d, true)}</div>
                          <div className={cn('text-[11px]', today ? 'text-primary' : 'text-ink-2')}>{fmtDate(d).slice(0, 5)}{today && ' · hôm nay'}</div>
                        </div>
                      );
                    })}
                  </div>
                  {SESSIONS.map((ss, si) => (
                    <div key={ss} className={cn('grid', si === 0 && 'border-b border-line')} style={{ gridTemplateColumns: `92px repeat(${DAYS}, minmax(0,1fr))` }}>
                      <div className="flex flex-col justify-center px-3 py-2">
                        <div className="text-xs font-semibold">{SESSION_LABEL[ss]}</div>
                        <div className="text-[11px] text-ink-2">{SESSION_TIME[ss]}</div>
                      </div>
                      {dates.map((d) => (
                        <div key={d} className={cn('border-l border-line p-1.5', d === todayStr && 'bg-primary-tint/40')}>
                          <ShiftCell cell={cells.get(`${sp.id}_${d}_${ss}`)} past={d < todayStr}
                            label={`${sp.name} ${fmtDate(d)} buổi ${SESSION_LABEL[ss].toLowerCase()}`}
                            onClick={() => setCtx({ specialty: sp, date: d, session: ss, cell: cells.get(`${sp.id}_${d}_${ss}`) })} />
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {ctx && <ShiftModal ctx={ctx} onClose={() => setCtx(null)} doctors={doctors.data || []} onSaved={grid.reload} />}
    </div>
  );
}
