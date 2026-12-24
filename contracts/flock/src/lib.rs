//! The flock: the falcon registry, one order for many accounts, and each falcon's record.
//! It has no admin and keeps no money: whatever it takes in a flight goes back in the same
//! transaction, or the transaction does not happen.
#![no_std]
#[cfg(test)]
extern crate std;

mod block;
mod book;
mod events;
#[cfg(test)]
mod test;

use falconer_common::{
    math, Falcon, Flight, FlockError, GaugeClient, PerchClient, Price, Side, Verdict, TTL_BELOW,
    TTL_TO,
};
use soroban_sdk::{
    contract, contractimpl, contracttype, panic_with_error, vec, Address, BytesN, Env, String,
    Symbol, Vec,
};

/// Perches in one flight. Set from what one testnet transaction carries.
const MAX_PERCHES: u32 = 10;
const COOLDOWN_SECONDS: u64 = 60;
const MAX_NAME: u32 = 32;
const MAX_STYLE: u32 = 160;

#[contracttype]
enum Key {
    Gauge,
    Season,
    Count,
    Falcon(u32),
    /// Time of the last flight of a falcon in a market.
    Last(u32, u32),
}

#[contract]
pub struct Flock;

#[contractimpl]
impl Flock {
    pub fn __constructor(e: Env, gauge: Address, season_start: u64, season_end: u64) {
        e.storage().instance().set(&Key::Gauge, &gauge);
        e.storage()
            .instance()
            .set(&Key::Season, &(season_start, season_end));
    }

    pub fn gauge(e: Env) -> Address {
        gauge_address(&e)
    }

    pub fn season(e: Env) -> (u64, u64) {
        e.storage().instance().get(&Key::Season).unwrap()
    }

    /// Anybody can publish a falcon. It cannot be changed, reset or removed.
    pub fn register(
        e: Env,
        trader: Address,
        name: String,
        style: String,
        mind: Symbol,
        code_hash: BytesN<32>,
    ) -> u32 {
        trader.require_auth();
        if name.is_empty() || name.len() > MAX_NAME || style.len() > MAX_STYLE {
            panic_with_error!(&e, FlockError::BadInput);
        }
        let id: u32 = e.storage().instance().get(&Key::Count).unwrap_or(0);
        let falcon = book::new_falcon(&e, &gauge_client(&e), trader, name, style, mind, code_hash);
        save(&e, id, &falcon);
        e.storage().instance().set(&Key::Count, &(id + 1));
        keep(&e);
        events::Born { id }.publish(&e);
        id
    }

    pub fn falcon(e: Env, id: u32) -> Falcon {
        load(&e, id)
    }

    pub fn count(e: Env) -> u32 {
        e.storage().instance().get(&Key::Count).unwrap_or(0)
    }

    /// One decision, one price, one transaction, for every perch that accepts it.
    /// A perch that refuses is published with its reason and does not stop the others.
    #[allow(clippy::too_many_arguments)]
    pub fn fly(
        e: Env,
        id: u32,
        market: u32,
        side: Side,
        bps: u32,
        perches: Vec<Address>,
        reason: BytesN<32>,
    ) -> Flight {
        let mut falcon = load(&e, id);
        falcon.trader.require_auth();
        keep(&e);
        if bps == 0 || bps > 10_000 || market >= falcon.base.len() {
            panic_with_error!(&e, FlockError::BadInput);
        }
        if perches.len() > MAX_PERCHES {
            panic_with_error!(&e, FlockError::TooMany);
        }
        cool_down(&e, id, market);

        let gauge = gauge_client(&e);
        let price = price_of(&e, &gauge, market);
        let n = falcon.flights + 1;
        let me = e.current_contract_address();

        let pool = gauge.pool(&market);
        let token_in = block::token_in(&e, &gauge, &pool, side);
        let room = block::room(&pool, side);
        let mut fills: Vec<(Address, i128)> = Vec::new(&e);
        let mut total = 0;
        let mut refused = 0;
        for perch in perches.iter() {
            let before = token_in.balance(&me);
            let asked =
                PerchClient::new(&e, &perch).try_take(&id, &market, &side, &bps, &(room - total));
            match asked {
                Ok(Ok(_)) => {
                    // Count what arrived, not what the perch says it sent.
                    let arrived = token_in.balance(&me) - before;
                    if arrived > room - total {
                        panic_with_error!(&e, FlockError::Oversized);
                    }
                    if arrived > 0 {
                        total += arrived;
                        fills.push_back((perch, arrived));
                    }
                }
                other => {
                    let code = match other {
                        Err(Ok(why)) => why as u32,
                        _ => 1,
                    };
                    refused += 1;
                    events::Refused { id, n, perch, code }.publish(&e);
                }
            }
        }

        let out = block::swap_and_share(&e, &gauge, market, side, &fills, total);
        for (i, (perch, amount_in)) in fills.iter().enumerate() {
            let amount_out = out.shares.get_unchecked(i as u32);
            events::Share {
                id,
                n,
                perch,
                amount_in,
                amount_out,
            }
            .publish(&e);
        }

        let book_price = book::fill(
            &mut falcon,
            market,
            side,
            bps,
            price.price,
            total,
            out.total,
        );
        falcon.flights = n;
        falcon.refused += refused;
        book::mark(&gauge, &mut falcon);
        save(&e, id, &falcon);

        let flight = Flight {
            n,
            amount_in: total,
            amount_out: out.total,
            took: fills.len(),
            refused,
        };
        events::Flew {
            id,
            n,
            market,
            side,
            bps,
            amount_in: total,
            amount_out: out.total,
            took: flight.took,
            refused,
            reason,
            book_price,
        }
        .publish(&e);
        flight
    }

