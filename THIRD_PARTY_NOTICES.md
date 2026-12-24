# Third-party software and material

Falconer itself is Apache-2.0 (LICENSE). Everything below is used as an unmodified dependency; each
package carries its own licence file.

## Contracts
| Package | Version | Licence |
|---|---|---|
| soroban-sdk (Stellar Development Foundation) | 28.0.0 | Apache-2.0 |
| stellar-accounts (OpenZeppelin Stellar Contracts) | 0.8.0 | MIT |

## Engine
| Package | Version | Licence |
|---|---|---|
| @stellar/stellar-sdk | 17.5.0 | Apache-2.0 |
| hono, @hono/node-server | 5.0.5, 2.1.13 | MIT |

## App and fonts
See app/THIRD_PARTY_NOTICES.md: Lightweight Charts (Apache-2.0, TradingView), Astryx (MIT), StyleX (MIT), smart-account-kit (Apache-2.0), lucide (ISC),
React (MIT), Vite (MIT), Archivo and Geist Mono (OFL-1.1, licence files in look/fonts).

## Public testnet contracts we call, not ship
Reflector, RedStone and Chainlink price feeds; Soroswap factory, router and pairs; the OpenZeppelin
WebAuthn and Ed25519 verifiers. Candles for the falcons come from Coinbase's public market data API at run time.
