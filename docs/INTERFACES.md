# Falconer: interfaces

Names and numbers here are binding. Change this file in the same commit as the code.

## 0. Repository

```
contracts/                 Cargo workspace: common/ (types, errors, math), gauge/, flock/, glove-account/
wasm/                      committed release wasm + HASHES.txt
deployments/testnet.json   our public season
scripts/world.ts           create a world (tokens, pools, contracts, falcons)
engine/                    Node 22+ server
app/                       Vite + React
look/, deck/               sign, colours, covers, slides
start.sh                   one command
```
TypeScript, pnpm, `@stellar/stellar-sdk` ^17.4, `smart-account-kit` 0.11.1, Vite 8.4, React 19.3,
`@astryxdesign/core` + `theme-neutral` 0.7.33, Hono for HTTP, `node:sqlite`. Rust: `soroban-sdk` 28.0.0 (what
`stellar-accounts` 0.8.0 is built on; 30 does not link with it), Rust 1.99.1, stellar-cli 25.2.0. Build:
`scripts/build.sh`. Scripts and engine call the
contracts by the spec each carries on chain, so no client code is generated.

## 1. Units
- All tokens 7 decimals, amounts `i128`. `ONE = 10_000_000`.
- Price: fUSD per 1 base, scaled `PRICE = 10^14`. `quote = base * price / PRICE`; `base = quote * PRICE / price`.
- bps of 10_000. Time: ledger seconds. Day = `timestamp / 86400`.
- Markets: `0 XLM`, `1 BTC`, `2 ETH`, all against fUSD. `Side { Buy = 0, Sell = 1 }`.

## 2. Testnet constants
```
RPC            https://soroban-testnet.stellar.org
PASSPHRASE     Test SDF Network ; September 2015
SOROSWAP_FACTORY CDP3HMUH6SMS3S7NPGNDJLULCOXXEPSHY4JKUKMBNQMATHDHWXRRJTBY
REFLECTOR      CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63
  lastprice(Asset::Other(Symbol)) -> Option<{price:i128,timestamp:u64}>   14 dec, seconds
REDSTONE_ADAPTER CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3
  read_price_data_for_feed(feed_id:String "XLM"|"BTC"|"ETH") -> {price:U256, package_timestamp:u64 ms, write_timestamp:u64}  8 dec
REDSTONE_BTC   CA4ANRUJLWRNEY6JT46LP2O7YM2R7HJWYWWIQUPW3WQEYXTV7GHIPC3L  (read_price_data)
REDSTONE_ETH   CBCT7A5D5SBYUNXYD223N7ODZGENYJPEK32XNVWM3DJ4YFIWQGZUHWIM
CHAINLINK      CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4
  latest_round(data_id:BytesN<32>, decimals:u32 = 18) -> Result<{answer:I256, round_id:u64, timestamp:u64}, _>
  BTC data_id 01a0b4d920000332000000000000000000000000000000000000000000000000
WEBAUTHN_VERIFIER CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F
ED25519_VERIFIER  CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4
```
Generate oracle types with `stellar contract info interface --id <C..> --network testnet`.
Soroswap pair: `token_0()`, `get_reserves() -> (i128,i128)`, `swap(amount_0_out, amount_1_out, to)`,
`deposit(to)`; factory `create_pair(token_a, token_b)`, `get_pair`. Pay the pair first, then `swap`.
`fee = ceil(in*3/1000); out = (in-fee)*Rout / (Rin+in-fee)`, floored; ask for `out - 1`.
Tokens: our classic assets through their asset contracts (contract holders need no trustline).

## 3. Contract `gauge`

```rust
enum Source { Reflector(Address, Symbol), RedStone(Address, String), Chainlink(Address, BytesN<32>) }
struct Market { base: Address, pair: Address, sources: Vec<Source>, symbol: Symbol }
struct Price { price: i128, ts: u64 /*oldest used*/, used: u32, offered: u32 }

__constructor(quote: Address, markets: Vec<Market>)
quote() -> Address
markets() -> Vec<Market>
price(market: u32) -> Option<Price>          // never panics on a bad source
prices() -> Vec<Option<Price>>
spot(market: u32) -> i128                    // pool price, same scale
reserves(market: u32) -> (i128 /*base*/, i128 /*quote*/)
readings(market: u32) -> Vec<(Symbol, i128, u64, bool /*used*/)>   // for the UI
tokens() -> Vec<Address>                     // base token of each market
pool(market: u32) -> Pool{pair, base, reserve_base, reserve_quote, base_is_first}
```
Rules: each source through `try_invoke`; max age Reflector 900 s, RedStone and Chainlink 21_600 s;
normalise to 14 decimals; drop values <= 0; median of fresh values (two: mean); drop any more than 200 bps
from it; need >= 2 left, else `None`.

