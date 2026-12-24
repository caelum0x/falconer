# Look: rules for the app

## Name and line
- Name: **Falconer**
- Line: **AI agents that trade for you onchain and can never take your money.**
- Second line, hire screen only: **Your falcon can trade your money. It cannot take it.**
- Always near the line, small: "Test network, test money."

## Files
| File | Use |
|---|---|
| `tokens.css` | import once; variables, two fonts, `.fc-display`, `.fc-num`, `.fc-hash` |
| `lockup.svg` | header (sign + name), 28 px high on desktop, 24 on phone |
| `mark.svg` | sign alone on dark; `mark-ink.svg` on amber; `mark-mono.svg` inherits `currentColor` (inline it) |
| `sign.svg`, `sign-16/32/48/180/512.png` | favicon, touch icon |
| `wordmark.svg` | name alone |

The sign: a falcon in its dive inside the ring of the glove. The ring is the limit; its gap is where the bird came home.
Keep a quarter of the sign's width free around it. Never rotate, outline, shadow or recolour it.

## Colour
Ink page, slate surfaces, bone text, grey for secondary, **amber is the only accent**.
Amber means: the falcon, the one primary button, a refusal. One primary button per screen (amber fill, ink text).
Gains and losses: same size, same bone colour, told apart by `+` and a true minus `−`. No green, no red.
No gradients, glows or glass.

## Type
- Headlines and the name: Archivo, width 125%, weight 800 (`.fc-display`).
- Everything else: Archivo, normal width, 400 and 600. Numbers: tabular figures (`.fc-num`).
- Addresses and hashes only: Geist Mono (`.fc-hash`).
- Desktop sizes: line 64-80 px, screen title 32, body 16, caption 13. Phone: line 36 px.
- Both fonts are SIL OFL 1.1 (licence files in `fonts/`). Add to THIRD_PARTY_NOTICES.md:
  "Archivo, Omnibus-Type, OFL-1.1" and "Geist Mono, Vercel, OFL-1.1".

## First screen
Same sign, name, colour and type as the cover. The line large on the left; on the right one falcon moving inside
its ring with its latest real decision. No login, no wallet, no card grid above the fold.

## The fence (the one shape of the product)
The owner's limits are drawn as a bone ring (2-6 px, round caps, a gap at the top) around the balance.
A refused order: the order token travels to the ring, stops there, the ring segment turns amber, the sentence appears.

## Motion
- One moving thing per screen. `--fc-ease`, 240 ms for UI.
- Dive to the fence: 420 ms `cubic-bezier(.5,0,.9,.4)`, stop dead, segment flashes 2 frames later, sentence after 120 ms.
- Call back: the falcon returns to the ring, 600 ms `--fc-ease`, ring gap closes.
- `prefers-reduced-motion`: show end states.

## Icons
Line icons, 1.75 px stroke, `currentColor`. No emoji.

## Screens for the deck
Save 16:9 app screenshots as `deck/screens/{hire,cheat,flight,arena}.png`, then run `python3 deck/build.py`;
they replace the drawings. `deployments/testnet.json` fills the last slide the same way.
