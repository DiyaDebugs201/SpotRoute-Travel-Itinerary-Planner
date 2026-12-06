// The signature moment: a route drawing itself across a surface, stops appearing as it passes them.
// Plain CSS (stroke-dashoffset on a path with pathLength=1), so there is no animation dependency.
// With reduced motion the finished route is shown immediately.
const STOPS = [
  { x: 54, y: 316, label: 'Start' },
  { x: 206, y: 214, label: 'Stop 2' },
  { x: 332, y: 244, label: 'Stop 3' },
  { x: 470, y: 112, label: 'Finish' },
];

export default function RouteDraw({ className = '', labels = true }) {
  return (
    <svg className={`route-draw ${className}`} viewBox="0 0 540 380" role="img" aria-label="An illustration of a route between four stops">
      <g className="rd-contours" fill="none" strokeWidth="1.2">
        <path d="M0 96 C90 120 160 70 260 96 S440 60 540 84" />
        <path d="M0 126 C90 150 160 100 260 126 S440 90 540 114" />
        <path d="M0 156 C90 180 160 130 260 156 S440 120 540 144" />
        <path d="M0 296 C110 270 200 330 300 300 S470 250 540 270" />
        <path d="M0 326 C110 300 200 360 300 330 S470 280 540 300" />
      </g>
      <path className="rd-line" pathLength="1" d="M54 316 C110 250 150 290 206 214 S290 270 332 244 S420 150 470 112" fill="none" />
      {STOPS.map((s, i) => (
        <g key={s.label} className="rd-stop" style={{ '--i': i }}>
          <circle cx={s.x} cy={s.y} r={i === STOPS.length - 1 ? 9 : 7} />
          {labels && <text x={i === STOPS.length - 1 ? s.x - 14 : s.x + 14} y={s.y + (i === 0 ? 24 : -12)} textAnchor={i === STOPS.length - 1 ? 'end' : 'start'}>{s.label}</text>}
        </g>
      ))}
    </svg>
  );
}
