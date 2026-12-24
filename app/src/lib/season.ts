import type {World} from '../api/types';
import {toMs} from './format';

/** ' · our season' beside an order that came with the repository: made on testnet by our flock, not by this copy. */
export const fromSeason = (world: World | null | undefined, ts: number): string =>
  world?.importedUntil && toMs(ts) <= Date.parse(world.importedUntil) ? ' · our season' : '';
