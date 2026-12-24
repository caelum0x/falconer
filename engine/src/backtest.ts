// The rule falcons on the last week of real candles: decide on bar t, fill at the next bar's open,
// 30 bps fee and 20 bps impact. A backtest is not a record. AI falcons are not backtested.
import { SYMBOLS } from './config.ts';
import { FALCONS } from './falcons/index.ts';
import { history, BAR, type Candle } from './market/candles.ts';
import { check } from './risk.ts';
import { meta } from './db.ts';
import type { Holding } from './falcons/types.ts';

const DAYS = 7;
const WARMUP = 600;
export type Backtest = { days: number; returnBps: number; maxDrawdownBps: number; trades: number; holdBtcReturnBps: number; costBps: number };

export async function backtestAll(): Promise<Record<string, Backtest>> {
  const series: Candle[][] = [];
  for (const sym of SYMBOLS) series.push(await history(sym, DAYS * 288 + WARMUP));
  const times = series[0].map((c) => c.t).filter((t) => series.every((s) => s.some((c) => c.t === t)));
  const aligned = series.map((s) => { const at = new Map(s.map((c) => [c.t, c])); return times.map((t) => at.get(t)!); });
  const results: Record<string, Backtest> = {};
  for (const falcon of FALCONS.filter((f) => f.mind === 'rules')) {
    let cash = 1;
    const coins = [0, 0, 0];
    let peak = 1, worst = 0, trades = 0, today = 0, day = 0;
    const every = falcon.everySeconds / BAR;
    for (let t = WARMUP; t < times.length - 1; t++) {
      const price = aligned.map((s) => s[t].c);
      const value = cash + coins.reduce((sum, n, i) => sum + n * price[i], 0);
      peak = Math.max(peak, value);
      worst = Math.max(worst, (peak - value) / peak);
      if (t % Math.max(1, Math.round(every)) !== 0) continue;
      if (Math.floor(times[t] / 86400) !== day) { day = Math.floor(times[t] / 86400); today = 0; }
      const holding: Holding = {
        cashShare: cash / value, shares: coins.map((n, i) => (n * price[i]) / value),
        returnPct: (value - 1) * 100, drawdownPct: worst * 100,
      };
      const decision = await falcon.decide({ markets: SYMBOLS.map((symbol, i) => ({ symbol, bars: aligned[i].slice(t - WARMUP + 1, t + 1), price: price[i] })), holding });
      const { order } = check(decision, holding, today);
      if (!order) continue;
      const open = aligned[order.market][t + 1].o;
      if (order.side === 'buy') {
        const spend = (cash * order.bps) / 10_000;
        cash -= spend;
        coins[order.market] += spend / (open * 1.005);
      } else {
        const sold = (coins[order.market] * order.bps) / 10_000;
        coins[order.market] -= sold;
        cash += sold * open * 0.995;
      }
      trades++;
      today++;
    }
    const last = aligned.map((s) => s[s.length - 1].c);
    const final = cash + coins.reduce((sum, n, i) => sum + n * last[i], 0);
    results[falcon.slug] = {
      days: DAYS, returnBps: Math.round((final - 1) * 10_000), maxDrawdownBps: Math.round(worst * 10_000), trades,
      holdBtcReturnBps: Math.round((last[1] / aligned[1][WARMUP].c - 1) * 10_000), costBps: 50,
    };
  }
  meta.set('backtest', results);
  meta.set('backtestAt', new Date().toISOString());
  return results;
}

export const lastBacktest = (): Record<string, Backtest> => JSON.parse(meta.get('backtest') ?? '{}');
