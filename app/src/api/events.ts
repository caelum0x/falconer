/** Reading the contract events the engine indexes (names are snake case, data keys as in the contract). */
import type {EventRow} from './types';

export const num = (v: unknown) => (v === undefined || v === null ? 0 : Number(v));
export const str = (v: unknown) => (v === undefined || v === null ? undefined : String(v));
/** enum Side { Buy = 0, Sell = 1 } */
export const sideOf = (v: unknown): 'buy' | 'sell' => (Number(v) === 1 || v === 'Sell' ? 'sell' : 'buy');

export interface Flight {
  tx: string;
  ts: number;
  falcon: number;
  n: number;
  market: number;
  side: 'buy' | 'sell';
  amountIn: string;
  amountOut: string;
  took: number;
  refused: number;
}
export function flightsOf(rows: EventRow[] | undefined): Flight[] {
  return (rows ?? [])
    .filter(r => r.name === 'flew')
    .map(r => ({
      tx: r.tx,
      ts: r.ts,
      falcon: num(r.data.id),
      n: num(r.data.n),
      market: num(r.data.market),
      side: sideOf(r.data.side),
      amountIn: str(r.data.amount_in) ?? '0',
      amountOut: str(r.data.amount_out) ?? '0',
      took: num(r.data.took),
      refused: num(r.data.refused),
    }));
}
