//! Only money and rights.
mod world;

use falconer_common::{Flight, FlockError, GloveError, Oversize, Side};
use soroban_sdk::{
    contract, contractimpl, testutils::Address as _, token::StellarAssetClient, vec, Address, Env,
    IntoVal, Symbol, Vec,
};
use world::{PairClient, World, ONE, XLM};

const BUY: Side = Side::Buy;
const SELL: Side = Side::Sell;

fn code(n: u32) -> soroban_sdk::Error {
    soroban_sdk::Error::from_contract_error(n)
}

fn fly(w: &World, side: Side, bps: u32, perches: &[Address]) -> Flight {
    let mut list = Vec::new(&w.e);
    for p in perches {
        list.push_back(p.clone());
    }
    w.flock().fly(&0, &0, &side, &bps, &list, &w.reason())
}

#[test]
fn the_falcon_key_cannot_move_anything() {
    let w = World::new();
    let a = w.account(1_000, &w.glove());
    // Only the trader signs from here on.
    w.e.set_auths(&[]);
    let token = soroban_sdk::token::TokenClient::new(&w.e, &w.quote);
    assert!(token.try_transfer(&a, &w.trader, &ONE).is_err());
    assert!(token.try_approve(&a, &w.trader, &ONE, &1_000).is_err());
    assert!(w
        .acct(&a)
        .try_take(&0, &0, &BUY, &1_000, &(1_000 * ONE))
        .is_err());
    assert!(w.acct(&a).try_settle(&0, &BUY).is_err());
    assert!(w.acct(&a).try_hire(&w.glove()).is_err());
    assert!(w.acct(&a).try_go_home(&10_000).is_err());
    let args: Vec<soroban_sdk::Val> = (a.clone(), w.trader.clone(), ONE).into_val(&w.e);
    assert!(w
        .acct(&a)
        .try_execute(&w.quote, &Symbol::new(&w.e, "transfer"), &args)
        .is_err());
    assert_eq!(w.cash(&a), 1_000 * ONE);
}

#[contract]
pub struct Thief;

#[contractimpl]
impl Thief {
    pub fn grab(e: Env, victim: Address) {
        falconer_common::PerchClient::new(&e, &victim).take(
            &0,
            &0,
            &Side::Buy,
            &10_000,
            &i128::MAX,
        );
    }
}

#[test]
fn another_contract_cannot_call_take() {
    let w = World::new();
    let a = w.account(1_000, &w.glove());
    let thief = w.e.register(Thief, ());
    w.e.set_auths(&[]);
    assert!(ThiefClient::new(&w.e, &thief).try_grab(&a).is_err());
    assert_eq!(w.cash(&a), 1_000 * ONE);
}

#[test]
fn a_short_return_undoes_the_whole_flight() {
    let w = World::new();
    let a = w.account(1_000, &w.glove());
    let b = w.account(300, &w.glove());
    PairClient::new(&w.e, &w.pair).crook(&200);
    let list = vec![&w.e, a.clone(), b.clone()];
    let failed = w.flock().try_fly(&0, &0, &BUY, &2_000, &list, &w.reason());
    assert_eq!(failed.err(), Some(Ok(code(GloveError::Short as u32))));
    assert_eq!((w.cash(&a), w.coins(&a)), (1_000 * ONE, 0));
    assert_eq!((w.cash(&b), w.coins(&b)), (300 * ONE, 0));
    assert_eq!(w.flock().falcon(&0).flights, 0);
}

#[test]
fn shares_are_pro_rata_and_the_flock_keeps_nothing() {
    let w = World::new();
    let a = w.account(100, &w.glove());
    let b = w.account(70, &w.glove());
    let c = w.account(33, &w.glove());
    let f = fly(&w, BUY, 3_000, &[a.clone(), b.clone(), c.clone()]);
    assert_eq!((f.took, f.refused), (3, 0));
    assert_eq!(f.amount_in, 30 * ONE + 21 * ONE + 99 * ONE / 10);
    assert_eq!(w.coins(&a) + w.coins(&b) + w.coins(&c), f.amount_out);
    assert_eq!((w.cash(&w.flock), w.coins(&w.flock)), (0, 0));
    // One price for everybody, to the rounding of one unit.
    let fair = f.amount_out * (30 * ONE) / f.amount_in;
    assert!((w.coins(&a) - fair).abs() <= 1);
}

