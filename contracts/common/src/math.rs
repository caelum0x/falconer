//! Integer math. Tokens have 7 decimals; a price is fUSD per 1 base scaled by `PRICE`.
use soroban_sdk::{token::TokenClient, Address, Env};

use crate::{PairClient, Pool, Side};

pub const ONE: i128 = 10_000_000;
pub const PRICE: i128 = 100_000_000_000_000;
pub const BPS: i128 = 10_000;
/// One order, and one whole block, is at most this share of the pool's input reserve.
pub const POOL_CAP_BPS: i128 = 20;

pub fn bps_of(amount: i128, bps: i128) -> i128 {
    amount * bps / BPS
}

pub fn quote_of(base: i128, price: i128) -> i128 {
    base * price / PRICE
}

pub fn base_of(quote: i128, price: i128) -> i128 {
    quote * PRICE / price
}

/// The input and output reserve of a pool for a side.
pub fn reserves_for(pool: &Pool, side: Side) -> (i128, i128) {
    match side {
        Side::Buy => (pool.reserve_quote, pool.reserve_base),
        Side::Sell => (pool.reserve_base, pool.reserve_quote),
    }
}

/// What to ask the pair for: its own formula (0.3% fee, rounded up), less one unit.
pub fn ask_out(amount_in: i128, reserve_in: i128, reserve_out: i128) -> i128 {
    if amount_in <= 0 || reserve_in <= 0 || reserve_out <= 0 {
        return 0;
    }
    let fee = (amount_in * 3 + 999) / 1000;
    let net = amount_in - fee;
    (net * reserve_out / (reserve_in + net) - 1).max(0)
}

/// Pay the pair and swap. `from` must be the calling contract.
pub fn swap(
    e: &Env,
    pool: &Pool,
    side: Side,
    token_in: &Address,
    from: &Address,
    amount_in: i128,
    out: i128,
) {
    TokenClient::new(e, token_in).transfer(from, &pool.pair, &amount_in);
    let out_is_first = match side {
        Side::Buy => pool.base_is_first,
        Side::Sell => !pool.base_is_first,
    };
    let (out_0, out_1) = if out_is_first { (out, 0) } else { (0, out) };
    PairClient::new(e, &pool.pair).swap(&out_0, &out_1, from);
}
