import {ArrowRight, Sparkles} from 'lucide-react';
import {useState} from 'react';
import {api} from '../api/client';
import {useResource} from '../api/hooks';
import {flightsOf} from '../api/events';
import {Equity} from '../components/Equity';
import {LazyChart} from '../components/LazyChart';
import type {Decision, FalconDetail} from '../api/types';
import {useWorld} from '../api/world';
import {Action, Problem, Skeleton, Stat} from '../components/bits';
import {bookStart, mindLabel, replaying, orderText, sparkValues} from '../lib/falcon';
import {contractUrl, MARKETS} from '../lib/chain';
import {explain} from '../lib/errors';
import {ago, amount, pct, short} from '../lib/format';
import {Link} from '../lib/router';
import {fromSeason} from '../lib/season';

/** A run of the same refused or waiting answer is one line, with the newest first and how often it came. */
function repeats(decisions: Decision[]) {
  const same = (a: Decision, b: Decision) => !a.tx && !b.tx && a.side === b.side && a.market === b.market && (a.note ? !!b.note : a.sentence === b.sentence);
  const out: {d: Decision; times: number}[] = [];
  for (const d of decisions) {
    const last = out[out.length - 1];
    if (last && same(last.d, d)) out[out.length - 1] = {d: last.d, times: last.times + 1};
    else out.push({d, times: 1});
  }
  return out;
}

export function FalconPage({slug}: {slug: string}) {
  const world = useWorld().data;
  const detail = useResource<FalconDetail>(`/api/falcons/${slug}`, 20_000);
  const [asking, setAsking] = useState(false);
  const [askNote, setAskNote] = useState<string | null>(null);
  const [market, setMarket] = useState<number | null>(null);

  if (detail.error && !detail.data) return <Problem error={detail.error} what="This falcon" />;
  const f = detail.data;
  if (!f) return <><Skeleton height={140} /><Skeleton height={360} /></>;

  const flights = flightsOf(f.flights);
  const shownMarket = market ?? flights[0]?.market ?? f.decisions.find(d => d.market !== null)?.market ?? 0;

  const order = f.decisions.find(d => d.side !== 'hold');
  const why = order ?? f.decisions[0];

  const ask = async () => {
    setAsking(true);
    setAskNote(null);
    try {
      await api(`/api/falcons/${f.slug}/decide`, {method: 'POST', body: {}});
      await detail.reload();
      setAskNote('A new decision is at the top of the list.');
    } catch (e) {
      setAskNote(explain(e));
    } finally {
      setAsking(false);
    }
  };

  return (
    <>
      <header className="row between wrap" style={{gap: 20}}>
        <div className="col" style={{gap: 8}}>
          <div className="row wrap">
            <h1 className="title">{f.name}</h1>
            <span className={f.mind === 'llm' && !replaying(world) ? 'pill on' : 'pill'}>{mindLabel(f, world)}</span>
            {f.record === 'paper' ? <span className="pill">Paper record, not fills</span> : null}
          </div>
          <p className="dim" style={{maxWidth: '40em', lineHeight: 1.55}}>{f.style.replace(/^AI, (.)/, (_, c: string) => c.toUpperCase())}</p>
        </div>
        <Link className="btn primary" href={`/hire/${slug}`}>
          Hire {f.name}
          <ArrowRight size={18} aria-hidden />
        </Link>
      </header>

      {why ? (
        <section className="why" aria-label="Its latest reason">
          <span className="label">{why.side === 'hold' ? 'Waiting' : orderText(why)} · {ago(why.ts)}{fromSeason(world, why.ts)}</span>
          <blockquote key={why.ts}>{why.sentence}</blockquote>
          <span className="row wrap" style={{gap: 16}}>
            {why.tx ? <Link className="proof" href={`/proof/${why.tx}`}>Proof of this order on chain</Link> : null}
            <span className="faint">The hash of this reason goes on chain with the order, so it cannot be rewritten later.</span>
          </span>
        </section>
      ) : null}

      <section className="card stats">
        <Stat label="Since born" value={pct(f.returnBps)} />
        <Stat label="Book, fUSD" value={amount(f.nav, 0)} />
        <Stat label="Worst fall" value={pct(f.maxDrawdownBps, false)} />
        <Stat label={f.record === 'paper' ? 'Orders' : 'Flights'} value={f.record === 'paper' ? f.orders : flights.length} />
        <Stat label="Refused" value={f.refused} />
        <Stat label="Followers" value={f.followers} />
      </section>

      <section className="card col">
        <h2 className="h-sec">The market and {f.name}'s orders</h2>
        <LazyChart
          market={shownMarket}
          onMarket={setMarket}
          orders={flights.map(x => ({ts: x.ts, tx: x.tx, falcon: x.falcon, market: x.market, side: x.side}))}
          nameOf={() => f.name}
        />
      </section>

      <section className="split">
        <div className="card col">
          <div className="row between wrap">
            <h2 className="h-sec">What it decided, and why</h2>
            <Action small busy={asking} onClick={ask}>
              <Sparkles size={15} aria-hidden />
              Ask for a decision now
            </Action>
          </div>
          {askNote ? <p className="faint" role="status">{askNote}</p> : null}
          {f.decisions.length ? (
            <ul className="list">
              {repeats(f.decisions).slice(0, 12).map(({d, times}) => (
                <li key={`${d.ts}-${d.reason}`}>
                  <span className={d.side === 'hold' ? 'badge' : 'badge on'}>{d.side === 'hold' ? '·' : d.side === 'buy' ? '▲' : '▼'}</span>
                  <span>
                    <strong style={{fontWeight: 600}}>{orderText(d)}{times > 1 ? `, ${times} times in a row` : ''}</strong>
                    <br />
                    <span className="dim">{d.sentence}</span>
                    {d.note ? <><br /><span className="faint">{d.note}</span></> : null}
                  </span>
                  <span className="col" style={{gap: 2, justifyItems: 'end'}}>
                    <span className="faint">{ago(d.ts)}{fromSeason(world, d.ts)}</span>
                    {d.tx ? <Link className="proof" href={`/proof/${d.tx}`}>Proof</Link> : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="faint">No decision yet.</p>
          )}
        </div>
        <div className="col">
          <div className="card col">
            <span className="label">The book on chain</span>
            <Equity values={sparkValues(f.navs.map(n => n.nav))} start={bookStart(f)} height={120} label="Book value over its record" />
            <p className="faint">
              Starts at 10,000 fUSD when the falcon is registered and takes every order at the worse of the oracle price with 0.30% against
              it and the real fill. It is a record, not anybody's money.
            </p>
          </div>
          {f.backtest ? (
            <div className="card col">
              <span className="pill">Backtest, not a record</span>
              <div className="stats">
                <Stat label={`Last ${f.backtest.days} days`} value={pct(f.backtest.returnBps)} />
                <Stat label="Holding BTC" value={pct(f.backtest.holdBtcReturnBps)} />
                <Stat label="Worst fall" value={pct(f.backtest.maxDrawdownBps, false)} />
                <Stat label="Trades" value={f.backtest.trades} />
              </div>
              <p className="faint">Computed on past candles with {pct(f.backtest.costBps, false)} cost on each trade. It did not happen.</p>
            </div>
          ) : null}
          {world?.flock ? (
            <p className="faint">
              Falcon {f.id} in the <a className="accent" href={contractUrl(world.flock)} target="_blank" rel="noreferrer">flock contract {short(world.flock)}</a>. It cannot be reset or deleted.
            </p>
          ) : null}
        </div>
      </section>
    </>
  );
}
