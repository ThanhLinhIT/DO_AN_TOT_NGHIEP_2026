import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useLoad, useNow } from '../../lib/hooks.js';
import { useQueueHub } from '../../lib/useQueueHub.js';
import { fmtLongDate, fmtTime, queueNo, SESSION_LABEL } from '../../lib/format.js';
import { clinicName, onServerClock, serverNow, syncServerClock } from '../../lib/serverClock.js';
import { cn } from '../../ui/kit.jsx';

/**
 * Màn hình gọi số ở sảnh chờ (mở toàn màn hình trên TV, đăng nhập bằng tài khoản tiếp nhận).
 * Chỉ hiện số thứ tự, phòng, tên bác sĩ — không hiện họ tên người bệnh.
 * Bác sĩ gọi / gọi lại → sự kiện CallAnnounced → hiện ô "Mời số" lớn + âm báo + đọc loa bằng giọng tiếng Việt của trình duyệt.
 */

const HIGHLIGHT_MS = 12_000;

/** Âm báo hai nốt "ding dong" bằng Web Audio (không cần tệp âm thanh). */
function playChime(ctx) {
  if (!ctx) return Promise.resolve();
  const notes = [[880, 0], [660, 0.38]];
  notes.forEach(([freq, at]) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const t = ctx.currentTime + at;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.75);
  });
  return new Promise((r) => setTimeout(r, 1100));
}

function pickVietnameseVoice() {
  const voices = window.speechSynthesis?.getVoices() || [];
  const vi = voices.filter((v) => v.lang?.toLowerCase().startsWith('vi'));
  // Ưu tiên giọng tự nhiên (Edge: "Microsoft HoaiMy Online (Natural)")
  return vi.find((v) => /natural|online/i.test(v.name)) || vi[0] || null;
}

function speak(text, voice) {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth || !voice) { resolve(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.9;
    u.onend = resolve;
    u.onerror = resolve;
    synth.speak(u);
    setTimeout(resolve, 15_000); // phòng khi trình duyệt không báo onend
  });
}

/** "Phòng 105 · Tầng 1" → "Phòng 105, Tầng 1" cho giọng đọc ngắt nghỉ tự nhiên. */
function callSentence(c) {
  const where = c.room ? `vào ${c.room.replace(/\s*·\s*/g, ', ')}` : `vào phòng khám bác sĩ ${c.doctorName}`;
  return `Mời số ${c.queueNumber}, ${where}.`;
}

/** Hàng đợi phát âm: câu đang đọc thì câu mới chờ, không đọc chồng. Mỗi lời gọi đọc hai lần. */
function useAnnouncer(enabled) {
  const queue = useRef([]);
  const busy = useRef(false);
  const audioCtx = useRef(null);
  const [voice, setVoice] = useState(null);

  useEffect(() => {
    const load = () => setVoice(pickVietnameseVoice());
    load();
    window.speechSynthesis?.addEventListener?.('voiceschanged', load);
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', load);
  }, []);

  const voiceRef = useRef(voice);
  const enabledRef = useRef(enabled);
  useEffect(() => { voiceRef.current = voice; enabledRef.current = enabled; }, [voice, enabled]);

  async function drain() {
    if (busy.current) return;
    busy.current = true;
    while (queue.current.length) {
      const c = queue.current.shift();
      if (!enabledRef.current) continue;
      await playChime(audioCtx.current);
      const text = callSentence(c);
      await speak(text, voiceRef.current);
      await new Promise((r) => setTimeout(r, 600));
      await speak(text, voiceRef.current);
      await new Promise((r) => setTimeout(r, 800));
    }
    busy.current = false;
  }

  return {
    voice,
    /** Gọi trong sự kiện bấm nút: trình duyệt chỉ cho phát âm thanh sau thao tác của người dùng. */
    unlock() {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx && !audioCtx.current) audioCtx.current = new Ctx();
      audioCtx.current?.resume?.();
      if (window.speechSynthesis && voiceRef.current) {
        const u = new SpeechSynthesisUtterance(' ');
        u.volume = 0;
        window.speechSynthesis.speak(u);
      }
    },
    announce(c) { queue.current.push(c); drain(); },
    test() { queue.current.push({ queueNumber: 1, room: 'Phòng 101 · Tầng 1', doctorName: '' }); drain(); },
  };
}

