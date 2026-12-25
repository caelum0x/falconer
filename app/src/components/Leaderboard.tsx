/** Every falcon in one row each: the record first, losses in the same size as gains. */
import {useNow} from '../api/hooks';
import type {FalconSummary, World} from '../api/types';
import {ago, money, pct, toMs, toUnits} from '../lib/format';
import {Link} from '../lib/router';
import {Equity} from './Equity';
import {bookStart, mindLabel, notPlaced, replaying, onRecord, sparkValues} from '../lib/falcon';

export function Leaderboard({falcons, world}: {falcons: FalconSummary[]; world?: World | null}) {
  const now = useNow(60_000);
  return (
    <div className="board-list">
      <div className="lb lb-head label" aria-hidden>
        <span>Falcon</span><span>Change, fUSD</span><span>Book since born, dashed is the start</span><span>On record</span><span>Orders</span><span>Last reason</span><span />
      </div>
      {falcons.map(f => {
        const orders = f.record === 'paper' ? f.orders : f.flights;
        const start = bookStart(f);
        const nav = toUnits(f.nav);
        const change = nav === null ? null : nav - start;
        return (
          <article className="lb" key={f.slug}>
            <Link className="lb-name" href={`/falcon/${f.slug}`}>
              <span className="row" style={{gap: 10}}>
                <strong>{f.name}</strong>
                <span className={f.mind === 'llm' && !replaying(world) ? 'pill on' : 'pill'}>{mindLabel(f, world)}</span>
              </span>
              <span className="faint">{f.style.replace(/^AI, (.)/, (_, c: string) => c.toUpperCase())}</span>
            </Link>
            <span className="lb-change num">
              <b>{change === null ? '–' : `${change > 0.005 ? '+' : change < -0.005 ? '−' : ''}${money(Math.abs(change))}`}</b>
              <span>{pct(f.returnBps)}</span>
            </span>
            <span className="lb-line">
              <Equity values={sparkValues(f.spark)} start={start} label={`Book of ${f.name}`} />
            </span>
            <span className="lb-days num">{onRecord(f.born ? now - toMs(f.born) : null)}<span className="lb-unit"> on record</span></span>
            <span className="lb-orders num">{orders}<span className="lb-unit">{orders === 1 ? ' order' : ' orders'}</span></span>
            <span className="lb-say">
              {f.lastNotPlaced != null ? <b>{notPlaced(f.lastNotPlaced)}. </b> : null}
              {f.lastSentence ?? 'Nothing said yet.'}
              {f.lastAt ? <span className="faint"> {ago(f.lastAt)}</span> : null}
            </span>
            <Link href={`/hire/${f.slug}`} className="btn small lb-hire">Hire</Link>
          </article>
        );
      })}
    </div>
  );
}
