import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useLoad, useNow } from '../../lib/hooks.js';
import { useQueueHub } from '../../lib/useQueueHub.js';
import { fmtLongDate, fmtTime, queueNo } from '../../lib/format.js';
import { onServerClock, serverNow, syncServerClock } from '../../lib/serverClock.js';

const QUEUE_ROWS = 8; // số dòng danh sách chờ hiện trên màn hình
import { cn } from '../../ui/kit.jsx';

/**
 * Màn hình cửa phòng khám: TV nhỏ / máy tính bảng treo cạnh cửa một phòng (lễ tân mở bằng tài khoản tiếp nhận, chọn phòng một lần;
 * phòng lưu trên đường dẫn ?doctor=ID nên đánh dấu trang là lần sau mở thẳng).
 * Người bệnh check-in xong đi thẳng tới cửa phòng ngồi chờ; màn hình chỉ hiện phòng đó: số đang mời, các số tiếp theo, số người chờ.
 * Không hiện họ tên người bệnh. Bác sĩ phòng này gọi / gọi lại → CallAnnounced → "MỜI SỐ" nổi bật + âm báo + đọc loa.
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
      <div className="num text-[5vh] font-semibold tracking-tight">{fmtTime(now)}</div>
      <div className="text-[2.2vh] text-white/70">{fmtLongDate(now)}</div>
    </div>
  );
}

/** Màn hình chọn phòng (lần đầu mở trên máy treo ở cửa phòng). */
function PickRoom({ rooms, onPick }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-nav/80">
      <div className="w-[640px] rounded-xl bg-white p-8">
        <div className="text-[24px] font-bold">Màn hình cửa phòng khám</div>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
          Chọn phòng mà màn hình này treo trước cửa. Bấm chọn cũng bật âm thanh và chuyển sang toàn màn hình.
          Nên dùng Microsoft Edge hoặc Chrome có kết nối mạng để có giọng đọc tiếng Việt.
        </p>
        {rooms.length === 0 && <div className="mt-6 text-ink-3">Chưa có bác sĩ trực trong buổi.</div>}
        <div className="mt-6 grid grid-cols-2 gap-3">
          {rooms.map((r) => (
            <button key={r.doctorId} type="button" onClick={() => onPick(r.doctorId)}
              className="rounded-md border border-line px-4 py-3 text-left hover:border-primary hover:bg-primary-tint">
              <div className="text-[18px] font-bold text-ink">{r.room || 'Phòng khám'}</div>
              <div className="text-[14px] text-ink-2">BS. {r.doctorName} · {r.specialtyName}</div>
            </button>
          ))}
        </div>
        <div className="mt-4 text-[13px] text-ink-3">Giờ máy chủ: {fmtTime(serverNow())}</div>
      </div>
    </div>
  );
}

