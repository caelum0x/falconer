// Contract calls typed by the spec each contract carries on chain, so no generated client is needed.
import { contract, scValToNative } from '@stellar/stellar-sdk';
import type { Keypair } from '@stellar/stellar-sdk';
import { PASSPHRASE, RPC_URL } from '../config.ts';
import { call, server, simulateCall } from './rpc.ts';

const specs = new Map<string, contract.Spec>();
export async function specOf(contractId: string): Promise<contract.Spec> {
  let spec = specs.get(contractId);
  if (!spec) {
    const client = await contract.Client.from({ contractId, rpcUrl: RPC_URL, networkPassphrase: PASSPHRASE, server });
    spec = (client as any).spec as contract.Spec;
    specs.set(contractId, spec);
  }
  return spec;
}

/** Arguments are given by position, so the names in the Rust code do not matter here. */
export async function encode(contractId: string, fn: string, values: unknown[]) {
  const spec = await specOf(contractId);
  const inputs = spec.getFunc(fn).inputs;
  if (inputs.length !== values.length) throw new Error(`${fn} takes ${inputs.length} arguments, got ${values.length}`);
  return spec.funcArgsToScVals(fn, Object.fromEntries(inputs.map((input, i) => [input.name.toString(), values[i]])));
}

export async function read<T = any>(contractId: string, fn: string, values: unknown[] = []): Promise<T> {
  return unwrap(await simulateCall(contractId, fn, await encode(contractId, fn, values))) as T;
}

export async function invoke(key: Keypair, contractId: string, fn: string, values: unknown[]) {
  const sent = await call(key, contractId, fn, await encode(contractId, fn, values));
  return { hash: sent.hash, result: sent.retval ? scValToNative(sent.retval) : undefined };
}

const unwrap = (value: any) => (value && typeof value.unwrap === 'function' ? value.unwrap() : value);

/** The contract's State is a numbered enum. */
export const stateName = (value: unknown): string => ['Active', 'Stopped', 'CalledBack'][Number(value)] ?? 'Unknown';
