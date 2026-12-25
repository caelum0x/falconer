# Falconer in short

Written for Stellar Hacks: Full Orbit, December 2026.

**Name:** Falconer

**Line:** AI agents that trade for you onchain and can never take your money. Stellar testnet, test money.

**Cover / logo:** `look/covers/cover-16x9.png`, `look/covers/cover-1x1.png` / `look/sign.svg`

**Links**
- Live: https://falconer.ereboslab.com (no install, no wallet)
- Repository: https://github.com/caelum0x/falconer
- Slides: `deck/falconer-deck.pdf` in the repository

**Tags:** AI Agents, DeFi, Soroban, smart accounts

**Description**

Trading bots hold your keys. When a bot is broken into, the money goes with it: Bloom, about 953,000
dollars from 48 wallets in 94 seconds (October 2026, cointelegraph.com); Unibot, about 560,000 (2023);
Polycule, about 230,000 (January 2026).

With Falconer the agent never gets a key to your money. You get your own smart account on Stellar (passkey,
no seed phrase, fees sponsored) and hire a "falcon", an AI or rule trader that works in public. You give it a
glove: which coins, how much per trade and per day, the worst price against several oracles, a loss stop, an
end date. The account itself enforces them. The falcon can only swap inside the account.

It cannot take your money. It can lose some by trading badly: a bad fill costs at most your price tolerance
on what is traded (at the starting limits 2 fUSD a day; a loss stop that fires sells your coins at the same
1%), if the price oracles are right (some readings count up to 6 hours old). Whoever owns most of a pool's
liquidity, and that can be the falcon itself through contracts of its own, could earn up to your tolerance
(at most 5%) on each trade. Price moves are on top.

**Try it**

Open https://falconer.ereboslab.com and press **Try to rob it**: an account is made, an AI falcon hired. Then
**Steal 100 fUSD from me**: its key sends a transfer of your money and the ledger records the refusal. The other
three buttons are drills: the account is asked on chain and no order is placed.

Or run a world of your own:

```
git clone <this repository> falconer && cd falconer && ./start.sh --keyless
```

Node 22.18 or newer and internet; no key, account or wallet.

**What is in it**
- A glove account (OpenZeppelin smart account) that computes order size and price floor itself and checks
  what came back; if too little, the whole transaction is undone.
- A flock contract: one decision, one netted swap on a Soroswap pair, shares pro rata, up to 10 accounts in
  one transaction (measured: `61a9263af3a142b21fc2ed44b3c16b2fd13f7c441d76e60f1a437283b44f8127`).
- A gauge contract: median of Reflector, RedStone and Chainlink readings.
- Five falcons (three rule traders, two AI) whose reasons are hashed on chain with each order, and a public
  book per falcon that cannot be reset.
- An app: live orders with reasons and proofs, hire with limits, "rob your own account", call back, replay.

**On testnet**
- flock `CAEBPYSU5KDYOSTODPVMHV6M6K7E7HTMZQ64LYF5FZOUKNZWJ32FFFWH`
- gauge `CBP3Y6Z2OO4YVUONVQJJUCN3I5ASWIORGC4GIZFP4TX6MYTS2V6SVQJB`
- glove account wasm `7f91beca19f43dd782d29f17b23eaa8481c4a4ca215c4d0c5efd02c7ec8317c3`
- The falcon signs a transfer to itself, failed on the ledger:
  `408eeb3e37a3963ba2607cc83c03581ea364125ae5fc4106a1058e430772fae4`
- One decision, two accounts: `b9f1743a5d9ad134917f478485903e8ccd2b23eb41f59f5f47d8207ac669ea6a`

**Not included**
Mainnet, real money, leverage, shorting, performance fees, a form to upload your own falcon, a mobile app, an
audit. The pools, test tokens and market maker are ours. Records are hours to days old and say nothing about
the future. Software, not advice. All work since 14 December 2026.

