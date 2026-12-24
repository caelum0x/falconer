//! A small world: two price sources, a constant product pool, the three real contracts.
use falconer_common::{
    math, Asset, Glove, Market, Oversize, RedStonePrice, ReflectorPrice, Source,
};
use falconer_gauge::{Gauge, GaugeClient};
use falconer_glove_account::{GloveAccount, GloveAccountClient};
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    vec, Address, BytesN, Env, Map, String, Val, U256,
};
use stellar_accounts::smart_account::Signer;

use crate::{Flock, FlockClient};

pub const ONE: i128 = math::ONE;
/// 1 tXLM = 0.10 fUSD.
pub const XLM: i128 = math::PRICE / 10;

#[contract]
pub struct Reflector;

#[contractimpl]
impl Reflector {
    pub fn set(e: Env, price: i128, ts: u64) {
        e.storage().instance().set(
            &0u32,
            &ReflectorPrice {
                price,
                timestamp: ts,
            },
        );
    }
    pub fn lastprice(e: Env, _asset: Asset) -> Option<ReflectorPrice> {
        e.storage().instance().get(&0u32)
    }
}

#[contract]
pub struct RedStone;

#[contractimpl]
impl RedStone {
    pub fn set(e: Env, price14: i128, ts: u64) {
        let price = U256::from_u128(&e, (price14 / 1_000_000) as u128);
        let data = RedStonePrice {
            price,
            package_timestamp: ts * 1000,
            write_timestamp: ts * 1000,
        };
        e.storage().instance().set(&0u32, &data);
    }
    pub fn read_price_data_for_feed(e: Env, _feed_id: String) -> RedStonePrice {
        e.storage().instance().get(&0u32).unwrap()
    }
}

/// The Soroswap pair's interface and formula. `crook` makes it pay less than asked.
#[contract]
pub struct Pair;

#[contractimpl]
impl Pair {
    pub fn __constructor(e: Env, a: Address, b: Address) {
        e.storage().instance().set(&0u32, &a);
        e.storage().instance().set(&1u32, &b);
    }
    pub fn token_0(e: Env) -> Address {
        e.storage().instance().get(&0u32).unwrap()
    }
    pub fn sync(e: Env) {
        let me = e.current_contract_address();
        let bal =
            |k: u32| TokenClient::new(&e, &e.storage().instance().get(&k).unwrap()).balance(&me);
        e.storage().instance().set(&2u32, &(bal(0), bal(1)));
    }
    pub fn get_reserves(e: Env) -> (i128, i128) {
        e.storage().instance().get(&2u32).unwrap()
    }
    pub fn crook(e: Env, short_bps: i128) {
        e.storage().instance().set(&3u32, &short_bps);
    }
    pub fn swap(e: Env, out_0: i128, out_1: i128, to: Address) {
        let short: i128 = e.storage().instance().get(&3u32).unwrap_or(0);
        for (k, out) in [(0u32, out_0), (1u32, out_1)] {
            if out > 0 {
                let token: Address = e.storage().instance().get(&k).unwrap();
                TokenClient::new(&e, &token).transfer(
                    &e.current_contract_address(),
                    &to,
                    &(out - out * short / 10_000),
                );
            }
        }
        Self::sync(e);
    }
}

pub struct World {
    pub e: Env,
    pub quote: Address,
    pub xlm: Address,
    pub pair: Address,
    pub reflector: Address,
    pub redstone: Address,
    pub gauge: Address,
    pub flock: Address,
    pub trader: Address,
}

impl World {
    pub fn new() -> World {
        let e = Env::default();
        e.mock_all_auths();
        e.cost_estimate().budget().reset_unlimited();
        e.ledger().set_timestamp(1_000_000);
        let admin = Address::generate(&e);
        let quote = e
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let xlm = e
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let pair = e.register(Pair, (xlm.clone(), quote.clone()));
        StellarAssetClient::new(&e, &quote).mint(&pair, &(10_000_000 * ONE));
        StellarAssetClient::new(&e, &xlm).mint(&pair, &(100_000_000 * ONE));
        PairClient::new(&e, &pair).sync();
        let reflector = e.register(Reflector, ());
        let redstone = e.register(RedStone, ());
        let market = Market {
            base: xlm.clone(),
            pair: pair.clone(),
            sources: vec![
                &e,
                Source::Reflector(reflector.clone(), symbol_short!("XLM")),
                Source::RedStone(redstone.clone(), String::from_str(&e, "XLM")),
            ],
            symbol: symbol_short!("XLM"),
        };
        let gauge = e.register(Gauge, (quote.clone(), vec![&e, market]));
        let flock = e.register(Flock, (gauge.clone(), 0u64, u64::MAX));
        let trader = Address::generate(&e);
        let w = World {
            e,
            quote,
            xlm,
            pair,
            reflector,
            redstone,
            gauge,
            flock,
            trader,
        };
        w.price(XLM, XLM);
        w.flock().register(
            &w.trader,
            &String::from_str(&w.e, "peregrine"),
            &String::from_str(&w.e, "breakout"),
            &symbol_short!("rules"),
            &BytesN::from_array(&w.e, &[7; 32]),
        );
        w
    }

    /// Set what each source says, now.
    pub fn price(&self, reflector: i128, redstone: i128) {
        let now = self.e.ledger().timestamp();
        ReflectorClient::new(&self.e, &self.reflector).set(&reflector, &now);
        RedStoneClient::new(&self.e, &self.redstone).set(&redstone, &now);
    }

    pub fn later(&self, seconds: u64) {
        let now = self.e.ledger().timestamp();
        self.e.ledger().set_timestamp(now + seconds);
        self.price(XLM, XLM);
    }

    pub fn glove(&self) -> Glove {
        Glove {
            flock: self.flock.clone(),
            gauge: self.gauge.clone(),
            falcon: 0,
            markets: 1,
            per_trade: 50 * ONE,
            per_day: 120 * ONE,
            max_exposure_bps: 5_000,
            max_slip_bps: 100,
            floor: 0,
            until: 10_000_000,
            oversize: Oversize::Shrink,
        }
    }

    /// A funded account with its glove on.
    pub fn account(&self, fusd: i128, glove: &Glove) -> Address {
        let owner = Address::generate(&self.e);
        let at = self.e.register(
            GloveAccount,
            (
                vec![&self.e, Signer::Delegated(owner)],
                Map::<Address, Val>::new(&self.e),
            ),
        );
        StellarAssetClient::new(&self.e, &self.quote).mint(&at, &(fusd * ONE));
        self.acct(&at).hire(glove);
        at
    }

    pub fn acct(&self, at: &Address) -> GloveAccountClient<'_> {
        GloveAccountClient::new(&self.e, at)
    }

    pub fn flock(&self) -> FlockClient<'_> {
        FlockClient::new(&self.e, &self.flock)
    }

    pub fn gauge(&self) -> GaugeClient<'_> {
        GaugeClient::new(&self.e, &self.gauge)
    }

    pub fn cash(&self, at: &Address) -> i128 {
        TokenClient::new(&self.e, &self.quote).balance(at)
    }

    pub fn coins(&self, at: &Address) -> i128 {
        TokenClient::new(&self.e, &self.xlm).balance(at)
    }

    pub fn reason(&self) -> BytesN<32> {
        BytesN::from_array(&self.e, &[1; 32])
    }
}
