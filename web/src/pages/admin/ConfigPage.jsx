import { useEffect, useState } from 'react';
import { Alert, Button, PageHeader, Skeleton, showToast, cn, ErrorNotice, INPUT } from '../../ui/kit.jsx';
import { api } from '../../lib/api.js';
import { useAction, useLoad } from '../../lib/hooks.js';

// Khóa cấu hình phía máy chủ (SettingKeys) — số nguyên không âm, một số khóa tối thiểu 1
const DEFS = [
  { group: 'Thông báo cho bệnh nhân', icon: 'bell', items: [
    { key: 'NearTurnThreshold', label: 'Ngưỡng báo "sắp đến lượt"', unit: 'người', min: 0, max: 20,
      desc: 'Khi số người phía trước giảm xuống bằng hoặc thấp hơn giá trị này, bệnh nhân nhận thông báo “Sắp đến lượt khám của bạn”.' },
    { key: 'ArrivalReminderMinutes', label: 'Nhắc giờ có mặt trước', unit: 'phút', min: 0, max: 180,
      desc: 'Số phút trước giờ có mặt tại quầy, hệ thống gửi thông báo nhắc bệnh nhân (số thứ tự + giờ có mặt).' },
    { key: 'RecheckReminderDays', label: 'Nhắc lịch tái khám trước', unit: 'ngày', min: 0, max: 30,
      desc: 'Số ngày trước ngày tái khám bác sĩ hẹn, hệ thống gửi thông báo nhắc bệnh nhân đặt lịch.' },
  ] },
  { group: 'Hàng đợi', icon: 'users', items: [
    { key: 'AbsentLimit', label: 'Số lần vắng mặt thì bỏ lượt', unit: 'lần', min: 1, max: 5,
      desc: 'Lần vắng mặt cuối trong buổi chuyển lượt khám sang “Bỏ lượt”. Các lần trước đó đưa bệnh nhân về cuối hàng đợi.' },
    { key: 'AvgExamMinutes', label: 'Thời gian khám trung bình', unit: 'phút', min: 1, max: 60,
      desc: 'Dùng tính giờ dự kiến khi đặt lịch: giờ bắt đầu buổi + (số − 1) ÷ số bác sĩ trực × giá trị này. Chỉ áp dụng cho lịch đặt sau khi lưu.' },
    { key: 'ArriveBeforeMinutes', label: 'Có mặt trước giờ dự kiến', unit: 'phút', min: 0, max: 60,
      desc: 'Giờ có mặt tại quầy báo cho bệnh nhân = giờ dự kiến − giá trị này.' },
    { key: 'LateGraceMinutes', label: 'Cho phép đến trễ', unit: 'phút', min: 0, max: 120,
      desc: 'Check-in trễ không quá số phút này so với giờ dự kiến vẫn xếp theo số; trễ hơn thì xếp theo giờ check-in. Mặc định 0: luôn xếp theo giờ muộn hơn trong hai mốc.' },
    { key: 'LateCheckinCutoffMinutes', label: 'Ngừng nhận người đến trễ trước khi hết buổi', unit: 'phút', min: 0, max: 120,
      desc: 'Trong khoảng này cuối buổi, quầy từ chối bệnh nhân đã quá giờ dự kiến (người đúng giờ vẫn được nhận).' },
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
  if (!f) return <div className="space-y-3"><Skeleton h={40} /><Skeleton h={260} /></div>;

  const rows = DEFS.flatMap((g) => g.items.map((d, i) => ({ ...d, group: g.group, first: i === 0, span: g.items.length })));
  return (
    <div>
      <PageHeader crumb="Hệ thống" title="Tham số hệ thống" meta="Áp dụng ngay cho các buổi đang diễn ra"
        actions={<>
          {changed.length > 0 && <Button variant="secondary" onClick={() => setF({ ...settings.data })}>Hoàn tác</Button>}
          <Button loading={busy === 'save'} disabled={!changed.length || anyErr} onClick={save}>Lưu{changed.length ? ` (${changed.length})` : ''}</Button>
        </>} />
      {String(settings.data.LateGraceMinutes) !== '0' && (
        <Alert tone="warning" className="mb-3" title={`“Cho phép đến trễ” đang là ${settings.data.LateGraceMinutes} phút`}>
          Quy trình đã chốt dùng 0 phút: người đến sau giờ hẹn xếp theo giờ check-in, không giữ chỗ. Giá trị khác 0 làm người đến trễ vẫn chen trước người đúng giờ.
        </Alert>
      )}
      <div className="overflow-x-auto rounded-md border border-line bg-white">
        <table className="w-full min-w-[760px] border-collapse text-[13.5px]">
          <thead>
            <tr className="h-[34px] bg-[#f4f7fa] text-left text-xs font-semibold text-ink-2">
              <th className="w-[150px] border-b border-line px-3">Nhóm</th>
              <th className="border-b border-line px-3">Tên · mô tả</th>
              <th className="w-[170px] border-b border-line px-3">Giá trị</th>
              <th className="w-[100px] border-b border-line px-3">Cho phép</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => {
              const err = errOf(d);
              const dirty = String(f[d.key]) !== String(settings.data[d.key]);
              return (
                <tr key={d.key} className={cn('border-b border-line last:border-b-0', dirty && 'bg-warning-tint/60')}>
                  {d.first && <td rowSpan={d.span} className="border-r border-line bg-white px-3 py-2.5 align-top text-[13px] font-medium text-ink-2">{d.group}</td>}
                  <td className="px-3 py-2.5 align-top">
                    <label htmlFor={`cfg-${d.key}`} className="font-medium" title={`Mã tham số: ${d.key}`}>{d.label}</label>
                    {dirty && <span className="ml-2 text-[11.5px] font-medium text-warning">Đã sửa · giá trị cũ {settings.data[d.key]}</span>}
                    <p className="mt-0.5 max-w-xl text-xs leading-snug text-ink-2">{d.desc}</p>
                  </td>
                  <td className="px-3 py-2 align-top">
                    <div className="relative w-36">
                      <input id={`cfg-${d.key}`} type="number" min={d.min} max={d.max} value={f[d.key] ?? ''} onChange={(e) => setF((s) => ({ ...s, [d.key]: e.target.value }))}
                        aria-invalid={!!err || undefined}
                        className={cn(INPUT, 'num h-[30px] pl-2.5 pr-12 text-right font-medium', err && 'border-danger focus:border-danger focus:ring-danger/15')} />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-ink-3">{d.unit}</span>
                    </div>
                    {err && <p className="mt-1 text-xs text-danger">{err}</p>}
                  </td>
                  <td className="num px-3 py-2.5 align-top text-[13px] text-ink-2">{d.min} – {d.max}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
