//! One netted swap for all fills, shared in proportion, then each account checks its own share.
use falconer_common::{math, FlockError, GaugeClient, PerchClient, Pool, Side};
use soroban_sdk::{panic_with_error, token::TokenClient, Address, Env, Vec};

pub struct Out {
    pub total: i128,
    pub shares: Vec<i128>,
}

pub fn token_in<'a>(e: &Env, gauge: &GaugeClient, pool: &Pool, side: Side) -> TokenClient<'a> {
    match side {
        Side::Buy => TokenClient::new(e, &gauge.quote()),
        Side::Sell => TokenClient::new(e, &pool.base),
    }
}

/// How much one block may put into the pool.
pub fn room(pool: &Pool, side: Side) -> i128 {
    math::bps_of(math::reserves_for(pool, side).0, math::POOL_CAP_BPS)
}

pub fn swap_and_share(
    e: &Env,
    gauge: &GaugeClient,
    market: u32,
    side: Side,
    fills: &Vec<(Address, i128)>,
    total: i128,
) -> Out {
    let mut shares = Vec::new(e);
    if total <= 0 {
        return Out { total: 0, shares };
    }
    // Read the pool again: the price used is the one at the moment of the swap.
    let pool = gauge.pool(&market);
    let (reserve_in, reserve_out) = math::reserves_for(&pool, side);
    let ask = math::ask_out(total, reserve_in, reserve_out);
    if ask <= 0 {
        panic_with_error!(e, FlockError::NothingOut);
    }
    let quote = gauge.quote();
    let (token_in, token_out) = match side {
        Side::Buy => (quote, pool.base.clone()),
        Side::Sell => (pool.base.clone(), quote),
    };
    let me = e.current_contract_address();
    let out_token = TokenClient::new(e, &token_out);
    let before = out_token.balance(&me);
    math::swap(e, &pool, side, &token_in, &me, total, ask);
    let received = out_token.balance(&me) - before;

    let mut left = received;
    for (i, (perch, amount)) in fills.iter().enumerate() {
        let share = if i as u32 + 1 == fills.len() {
            left
        } else {
            received * amount / total
        };
        left -= share;
        shares.push_back(share);
        out_token.transfer(&me, &perch, &share);
    }
    // Not `try`: one share below its floor undoes the whole flight.
    for (perch, _) in fills.iter() {
        PerchClient::new(e, &perch).settle(&market, &side);
    }
    Out {
        total: received,
        shares,
    }
}