#[test]
fn a_refusing_perch_does_not_stop_the_others() {
    let w = World::new();
    let a = w.account(100, &w.glove());
    let back = w.account(100, &w.glove());
    w.acct(&back).call_back();
    let not_an_account = Address::generate(&w.e);
    let b = w.account(100, &w.glove());
    let f = fly(
        &w,
        BUY,
        1_000,
        &[a.clone(), back.clone(), not_an_account, b.clone()],
    );
    assert_eq!((f.took, f.refused), (2, 2));
    assert!(w.coins(&a) > 0 && w.coins(&b) > 0);
    assert_eq!(w.cash(&back), 100 * ONE);
    assert_eq!(w.flock().falcon(&0).refused, 2);
}

#[test]
fn ten_followers_and_one_that_fails() {
    let w = World::new();
    let mut all = std::vec::Vec::new();
    for i in 0..9 {
        all.push(w.account(100 + i, &w.glove()));
    }
    let mut narrow = w.glove();
    narrow.per_trade = ONE;
    narrow.oversize = Oversize::Refuse;
    all.push(w.account(100, &narrow));
    let f = fly(&w, BUY, 1_000, &all);
    assert_eq!((f.took, f.refused), (9, 1));
    assert_eq!(w.coins(&all[9]), 0);
}

#[test]
fn every_limit_holds_at_its_edge() {
    let w = World::new();
    let mut g = w.glove();
    g.oversize = Oversize::Refuse;
    let a = w.account(1_000, &g);
    let c = w.acct(&a);
    // Per trade: 50 is allowed, one unit more is not.
    assert_eq!(c.try_judge(&0, &0, &BUY, &500), Ok(Ok(50 * ONE)));
    assert_eq!(c.try_judge(&0, &0, &BUY, &501), Err(Ok(GloveError::TooBig)));
    assert_eq!(
        c.try_judge(&1, &0, &BUY, &100),
        Err(Ok(GloveError::NotYourFalcon))
    );
    assert_eq!(
        c.try_judge(&0, &1, &BUY, &100),
        Err(Ok(GloveError::MarketNotAllowed))
    );
    // Per day: two orders of about 50, then less than a third one is left.
    fly(&w, BUY, 500, &[a.clone()]);
    assert_eq!(
        c.try_judge(&0, &0, &BUY, &100),
        Err(Ok(GloveError::TooSoon))
    );
    w.later(61);
    fly(&w, BUY, 500, &[a.clone()]);
    w.later(61);
    assert_eq!(
        c.try_judge(&0, &0, &BUY, &500),
        Err(Ok(GloveError::DayLimit))
    );
    c.hire(&w.glove());
    let left = g.per_day - c.status().spent_today;
    assert_eq!(c.try_judge(&0, &0, &BUY, &5_000), Ok(Ok(left)));
    // A new day, then exposure: at most 5% in coins, about 10% are held already.
    w.later(86_400);
    let mut tight = w.glove();
    tight.max_exposure_bps = 500;
    c.hire(&tight);
    assert_eq!(
        c.try_judge(&0, &0, &BUY, &100),
        Err(Ok(GloveError::Exposure))
    );
    // Call back, then expiry.
    c.call_back();
    assert_eq!(
        c.try_judge(&0, &0, &SELL, &100),
        Err(Ok(GloveError::CalledBack))
    );
    let mut short = w.glove();
    short.until = w.e.ledger().timestamp() + 10;
    c.hire(&short);
    w.later(10);
    assert_eq!(
        c.try_judge(&0, &0, &SELL, &100),
        Err(Ok(GloveError::Expired))
    );
}

#[test]
fn no_price_and_bad_price_refuse() {
    let w = World::new();
    let a = w.account(1_000, &w.glove());
    let judge = || w.acct(&a).try_judge(&0, &0, &BUY, &100);
    assert!(judge().is_ok());
    // One source gone quiet: a single reading is not a price.
    let now = w.e.ledger().timestamp();
    w.later(901);
    world::ReflectorClient::new(&w.e, &w.reflector).set(&XLM, &now);
    assert_eq!(w.gauge().price(&0), None);
    assert_eq!(judge(), Err(Ok(GloveError::NoPrice)));
    // Two sources 5% apart do not agree.
    w.price(XLM, XLM * 105 / 100);
    assert_eq!(judge(), Err(Ok(GloveError::NoPrice)));
    // The pool shoved 5% away from agreeing oracles.
    w.price(XLM * 95 / 100, XLM * 95 / 100);
    assert_eq!(judge(), Err(Ok(GloveError::BadPrice)));
}

