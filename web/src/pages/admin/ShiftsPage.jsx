import { useEffect, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { Alert, Button, CheckMark, Code, ConfirmDialog, Drawer, EmptyState, Field, Input, PageHeader, Select, Skeleton, showToast, cn, ErrorNotice } from '../../ui/kit.jsx';
import { api, qs } from '../../lib/api.js';
import { useAction, useLoad } from '../../lib/hooks.js';
import { fmtDate, fmtDow, SESSION_LABEL, SESSION_TIME, toDateOnly } from '../../lib/format.js';
import { serverNow, sessionWindow } from '../../lib/serverClock.js';

const minutesOf = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

const SESSIONS = ['Morning', 'Afternoon'];
const DAYS = 7;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfToday = () => { const d = serverNow(); d.setHours(0, 0, 0, 0); return d; };
const MAX_QUOTA = 499;

function QuotaBar({ booked, quota }) {
  if (!quota) return <div className="text-[11.5px] font-medium text-warning">Chưa đặt ngưỡng · {booked}</div>;
  const pct = Math.min(100, (booked / quota) * 100);
  const tone = booked >= quota ? ['bg-danger', 'text-danger'] : pct >= 80 ? ['bg-[#d4a017]', 'text-warning'] : ['bg-success', 'text-ink-2'];
  return (
    <div className="flex items-center gap-1.5" title={`${booked} lượt đã đặt / ngưỡng ${quota}`}>
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-line"><div className={cn('h-full rounded-full', tone[0])} style={{ width: `${pct}%` }} /></div>
      <span className={cn('num text-[11.5px] font-semibold', tone[1])}>{booked}/{quota}</span>
    </div>
  );
}

/** Ô của ma trận lịch trực: mã bác sĩ + thanh ngưỡng; ô trống cho phép xếp mới. */
function ShiftCell({ cell, past, onClick, label, selected }) {
  const empty = !cell || (!cell.doctors.length && !cell.maxBookings && !cell.bookedCount);
  if (empty) {
    if (past) return <div className="h-[58px]" />;
    return (
      <button type="button" onClick={onClick} aria-label={`Xếp trực ${label}`}
        className={cn('flex h-[58px] w-full items-center justify-center text-xs text-transparent hover:bg-primary-tint hover:text-primary', selected && 'bg-primary-tint text-primary')}>
        + Xếp trực
      </button>
    );
  }
  const Tag = past ? 'div' : 'button';
  return (
    <Tag type={past ? undefined : 'button'} onClick={past ? undefined : onClick} aria-label={past ? undefined : `Điều chỉnh ${label}`}
      className={cn('flex h-[58px] w-full flex-col justify-between px-2 py-1.5 text-left', past ? 'opacity-55' : 'hover:bg-hover',
        selected && 'bg-primary-tint shadow-[inset_0_0_0_2px_var(--color-primary)]')}>
      <div className="flex flex-wrap gap-x-1.5 gap-y-0.5">
        {cell.doctors.map((d) => (
          <span key={d.doctorId} title={`BS. ${d.fullName}${d.isOnLeave ? ' — nghỉ đột xuất' : ''}`}
            className={cn('font-mono text-[12px] font-semibold', d.isOnLeave ? 'text-danger line-through' : 'text-ink')}>{d.code}</span>
        ))}
        {!cell.doctors.length && <span className="text-[11.5px] text-warning">Chưa có bác sĩ</span>}
      </div>
      <QuotaBar booked={cell.bookedCount} quota={cell.maxBookings} />
    </Tag>
  );
}

function ShiftDrawer({ ctx, onClose, doctors, onSaved }) {
  const [docs, setDocs] = useState([]);
  const [quota, setQuota] = useState('30');
  const [serverErr, setServerErr] = useState(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, run] = useAction();
  const settings = useLoad(() => api.get('/admin/settings'));
  useEffect(() => {
    if (ctx) { setDocs(ctx.cell?.doctors.map((d) => d.doctorId) || []); setQuota(String(ctx.cell?.maxBookings ?? 30)); setServerErr(null); }
  }, [ctx]);

  const specDocs = ctx ? doctors.filter((d) => d.specialtyId === ctx.specialty.id && (d.isActive || docs.includes(d.id))) : [];
  const booked = ctx?.cell?.bookedCount || 0;
  const qNum = parseInt(quota, 10) || 0;
  const belowBooked = qNum < booked;
  // Số từ 501 dành cho lịch "Chưa xác định khoa" → ngưỡng một khoa-buổi tối đa 499
  const quotaBad = qNum < 1 || qNum > MAX_QUOTA;
  const exists = !!ctx?.cell && (ctx.cell.doctors.length > 0 || ctx.cell.maxBookings);
  // Sức khám ước tính của buổi = số bác sĩ trực × số phút của buổi ÷ thời gian khám trung bình.
  // Ngưỡng vượt sức khám → giờ hẹn của các số cuối rơi ra ngoài giờ buổi (bác sĩ không khám kịp).
  const avg = Number(settings.data?.AvgExamMinutes) || 0;
  const win = ctx && sessionWindow(ctx.session);
  const capacity = avg && win && docs.length ? Math.floor(docs.length * (minutesOf(win.end) - minutesOf(win.start)) / avg) : null;
  const overCapacity = capacity != null && qNum > capacity;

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
      <Drawer open={!!ctx} onClose={onClose} width={440}
        title={exists ? 'Điều chỉnh buổi trực' : 'Xếp lịch trực'}
        subtitle={ctx && `${ctx.specialty.name} · ${fmtDow(ctx.date)} ${fmtDate(ctx.date)} · ${SESSION_LABEL[ctx.session].toLowerCase()} ${SESSION_TIME[ctx.session]}`}
        footer={<>
          {exists && <Button variant="dangerLink" disabled={!!busy} onClick={() => setConfirmDel(true)} className="mr-auto">Xóa buổi trực</Button>}
          <Button variant="secondary" onClick={onClose}>Hủy bỏ</Button>
          <Button loading={busy === 'save'} disabled={!docs.length || quotaBad || belowBooked} onClick={save}>Lưu</Button>
        </>}>
        {ctx && (
          <div className="space-y-4 p-5">
            {serverErr && <ErrorNotice error={serverErr} />}
            <div>
              <div className="mb-1.5 text-[12.5px] font-medium text-ink-2">Bác sĩ trực <span className="text-danger">*</span> <span className="font-normal">· đã chọn {docs.length}</span></div>
              {specDocs.length === 0
                ? <Alert tone="warning">Chuyên khoa này chưa có bác sĩ đang làm việc.</Alert>
                : <div className="overflow-hidden rounded-md border border-line">
                  {specDocs.map((d) => {
                    const on = docs.includes(d.id);
                    return (
                      <button key={d.id} type="button" aria-pressed={on} onClick={() => setDocs((p) => (on ? p.filter((x) => x !== d.id) : [...p, d.id]))}
                        className={cn('flex w-full items-center gap-2.5 border-b border-line px-2.5 py-2 text-left last:border-b-0', on ? 'bg-primary-tint' : 'hover:bg-hover')}>
                        <CheckMark on={on} />
                        <Code strong className="w-12">{d.code}</Code>
                        <span className="min-w-0 flex-1 text-[13.5px]">BS. {d.fullName}{!d.isActive && <span className="text-xs text-ink-3"> · ngừng làm việc</span>}</span>
                        <span className="text-xs text-ink-3">{d.title}</span>
                      </button>
                    );
                  })}
                </div>}
            </div>
            <Field label="Ngưỡng ước lượng số lượt đặt lịch" required error={belowBooked ? `Không được nhỏ hơn số lượt đã đặt (${booked})` : quotaBad ? `Từ 1 đến ${MAX_QUOTA}` : undefined}
              hint={booked ? `Đã có ${booked} lượt đặt. Ứng dụng ngừng nhận đặt lịch khi đạt ngưỡng.` : 'Gợi ý: khoảng 15 lượt mỗi bác sĩ mỗi buổi. Ứng dụng ngừng nhận đặt lịch khi đạt ngưỡng.'}>
              <Input type="number" min={1} max={MAX_QUOTA} value={quota} onChange={(e) => setQuota(e.target.value)} className="num w-36" />
            </Field>
            {booked > 0 && <QuotaBar booked={booked} quota={qNum || 1} />}
            {capacity != null && (
              <p className={cn('text-xs', overCapacity ? 'font-medium text-warning' : 'text-ink-2')} data-testid="capacity-hint">
                Sức khám ước tính: {capacity} lượt ({docs.length} bác sĩ × {minutesOf(win.end) - minutesOf(win.start)} phút ÷ {avg} phút/lượt).
                {overCapacity && ' Ngưỡng lớn hơn sức khám — giờ hẹn của các số cuối sẽ nằm ngoài giờ buổi khám; nên giảm ngưỡng hoặc thêm bác sĩ trực.'}
              </p>
            )}
          </div>
        )}
      </Drawer>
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

  const todayStr = toDateOnly(serverNow());
  const dates = Array.from({ length: DAYS }, (_, i) => toDateOnly(addDays(from, i)));
  const cells = new Map((grid.data || []).map((c) => [`${c.specialtyId}_${c.date}_${c.session}`, c]));
  const specs = (specialties.data || []).filter((s) => s.isActive && (!specF || String(s.id) === specF));
  const doctorCount = (sid) => (doctors.data || []).filter((d) => d.specialtyId === sid && d.isActive).length;
  const loading = grid.loading || specialties.loading;
  const isSel = (sid, d, ss) => ctx && ctx.specialty.id === sid && ctx.date === d && ctx.session === ss;
  const navBtn = 'flex h-[30px] items-center gap-1 px-2.5 text-[13px] font-medium text-ink-2 hover:bg-hover';

  return (
    <div>
      <PageHeader crumb="Vận hành" title="Lịch trực & ngưỡng đặt lịch" meta={`${fmtDate(fromStr)} – ${fmtDate(toStr)}`}
        actions={<>
          <Select value={specF} onChange={(e) => setSpecF(e.target.value)} placeholder="Tất cả chuyên khoa" className="w-52"
            options={(specialties.data || []).filter((s) => s.isActive).map((s) => ({ value: String(s.id), label: s.name }))} />
          <div className="flex overflow-hidden rounded-md border border-line-strong bg-white">
            <button type="button" onClick={() => setFrom((d) => addDays(d, -DAYS))} className={navBtn}><Icon name="chevronLeft" size={14} />Tuần trước</button>
            <button type="button" onClick={() => setFrom(startOfToday())} className={cn(navBtn, 'border-x border-line text-primary')}>Hôm nay</button>
            <button type="button" onClick={() => setFrom((d) => addDays(d, DAYS))} className={navBtn}>Tuần sau<Icon name="chevronRight" size={14} /></button>
          </div>
        </>} />

      {grid.error && <ErrorNotice error={grid.error} onRetry={grid.reload} />}
      {!grid.error && loading && <Skeleton h={360} />}
      {!grid.error && !loading && specs.length === 0 && <div className="rounded-md border border-line bg-white"><EmptyState title="Chưa có chuyên khoa đang hoạt động" desc="thêm chuyên khoa trước khi xếp lịch trực." /></div>}

      {!grid.error && !loading && specs.length > 0 && (
        <div className="scroll-thin overflow-x-auto rounded-md border border-line bg-white">
          <table className="w-full min-w-[1080px] table-fixed border-collapse">
            <thead>
              <tr className="h-[38px] bg-[#f4f7fa]">
                <th className="w-[180px] border-b border-line px-3 text-left text-xs font-semibold text-ink-2">Chuyên khoa</th>
                <th className="w-[104px] border-b border-l border-line px-2 text-left text-xs font-semibold text-ink-2">Buổi</th>
                {dates.map((d) => {
                  const today = d === todayStr;
                  return (
                    <th key={d} className={cn('border-b border-l border-line px-2 text-left text-xs font-semibold', today ? 'bg-primary-tint text-primary-dark shadow-[inset_0_-2px_0_var(--color-primary)]' : 'text-ink-2')}>
                      {fmtDow(d, true)} <span className="num font-normal">{fmtDate(d).slice(0, 5)}</span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {specs.map((sp) => SESSIONS.map((ss, si) => (
                <tr key={`${sp.id}_${ss}`} className={cn(si === 1 && 'border-b border-line-strong last:border-b-0', si === 0 && 'border-b border-line')}>
                  {si === 0 && (
                    <td rowSpan={2} className="border-r border-line px-3 py-2 align-top">
                      <div className="text-[13.5px] font-medium">{sp.name}</div>
                      <div className="text-xs text-ink-3">{doctorCount(sp.id)} bác sĩ đang làm việc</div>
                    </td>
                  )}
                  <td className="px-2 align-middle">
                    <div className="text-[12.5px] font-medium">{SESSION_LABEL[ss]}</div>
                    <div className="num whitespace-nowrap text-[11px] text-ink-3">{SESSION_TIME[ss].replace(/\s/g, '')}</div>
                  </td>
                  {dates.map((d) => (
                    <td key={d} className={cn('border-l border-line p-0 align-top', d === todayStr && 'bg-primary-tint/35', d < todayStr && 'bg-[#fafbfc]')}>
                      <ShiftCell cell={cells.get(`${sp.id}_${d}_${ss}`)} past={d < todayStr} selected={isSel(sp.id, d, ss)}
                        label={`${sp.name} ${fmtDate(d)} buổi ${SESSION_LABEL[ss].toLowerCase()}`}
                        onClick={() => setCtx({ specialty: sp, date: d, session: ss, cell: cells.get(`${sp.id}_${d}_${ss}`) })} />
                    </td>
                  ))}
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-ink-2">
        <span>Bấm vào ô để xếp bác sĩ trực và ngưỡng số lượt nhận đặt lịch.</span>
        <span className="flex-1" />
        {[['Còn nhận', 'bg-success'], ['Gần đầy ≥ 80%', 'bg-[#d4a017]'], ['Đủ ngưỡng', 'bg-danger']].map(([l, c]) => (
          <span key={l} className="inline-flex items-center gap-1.5"><span className={cn('h-1 w-3 rounded-full', c)} />{l}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span className="font-mono text-[11px] font-semibold text-danger line-through">BS03</span>Nghỉ đột xuất</span>
      </div>

      <ShiftDrawer ctx={ctx} onClose={() => setCtx(null)} doctors={doctors.data || []} onSaved={grid.reload} />
    </div>
  );
}
