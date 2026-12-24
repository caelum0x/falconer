//! Every rule an order has to pass, and the only code that moves the owner's tokens without
//! the owner: `take`/`settle` for the flock, `trip` for the loss stop.
use falconer_common::{math, GaugeClient, Glove, GloveError, Oversize, Pool, Side, State};
use soroban_sdk::{contractevent, contracttype, token::TokenClient, Address, Env};

use crate::glove::{self, Key};

const COOLDOWN_SECONDS: u64 = 60;
/// Fee (30 bps), block impact (20 bps) and rounding: how much of the tolerance the pool's
/// spot price may not use up.
const SPOT_MARGIN_BPS: i128 = 60;
/// Token units forgiven on the floor: the pair is asked for one less, and a share of a block is
/// rounded down.
const DUST: i128 = 2;

#[contracttype]
pub struct Pending {
    market: u32,
    side: Side,
    amount_in: i128,
    floor_out: i128,
    before: i128,
    token_out: Address,
}

#[contractevent]
pub struct Took {
    #[topic]
    pub falcon: u32,
    pub market: u32,
    pub side: Side,
    pub amount_in: i128,
    pub floor_out: i128,
}

#[contractevent]
pub struct Settled {
    #[topic]
    pub falcon: u32,
    pub market: u32,
    pub side: Side,
    pub received: i128,
}

#[contractevent]
pub struct Tripped {
    pub value: i128,
    pub floor: i128,
}

#[contractevent]
pub struct WentHome {
    pub quote: i128,
}

/// An order that passed every rule.
pub struct Plan {
    glove: Glove,
    pub amount: i128,
    value: i128,
    price: i128,
    token_in: Address,
    token_out: Address,
}

fn floor_out(amount_in: i128, side: Side, price: i128, slip_bps: i128) -> i128 {
    let fair = match side {
        Side::Buy => math::base_of(amount_in, price),
        Side::Sell => math::quote_of(amount_in, price),
    };
    (math::bps_of(fair, math::BPS - slip_bps) - DUST).max(0)
}

/// Is the pool's own price close enough to the oracles to trade on?
fn pool_is_near(pool: &Pool, side: Side, price: i128, slip_bps: i128) -> bool {
    if pool.reserve_base <= 0 {
        return false;
    }
    let spot = pool.reserve_quote * math::PRICE / pool.reserve_base;
    let allowed = slip_bps - SPOT_MARGIN_BPS;
    match side {
        Side::Buy => spot * math::BPS <= price * (math::BPS + allowed),
        Side::Sell => spot * math::BPS >= price * (math::BPS - allowed),
    }
}

