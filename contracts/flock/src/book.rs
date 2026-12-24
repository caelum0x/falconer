//! The record of a falcon: 10,000 fUSD on paper, given the same relative orders as its
//! followers and filled no better than the oracle price with 30 bps against it.
use falconer_common::{math, Falcon, GaugeClient, Side};
use soroban_sdk::{Address, BytesN, Env, String, Symbol, Vec};

pub const START: i128 = 10_000 * math::ONE;
const SPREAD_BPS: i128 = 30;

#[allow(clippy::too_many_arguments)]
pub fn new_falcon(
    e: &Env,
    gauge: &GaugeClient,
    trader: Address,
    name: String,
    style: String,
    mind: Symbol,
    code_hash: BytesN<32>,
) -> Falcon {
    let mut base = Vec::new(e);
    for _ in 0..gauge.tokens().len() {
        base.push_back(0i128);
    }
    Falcon {
        trader,
        name,
        style,
        mind,
        code_hash,
        born: e.ledger().timestamp(),
        flights: 0,
        refused: 0,
        cash: START,
        base,
        peak: START,
        max_drawdown_bps: 0,
    }
}

/// Fill the book at the worse of oracle±30 bps and this block's average price. Returns it.
pub fn fill(
    falcon: &mut Falcon,
    market: u32,
    side: Side,
    bps: u32,
    oracle: i128,
    block_in: i128,
    block_out: i128,
) -> i128 {
    let bps = bps as i128;
    let held = falcon.base.get_unchecked(market);
    match side {
        Side::Buy => {
            let mut price = math::bps_of(oracle, math::BPS + SPREAD_BPS);
            if block_out > 0 {
                price = price.max(block_in * math::PRICE / block_out);
            }
            let spend = math::bps_of(falcon.cash, bps);
            falcon.cash -= spend;
            falcon.base.set(market, held + math::base_of(spend, price));
            price
        }
        Side::Sell => {
            let mut price = math::bps_of(oracle, math::BPS - SPREAD_BPS);
            if block_in > 0 {
                price = price.min(block_out * math::PRICE / block_in);
            }
            let sold = math::bps_of(held, bps);
            falcon.base.set(market, held - sold);
            falcon.cash += math::quote_of(sold, price);
            price
        }
    }
}

pub fn nav(gauge: &GaugeClient, falcon: &Falcon) -> Option<i128> {
    let mut value = falcon.cash;
    for (market, held) in falcon.base.iter().enumerate() {
        if held > 0 {
            value += math::quote_of(held, gauge.price(&(market as u32))?.price);
        }
    }
    Some(value)
}

/// Sample peak and drawdown. Does nothing when the book cannot be valued.
pub fn mark(gauge: &GaugeClient, falcon: &mut Falcon) {
    let Some(value) = nav(gauge, falcon) else {
        return;
    };
    falcon.peak = falcon.peak.max(value);
    let down = ((falcon.peak - value) * math::BPS / falcon.peak) as u32;
    falcon.max_drawdown_bps = falcon.max_drawdown_bps.max(down);
}
