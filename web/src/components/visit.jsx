// Hiển thị (chỉ đọc) nội dung một lượt khám: sinh hiệu, khám lâm sàng, CLS, kết luận, đơn thuốc.
import { useState } from 'react';
import { Alert, Code, Modal, Skeleton, StatusBadge, cn, ErrorNotice } from '../ui/kit.jsx';
import { api } from '../lib/api.js';
import { useLoad } from '../lib/hooks.js';
import { FileViewer } from './FileViewer.jsx';
import { fmtDate, fmtSize, fmtTime, SESSION_LABEL } from '../lib/format.js';

/** Đánh giá sinh hiệu người lớn (tham khảo nhanh — chỉ để tô màu cảnh báo, không thay thế đánh giá lâm sàng). */
export const VITALS = [
  { key: 'pulse', label: 'Mạch', unit: 'lần/phút', warn: (v) => v < 60 || v > 100 },
  { key: 'temperature', label: 'Nhiệt độ', unit: '°C', warn: (v) => v >= 37.5 || v < 35.5, fmt: (v) => String(v).replace('.', ',') },
  { key: 'bp', label: 'Huyết áp', unit: 'mmHg', warn: (_, e) => e.bpSystolic >= 140 || e.bpDiastolic >= 90 || e.bpSystolic < 90 },
  { key: 'respiratoryRate', label: 'Nhịp thở', unit: 'lần/phút', warn: (v) => v < 12 || v > 20 },
  { key: 'spO2', label: 'SpO₂', unit: '%', warn: (v) => v < 95 },
  { key: 'weightKg', label: 'Cân nặng', unit: 'kg', fmt: (v) => String(v).replace('.', ',') },
  { key: 'heightCm', label: 'Chiều cao', unit: 'cm', fmt: (v) => String(v).replace('.', ',') },
  { key: 'bmi', label: 'BMI', unit: '', warn: (v) => v < 18.5 || v >= 25, fmt: (v) => String(v).replace('.', ',') },
];
export function vitalValue(e, key) {
  if (key === 'bp') return e.bpSystolic != null && e.bpDiastolic != null ? `${e.bpSystolic}/${e.bpDiastolic}` : null;
  return e[key];
}

