# Falconer: design

Written 24 December 2026. Testnet only, test money. Software, not advice.

## 0. Read first: what changed in the promise

"It can never run away with a cent" is **true for moving money and not true for losing it**. A falcon
key has no function that sends tokens anywhere. But a dishonest falcon that stands on the other side of
a pool could try to feed on bad fills. A spending limit does not close that, so the product does:

1. The falcon has **no authority on the account at all** (no signer, no context rule, no approval).
   It signs one thing: a flight on the flock contract.
2. The only thing a flight can do to an account is swap token A for token B and return B to the same
   account, at no worse than oracle price minus the owner's tolerance.
3. An order, and the whole block of orders, is at most **0.2% of the pool's input reserve**. Sandwiching
   it then costs more in 0.3% pool fees than it gains (profit of a front-run of size x is about
   x(2Q/R - 2f); it is negative while Q/R < f = 0.3%). This does not hold for someone who owns most of
   the pool's liquidity and gets the fees back.
4. One trade per market per 60 seconds, and a daily volume cap.

What can honestly be stated, and is shown on the hire screen:
**"Your falcon can trade your money. It cannot take it. Bad fills can cost you at most
(tolerance x daily limit) a day, if the price oracles are right. Price moves are on top."**
Never write "you cannot lose more than". Never promise profit.

## 1. What runs on testnet today (probed 24 December)

| Thing | Found | Use |
|---|---|---|
| Reflector CEX feed `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` | fresh, 14 decimals, 300 s, BTC ETH XLM and 13 more | source 1 |
| RedStone push feeds (testnet) | BTC, ETH, XLM answered; 8 decimals; BTC and XLM minutes old, ETH 50 min | source 2 |
| Chainlink proxy `CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4` | BTC/USD answered, 15 min old | source 3 for BTC (ETH, XLM ids not found yet) |
| Pyth verifier | deployed, but price data needs a subscription or trial account | left out |
| Soroswap factory `CDP3HMUH6SMS3S7NPGNDJLULCOXXEPSHY4JKUKMBNQMATHDHWXRRJTBY` | 1,170 pairs; XLM/its own USDC pool sat at oracle price; the circle-USDC pool was about 4x off | venue |
| Aquarius testnet | many pools, prices far from market; XLM/USDC 0.092 vs oracle 0.114 | left out |
| Classic order book XLM/USDC | bid 0.108, ask 0.112, thin | left out |
| OpenZeppelin account wasm v0.8.0, WebAuthn and Ed25519 verifiers | deployed (see INTERFACES) | base of the account |

**Probe done:** we deployed two asset contracts, created a new pair in the real Soroswap factory,
seeded it, and swapped pay-then-swap with a contract as recipient.
Pair `CDUH66FV24GKSSWHZ7Z75GYVK5I72XXSPVGHPBPCL6TWYBSDRMNZARYN`, swap tx
`34cc25db93c3ad5618e10008887b2afffbab446e2de1b42179bb2955097de95d`.

### Decision: our own markets, said openly
Public testnet liquidity is random and we cannot control its price. We create **our own Soroswap
pairs** (real Soroswap contracts) of our own test tokens fUSD, tXLM, tBTC, tETH, seeded at oracle
prices, held there by our own arbitrage bot. The app and README say: "Real Soroswap pair contracts and
real oracle prices. The tokens, the liquidity and the market maker are ours." Nothing about depth or
fills says anything about real markets.

## 2. Why the guard is in the account and not an OpenZeppelin Policy

Read in `stellar-accounts` 0.8.0: a Policy's `enforce` gets one auth context (contract, function, args),
runs inside `__check_auth` **before** the call, and cannot see the result. A router swap made by an agent
key produces two contexts (router call, token transfer); the transfer rule sees only a transfer and
cannot tie it safely to the swap. OpenZeppelin issue #1016 notes that no stock policy narrows a rule on a
router or pool.

