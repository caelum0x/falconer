/** The moving thing of the first screen: the real market with the falcons' orders on it, and their newest reasons. */
import {useState} from 'react';
import {useResource} from '../api/hooks';
import {useWorld} from '../api/world';
import {fromSeason} from '../lib/season';
import type {Decision, FalconSummary, Order, Replay} from '../api/types';
import {ago} from '../lib/format';
import {Link} from '../lib/router';
import {notPlaced, orderText, unanswered} from '../lib/falcon';
import {LazyChart} from './LazyChart';
import {FALCON_PATH, RING_PATH} from './Mark';

/** The newest order of each falcon that trades, then the newest wait, so one busy falcon does not fill the board. */
function newestFirst(decisions: Decision[]): Decision[] {
  const latest = new Map<string, Decision>();
  for (const d of decisions) if (!unanswered(d.sentence)) latest.set(d.slug, d);
  const trades = new Map<string, Decision>();
  for (const d of decisions) if (d.side !== 'hold' && d.tx) trades.set(d.slug, d);
  const byTime = (a: Decision, b: Decision) => b.ts - a.ts;
  const traded = [...trades.values()].sort(byTime);
  const waiting = [...latest.values()].filter(d => !trades.has(d.slug)).sort(byTime);
  return [...traded, ...waiting].slice(0, 2);
}

export function LiveBoard({falcons}: {falcons: FalconSummary[] | null}) {
  const day = useResource<Replay>(`/api/replay?day=${new Date().toISOString().slice(0, 10)}`, 30_000);
  const orders = useResource<Order[]>('/api/orders', 30_000);
  const world = useWorld().data;
  const [picked, setPicked] = useState<number | null>(null);
  const rows = newestFirst(day.data?.decisions ?? []);
  const market = picked ?? orders.data?.[orders.data.length - 1]?.market ?? 0;
  const name = (slug: string) => falcons?.find(f => f.slug === slug)?.name ?? slug;

  return (
    <section className="board" aria-label="What the falcons are doing now">
      <header className="row between">
        <span className="row" style={{gap: 10}}>
          <svg className="spinring" width="30" height="30" viewBox="2 2 60 60" aria-hidden>
            <path className="turn" d={RING_PATH} fill="none" stroke="var(--fc-bone)" strokeWidth="4" strokeLinecap="round" />
            <path d={FALCON_PATH} fill="var(--fc-amber)" />
          </svg>
          <strong>In the air now</strong>
        </span>
        <span className="row faint" style={{gap: 8}}><span className="dot live" aria-hidden />testnet, live</span>
      </header>
      <LazyChart height="card" market={market} onMarket={setPicked} orders={orders.data ?? []} nameOf={id => falcons?.find(f => f.id === id)?.name ?? 'A falcon'} />
      <ul className="tape" aria-live="polite">
        {rows.map(d => (
          <li key={`${d.slug}-${d.ts}`}>
            <span className="tape-who">
              <Link href={`/falcon/${d.slug}`}><strong>{name(d.slug)}</strong></Link>
              <span className={d.tx ? 'order on' : 'order'}>{d.side === 'hold' ? 'Waits' : d.tx ? orderText(d).replace(' of its fUSD', '') : notPlaced(d.note)}</span>
              {d.tx ? <Link className="proof" href={`/proof/${d.tx}`}>Proof</Link> : null}
              <span className="faint">{ago(d.ts)}{fromSeason(world, d.ts)}</span>
            </span>
            <p>{d.sentence}</p>
          </li>
        ))}
        {!rows.length ? (
          <li>
            <p>{day.loading ? 'Reading the record…' : 'No decision yet today. The first comes within five minutes.'}</p>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
