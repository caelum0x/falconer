// Our market maker: keeps our own test pools near the oracle price. Real Soroswap pair and router
// contracts; the tokens, the liquidity and the maker are ours.
import { SYMBOLS, type World, PRICE, ONE } from '../config.ts';
import { read } from '../chain/contracts.ts';
import { call, inTurn, simulateCall } from '../chain/rpc.ts';
import { keypair, ensureFunded } from '../keys.ts';
import { quoteOf, contractAddress } from '../market/oracles.ts';
import { nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { log, now } from '../util.ts';

export const ROUTER = 'CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD';
const i128 = (v: bigint) => nativeToScVal(v, { type: 'i128' });

export const balanceOf = async (token: string, who: string): Promise<bigint> =>
  BigInt(await simulateCall(token, 'balance', [contractAddress(who)]));

export const mint = (token: string, to: string, amount: bigint) =>
  call(keypair('deployer'), token, 'mint', [contractAddress(to), i128(amount)]);

export async function reserves(world: World, market: number): Promise<{ base: bigint; quote: bigint }> {
  const [base, quote] = await read<any[]>(world.gauge, 'reserves', [market]);
  return { base: BigInt(base), quote: BigInt(quote) };
}

const sqrt = (n: bigint) => {
  let x = BigInt(Math.floor(Math.sqrt(Number(n))));
  for (let i = 0; i < 4 && x > 0n; i++) x = (x + n / x) >> 1n;
  return x;
};

/** Swaps so that the pool's price becomes `target`. */
export async function moveTo(world: World, market: number, target: bigint): Promise<string | null> {
  const maker = keypair('maker');
  await ensureFunded(maker);
  const r = await reserves(world, market);
  const k = r.base * r.quote;
  const wantedQuote = sqrt((k * target) / PRICE);
  const buying = wantedQuote > r.quote;
  const tokenIn = buying ? world.quote : world.markets[market].base;
  const tokenOut = buying ? world.markets[market].base : world.quote;
  const gap = buying ? wantedQuote - r.quote : sqrt((k * PRICE) / target) - r.base;
  const amountIn = (gap * 1000n) / 997n;
  if (amountIn < ONE / 1000n) return null;
  if ((await balanceOf(tokenIn, maker.publicKey())) < amountIn) await mint(tokenIn, maker.publicKey(), amountIn * 20n);
  const path = xdr.ScVal.scvVec([contractAddress(tokenIn), contractAddress(tokenOut)]);
  const sent = await call(maker, ROUTER, 'swap_exact_tokens_for_tokens', [
    i128(amountIn), i128(0n), path, contractAddress(maker.publicKey()), nativeToScVal(BigInt(now() + 120), { type: 'u64' }),
  ]);
  return sent.hash;
}

export const makerQueue = <T>(task: () => Promise<T>) => inTurn('maker-plan', task);

export function makerTurn(world: World): Promise<void> {
  return makerQueue(async () => {
    for (const [market, symbol] of SYMBOLS.entries()) {
      const oracle = quoteOf(market)?.price;
      if (!oracle) continue;
      const r = await reserves(world, market);
      const spot = (r.quote * PRICE) / r.base;
      const off = Number(((spot - oracle) * 10_000n) / oracle);
      if (Math.abs(off) <= 30) continue;
      const hash = await moveTo(world, market, oracle);
      if (hash) log(`maker: ${symbol} pool was ${off} bps off the oracle, swapped ${hash}`);
    }
  });
}

