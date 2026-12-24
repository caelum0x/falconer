/**
 * A falcon's book over its whole record, on its own scale. The dashed line is what it started with, so a
 * nearly flat book still reads as above or below zero. Draws only recorded values.
 */
import {money} from '../lib/format';

export function Equity({values, start, height = 56, label}: {values: number[]; start: number; height?: number; label: string}) {
  const series = values.length && values[0] !== start ? [start, ...values] : values;
  if (series.length < 2) return <div className="faint eq-none" style={{height}}>The line starts with the second mark.</div>;
  const w = 320;
  const pad = 5;
  const low = Math.min(start, ...series);
  const high = Math.max(start, ...series);
  // never zoom in further than half a basis point of the book, so rounding does not look like a swing
  const short = Math.max(0, start * 0.00005 - (high - low)) / 2;
  const min = low - short;
  const max = high + short;
  const y = (v: number) => pad + (height - 2 * pad) * (1 - (v - min) / (max - min));
  const x = (i: number) => (i / (series.length - 1)) * w;
  const line = series.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  return (
    <span className="eq">
      <svg className="chart" viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" style={{height}} role="img" aria-label={`${label}: from ${money(start, 0)} to ${money(series[series.length - 1])} fUSD`}>
        <path d={`${line}L${w} ${y(start)}L0 ${y(start)}Z`} fill="var(--amber)" opacity="0.16" />
        <line x1="0" x2={w} y1={y(start)} y2={y(start)} stroke="var(--ink-3)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        <path d={line} fill="none" stroke="var(--amber)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <span className="eq-scale num" aria-hidden>
        {money(max, 0) === money(min, 0) ? <span style={{marginBlock: 'auto'}}>{money(start, 0)}</span> : <><span>{money(max, 0)}</span><span>{money(min, 0)}</span></>}
      </span>
    </span>
  );
}
