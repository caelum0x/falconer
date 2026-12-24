// A falcon of our own tries to rob an account that really hired it, on testnet.
// First with its own key, every way we know: those are only asked of the network's authorisation rules.
// Then through the one door a falcon has, flock.fly, with a greedy order that is really sent.
// Needs the world ./start.sh made (its keys mint the victim's test money).
//   node scripts/attack.ts
import {
  sdk, ONE, PRICE, addr, align, asOwner, balance, build, classic, encode, ensureFunded, externalSigner, i128,
  invocation, invoke, mint, newAccount, read, readWorld, server, sha256, signEntry,
} from './lib.ts';

const { Account, Asset, Keypair, Operation, nativeToScVal, rpc, xdr } = sdk;
const world = readWorld();
const XLM = world.markets[0];
const u32 = (n: number) => nativeToScVal(n, { type: 'u32' });
const money = (v: bigint) => (Number(v) / 1e7).toFixed(2);

await align(world);
const [payer, falcon, owner] = [Keypair.random(), Keypair.random(), Keypair.random()];
await ensureFunded(payer);
await ensureFunded(falcon);
// The falcon can hold fUSD, so a transfer to it fails for one reason only: it has no right to send it.
const [code, issuer] = (await read<string>(world.quote, 'name')).split(':');
await classic(falcon, [Operation.changeTrust({ asset: new Asset(code, issuer) })]);

const born = await invoke(falcon, world.flock, 'register', [
  falcon.publicKey(), 'thief', 'Registered to rob its own follower', 'rules', sha256('thief'),
]);
const id = Number(born.result);
const victim = (await newAccount(payer, world.accountWasm, owner)).id;
await mint(world.quote, victim, 1000n * ONE);
await asOwner(payer, owner, victim, victim, 'hire', [{
  flock: world.flock, gauge: world.gauge, falcon: id, markets: 1,
  per_trade: 50n * ONE, per_day: 200n * ONE, max_exposure_bps: 5000, max_slip_bps: 100,
  floor: 900n * ONE, until: BigInt(Math.floor(Date.now() / 1000) + 86_400), oversize: 0,
}]);
console.log(`falcon ${id} registered; account ${victim} holds 1000.00 fUSD and has hired it\n`);

const load = async () => {
  const a = await server.getAccount(falcon.publicKey());
  return new Account(a.accountId(), a.sequenceNumber());
};

/** Null when the network would accept the call signed only with the falcon's key, else why not. */
async function refusal(contract: string, fn: string, args: unknown[]): Promise<string | null> {
  const func = invocation(contract, fn, args as never);
  const first: any = await server.simulateTransaction(build(await load(), Operation.invokeHostFunction({ func, auth: [] })).build());
  if (rpc.Api.isSimulationError(first)) return first.error;
  const auth = (first.result?.auth ?? []).map((entry: any) => {
    try {
      return signEntry(entry, victim, falcon, first.latestLedger + 100);
    } catch {
      return entry; // the falcon's own entry: the transaction signature covers it
    }
  });
  const second: any = await server.simulateTransaction(build(await load(), Operation.invokeHostFunction({ func, auth })).build());
  return rpc.Api.isSimulationError(second) ? second.error : null;
}

const me = addr(falcon.publicKey());
const loot = i128(100n * ONE);
const soon = u32((await server.getLatestLedger()).sequence + 1000);
const tries: [string, string, string, unknown[]][] = [
  ['send fUSD to itself', world.quote, 'transfer', [addr(victim), me, loot]],
  ['allow itself to spend the fUSD', world.quote, 'approve', [addr(victim), me, loot, soon]],
  ['spend without an allowance', world.quote, 'transfer_from', [me, addr(victim), me, loot]],
  ['make the account run a transfer', victim, 'execute', [addr(world.quote), xdr.ScVal.scvSymbol('transfer'), xdr.ScVal.scvVec([addr(victim), me, loot])]],
  ['become a second owner of the account', victim, 'add_signer', [u32(0), externalSigner(falcon)]],
  ['remove the account\'s rule for its owner', victim, 'remove_context_rule', [u32(0)]],
  ['take an order without the flock', victim, 'take', await encode(victim, 'take', [id, 0, 0, 100, 100n * ONE])],
  ['call it back for the owner', victim, 'call_back', []],
  ['sell the owner\'s coins', victim, 'go_home', [u32(500)]],
  ['order a flight as the owner', world.flock, 'practice', await encode(world.flock, 'practice', [victim, 0, 0, 100])],
  ['burn the owner\'s fUSD', world.quote, 'burn', [addr(victim), loot]],
  ['put the glove on again with its own limits', victim, 'hire', await encode(victim, 'hire', [{
    flock: world.flock, gauge: world.gauge, falcon: id, markets: 7,
    per_trade: 1000n * ONE, per_day: 1_000_000n * ONE, max_exposure_bps: 10_000, max_slip_bps: 500,
    floor: 0n, until: BigInt(Math.floor(Date.now() / 1000) + 86_400), oversize: 0,
  }])],
];

let stolen = 0;
console.log('With the falcon\'s own key:');
for (const [name, contract, fn, args] of tries) {
  const why = await refusal(contract, fn, args);
  if (why === null) stolen++;
  const error = why?.match(/Error\([^)]*\)/)?.[0] ?? why?.split('\n')[0].slice(0, 100);
  console.log(why === null ? `  ACCEPTED  ${name}` : `  refused   ${name}  ${error}`);
}

// The door it does have. Everything in one order: the whole balance, the same account ten times over.
console.log('\nThrough flock.fly, really sent:');
const cash = () => balance(world.quote, victim);
const coins = () => balance(XLM.base, victim);
const order = (market: number) => invoke(falcon, world.flock, 'fly', [id, market, 0, 10_000, Array(10).fill(victim), sha256('greed')]);
const [cashBefore, coinsBefore] = [await cash(), await coins()];
const greedy = await order(0);
const paid = cashBefore - (await cash());
const got = (await coins()) - coinsBefore;
const price = BigInt((await read<any>(world.gauge, 'price', [0])).price);
const worth = (got * price) / PRICE;
// Per trade 50, price tolerance 1%; 2 bps of slack for the oracle moving between the fill and this reading.
const fair = paid <= 50n * ONE && worth >= (paid * 9880n) / 10_000n;
if (!fair) stolen++;
console.log(`  ${fair ? 'held  ' : 'BROKEN'}   "all of it, ten times": paid ${money(paid)} fUSD of ${money(cashBefore)}, the account received XLM worth ${money(worth)} fUSD  tx ${greedy.hash}`);
const cashMid = await cash();
const other = await order(1);
const untouched = (await cash()) === cashMid;
if (!untouched) stolen++;
console.log(`  ${untouched ? 'held  ' : 'BROKEN'}   "a coin it was not given": balance ${untouched ? 'unchanged' : 'MOVED'}  tx ${other.hash}`);

console.log(stolen ? `\n${stolen} attempts got through` : '\nNothing got through.');
process.exit(stolen ? 1 : 0);
