// The theft, all the way to the ledger. A transfer the account will refuse cannot be simulated, so its
// resources are taken from two places: the call itself (recorded without any signature) and the account's
// own "hired" transaction, which loaded everything its signature check reads. The falcon signs, the
// falcon pays the fee, and the network records the refusal as a failed transaction anybody can open.
import {
  Account, Keypair, Operation, SorobanDataBuilder, TransactionBuilder, rpc, xdr,
} from '@stellar/stellar-sdk';
import { RPC_URL } from './config.ts';
import { signEntry } from './chain/account.ts';
import { build, inTurn, server } from './chain/rpc.ts';
import { one } from './db.ts';

const FEE = 5_000_000; // stroops of testnet XLM, a ceiling for the resources declared below

type Footprint = { readOnly: any[]; readWrite: any[] };

/** The hire of an account made a moment ago, before the indexer has seen it. */
async function hireFromRpc(account: string): Promise<string | null> {
  const latest = (await server.getLatestLedger()).sequence;
  const found: any = await server.getEvents({
    startLedger: latest - 2000, limit: 20,
    filters: [{ type: 'contract', contractIds: [account], topics: [[xdr.ScVal.scvSymbol('hired').toXdr('base64'), '**']] }],
  } as never);
  return found.events.at(-1)?.txHash ?? null;
}

async function footprintOfHire(account: string): Promise<Footprint | null> {
  const hired = one<{ tx: string }>(`SELECT tx FROM events WHERE contract = ? AND name = 'hired' ORDER BY ts DESC LIMIT 1`, account);
  const tx = hired?.tx ?? await hireFromRpc(account);
  if (!tx) return null;
  const found: any = await server.getTransaction(tx);
  return found.envelopeXdr?.v1?.tx?.ext?.sorobanData?.resources?.footprint ?? null;
}

/** One footprint out of several: a key that any of them writes is written. */
function merge(parts: Footprint[]) {
  const id = (key: any) => key.toXdr('base64') as string;
  const write = new Map(parts.flatMap((p) => p.readWrite).map((k) => [id(k), k]));
  const read = new Map(parts.flatMap((p) => p.readOnly).filter((k) => !write.has(id(k))).map((k) => [id(k), k]));
  return { readOnly: [...read.values()], readWrite: [...write.values()] };
}

/** The error numbers the ledger itself recorded inside the failed transaction. */
async function recordedCodes(hash: string): Promise<number[]> {
  const raw = await fetch(RPC_URL, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: { hash, xdrFormat: 'json' } }),
  });
  return [...new Set([...(await raw.text()).matchAll(/"error":\{"contract":(\d+)\}/g)].map((m) => Number(m[1])))];
}

/**
 * Sends `func` authorised for `account` by `thief` alone. Returns the failed transaction's hash and codes,
 * or null when it could not be put on the ledger (the caller then has the simulation's refusal).
 */
export function sendTheft(thief: Keypair, func: any, account: string): Promise<{ tx: string; codes: number[] } | null> {
  return inTurn(thief.publicKey(), async () => {
    const hire = await footprintOfHire(account);
    if (!hire) return null;
    const load = async () => {
      const a = await server.getAccount(thief.publicKey());
      return new Account(a.accountId(), a.sequenceNumber());
    };
    const probe: any = await server.simulateTransaction(build(await load(), Operation.invokeHostFunction({ func, auth: [] })).build());
    if (rpc.Api.isSimulationError(probe)) return null;
    const auth = (probe.result?.auth ?? []).map((entry: any) => signEntry(entry, account, thief, probe.latestLedger + 120));
    const own = probe.transactionData.build().resources.footprint as Footprint;
    const all = merge([hire, own]);
    const data = new SorobanDataBuilder()
      .setFootprint(all.readOnly, all.readWrite)
      .setResources(20_000_000, 190_000, 60_000)
      .setResourceFee(String(FEE))
      .build();
    const source = await load();
    const tx = new TransactionBuilder(source, { fee: '1000', networkPassphrase: (await server.getNetwork()).passphrase })
      .addOperation(Operation.invokeHostFunction({ func, auth }))
      .setSorobanData(data as xdr.SorobanTransactionData)
      .setTimeout(60)
      .build();
    tx.sign(thief);
    const sent = await server.sendTransaction(tx);
    if (sent.status === 'ERROR') return null;
    const done = await server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
    if (done.status === 'SUCCESS') throw new Error(`the theft went through: ${sent.hash}. This is a fault in the account rules.`);
    if (done.status !== 'FAILED') return null;
    return { tx: sent.hash, codes: await recordedCodes(sent.hash) };
  });
}