function Clock() {
  const now = useNow(1000);
  return (
    <div className="text-right leading-tight">
      <div className="num text-[34px] font-semibold tracking-tight">{fmtTime(now)}</div>
      <div className="text-[15px] text-white/70">{fmtLongDate(now)}</div>
    </div>
  );
}

function RoomTile({ room, flash }) {
  const examining = room.currentStatus === 'Examining';
  return (
    <div className={cn('flex flex-col rounded-lg border bg-white px-5 py-4 transition-colors',
      flash ? 'border-primary bg-primary-tint shadow-[inset_4px_0_0_var(--color-primary)]' : 'border-line')}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="truncate text-[22px] font-bold text-ink">{room.room || 'Phòng khám'}</div>
        <div className="shrink-0 text-[15px] text-ink-3">{room.specialtyName}</div>
      </div>
      <div className="truncate text-[16px] text-ink-2">BS. {room.doctorName}</div>
      <div className="mt-3 flex items-end gap-5">
        <div>
          <div className={cn('text-[13px] font-semibold tracking-wider', examining ? 'text-accent' : room.currentNumber ? 'text-primary' : 'text-ink-3')}>
            {room.currentNumber == null ? 'CHƯA GỌI' : examining ? 'ĐANG KHÁM' : 'ĐANG MỜI'}
          </div>
          <div className={cn('num text-[64px] font-bold leading-none tracking-tight', room.currentNumber == null ? 'text-line-strong' : 'text-ink')}>
            {room.currentNumber == null ? '--' : queueNo(room.currentNumber)}
          </div>
        </div>
        <div className="min-w-0 flex-1 pb-1">
          <div className="text-[13px] font-semibold tracking-wider text-ink-3">TIẾP THEO</div>
          <div className="num mt-1 flex flex-wrap gap-2 text-[26px] font-semibold text-ink-2">
            {room.next.length ? room.next.map((n) => <span key={n} className="rounded bg-subtle px-2">{queueNo(n)}</span>) : <span className="text-[18px] font-normal text-ink-3">—</span>}
          </div>
          <div className="mt-1 text-[14px] text-ink-3">{room.waitingCount} người đang chờ</div>
        </div>
      </div>
    </div>
  );
}

