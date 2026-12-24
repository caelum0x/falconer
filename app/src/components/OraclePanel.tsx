/** Live prices read from the three oracle contracts on testnet by this browser. */
import {useNow} from '../api/hooks';
import {contractUrl, MARKETS} from '../lib/chain';
import {ago, priceText} from '../lib/format';
import {useFeeds} from '../lib/oracles';
import {Skeleton} from './bits';

export function OraclePanel() {
  const {feeds, failed} = useFeeds();
  const now = useNow();
  return (
    <section className="card" aria-labelledby="oracle-title">
      <div className="row between" style={{marginBottom: 14}}>
        <h2 id="oracle-title" className="label">Prices your account checks every order against</h2>
        <span className="row" style={{gap: 8, fontSize: 12}}>
          <span className="dot" aria-hidden />
          live
        </span>
      </div>
      {!feeds && !failed ? <Skeleton height={190} /> : null}
      {failed && !feeds ? <p className="faint">The testnet RPC did not answer. It is asked again every 30 seconds.</p> : null}
      {feeds ? (
        <div className="oracle">
          {MARKETS.map(symbol => {
            const list = feeds[symbol] ?? [];
            const sorted = list.map(f => f.price).sort((a, b) => a - b);
            const median = sorted.length ? (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2 : null;
            return (
              <div className="oracle-row" key={symbol}>
                <span className="label">{symbol}</span>
                <strong className="num flash" key={median ?? 'none'}>{priceText(median)}</strong>
                <span className="sources">
                  {list.map(f => (
                    <a className="pill" key={f.source} href={contractUrl(f.contract)} target="_blank" rel="noreferrer" title={`${f.source}: ${priceText(f.price)}, ${ago(f.ts, now)}`}>
                      {f.source} · {ago(f.ts, now).replace(' ago', '')}
                    </a>
                  ))}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
      <p className="faint" style={{marginTop: 10}}>Testnet oracle values in US dollars, median of the sources that answered, with the age of each.</p>
    </section>
  );
}
