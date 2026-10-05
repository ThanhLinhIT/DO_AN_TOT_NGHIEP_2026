import { useEffect, useState } from 'react';
import { Button, Card, PageHeader, Skeleton, showToast, cn, ErrorNotice, Badge, INPUT } from '../../ui/kit.jsx';
import { api } from '../../lib/api.js';
import { useAction, useLoad } from '../../lib/hooks.js';

// Khóa cấu hình phía máy chủ (SettingKeys) — số nguyên không âm, một số khóa tối thiểu 1
const DEFS = [
  { group: 'Thông báo cho bệnh nhân', icon: 'bell', items: [
    { key: 'NearTurnThreshold', label: 'Ngưỡng báo "sắp đến lượt"', unit: 'người', min: 0, max: 20,
      desc: 'Khi số người phía trước giảm xuống bằng hoặc thấp hơn giá trị này, bệnh nhân nhận thông báo “Sắp đến lượt khám của bạn”.' },
    { key: 'RecheckReminderDays', label: 'Nhắc lịch tái khám trước', unit: 'ngày', min: 0, max: 30,
      desc: 'Số ngày trước ngày tái khám bác sĩ hẹn, hệ thống gửi thông báo nhắc bệnh nhân đặt lịch.' },
  ] },
  { group: 'Hàng đợi', icon: 'users', items: [
    { key: 'AbsentLimit', label: 'Số lần vắng mặt thì bỏ lượt', unit: 'lần', min: 1, max: 5,
      desc: 'Lần vắng mặt cuối trong buổi chuyển lượt khám sang “Bỏ lượt”. Các lần trước đó đưa bệnh nhân về cuối hàng đợi.' },
  ] },
  { group: 'Kết quả cận lâm sàng', icon: 'cls', items: [
    { key: 'ClsAttachDays', label: 'Thời hạn đính kèm bổ sung', unit: 'ngày', min: 0, max: 90,
      desc: 'Bác sĩ được đính kèm thêm file kết quả trong khoảng thời gian này sau khi lượt khám hoàn tất.' },
    { key: 'MaxFileMb', label: 'Dung lượng tối đa mỗi file', unit: 'MB', min: 1, max: 50,
      desc: 'Áp dụng cho mỗi file PDF, JPG hoặc PNG được tải lên.' },
  ] },
];
const ALL = DEFS.flatMap((g) => g.items);

export default function ConfigPage() {
  const settings = useLoad(() => api.get('/admin/settings'));
  const [f, setF] = useState(null);
  const [busy, run] = useAction();
  useEffect(() => { if (settings.data) setF({ ...settings.data }); }, [settings.data]);

  const errOf = (d) => {
    const v = String(f?.[d.key] ?? '');
    if (!/^\d+$/.test(v)) return 'Nhập số nguyên';
    const n = Number(v);
    return n < d.min || n > d.max ? `Từ ${d.min} đến ${d.max}` : null;
  };
  const anyErr = f && ALL.some((d) => errOf(d));
  const changed = f && settings.data ? ALL.filter((d) => String(f[d.key]) !== String(settings.data[d.key])) : [];

  async function save() {
    const res = await run('save', () => api.put('/admin/settings', f), { errorTitle: 'Không lưu được cấu hình' });
    if (res) { settings.setData(res); showToast({ type: 'success', title: 'Đã lưu cấu hình', msg: 'Áp dụng ngay cho các buổi đang diễn ra.' }); }
  }

  if (settings.error) return <ErrorNotice error={settings.error} onRetry={settings.reload} />;
  if (!f) return <div className="max-w-3xl space-y-4"><Skeleton h={40} /><Skeleton h={180} /><Skeleton h={140} /></div>;

  return (
    <div className="max-w-3xl">
      <PageHeader title="Cấu hình hệ thống" subtitle="Tham số vận hành hàng đợi, thông báo và tệp đính kèm."
        actions={<>
          {changed.length > 0 && <Button variant="ghost" onClick={() => setF({ ...settings.data })}>Hoàn tác</Button>}
          <Button icon="check" loading={busy === 'save'} disabled={!changed.length || anyErr} onClick={save}>Lưu cấu hình{changed.length ? ` (${changed.length})` : ''}</Button>
        </>} />
      <div className="space-y-4">
        {DEFS.map((g) => (
          <Card key={g.group} pad={false}>
            <div className="flex min-h-12 items-center border-b border-line px-4"><h3 className="text-base font-semibold">{g.group}</h3></div>
            <div className="divide-y divide-line">
              {g.items.map((d) => {
                const err = errOf(d);
                const dirty = String(f[d.key]) !== String(settings.data[d.key]);
                return (
                  <div key={d.key} className="flex flex-wrap items-center gap-4 p-4">
                    <div className="min-w-[240px] flex-1">
                      <label htmlFor={`cfg-${d.key}`} className="text-sm font-semibold">{d.label}{dirty && <Badge variant="yellow" size="sm" className="ml-2">đã sửa</Badge>}</label>
                      <p className="mt-0.5 max-w-lg text-xs leading-snug text-ink-2">{d.desc}</p>
                    </div>
                    <div className="w-40">
                      <div className="relative">
                        <input id={`cfg-${d.key}`} type="number" min={d.min} max={d.max} value={f[d.key] ?? ''} onChange={(e) => setF((s) => ({ ...s, [d.key]: e.target.value }))}
                          aria-invalid={!!err || undefined}
                          className={cn(INPUT, 'num h-9 pl-3 pr-14 text-right font-medium', err && 'border-danger focus:border-danger focus:ring-danger/15')} />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-2">{d.unit}</span>
                      </div>
                      {err && <p className="mt-1 text-xs text-danger">{err}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
