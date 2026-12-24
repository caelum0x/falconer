//! The glove account: an OpenZeppelin smart account whose own code enforces the owner's limits.
//!
//! The owner is the passkey in the account's default context rule. A falcon is **not** a signer
//! and has no rule, no allowance and no function that moves a token anywhere. The only thing that
//! can happen without the owner is: the flock named in the glove takes one token, and must return
//! the other one, at no worse than the floor this account computed from the oracles, or the whole
//! transaction is undone. There is no upgrade and no admin.
#![no_std]

mod glove;
mod trade;

use falconer_common::{Glove, GloveError, Side, Status, TTL_BELOW, TTL_TO};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl,
    crypto::Hash,
    Address, BytesN, Env, Map, String, Symbol, Val, Vec,
};
use stellar_accounts::smart_account::{
    add_context_rule, do_check_auth, AuthDigestPreimage, AuthPayload, ContextRule, ContextRuleType,
    ExecutionEntryPoint, Signer, SmartAccount, SmartAccountError,
};

#[contract]
pub struct GloveAccount;

#[contractimpl]
impl GloveAccount {
    /// The arguments Smart Account Kit deploys with: one default rule for the owner.
    pub fn __constructor(e: &Env, signers: Vec<Signer>, policies: Map<Address, Val>) {
        add_context_rule(
            e,
            &ContextRuleType::Default,
            &String::from_str(e, "owner"),
            None,
            &signers,
            &policies,
        );
    }

    // ----- the owner (this account's own authorization) -----

    /// Put the glove on: set every limit and which flock may fly this account.
    pub fn hire(e: &Env, glove: Glove) -> Result<(), GloveError> {
        e.current_contract_address().require_auth();
        keep(e);
        glove::hire(e, glove)
    }

    /// Stop the falcon. One storage write: no price, no pool, nothing that can fail.
    pub fn call_back(e: &Env) {
        e.current_contract_address().require_auth();
        keep(e);
        glove::call_back(e);
    }

    /// Call back, then sell the coins to fUSD wherever the pool meets the given tolerance.
    /// Returns the fUSD received.
    pub fn go_home(e: &Env, max_slip_bps: u32) -> Result<i128, GloveError> {
        e.current_contract_address().require_auth();
        keep(e);
        trade::go_home(e, max_slip_bps)
    }

    // ----- the flock (only the one named in the glove) -----

    /// Hand one side of an order to the flock. Every limit is checked here.
    pub fn take(
        e: &Env,
        falcon: u32,
        market: u32,
        side: Side,
        bps: u32,
        room: i128,
    ) -> Result<i128, GloveError> {
        keep(e);
        trade::take(e, falcon, market, side, bps, room)
    }

    /// Close the order: fails, and undoes the whole transaction, if too little came back.
    pub fn settle(e: &Env, market: u32, side: Side) -> Result<i128, GloveError> {
        trade::settle(e, market, side)
    }

    // ----- anyone -----

    /// What `take` would do, without doing it.
    pub fn judge(
        e: &Env,
        falcon: u32,
        market: u32,
        side: Side,
        bps: u32,
    ) -> Result<i128, GloveError> {
        trade::plan(e, falcon, market, side, bps, i128::MAX).map(|p| p.amount)
    }

    /// The loss stop. It acts only when somebody calls it; prices can fall in between.
    pub fn trip(e: &Env) -> bool {
        keep(e);
        trade::trip(e)
    }

    pub fn status(e: &Env) -> Status {
        let hired = glove::get(e);
        let (value, balances) = match &hired {
            Some(g) => glove::holdings(e, g),
            None => (None, Vec::new(e)),
        };
        let mut glove = Vec::new(e);
        if let Some(g) = hired {
            glove.push_back(g);
        }
        Status {
            state: glove::state(e),
            spent_today: glove::spent_today(e),
            glove,
            value,
            balances,
        }
    }
}

fn keep(e: &Env) {
    e.storage().instance().extend_ttl(TTL_BELOW, TTL_TO);
}

#[contractimpl]
impl CustomAccountInterface for GloveAccount {
    type Signature = AuthPayload;
    type Error = SmartAccountError;

    fn __check_auth(
        e: Env,
        signature_payload: Hash<32>,
        signatures: AuthPayload,
        auth_contexts: Vec<Context>,
    ) -> Result<(), Self::Error> {
        do_check_auth(&e, &signature_payload, &signatures, &auth_contexts)
    }
}

#[contractimpl(contracttrait)]
impl SmartAccount for GloveAccount {}

#[contractimpl(contracttrait)]
impl ExecutionEntryPoint for GloveAccount {}
