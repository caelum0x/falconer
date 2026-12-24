use soroban_sdk::contracterror;

/// Why an account says no. The first failing check, in this order, wins.
#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum GloveError {
    NotHired = 101,
    CalledBack = 102,
    Stopped = 103,
    Expired = 104,
    NotYourFalcon = 105,
    MarketNotAllowed = 106,
    TooSoon = 107,
    NoPrice = 108,
    BadPrice = 109,
    BelowFloor = 110,
    Nothing = 111,
    TooBig = 112,
    DayLimit = 113,
    Exposure = 114,
    Busy = 115,
    Short = 116,
    BadGlove = 117,
}

#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum FlockError {
    NoFalcon = 201,
    TooSoon = 202,
    NoPrice = 203,
    TooMany = 204,
    BadInput = 205,
    /// A perch delivered more than the room left in the block.
    Oversized = 206,
    NothingOut = 207,
}

#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum GaugeError {
    NoMarket = 301,
    BadMarket = 302,
}
