// Creates a Falconer world on testnet, or checks the published one.
//   node scripts/world.ts --new [--publish]          new contracts, markets and falcons
//   node scripts/world.ts --from deployments/testnet.json   use what is already on chain
// Keys are made for the run and kept in .falconer/keys.json. No secret goes into the world file.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FALCONS } from '../engine/src/falcons/index.ts';
import {
  sdk, PASSPHRASE, ROOT, STATE_DIR, FACTORY, ONE, PRICE, SLUGS,
  addr, align, balance, classic, deploy, ensureFunded, hasWasm, invoke, keypair, mint, read, readWorld,
  send, sha256, simulateCall, topUp, trader, upload, wasmFile, writeJson, server, type World,
} from './lib.ts';

const { Asset, Operation } = sdk;
const REFLECTOR = 'CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63';
const REDSTONE = 'CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3';
const CHAINLINK = 'CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4';
const CHAINLINK_BTC = '01a0b4d920000332000000000000000000000000000000000000000000000000';
const SYMBOLS = ['XLM', 'BTC', 'ETH'];
/** fUSD on each side of each pool. */
const DEPTH = 10_000_000n * ONE;
const SEASON_DAYS = 90;

const sources = (symbol: string) => [
  { tag: 'Reflector', values: [REFLECTOR, symbol] },
  { tag: 'RedStone', values: [REDSTONE, symbol] },
  ...(symbol === 'BTC' ? [{ tag: 'Chainlink', values: [CHAINLINK, Buffer.from(CHAINLINK_BTC, 'hex')] }] : []),
];

async function reusePublished(path: string): Promise<void> {
  const world = readWorld(path);
  for (const [name, id] of [['gauge', world.gauge], ['flock', world.flock]] as const) {
    const onChain = await server.getContractWasmByContractId(id);
    const local = sha256(wasmFile(name));
    if (!sha256(onChain).equals(local)) throw new Error(`${name} ${id} on testnet is not the code in wasm/${name}.wasm`);
    console.log(`${name} ${id} matches wasm/${name}.wasm`);
  }
  if (!(await hasWasm(Buffer.from(world.accountWasm, 'hex')))) throw new Error('the account code is not on testnet');
  writeJson(join(STATE_DIR, 'world.json'), world);
  console.log(`world written to ${join(STATE_DIR, 'world.json')}`);
}

async function create(publish: boolean): Promise<void> {
  const txs: Record<string, string> = {};
  const deployer = keypair('deployer');
  const maker = keypair('maker');
  await topUp(deployer, 30_000);
  for (const key of [maker, keypair('sponsor'), keypair('keeper'), ...SLUGS.map(trader)]) await ensureFunded(key);
  console.log('keys funded');

  // Our test tokens: classic assets issued by the deployer, used through their asset contracts.
  const assets = ['fUSD', ...SYMBOLS.map((s) => `t${s}`)].map((code) => new Asset(code, deployer.publicKey()));
  const tokens: string[] = [];
  for (const asset of assets) {
    const id = asset.contractId(PASSPHRASE);
    try {
      await simulateCall(id, 'decimals');
    } catch {
      txs[`token ${asset.getCode()}`] = (await send(deployer, Operation.createStellarAssetContract({ asset }))).hash;
    }
    tokens.push(id);
  }
  // Accounts that are not contracts need trustlines to hold them.
  for (const key of [maker, ...SLUGS.map(trader)]) {
    await classic(key, assets.map((asset) => Operation.changeTrust({ asset })));
  }
  const [quote, ...bases] = tokens;

  const markets = [];
  for (const [i, symbol] of SYMBOLS.entries()) {
    const base = bases[i];
    let pair: string;
    try {
      pair = await read<string>(FACTORY, 'get_pair', [quote, base]);
    } catch {
      txs[`pair ${symbol}`] = (await invoke(deployer, FACTORY, 'create_pair', [quote, base])).hash;
      pair = await read<string>(FACTORY, 'get_pair', [quote, base]);
    }
    if ((await balance(quote, pair)) === 0n) {
      const oracle: any = await read(REFLECTOR, 'lastprice', [{ tag: 'Other', values: [symbol] }]);
      const amount = (DEPTH * PRICE) / BigInt(oracle.price);
      await mint(quote, pair, DEPTH);
      await mint(base, pair, amount);
      txs[`seed ${symbol}`] = (await invoke(deployer, pair, 'deposit', [deployer.publicKey()])).hash;
    }
    markets.push({ id: i, symbol, base, pair });
    console.log(`market ${symbol}: pair ${pair}`);
  }

  for (const name of ['gauge', 'flock', 'glove_account'] as const) {
    const up = await upload(deployer, wasmFile(name));
    if (up.tx) txs[`upload ${name}`] = up.tx;
    console.log(`code ${name}: ${up.hash.toString('hex')}`);
  }

  const gauge = await deploy(deployer, wasmFile('gauge'), {
    quote,
    markets: markets.map((m) => ({ base: m.base, pair: m.pair, sources: sources(m.symbol), symbol: m.symbol })),
  });
  txs['deploy gauge'] = gauge.tx;
  const start = Math.floor(Date.now() / 1000);
  const end = start + SEASON_DAYS * 86_400;
  const flock = await deploy(deployer, wasmFile('flock'), {
    gauge: gauge.id, season_start: BigInt(start), season_end: BigInt(end),
  });
  txs['deploy flock'] = flock.tx;
  console.log(`gauge ${gauge.id}\nflock ${flock.id}`);

  const falcons = [];
  for (const [i, slug] of SLUGS.entries()) {
    const mind = FALCONS.find((f) => f.slug === slug)!;
    // The hash of the source file that decides for this falcon.
    const code = sha256(readFileSync(join(ROOT, 'engine/src/falcons', mind.mind === 'llm' ? 'llm.ts' : 'rules.ts')));
    const key = trader(slug);
    const born = await invoke(key, flock.id, 'register', [key.publicKey(), mind.name, mind.style, mind.mind, code]);
    txs[`register ${slug}`] = born.hash;
    falcons.push({ id: i, slug, trader: key.publicKey() });
  }

  const world: World = {
    network: 'testnet',
    gauge: gauge.id,
    flock: flock.id,
    accountWasm: sha256(wasmFile('glove_account')).toString('hex'),
    quote,
    markets,
    falcons,
    season: { start, end },
    txs,
  };
  writeJson(join(STATE_DIR, 'world.json'), world);
  await align(world);
  if (publish) writeJson(join(ROOT, 'deployments', 'testnet.json'), world);
  console.log(`world written to ${join(STATE_DIR, 'world.json')}${publish ? ' and deployments/testnet.json' : ''}`);
}

const args = process.argv.slice(2);
const from = args.includes('--from') ? args[args.indexOf('--from') + 1] : undefined;
if (from) await reusePublished(from);
else if (args.includes('--new') || !existsSync(join(STATE_DIR, 'world.json'))) await create(args.includes('--publish'));
else console.log('a world exists already; --new makes another one');