So the Glove is **code of the account itself**, on top of OpenZeppelin `smart_account`:
- owner = passkey in the Default context rule (OZ verifier, Smart Account Kit compatible);
- the falcon is not a signer. The flock contract calls `take` and `settle`; the account accepts only the
  flock named in the glove (invoker auth), then **computes everything itself**: size, prices, limits,
  the floor for what must come back;
- the account pays the flock (direct invoker, so no `authorize_as_current_contract`, no allowance);
- the flock makes one swap, returns each share, and `settle` panics if the account got less than its
  floor, which reverts the whole transaction.

Consequences: one falcon signature for any number of followers, no per-follower auth entry, no 15-rule
limit in play. Protocol 27 delegated auth is not needed and we do not claim to use it.

## 3. Who else built something like this, and what is new

| Project | What it is (their own description) |
|---|---|
| Koul (stellar-docs developer meeting note, issue #3074) | closest: passkey smart account, scoped agent key with policy, user-written if-then rules, XOXNO swaps, Reflector, ran a testnet trading competition |
| Policywright, Credio Labs OZ Policy Builder | tools that generate least-privilege OZ policies from a transaction |
| agent-wallet-limits, stellar-agent-guard, OrbitGuard, OrbitMeter, soroban-agent-account | agent spending caps, allowlists, kill switches |
| DeFindex and vaults in general | pooled deposits managed by a strategy; the user holds shares |

We did not read their code. The list is from one day of search and is not complete.

### "Why is this not just an agent wallet with a spending limit?"
A spending limit counts what leaves. A trade always leaves and something always comes back; the danger is
**what** comes back. Falconer:
- checks the price of what comes back against several independent oracles, and fails closed;
- understands position, not only payments: per trade, per day, exposure, a floor on total value;
- gives the trader no key to the money: there is no transfer to limit;
- flies **many accounts with one decision at one price in one transaction**, so the last follower is not
  the exit liquidity of the first (copy trading's usual flaw);
- keeps a public record of every trader on chain that volume and self-dealing cannot raise.

### Why trading bots are the problem (read today)
- Unibot, October 2023, router approval flaw, reported 560,000 to 640,000 dollars; Maestro same month, 280 ETH.
  https://coinmarketcap.com/academy/article/week-in-defi-popular-telegram-bot-maestro-and-unibot-exploited
- Solareum / BONKbot users, March 2024, about 520,000 dollars.
  https://cointelegraph.com/news/telegram-trading-bot-solareum-shutters-after-520k-exploit
- Polycule, January 2026, about 230,000 dollars.
  https://www.odaily.news/en/post/5208756
- Bloom, October 2026, about 950,000 dollars from 48 wallets in 94 seconds.
  https://cointelegraph.com/news/bloom-bot-hackers-953k-faster-popcorn
In Falconer there are no user keys on a server to drain. Falconer does not protect a stolen passkey.

## 4. Scope

**Contracts (3)**
- `gauge`: market list (token, pair, oracle sources), price = median of fresh sources that agree. No admin.
- `flock`: falcon registry, flights for many accounts, refusals as events, the record (book), season. No admin.
- `glove-account`: OZ smart account plus the Glove. Not upgradeable.

**Engine**: market data, 5 falcons (3 rule characters, 2 AI), one sentence per decision with its hash on
chain, keeper (stop trips, marks), market maker, backtest with fees, impact and one-bar delay, fee
sponsor and relayer, event index, HTTP API, `--keyless`.

**App**: arena, falcon page, hire in a minute, my glove, call back, make it cheat, day replay, proof of
every order.

**Left out, and said so in the README:** mainnet, real money, leverage and shorting, performance fees,
a form to upload your own falcon (a script registers one), Pyth, Aquarius and order book routes, audit,
a hosted address, mobile app.

Business (not built): a performance fee to the falcon's author above a high-water mark, and a platform
share. It stays out because it is a payment out of the account and needs its own rule.

## 5. The record ("season") and why washing does not help

`flock` keeps one **book** per falcon: starts at 10,000 fUSD at registration, gets the same relative
order as the followers, filled at the **worse of** oracle price with 30 bps against it and the block's
real fill. Value = oracle value. So:
- volume and trade count score nothing; round trips lose 60 bps;
- a falcon cannot get a better score by moving a pool (the book never fills better than oracle);
- a falcon cannot be reset or deleted; failures stay listed (there is no ranking);
- drawdown is sampled on every flight and by a permissionless `mark`, so hiding by not flying fails.
The book is an arithmetic record, **not** an account's profit. Followers' real results are shown beside it.
Limits: the oracles update every few minutes, so a falcon that sees a faster price has an edge that the
30 bps only partly pays for; one person can register many falcons and show the lucky one (the app shows
all of them; it does not mark who registered which).

## 6. Attacks

| Attack | Answer | What remains |
|---|---|---|
| Falcon key stolen or falcon malicious | no transfer function; price floor; size cap; cooldown; daily cap; call back | bad trades inside limits; market losses |
| Falcon owns the liquidity and fills followers badly | floor at oracle minus tolerance | up to tolerance x daily cap per day |
| Front-run or sandwich of a block | floor in the same tx; block at most 0.2% of reserve; spot checked before | liquidity owner, as above |
| Splitting into many blocks | one flight per falcon per market per 60 s; same per account | patient loss bounded by daily cap |
| Falcon favours some followers | block is one price; omitted followers are visible from events; owner can exit alone | a falcon can leave a follower out of a sell |
| Pool pushed far off | spot check refuses (`BadPrice`) | falcon cannot trade until it is back |
| Oracle wrong or stale | 2 fresh sources within 2% of the median, else `NoPrice` | two wrong sources agreeing |
| All oracles stall | fail closed: no trades, no stops; call back still works | holdings stay exposed to the price |
| Loss stop | anyone may `trip`; keeper does | **acts only when called; price can fall in between** |
| Fake perch in the list | tokens measured by balance, shares pro rata; only the falcon's trader submits the list | a falcon can waste its own transaction |
| Griefing with many followers | caller pays; list capped; refusals isolated by `try`; no on-chain follower list | keeper fees grow with followers |
| One follower breaks the block | `take` is `try`; a failing `settle` reverts all, keeper simulates and drops it | retry delay |
| Re-entrancy | host forbids it; account never calls the flock | none known |
| Wash record, sybil falcons | section 5 | survivorship |
| Server compromised | holds falcon, keeper, market maker and sponsor keys, never an owner key | as "falcon malicious"; test liquidity |
| Testnet reset | the start command rebuilds a world | public season history lost, snapshot in repo |

## 7. Decisions

| Decision | Instead of | Why |
|---|---|---|
| Rules in account code | OZ Policy + agent context rule | section 2 |
| Direct Soroswap pair calls | router, aggregator | fewer contexts and less CPU per tx |
| One netted swap, pro rata | one swap per follower | one price, fits more accounts |
| Own tokens and pools | public testnet pools | honest control of depth and price |
| 3 markets against fUSD | many | only these have 2+ oracles |
| Own sponsor and local relayer | hosted relayer proxy | no dependence, no account anywhere |
| Refusals in the flight tx via `try` | failed transactions | they land on the ledger with a hash |
| No admin, no upgrade | admin keys | a rule nobody can change after hiring |
| Groq `openai/gpt-oss-120b` | paid APIs | listed on our key today; cached, at most 300 calls a day |

## Sources
docs.openzeppelin.com/stellar-contracts/accounts; github.com/OpenZeppelin/stellar-contracts (packages/accounts,
issue #1016); github.com/stellar/smart-account-kit (0.11.1, deployment notes);
developers.stellar.org/docs/data/oracles/oracle-providers; docs.chain.link/data-feeds/stellar;
github.com/soroswap/core (public/testnet.contracts.json); github.com/stellar/stellar-docs/issues/3074;
github.com/kunaldrall29/policywright; `stellar network settings --network testnet`.
