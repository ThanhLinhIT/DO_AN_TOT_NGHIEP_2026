// Thành phần dùng chung về cận lâm sàng: chọn dịch vụ (bác sĩ), chi tiết chỉ định, tải file kết quả (KTV).
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { Button, CheckMark, Code, Modal, SearchInput, Spinner, StatusBadge, cn } from '../../ui/kit.jsx';
import { DataTable } from '../../ui/DataTable.jsx';
import { api } from '../../lib/api.js';
import { toastError } from '../../lib/hooks.js';
import { ageGender, fmtDate, fmtTime, queueNo } from '../../lib/format.js';
import { clinicName } from '../../lib/serverClock.js';

/* Chọn dịch vụ CLS từ danh mục: danh sách dạng bảng theo nhóm, gõ để lọc */
export function CLSPickerModal({ open, onClose, catalog = [], chosen = [], onAdd }) {
  const [sel, setSel] = useState([]);
  const [q, setQ] = useState('');
  useEffect(() => { if (open) { setSel([]); setQ(''); } }, [open]);

  const groups = [...new Set(catalog.map((c) => c.group))];
  const kw = q.trim().toLowerCase();
  const match = (c) => !kw || c.name.toLowerCase().includes(kw) || c.code.toLowerCase().includes(kw);

  return (
    <Modal open={open} onClose={onClose} width={600} title="Thêm chỉ định cận lâm sàng" subtitle="Danh mục dịch vụ đang cung cấp"
      footer={<>
        <span className="mr-auto text-[13px] text-ink-2">Đã chọn {sel.length}</span>
        <Button variant="secondary" onClick={onClose}>Hủy bỏ</Button>
        <Button disabled={!sel.length} onClick={() => { onAdd(catalog.filter((c) => sel.includes(c.id))); onClose(); }}>Thêm vào phiếu</Button>
      </>}>
      <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Gõ tên hoặc mã dịch vụ (VD: XN01, siêu âm)" className="w-full" data-autofocus />
      <div className="scroll-thin mt-2.5 max-h-[340px] overflow-y-auto rounded-md border border-line">
        {catalog.length === 0 && <div className="py-6 text-center text-[13px] text-ink-3">Danh mục dịch vụ CLS đang trống.</div>}
        {groups.map((g) => {
          const items = catalog.filter((c) => c.group === g && match(c));
          if (!items.length) return null;
          return (
            <div key={g}>
              <div className="sticky top-0 border-b border-line bg-[#f4f7fa] px-2.5 py-1.5 text-xs font-semibold text-ink-2">{g}</div>
              {items.map((c) => {
                const already = chosen.includes(c.id);
                const on = sel.includes(c.id);
                return (
                  <button key={c.id} type="button" disabled={already} aria-pressed={on}
                    onClick={() => setSel((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))}
                    className={cn('flex w-full items-center gap-2.5 border-b border-line px-2.5 py-1.5 text-left last:border-b-0',
                      on ? 'bg-primary-tint' : 'enabled:hover:bg-hover', already && 'opacity-55')}>
                    <CheckMark on={on || already} />
                    <span className="w-14 font-mono text-[12.5px] text-ink-2">{c.code}</span>
                    <span className="min-w-0 flex-1 text-[13.5px]">{c.name}</span>
                    {already ? <span className="text-xs text-ink-3">đã có trong phiếu</span> : c.place && <span className="truncate text-xs text-ink-3">{c.place}</span>}
                  </button>
                );
              })}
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
  return (
    <Modal open={open} onClose={onClose} width={sent ? 720 : 620}
      title={sent ? 'Chi tiết chỉ định cận lâm sàng' : 'Gửi chỉ định và chuyển chờ kết quả?'}
      subtitle={`${slipNo ? `Phiếu ${slipNo} · ` : ''}Số ${queueNo(visit.queueNumber)} · ${visit.patientName}${orderedAt ? ` · lúc ${fmtTime(orderedAt)}` : ''}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{sent ? 'Đóng' : 'Xem lại'}</Button>
        {sent && visit.appointmentCode && <Button variant="outline" icon="invoice" onClick={() => window.print()}>In phiếu chỉ định</Button>}
        {onConfirm && <Button icon="check" loading={busy} onClick={onConfirm}>Gửi chỉ định</Button>}
      </>}>
      <DataTable minWidth={0} rowKey={(o) => o.id ?? o.clsServiceId} rows={orders} columns={[
        { key: 'code', label: 'Mã', width: 64, render: (o) => <Code>{o.code}</Code> },
        { key: 'name', label: 'Dịch vụ', wrap: true, render: (o) => <div><div className="font-medium">{o.name}</div>{o.note && <div className="text-xs text-ink-2">{o.note}</div>}</div> },
        ...(sent ? [] : [{ key: 'group', label: 'Nhóm', width: 140, wrap: true, render: (o) => <span className="text-[12.5px] text-ink-2">{o.group}</span> }]),
        { key: 'place', label: 'Nơi thực hiện', width: 170, wrap: true, render: (o) => <span className="text-[12.5px] text-ink-2">{o.place || '—'}</span> },
        ...(sent ? [{ key: 'st', label: 'Tình trạng', width: 130, render: (o) => <StatusBadge map="cls" value={o.status} size="sm" /> }] : []),
      ]} />
      {visit.allergyNote && <div className="mt-2.5 text-[13px] text-danger"><b className="font-semibold">Dị ứng:</b> {visit.allergyNote.replace(/^Dị ứng\s*/i, '')} — gửi kèm chỉ định.</div>}
      {!sent && (
        <p className="mt-2.5 text-[13px] leading-relaxed text-ink-2">
          Bệnh nhân rời hàng đợi để đi làm cận lâm sàng và nhận thông báo trên ứng dụng kèm nơi thực hiện.
          Kỹ thuật viên trả kết quả cho từng chỉ định; khi đủ kết quả, bệnh nhân tự về cuối hàng đợi của bạn.
          Nội dung khám đã nhập được lưu lại; bạn có thể gọi bệnh nhân tiếp theo ngay.
        </p>
      )}
      {sent && visit.appointmentCode && <PrintClsSlip visit={visit} orders={orders} slipNo={slipNo} orderedAt={orderedAt} />}
    </Modal>
  );
}

/**
 * Phiếu chỉ định cận lâm sàng in cho người bệnh (A5): nơi thực hiện từng chỉ định, mã lịch hẹn để kỹ thuật viên tiếp nhận,
 * và hướng dẫn quay lại phòng khám — người bệnh không có ứng dụng theo dõi bằng phiếu này, màn hình cửa phòng và loa gọi số.
 */
export function PrintClsSlip({ visit, orders, slipNo, orderedAt }) {
  const cell = { border: '1px solid #000', padding: '4px 6px', textAlign: 'left', verticalAlign: 'top' };
  return (
    <div className="print-only" style={{ width: '140mm', fontFamily: 'Arial, sans-serif', fontSize: 12, color: '#000' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{clinicName().toUpperCase()}</b><span>Số phiếu: {slipNo || '—'}</span></div>
      <h2 style={{ textAlign: 'center', margin: '8px 0', fontSize: 16 }}>PHIẾU CHỈ ĐỊNH CẬN LÂM SÀNG</h2>
      <div>Người bệnh: <b>{visit.patientName}</b>{(visit.patientAge != null || visit.patientGender) && ` — ${ageGender(visit.patientAge, visit.patientGender)}`} · Mã BN: {visit.patientCode}</div>
      <div>Mã lịch hẹn: <b style={{ fontSize: 14 }}>{visit.appointmentCode || '—'}</b> · Số khám: <b>{queueNo(visit.queueNumber)}</b></div>
      <div>Khoa {visit.specialtyName} · BS. {visit.doctorName}{visit.doctorRoom ? ` · ${visit.doctorRoom}` : ''} · {fmtDate(visit.date)}{orderedAt ? ` ${fmtTime(orderedAt)}` : ''}</div>
      {visit.allergyNote && <div><b>Dị ứng:</b> {visit.allergyNote}</div>}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
        <thead><tr><th style={cell}>STT</th><th style={cell}>Chỉ định</th><th style={cell}>Nơi thực hiện</th></tr></thead>
        <tbody>
          {orders.map((o, i) => (
            <tr key={o.id ?? o.clsServiceId}>
              <td style={cell}>{i + 1}</td>
              <td style={cell}>{o.name}{o.note ? ` — ${o.note}` : ''}</td>
              <td style={cell}>{o.place || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ marginTop: 8 }}>Đưa phiếu này cho kỹ thuật viên tại từng nơi thực hiện (kỹ thuật viên nhập mã lịch hẹn).</div>
      <div style={{ marginTop: 4, fontWeight: 700 }}>
        Làm xong, quay lại {visit.doctorRoom || 'phòng khám'} (BS. {visit.doctorName}), ngồi chờ và theo dõi SỐ {queueNo(visit.queueNumber)} trên màn hình trước phòng khám, chú ý loa gọi số.
      </div>
      <div style={{ marginTop: 24, textAlign: 'right' }}>Bác sĩ chỉ định<br /><br /><br /><b>{visit.doctorName}</b></div>
    </div>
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
      className={cn('flex items-center justify-center gap-2.5 rounded-md border border-dashed px-4 py-3 text-center transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
        over ? 'border-primary bg-primary-tint' : 'border-line-strong bg-subtle hover:border-primary/60 hover:bg-hover', uploading ? 'cursor-wait' : 'cursor-pointer')}>
      <input ref={input} type="file" accept={ACCEPT} multiple hidden
        onChange={(e) => { if (e.target.files.length) onFiles([...e.target.files]); e.target.value = ''; }} />
      {uploading ? <Spinner className="size-4 text-primary" /> : <Icon name="upload" size={17} className={over ? 'text-primary' : 'text-ink-2'} />}
      <span className="text-[13.5px] font-medium">{uploading ? 'Đang tải lên…' : 'Chọn file hoặc kéo thả vào đây'}</span>
      <span className="text-xs text-ink-3">PDF, JPG, PNG · tối đa {maxMb} MB mỗi file</span>
    </div>
  );
}

/** Tải lần lượt nhiều file lên một địa chỉ (VD: /cls/orders/{id}/files); trả danh sách file đã lưu. */
export async function uploadFiles(url, files) {
  const saved = [];
  for (const f of files) {
    try {
      saved.push(await api.upload(url, f));
    } catch (e) {
      toastError(e, `Không tải lên được “${f.name}”`);
    }
  }
  return saved;
}
