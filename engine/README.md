# Falconer engine

Node 22.18+ runs the TypeScript as it is: no build step. `../start.sh` starts everything.
Testnet only, test money. Software, not advice.

```
node src/main.ts [--keyless] [--watch]   run: season, market maker, keeper, event index, API
node src/main.ts once                    one decision by each falcon, then stop
node src/main.ts backtest                the three rule falcons on the last 7 days of real candles
node src/main.ts export                  write ../deployments/season-snapshot.json
```

Port 8787 (`PORT`), the next free one when it is taken. State and testnet keys: `../.falconer/` (not in git).

## The falcons

| Falcon | Mind | Buys | Sells | Looks every |
|---|---|---|---|---|
| Peregrine | rules, breakout | close 0.2% above the two-hour high: 15% of cash | below the one-hour low: all | 5 min |
| Kestrel | rules, mean reversion | 1.8 deviations and 0.8% under the four-hour average: 12% | back half a deviation above: all | 5 min |
| Merlin | rules, slow trend | 12-hour average over 48-hour average: 8% steps, to 20% per coin | trend turns down: half | 5 min |
| Owl | AI, careful | the model's call, at most 20% of cash | the model's call | 20 min |
| Harrier | AI, contrarian | the model's call, at most 20% of cash | the model's call | 20 min |

Before every order: at most 60% of the book in coins, 24 orders a day, half size after a 10% fall, no order
when the oracles do not agree. On chain, the follower's own account enforces the follower's limits.

## What goes on chain

`reason = sha256(JSON.stringify([slug, ts, market, side, bps, sentence]))` (market -1 for none).
With the contracts deployed, each order is a flight carrying that hash. Before that, it is a transaction
signed by the falcon's testnet account with the hash as memo and `slug side coin size` as data, and the
record is a **paper calculation** (oracle price, 30 bps against), not fills. Holds are stored, not sent.

## AI and the keyless mode

Groq `openai/gpt-oss-120b`, at most 160 calls a day (`FALCONER_AI_CAP`, never above 300), cached. Every
answer is appended to `recordings/ai-answers.jsonl`. Without a key the two AI falcons replay the recorded
answer whose market looked most like now. Such a decision is marked as recorded; it is not an AI reading
today's market, and its sentence may quote numbers of its own day.

## Limits

- A stop acts only when somebody trades or calls it; prices can fall in between.
- The keeper, faucet, cheat and relay paths need the deployed contracts.
- The API listens on this machine only and refuses posts from other origins.
- Candles come from Coinbase's public API, prices for orders from the on-chain oracles.