export default function DisplayPage() {
  const board = useLoad(() => api.get('/display/board'));
  const [params, setParams] = useSearchParams();
  const doctorId = Number(params.get('doctor')) || null;
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [spotlight, setSpotlight] = useState(null); // lời gọi mới nhất của phòng này đang được làm nổi bật
  const announcer = useAnnouncer(started && !muted);
  const [, rerender] = useState(0);

  // Trang nằm ngoài khung chính nên tự đồng bộ giờ máy chủ (đồng hồ, buổi khám khớp backend)
  useEffect(() => {
    const off = onServerClock(() => rerender((n) => n + 1));
    const sync = () => syncServerClock().catch(() => {});
    sync();
    const t = setInterval(sync, 10 * 60_000);
    return () => { off(); clearInterval(t); };
  }, []);

  const doctorRef = useRef(doctorId);
  useEffect(() => { doctorRef.current = doctorId; }, [doctorId]);

  const status = useQueueHub({
    QueueChanged: () => board.reload(),
    CallAnnounced: (c) => {
      board.reload();
      if (c.doctorId !== doctorRef.current) return; // lời gọi của phòng khác
      setSpotlight({ ...c, at: Date.now() });
      announcer.announce(c);
    },
  }, () => board.reload());

  useEffect(() => {
    if (!spotlight) return undefined;
    const t = setTimeout(() => setSpotlight(null), HIGHLIGHT_MS);
    return () => clearTimeout(t);
  }, [spotlight]);

  function start(id) {
    announcer.unlock();
    if (id) setParams({ doctor: String(id) }, { replace: true });
    setStarted(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  }

  const b = board.data;
  const rooms = [...(b?.rooms || [])].sort((x, y) => (x.room || '').localeCompare(y.room || '', 'vi', { numeric: true }));
  const room = rooms.find((r) => r.doctorId === doctorId);
  const [roomNo, ...roomRest] = (room?.room || 'Phòng khám').split(' · ');
  // Lời gọi chỉ còn nổi bật khi người đó vẫn đang được mời (bác sĩ bấm "Có mặt" → chuyển ngay sang ĐANG KHÁM)
  const live = spotlight && room?.currentStatus === 'Called' && room.currentNumber === spotlight.queueNumber ? spotlight : null;
  const has = room?.currentNumber != null;
  const examining = room?.currentStatus === 'Examining';
  const label = live ? (live.recall ? 'MỜI LẠI SỐ' : 'MỜI SỐ') : has ? (examining ? 'ĐANG KHÁM' : 'ĐANG MỜI') : 'CHƯA GỌI SỐ';
  const number = live ? live.queueNumber : room?.currentNumber;
  const blue = live || (has && !examining);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-ink">
      {/* Phòng nào — đọc được từ cuối hành lang */}
      <header className="flex shrink-0 items-center justify-between bg-nav px-[3vw] py-[2vh] text-white">
        <div className="min-w-0">
          <div className="truncate text-[7vh] font-bold leading-none">{roomNo}</div>
          <div className="mt-[1vh] truncate text-[3vh] text-white/80">
            {[...roomRest, room?.specialtyName, room && `BS. ${room.doctorName}`].filter(Boolean).join(' · ')}
            {status !== 'connected' && <span className="ml-3 rounded bg-warning px-2 py-0.5 text-[1.8vh] font-semibold text-white">Đang kết nối lại…</span>}
          </div>
        </div>
        <Clock />
      </header>

      {b && !b.session && <div className="flex flex-1 items-center justify-center text-[5vh] text-ink-3">Ngoài giờ khám</div>}
      {b?.session && doctorId && !room && <div className="flex flex-1 items-center justify-center text-[5vh] text-ink-3">Phòng này không có bác sĩ trực buổi này</div>}

      {room && (
        <main className="grid min-h-0 flex-1 grid-cols-[1.35fr_1fr] gap-[2vw] px-[3vw] py-[3vh]">
          {/* Danh sách chờ khám: số + họ tên rút gọn, đúng thứ tự sẽ gọi */}
          <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-white">
            <div className="flex shrink-0 items-baseline justify-between border-b border-line bg-subtle px-[2vw] py-[1.6vh]">
              <div className="text-[3.4vh] font-bold text-ink">Danh sách chờ khám</div>
              <div className="text-[2.8vh] text-ink-2"><b className="num text-ink">{room.waitingCount}</b> người</div>
            </div>
            {room.queue.length === 0 ? (
              <div className="flex flex-1 items-center justify-center text-[3.6vh] text-ink-3">Chưa có người chờ</div>
            ) : (
              <div className="grid min-h-0 flex-1" style={{ gridTemplateRows: `repeat(${QUEUE_ROWS}, minmax(0, 1fr))` }}>
                {room.queue.slice(0, QUEUE_ROWS).map((q, i) => (
                  <div key={q.queueNumber} className={cn('flex items-center gap-[2vw] border-b border-line px-[2vw]', i === 0 && 'bg-primary-tint')}>
                    <span className={cn('num w-[7vw] shrink-0 text-[5vh] font-bold', i === 0 ? 'text-primary' : 'text-ink')}>{queueNo(q.queueNumber)}</span>
                    <span className="min-w-0 flex-1 truncate text-[4.2vh] font-semibold text-ink">{q.name}</span>
                    {i === 0 && <span className="shrink-0 text-[2.4vh] font-bold tracking-wide text-primary">KẾ TIẾP</span>}
                  </div>
                ))}
              </div>
            )}
            {room.waitingCount > QUEUE_ROWS && (
              <div className="shrink-0 border-t border-line px-[2vw] py-[1.2vh] text-[2.8vh] text-ink-2">và {room.waitingCount - QUEUE_ROWS} người nữa</div>
            )}
          </section>

          {/* Số đang mời */}
          <section className={cn('flex min-h-0 flex-col overflow-hidden rounded-xl border-[3px] bg-white text-center',
            live ? 'border-primary' : 'border-line')}>
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-[2vw]">
              <div className={cn('text-[5.5vh] font-bold tracking-wide', blue ? 'text-primary' : 'text-ink-3')}>{label}</div>
              <div className={cn('num font-bold leading-none tracking-tight', number != null ? 'text-[27vh]' : 'text-[18vh] font-normal text-line-strong',
                number != null && (blue ? 'text-primary' : 'text-ink'))}>
                {number != null ? queueNo(number) : '—'}
              </div>
              {room.currentName && number === room.currentNumber && <div className="mt-[1.5vh] max-w-full truncate text-[4.4vh] font-semibold text-ink">{room.currentName}</div>}
            </div>
          </section>
        </main>
      )}

      <footer className="flex shrink-0 items-center justify-end gap-3 px-[3vw] pb-[1.5vh] text-[14px]">
        {started && !announcer.voice && <span className="text-warning">Máy chưa có giọng đọc tiếng Việt — chỉ phát âm báo</span>}
        {started && (
          <button type="button" className="rounded border border-line bg-white px-3 py-1 text-ink-2 hover:bg-hover" onClick={() => setMuted((m) => !m)}>
            {muted ? 'Bật loa' : 'Tắt loa'}
          </button>
        )}
        {started && !muted && <button type="button" className="rounded border border-line bg-white px-3 py-1 text-ink-2 hover:bg-hover" onClick={() => announcer.test()}>Thử loa</button>}
        {started && <button type="button" className="rounded border border-line bg-white px-3 py-1 text-ink-2 hover:bg-hover" onClick={() => { setStarted(false); setParams({}, { replace: true }); }}>Đổi phòng</button>}
        <Link to="/" className="text-ink-3 no-underline hover:text-ink">Thoát</Link>
      </footer>

      {!started && (doctorId && room ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-nav/80">
          <div className="w-[520px] rounded-xl bg-white p-8 text-center">
            <div className="text-[24px] font-bold">Màn hình cửa {room.room}</div>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-2">Bấm <b>Bắt đầu</b> để bật âm thanh và chuyển sang toàn màn hình.</p>
            <button type="button" autoFocus onClick={() => start()}
              className="mt-6 rounded-md bg-primary px-8 py-3 text-[17px] font-semibold text-white hover:bg-primary-hover">Bắt đầu</button>
          </div>
        </div>
      ) : b && <PickRoom rooms={rooms} onPick={start} />)}
    </div>
  );
}