## 4. Contract `glove-account`

`__constructor(signers: Vec<Signer>, policies: Map<Address, Val>)` exactly as Smart Account Kit deploys it
(one Default rule). Implements `CustomAccountInterface` (`do_check_auth`), `SmartAccount`,
`ExecutionEntryPoint`. No upgrade. Keep wasm under 131,072 bytes.

```rust
struct Glove {
  flock: Address, gauge: Address, falcon: u32,
  markets: u32,               // bit i = market i allowed
  per_trade: i128,            // fUSD value
  per_day: i128,              // fUSD value, buys + sells
  max_exposure_bps: u32,      // non-fUSD share of value after a buy
  max_slip_bps: u32,          // 70..=500, default 100
  floor: i128,                // fUSD value; 0 = no stop
  until: u64,                 // end time
  oversize: Oversize,         // Shrink (default) | Refuse
}
enum State { Active, Stopped /*floor hit*/, CalledBack }
struct Status { glove: Vec<Glove> /*empty or one*/, state: State, value: Option<i128>, spent_today: i128,
                balances: Vec<i128> /*fUSD, XLM, BTC, ETH*/ }

// owner (self auth = passkey)
hire(glove: Glove)            // checks ranges, floor < current value, until > now
call_back()                   // pure storage write, always works
go_home(max_slip_bps: u32)    // sell all base to fUSD; call_back first is implied
// flock only (glove.flock.require_auth)
take(falcon: u32, market: u32, side: Side, bps: u32, room: i128) -> i128 /*token-in amount sent to flock*/
settle(market: u32, side: Side) -> i128 /*received*/     // panics Short if received < floor_out
// anyone
judge(falcon: u32, market: u32, side: Side, bps: u32) -> Result<i128 /*amount*/, GloveError>  // read only, same code as take
trip() -> bool                // if value < floor: state=Stopped, sell base where the price check passes
status() -> Status
```

`judge` order (first failure wins): `NotHired, CalledBack, Stopped(buys only), Expired, NotYourFalcon,
MarketNotAllowed, TooSoon(60 s per market), NoPrice, BadPrice, BelowFloor(buys), Nothing, TooBig,
DayLimit, Exposure`.
- size in token-in: `bps * balance(token_in) / 10_000`.
- caps in value: `per_trade`, `per_day - spent_today`, exposure room (buys). Over a cap: `Refuse` returns
  `TooBig / DayLimit / Exposure`; `Shrink` reduces; below 1 fUSD value is `Nothing`.
- also shrink (always) to `room` and to 20 bps of the pair's input reserve.
- `BadPrice`: buy `spot > oracle*(1+(slip-60)bps)`; sell `spot < oracle*(1-(slip-60)bps)`.
`take` stores pending `{market, side, amount_in, floor_out, balance_out_before}` in temporary storage
(`Busy` if one exists), adds the value to the day, transfers to the flock.
A price is needed only for the traded market and for markets the account holds.
`floor_out = amount_in converted at oracle * (10_000 - slip) / 10_000`, less 2 token units for rounding.
`hire` also requires `flock.gauge() == glove.gauge`: a flock reading other markets would never settle.
The account trusts the flock named in the glove to call `settle`; a dishonest one chosen by the owner could
keep what `take` sends, bounded by the per-trade and per-day caps.
`go_home` and `trip` swap directly with the pair (same floor), ignore caps and cooldown; a holding the
pool cannot take at the floor is sold in pieces of 20 bps of its reserve, one per call. `trip` does
nothing while an order is in flight (else a fake follower could hide a short return behind a stop sale) and
nothing after a call back. `go_home` is `go_home(max_slip_bps) -> i128 /*fUSD*/`.
The account must never call the flock (host re-entry).

Errors `#[contracterror] GloveError`, codes 101.. in the order above, then `Busy=115, Short=116, BadGlove=117`.
Events: `Hired{falcon, glove}`, `CalledBack{}`, `Took{falcon, market, side, amount_in, floor_out}`,
`Settled{falcon, market, side, received}`, `Tripped{value, floor}`, `WentHome{quote}`.

## 5. Contract `flock`

