// Five-minute candles of the real markets (Coinbase public API). Fetched at run time, never committed.
import { SYMBOLS, type Sym } from '../config.ts';
import { fetchJson, now, sleep } from '../util.ts';

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };
export const BAR = 300;
const store = new Map<Sym, Candle[]>();
export const candles = (sym: Sym): Candle[] => store.get(sym) ?? [];

async function page(sym: Sym, end: number): Promise<Candle[]> {
  const iso = (t: number) => new Date(t * 1000).toISOString();
  const url = `https://api.exchange.coinbase.com/products/${sym}-USD/candles?granularity=${BAR}&start=${iso(end - 299 * BAR)}&end=${iso(end)}`;
  const rows: number[][] = await fetchJson(url, { headers: { 'user-agent': 'falconer-testnet' } });
  return rows.map(([t, l, h, o, c, v]) => ({ t, o, h, l, c, v }));
}

/** Closed bars only, oldest first. */
export async function history(sym: Sym, bars: number): Promise<Candle[]> {
  const byTime = new Map<number, Candle>();
  const closed = Math.floor(now() / BAR) * BAR - BAR;
  for (let end = closed; byTime.size < bars && end > closed - 2 * bars * BAR; end -= 300 * BAR) {
    for (const c of await page(sym, end)) if (c.t <= closed) byTime.set(c.t, c);
    await sleep(150);
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t).slice(-bars);
}

export async function refreshCandles(): Promise<void> {
  for (const sym of SYMBOLS) store.set(sym, await history(sym, 600));
}
