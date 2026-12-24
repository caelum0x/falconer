use soroban_sdk::{contracttype, Address, BytesN, String, Symbol, Vec, I256, U256};

/// The side of an order, seen from the account: Buy spends fUSD, Sell receives it.
#[contracttype]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Side {
    Buy = 0,
    Sell = 1,
}

/// What happens to an order that is over one of the owner's caps.
#[contracttype]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Oversize {
    Shrink = 0,
    Refuse = 1,
}

#[contracttype]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum State {
    Active = 0,
    /// The loss stop has acted.
    Stopped = 1,
    CalledBack = 2,
}

/// The owner's limits. Stored in the owner's account and enforced by it.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Glove {
    pub flock: Address,
    pub gauge: Address,
    pub falcon: u32,
    /// Bit i set: market i is allowed.
    pub markets: u32,
    /// fUSD value of one order.
    pub per_trade: i128,
    /// fUSD value of all buys and sells in one day.
    pub per_day: i128,
    /// Share of the account's value that may be in coins after a buy.
    pub max_exposure_bps: u32,
    /// Worst accepted price against the oracles, 70..=500.
    pub max_slip_bps: u32,
    /// Loss stop on the account's total value in fUSD. 0 = no stop.
    pub floor: i128,
    /// Ledger time the hire ends.
    pub until: u64,
    pub oversize: Oversize,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Status {
    /// Empty before the first hire, else one glove. A list, because an optional struct inside a
    /// struct does not compile in the Soroban test build.
    pub glove: Vec<Glove>,
    pub state: State,
    /// None when a held coin has no agreed price.
    pub value: Option<i128>,
    pub spent_today: i128,
    /// fUSD, then one entry per market. Empty before the first hire.
    pub balances: Vec<i128>,
}

/// Where one price reading comes from.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Source {
    Reflector(Address, Symbol),
    RedStone(Address, String),
    Chainlink(Address, BytesN<32>),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Market {
    pub base: Address,
    pub pair: Address,
    pub sources: Vec<Source>,
    pub symbol: Symbol,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Price {
    /// fUSD per 1 base, scaled by `math::PRICE`.
    pub price: i128,
    /// Time of the oldest reading used.
    pub ts: u64,
    pub used: u32,
    pub offered: u32,
}

/// The pool of one market as it stands now.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Pool {
    pub pair: Address,
    pub base: Address,
    pub reserve_base: i128,
    pub reserve_quote: i128,
    pub base_is_first: bool,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Falcon {
    pub trader: Address,
    pub name: String,
    pub style: String,
    pub mind: Symbol,
    pub code_hash: BytesN<32>,
    pub born: u64,
    pub flights: u32,
    pub refused: u32,
    /// The book: an arithmetic record, not anybody's money.
    pub cash: i128,
    pub base: Vec<i128>,
    pub peak: i128,
    pub max_drawdown_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Flight {
    pub n: u32,
    pub amount_in: i128,
    pub amount_out: i128,
    pub took: u32,
    pub refused: u32,
}

/// The answer to a drill: `code` 0 means allowed.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Verdict {
    pub code: u32,
    pub asked: i128,
    pub allowed: i128,
}

// The oracle types below repeat the on-chain interfaces read from testnet.

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ReflectorPrice {
    pub price: i128,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RedStonePrice {
    pub price: U256,
    pub package_timestamp: u64,
    pub write_timestamp: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ChainlinkRound {
    pub answer: I256,
    pub round_id: u64,
    pub timestamp: u64,
}
