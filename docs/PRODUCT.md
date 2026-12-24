# Falconer: product

**Line:** AI agents that trade for you onchain and can never take your money.
**On the hire screen:** Your falcon can trade your money. It cannot take it.

## Person
Someone who already uses, or wants to use, a trading bot, and has read about bots that were drained
because they held people's keys. They want the machine to work while they sleep, and they want to be the
only one who can move the money. Second person: a strategy author who wants followers without ever
holding their funds.

## Words
Falcon = an AI or rule trader. Glove = your limits, inside your account. Flight = one order for everyone
flying that falcon. Call back = stop it. Show each once with its plain meaning.

## First minute
1. **Arena** (0:00): five falcons, each with its live line, its record since it was born (losses in the
   same size as gains), flights, refusals, and its last sentence: "Selling a fifth of my BTC: it ran 1.8%
   above its hour average and volume is fading."
2. **Falcon page** (0:10): chart with its flights as marks, every one opens its proof; character; backtest
   labelled as backtest.
3. **Hire** (0:20): passkey, no seed phrase, no fees to pay. One screen: markets, per trade, per day,
   tolerance, stop below, until. The glove drawn as a fence around your balance, and the sentence:
   "Bad fills can cost you at most 2 fUSD a day (1% of your 200 a day), if the price oracles are right.
   Price moves are on top."
4. **Test money** (0:40): 1,000 fUSD lands. "One test flight" shows your account paying, the pool
   swapping, the coins coming back, one transaction hash. Labelled: ordered by you, not the falcon.

## The moment nobody forgets
On My glove: **Make my falcon cheat.** Four buttons, live, with the falcon's own key:

| Try | The account answers |
|---|---|
| Bet ten times your limit | "No. Over your 50 per trade." (or, if you chose to shrink: "You asked 500. You get 50.") |
| Trade a market you did not allow | "No. BTC is not on your glove." |
| Buy after the pool price is shoved 5% | "No. That price is far from the oracles." |
| Send your money to itself | "No. This key cannot move anything here." |

The falcon flies at the fence and stops. Each no carries its proof (a ledger event; for the last one the
network's rejection). Then press **Call back**: the falcon returns to the glove, and the next flight
passes you by.

## Other refusal sentences
TooSoon "Too soon after the last trade." DayLimit "Today's limit is used up." Exposure "You would hold
more coins than you allowed." BelowFloor / Stopped "Your stop has acted." Expired "The hire has ended."
CalledBack "You called it back." NotYourFalcon "You did not hire this falcon." NoPrice "The oracles do not
agree, so nothing trades." Nothing "Nothing to trade."

## Always true on screen
- Test network, test money. The pools and their market maker are ours.
- A stop acts only when somebody trades or calls it; prices can fall in between.
- The record is what happened on testnet. It says nothing about the future. Not advice.
- A backtest is not a record.

