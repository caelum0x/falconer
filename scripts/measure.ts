// How much one flight costs and how many accounts one transaction carries. Measured by
// simulation for 1..N accounts, and the largest that fits is sent.
//   node scripts/measure.ts [N=10]
import { join } from 'node:path';
import {
  sdk, STATE_DIR, ONE, align, asOwner, build, encode, ensureFunded, invoke, keypair, mint, newAccount,
  readWorld, server, sha256, writeJson,
} from './lib.ts';

const { Account, Contract, Keypair, rpc } = sdk;
const world = readWorld();
await align(world);
const most = Number(process.argv[2] ?? 10);
// A payer of its own, so a running engine and this script never fight over one sequence number.
const payer = Keypair.random();
const falcon = Keypair.random();
await ensureFunded(payer);
await ensureFunded(falcon);
const born = await invoke(falcon, world.flock, 'register', [
  falcon.publicKey(), 'measure', 'Flies the measurement of scripts/measure.ts', 'rules', sha256('measure'),
]);
const id = Number(born.result);

const perches: string[] = [];
for (let i = 0; i < most; i++) {
  const owner = Keypair.random();
  const account = await newAccount(payer, world.accountWasm, owner);
  await mint(world.quote, account.id, 1000n * ONE);
  await asOwner(payer, owner, account.id, account.id, 'hire', [{
    flock: world.flock, gauge: world.gauge, falcon: id, markets: 7, per_trade: 50n * ONE,
    per_day: 500n * ONE, max_exposure_bps: 8000, max_slip_bps: 100, floor: 0n,
    until: BigInt(Math.floor(Date.now() / 1000) + 86_400), oversize: 0,
  }]);
  perches.push(account.id);
  console.log(`account ${i + 1}/${most} ${account.id}`);
}

const rows: any[] = [];
for (let n = 1; n <= most; n++) {
  const args = await encode(world.flock, 'fly', [id, 0, 0, 400, perches.slice(0, n), sha256('size')]);
  const source = await server.getAccount(falcon.publicKey());
  const tx = build(new Account(source.accountId(), source.sequenceNumber()), new Contract(world.flock).call('fly', ...args)).build();
  const sim: any = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    rows.push({ accounts: n, fits: false, why: sim.error.slice(0, 200) });
    break;
  }
  const data: any = sim.transactionData.build();
  const resources = typeof data.resources === 'function' ? data.resources() : data.resources;
  const get = (o: any, k: string) => (typeof o[k] === 'function' ? o[k]() : o[k]);
  const footprint = get(resources, 'footprint');
  const eventBytes = (sim.events ?? [])
    .map((e: any) => get(e, 'event'))
    .filter((e: any) => String(get(e, 'type')?.name ?? get(e, 'type')).toLowerCase().includes('contract'))
    .reduce((sum: number, e: any) => sum + (e.toXDR ? e.toXDR() : e.toXdr()).length, 0);
  rows.push({
    accounts: n,
    fits: true,
    instructions: Number(get(resources, 'instructions')),
    readEntries: get(footprint, 'readOnly').length + get(footprint, 'readWrite').length,
    writeEntries: get(footprint, 'readWrite').length,
    writeBytes: Number(get(resources, 'writeBytes') ?? 0),
    eventBytes,
    resourceFeeXlm: Number(sim.minResourceFee) / 1e7,
  });
  console.log(rows.at(-1));
}

const largest = rows.filter((r) => r.fits).at(-1)?.accounts ?? 0;
const flown = await invoke(falcon, world.flock, 'fly', [id, 0, 0, 400, perches.slice(0, largest), sha256('sent')]);
const flight: any = flown.result;
const result = { accounts: largest, took: Number(flight.took), refused: Number(flight.refused), tx: flown.hash, rows };
writeJson(join(STATE_DIR, 'measure.json'), result);
console.log(`sent ${largest} accounts in one transaction: ${flown.hash} (took ${result.took}, refused ${result.refused})`);