/// `judge` and `take` share this: the same checks in the same order, no writes.
pub fn plan(
    e: &Env,
    falcon: u32,
    market: u32,
    side: Side,
    bps: u32,
    room: i128,
) -> Result<Plan, GloveError> {
    let g = glove::get(e).ok_or(GloveError::NotHired)?;
    let state = glove::state(e);
    if state == State::CalledBack {
        return Err(GloveError::CalledBack);
    }
    if state == State::Stopped && side == Side::Buy {
        return Err(GloveError::Stopped);
    }
    let now = e.ledger().timestamp();
    if now >= g.until {
        return Err(GloveError::Expired);
    }
    if falcon != g.falcon {
        return Err(GloveError::NotYourFalcon);
    }
    if market >= 31 || g.markets & (1 << market) == 0 {
        return Err(GloveError::MarketNotAllowed);
    }
    if let Some(last) = e.storage().instance().get::<_, u64>(&Key::Last(market)) {
        if now < last + COOLDOWN_SECONDS {
            return Err(GloveError::TooSoon);
        }
    }

    let gauge = GaugeClient::new(e, &g.gauge);
    let price = gauge.price(&market).ok_or(GloveError::NoPrice)?.price;
    let me = e.current_contract_address();
    let quote = gauge.quote();
    let tokens = gauge.tokens();
    let cash = TokenClient::new(e, &quote).balance(&me);
    let mut total = cash;
    let mut in_coins = 0;
    let mut base_held = 0;
    for (i, token) in tokens.iter().enumerate() {
        let i = i as u32;
        let held = TokenClient::new(e, &token).balance(&me);
        if i == market {
            base_held = held;
        }
        if held > 0 {
            let p = if i == market {
                price
            } else {
                gauge.price(&i).ok_or(GloveError::NoPrice)?.price
            };
            let worth = math::quote_of(held, p);
            total += worth;
            in_coins += worth;
        }
    }

    let pool = gauge.pool(&market);
    let slip = g.max_slip_bps as i128;
    if !pool_is_near(&pool, side, price, slip) {
        return Err(GloveError::BadPrice);
    }
    if side == Side::Buy && g.floor > 0 && total < g.floor {
        return Err(GloveError::BelowFloor);
    }

    let (balance, token_in, token_out) = match side {
        Side::Buy => (cash, quote, pool.base.clone()),
        Side::Sell => (base_held, pool.base.clone(), quote),
    };
    let to_value = |amount: i128| match side {
        Side::Buy => amount,
        Side::Sell => math::quote_of(amount, price),
    };
    let to_amount = |value: i128| match side {
        Side::Buy => value,
        Side::Sell => math::base_of(value, price),
    };

    // What was asked for. More than the balance is allowed here so that it is judged as too big.
    let asked = math::bps_of(balance, bps.min(1_000_000) as i128);
    let mut value = to_value(asked);
    if value < math::ONE {
        return Err(GloveError::Nothing);
    }
    let day_left = g.per_day - glove::spent_today(e);
    let exposure_left = match side {
        Side::Buy => math::bps_of(total, g.max_exposure_bps as i128) - in_coins,
        Side::Sell => i128::MAX,
    };
    for (cap, why) in [
        (g.per_trade, GloveError::TooBig),
        (day_left, GloveError::DayLimit),
        (exposure_left, GloveError::Exposure),
    ] {
        if value > cap {
            if g.oversize == Oversize::Refuse || cap < math::ONE {
                return Err(why);
            }
            value = cap;
        }
    }
    let (reserve_in, _) = math::reserves_for(&pool, side);
    let amount = to_amount(value)
        .min(balance)
        .min(room)
        .min(math::bps_of(reserve_in, math::POOL_CAP_BPS));
    let value = to_value(amount);
    // A coarse coin can round a 1 fUSD order a fraction under 1.
    if value < math::ONE * 99 / 100 {
        return Err(GloveError::Nothing);
    }
    Ok(Plan {
        glove: g,
        amount,
        value,
        price,
        token_in,
        token_out,
    })
}

pub fn take(
    e: &Env,
    falcon: u32,
    market: u32,
    side: Side,
    bps: u32,
    room: i128,
) -> Result<i128, GloveError> {
    let g = glove::get(e).ok_or(GloveError::NotHired)?;
    // Only the contract named in the glove: a direct call from it satisfies this, nothing else can.
    g.flock.require_auth();
    if glove::in_flight(e) {
        return Err(GloveError::Busy);
    }
    let p = plan(e, falcon, market, side, bps, room)?;
    let me = e.current_contract_address();
    let slip = p.glove.max_slip_bps as i128;
    let pending = Pending {
        market,
        side,
        amount_in: p.amount,
        floor_out: floor_out(p.amount, side, p.price, slip),
        before: TokenClient::new(e, &p.token_out).balance(&me),
        token_out: p.token_out,
    };
    e.storage().temporary().set(&Key::Pending, &pending);
    e.storage()
        .instance()
        .set(&Key::Last(market), &e.ledger().timestamp());
    glove::add_spent(e, p.value);
    TokenClient::new(e, &p.token_in).transfer(&me, &p.glove.flock, &p.amount);
    Took {
        falcon,
        market,
        side,
        amount_in: p.amount,
        floor_out: pending.floor_out,
    }
    .publish(e);
    Ok(p.amount)
}