    /// The owner of an account orders one flight for it alone, to see the whole path work.
    /// Not in any book. A refusal fails the call with the account's own reason.
    pub fn practice(e: Env, perch: Address, market: u32, side: Side, bps: u32) -> Flight {
        perch.require_auth();
        keep(&e);
        let gauge = gauge_client(&e);
        let account = PerchClient::new(&e, &perch);
        // An account without a glove answers NotHired from `take`.
        let falcon = account.status().glove.first().map_or(0, |g| g.falcon);
        let pool = gauge.pool(&market);
        let token_in = block::token_in(&e, &gauge, &pool, side);
        let room = block::room(&pool, side);
        let me = e.current_contract_address();
        let before = token_in.balance(&me);
        account.take(&falcon, &market, &side, &bps, &room);
        let total = token_in.balance(&me) - before;
        if total > room {
            panic_with_error!(&e, FlockError::Oversized);
        }
        let fills = vec![&e, (perch.clone(), total)];
        let out = block::swap_and_share(&e, &gauge, market, side, &fills, total);
        events::Practised {
            perch,
            market,
            side,
        }
        .publish(&e);
        Flight {
            n: 0,
            amount_in: total,
            amount_out: out.total,
            took: 1,
            refused: 0,
        }
    }

    /// Ask an account what it would say to an order, and publish the answer.
    pub fn drill(e: Env, id: u32, market: u32, side: Side, bps: u32, perch: Address) -> Verdict {
        let falcon = load(&e, id);
        falcon.trader.require_auth();
        keep(&e);
        let gauge = gauge_client(&e);
        let account = PerchClient::new(&e, &perch);
        let pool = gauge.pool(&market);
        let asked = math::bps_of(
            block::token_in(&e, &gauge, &pool, side).balance(&perch),
            bps.min(1_000_000) as i128,
        );
        let (code, allowed) = match account.try_judge(&id, &market, &side, &bps) {
            Ok(Ok(amount)) => (0, amount),
            Err(Ok(why)) => (why as u32, 0),
            _ => (1, 0),
        };
        events::Drilled {
            id,
            perch,
            code,
            asked,
            allowed,
        }
        .publish(&e);
        Verdict {
            code,
            asked,
            allowed,
        }
    }

    /// The book's value at oracle prices, None when a held coin has no agreed price.
    pub fn nav(e: Env, id: u32) -> Option<i128> {
        book::nav(&gauge_client(&e), &load(&e, id))
    }

    /// Anybody can sample a falcon's drawdown, so not flying hides nothing.
    pub fn mark(e: Env, id: u32) {
        let mut falcon = load(&e, id);
        keep(&e);
        book::mark(&gauge_client(&e), &mut falcon);
        save(&e, id, &falcon);
    }
}

fn gauge_address(e: &Env) -> Address {
    e.storage().instance().get(&Key::Gauge).unwrap()
}

fn gauge_client(e: &Env) -> GaugeClient<'static> {
    GaugeClient::new(e, &gauge_address(e))
}

fn price_of(e: &Env, gauge: &GaugeClient, market: u32) -> Price {
    match gauge.price(&market) {
        Some(p) => p,
        None => panic_with_error!(e, FlockError::NoPrice),
    }
}

fn keep(e: &Env) {
    e.storage().instance().extend_ttl(TTL_BELOW, TTL_TO);
}

fn load(e: &Env, id: u32) -> Falcon {
    match e.storage().persistent().get(&Key::Falcon(id)) {
        Some(f) => f,
        None => panic_with_error!(e, FlockError::NoFalcon),
    }
}

fn save(e: &Env, id: u32, falcon: &Falcon) {
    let key = Key::Falcon(id);
    e.storage().persistent().set(&key, falcon);
    e.storage().persistent().extend_ttl(&key, TTL_BELOW, TTL_TO);
}

fn cool_down(e: &Env, id: u32, market: u32) {
    let key = Key::Last(id, market);
    let now = e.ledger().timestamp();
    if let Some(last) = e.storage().persistent().get::<_, u64>(&key) {
        if now < last + COOLDOWN_SECONDS {
            panic_with_error!(e, FlockError::TooSoon);
        }
    }
    e.storage().persistent().set(&key, &now);
    e.storage().persistent().extend_ttl(&key, TTL_BELOW, TTL_TO);
}
