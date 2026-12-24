// The three rule falcons. Pure functions of the bars and the holding, so the backtest runs the same code.
import { change, deviation, ema, mean, pct, sample } from '../market/indicators.ts';
import type { Decision, Snapshot } from './types.ts';

type Signal = Extract<Decision, { hold?: false }> & { score: number };
const hasCoin = (s: Snapshot, i: number) => s.holding.shares[i] > 0.005;
const best = (signals: Signal[], idle: string): Decision => {
  const [top] = signals.sort((a, b) => b.score - a.score);
  if (!top) return { hold: true, sentence: idle };
  const { score: _score, ...decision } = top;
  return decision;
};
const closes = (s: Snapshot, i: number) => s.markets[i].bars.map((b) => b.c);
const ready = (s: Snapshot, i: number, bars: number) => s.markets[i].bars.length >= bars;

/** A round trip costs about 1%, so a move has to be large enough to be worth it. */
const CLEAR = 0.002;
const STRETCH = -0.008;

/** Breakout: buys a two-hour high cleared by 0.2%, sells a new one-hour low. */
export function peregrine(s: Snapshot): Decision {
  const signals: Signal[] = [];
  for (const [i, m] of s.markets.entries()) {
    if (!ready(s, i, 30)) continue;
    const last = m.bars[m.bars.length - 1].c;
    const high = Math.max(...m.bars.slice(-25, -1).map((b) => b.h));
    const low = Math.min(...m.bars.slice(-13, -1).map((b) => b.l));
    if (last > high * (1 + CLEAR) && s.holding.shares[i] < 0.3) {
      signals.push({ market: i, side: 'buy', bps: 1500, score: last / high - 1,
        sentence: `Buying ${m.symbol}: it closed ${pct(last / high - 1)} above its two-hour high.` });
    } else if (last < low && hasCoin(s, i)) {
      signals.push({ market: i, side: 'sell', bps: 10_000, score: 1 + (low / last - 1),
        sentence: `Selling all my ${m.symbol}: it broke its one-hour low by ${pct(low / last - 1)}.` });
    }
  }
  return best(signals, 'No new two-hour high, so I wait.');
}

/** Mean reversion: buys far (at least 0.8%) below the four-hour average, sells once back above it. */
export function kestrel(s: Snapshot): Decision {
  const signals: Signal[] = [];
  for (const [i, m] of s.markets.entries()) {
    if (!ready(s, i, 48)) continue;
    const window = closes(s, i).slice(-48);
    const z = (window[47] - mean(window)) / (deviation(window) || 1);
    const gap = window[47] / mean(window) - 1;
    if (z <= -1.8 && gap <= STRETCH && s.holding.shares[i] < 0.3) {
      signals.push({ market: i, side: 'buy', bps: 1200, score: -z,
        sentence: `Buying ${m.symbol}: ${pct(gap)} from its four-hour average, further than it usually strays.` });
    } else if (z >= 0.5 && hasCoin(s, i)) {
      signals.push({ market: i, side: 'sell', bps: 10_000, score: z,
        sentence: `Selling my ${m.symbol}: it is back above its four-hour average (${pct(gap)}).` });
    }
  }
  return best(signals, 'Nothing has strayed far enough from its average.');
}

/** Slow trend: follows the 12 against the 48 hour-average, builds a position in steps. */
export function merlin(s: Snapshot): Decision {
  const signals: Signal[] = [];
  for (const [i, m] of s.markets.entries()) {
    const hourly = sample(closes(s, i), 12);
    if (hourly.length < 48) continue;
    const trend = ema(hourly.slice(-48), 12) / ema(hourly.slice(-48), 48) - 1;
    if (trend > 0.001 && s.holding.shares[i] < 0.2) {
      signals.push({ market: i, side: 'buy', bps: 800, score: trend,
        sentence: `Adding ${m.symbol}: its short hourly average is ${pct(trend)} above the two-day one.` });
    } else if (trend < -0.001 && hasCoin(s, i)) {
      signals.push({ market: i, side: 'sell', bps: 5000, score: 1 - trend,
        sentence: `Cutting ${m.symbol} in half: the hourly trend turned down (${pct(trend)}, one day ${pct(change(hourly, 24))}).` });
    }
  }
  return best(signals, 'No clear hourly trend to add to.');
}
