import type { Candle } from '../market/candles.ts';
import type { Sym } from '../config.ts';

/** What a falcon knows about its own book: share of value in cash and in each coin, and the drawdown. */
export type Holding = { cashShare: number; shares: number[]; returnPct: number; drawdownPct: number };
export type Snapshot = { markets: { symbol: Sym; bars: Candle[]; price: number | null }[]; holding: Holding };

export type Decision =
  | { hold: true; sentence: string; recorded?: string; by?: string; failed?: string }
  | { hold?: false; market: number; side: 'buy' | 'sell'; bps: number; sentence: string; recorded?: string; by?: string; failed?: string };

export type Mind = {
  slug: string;
  name: string;
  style: string;
  mind: 'rules' | 'llm';
  everySeconds: number;
  decide(s: Snapshot): Promise<Decision>;
};
