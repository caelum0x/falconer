/** The calls an owner makes: hire, call back, go home, and one test flight ordered by the owner. */
import {Address, Contract, nativeToScVal, xdr} from '@stellar/stellar-sdk';
import type {Glove, Deployed as World} from '../api/types';
import {ownerSigner} from './signers';
import {submit} from './submit';

const u32 = (n: number) => nativeToScVal(n, {type: 'u32'});
const u64 = (n: number) => nativeToScVal(BigInt(n), {type: 'u64'});
const i128 = (n: string) => nativeToScVal(BigInt(n), {type: 'i128'});

/** A #[contracttype] struct is a map whose symbol keys must be in byte order. */
function gloveScVal(world: World, glove: Glove): xdr.ScVal {
  const fields: [string, xdr.ScVal][] = [
    ['falcon', u32(glove.falcon)],
    ['flock', new Address(world.flock).toScVal()],
    ['floor', i128(glove.floor)],
    ['gauge', new Address(world.gauge).toScVal()],
    ['markets', u32(glove.markets)],
    ['max_exposure_bps', u32(glove.max_exposure_bps)],
    ['max_slip_bps', u32(glove.max_slip_bps)],
    ['oversize', u32(glove.oversize)],
    ['per_day', i128(glove.per_day)],
    ['per_trade', i128(glove.per_trade)],
    ['until', u64(Number(glove.until))],
  ];
  return xdr.ScVal.scvMap(fields.map(([key, val]) => new xdr.ScMapEntry({key: xdr.ScVal.scvSymbol(key), val})));
}

const onAccount = (world: World, account: string, fn: string, ...args: xdr.ScVal[]) =>
  submit(new Contract(account).call(fn, ...args), ownerSigner(world));

export const hire = (world: World, account: string, glove: Glove) => onAccount(world, account, 'hire', gloveScVal(world, glove));
export const callBack = (world: World, account: string) => onAccount(world, account, 'call_back');
export const goHome = (world: World, account: string, maxSlipBps: number) =>
  onAccount(world, account, 'go_home', u32(maxSlipBps));

/** flock.practice(perch, market, side, bps): the account buys or sells through the same checks a falcon's order meets. */
export const testFlight = (world: World, account: string, market: number, side: 'buy' | 'sell', bps: number) =>
  submit(
    new Contract(world.flock).call(
      'practice',
      new Address(account).toScVal(),
      u32(market),
      u32(side === 'buy' ? 0 : 1), // enum Side { Buy = 0, Sell = 1 }
      u32(bps),
    ),
    ownerSigner(world),
  );
