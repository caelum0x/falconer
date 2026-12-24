//! Types, errors, math and call interfaces shared by the three Falconer contracts.
#![no_std]

mod error;
mod iface;
pub mod math;
mod types;

pub use error::{FlockError, GaugeError, GloveError};
pub use iface::{
    ChainlinkClient, FlockClient, GaugeClient, PairClient, PerchClient, RedStoneClient,
    ReflectorClient,
};
pub use types::*;

/// Keep contract data alive: extend to 30 days whenever less than 29 are left.
pub const DAY_LEDGERS: u32 = 17_280;
pub const TTL_TO: u32 = 30 * DAY_LEDGERS;
pub const TTL_BELOW: u32 = TTL_TO - DAY_LEDGERS;
