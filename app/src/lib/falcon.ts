import type {FalconSummary, World} from '../api/types';
import {MARKETS} from './chain';
import {toUnits} from './format';

/** Without a key the AI falcons replay recorded answers. A copy that only shows the season makes no decisions at all. */
export const replaying = (world?: Pick<World, 'keyless' | 'mode'> | null) => !!world?.keyless && world.mode !== 'watch';

export function mindLabel(falcon: Pick<FalconSummary, 'mind'>, world?: Pick<World, 'keyless' | 'mode'> | null) {
  if (falcon.mind !== 'llm') return 'Rules';
  return replaying(world) ? 'No new AI calls (keyless)' : 'AI';
}

export const sparkValues = (spark: string[] | undefined) => (spark ?? []).map(v => toUnits(v)!).filter(Number.isFinite);

export function orderText(d: {side: 'buy' | 'sell' | 'hold'; bps: number; market: number | null}) {
  if (d.side === 'hold' || d.market === null) return 'Holds';
  const coin = MARKETS[d.market] ?? 'coin';
  return `${d.side === 'buy' ? 'Buys' : 'Sells'} ${coin} with ${(d.bps / 100).toFixed(0)}% of its ${d.side === 'buy' ? 'fUSD' : coin}`;
}

/** What the book held at birth: 10,000 fUSD (docs/INTERFACES.md). */
export const bookStart = (f: Pick<FalconSummary, 'start'>) => toUnits(f.start) ?? 10_000;

/** How long a record is, in the largest unit that does not round it up. */
export function onRecord(ms: number | null) {
  if (ms === null || ms < 0) return '–';
  const hours = ms / 3_600_000;
  if (hours < 1) return `${Math.floor(ms / 60_000)} min`;
  if (hours < 48) return `${Math.floor(hours)} h`;
  return `${Math.floor(hours / 24)} days`;
}