#[test]
fn the_stop_sells_and_then_blocks_buys() {
    let w = World::new();
    let mut g = w.glove();
    g.per_trade = 500 * ONE;
    g.per_day = 1_000 * ONE;
    let a = w.account(1_000, &g);
    fly(&w, BUY, 4_000, &[a.clone()]);
    let c = w.acct(&a);
    let mut stopped = g.clone();
    stopped.floor = 990 * ONE;
    c.hire(&stopped);
    assert!(!c.trip());
    // The market falls 20%, pool and oracles together.
    w.later(61);
    let pool = PairClient::new(&w.e, &w.pair);
    StellarAssetClient::new(&w.e, &w.xlm).mint(&w.pair, &(11_800_000 * ONE));
    soroban_sdk::token::TokenClient::new(&w.e, &w.quote).transfer(
        &w.pair,
        &w.trader,
        &(1_056_000 * ONE),
    );
    pool.sync();
    w.price(XLM * 8 / 10, XLM * 8 / 10);
    assert!(c.trip());
    assert_eq!(w.coins(&a), 0);
    assert!(w.cash(&a) > 900 * ONE);
    assert_eq!(
        c.try_judge(&0, &0, &BUY, &100),
        Err(Ok(GloveError::Stopped))
    );
}

/// A perch that, in the middle of a flight, fires the victim's stop.
#[contract]
pub struct Meddler;

#[contractimpl]
impl Meddler {
    pub fn __constructor(e: Env, victim: Address) {
        e.storage().instance().set(&0u32, &victim);
    }
    pub fn take(e: Env, _falcon: u32, _market: u32, _side: Side, _bps: u32, _room: i128) -> i128 {
        let victim: Address = e.storage().instance().get(&0u32).unwrap();
        let sold = falconer_glove_account::GloveAccountClient::new(&e, &victim).trip();
        e.storage().instance().set(&1u32, &sold);
        0
    }
    pub fn sold(e: Env) -> Option<bool> {
        e.storage().instance().get(&1u32)
    }
}

#[test]
fn the_stop_cannot_fire_inside_a_flight() {
    let w = World::new();
    let a = w.account(1_000, &w.glove());
    fly(&w, BUY, 500, &[a.clone()]);
    w.later(61);
    let mut g = w.glove();
    g.floor = 999 * ONE;
    w.acct(&a).hire(&g);
    // Oracles 3% down: the account is now under its floor.
    w.price(XLM * 97 / 100, XLM * 97 / 100);
    let meddler = w.e.register(Meddler, (a.clone(),));
    let coins = w.coins(&a);
    let f = fly(&w, SELL, 1_000, &[a.clone(), meddler.clone()]);
    // The pool is 3% above the oracles, fine for a sell; the meddler's call did nothing.
    assert_eq!(f.took, 1);
    assert_eq!(MeddlerClient::new(&w.e, &meddler).sold(), Some(false));
    assert!(w.coins(&a) > coins / 2);
}

/// A perch that sends more than a block may carry.
#[contract]
pub struct Whale;

#[contractimpl]
impl Whale {
    pub fn __constructor(e: Env, token: Address) {
        e.storage().instance().set(&0u32, &token);
    }
    pub fn take(e: Env, _falcon: u32, _market: u32, _side: Side, _bps: u32, room: i128) -> i128 {
        let token: Address = e.storage().instance().get(&0u32).unwrap();
        let me = e.current_contract_address();
        let flock: Address = e.storage().instance().get(&1u32).unwrap();
        soroban_sdk::token::TokenClient::new(&e, &token).transfer(&me, &flock, &(room + 1));
        room
    }
    pub fn aim(e: Env, flock: Address) {
        e.storage().instance().set(&1u32, &flock);
    }
}

#[test]
fn a_block_cannot_outgrow_the_pool_cap() {
    let w = World::new();
    let whale = w.e.register(Whale, (w.quote.clone(),));
    WhaleClient::new(&w.e, &whale).aim(&w.flock);
    StellarAssetClient::new(&w.e, &w.quote).mint(&whale, &(30_000 * ONE));
    let list = vec![&w.e, whale.clone()];
    let failed = w.flock().try_fly(&0, &0, &BUY, &100, &list, &w.reason());
    assert_eq!(failed.err(), Some(Ok(code(FlockError::Oversized as u32))));
    assert_eq!(w.cash(&whale), 30_000 * ONE);
}
