// Xem file kết quả CLS: API trả nội dung base64 (lưu trong CSDL) → hiển thị ngay trong ứng dụng.
import { useEffect, useMemo } from 'react';
import { Button, ErrorNotice, Modal, Skeleton } from '../ui/kit.jsx';
import { api } from '../lib/api.js';
import { useLoad } from '../lib/hooks.js';
import { fmtSize } from '../lib/format.js';

const VIEW_TIMEOUT_MS = 120_000; // file tới MaxFileMb (mặc định 10 MB → ~13 MB base64)

/** base64 → Blob. PDF cần Blob URL: Chrome chặn mở PDF dạng data: URL. */
function base64ToBlob(base64, type) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Hộp thoại xem file. fileId = null → đóng. */
export function FileViewer({ fileId, onClose }) {
  const file = useLoad(() => (fileId ? api.get(`/files/${fileId}`, { timeout: VIEW_TIMEOUT_MS }) : Promise.resolve(null)), [fileId]);
  const f = file.data;
  const isPdf = f?.contentType === 'application/pdf';
  const isImage = f?.contentType?.startsWith('image/');

  // Blob URL dùng cho PDF và nút tải về; thu hồi khi đổi file / đóng để giải phóng bộ nhớ
  const url = useMemo(() => (f ? URL.createObjectURL(base64ToBlob(f.base64, f.contentType)) : null), [f]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  return (
    <Modal open={!!fileId} onClose={onClose} width={960} title={f?.fileName || 'Kết quả cận lâm sàng'}
      subtitle={f ? fmtSize(f.sizeBytes) : 'Đang tải…'}
      footer={<>
        {isPdf && <Button variant="secondary" icon="eye" disabled={!url} onClick={() => window.open(url, '_blank', 'noopener')}>Mở tab mới</Button>}
        {url && <a href={url} download={f.fileName} className="inline-flex h-9 items-center rounded-md border border-line-strong bg-white px-3.5 text-sm font-medium text-ink no-underline shadow-card hover:bg-hover">Tải về</a>}
        <Button onClick={onClose}>Đóng</Button>
      </>}>
      {file.error && <ErrorNotice error={file.error} onRetry={file.reload} />}
      {!f && !file.error && <Skeleton h={480} />}
      {isImage && <img src={`data:${f.contentType};base64,${f.base64}`} alt={f.fileName} className="mx-auto max-h-[70vh] max-w-full rounded-md border border-line object-contain" />}
      {isPdf && url && <iframe src={url} title={f.fileName} className="h-[70vh] w-full rounded-md border border-line" />}
      {f && !isPdf && !isImage && <p className="text-sm text-ink-2">Không xem trước được định dạng này. Dùng nút Tải về.</p>}
    </Modal>
  );
}
