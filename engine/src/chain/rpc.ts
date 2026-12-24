// Reads by simulation; writes one at a time per signing key so sequence numbers never collide.
import {
  Account, BASE_FEE, Contract, Keypair, Operation, TransactionBuilder, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import { PASSPHRASE, RPC_URL } from '../config.ts';

export const server = new rpc.Server(RPC_URL);
const NOBODY = Keypair.random().publicKey();

export function build(source: Account, operation: xdr.Operation, fee = BASE_FEE) {
  return new TransactionBuilder(source, { fee, networkPassphrase: PASSPHRASE }).addOperation(operation).setTimeout(60);
}

/** Calls a contract function without sending anything. Throws with the host's message when it fails. */
export async function simulateCall(contractId: string, fn: string, args: xdr.ScVal[] = []): Promise<any> {
  const tx = build(new Account(NOBODY, '0'), new Contract(contractId).call(fn, ...args)).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return sim.result ? scValToNative(sim.result.retval) : undefined;
}

const queues = new Map<string, Promise<unknown>>();
export function inTurn<T>(key: string, task: () => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(task);
  queues.set(key, next);
  return next;
}

export type Sent = { hash: string; retval?: xdr.ScVal; ledgerTime: number };

export async function submit(tx: any): Promise<Sent> {
  const sent = await server.sendTransaction(tx);
  if (sent.status === 'ERROR') throw new Error(`rejected: ${sent.errorResult?.toXdr('base64') ?? 'unknown'}`);
  const done = await server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
  if (done.status !== 'SUCCESS') throw new Error(`transaction ${sent.hash} ended ${done.status}`);
  return { hash: sent.hash, retval: (done as any).returnValue, ledgerTime: Number((done as any).createdAt ?? 0) };
}

/** Simulates, signs and sends one operation with the source account's authority. */
export function send(key: Keypair, operation: xdr.Operation): Promise<Sent> {
  return inTurn(key.publicKey(), async () => {
    const source = await server.getAccount(key.publicKey());
    const tx = await server.prepareTransaction(build(source, operation, '1000000').build());
    tx.sign(key);
    return submit(tx);
  });
}

export const call = (key: Keypair, contractId: string, fn: string, args: xdr.ScVal[]) =>
  send(key, new Contract(contractId).call(fn, ...args));

export { Operation };
