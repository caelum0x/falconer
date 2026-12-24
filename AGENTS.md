# For coding agents

Falconer: AI and rule traders that trade inside the user's own Stellar smart account. Testnet only.

## Run and check
```
./start.sh --keyless          install, build the app, make a testnet world if none, run engine and app
./start.sh --watch            sign nothing, show our published season
./verify.sh                   build the contracts and compare with wasm/HASHES.txt and testnet
(cd contracts && cargo test)  money and rights tests
node scripts/story.ts         play hire, four refusals, a theft attempt and call back on testnet
```
The app is on http://localhost:8787 (the next free port when taken; the log says which).
State, testnet keys and history are in `.falconer/` (never commit it).

## Map
| Path | What |
|---|---|
| `contracts/glove-account` | the user's account; `src/trade.rs` holds every rule that moves tokens |
| `contracts/flock` | one order for many accounts, the public record |
| `contracts/gauge` | price from several oracles |
| `engine/src` | falcons, API, keeper, market maker, sponsor, event index |
| `app/src` | React app; the price chart is `components/PriceChart.tsx` |
| `docs/DESIGN.md`, `docs/INTERFACES.md` | why, and the binding names and numbers |
| `deployments/` | our public testnet world, the played story, the season snapshot |

## Rules that must stay true
- A falcon key is never a signer of an account and nothing lets it send tokens out.
- Never write "you cannot lose more than", never promise profit, never show invented results.
- A stop acts only when somebody trades or calls it: say so where a stop is shown.
- No secret in the repository; no key or token in logs.
