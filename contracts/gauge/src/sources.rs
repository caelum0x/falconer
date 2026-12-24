//! Reading the three oracles and deciding which readings agree.
use falconer_common::{Asset, ChainlinkClient, Price, RedStoneClient, ReflectorClient, Source};
use soroban_sdk::{contracttype, Env, Symbol, Vec};

const REFLECTOR_MAX_AGE: u64 = 900;
/// RedStone and Chainlink push on a heartbeat of hours.
const PUSH_MAX_AGE: u64 = 21_600;

#[contracttype]
#[derive(Clone)]
pub struct Reading {
    pub name: Symbol,
    /// Scaled to 14 decimals; 0 when the source gave nothing.
    pub price: i128,
    pub ts: u64,
    pub fresh: bool,
}

pub fn read_all(e: &Env, sources: &Vec<Source>) -> Vec<Reading> {
    let mut out = Vec::new(e);
    for s in sources.iter() {
        out.push_back(read(e, &s));
    }
    out
}

/// Each source is called with `try_`: whatever it does wrong, it only fails to count.
fn read(e: &Env, source: &Source) -> Reading {
    let now = e.ledger().timestamp();
    let (name, got, max_age) = match source {
        Source::Reflector(at, symbol) => {
            let got = match ReflectorClient::new(e, at).try_lastprice(&Asset::Other(symbol.clone()))
            {
                Ok(Ok(Some(p))) => Some((p.price, p.timestamp)),
                _ => None,
            };
            ("reflector", got, REFLECTOR_MAX_AGE)
        }
        Source::RedStone(at, feed) => {
            // 8 decimals, time in milliseconds.
            let got = match RedStoneClient::new(e, at).try_read_price_data_for_feed(feed) {
                Ok(Ok(p)) => p
                    .price
                    .to_u128()
                    .and_then(|v| i128::try_from(v).ok())
                    .and_then(|v| v.checked_mul(1_000_000))
                    .map(|v| (v, p.package_timestamp / 1000)),
                _ => None,
            };
            ("redstone", got, PUSH_MAX_AGE)
        }
        Source::Chainlink(at, data_id) => {
            // Asked for 18 decimals.
            let got = match ChainlinkClient::new(e, at).try_latest_round(data_id, &18) {
                Ok(Ok(r)) => r.answer.to_i128().map(|v| (v / 10_000, r.timestamp)),
                _ => None,
            };
            ("chainlink", got, PUSH_MAX_AGE)
        }
    };
    let (price, ts) = got.unwrap_or((0, 0));
    Reading {
        name: Symbol::new(e, name),
        price,
        ts,
        // 10^24 is far above any real price and keeps later sums in range.
        fresh: price > 0
            && price < 1_000_000_000_000_000_000_000_000
            && now.saturating_sub(ts) <= max_age,
    }
}

fn median(sorted: &Vec<i128>) -> i128 {
    let n = sorted.len();
    if n % 2 == 1 {
        sorted.get_unchecked(n / 2)
    } else {
        (sorted.get_unchecked(n / 2 - 1) + sorted.get_unchecked(n / 2)) / 2
    }
}

fn insert_sorted(v: &mut Vec<i128>, x: i128) {
    let mut at = 0;
    while at < v.len() && v.get_unchecked(at) <= x {
        at += 1;
    }
    v.insert(at, x);
}

/// (the agreed price, which sources counted)
pub fn agree(
    e: &Env,
    read: &Vec<Reading>,
    within_bps: i128,
    min: u32,
) -> (Option<Price>, Vec<bool>) {
    let mut fresh: Vec<i128> = Vec::new(e);
    for r in read.iter().filter(|r| r.fresh) {
        insert_sorted(&mut fresh, r.price);
    }
    let mut used: Vec<bool> = Vec::new(e);
    if fresh.len() < min {
        return (None, used);
    }
    let mid = median(&fresh);
    let mut kept: Vec<i128> = Vec::new(e);
    let mut oldest = u64::MAX;
    for r in read.iter() {
        let ok = r.fresh && (r.price - mid).abs() * 10_000 <= mid * within_bps;
        used.push_back(ok);
        if ok {
            insert_sorted(&mut kept, r.price);
            oldest = oldest.min(r.ts);
        }
    }
    if kept.len() < min {
        for i in 0..used.len() {
            used.set(i, false);
        }
        return (None, used);
    }
    let price = Price {
        price: median(&kept),
        ts: oldest,
        used: kept.len(),
        offered: read.len(),
    };
    (Some(price), used)
}
