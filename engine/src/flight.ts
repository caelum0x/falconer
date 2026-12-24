// One order for every account that flies a falcon, sent with the falcon's own key.
import { rpc, Account, Contract } from '@stellar/stellar-sdk';
import type { World } from './config.ts';
import { all } from './db.ts';
import { encode, invoke, read, specOf } from './chain/contracts.ts';
import { build, server } from './chain/rpc.ts';
import { trader } from './keys.ts';
import { getBook, saveBook } from './book.ts';
import { run } from './db.ts';
import { message, now } from './util.ts';

export const MAX_PERCHES = 10;
export const era = (world: World | null) => (world ? world.flock.slice(0, 8) : 'paper');
export const bookKey = (world: World | null, slug: string) => `${slug}@${era(world)}`;

/** The falcon of this world whose key we hold, or null. */
export function ours(world: World, slug: string) {
  const found = world.falcons.find((f) => f.slug === slug);
  return found && found.trader === trader(slug).publicKey() ? found : null;
}

export const perchesOf = (falcon: number): string[] =>
  all<{ account: string }>('SELECT account FROM followers WHERE falcon = ? ORDER BY random() LIMIT ?', falcon, MAX_PERCHES)
    .map((r) => r.account);

async function fits(world: World, slug: string, args: unknown[]): Promise<boolean> {
  const source = await server.getAccount(trader(slug).publicKey());
  const scArgs = await encode(world.flock, 'fly', args);
  const tx = build(new Account(source.accountId(), source.sequenceNumber()), new Contract(world.flock).call('fly', ...scArgs)).build();
  return !rpc.Api.isSimulationError(await server.simulateTransaction(tx));
}

export async function fly(world: World, slug: string, market: number, side: 'buy' | 'sell', bps: number, reason: Buffer) {
  const falcon = ours(world, slug)!;
  const args = (perches: string[]) => [falcon.id, market, side === 'buy' ? 0 : 1, bps, perches, reason];
  let perches = perchesOf(falcon.id);
  const dropped: string[] = [];
  if (!(await fits(world, slug, args(perches)))) {
    const kept: string[] = [];
    for (const perch of perches) ((await fits(world, slug, args([...kept, perch]))) ? kept : dropped).push(perch);
    perches = kept;
  }
  const sent = await invoke(trader(slug), world.flock, 'fly', args(perches));
  await syncBook(world, slug, falcon.id);
  return { hash: sent.hash, flight: sent.result, perches, dropped };
}

/** Copies the chain's book of a falcon into the history, so charts show exactly what the contract holds. */
export async function syncBook(world: World, slug: string, id: number): Promise<void> {
  try {
    await specOf(world.flock);
    const f: any = await read(world.flock, 'falcon', [id]);
    const key = bookKey(world, slug);
    const before = getBook(key);
    saveBook(key, {
      cash: BigInt(f.cash), base: f.base.map((x: any) => BigInt(x)), peak: BigInt(f.peak),
      maxDrawdownBps: Number(f.max_drawdown_bps), born: Number(f.born ?? before.born),
    });
    const nav: any = await read(world.flock, 'nav', [id]);
    if (nav !== undefined && nav !== null) run('INSERT OR REPLACE INTO navs VALUES (?, ?, ?)', key, now(), BigInt(nav).toString());
    run('INSERT OR REPLACE INTO meta VALUES (?, ?)', `chain:${key}`, JSON.stringify({ flights: Number(f.flights), refused: Number(f.refused) }));
  } catch (error) {
    console.error(`book of ${slug}: ${message(error)}`);
  }
}


