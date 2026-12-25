import {ArrowUpRight, Ban, ChartCandlestick, FlaskConical, KeyRound, OctagonPause, ScrollText, Scale, TrendingDown} from 'lucide-react';
import {useWorld} from '../api/world';
import {TxLink} from '../components/bits';
import {contractUrl} from '../lib/chain';
import {short} from '../lib/format';

const TRUTHS = [
  {icon: FlaskConical, title: 'Test network, test money', text: 'Everything runs on the Stellar testnet. No coin here is worth anything.'},
  {icon: Scale, title: 'The markets are ours', text: 'Real Soroswap pair contracts and real oracle prices. The tokens, the liquidity and the market maker are ours, so depth and fills say nothing about real markets.'},
  {icon: OctagonPause, title: 'The stop', text: 'It acts only when somebody trades or calls it. Prices can fall in between.'},
  {icon: ScrollText, title: 'The record', text: 'It is what happened on testnet, losses included. A backtest is not a record. Neither says anything about the future.'},
  {icon: KeyRound, title: 'Not protected', text: 'A stolen passkey or demo key. The contracts have not been audited.'},
  {icon: Ban, title: 'Not advice', text: 'This is software. Nothing here tells you to buy or sell.'},
];

export function About() {
  const world = useWorld().data;
  return (
    <>
      <section className="band">
        <div className="band-in">
          <div className="col" style={{gap: 16}}>
            <span className="band-label">What is true here</span>
            <h1 className="fc-display">It cannot take your money. It can lose some.</h1>
          </div>
          <div className="board two">
            <div>
              <Ban size={22} aria-hidden />
              <strong>What a falcon can do</strong>
              <p>Swap one token for another inside your account, within your limits. It is not a signer of your account and there is no function that sends your tokens anywhere else.</p>
            </div>
            <div>
              <TrendingDown size={22} aria-hidden />
              <strong>What it can still cost you</strong>
              <p>Bad trades inside your limits, and price moves. Bad fills are bounded by your price tolerance times your daily limit, and a loss stop that fires sells your coins at the same tolerance, if the oracles are right (some readings count up to 6 hours old).</p>
              <p>Whoever owns most of a pool’s liquidity, and that can be the falcon itself, could earn up to your tolerance on each trade.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="truths">
        {TRUTHS.map(({icon: Icon, title, text}) => (
          <div className="card col" key={title}>
            <span className="badge on"><Icon size={18} aria-hidden /></span>
            <h2>{title}</h2>
            <p className="dim">{text}</p>
          </div>
        ))}
      </section>

      {world?.flock ? (
        <section className="card col">
          <h2 className="h-sec">On chain, check it yourself</h2>
          <div className="addresses">
            {([['Flock', world.flock], ['Gauge', world.gauge ?? ''], ['fUSD', world.quote ?? ''], ...world.markets.map(m => [`${m.symbol} pool`, m.pair])] as [string, string][]).map(([name, id]) => (
              <a key={name} href={contractUrl(id)} target="_blank" rel="noreferrer">
                <span className="label">{name}</span>
                <span className="mono">{short(id, 8, 8)}</span>
                <ArrowUpRight size={15} aria-hidden />
              </a>
            ))}
          </div>
          {Object.keys(world.txs ?? {}).length ? (
            <details>
              <summary>The transactions that set it up</summary>
              <dl className="kv">
                {Object.entries(world.txs ?? {}).map(([label, hash]) => (
                  <div key={label} style={{display: 'contents'}}>
                    <dt>{label}</dt>
                    <dd><TxLink hash={hash} /></dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}
        </section>
      ) : null}

      <p className="faint row">
        <ChartCandlestick size={16} aria-hidden />
        <span>Charts: TradingView Lightweight Charts, copyright TradingView, Inc. <a className="accent" href="https://www.tradingview.com/" target="_blank" rel="noreferrer">tradingview.com</a></span>
      </p>
    </>
  );
}
