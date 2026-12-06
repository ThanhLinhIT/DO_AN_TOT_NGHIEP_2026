"""Mô phỏng sự kiện rời rạc (Monte Carlo) một buổi khám của một chuyên khoa.

So sánh hai quy trình:
  A. Truyền thống: bệnh nhân đến sớm lấy số tại quầy theo thứ tự đến, chờ khám theo thứ tự số (FIFO, hàng chung các bác sĩ).
  B. Đề xuất (hàng đợi hai giai đoạn, đúng quy tắc của hệ thống):
     - Khi đặt lịch: số thứ tự n, giờ dự kiến E_n = T0 + (n-1) * AVG / c; giờ có mặt = E_n - 5 phút.
     - Check-in bằng QR; phân cho bác sĩ mà người mới dự kiến được khám sớm nhất: giờ bác sĩ rảnh (theo giờ bắt đầu khám
       + thời gian khám TB, đã quá thì lấy hiện tại) + số người chờ × thời gian khám TB; hòa → ít người chờ → đang rảnh → mã nhỏ.
     - Quầy chỉ nhận check-in từ giờ bắt đầu buổi (07:30): người đến sớm hơn đứng chờ quầy mở.
     - Thứ tự trong hàng bác sĩ: QueuedAt = E_n nếu check-in không muộn hơn E_n + grace (grace = 5 phút), ngược lại = giờ check-in.
     - Bác sĩ rảnh thì gọi người đầu hàng đợi của chính mình (đúng hệ thống: không nhận người từ hàng bác sĩ khác).
       Đặt assign_eta=0 để chạy lại cách phân cũ (đếm số người chờ); takeover=1 chỉ để so sánh phương án đã bỏ.
Đo: thời gian chờ tại cơ sở (từ lúc đến đến lúc được gọi), số người có mặt tại sảnh, sai số giờ dự kiến so với giờ được gọi.
Mọi tham số là giả định, liệt kê ở PARAMS; kết quả là kết quả mô phỏng, không phải số liệu đo tại phòng khám.
"""
import json, math, random, statistics as st, sys

PARAMS = dict(
    doctors=2, per_doctor=20,           # 2 bác sĩ, ngưỡng 20 lượt/bác sĩ/buổi (40 lịch)
    t0=0.0, session_len=240.0,           # buổi 07:30–11:30 (phút tính từ 07:30)
    avg=10.0, cv=0.5,                    # thời gian khám ~ log-normal, trung bình 10 phút, hệ số biến thiên 0,5
    no_show=0.10,                        # 10% không đến
    late_frac=0.10, late_min=10, late_max=30,   # 10% đến trễ 10–30 phút so với giờ nên có mặt
    punct_sd=5.0,                        # người đúng giờ lệch ±5 phút (chuẩn) quanh giờ nên có mặt
    arrive_before=5.0,
    grace=5.0,                           # cho phép check-in trễ tối đa 5 phút sau giờ hẹn mà vẫn giữ lượt (LateGraceMinutes)
    # Quy trình truyền thống: đến trong khoảng 06:45–09:30 (đến sớm để lấy số), quầy 1 nhân viên, 2 phút/người
    trad_arr_from=-45.0, trad_arr_to=120.0, counter_svc=2.0,
    # Quy trình hai giai đoạn: thời gian check-in tại một quầy (phút/người). 0 = bỏ qua (kết quả chính);
    # > 0 = người bệnh xếp hàng check-in ở một quầy mở từ 07:30 rồi mới vào hàng đợi bác sĩ (phân tích độ nhạy).
    checkin_svc=0.0,
    assign_eta=1, takeover=0, pooled=0,
    reps=2000, seed=2026,
)


def lognorm(rng, mean, cv):
    s2 = math.log(1 + cv * cv)
    return rng.lognormvariate(math.log(mean) - s2 / 2, math.sqrt(s2))


def run_traditional(rng, P):
    n = P['doctors'] * P['per_doctor']
    show = [rng.random() >= P['no_show'] for _ in range(n)]
    arrivals = sorted(rng.uniform(P['trad_arr_from'], P['trad_arr_to']) for i in range(n) if show[i])
    # Quầy lấy số: 1 nhân viên, FIFO, mở lúc t0 - 30 (07:00)
    t = P['t0'] - 30
    regs = []
    for a in arrivals:
        t = max(t, a) + lognorm(rng, P['counter_svc'], 0.3)
        regs.append((a, t))
    # Khám: hàng chung FIFO theo số, c bác sĩ bắt đầu từ t0
    free = [P['t0']] * P['doctors']
    waits, calls = [], []
    for a, r in regs:  # regs đã theo thứ tự số
        k = min(range(P['doctors']), key=lambda j: free[j])
        call = max(free[k], r)
        free[k] = call + lognorm(rng, P['avg'], P['cv'])
        waits.append(call - a)
        calls.append((a, call))
    return waits, calls, max(free)