export default function DisplayPage() {
  const board = useLoad(() => api.get('/display/board'));
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [spotlight, setSpotlight] = useState(null); // lời gọi mới nhất đang được làm nổi bật
  const announcer = useAnnouncer(started && !muted);
  const [, rerender] = useState(0);

  // Trang nằm ngoài khung chính nên tự đồng bộ giờ máy chủ + tên cơ sở (đồng hồ, buổi khám khớp backend)
  useEffect(() => {
    const off = onServerClock(() => rerender((n) => n + 1));
    const sync = () => syncServerClock().catch(() => {});
    sync();
    const t = setInterval(sync, 10 * 60_000);
    return () => { off(); clearInterval(t); };
  }, []);

  const status = useQueueHub({
    QueueChanged: () => board.reload(),
    CallAnnounced: (c) => {
      board.reload();
      setSpotlight({ ...c, at: Date.now() });
      announcer.announce(c);
    },
  }, () => board.reload());

  // Hết thời gian nổi bật → trở về bảng thường
  useEffect(() => {
    if (!spotlight) return undefined;
    const t = setTimeout(() => setSpotlight(null), HIGHLIGHT_MS);
    return () => clearTimeout(t);
  }, [spotlight]);

  function start() {
    announcer.unlock();
    setStarted(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  }

  const b = board.data;
  const rooms = b?.rooms || [];
  const recent = b?.recentCalls || [];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-ink">
      <header className="flex shrink-0 items-center justify-between bg-nav px-8 py-3 text-white">
        <div>
          <div className="text-[26px] font-bold">{clinicName()}</div>
          <div className="text-[16px] text-white/70">
            Màn hình gọi số{b?.session ? ` · Buổi ${SESSION_LABEL[b.session].toLowerCase()}` : ''}
            {status !== 'connected' && <span className="ml-3 rounded bg-warning px-2 py-0.5 text-[13px] font-semibold text-white">Đang kết nối lại…</span>}
          </div>
        </div>
        <Clock />
      </header>

      <main className="flex min-h-0 flex-1 gap-6 p-6">
        {/* Ô lớn: lời gọi mới nhất */}
        <section className={cn('flex w-[38%] shrink-0 flex-col items-center justify-center rounded-xl border-2 px-6 text-center transition-colors',
          spotlight ? 'border-primary bg-primary text-white' : 'border-line bg-white')}>
          {spotlight || recent[0] ? (() => {
            const c = spotlight || recent[0];
            return (
              <>
                <div className={cn('text-[30px] font-semibold tracking-wide', spotlight ? 'text-white/85' : 'text-ink-3')}>
                  {spotlight ? (spotlight.recall ? 'MỜI LẠI SỐ' : 'MỜI SỐ') : 'VỪA GỌI'}
                </div>
                <div className={cn('num font-bold leading-none tracking-tight', spotlight ? 'text-[220px]' : 'text-[160px] text-ink')}>{queueNo(c.queueNumber)}</div>
                <div className={cn('mt-4 text-[40px] font-bold', !spotlight && 'text-ink')}>{c.room || 'Phòng khám'}</div>
                <div className={cn('mt-1 text-[24px]', spotlight ? 'text-white/85' : 'text-ink-2')}>BS. {c.doctorName}</div>
              </>
            );
          })() : (
            <div className="text-[26px] text-ink-3">Chưa có số nào được gọi trong buổi</div>
          )}
        </section>

        {/* Các phòng khám */}
        <section className="min-w-0 flex-1 overflow-hidden">
          {b && !b.session && <div className="flex h-full items-center justify-center text-[28px] text-ink-3">Ngoài giờ khám</div>}
          {b?.session && rooms.length === 0 && <div className="flex h-full items-center justify-center text-[26px] text-ink-3">Chưa có bác sĩ trực trong buổi</div>}
          <div className={cn('grid gap-4', rooms.length > 4 ? 'grid-cols-3' : 'grid-cols-2')}>
            {rooms.map((r) => <RoomTile key={r.doctorId} room={r} flash={spotlight?.doctorId === r.doctorId} />)}
          </div>
        </section>
      </main>

      <footer className="flex h-14 shrink-0 items-center gap-6 border-t border-line bg-white px-8 text-[18px]">
        <span className="shrink-0 font-semibold text-ink-3">Đã gọi gần đây</span>
        <div className="flex min-w-0 flex-1 gap-6 overflow-hidden whitespace-nowrap">
          {recent.map((c) => (
            <span key={`${c.visitId}-${c.calledAt}`} className="num text-ink-2">
              <b className="text-ink">{queueNo(c.queueNumber)}</b> → {c.room || `BS. ${c.doctorName}`} <span className="text-ink-3">{fmtTime(c.calledAt)}</span>
            </span>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-3 text-[14px]">
          {started && !announcer.voice && <span className="text-warning">Máy chưa có giọng đọc tiếng Việt — chỉ phát âm báo</span>}
          {started && (
            <button type="button" className="rounded border border-line px-3 py-1 text-ink-2 hover:bg-hover" onClick={() => setMuted((m) => !m)}>
              {muted ? 'Bật loa' : 'Tắt loa'}
            </button>
          )}
          {started && !muted && (
            <button type="button" className="rounded border border-line px-3 py-1 text-ink-2 hover:bg-hover" onClick={() => announcer.test()}>Thử loa</button>
          )}
          <Link to="/" className="text-ink-3 no-underline hover:text-ink">Thoát</Link>
        </div>
      </footer>

      {!started && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-nav/80">
          <div className="w-[520px] rounded-xl bg-white p-8 text-center">
            <div className="text-[24px] font-bold">Màn hình gọi số</div>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
              Bấm <b>Bắt đầu</b> để bật âm thanh và chuyển sang toàn màn hình. Trình duyệt chỉ cho phát loa sau khi có người bấm.
              Nên dùng Microsoft Edge hoặc Chrome có kết nối mạng để có giọng đọc tiếng Việt.
            </p>
            <button type="button" autoFocus onClick={start}
              className="mt-6 rounded-md bg-primary px-8 py-3 text-[17px] font-semibold text-white hover:bg-primary-hover">
              Bắt đầu
            </button>
            <div className="mt-3 text-[13px] text-ink-3">Giờ máy chủ: {fmtTime(serverNow())}</div>
          </div>
        </div>
      )}
    </div>
  );
}
