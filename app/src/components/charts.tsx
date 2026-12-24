/** The replay's small hand-drawn SVG chart. It draws only the points it is given. */
import {useState} from 'react';
import {clock, money, priceText} from '../lib/format';

/** The vertical range is never narrower than `floor` of the value, so a quiet market is drawn quiet. */
function scale(values: number[], w: number, h: number, pad: number, floor = 0.01) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const short = Math.max(0, Math.abs(high) * floor - (high - low)) / 2 || (high === low ? 1 : 0);
  const min = low - short;
  const max = high + short;
  return {low, high, at: (py: number) => min + (1 - (py - pad) / (h - 2 * pad)) * (max - min), y: (v: number) => pad + (h - 2 * pad) * (1 - (v - min) / (max - min)), x: (i: number, n: number) => (n < 2 ? w / 2 : (i / (n - 1)) * w)};
}

export interface Point { ts: number; value: number }
export interface Mark { ts: number; side: 'buy' | 'sell'; title: string; onSelect?: () => void }

/** A line over time with flights as marks on it. */
export function TimeChart({points, marks = [], format = 'price', label, until}: {points: Point[]; marks?: Mark[]; format?: 'price' | 'money'; label: string; until?: number}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = until === undefined ? points : points.filter(p => p.ts <= until);
  if (points.length < 2) return <div className="empty">Not enough points yet to draw a line.</div>;
  const w = 900;
  const h = 300;
  const t0 = points[0].ts;
  const t1 = points[points.length - 1].ts;
  const s = scale(points.map(p => p.value), w, h, 18);
  const x = (ts: number) => ((ts - t0) / Math.max(1, t1 - t0)) * w;
  const text = format === 'price' ? priceText : money;
  const d = shown.map((p, i) => `${i ? 'L' : 'M'}${x(p.ts).toFixed(1)} ${s.y(p.value).toFixed(1)}`).join('');
  const nearest = (ts: number) => shown.reduce((best, p) => (Math.abs(p.ts - ts) < Math.abs(best.ts - ts) ? p : best), shown[0]);
  const at = hover === null || !shown.length ? shown[shown.length - 1] : nearest(hover);
  return (
    <div className="col" style={{gap: 6}}>
      <div className="row between faint num">
        <span>{at ? `${text(at.value)} at ${clock(at.ts)}` : ' '}</span>
        <span>{`low ${text(s.low)} · high ${text(s.high)} · ${points.length} readings`}</span>
      </div>
      <div className="plot">
      {[0.25, 0.5, 0.75].map(f => (
        <span className="ylabel num" key={f} style={{top: `${f * 100}%`}}>{text(s.at(h * f))}</span>
      ))}
      <svg
        className="chart"
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={label}
        onPointerMove={e => {
          const box = e.currentTarget.getBoundingClientRect();
          setHover(t0 + ((e.clientX - box.left) / box.width) * (t1 - t0));
        }}
        onPointerLeave={() => setHover(null)}
        preserveAspectRatio="none"
        style={{height: 'clamp(180px, 30vw, 300px)'}}>
        {[0.25, 0.5, 0.75].map(f => (
          <line key={f} x1="0" x2={w} y1={h * f} y2={h * f} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={d} fill="none" stroke="var(--ink)" strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {marks
          .filter(m => m.ts >= t0 && m.ts <= t1 && (until === undefined || m.ts <= until))
          .map(m => {
            const p = nearest(m.ts);
            return (
              <g key={m.title + m.ts} className="mark" onClick={m.onSelect} role={m.onSelect ? 'button' : undefined} tabIndex={m.onSelect ? 0 : undefined} onKeyDown={e => e.key === 'Enter' && m.onSelect?.()}>
                <title>{m.title}</title>
                <line x1={x(m.ts)} x2={x(m.ts)} y1={s.y(p.value)} y2={m.side === 'buy' ? h : 0} stroke="var(--amber)" strokeOpacity="0.35" vectorEffect="non-scaling-stroke" />
                <path
                  d={`M${x(m.ts)} ${s.y(p.value) + (m.side === 'buy' ? 6 : -6)} l-6 ${m.side === 'buy' ? 11 : -11} h12 z`}
                  fill="var(--amber)"
                />
              </g>
            );
          })}
      </svg>
      </div>
      <div className="row between faint num">
        <span>{clock(t0).slice(0, 5)}</span>
        <span>{clock((t0 + t1) / 2).slice(0, 5)}</span>
        <span>{clock(t1).slice(0, 5)}</span>
      </div>
    </div>
  );
}