def run_proposed(rng, P):
    c, n = P['doctors'], P['doctors'] * P['per_doctor']
    pts = []
    for i in range(1, n + 1):
        E = P['t0'] + (i - 1) * P['avg'] / c
        if rng.random() < P['no_show']:
            continue
        arrive_at = E - P['arrive_before']
        if rng.random() < P['late_frac']:
            arr = arrive_at + rng.uniform(P['late_min'], P['late_max'])
        else:
            arr = arrive_at + rng.gauss(0, P['punct_sd'])
        pts.append(dict(no=i, E=E, arr=arr, svc=lognorm(rng, P['avg'], P['cv'])))
    # Check-in tại quầy: quầy chỉ nhận từ t0 (07:30, đúng giờ mở buổi như hệ thống); nếu có thời gian phục vụ thì một quầy FIFO
    pts.sort(key=lambda p: p['arr'])
    if P['checkin_svc'] > 0:
        t = P['t0']
        for p in pts:
            t = max(t, p['arr']) + lognorm(rng, P['checkin_svc'], 0.3)
            p['ci'] = t
    else:
        for p in pts:
            p['ci'] = max(p['arr'], P['t0'])
    # Mô phỏng theo thời gian: sự kiện check-in (đến) và sự kiện bác sĩ rảnh
    pts.sort(key=lambda p: p['ci'])
    queues = [[] for _ in range(c)]   # mỗi phần tử: (queuedAt, no, p)
    free_at = [P['t0']] * c            # thời điểm bác sĩ thực sự khám xong (hệ thống không biết)
    est_free = [P['t0']] * c           # hệ thống ước tính: giờ bắt đầu khám + thời gian khám TB
    ai = 0
    now = min(P['t0'], pts[0]['ci']) if pts else P['t0']
    done = 0
    while done < len(pts):
        # thời điểm sự kiện kế tiếp
        next_arr = pts[ai]['ci'] if ai < len(pts) else math.inf
        anyq = any(queues)
        can = [j for j in range(c) if queues[j] or (P['takeover'] and anyq)]
        next_free = min((max(free_at[j], P['t0'], now) for j in can), default=math.inf)
        if next_arr <= next_free:
            now = next_arr
            p = pts[ai]; ai += 1
            # phân bác sĩ ít người nhất: số người đang chờ + 1 nếu bác sĩ đang khám (bác sĩ rảnh được ưu tiên)
            if P['assign_eta']:
                busy = lambda j: free_at[j] > now
                k = min(range(c), key=lambda j: ((max(est_free[j], now) if busy(j) else now) + len(queues[j]) * P['avg'],
                                                 len(queues[j]), busy(j), j))
            else:
                k = min(range(c), key=lambda j: (len(queues[j]) + (1 if free_at[j] > now else 0), j))
            qa = p['E'] if p['ci'] <= p['E'] + P['grace'] else p['ci']
            queues[k].append((qa, p['no'], p))
            queues[k].sort(key=lambda x: (x[0], x[1]))
        else:
            now = next_free
            j = min(can, key=lambda j: (max(free_at[j], P['t0'], now), j))
            start = max(free_at[j], P['t0'], now)
            head = lambda: min((i for i in range(c) if queues[i]), key=lambda i: (queues[i][0][0], queues[i][0][1]))
            src = head() if P.get('pooled') else (j if queues[j] else head())
            _, _, p = queues[src].pop(0)
            p['call'] = start
            free_at[j] = start + p['svc']
            est_free[j] = start + P['avg']
            done += 1
    waits = [p['call'] - p['arr'] for p in pts]
    eta_err = [p['call'] - p['E'] for p in pts]
    return waits, eta_err, pts, max(free_at)


def present_count(intervals, step=1.0, t_from=-60, t_to=360):
    best = 0
    t = t_from
    while t <= t_to:
        best = max(best, sum(1 for a, b in intervals if a <= t < b))
        t += step
    return best


def main():
    P = dict(PARAMS)
    for kv in sys.argv[1:]:
        k, v = kv.split('=')
        P[k] = type(PARAMS[k])(float(v)) if isinstance(PARAMS[k], (int, float)) else v
    rng = random.Random(P['seed'])
    A_w, B_w, B_e, A_peak, B_peak, A_end, B_end = [], [], [], [], [], [], []
    for _ in range(P['reps']):
        w, calls, end = run_traditional(rng, P)
        A_w += w; A_end.append(end)
        A_peak.append(present_count(calls, step=2.0))
        w, e, pts, end = run_proposed(rng, P)
        B_w += w; B_e += e; B_end.append(end)
        B_peak.append(present_count([(p['arr'], p['call']) for p in pts], step=2.0))
    q = lambda a, p: sorted(a)[int(p / 100 * (len(a) - 1))]
    res = dict(
        params=P,
        traditional=dict(wait_mean=st.mean(A_w), wait_p50=q(A_w, 50), wait_p90=q(A_w, 90), peak_present_mean=st.mean(A_peak), session_end_mean=st.mean(A_end)),
        proposed=dict(wait_mean=st.mean(B_w), wait_p50=q(B_w, 50), wait_p90=q(B_w, 90), peak_present_mean=st.mean(B_peak), session_end_mean=st.mean(B_end),
                      eta_mae=st.mean(abs(x) for x in B_e), eta_bias=st.mean(B_e), eta_within10=sum(abs(x) <= 10 for x in B_e) / len(B_e),
                      eta_within15=sum(abs(x) <= 15 for x in B_e) / len(B_e)),
    )
    print(json.dumps({k: ({kk: round(vv, 2) if isinstance(vv, float) else vv for kk, vv in v.items()} if k != 'params' else v) for k, v in res.items()}, ensure_ascii=False))


if __name__ == '__main__':
    main()
