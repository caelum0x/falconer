// Checks before every order, on the engine's side. The account enforces the follower's own limits on chain;
// these protect the falcon's record from its own mind.
import type { Decision, Holding } from './falcons/types.ts';

export const MAX_IN_COINS = 0.6;
export const MAX_ORDERS_A_DAY = 24;
export const HALVE_AFTER_FALL_PCT = 10;

export type Checked = { order: Extract<Decision, { hold?: false }> | null; note: string | null };

export function check(decision: Decision, holding: Holding, ordersToday: number): Checked {
  if (decision.hold) return { order: null, note: null };
  const refuse = (note: string): Checked => ({ order: null, note });
  const { market, side } = decision;
  if (!(decision.bps >= 1)) return refuse('refused by risk: empty order');
  if (ordersToday >= MAX_ORDERS_A_DAY) return refuse(`refused by risk: ${MAX_ORDERS_A_DAY} orders today already`);
  if (side === 'sell') {
    if (holding.shares[market] <= 0.001) return refuse('refused by risk: nothing to sell');
    return { order: { ...decision, bps: Math.min(Math.round(decision.bps), 10_000) }, note: null };
  }
  const inCoins = holding.shares.reduce((a, b) => a + b, 0);
  if (inCoins >= MAX_IN_COINS) return refuse(`refused by risk: ${Math.round(inCoins * 100)}% already in coins`);
  const halved = holding.drawdownPct >= HALVE_AFTER_FALL_PCT;
  const bps = Math.min(Math.round(decision.bps), 2000);
  return { order: { ...decision, bps: halved ? Math.ceil(bps / 2) : bps }, note: halved ? 'size halved after a 10% fall' : null };
}
