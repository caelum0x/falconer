// Reads our contracts' events into SQLite. The RPC keeps only a few days, so this is what keeps history.
import { contract, scValToNative, xdr } from '@stellar/stellar-sdk';
import { PASSPHRASE, RPC_URL, type World } from '../config.ts';
import { meta, run } from '../db.ts';
import { server } from '../chain/rpc.ts';
import { specOf } from '../chain/contracts.ts';
import { publish } from '../bus.ts';
import { json } from '../util.ts';

let accountSpec: { hash: string; spec: contract.Spec } | null = null;
async function specOfAccount(hash: string): Promise<contract.Spec> {
  if (accountSpec?.hash !== hash) {
    const wasm = await server.getContractWasmByHash(Buffer.from(hash, 'hex'));
    const client: any = await contract.Client.fromWasm(wasm, { contractId: 'C'.repeat(56), rpcUrl: RPC_URL, networkPassphrase: PASSPHRASE } as never);
    accountSpec = { hash, spec: client.spec };
  }
  return accountSpec.spec;
}

const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

function decode(spec: contract.Spec, topic: xdr.ScVal[], value: xdr.ScVal): { name: string; data: any } {
  try {
    const parsed: any = spec.parseEvent(topic, value);
    if (parsed) return { name: snake(parsed.name), data: parsed.data };
  } catch {
    // fall through to the raw form
  }
  return { name: String(scValToNative(topic[0])), data: { topics: topic.slice(1).map((t) => scValToNative(t)), value: scValToNative(value) } };
}

const PAGE = 200;
const FIRST_LOOK_BACK = 3000; // ledgers, about four hours
const hiredTopic = [xdr.ScVal.scvSymbol('hired').toXdr('base64'), '**'];

export async function indexerTurn(world: World): Promise<void> {
  const flockSpec = await specOf(world.flock);
  const account = await specOfAccount(world.accountWasm);
  const cursorKey = `cursor:${world.flock}`;
  const cursor = meta.get(cursorKey);
  const filters = [{ type: 'contract', contractIds: [world.flock] }, { type: 'contract', topics: [hiredTopic] }] as never;
  // The RPC refuses a long look back, so a first run starts close and then follows its own cursor.
  const close = async () => ({ filters, limit: PAGE, startLedger: (await server.getLatestLedger()).sequence - FIRST_LOOK_BACK });
  let request: object = cursor ? { filters, cursor, limit: PAGE } : await close();
  for (let page = 0; page < 20; page++) {
    let response: any;
    try {
      response = await server.getEvents(request as never);
    } catch (error) {
      // A cursor older than what the RPC keeps (a long pause): forget it and start close again.
      if (page > 0 || !cursor) throw error;
      meta.set(cursorKey, '');
      throw error;
    }
    for (const event of response.events) {
      const contractId = String(event.contractId);
      const { name, data } = decode(contractId === world.flock ? flockSpec : account, event.topic, event.value);
      const ts = Math.floor(Date.parse(event.ledgerClosedAt) / 1000);
      const added = run('INSERT OR IGNORE INTO events VALUES (?, ?, ?, ?, ?, ?)', event.id, ts, event.txHash, contractId, name, json(data));
      if (!added.changes) continue;
      if (name === 'hired') run('INSERT OR IGNORE INTO followers (account, falcon) VALUES (?, ?)', contractId, Number(data.falcon ?? data.topics?.[0]));
      if (name === 'refused') publish('refusal', { tx: event.txHash, ...data });
      if (name === 'flew') publish('flight', { tx: event.txHash, ...data });
    }
    if (!response.cursor) return;
    meta.set(cursorKey, response.cursor);
    if (response.events.length < PAGE) return;
    request = { filters, cursor: response.cursor, limit: PAGE };
  }
}