export function VitalsGrid({ exam, className }) {
  const shown = VITALS.filter((v) => vitalValue(exam, v.key) != null);
  if (!shown.length) return <div className={cn('text-sm text-ink-3', className)}>Chưa ghi nhận sinh hiệu.</div>;
  return (
    <div className={cn('grid grid-cols-2 gap-2 sm:grid-cols-4', className)}>
      {shown.map((v) => {
        const val = vitalValue(exam, v.key);
        const bad = v.warn?.(v.key === 'bp' ? null : Number(val), exam);
        return (
          <div key={v.key} className={cn('rounded-md border px-3 py-2', bad ? 'border-danger/30 bg-danger-tint' : 'border-line bg-subtle')}>
            <div className="text-[11px] font-semibold text-ink-3">{v.label}</div>
            <div className={cn('num text-[17px] font-semibold', bad ? 'text-danger' : 'text-ink')}>
              {v.fmt ? v.fmt(val) : val}<span className="ml-1 text-xs font-medium text-ink-2">{v.unit}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Block({ title, children, empty = 'Không ghi nhận' }) {
  const has = children != null && children !== '' && children !== false;
  return (
    <section>
      <h4 className="mb-2 text-sm font-semibold">{title}</h4>
      {has ? <div className="whitespace-pre-wrap text-sm leading-relaxed">{children}</div> : <div className="text-sm text-ink-3">{empty}</div>}
    </section>
  );
}

export function FileLink({ f, onRemove }) {
  const [viewing, setViewing] = useState(false);
  const isPdf = /pdf/i.test(f.contentType || f.fileName);
  return (
    <div className="rounded-md flex items-center gap-3 border border-line bg-subtle px-3 py-2">
      <div className={cn('flex size-8 shrink-0 items-center justify-center text-[10px] font-semibold', isPdf ? 'bg-danger-tint text-danger' : 'bg-primary-tint text-primary')}>
        {isPdf ? 'PDF' : 'ẢNH'}
      </div>
      <button type="button" onClick={() => setViewing(true)} className="min-w-0 flex-1 text-left" title="Xem file">
        <div className="truncate text-[13px] font-medium text-primary hover:underline">{f.fileName}</div>
        <div className="text-xs text-ink-2">{fmtSize(f.sizeBytes)} · tải lên {fmtTime(f.uploadedAt)} {fmtDate(f.uploadedAt)}</div>
      </button>
      {onRemove}
      <FileViewer fileId={viewing ? f.id : null} onClose={() => setViewing(false)} />
    </div>
  );
}

/**
 * Kết quả cận lâm sàng theo từng chỉ định: trạng thái, nơi thực hiện, kết quả tóm tắt (hoặc lý do không thực hiện),
 * KTV trả kết quả và file đính kèm của chỉ định đó. File của bản cũ (không gắn chỉ định) hiện ở cuối.
 */
export function ClsOrderResults({ orders = [], files = [] }) {
  const loose = files.filter((f) => !orders.some((o) => o.id === f.clsOrderId));
  return (
    <div className="space-y-2">
      {orders.map((o) => {
        const mine = files.filter((f) => f.clsOrderId === o.id);
        return (
          <div key={o.id} className="rounded-md border border-line">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <Code>{o.code}</Code>
              <span className="min-w-0 flex-1 text-sm font-medium">{o.name}{o.note && <span className="ml-2 text-xs font-normal text-ink-2">({o.note})</span>}</span>
              <StatusBadge map="cls" value={o.status} size="sm" />
            </div>
            <div className="border-t border-line bg-subtle px-3 py-2 text-[13px]">
              {o.status === 'Pending' && <span className="text-ink-3">Người bệnh chưa đến {o.place || o.group}.</span>}
              {o.status === 'InProgress' && <span className="text-ink-2">Đang thực hiện tại {o.place || o.group} từ {fmtTime(o.startedAt)}{o.performedByName && ` · KTV ${o.performedByName}`}.</span>}
              {o.status === 'NotPerformed' && <span className="text-danger"><b className="font-semibold">Không thực hiện:</b> {o.resultNote}</span>}
              {o.status === 'Done' && (
                <>
                  {o.resultNote && <div className="whitespace-pre-wrap"><b className="font-semibold">Kết quả:</b> {o.resultNote}</div>}
                  <div className="text-xs text-ink-3">Trả lúc {fmtTime(o.completedAt)} {fmtDate(o.completedAt)}{o.performedByName && ` · KTV ${o.performedByName}`}</div>
                </>
              )}
              {mine.length > 0 && <div className="mt-2 space-y-1.5">{mine.map((f) => <FileLink key={f.id} f={f} />)}</div>}
            </div>
          </div>
        );
      })}
      {loose.length > 0 && <div className="space-y-1.5">{loose.map((f) => <FileLink key={f.id} f={f} />)}</div>}
    </div>
  );
}

/** Nội dung đầy đủ một lượt khám (VisitDetailDto). */
export function VisitDetailView({ v }) {
  const e = v.exam || {};
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
        <StatusBadge map="visit" value={v.status} />
        <span>{fmtDate(v.date)} · Buổi {SESSION_LABEL[v.session].toLowerCase()} · {v.specialtyName} · BS. {v.doctorName}</span>
        {v.completedAt && <span>· hoàn tất {fmtTime(v.completedAt)}</span>}
      </div>
      <section>
        <h4 className="mb-2 text-sm font-semibold">Sinh hiệu</h4>
        <VitalsGrid exam={e} />
      </section>
      <Block title="Triệu chứng / lý do khám">{e.symptoms}</Block>
      <Block title="Chẩn đoán sơ bộ">{e.diagnosis}</Block>
      {(v.clsOrders.length > 0 || v.clsFiles.length > 0) && (
        <section>
          <h4 className="mb-2 text-sm font-semibold">Cận lâm sàng {v.clsSlipNo && <span className="font-mono font-medium text-ink-3">· {v.clsSlipNo}</span>}</h4>
          <ClsOrderResults orders={v.clsOrders} files={v.clsFiles} />
        </section>
      )}
      <Block title="Kết luận">{e.conclusion && <span className="font-semibold">{e.conclusion}</span>}</Block>
      <Block title="Lời dặn">{e.advice}</Block>
      <Block title="Đơn thuốc">{e.prescription && <span className="rounded-md block border border-line bg-subtle px-3 py-2 font-mono text-[13px]">{e.prescription}</span>}</Block>
      {e.recheckDate && (
        <Alert tone="info" icon="calendar" title={`Hẹn tái khám ${fmtDate(e.recheckDate)}`}>{e.recheckNote}</Alert>
      )}
    </div>
  );
}

/** Hộp thoại xem một lượt khám cũ. url: endpoint trả VisitDetailDto. */
export function VisitDetailModal({ url, onClose }) {
  const d = useLoad(() => (url ? api.get(url) : Promise.resolve(null)), [url]);
  const v = d.data;
  return (
    <Modal open={!!url} onClose={onClose} width={720} title="Chi tiết lượt khám"
      subtitle={v ? `${v.patientCode} · ${v.patientName}${v.patientAge != null ? ` · ${v.patientAge} tuổi` : ''}` : 'Đang tải…'}>
      {d.error && <ErrorNotice error={d.error} />}
      {!v && !d.error && <div className="space-y-3"><Skeleton h={24} /><Skeleton h={80} /><Skeleton h={120} /></div>}
      {v && <VisitDetailView v={v} />}
    </Modal>
  );
}

