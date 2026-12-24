use falconer_common::Side;
use soroban_sdk::{contractevent, Address, BytesN};

#[contractevent]
pub struct Born {
    #[topic]
    pub id: u32,
}

#[contractevent]
pub struct Flew {
    #[topic]
    pub id: u32,
    pub n: u32,
    pub market: u32,
    pub side: Side,
    pub bps: u32,
    pub amount_in: i128,
    pub amount_out: i128,
    pub took: u32,
    pub refused: u32,
    pub reason: BytesN<32>,
    pub book_price: i128,
}

#[contractevent(data_format = "vec")]
pub struct Share {
    #[topic]
    pub id: u32,
    pub n: u32,
    pub perch: Address,
    pub amount_in: i128,
    pub amount_out: i128,
}

#[contractevent]
pub struct Refused {
    #[topic]
    pub id: u32,
    pub n: u32,
    pub perch: Address,
    pub code: u32,
}

#[contractevent]
pub struct Drilled {
    #[topic]
    pub id: u32,
    pub perch: Address,
    pub code: u32,
    pub asked: i128,
    pub allowed: i128,
}

#[contractevent]
pub struct Practised {
    #[topic]
    pub perch: Address,
    pub market: u32,
    pub side: Side,
}