```rust
__constructor(gauge: Address, season_start: u64, season_end: u64)
register(trader: Address, name: String, style: String, mind: Symbol /*"rules"|"llm"*/, code_hash: BytesN<32>) -> u32
   // trader auth
falcon(id) -> Falcon;  count() -> u32
struct Falcon { trader, name, style, mind, code_hash, born: u64, flights: u32, refused: u32,
  cash: i128, base: Vec<i128>, peak: i128, max_drawdown_bps: u32 }
fly(id: u32, market: u32, side: Side, bps: u32, perches: Vec<Address>, reason: BytesN<32>) -> Flight
   // falcon trader auth; 1..=10 perches (may be 0 to move only the book); 60 s per falcon+market
practice(perch: Address, market: u32, side: Side, bps: u32) -> Flight   // perch (owner) auth; not in the book
drill(id: u32, market: u32, side: Side, bps: u32, perch: Address) -> Verdict // trader auth; calls judge only
struct Verdict { code: u32 /*0 = allowed*/, asked: i128, allowed: i128 }   // published on chain
nav(id) -> Option<i128>
mark(id)                       // anyone: updates peak and drawdown
struct Flight { n: u32, amount_in: i128, amount_out: i128, took: u32, refused: u32 }
```
`fly`: `try_take` each perch with `room = 20bps*reserve_in - total`; failure -> `Refused` event.
Count what arrived by the flock's own balance difference, not the return value. If total > 0: pay pair,
swap, share `out*amount_i/total` (last gets the remainder), transfer, then `settle` each (not `try`).
Book: `bps` of book cash (buy) or book holding (sell), at the worse of oracle±30 bps and this block's
average price. `NoPrice` -> the whole flight errors.
Events: `Born{id}`, `Flew{id, n, market, side, bps, amount_in, amount_out, took, refused, reason, book_price}`,
`Share{id, n, perch, amount_in, amount_out}`, `Refused{id, n, perch, code}`, `Drilled{id, perch, code, asked, allowed}` (`asked` = bps of the balance, so a shrunk order shows both),
`Practised{perch, market, side}`.
`Share` is published with `data_format = "vec"`. Also `gauge()` and `season()`. Errors `FlockError`:
201 NoFalcon, 202 TooSoon, 203 NoPrice, 204 TooMany, 205 BadInput, 206 Oversized (a follower delivered
more than the room left in the block: the flight fails), 207 NothingOut.
Keep `Share` small; measure the event bytes per perch and set the cap from the measurement.
Extend TTL of instance, code and records on every write.

## 6. Contract tests (few, only money and rights)
1 falcon trader cannot call take/settle/transfer; 2 another contract cannot call take; 3 short swap reverts
all; 4 caps, floor, expiry, call back refuse; 5 bad spot and one-source price refuse; 6 pro rata sums to the
total, nothing left in the flock; 7 a refusing perch does not stop the others. Plus one live testnet script.

## 7. World and deployment

`scripts/world.ts --new | --from deployments/testnet.json`: keys to `.falconer/keys.json` (gitignored, mode 600), shared
with the engine (`engine/src/keys.ts` creates what is missing, and may have created the file first: keep existing
keys): `{"deployer":"S..","maker":"S..","sponsor":"S..","keeper":"S..","traders":{"peregrine":"S..",..},"house":[10 x "S.."]}`.
Then friendbot, upload wasm only if the hash
is missing, assets, trustlines for the market maker and traders, pairs (10,000,000 fUSD each side value),
gauge, flock, register falcons. Follower accounts are made by the engine (house) and by
`scripts/story.ts`, which plays hire, cheat, flight, theft attempt and call back. Output `.falconer/world.json`, same shape as:

```json
{"network":"testnet","gauge":"C..","flock":"C..","accountWasm":"hex","quote":"C..",
 "markets":[{"id":0,"symbol":"XLM","base":"C..","pair":"C.."}],
 "falcons":[{"id":0,"slug":"peregrine","trader":"G.."}],
 "season":{"start":0,"end":0},"txs":{"label":"hash"}}
```
No secret ever in it.

## 8. Engine

`./start.sh` = install, build app, `node engine/src/main.ts` (port 8787, the next free one when taken), creating a
world on first run. Without `world.json` the engine runs the season anyway: each order is a testnet transaction
from the falcon's account with the reason hash as memo, and the record is a paper calculation, labelled so.
The engine keeps two house follower accounts per falcon (`engine/src/house.ts`, marked as ours in the API).
Flags: `--keyless` (default when no key), `--watch` (read `deployments/testnet.json`, no signing).
Groq key: `GROQ_API_KEY` env, or a file named in `FALCONER_ENV_FILE`. Never printed or logged.

Loops: prices 30 s (gauge via simulation); candles 5 m from
`api.exchange.coinbase.com/products/{XLM,BTC,ETH}-USD/candles` (fetched at run, not committed); falcons
5 m (AI 15 m); market maker 30 s (swap toward oracle when off by > 30 bps, mint as needed); keeper 30 s
(`trip` breached gloves, `mark` 15 m); indexer (`getEvents`, cursor in SQLite, RPC keeps only days).
One sequence-safe queue per signing key.