pub fn settle(e: &Env, market: u32, side: Side) -> Result<i128, GloveError> {
    let g = glove::get(e).ok_or(GloveError::NotHired)?;
    g.flock.require_auth();
    let pending: Pending = e
        .storage()
        .temporary()
        .get(&Key::Pending)
        .ok_or(GloveError::Nothing)?;
    if pending.market != market || pending.side != side {
        return Err(GloveError::Short);
    }
    let me = e.current_contract_address();
    let received = TokenClient::new(e, &pending.token_out).balance(&me) - pending.before;
    if received < pending.floor_out {
        return Err(GloveError::Short);
    }
    e.storage().temporary().remove(&Key::Pending);
    Settled {
        falcon: g.falcon,
        market,
        side,
        received,
    }
    .publish(e);
    Ok(received)
}

/// Sell one coin holding straight into its pool, only if the result meets the floor at oracle
/// price minus `slip`. All of it if the pool can take it, else one capped piece.
/// Returns the fUSD received, 0 when nothing was sold.
fn sell_direct(
    e: &Env,
    gauge: &GaugeClient,
    market: u32,
    held: i128,
    price: i128,
    slip: i128,
) -> i128 {
    let pool = gauge.pool(&market);
    let (reserve_in, reserve_out) = math::reserves_for(&pool, Side::Sell);
    let piece = math::bps_of(reserve_in, math::POOL_CAP_BPS);
    for amount in [held, held.min(piece)] {
        let out = math::ask_out(amount, reserve_in, reserve_out);
        if out > 0 && out >= floor_out(amount, Side::Sell, price, slip) {
            let me = e.current_contract_address();
            let token = pool.base.clone();
            math::swap(e, &pool, Side::Sell, &token, &me, amount, out);
            return out;
        }
    }
    0
}

pub fn trip(e: &Env) -> bool {
    // Never in the middle of an order: selling then would disguise a short return as a full one.
    if glove::in_flight(e) {
        return false;
    }
    let Some(g) = glove::get(e) else { return false };
    let state = glove::state(e);
    if g.floor == 0 || state == State::CalledBack {
        return false;
    }
    let newly = state == State::Active;
    if newly {
        match glove::holdings(e, &g).0 {
            Some(value) if value < g.floor => {
                glove::set_state(e, State::Stopped);
                Tripped {
                    value,
                    floor: g.floor,
                }
                .publish(e);
            }
            _ => return false,
        }
    }
    let gauge = GaugeClient::new(e, &g.gauge);
    let me = e.current_contract_address();
    let slip = g.max_slip_bps as i128;
    let mut sold = 0;
    for (i, token) in gauge.tokens().iter().enumerate() {
        let market = i as u32;
        let held = TokenClient::new(e, &token).balance(&me);
        if held <= 0 {
            continue;
        }
        let Some(price) = gauge.price(&market) else {
            continue;
        };
        if !pool_is_near(&gauge.pool(&market), Side::Sell, price.price, slip) {
            continue;
        }
        sold += sell_direct(e, &gauge, market, held, price.price, slip);
    }
    newly || sold > 0
}

pub fn go_home(e: &Env, max_slip_bps: u32) -> Result<i128, GloveError> {
    if glove::in_flight(e) {
        return Err(GloveError::Busy);
    }
    let g = glove::get(e).ok_or(GloveError::NotHired)?;
    if max_slip_bps > 10_000 {
        return Err(GloveError::BadGlove);
    }
    glove::call_back(e);
    let gauge = GaugeClient::new(e, &g.gauge);
    let me = e.current_contract_address();
    let mut quote = 0;
    for (i, token) in gauge.tokens().iter().enumerate() {
        let market = i as u32;
        let held = TokenClient::new(e, &token).balance(&me);
        if held <= 0 {
            continue;
        }
        let Some(price) = gauge.price(&market) else {
            continue;
        };
        quote += sell_direct(e, &gauge, market, held, price.price, max_slip_bps as i128);
    }
    WentHome { quote }.publish(e);
    Ok(quote)
}
