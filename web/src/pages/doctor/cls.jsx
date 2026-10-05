// Thành phần dùng chung cho màn bác sĩ: chọn dịch vụ CLS, chi tiết chỉ định, tải file KQ CLS.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { Badge, Button, CheckMark, Modal, SearchInput, Spinner, cn } from '../../ui/kit.jsx';
import { api } from '../../lib/api.js';
import { toastError } from '../../lib/hooks.js';
import { fmtTime, queueNo } from '../../lib/format.js';

/* Chọn dịch vụ CLS từ danh mục */
export function CLSPickerModal({ open, onClose, catalog = [], chosen = [], onAdd }) {
  const [sel, setSel] = useState([]);
  const [q, setQ] = useState('');
  useEffect(() => { if (open) { setSel([]); setQ(''); } }, [open]);

  const groups = [...new Set(catalog.map((c) => c.group))];
  const kw = q.trim().toLowerCase();
  const match = (c) => !kw || c.name.toLowerCase().includes(kw) || c.code.toLowerCase().includes(kw);

  return (
    <Modal open={open} onClose={onClose} width={560} title="Chọn chỉ định cận lâm sàng" subtitle="Danh mục dịch vụ đang cung cấp"
      footer={<>
        <span className="mr-auto text-[13px] text-ink-2">{sel.length ? `Đã chọn ${sel.length} dịch vụ` : 'Chọn một hoặc nhiều dịch vụ'}</span>
        <Button variant="secondary" onClick={onClose}>Hủy bỏ</Button>
        <Button disabled={!sel.length} icon="plus" onClick={() => { onAdd(catalog.filter((c) => sel.includes(c.id))); onClose(); }}>Thêm chỉ định</Button>
      </>}>
      <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên hoặc mã dịch vụ…" className="w-full" data-autofocus />
      <div className="mt-4 space-y-4">
        {catalog.length === 0 && <div className="py-6 text-center text-sm text-ink-3">Danh mục dịch vụ CLS đang trống.</div>}
        {groups.map((g) => {
          const items = catalog.filter((c) => c.group === g && match(c));
          if (!items.length) return null;
          return (
            <div key={g}>
              <div className="mb-2 text-xs text-ink-2">{g}</div>
              <div className="space-y-1.5">
                {items.map((c) => {
                  const already = chosen.includes(c.id);
                  const on = sel.includes(c.id);
                  return (
                    <button key={c.id} type="button" disabled={already} aria-pressed={on}
                      onClick={() => setSel((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))}
                      className={cn('rounded-lg flex w-full items-center gap-3 border px-3 py-2.5 text-left transition-colors',
                        on ? 'border-primary bg-primary-tint' : 'border-line bg-white hover:bg-hover', already && 'opacity-55')}>
                      <CheckMark on={on || already} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{c.name}</span>
                        {c.place && <span className="block text-xs text-ink-2">{c.place}</span>}
                      </span>
                      {already && <span className="text-[11px] text-ink-3">đã chọn</span>}
                      <span className="font-mono text-xs text-ink-2">{c.code}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

/* Chi tiết chỉ định (đã gửi) hoặc xác nhận gửi (onConfirm) */
export function CLSSlipModal({ open, onClose, visit, orders = [], slipNo, orderedAt, onConfirm, busy }) {
  if (!open || !visit) return null;
  const sent = !onConfirm;
  const groups = [...new Set(orders.map((o) => o.group))];
  return (
    <Modal open={open} onClose={onClose} width={560}
      title={sent ? 'Chi tiết chỉ định cận lâm sàng' : 'Gửi chỉ định và chuyển chờ kết quả?'}
      subtitle={`${slipNo ? `Phiếu ${slipNo} · ` : ''}Số ${queueNo(visit.queueNumber)} · ${visit.patientName}${orderedAt ? ` · lúc ${fmtTime(orderedAt)}` : ''}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{sent ? 'Đóng' : 'Xem lại'}</Button>
        {onConfirm && <Button icon="check" loading={busy} onClick={onConfirm}>Gửi chỉ định</Button>}
      </>}>
      {!sent && (
        <p className="mb-4 text-sm leading-relaxed text-ink-2">
          Bệnh nhân <b className="text-ink">rời hàng đợi</b> để đi làm cận lâm sàng và nhận <b className="text-ink">thông báo trên ứng dụng</b> kèm nơi thực hiện.
          Nội dung khám đã nhập được lưu lại; bạn có thể gọi bệnh nhân tiếp theo ngay.
        </p>
      )}
      <div className="space-y-3">
        {groups.map((g) => {
          const items = orders.filter((o) => o.group === g);
          return (
            <div key={g} className="rounded-lg overflow-hidden border border-line">
              <div className="flex items-center gap-2 border-b border-line bg-subtle px-3 py-2">
                <Icon name="cls" size={15} className="text-primary" />
                <span className="flex-1 text-[13px] font-semibold">{g}</span>
                <Badge size="sm">{items.length} dịch vụ</Badge>
              </div>
              <ul className="divide-y divide-line">
                {items.map((o) => (
                  <li key={o.id ?? o.clsServiceId} className="flex items-center gap-3 px-3 py-2">
                    <span className="font-mono text-xs text-ink-2">{o.code}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold">{o.name}</div>
                      <div className="text-xs text-ink-2">{[o.place, o.note && `Ghi chú: ${o.note}`].filter(Boolean).join(' · ')}</div>
                    </div>
                    {sent && <Badge variant="green" icon="check" size="sm">Đã gửi</Badge>}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {visit.allergyNote && (
        <div className="mt-3 flex gap-2 bg-danger-tint px-3 py-2.5 text-[13px] text-danger">
          <Icon name="warning" size={15} className="mt-0.5 shrink-0" /><span>Dị ứng: <b>{visit.allergyNote}</b></span>
        </div>
      )}
    </Modal>
  );
}

const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

/** Chọn / kéo thả file → onFiles(File[]). Máy chủ kiểm tra loại & dung lượng. */
export function UploadZone({ onFiles, uploading, maxMb = 10 }) {
  const [over, setOver] = useState(false);
  const input = useRef(null);
  return (
    <div role="button" tabIndex={0} aria-label="Chọn file kết quả để tải lên"
      onClick={() => !uploading && input.current?.click()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click(); } }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!uploading && e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]); }}
      className={cn('rounded-lg border border-dashed px-4 py-5 text-center transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
        over ? 'border-primary bg-primary-tint' : 'border-line-strong bg-subtle hover:border-primary/60 hover:bg-hover', uploading ? 'cursor-wait' : 'cursor-pointer')}>
      <input ref={input} type="file" accept={ACCEPT} multiple hidden
        onChange={(e) => { if (e.target.files.length) onFiles([...e.target.files]); e.target.value = ''; }} />
      {uploading ? <Spinner className="size-5 text-primary" /> : <Icon name="upload" size={22} className={cn('mx-auto', over ? 'text-primary' : 'text-ink-2')} />}
      <div className="mt-2 text-sm font-semibold">{uploading ? 'Đang tải lên…' : 'Chọn file hoặc kéo thả vào đây'}</div>
      <div className="mt-0.5 text-xs text-ink-2">PDF, JPG, PNG · tối đa {maxMb} MB mỗi file</div>
    </div>
  );
}

/** Tải lần lượt nhiều file lên một lượt khám; trả danh sách file đã lưu. */
export async function uploadFiles(visitId, files) {
  const saved = [];
  for (const f of files) {
    try {
      saved.push(await api.upload(`/doctor/visits/${visitId}/files`, f));
    } catch (e) {
      toastError(e, `Không tải lên được “${f.name}”`);
    }
  }
  return saved;
}
