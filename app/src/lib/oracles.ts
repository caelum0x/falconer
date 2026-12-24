/** Reads the three public oracle contracts on testnet straight from the browser: real data with no engine and no wallet. */
import {Account, Address, BASE_FEE, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr} from '@stellar/stellar-sdk';
import {useEffect, useState} from 'react';
import {CHAINLINK, CHAINLINK_BTC_ID, MARKETS, type MarketSymbol, PASSPHRASE, REDSTONE_ADAPTER, REFLECTOR, RPC_URL} from './chain';

const server = new rpc.Server(RPC_URL);
const source = Keypair.random().publicKey();

export async function read(contractId: string, fn: string, ...args: xdr.ScVal[]): Promise<unknown> {
  const tx = new TransactionBuilder(new Account(source, '0'), {fee: BASE_FEE, networkPassphrase: PASSPHRASE})
    .addOperation(new Contract(contractId).call(fn, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error(`cannot read ${fn}`);
  return scValToNative(sim.result.retval);
}

export interface Feed { source: 'Reflector' | 'RedStone' | 'Chainlink'; contract: string; price: number; ts: number }
export type Feeds = Partial<Record<MarketSymbol, Feed[]>>;

async function reflector(symbol: MarketSymbol): Promise<Feed> {
  const asset = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Other'), xdr.ScVal.scvSymbol(symbol)]);
  const v = (await read(REFLECTOR, 'lastprice', asset)) as {price: bigint; timestamp: bigint};
  return {source: 'Reflector', contract: REFLECTOR, price: Number(v.price) / 1e14, ts: Number(v.timestamp)};
}
async function redstone(symbol: MarketSymbol): Promise<Feed> {
  const v = (await read(REDSTONE_ADAPTER, 'read_price_data_for_feed', nativeToScVal(symbol, {type: 'string'}))) as {
    price: bigint;
    package_timestamp: bigint;
  };
  return {source: 'RedStone', contract: REDSTONE_ADAPTER, price: Number(v.price) / 1e8, ts: Number(v.package_timestamp) / 1000};
}
async function chainlinkBtc(): Promise<Feed> {
  const id = xdr.ScVal.scvBytes(Uint8Array.from(CHAINLINK_BTC_ID.match(/../g)!.map(h => parseInt(h, 16))));
  const v = (await read(CHAINLINK, 'latest_round', id, nativeToScVal(8, {type: 'u32'}))) as {answer: bigint; timestamp: bigint};
  return {source: 'Chainlink', contract: CHAINLINK, price: Number(v.answer) / 1e8, ts: Number(v.timestamp)};
}

export async function readFeeds(): Promise<Feeds> {
  const entries = await Promise.all(
    MARKETS.map(async symbol => {
      const jobs = [reflector(symbol), redstone(symbol), ...(symbol === 'BTC' ? [chainlinkBtc()] : [])];
      const done = await Promise.allSettled(jobs);
      return [symbol, done.flatMap(r => (r.status === 'fulfilled' ? [r.value] : []))] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export function useFeeds(everyMs = 30_000) {
  const [feeds, setFeeds] = useState<Feeds | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () =>
      readFeeds()
        .then(f => {
          if (!live) return;
          const any = Object.values(f).some(list => list && list.length > 0);
          setFailed(!any);
          if (any) setFeeds(f);
        })
        .catch(() => live && setFailed(true));
    void load();
    const timer = window.setInterval(() => !document.hidden && void load(), everyMs);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [everyMs]);
  return {feeds, failed};
}
