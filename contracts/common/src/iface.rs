//! Clients for the contracts Falconer calls.
// The traits exist only to generate the clients, so the compiler sees them as unused.
#![allow(dead_code)]
use soroban_sdk::{contractclient, Address, BytesN, Env, String};

use crate::{
    Asset, ChainlinkRound, GloveError, Pool, Price, RedStonePrice, ReflectorPrice, Side, Status,
};

#[contractclient(name = "GaugeClient")]
pub trait GaugeInterface {
    fn quote(e: Env) -> Address;
    fn tokens(e: Env) -> soroban_sdk::Vec<Address>;
    fn price(e: Env, market: u32) -> Option<Price>;
    fn pool(e: Env, market: u32) -> Pool;
}

#[contractclient(name = "FlockClient")]
pub trait FlockInterface {
    fn gauge(e: Env) -> Address;
}

/// An account that can be flown: a Falconer glove account.
#[contractclient(name = "PerchClient")]
pub trait PerchInterface {
    fn take(
        e: Env,
        falcon: u32,
        market: u32,
        side: Side,
        bps: u32,
        room: i128,
    ) -> Result<i128, GloveError>;
    fn settle(e: Env, market: u32, side: Side) -> Result<i128, GloveError>;
    fn judge(e: Env, falcon: u32, market: u32, side: Side, bps: u32) -> Result<i128, GloveError>;
    fn status(e: Env) -> Status;
}

/// The Soroswap pair: pay it first, then swap.
#[contractclient(name = "PairClient")]
pub trait PairInterface {
    fn token_0(e: Env) -> Address;
    fn get_reserves(e: Env) -> (i128, i128);
    fn swap(e: Env, amount_0_out: i128, amount_1_out: i128, to: Address);
}

#[contractclient(name = "ReflectorClient")]
pub trait ReflectorInterface {
    fn lastprice(e: Env, asset: Asset) -> Option<ReflectorPrice>;
}

#[contractclient(name = "RedStoneClient")]
pub trait RedStoneInterface {
    fn read_price_data_for_feed(e: Env, feed_id: String) -> RedStonePrice;
}

#[contractclient(name = "ChainlinkClient")]
pub trait ChainlinkInterface {
    fn latest_round(e: Env, data_id: BytesN<32>, decimals: u32) -> ChainlinkRound;
}
