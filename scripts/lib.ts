// What the world, story and measure scripts share. Signing and calling come from the engine.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as sdk from '../engine/node_modules/@stellar/stellar-sdk/lib/esm/index.js';
import { PASSPHRASE, ROOT, RPC_URL, STATE_DIR, ED25519_VERIFIER, type World } from '../engine/src/config.ts';
import { build, call, send, server, submit, simulateCall } from '../engine/src/chain/rpc.ts';
import { encode, invoke, read } from '../engine/src/chain/contracts.ts';
import { externalSigner, invocation, sendForAccount, signEntry } from '../engine/src/chain/account.ts';
import { ensureFunded, keypair, trader, SLUGS } from '../engine/src/keys.ts';

export {
  sdk, PASSPHRASE, ROOT, RPC_URL, STATE_DIR, ED25519_VERIFIER, build, call, send, server, submit,
  simulateCall, encode, invoke, read, externalSigner, invocation, sendForAccount, signEntry,
  ensureFunded, keypair, trader, SLUGS,
};
export type { World };

const { Address, Keypair, Operation, xdr, nativeToScVal, scValToNative } = sdk;
export type Key = InstanceType<typeof sdk.Keypair>;

export const ONE = 10_000_000n;
export const PRICE = 100_000_000_000_000n;
export const FACTORY = 'CDP3HMUH6SMS3S7NPGNDJLULCOXXEPSHY4JKUKMBNQMATHDHWXRRJTBY';
export const ROUTER = 'CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD';

export const addr = (a: string) => new Address(a).toScVal();
export const i128 = (v: bigint) => nativeToScVal(v, { type: 'i128' });
export const sha256 = (data: Uint8Array | string) => createHash('sha256').update(data).digest();

export const wasmFile = (name: 'gauge' | 'flock' | 'glove_account') => readFileSync(join(ROOT, 'wasm', `${name}.wasm`));

export async function hasWasm(hash: Buffer): Promise<boolean> {
  try {
    await server.getContractWasmByHash(hash);
    return true;
  } catch {
    return false;
  }
}

/** Uploads the code only when the network does not have it yet. */
export async function upload(payer: Key, wasm: Buffer) {
  const hash = sha256(wasm);
  if (await hasWasm(hash)) return { hash, tx: undefined };
  const sent = await send(payer, Operation.uploadContractWasm({ wasm }));
  return { hash, tx: sent.hash };
}

/** Deploys an instance; constructor arguments are named as in the Rust code. */
export async function deploy(payer: Key, wasm: Buffer, args: Record<string, unknown>) {
  const spec = sdk.contract.Spec.fromWasm(wasm);
  const sent = await send(payer, Operation.createCustomContract({
    address: new Address(payer.publicKey()),
    wasmHash: sha256(wasm),
    constructorArgs: spec.funcArgsToScVals('__constructor', args),
  }));
  return { id: scValToNative(sent.retval!) as string, tx: sent.hash };
}

/** A classic (not contract) transaction, such as trustlines. */
export async function classic(key: Key, operations: any[]): Promise<string> {
  const source = await server.getAccount(key.publicKey());
  const tx = build(source, operations[0]);
  for (const op of operations.slice(1)) tx.addOperation(op);
  const built = tx.build();
  built.sign(key);
  return (await submit(built)).hash;
}

export async function xlmBalance(address: string): Promise<number> {
  // Horizon sometimes times out on the first try
  let response: Response | null = null;
  for (let attempt = 1; !response; attempt++) {
    response = await fetch(`https://horizon-testnet.stellar.org/accounts/${address}`, { signal: AbortSignal.timeout(30_000) })
      .catch((error) => { if (attempt >= 5) throw error; return null; });
    if (!response) await new Promise((r) => setTimeout(r, 3000 * attempt));
  }
  if (!response.ok) return 0;
  const body: any = await response.json();
  return Number(body.balances.find((b: any) => b.asset_type === 'native')?.balance ?? 0);
}

/** Uploading code costs thousands of test XLM: fill up from throwaway friendbot accounts. */
export async function topUp(key: Key, atLeast: number): Promise<void> {
  await ensureFunded(key);
  for (let i = 0; i < 6 && (await xlmBalance(key.publicKey())) < atLeast; i++) {
    const helper = Keypair.random();
    await ensureFunded(helper);
    await classic(helper, [Operation.accountMerge({ destination: key.publicKey() })]);
  }
}

export const mint = async (token: string, to: string, amount: bigint) =>
  (await call(keypair('deployer'), token, 'mint', [addr(to), i128(amount)])).hash;

export const balance = async (token: string, who: string): Promise<bigint> =>
  BigInt(await simulateCall(token, 'balance', [addr(who)]));

/** A new glove account whose owner is an ed25519 key. */
export async function newAccount(payer: Key, accountWasm: string, owner: Key) {
  const sent = await send(payer, Operation.createCustomContract({
    address: new Address(payer.publicKey()),
    wasmHash: Buffer.from(accountWasm, 'hex'),
    constructorArgs: [xdr.ScVal.scvVec([externalSigner(owner)]), xdr.ScVal.scvMap([])],
  }));
  return { id: scValToNative(sent.retval!) as string, tx: sent.hash };
}

/** A call the account itself has to approve, signed by `key`. */
export async function asOwner(payer: Key, owner: Key, account: string, contract: string, fn: string, args: unknown[]) {
  return sendForAccount(payer, invocation(contract, fn, await encode(contract, fn, args)), account, owner);
}

export function readWorld(path = join(STATE_DIR, 'world.json')): World {
  return JSON.parse(readFileSync(path, 'utf8')) as World;
}

export function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2)}\n`);
}

/** Brings every pool back within 10 bps of its oracle price, with our own maker. */
export async function align(world: World): Promise<void> {
  const { moveTo, reserves } = await import('../engine/src/loops/maker.ts');
  for (const market of world.markets) {
    const oracle: any = await read(world.gauge, 'price', [market.id]);
    if (!oracle) continue;
    const r = await reserves(world, market.id);
    const off = ((r.quote * PRICE) / r.base - BigInt(oracle.price)) * 10_000n / BigInt(oracle.price);
    if (off > 10n || off < -10n) await moveTo(world, market.id, BigInt(oracle.price));
  }
}
