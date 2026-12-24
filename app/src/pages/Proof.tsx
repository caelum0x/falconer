import {ArrowUpRight} from 'lucide-react';
import {flightsOf, num, str} from '../api/events';
import {useResource} from '../api/hooks';
import type {FalconSummary, FlightProof} from '../api/types';
import {Problem, Skeleton, TxLink} from '../components/bits';
import {LazyChart} from '../components/LazyChart';
import {orderText} from '../lib/falcon';
import {contractUrl, MARKETS, txUrl} from '../lib/chain';
import {sentence} from '../lib/errors';
import {amount, clock, dateText, priceText, short, toPrice, toUnits} from '../lib/format';
import {Link} from '../lib/router';

export function ProofPage({tx}: {tx: string}) {
  const proof = useResource<FlightProof>(`/api/flights/${tx}`, 120_000);
  const falcons = useResource<FalconSummary[]>('/api/falcons', 120_000);
  const p = proof.data;
  if (proof.error && !p)
    return (
      <>
        <Problem error={proof.error} what="This order's record" />
        <p>The transaction itself is on the public ledger: <TxLink hash={tx} /></p>
      </>
    );
  if (!p) return <Skeleton height={420} />;

  const flight = flightsOf(p.events)[0];
  const d = p.decision;
  const falcon = falcons.data?.find(f => (d ? f.slug === d.slug : f.id === flight?.falcon));
  const market = flight?.market ?? d?.market ?? null;
  const side = flight?.side ?? (d && d.side !== 'hold' ? d.side : 'buy');
  const coin = market === null ? '' : MARKETS[market];
  const inUnit = side === 'buy' ? 'fUSD' : coin;
  const outUnit = side === 'buy' ? coin : 'fUSD';
  const ts = flight?.ts ?? d?.ts ?? p.events[0]?.ts;
  const inAmount = toUnits(flight?.amountIn);
  const outAmount = toUnits(flight?.amountOut);
  // what one coin cost in this swap: the two amounts divided, nothing else
  const fill = inAmount && outAmount ? (side === 'buy' ? inAmount / outAmount : outAmount / inAmount) : null;

  return (
    <>
      <section className="band">
        <div className="band-in">
          <div className="col" style={{gap: 16}}>
            <span className="band-label">Proof of one order</span>
            <h1 className="fc-display">{falcon ? falcon.name : 'A falcon'} {side === 'buy' ? 'bought' : 'sold'} {coin}.</h1>
            {p.sentence ? <p className="band-quote">{p.sentence}</p> : null}
            <p className="band-meta">
              {d ? `${orderText(d)}. ` : ''}{flight ? `Flight ${flight.n}. ` : ''}{ts ? `${dateText(ts)} at ${clock(ts)}.` : ''}
            </p>
            <div className="row wrap">
              <a className="btn ink" href={txUrl(p.tx)} target="_blank" rel="noreferrer">
                Check it on stellar.expert
                <ArrowUpRight size={18} aria-hidden />
              </a>
              {falcon ? <Link className="btn line" href={`/falcon/${falcon.slug}`}>{falcon.name}'s record</Link> : null}
            </div>
          </div>
          {flight ? (
            <div className="board swap" aria-label="What went in and what came out">
              <div><span className="label">Went in</span><b className="num">{amount(flight.amountIn, 4)}</b><em>{inUnit}</em></div>
              <span className="swap-arrow" aria-hidden>↓</span>
              <div><span className="label">Came out</span><b className="num">{amount(flight.amountOut, 4)}</b><em>{outUnit}</em></div>
              <dl>
                <div><dt>Price paid in our pool</dt><dd className="num">{priceText(fill)}</dd></div>
                <div><dt>Accounts, one swap</dt><dd className="num">{flight.took}</dd></div>
                <div><dt>Accounts that refused</dt><dd className="num">{flight.refused}</dd></div>
              </dl>
            </div>
          ) : (
            <div className="board swap">
              <p>This order is from before the contracts were deployed: the transaction carries the hash of the decision, and no coins moved.</p>
            </div>
          )}
        </div>
      </section>

      {flight && ts && market !== null ? (
        <section className="card col">
          <h2 className="h-sec">Where the market was</h2>
          <LazyChart
            market={market}
            around={ts}
            orders={[{ts, tx: p.tx, falcon: flight.falcon, market, side}]}
            nameOf={() => falcon?.name ?? 'The falcon'}
          />
        </section>
      ) : null}

      {flight || p.readings.length ? (
        <section className="pair">
          {flight ? (
            <div className="card col">
              <h2 className="h-sec">Each account's share</h2>
              {p.shares.length ? (
                <div className="scroll">
                  <table className="num">
                    <thead><tr><th>Account</th><th>Paid ({inUnit})</th><th>Got ({outUnit})</th></tr></thead>
                    <tbody>
                      {p.shares.map(s => (
                        <tr key={str(s.data.perch)}>
                          <td><a className="accent mono" href={contractUrl(str(s.data.perch) ?? '')} target="_blank" rel="noreferrer">{short(str(s.data.perch) ?? '', 5, 5)}</a></td>
                          <td>{amount(str(s.data.amount_in), 4)}</td>
                          <td>{amount(str(s.data.amount_out), 4)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="faint">No follower was in this flight; it moved the falcon's book only.</p>
              )}
              {p.refusals.length ? (
                <ul className="list">
                  {p.refusals.map(r => (
                    <li key={str(r.data.perch)}>
                      <span className="badge bad">×</span>
                      <span>{sentence(num(r.data.code))}</span>
                      <a className="accent mono" href={contractUrl(str(r.data.perch) ?? '')} target="_blank" rel="noreferrer">{short(str(r.data.perch) ?? '')}</a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {p.readings.length ? (
            <div className="card col">
              <h2 className="h-sec">What the oracles said</h2>
              <ul className="list">
                {p.readings.map(([source, price, at, used]) => (
                  <li key={source}>
                    <span className={used ? 'badge on' : 'badge'}>{used ? '✓' : '–'}</span>
                    <span><strong>{source}</strong><br /><span className="faint">read at {clock(at)}, {used ? 'counted' : 'not counted'}</span></span>
                    <b className="num reading">{priceText(toPrice(price))}</b>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {p.reason ? (
        <section className="card col">
          <span className="label">Hash of this decision, written on chain with the order</span>
          <p className="mono hash">{p.reason}</p>
        </section>
      ) : null}
    </>
  );
}