```ts
type Decision = { market:0|1|2; side:'buy'|'sell'; bps:number; sentence:string /*<=140*/ } | { hold:true; sentence:string }
interface Mind { slug:string; decide(s: Snapshot): Promise<Decision> }
```
`reason = sha256(utf8(JSON.stringify([slug, tsDecided, market, side, bps, sentence])))`.
Falcons: `peregrine` (breakout), `kestrel` (mean reversion), `merlin` (slow trend), `owl` (LLM, careful),
`harrier` (LLM, contrarian). Without a key `owl` and `harrier` replay recorded answers
(`engine/recordings/ai-answers.jsonl`, the closest market), each marked as recorded. LLM: JSON only, validated, invalid = hold; cache by hash of the prompt; counter in
SQLite, hard stop at 300 a day; bps clamped to 2000.
Before `fly`: build the perch list from events, `judge` each, keep refusals in (they are information), drop
only those whose simulation breaks the block.
Backtest: decide on bar t, fill at t+1 open, 30 bps fee + 20 bps impact; returns drawdown and trade count,
losses shown like gains.

Relayer for Smart Account Kit: `POST /relay` body `{func, auth[]}` base64 XDR (see SAK `src/relayer.ts`),
answer `{success, hash, status, error?}`. The sponsor is the source and pays. Allow only: wallet
deployment of `accountWasm`, calls on an account of that wasm, `flock.practice`.

HTTP (JSON, `{ok, data, error}`; amounts as decimal strings in 7-dec units, prices scaled 1e14):
```
GET  /api/world                      world.json + mode + keyless
GET  /api/markets                    oracle, spot, readings[] per market
GET  /api/falcons                    id, slug, name, style, mind, nav, returnBps, maxDrawdownBps, flights, refused, followers, spark[]
GET  /api/falcons/:id                + decisions[], flights[], book, backtest
POST /api/falcons/:id/decide         run one real decision now (rate limit 1/min)
GET  /api/glove/:account             status() + history[] (took, settled, refused, with tx)
POST /api/glove/:account/faucet      1,000 fUSD once
POST /api/glove/:account/cheat       {kind:'oversize'|'market'|'price'|'withdraw'} -> {code, message, tx?|simulation}
GET  /api/flights/:tx                decision, sentence, reason hash, oracle readings, shares, refusals
GET  /api/replay?day=YYYY-MM-DD      ticks[], decisions[], flights[]
GET  /api/candles?market=XLM&frame=5m   [start, open, high, low, close, volume] from Coinbase; frame 5m|1h|4h|1d
GET  /api/orders                     every flight of the flock: ts, tx, falcon, market, side
GET  /api/events                     SSE: price | decision | flight | refusal | trip
POST /relay
```
`cheat`: oversize and market use `flock.drill` with the hired falcon's key (on chain). price: market maker
pushes the pool 5%, drill, restore. withdraw: falcon key signs `token.transfer(account -> trader)`;
show the host's rejection. In `Shrink` mode oversize answers with the cut amount, not an error; the market
button is off when the glove allows all three markets. Try to also submit it so it fails on the ledger (footprint from a recording
simulation plus the account's entries); if that does not work, say "rejected before the ledger".

SQLite: `ticks, candles, decisions, flights, shares, refusals, trips, llm_cache, llm_count, cursor`.
`engine export` writes `deployments/season-snapshot.json` so a fresh clone shows the history.

## 9. App

Routes: `/` arena, `/falcon/:slug`, `/hire/:slug`, `/glove`, `/replay`, `/proof/:tx`, `/about` (truths).
Passkey through `smart-account-kit` with `accountWasmHash`, `webauthnVerifierAddress`, `relayerUrl:'/relay'`,
RP id `localhost`. Second button "use a demo key" (ed25519 signer in this browser) for visitors without a
passkey. Every number links to its transaction or says where it came from. Chain errors map to the
sentences in PRODUCT.md. A thin "test network, test money" line on every page.

## 10. Measured on testnet (24 December, `deployments/measure.json`)

One `fly` with 1 to 10 follower accounts, by simulation; the 10-account one was sent:
`61a9263af3a142b21fc2ed44b3c16b2fd13f7c441d76e60f1a437283b44f8127`.

| | 1 account | 10 accounts | each further | testnet limit per transaction |
|---|---|---|---|---|
| instructions | 18.5 M | 88.8 M | 7.8 M | 400 M |
| ledger writes | 11 | 47 | 4 | 200 |
| event bytes | 2,392 | 11,680 | 1,032 | 16,384 |
| resource fee (XLM) | 0.026 | 0.185 | 0.018 | |

Events bind first: about 14 accounts would fit, the contract allows 10.

Contracts, code and the played story: `deployments/testnet.json`, `deployments/story.json`.
Compare code with the chain: `scripts/build.sh --check`.
