// Candles for the app's price chart: the real market (Coinbase public API), the running bar included.
// Separate from candles.ts on purpose: the falcons decide on closed five-minute bars only.
import type { Sym } from '../config.ts';
import { fetchJson, now, sleep } from '../util.ts';

export const FRAMES = { '5m': 300, '1h': 3600, '4h': 14_400, '1d': 86_400 } as const;
export type Frame = keyof typeof FRAMES;
/** [start, open, high, low, close, volume in the base coin] */
export type Bar = [number, number, number, number, number, number];

const SOURCE: Record<Frame, { granularity: number; pages: number }> = {
  '5m': { granularity: 300, pages: 2 },
  '1h': { granularity: 3600, pages: 1 },
  '4h': { granularity: 3600, pages: 3 }, // Coinbase has no four-hour bars: built from hourly ones
  '1d': { granularity: 86_400, pages: 1 },
};

async function fetchBars(sym: Sym, frame: Frame): Promise<Bar[]> {
  const { granularity, pages } = SOURCE[frame];
  const byTime = new Map<number, Bar>();
  const iso = (t: number) => new Date(t * 1000).toISOString();
  for (let page = 0, end = now(); page < pages; page++, end -= 300 * granularity) {
    if (page) await sleep(150);
    const url = `https://api.exchange.coinbase.com/products/${sym}-USD/candles?granularity=${granularity}&start=${iso(end - 299 * granularity)}&end=${iso(end)}`;
    const rows: number[][] = await fetchJson(url, { headers: { 'user-agent': 'falconer-testnet' } });
    for (const [t, low, high, open, close, volume] of rows) byTime.set(t, [t, open, high, low, close, volume]);
  }
  const bars = [...byTime.values()].sort((a, b) => a[0] - b[0]);
  return FRAMES[frame] === granularity ? bars : join(bars, FRAMES[frame]);
}

function join(bars: Bar[], seconds: number): Bar[] {
  const out: Bar[] = [];
  for (const [t, o, h, l, c, v] of bars) {
    const start = t - (t % seconds);
    const last = out[out.length - 1];
    if (last?.[0] === start) out[out.length - 1] = [start, last[1], Math.max(last[2], h), Math.min(last[3], l), c, last[5] + v];
    else out.push([start, o, h, l, c, v]);
  }
  return out;
}

const cache = new Map<string, { at: number; bars: Promise<Bar[]> }>();

/** At most one request to Coinbase per market and frame in half a minute; the last good answer outlives a failure. */
export function chartBars(sym: Sym, frame: Frame): Promise<Bar[]> {
  const key = `${sym}:${frame}`;
  const held = cache.get(key);
  if (held && Date.now() - held.at < 30_000) return held.bars;
  const bars = fetchBars(sym, frame).catch((error) => {
    if (held) return held.bars;
    cache.delete(key);
    throw error;
  });
  cache.set(key, { at: Date.now(), bars });
  return bars;
}
