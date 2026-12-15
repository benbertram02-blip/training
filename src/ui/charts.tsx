import { diffDays, formatDateShort, type LocalDate } from '../lib/date';
import { formatKg } from '../lib/format';

/** Schlichte, eigene Diagramme (SVG). Keine Bibliothek nötig. */

export interface ChartPoint {
  date: LocalDate;
  value: number;
}

export interface ChartSeries {
  label: string;
  /** CSS-Farbe, z. B. var(--accent) */
  color: string;
  dashed?: boolean;
  points: ChartPoint[];
}

const W = 340;

function niceStep(range: number): number {
  const raw = range / 3;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= raw) return m * pow;
  return 10 * pow;
}

export function LineChart({
  series,
  height = 190,
  unit = 'kg',
  ariaLabel,
}: {
  series: ChartSeries[];
  height?: number;
  unit?: string;
  ariaLabel: string;
}) {
  const all = series.flatMap((s) => s.points);
  if (all.length === 0) return null;
  const dates = all.map((p) => p.date).sort();
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  const span = Math.max(1, diffDays(first, last));
  const values = all.map((p) => p.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 5;
    max += 5;
  }
  const step = niceStep(max - min);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);

  const L = 40;
  const R = 10;
  const T = 14;
  const B = 24;
  const x = (d: LocalDate) => (dates.length === 1 ? (L + W - R) / 2 : L + (diffDays(first, d) / span) * (W - L - R));
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (height - T - B);
  const dots = all.length <= 60;

  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="block h-auto w-full" role="img" aria-label={ariaLabel}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
          <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--muted)" className="tnum">
            {formatKg(t)}
          </text>
        </g>
      ))}
      <text x={L} y={height - 6} fontSize={11} fill="var(--muted)" className="tnum">
        {formatDateShort(first)}
      </text>
      {last !== first && (
        <text x={W - R} y={height - 6} fontSize={11} textAnchor="end" fill="var(--muted)" className="tnum">
          {formatDateShort(last)}
        </text>
      )}
      <text x={L - 6} y={10} textAnchor="end" fontSize={10} fill="var(--muted)">
        {unit}
      </text>
      {series.map((s) => {
        if (s.points.length === 0) return null;
        const d = s.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
        const lastP = s.points[s.points.length - 1]!;
        return (
          <g key={s.label}>
            <path
              d={d}
              fill="none"
              stroke={s.color}
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray={s.dashed ? '5 5' : undefined}
            />
            {dots &&
              s.points.map((p, i) => <circle key={i} cx={x(p.date)} cy={y(p.value)} r={2.8} fill={s.color} />)}
            <circle cx={x(lastP.date)} cy={y(lastP.value)} r={5} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
          </g>
        );
      })}
    </svg>
  );
}

export function ChartLegend({ series }: { series: ChartSeries[] }) {
  return (
    <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
      {series.map((s) => (
        <li key={s.label} className="flex items-center gap-1.5">
          <svg width="18" height="6" aria-hidden="true">
            <line x1="1" x2="17" y1="3" y2="3" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dashed ? '4 3' : undefined} strokeLinecap="round" />
          </svg>
          {s.label}
        </li>
      ))}
    </ul>
  );
}

/** Kleine Verlaufslinie ohne Achsen. */
export function Sparkline({ values, color = 'var(--accent)' }: { values: number[]; color?: string }) {
  const w = 72;
  const h = 28;
  if (values.length < 2) return <svg width={w} height={h} aria-hidden="true" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [2 + (i / (values.length - 1)) * (w - 4), h - 3 - ((v - min) / span) * (h - 6)] as const);
  const lastPt = pts[pts.length - 1]!;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0">
      <polyline
        points={pts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={lastPt[0]} cy={lastPt[1]} r={3} fill={color} />
    </svg>
  );
}
