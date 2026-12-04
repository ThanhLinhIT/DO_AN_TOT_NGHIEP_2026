import { clinicName, serverNow } from '../lib/serverClock.js';
import { ageGender, fmtDate, fmtDow, fmtTime, parseLocal, queueNo, SESSION_LABEL } from '../lib/format.js';

/** Giờ nên có mặt tại quầy; đã qua (đăng ký ngay trong buổi) thì người bệnh check-in ngay. */
export function arriveText(appt) {
  return parseLocal(appt.arriveAt) <= serverNow() ? 'ngay bây giờ' : fmtTime(appt.arriveAt);
}

/** Phiếu hẹn (xem trước + bản in 80mm). */
export function AppointmentSlip({ appt, patient, print }) {
  const dash = print ? { borderTop: '1px dashed #000', margin: '6px 0' } : undefined;
  const Line = () => (print ? <div style={dash} /> : <div className="my-2 border-t border-dashed border-[#9aa6b2]" />);
  const body = (
    <>
      <div style={print ? { fontSize: 15, fontWeight: 700 } : undefined} className={print ? undefined : 'text-[13px] font-bold tracking-wide'}>{clinicName().toUpperCase()}</div>
      <div style={print ? { fontSize: 11 } : undefined} className={print ? undefined : 'text-[10.5px]'}>{appt.source === 'Counter' ? 'PHIẾU HẸN KHÁM · ĐĂNG KÝ TẠI QUẦY' : 'PHIẾU HẸN KHÁM'}</div>
      <Line />
      <div style={print ? { fontSize: 12 } : undefined} className={print ? undefined : 'text-xs'}>{appt.specialtyName.toUpperCase()}</div>
      <div style={print ? { fontSize: 56, fontWeight: 800, lineHeight: 1.05 } : undefined}
        className={print ? undefined : 'num text-[52px] font-extrabold leading-[1.05]'}>{queueNo(appt.bookingNo)}</div>
      <div style={print ? { fontSize: 13, fontWeight: 700 } : undefined} className={print ? undefined : 'text-[12.5px] font-bold'}>
        Buổi {SESSION_LABEL[appt.session].toLowerCase()} {fmtDow(appt.date)} {fmtDate(appt.date)}
      </div>
      <Line />
      <div style={print ? { fontSize: 12, textAlign: 'left' } : undefined} className={print ? undefined : 'text-left font-mono text-[11px] leading-relaxed'}>
        <div>Người bệnh: <b>{patient.fullName}</b></div>
        {(patient.age != null || patient.gender) && <div>{ageGender(patient.age, patient.gender)}</div>}
        <div>Mã lịch hẹn: <b>{appt.code}</b></div>
        <div>Có mặt tại quầy: <b>{arriveText(appt)}</b></div>
      </div>
      <Line />
      <div style={print ? { fontSize: 11 } : undefined} className={print ? undefined : 'text-[10px] leading-snug'}>
        Đưa mã lịch hẹn này cho quầy tiếp nhận để check-in. Sau khi check-in, theo dõi số trên màn hình trước phòng khám và chú ý loa gọi số.
      </div>
    </>
  );
  return print
    ? <div className="print-only print-ticket" style={{ fontFamily: 'Arial, sans-serif', color: '#000', textAlign: 'center' }}>{body}</div>
    : <div className="mx-auto w-[252px] bg-white px-4 pb-4 pt-3.5 text-center text-[#111] shadow-[0_1px_2px_rgba(0,0,0,.08),0_0_0_1px_#e1e6eb]" style={{ fontFamily: 'Arial, sans-serif' }}>{body}</div>;
}

