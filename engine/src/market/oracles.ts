// The same price rule the gauge contract uses (docs/INTERFACES.md section 3), readable before any
// contract of ours exists: fresh sources, median, drop anything 2% away, need two that agree.
import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { ORACLES, SYMBOLS, type Sym } from '../config.ts';
import { simulateCall } from '../chain/rpc.ts';
import { run } from '../db.ts';
import { publish } from '../bus.ts';
import { now } from '../util.ts';

export type Reading = { source: string; price: bigint; ts: number; used: boolean };
export type Quote = { market: number; symbol: Sym; price: bigint | null; ts: number; readings: Reading[] };

const symbol = (s: string) => xdr.ScVal.scvSymbol(s);

async function reflector(sym: Sym): Promise<Reading> {
  const asset = xdr.ScVal.scvVec([symbol('Other'), symbol(sym)]);
  const data = await simulateCall(ORACLES.reflector, 'lastprice', [asset]);
  return { source: 'Reflector', price: BigInt(data.price), ts: Number(data.timestamp), used: false };
}

async function redstone(sym: Sym): Promise<Reading> {
  const data = await simulateCall(ORACLES.redstone, 'read_price_data_for_feed', [nativeToScVal(sym, { type: 'string' })]);
  const ts = Math.floor(Number(data.package_timestamp) / 1000);
  return { source: 'RedStone', price: BigInt(data.price) * 1_000_000n, ts, used: false };
}

async function chainlink(): Promise<Reading> {
  const id = xdr.ScVal.scvBytes(Buffer.from(ORACLES.chainlinkBtc, 'hex'));
  const data = await simulateCall(ORACLES.chainlink, 'latest_round', [id, xdr.ScVal.scvU32(14)]);
  return { source: 'Chainlink', price: BigInt(data.answer), ts: Number(data.timestamp), used: false };
}

const MAX_AGE: Record<string, number> = { Reflector: 900, RedStone: 21_600, Chainlink: 21_600 };

export function agree(readings: Reading[], at: number): { price: bigint | null; readings: Reading[] } {
  const median = (values: bigint[]) => {
    const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2n;
  };
  const fresh = readings.filter((r) => r.price > 0n && at - r.ts <= MAX_AGE[r.source]);
  if (fresh.length < 2) return { price: null, readings };
  const middle = median(fresh.map((r) => r.price));
  const close = fresh.filter((r) => (r.price > middle ? r.price - middle : middle - r.price) * 10_000n <= middle * 200n);
  const marked = readings.map((r) => ({ ...r, used: close.includes(r) }));
  return { price: close.length >= 2 ? median(close.map((r) => r.price)) : null, readings: marked };
}

const latest = new Map<number, Quote>();
export const quoteOf = (market: number): Quote | undefined => latest.get(market);
export const quotes = (): Quote[] => [...latest.values()].sort((a, b) => a.market - b.market);

export async function refreshPrices(): Promise<void> {
  const at = now();
  for (const [market, sym] of SYMBOLS.entries()) {
    const sources = [reflector(sym), redstone(sym), ...(sym === 'BTC' ? [chainlink()] : [])];
    const read = (await Promise.allSettled(sources)).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    const { price, readings } = agree(read, at);
    const quote: Quote = { market, symbol: sym, price, ts: at, readings };
    latest.set(market, quote);
    run('INSERT OR REPLACE INTO ticks VALUES (?, ?, ?, ?)', at, market, price?.toString() ?? null,
      JSON.stringify(readings.map((r) => [r.source, r.price.toString(), r.ts, r.used])));
    publish('price', { market, symbol: sym, price: price?.toString() ?? null, ts: at });
  }
}

/** The last hour and a half from Reflector's own history, so a fresh copy has a line to draw. */
export async function backfillPrices(): Promise<void> {
  for (const [market, sym] of SYMBOLS.entries()) {
    const asset = xdr.ScVal.scvVec([symbol('Other'), symbol(sym)]);
    const history = await simulateCall(ORACLES.reflector, 'prices', [asset, xdr.ScVal.scvU32(20)]);
    for (const row of history ?? []) {
      run('INSERT OR IGNORE INTO ticks VALUES (?, ?, ?, ?)', Number(row.timestamp), market, String(row.price), '[]');
    }
  }
}

export const contractAddress = (id: string) => new Address(id).toScVal();
