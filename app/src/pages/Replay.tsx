import {Pause, Play} from 'lucide-react';
import {useEffect, useState} from 'react';
import {useResource} from '../api/hooks';
import {flightsOf} from '../api/events';
import type {FalconSummary, Replay} from '../api/types';
import {Action, Problem, Skeleton} from '../components/bits';
import {TimeChart} from '../components/charts';
import {orderText} from '../lib/falcon';
import {MARKETS} from '../lib/chain';
import {clock, toMs, toPrice} from '../lib/format';
import {Link, navigate} from '../lib/router';
import {useWorld} from '../api/world';
import {fromSeason} from '../lib/season';

const SECONDS = 20;

export function ReplayPage() {
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [market, setMarket] = useState(0);
  const [progress, setProgress] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [waits, setWaits] = useState(false);
  const replay = useResource<Replay>(`/api/replay?day=${day}`, 60_000);
  const falcons = useResource<FalconSummary[]>('/api/falcons', 60_000);
  const nameOf = (id: number) => falcons.data?.find(f => f.id === id)?.name ?? `Falcon ${id}`;
  const bySlug = (slug: string) => falcons.data?.find(f => f.slug === slug)?.name ?? slug;

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const step = (now: number) => {
      const delta = (now - last) / (SECONDS * 1000);
      last = now;
      setProgress(p => Math.min(1, p + delta));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  useEffect(() => {
    if (progress >= 1) setPlaying(false);
  }, [progress]);

  const world = useWorld().data;
  const data = replay.data;
  const points = (data?.ticks ?? []).filter(t => t.market === market && t.price).map(t => ({ts: t.ts, value: toPrice(t.price)!}));
  const start = points[0]?.ts ?? 0;
  const end = points[points.length - 1]?.ts ?? 0;
  const until = start + (end - start) * progress;
  const flights = flightsOf(data?.flights).filter(f => f.market === market);
  const seen = (data?.decisions ?? []).filter(d => (waits || d.side !== 'hold') && toMs(d.ts) <= toMs(until)).sort((a, b) => b.ts - a.ts);

  return (
    <>
      <header className="row between wrap">
        <div className="col" style={{gap: 6}}>
          <h1 className="title">A day, replayed</h1>
          <p className="dim">Recorded testnet prices, decisions and flights, in the order they happened.</p>
        </div>
        <label className="row faint">
          Day (UTC)
          <input type="date" className="chip" value={day} max={new Date().toISOString().slice(0, 10)} onChange={e => { setDay(e.target.value); setProgress(1); }} />
        </label>
      </header>

      {replay.error && !data ? <Problem error={replay.error} what="The replay" /> : null}
      {replay.loading && !data ? <Skeleton height={420} /> : null}
      {data ? (
        <>
          <section className="card col">
            <div className="row between wrap">
              <div className="chips" role="group" aria-label="Market">
                {MARKETS.map((m, i) => (
                  <button type="button" key={m} className="chip" aria-pressed={i === market} onClick={() => setMarket(i)}>{m}</button>
                ))}
              </div>
              <div className="row">
                <span className="faint num">{points.length ? clock(until) : ''}</span>
                <Action kind="primary" small disabled={points.length < 2} onClick={() => { if (progress >= 1) setProgress(0); setPlaying(p => !p); }}>
                  {playing ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
                  {playing ? 'Pause' : 'Play the day'}
                </Action>
              </div>
            </div>
            <TimeChart points={points} until={until} label={`${MARKETS[market]} on ${day}`} marks={flights.map(f => ({ts: f.ts, side: f.side, title: `${nameOf(f.falcon)} flight ${f.n}`, onSelect: () => navigate(`/proof/${f.tx}`)}))} />
            <input type="range" aria-label="Time of day" min={0} max={1} step={0.001} value={progress} onChange={e => { setPlaying(false); setProgress(Number(e.target.value)); }} style={{width: '100%', accentColor: 'var(--amber)', height: 32}} />
          </section>
          <section className="card col">
            <div className="row between wrap">
              <h2 className="h-sec">{waits ? 'Decisions so far' : 'Orders so far'}</h2>
              <button type="button" className="chip" aria-pressed={waits} onClick={() => setWaits(v => !v)}>Show the waits too</button>
            </div>
            {seen.length ? (
              <ul className="list">
                {seen.slice(0, 30).map(d => (
                  <li key={`${d.slug}-${d.ts}`}>
                    <span className="faint num">{clock(d.ts)}</span>
                    <span>
                      <strong style={{fontWeight: 600}}>{bySlug(d.slug)}: {orderText(d)}</strong>
                      <span className="faint">{fromSeason(world, d.ts)}</span>
                      <br />
                      <span className="dim">{d.sentence}</span>
                    </span>
                    {d.tx ? <Link className="proof" href={`/proof/${d.tx}`}>Proof</Link> : <span />}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="faint">No order recorded up to this time.</p>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}
