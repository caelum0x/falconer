//! The glove as stored in the account, and what the account is worth.
use falconer_common::{math, FlockClient, GaugeClient, Glove, GloveError, State};
use soroban_sdk::{contractevent, contracttype, token::TokenClient, Env, Vec};

#[contracttype]
pub enum Key {
    Glove,
    State,
    /// (day number, fUSD value traded that day)
    Spent,
    /// Time of the last order in a market.
    Last(u32),
    /// The order in flight, temporary.
    Pending,
}

const DAY_SECONDS: u64 = 86_400;

#[contractevent]
pub struct Hired {
    #[topic]
    pub falcon: u32,
    pub glove: Glove,
}

#[contractevent]
pub struct CalledBack {}

pub fn get(e: &Env) -> Option<Glove> {
    e.storage().instance().get(&Key::Glove)
}

pub fn state(e: &Env) -> State {
    e.storage()
        .instance()
        .get(&Key::State)
        .unwrap_or(State::Active)
}

pub fn set_state(e: &Env, s: State) {
    e.storage().instance().set(&Key::State, &s);
}

pub fn in_flight(e: &Env) -> bool {
    e.storage().temporary().has(&Key::Pending)
}

pub fn spent_today(e: &Env) -> i128 {
    let today = e.ledger().timestamp() / DAY_SECONDS;
    match e.storage().instance().get::<_, (u64, i128)>(&Key::Spent) {
        Some((day, spent)) if day == today => spent,
        _ => 0,
    }
}

pub fn add_spent(e: &Env, value: i128) {
    let today = e.ledger().timestamp() / DAY_SECONDS;
    let spent = spent_today(e) + value;
    e.storage().instance().set(&Key::Spent, &(today, spent));
}

pub fn hire(e: &Env, glove: Glove) -> Result<(), GloveError> {
    if in_flight(e) {
        return Err(GloveError::Busy);
    }
    let markets = GaugeClient::new(e, &glove.gauge).tokens().len();
    let ok = glove.flock != e.current_contract_address()
        && markets <= 31
        && glove.markets != 0
        && glove.markets < (1u32 << markets)
        && glove.per_trade >= math::ONE
        && glove.per_day >= math::ONE
        && glove.max_exposure_bps >= 1
        && glove.max_exposure_bps <= 10_000
        && glove.max_slip_bps >= 70
        && glove.max_slip_bps <= 500
        && glove.floor >= 0
        && glove.until > e.ledger().timestamp();
    if !ok {
        return Err(GloveError::BadGlove);
    }
    // The flock must read the same markets as this account. With another gauge it would not see
    // what it was sent, and would never settle.
    if FlockClient::new(e, &glove.flock).gauge() != glove.gauge {
        return Err(GloveError::BadGlove);
    }
    if glove.floor > 0 {
        match holdings(e, &glove).0 {
            None => return Err(GloveError::NoPrice),
            Some(value) if glove.floor >= value => return Err(GloveError::BadGlove),
            Some(_) => {}
        }
    }
    e.storage().instance().set(&Key::Glove, &glove);
    set_state(e, State::Active);
    Hired {
        falcon: glove.falcon,
        glove,
    }
    .publish(e);
    Ok(())
}

pub fn call_back(e: &Env) {
    set_state(e, State::CalledBack);
    CalledBack {}.publish(e);
}

/// (total value in fUSD, balances as [fUSD, market 0, market 1, ...]).
/// The value is None when a coin that is held has no agreed price.
pub fn holdings(e: &Env, glove: &Glove) -> (Option<i128>, Vec<i128>) {
    let gauge = GaugeClient::new(e, &glove.gauge);
    let me = e.current_contract_address();
    let cash = TokenClient::new(e, &gauge.quote()).balance(&me);
    let mut balances = Vec::from_array(e, [cash]);
    let mut value = Some(cash);
    for (market, token) in gauge.tokens().iter().enumerate() {
        let held = TokenClient::new(e, &token).balance(&me);
        balances.push_back(held);
        if held > 0 {
            value = match (value, gauge.price(&(market as u32))) {
                (Some(v), Some(p)) => Some(v + math::quote_of(held, p.price)),
                _ => None,
            };
        }
    }
    (value, balances)
}
