// Minh họa nét mảnh cho panel thương hiệu ở màn hình đăng nhập: phòng khám, bảng gọi số, người chờ khám.
// Vẽ bằng SVG thuần (không ảnh ngoài), màu trắng trên nền primary-dark.
export function LoginArt({ className }) {
  const stroke = { stroke: 'currentColor', strokeWidth: 2, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };
  const soft = 'rgba(255,255,255,0.07)';
  return (
    <svg viewBox="0 0 480 300" className={className} role="img" aria-label="Minh họa phòng khám và hàng đợi khám bệnh">
      {/* Mặt đất */}
      <path d="M20 270H460" {...stroke} opacity="0.5" />

      {/* Tòa nhà phòng khám */}
      <rect x="150" y="96" width="180" height="174" rx="4" {...stroke} style={{ fill: soft }} />
      <rect x="186" y="64" width="108" height="40" rx="4" fill="#094a8c" stroke="currentColor" strokeWidth="2" />
      <path d="M240 72v24M228 84h24" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      {[0, 1, 2].map((r) =>
        [0, 1, 2, 3].map((c) => (
          <rect key={`${r}-${c}`} x={166 + c * 40} y={118 + r * 32} width="28" height="18" rx="2" {...stroke} strokeWidth="1.5" opacity={c === 1 && r === 0 ? 1 : 0.7}
            style={c === 1 && r === 0 ? { fill: 'rgba(255,255,255,0.25)' } : undefined} />
        )),
      )}
      <rect x="216" y="222" width="48" height="48" rx="2" {...stroke} />
      <path d="M240 222v48" {...stroke} strokeWidth="1.5" />

      {/* Bảng gọi số */}
      <rect x="40" y="118" width="88" height="62" rx="4" style={{ fill: soft }} {...stroke} />
      <text x="84" y="140" textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.75" letterSpacing="1">ĐANG GỌI</text>
      <text x="84" y="166" textAnchor="middle" fontSize="20" fontWeight="700" fill="currentColor" fontFamily="ui-monospace, Consolas, monospace">A012</text>
      <path d="M84 180v90M68 270h32" {...stroke} />

      {/* Người chờ khám */}
      {[352, 392, 432].map((x, i) => (
        <g key={x} opacity={1 - i * 0.22}>
          <circle cx={x} cy="220" r="9" {...stroke} />
          <path d={`M${x - 14} 270v-20a14 14 0 0 1 28 0v20`} {...stroke} />
        </g>
      ))}

      {/* Phiếu số thứ tự */}
      <g transform="translate(372 120) rotate(6)">
        <rect width="62" height="74" rx="4" fill="#ffffff" />
        <text x="31" y="20" textAnchor="middle" fontSize="8" fill="#094a8c" letterSpacing="0.5">SỐ THỨ TỰ</text>
        <text x="31" y="44" textAnchor="middle" fontSize="18" fontWeight="700" fill="#0e6bc8" fontFamily="ui-monospace, Consolas, monospace">A015</text>
        <path d="M12 56h38M12 64h26" stroke="#94b8dc" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}
