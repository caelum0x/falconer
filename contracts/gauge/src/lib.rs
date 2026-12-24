//! The gauge: the list of markets and one honest price for each, or none.
//! It has no admin. Markets and their price sources are fixed at deployment.
#![no_std]

mod sources;

use falconer_common::{math, GaugeError, Market, PairClient, Pool, Price, TTL_BELOW, TTL_TO};
use soroban_sdk::{
    contract, contractimpl, contracttype, panic_with_error, Address, Env, Symbol, Vec,
};

/// A reading further than this from the median does not count.
const AGREE_BPS: i128 = 200;
const MIN_SOURCES: u32 = 2;

#[contracttype]
enum Key {
    Quote,
    Markets,
}

#[contract]
pub struct Gauge;

#[contractimpl]
impl Gauge {
    pub fn __constructor(e: Env, quote: Address, markets: Vec<Market>) {
        for m in markets.iter() {
            let pair = PairClient::new(&e, &m.pair);
            let first = pair.token_0();
            if m.sources.len() < MIN_SOURCES
                || m.base == quote
                || (first != m.base && first != quote)
            {
                panic_with_error!(&e, GaugeError::BadMarket);
            }
        }
        e.storage().instance().set(&Key::Quote, &quote);
        e.storage().instance().set(&Key::Markets, &markets);
    }

    pub fn quote(e: Env) -> Address {
        keep(&e);
        e.storage().instance().get(&Key::Quote).unwrap()
    }

    pub fn markets(e: Env) -> Vec<Market> {
        keep(&e);
        all(&e)
    }

    /// The base token of every market, by market number.
    pub fn tokens(e: Env) -> Vec<Address> {
        let mut out = Vec::new(&e);
        for m in all(&e).iter() {
            out.push_back(m.base);
        }
        out
    }

    /// Median of the fresh sources that agree, or None. A broken source never panics.
    pub fn price(e: Env, market: u32) -> Option<Price> {
        let m = all(&e).get(market)?;
        sources::agree(
            &e,
            &sources::read_all(&e, &m.sources),
            AGREE_BPS,
            MIN_SOURCES,
        )
        .0
    }

    pub fn prices(e: Env) -> Vec<Option<Price>> {
        let mut out = Vec::new(&e);
        for i in 0..all(&e).len() {
            out.push_back(Self::price(e.clone(), i));
        }
        out
    }

    /// Every source, what it said, when, and whether it counted.
    pub fn readings(e: Env, market: u32) -> Vec<(Symbol, i128, u64, bool)> {
        let m = one(&e, market);
        let read = sources::read_all(&e, &m.sources);
        let used = sources::agree(&e, &read, AGREE_BPS, MIN_SOURCES).1;
        let mut out = Vec::new(&e);
        for (i, r) in read.iter().enumerate() {
            let counted = used.get(i as u32).unwrap_or(false);
            out.push_back((r.name, r.price, r.ts, counted));
        }
        out
    }

    pub fn pool(e: Env, market: u32) -> Pool {
        let m = one(&e, market);
        let pair = PairClient::new(&e, &m.pair);
        let base_is_first = pair.token_0() == m.base;
        let (r0, r1) = pair.get_reserves();
        let (reserve_base, reserve_quote) = if base_is_first { (r0, r1) } else { (r1, r0) };
        Pool {
            pair: m.pair,
            base: m.base,
            reserve_base,
            reserve_quote,
            base_is_first,
        }
    }

    /// The pool's price, same scale as `price`. 0 for an empty pool.
    pub fn spot(e: Env, market: u32) -> i128 {
        let p = Self::pool(e, market);
        if p.reserve_base <= 0 {
            return 0;
        }
        p.reserve_quote * math::PRICE / p.reserve_base
    }

    pub fn reserves(e: Env, market: u32) -> (i128, i128) {
        let p = Self::pool(e, market);
        (p.reserve_base, p.reserve_quote)
    }
}

fn keep(e: &Env) {
    e.storage().instance().extend_ttl(TTL_BELOW, TTL_TO);
}

fn all(e: &Env) -> Vec<Market> {
    e.storage().instance().get(&Key::Markets).unwrap()
}

fn one(e: &Env, market: u32) -> Market {
    match all(e).get(market) {
        Some(m) => m,
        None => panic_with_error!(e, GaugeError::NoMarket),
    }
}
