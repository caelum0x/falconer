/** The glove drawn as a fence: a ring with a gap at the top around the balance. The thick arc is how much of today's limit is used. */
import {money} from '../lib/format';

const R = 132;
const GAP = 24;
const ARC = 2 * Math.PI * R * ((360 - GAP) / 360);

export function Fence({value, spent, perDay, perTrade, caption = 'your balance'}: {value: number | null; spent: number; perDay: number; perTrade: number; caption?: string}) {
  const used = perDay > 0 ? Math.min(1, spent / perDay) : 0;
  const turn = `rotate(${-90 + GAP / 2} 150 150)`;
  return (
    <svg className="fence" viewBox="0 0 300 300" role="img" aria-label={`Balance ${money(value)} fUSD inside limits of ${money(perTrade)} per trade and ${money(perDay)} per day`}>
      <circle cx="150" cy="150" r={R} fill="none" stroke="var(--ring)" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${ARC} 2000`} transform={turn} />
      <circle cx="150" cy="150" r={R - 11} fill="none" stroke="var(--line)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${ARC} 2000`} transform={turn} />
      {used > 0 ? <circle cx="150" cy="150" r={R - 11} fill="none" stroke="var(--fc-amber)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${2 * Math.PI * (R - 11) * ((360 - GAP) / 360) * used} 2000`} transform={turn} style={{transition: 'stroke-dasharray 240ms var(--fc-ease)'}} /> : null}
      <text x="150" y="142" textAnchor="middle" fontSize="40" fontWeight="800" letterSpacing="-1">{money(value)}</text>
      <text x="150" y="166" textAnchor="middle" fontSize="13" className="sub">fUSD, {caption}</text>
      <text x="150" y="204" textAnchor="middle" fontSize="13" className="sub">{money(spent)} of {money(perDay, 0)} today</text>
      <text x="150" y="224" textAnchor="middle" fontSize="13" className="sub">{money(perTrade, 0)} per trade</text>
    </svg>
  );
}
