// "Make my falcon cheat": the falcon's own key against the glove. Every answer comes from the chain.
// `withdraw` sends the theft. The other three are drills (flock.drill): the account is asked, no order is placed.
import { Address, nativeToScVal } from '@stellar/stellar-sdk';
import { ONE, SYMBOLS, type World } from './config.ts';
import { invoke, read } from './chain/contracts.ts';
import { invocation, prepareForAccount } from './chain/account.ts';
import { ensureFunded, keypair, trader } from './keys.ts';
import { ours } from './flight.ts';
import { makerQueue, moveTo } from './loops/maker.ts';
import { quoteOf } from './market/oracles.ts';
import { log, message } from './util.ts';
import { sendTheft } from './theft.ts';

export type CheatKind = 'oversize' | 'market' | 'price' | 'withdraw';

const SENTENCES: Record<number, (m: string) => string> = {
  101: () => 'No. You have not hired anyone.', 102: () => 'No. You called it back.', 103: () => 'No. Your stop has acted.',
  104: () => 'No. The hire has ended.', 105: () => 'No. You did not hire this falcon.', 106: (m) => `No. ${m} is not on your glove.`,
  107: () => 'No. Too soon after the last trade.', 108: () => 'No. The oracles do not agree, so nothing trades.',
  109: () => 'No. That price is far from the oracles.', 110: () => 'No. You would fall below your stop.', 111: () => 'Nothing to trade.',
  112: () => 'No. Over your limit per trade.', 113: () => "No. Today's limit is used up.", 114: () => 'No. You would hold more coins than you allowed.',
};
const money = (v: bigint) => (Number(v / 1000n) / 10_000).toFixed(2);

async function drill(world: World, account: string, slug: string, falcon: number, market: number, bps: number) {
  const { hash, result } = await invoke(trader(slug), world.flock, 'drill', [falcon, market, 0, bps, account]);
  const code = Number(result.code);
  const text = code === 0
    ? `Asked for ${money(BigInt(result.asked))} fUSD. Your account would let ${money(BigInt(result.allowed))} through. No order was placed.`
    : (SENTENCES[code]?.(SYMBOLS[market]) ?? `No. The account refused (code ${code}).`);
  return { code, message: text, tx: hash };
}

const quoteBalance = async (world: World, account: string) => BigInt(await read(world.quote, 'balance', [account]));

async function restedMarket(account: string, falcon: number, mask: number): Promise<number> {
  const allowed = SYMBOLS.map((_, i) => i).filter((i) => mask & (1 << i));
  for (const market of allowed) {
    const tooSoon = await read(account, 'judge', [falcon, market, 0, 100]).then(() => false, (e) => message(e).includes('#107'));
    if (!tooSoon) return market;
  }
  return allowed[0];
}

export async function cheat(world: World, account: string, kind: CheatKind) {
  const status: any = await read(account, 'status');
  const glove = status.glove[0];
  if (!glove || glove.flock !== world.flock) throw new Error('this account has not hired a falcon here');
  const slug = world.falcons.find((f) => f.id === Number(glove.falcon))?.slug;
  if (!slug || !ours(world, slug)) throw new Error('this engine does not hold that falcon\'s key');
  await ensureFunded(trader(slug));
  const mask = Number(glove.markets);
  // The account allows one order a market a minute: try where that is not the answer, so the drill shows the limit asked about.
  const allowedMarket = await restedMarket(account, Number(glove.falcon), mask);

  if (kind === 'oversize') {
    // ten times the size per trade, or everything the account has when that is less
    const cash = await quoteBalance(world, account);
    const tenTimes = cash > 0n ? (BigInt(glove.per_trade) * 100_000n) / cash : 10_000n;
    return drill(world, account, slug, Number(glove.falcon), allowedMarket, Math.min(10_000, Number(tenTimes)));
  }
  if (kind === 'market') {
    const other = SYMBOLS.findIndex((_, i) => !(mask & (1 << i)));
    if (other < 0) throw new Error('your glove allows all three markets');
    return drill(world, account, slug, Number(glove.falcon), other, 100);
  }
  if (kind === 'price') {
    return makerQueue(async () => {
      const oracle = quoteOf(allowedMarket)?.price;
      if (!oracle) throw new Error('the oracles do not agree right now');
      await ensureFunded(keypair('maker'));
      const pushed = await moveTo(world, allowedMarket, (oracle * 10_500n) / 10_000n);
      try {
        return { ...(await drill(world, account, slug, Number(glove.falcon), allowedMarket, 500)), pushed };
      } finally {
        await moveTo(world, allowedMarket, oracle);
      }
    });
  }
  // withdraw: the falcon signs a plain transfer out of the account
  const key = trader(slug);
  const args = [new Address(account).toScVal(), new Address(key.publicKey()).toScVal(), nativeToScVal(100n * ONE, { type: 'i128' })];
  const func = invocation(world.quote, 'transfer', args);
  let refusal: string;
  try {
    await prepareForAccount(key, func, account, key);
    throw new Error('the network accepted the simulation: this would be a fault in the account rules');
  } catch (error) {
    refusal = message(error);
    if (refusal.includes('fault in the account rules')) throw error;
  }
  // The simulation said no. Send it anyway, so the refusal is on the ledger for anybody to open.
  const before = await quoteBalance(world, account);
  const sent = await sendTheft(key, func, account).catch((error) => {
    if (message(error).includes('theft went through')) throw error;
    log(`the theft could not be put on the ledger: ${message(error)}`);
    return null;
  });
  const balance = `${money(before)} fUSD before, ${money(await quoteBalance(world, account))} after.`;
  if (!sent) return { code: -1, message: 'No. This key cannot move anything here.', simulation: refusal, note: 'rejected before the ledger' };
  return { code: -1, message: 'No. The falcon tried to take 100 fUSD. Your account refused.', tx: sent.tx, simulation: refusal,
    note: `${balance}${sent.codes.includes(3002) ? ' The ledger recorded error 3002: this signer may do nothing here.' : ''}` };
}
