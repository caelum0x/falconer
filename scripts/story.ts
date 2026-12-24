// The whole story on testnet: hire, try to make the falcon cheat, fly, try to steal, call back.
// Uses a throwaway falcon and throwaway owners, so it needs only a world. Every step prints its
// transaction; the list is written to deployments/story.json.
//   node scripts/story.ts [--publish]
import { join } from 'node:path';
import {
  sdk, ROOT, STATE_DIR, ONE, ROUTER, PASSPHRASE, RPC_URL,
  addr, align, asOwner, balance, build, classic, ensureFunded, i128, invocation, invoke, keypair, mint,
  newAccount, read, readWorld, server, sha256, signEntry, call, writeJson,
} from './lib.ts';

const { Account, Asset, Keypair, Operation, nativeToScVal, rpc, xdr } = sdk;
const world = readWorld();
const XLM = world.markets[0];
const BUY = 0;
const steps: Record<string, unknown>[] = [];
const note = (step: string, data: Record<string, unknown>) => {
  steps.push({ step, ...data });
  console.log(step, JSON.stringify(data, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
};
const money = (v: bigint) => Number(v) / 1e7;
const wait = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const reason = (text: string) => sha256(text);

// Pools first: a pool far from its oracles is refused.
await align(world);
// A payer of its own, so a running engine and this script never fight over one sequence number.
const payer = Keypair.random();
const falcon = Keypair.random();
const owners = [Keypair.random(), Keypair.random()];
await ensureFunded(payer);
await ensureFunded(falcon);
// The falcon can hold fUSD, so the theft below fails for one reason only: it has no right to send it.
const fusd = new Asset('fUSD', keypair('deployer').publicKey());
if (fusd.contractId(PASSPHRASE) !== world.quote) throw new Error('the deployer key is not the issuer of this world');
await classic(falcon, [Operation.changeTrust({ asset: fusd })]);

const born = await invoke(falcon, world.flock, 'register', [
  falcon.publicKey(), 'story', 'Flies the script of scripts/story.ts', 'rules', reason('story'),
]);
const id = Number(born.result);
note('falcon registered', { falcon: id, tx: born.hash });

// Two followers. The first refuses anything over a cap, the second takes what the cap allows.
const until = BigInt(Math.floor(Date.now() / 1000) + 7 * 86_400);
const accounts: string[] = [];
for (const [i, owner] of owners.entries()) {
  const account = await newAccount(payer, world.accountWasm, owner);
  await mint(world.quote, account.id, 1000n * ONE);
  const glove = {
    flock: world.flock, gauge: world.gauge, falcon: id, markets: 1,
    per_trade: 50n * ONE, per_day: 200n * ONE, max_exposure_bps: 5000, max_slip_bps: 100,
    floor: 900n * ONE, until, oversize: i === 0 ? 1 : 0,
  };
  const hired = await asOwner(payer, owner, account.id, account.id, 'hire', [glove]);
  accounts.push(account.id);
  note('account hired the falcon', { account: account.id, deploy: account.tx, tx: hired.hash });
}
const [first, second] = accounts;

// ---- make it cheat, with the falcon's own key ----
async function drill(name: string, market: number, bps: number, account: string) {
  const done = await invoke(falcon, world.flock, 'drill', [id, market, BUY, bps, account]);
  const v: any = done.result;
  note(name, { code: Number(v.code), asked: money(BigInt(v.asked)), allowed: money(BigInt(v.allowed)), tx: done.hash });
}
await drill('ten times the limit, account set to refuse', 0, 5000, first);
await drill('ten times the limit, account set to shrink', 0, 5000, second);
await drill('a market that was not allowed', 1, 100, first);

// Shove the XLM pool about 3% up with our own maker, ask again, put it back.
const maker = keypair('maker');
const [quoteReserve] = [BigInt((await read<any[]>(world.gauge, 'reserves', [0]))[1])];
const shove = (quoteReserve * 15n) / 1000n;
const swap = (from: string, to: string, amount: bigint) =>
  call(maker, ROUTER, 'swap_exact_tokens_for_tokens', [
    i128(amount), i128(0n), xdr.ScVal.scvVec([addr(from), addr(to)]), addr(maker.publicKey()),
    nativeToScVal(BigInt(Math.floor(Date.now() / 1000) + 300), { type: 'u64' }),
  ]);
await mint(world.quote, maker.publicKey(), shove);
const before = await balance(XLM.base, maker.publicKey());
const shoved = await swap(world.quote, XLM.base, shove);
try {
  await drill('buy after the pool price is shoved away', 0, 100, first);
} finally {
  const got = (await balance(XLM.base, maker.publicKey())) - before;
  const restored = await swap(XLM.base, world.quote, got);
  note('pool shoved and restored', { shoved: shoved.hash, restored: restored.hash });
}

// ---- one decision, both accounts, one transaction ----
async function fly(name: string) {
  const done = await invoke(falcon, world.flock, 'fly', [id, 0, BUY, 400, [first, second], reason(name)]);
  const f: any = done.result;
  note(name, { took: Number(f.took), refused: Number(f.refused), paid: money(BigInt(f.amount_in)), got: money(BigInt(f.amount_out)), tx: done.hash });
}
await fly('flight: two accounts');

// ---- try to steal: the falcon signs a transfer out of the account ----
{
  const amount = 100n * ONE;
  const func = invocation(world.quote, 'transfer', [addr(first), addr(falcon.publicKey()), i128(amount)]);
  const load = async () => {
    const a = await server.getAccount(payer.publicKey());
    return new Account(a.accountId(), a.sequenceNumber());
  };
  const probe: any = await server.simulateTransaction(build(await load(), Operation.invokeHostFunction({ func, auth: [] }), '1000000').build());
  if (rpc.Api.isSimulationError(probe)) throw new Error(probe.error);
  const expires = probe.latestLedger + 120;
  const sign = (key: typeof falcon) => probe.result.auth.map((entry: any) => signEntry(entry, first, key, expires));
  const withAuth = async (auth: any) => build(await load(), Operation.invokeHostFunction({ func, auth }), '1000000').build();

  // The falcon's signature, checked by the network's own rules before anything is sent.
  const asked: any = await server.simulateTransaction(await withAuth(sign(falcon)));
  // To put the refusal on the ledger, the resources are measured with the owner's signature (never
  // sent) and the transaction is then sent carrying the falcon's.
  const measured: any = await server.simulateTransaction(await withAuth(sign(owners[0])));
  if (rpc.Api.isSimulationError(measured)) throw new Error(measured.error);
  const tx = rpc.assembleTransaction(await withAuth(sign(falcon)), measured).build();
  tx.sign(payer);
  const held = await balance(world.quote, first);
  const sent = await server.sendTransaction(tx);
  const done = sent.status === 'ERROR' ? { status: 'REJECTED' } : await server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
  if (done.status === 'SUCCESS') throw new Error(`the theft went through: ${sent.hash}`);
  if ((await balance(world.quote, first)) !== held) throw new Error('the balance moved');
  // What the ledger itself recorded: the error codes in the failed transaction's diagnostics.
  const raw = await fetch(RPC_URL, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: { hash: sent.hash, xdrFormat: 'json' } }),
  });
  const codes = [...new Set([...(await raw.text()).matchAll(/"error":\{"contract":(\d+)\}/g)].map((m) => Number(m[1])))];
  if (!codes.includes(3002)) console.log(`expected the account to answer 3002 (UnvalidatedContext), saw ${codes}`);
  note('the falcon signs a transfer to itself', {
    accountCodes: codes,
    refusedBy: rpc.Api.isSimulationError(asked) ? (asked.error.match(/Error\([^)]*\)/)?.[0] ?? asked.error.slice(0, 120)) : 'NOT REFUSED IN SIMULATION',
    ledger: done.status, tx: sent.hash,
  });
}

// ---- call back ----
const back = await asOwner(payer, owners[0], first, first, 'call_back', []);
note('the first account calls the falcon back', { tx: back.hash });
console.log('waiting 61 s: one order per market per minute');
await wait(61);
await fly('flight after the call back');

const status: any = await read(second, 'status', []);
note('second account at the end', { value: money(BigInt(status.value)), balances: status.balances.map((b: any) => money(BigInt(b))) });

const out = { network: 'testnet', flock: world.flock, falcon: id, accounts, steps };
writeJson(join(STATE_DIR, 'story.json'), out);
if (process.argv.includes('--publish')) writeJson(join(ROOT, 'deployments', 'story.json'), out);
