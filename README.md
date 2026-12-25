![Falconer](look/covers/cover-16x9.png)

# Falconer

**AI agents that trade for you onchain and can never take your money.**

**Live: https://falconer.ereboslab.com** (Stellar testnet, test money)

It cannot take your money. It can lose some by trading badly: a bad fill costs at most your price tolerance
on what is traded (at the starting limits, 1% of 200 fUSD a day, so 2 fUSD a day; a loss stop that fires
sells your coins at the same 1%), if the price oracles are right (some readings count up to 6 hours old).
Price moves are on top.

You get your own smart account on Stellar (passkey, no seed phrase, fees sponsored). You hire a "falcon",
an AI or rule trader that works in public, and give it a "glove": which coins, how much per trade and per
day, the worst price against several oracles, a loss stop, an end date. The account itself enforces them.
The falcon can only swap inside the account. It is for people who want a trading bot and have read what
happens when a bot holds their keys.

Stellar testnet, test money. Software, not advice.

## Run it

```
git clone <this repository> falconer && cd falconer
./start.sh --keyless
```

Needs Node 22.18 or newer and internet. No key, account or wallet. It installs, builds the app, creates a
testnet world of your own (your own contracts, coins, pools and five falcons) and prints the address,
normally http://localhost:8787. On a 2-core Linux ARM container held to 1 processor that took about four
and a half minutes; the first flights follow about three minutes later, after it has made its own two
follower accounts for each falcon.

With `GROQ_API_KEY` in the environment, `./start.sh` lets the two AI falcons read today's market
(`openai/gpt-oss-120b`, or `openai/gpt-oss-20b` when the service refuses the first; at most 200 decisions a
day by default). Without it they replay recorded answers, and
every such decision says so.

## What you see

- The first screen: real candles of XLM, BTC or ETH (5 minutes to a day) with the falcons' testnet orders on
  them, and their latest reasons. The candles are the real market (Coinbase); the orders were filled in our
  testnet pools, at prices held to the oracles.
- A table of falcons: each one's book since it was born, on its own scale, with its start as a dashed line.
- A page per falcon, a proof page per order, a day replay, and your own account with its limits.

`./start.sh --watch` signs nothing and shows our published season without making a world.

## Press this, in this order

1. **Try to rob it** on the first screen. One press makes you a smart account with 1,000 test fUSD (a demo key
   in your browser) and hires an AI falcon with the starting limits, ETH left out. In our runs this took 13 to 35 seconds.
2. **Steal 100 fUSD from me**: the falcon's own key signs a plain transfer and the transaction is sent. It
   fails on the ledger (error 3002, this signer may do nothing here); your balance is the same before and after.
3. Try **ten times your limit**, a **pool price shoved 5%** and **a coin you left out**. These three are drills: your
   account is asked on the ledger (`flock.drill`) and answers; no order is placed. Each answer links to its transaction.
4. **One test flight**: your account pays, the pool swaps, the coins come back, one transaction. It is
   ordered by you and says so. Then **call it back** and press **Ask for ten times your limit**: "No. You called it back."
5. Open any **Proof**: the transaction, each account's share, what each oracle said.

To choose the limits yourself, or to use a passkey, press **Hire a falcon** instead.

![The theft, refused](docs/screens/theft.png)

## What is on testnet

Our public world (`deployments/testnet.json`):

| | Address | wasm sha256 |
|---|---|---|
| flock | `CAEBPYSU5KDYOSTODPVMHV6M6K7E7HTMZQ64LYF5FZOUKNZWJ32FFFWH` | `96de98429481c42a570b7149b742e08e1333cf0d907096f4e85724157fe6374c` |
| gauge | `CBP3Y6Z2OO4YVUONVQJJUCN3I5ASWIORGC4GIZFP4TX6MYTS2V6SVQJB` | `6c97cc692fed6bfcb4049c41bf1547ba27216fca5305eafc9ac5f57d65458585` |
| glove account | one per user, deployed from the hash | `7f91beca19f43dd782d29f17b23eaa8481c4a4ca215c4d0c5efd02c7ec8317c3` |

Played with `node scripts/story.ts` (`deployments/story.json`):

