/** The one way this app changes anything on chain: simulate, let the account's owner sign, hand it to the sponsor. */
import {Account, BASE_FEE, Keypair, Operation, TransactionBuilder, rpc, scValToNative, type xdr} from '@stellar/stellar-sdk';
import {PASSPHRASE, RPC_URL} from '../lib/chain';

export const server = new rpc.Server(RPC_URL);

export type SignEntry = (entry: xdr.SorobanAuthorizationEntry, validUntil: number) => Promise<xdr.SorobanAuthorizationEntry>;
export interface Submitted { hash: string; result?: unknown }

type HostFunctionOp = Parameters<typeof Operation.invokeHostFunction>[0];

export async function submit(operation: xdr.Operation, sign: SignEntry): Promise<Submitted> {
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), {
    fee: BASE_FEE,
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(operation)
    .setTimeout(120)
    .build();
  const func = (tx.operations[0] as unknown as HostFunctionOp).func;

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim)) throw new Error((sim as rpc.Api.SimulateTransactionErrorResponse).error);
  const {sequence} = await server.getLatestLedger();
  const auth = await Promise.all((sim.result?.auth ?? []).map(entry => sign(entry, sequence + 120)));

  // /relay speaks Smart Account Kit's relayer shape, not the API envelope.
  const response = await fetch('/relay', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({func: func.toXdr('base64'), auth: auth.map(a => a.toXdr('base64'))}),
  });
  const sent = (await response.json().catch(() => null)) as {success: boolean; hash?: string; error?: string} | null;
  if (!sent) throw new Error('The engine is not answering.');
  if (!sent.success || !sent.hash) throw new Error(sent.error ?? 'The network refused the transaction.');
  await waitFor(sent.hash);
  return {hash: sent.hash, result: sim.result ? scValToNative(sim.result.retval) : undefined};
}

async function waitFor(hash: string) {
  for (let i = 0; i < 40; i++) {
    const status = await server.getTransaction(hash);
    if (status.status === rpc.Api.GetTransactionStatus.SUCCESS) return;
    if (status.status === rpc.Api.GetTransactionStatus.FAILED) throw new Error('The transaction failed on the ledger.');
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('The ledger has not confirmed it yet. Check the hash on the explorer.');
}