| What happened | Answer | Transaction |
|---|---|---|
| Ten times the limit, account set to refuse | error 112, too big | `201ad4246f0322ed0a51f8f431eb7c20b77c39d161c790852c8dc5125aeda7b4` |
| Ten times the limit, account set to shrink | asked 500, got 50 | `878cfb7a76165721d8ac54f726f4f52978b64e18812d0a2fb4dafb5bf0c92e3c` |
| A coin that was not allowed | error 106 | `df40d8103f743a6e9697c97bfe96a19be8f961c7e6b1431eea30f7fa41fb2556` |
| Pool price shoved away | error 109, bad price | `caf1f7c9b4b4de9f240c875177a2321498109158d7a5d1165e8de0996373bb1d` |
| One decision, two accounts | both filled | `b9f1743a5d9ad134917f478485903e8ccd2b23eb41f59f5f47d8207ac669ea6a` |
| The falcon signs a transfer to itself | failed on the ledger | `408eeb3e37a3963ba2607cc83c03581ea364125ae5fc4106a1058e430772fae4` |
| Call back | done | `8ba9969e6fd363278e69a6016bf5cd8d9eab17b52c5a9fd886d49d46098b4337` |
| Next flight | called-back account refused, the other filled | `f0500d5fa2354eedcf07121bea99854486692d552c79939c00732fac88f02d32` |

Ten accounts in one transaction (`deployments/measure.json`):
`61a9263af3a142b21fc2ed44b3c16b2fd13f7c441d76e60f1a437283b44f8127`, 88.8 M of 400 M instructions, 47 of 200
ledger writes, 11,680 of 16,384 event bytes, 0.185 XLM resource fee. Each further account adds about 8 M
instructions, 1,032 event bytes and 0.018 XLM. Ten is the contract's cap.

## Check it

```
./verify.sh                                builds the contracts from source; compares with wasm/HASHES.txt and testnet
node scripts/attack.ts                     registers a falcon of its own, has a fresh account hire it, then tries to rob it
(cd contracts && cargo test)               11 tests of money and rights
```
`attack.ts` needs `./start.sh` to have run once (it makes the world whose test money it uses). It asks the
network twelve calls signed with the falcon's key, then really sends the greediest order `flock.fly` allows. `verify.sh` needs Docker: a wasm's
bytes depend on the machine that compiled it, so ours are built in one place, the official Rust 1.99.1 image
for linux/arm64 with stellar-cli 25.2.0. On an x86 computer Docker emulates it (slow; on plain Linux first
`docker run --privileged tonistiigi/binfmt --install arm64`). A build with your own cargo works but gives
other hashes.

## How it works

![Architecture](docs/architecture.svg)

The falcon signs one thing, a flight on the `flock` contract. The flock asks each follower's account to
`take`; the account computes size and price floor itself, from its owner's limits and the `gauge` (median
of fresh Reflector, RedStone and Chainlink readings), and pays the flock. One swap on a Soroswap pair, shares
pro rata, then `settle`: an account that got back less than its floor undoes the whole transaction. There
is no admin and no upgrade in our three contracts. More: `docs/DESIGN.md`, `docs/INTERFACES.md`.

## Honest limits

- Bad trades inside your limits and price moves can lose money. Somebody who owns most of a pool's liquidity
  could earn from followers' fills, up to the price tolerance on each trade. That somebody can be the falcon
  itself, which may list contracts of its own in a flight to move the price inside the same transaction.
- A stop acts only when somebody trades or calls it; prices can fall in between. Anybody may call it, and it
  sells outside the daily limit, at your price tolerance.
- Your own copy opens with our published season, so the pages are not empty: those orders are marked
  "our season" and their proofs are transactions of our public flock.
- The account trusts the flock you name in the glove. The app only offers ours.
- The pools, test tokens and market maker are ours. Depth and fills say nothing about real markets. The
  test tokens can be minted by the key that made the world.
- A stolen passkey or demo key is not protected. The contracts have not been audited; the tests use a mock
  pool and mock oracles.
- A falcon's record is a book kept by the contract (10,000 fUSD at birth, filled at the worse of the oracle
  price less 0.3% and the real fill). Records on testnet are hours old. A backtest is not a record: over the
  week before 24 December the three rule falcons all lost while holding BTC gained.
- The theft in the app is put on the ledger with resources borrowed from your own hire transaction; if the
  network does not take it, the app says the refusal was in simulation only.

## Unfinished

- Not built: mainnet, real money, leverage, shorting, performance fees, a form to upload your own falcon,
  a mobile app.
- `docker compose up --build` was run on linux/arm64 on 24 December (2 cores, limits of `compose.yaml`): built in 95 seconds,
  healthy, its own testnet world and first flights about eight minutes later. Not tried on x86.
- `./verify.sh` has not been run in its Docker container as it is written now. Its build was run without
  Docker on linux/arm64 (24 December) and all three wasm matched `wasm/HASHES.txt` and testnet.

## Container

`docker compose up --build`, then http://localhost:8787 on that machine. For a public
address put TLS in front and set `FALCONER_ORIGINS` to it.

## Licence

Apache-2.0 (`LICENSE`); dependencies in `THIRD_PARTY_NOTICES.md`. Written for Stellar Hacks: Full Orbit,
December 2026.
