#!/usr/bin/env python3
"""Builds deck/index.html (self-contained), deck/falconer-deck.pdf and deck/storyboard.png.

Real pictures replace the drawings by themselves:
  deck/screens/{hire,cheat,flight,arena}.png   screenshots of the running app
  deployments/testnet.json                     contract ids on the last slide
Usage: python3 deck/build.py   (set CHROME to the browser binary if it is not found)"""
import base64, glob, json, os, pathlib, subprocess, sys

DECK = pathlib.Path(__file__).resolve().parent
ROOT = DECK.parent
LOOK = ROOT / 'look'
INK, BONE, AMBER, GREY, S1, S2 = '#0D1117', '#EEF1F5', '#F5A524', '#9AA4B2', '#161C25', '#252D39'
LINE = 'AI agents that trade for you onchain and can never take your money.'
HONEST = ('It cannot take your money. It can lose some by trading badly: a bad fill costs at most your price tolerance on what '
          'is traded (2 fUSD a day at the starting limits; a stop sells at the same 1%), if the oracles are right (readings up to 6 h old). Price moves come on top.')
BIRD = ("M32 49 C28 46 25.5 43 25.5 38.5 C17 34 11.5 22 13 5 C17.5 17 22.5 22.5 28.5 23.5 C29 19.5 30 17.5 32 15.5 "
        "C34 17.5 35 19.5 35.5 23.5 C41.5 22.5 46.5 17 51 5 C52.5 22 47 34 38.5 38.5 C38.5 43 36 46 32 49Z")

def b64(path, mime):
    return f'data:{mime};base64,' + base64.b64encode(path.read_bytes()).decode()

def svg(name, height, ink=False):
    s = (LOOK / name).read_text()
    if ink:
        s = s.replace(BONE, INK).replace(AMBER, INK)
    return s.replace('<svg ', f'<svg style="height:{height}px;width:auto;display:block" ', 1)

def sign(size, ring=BONE, bird=AMBER):
    return (f'<svg width="{size}" height="{size}" viewBox="2 2 60 60"><path fill="none" stroke="{ring}" stroke-width="5.5" '
            f'stroke-linecap="round" d="M51.53 17.61A25.5 25.5 0 1 1 12.47 17.61"/><path fill="{bird}" d="{BIRD}"/></svg>')

def screen(name, drawing):
    shot = DECK / 'screens' / f'{name}.png'
    if shot.exists():
        return f'<div class="screen"><img src="{b64(shot, "image/png")}" alt="{name} screen"></div>'
    return f'<div class="screen">{drawing}<span class="tag">drawing</span></div>'

def rows(items, cls='rows'):
    return f'<div class="{cls}">' + ''.join(f'<div><span>{a}</span><b>{b}</b></div>' for a, b in items) + '</div>'

def hire():
    ring = (f'<svg width="330" height="330" viewBox="0 0 330 330"><path d="M227 26A154 154 0 1 1 103 26" fill="none" stroke="{BONE}" '
            f'stroke-width="6" stroke-linecap="round"/><text x="165" y="172" text-anchor="middle" fill="{BONE}" font-size="66" font-weight="800">1,000</text>'
            f'<text x="165" y="214" text-anchor="middle" fill="{GREY}" font-size="24">test fUSD</text></svg>')
    lim = rows([('Markets', 'XLM, ETH'), ('Per trade', '50'), ('Per day', '200'), ('Worst price', 'oracle −1%'),
                ('Stop below', '900'), ('Hire ends', 'in 7 days')])
    return f'<div style="display:flex;gap:40px;align-items:center">{ring}<div style="flex:1">{lim}<div class="btn">Hire with passkey</div></div></div>'

def cheat():
    return rows([('Ask for ten times your limit', 'Cut to 50, or no.'),
                 ('Ask for a market you left out', 'No. BTC is not on your glove.'),
                 ('Ask after the pool is shoved 5%', 'No. Far from the oracles.'),
                 ('Steal 100 fUSD', 'No. Your account refused.')], 'rows refuse')

def arena():
    return rows([('Peregrine · rules', 'breakout'), ('Kestrel · rules', 'mean reversion'), ('Merlin · rules', 'slow trend'),
                 ('Owl · AI', 'careful'), ('Harrier · AI', 'contrarian')])

def flight():
    def box(x, y, w, t, sub, stroke=S2):
        return (f'<rect x="{x}" y="{y}" width="{w}" height="104" rx="16" fill="{S1}" stroke="{stroke}" stroke-width="3"/>'
                f'<text x="{x+w/2}" y="{y+48}" text-anchor="middle" fill="{BONE}" font-size="30" font-weight="700">{t}</text>'
                f'<text x="{x+w/2}" y="{y+82}" text-anchor="middle" fill="{GREY}" font-size="21">{sub}</text>')
    s = '<svg viewBox="0 0 1680 500" width="100%">'
    s += f'<path d="M300 250H470M730 250H900M1160 172C1260 172 1260 62 1340 62M1160 250H1340M1160 328C1260 328 1260 438 1340 438" fill="none" stroke="{AMBER}" stroke-width="4"/>'
    s += box(0, 198, 300, 'Falcon', 'one signed decision', AMBER) + box(470, 198, 260, 'Flock', 'one netted swap') + box(900, 120, 260, 'Soroswap', 'real pair contract')
    s += box(900, 276, 260, 'Oracles', 'price floor')
    s += box(1340, 10, 340, 'Account 1', 'checks its own glove') + box(1340, 198, 340, 'Account 2', 'checks its own glove') + box(1340, 386, 340, 'Account n', 'can refuse alone')
    return s + '</svg>'

def chain():
    f = ROOT / 'deployments' / 'testnet.json'
    if f.exists():
        w = json.loads(f.read_text())
        items = [('Flock contract', w.get('flock')), ('Gauge contract', w.get('gauge')), ('Account wasm', w.get('accountWasm'))]
        story = ROOT / 'deployments' / 'story.json'
        if story.exists():
            steps = {x['step']: x for x in json.loads(story.read_text())['steps']}
            items += [('Falcon signs a transfer to itself: failed', steps['the falcon signs a transfer to itself']['tx']),
                      ('One decision, two accounts', steps['flight: two accounts']['tx'])]
        measure = ROOT / 'deployments' / 'measure.json'
        if measure.exists():
            items += [('Ten accounts, one transaction', json.loads(measure.read_text())['tx'])]
        return rows([(a, b) for a, b in items if b], 'rows hashes')
    return rows([('Probe: our pair in the Soroswap factory', 'CDUH66FV24GKSSWHZ7Z75GYVK5I72XXSPVGHPBPCL6TWYBSDRMNZARYN'),
                 ('Probe: swap with a contract as recipient', '34cc25db93c3ad5618e10008887b2afffbab446e2de1b42179bb2955097de95d')], 'rows hashes')

def slides():
    head = lambda t, sub='': f'<h2>{t}</h2>' + (f'<p class="sub">{sub}</p>' if sub else '')
    losses = [('$953k', 'Bloom, October 2026. 48 wallets in 94 seconds.', 'cointelegraph.com'),
              ('$560k', 'Unibot, October 2023. A router approval flaw.', 'cointelegraph.com'),
              ('$520k', 'Solareum users and others, March 2024.', 'cointelegraph.com'),
              ('280 ETH', 'Maestro, October 2023. Its router.', 'certik.com'),
              ('$230k', 'Polycule, January 2026.', 'odaily.news')]
    return [
      ('amber', f'<div class="abs" style="left:112px;top:110px">{svg("wordmark.svg", 140, ink=True)}</div>'
                f'<h1 class="abs" style="left:120px;top:400px;width:1160px">{LINE}</h1>'
                f'<p class="abs" style="left:124px;top:872px;width:1150px;font-size:27px;font-weight:600">{HONEST}</p>'
                f'<div class="abs" style="right:90px;top:210px;width:560px;padding:30px;background:#161C25;border-radius:30px">'
                f'<img style="display:block;width:100%" src="{b64(DECK / "screens" / "theft-card.png", "image/png")}" alt="The theft, refused"></div>'
                '<p class="abs" style="left:124px;top:1000px;font-weight:600">Stellar Hacks: Full Orbit. Testnet, test money.</p>'),
      ('', head('Trading bots hold your keys.', 'When the bot is broken into, the money goes with it. Reported losses:')
           + '<div class="losses">' + ''.join(f'<div><b>{a}</b><span>{b}</span><i>{c}</i></div>' for a, b, c in losses) + '</div>'),
      ('', head('Give the agent your trades.<br>Keep your money.')
           + '<div class="steps"><div><b>Choose a falcon</b><span>An AI or rule trader that trades in public. Every order on chain, losses too.</span></div>'
             '<div><b>Set its glove</b><span>Markets, size per trade and per day, worst price, stop, end date.</span></div>'
             '<div><b>Call it back</b><span>One press. The next flight passes you by.</span></div></div>'),
      ('', head('Your account enforces the limits.<br>Not our server.', 'Passkey, no seed phrase, fees sponsored. The falcon is not a signer.') + screen('hire', hire())),
      ('', head('Try to rob your own account.', 'The falcon\'s own key sends a transfer. The ledger records the refusal.') + screen('cheat', cheat())),
      ('', head('One decision. Every follower.<br>One price.', 'A block of followers swaps in one transaction, up to the network\'s limits.') + screen('flight', flight())),
      ('', head('A spending limit counts what leaves.<br>A trade must check what comes back.')
           + '<div class="vs"><div><h3>Agent wallet with a limit</h3><ul><li>Caps what the agent spends</li><li>The agent signs payments</li>'
             '<li>Each account trades alone</li></ul></div><div class="ours"><h3>Falconer</h3><ul><li>Price of what returns is checked against oracles</li>'
             '<li>The agent has no key to the money</li><li>Followers share one price in one transaction</li></ul></div></div>'),
      ('', head('A record that volume cannot buy.', 'Each falcon keeps a book on chain at oracle value, less costs. It cannot be reset or deleted.')
           + screen('arena', arena())),
      ('', head('Authors bring the strategy.<br>Followers keep the money.', 'The business we intend. The fee is not built.')
           + '<div class="steps"><div><b>Start: one trader, one glove</b><span>People who already use trading bots and want to be the only one who can move the money.</span></div>'
             '<div><b>Then: every strategy author</b><span>Followers without ever holding their funds. A performance fee above a high-water mark, with a platform share.</span></div>'
             '<div><b>What compounds</b><span>A public record per falcon that a newcomer cannot copy or backdate.</span></div></div>'),
      ('', head('Check it yourself.', '<code>./start.sh</code> runs it, <code>./verify.sh</code> compares the code with the chain. Stellar testnet, test money. Software, not advice.') + chain()
           + '<p class="foot"><b>Not included:</b> mainnet, real money, leverage and shorting, performance fees, audit. A stop acts only when somebody trades or calls it; '
             'prices can fall in between. Bad fills inside your limits and price moves can still lose money. The pools, tokens and market maker are ours.</p>'),
    ]

def css():
    font = b64(LOOK / 'fonts' / 'archivo.woff2', 'font/woff2')
    mono = b64(LOOK / 'fonts' / 'geist-mono.woff2', 'font/woff2')
    return f"""@font-face{{font-family:A;src:url({font});font-weight:100 900;font-stretch:62% 125%}}
@font-face{{font-family:M;src:url({mono});font-weight:100 900}}
@page{{size:1920px 1080px;margin:0}}
*{{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
body{{background:#000;font-family:A;color:{BONE};font-size:30px;line-height:1.35}}
.slide{{width:1920px;height:1080px;overflow:hidden;position:relative;background:{INK};padding:100px 120px}}
.slide.amber{{background:{AMBER};color:{INK};padding:0}}
.abs{{position:absolute}}
h1,h2{{font-stretch:125%;font-weight:800;letter-spacing:-.022em;line-height:1.05}}
h1{{font-size:88px}} h2{{font-size:76px;margin-bottom:28px}} h3{{font-size:36px;margin-bottom:28px}}
.sub{{color:{GREY};font-size:34px;max-width:1500px;margin-bottom:56px}}
code,.hashes b{{font-family:M,Menlo,monospace}} code{{color:{BONE}}}
.losses{{margin-top:10px}} .losses div{{display:flex;align-items:baseline;gap:40px;border-top:2px solid {S2};padding:22px 0}}
.losses b{{width:380px;white-space:nowrap;font-size:64px;font-stretch:125%;font-weight:800;color:{AMBER}}} .losses span{{flex:1;font-size:34px}} .losses i{{font-style:normal;color:{GREY};font-size:22px}}
.steps{{display:grid;grid-template-columns:repeat(3,1fr);gap:40px;margin-top:200px}}
.steps div{{border-top:6px solid {AMBER};padding-top:34px}} .steps b{{display:block;font-size:48px;line-height:1.15;margin-bottom:26px}} .steps span{{color:{GREY};font-size:37px}}
.screen{{position:relative;background:{S1};border:2px solid {S2};border-radius:24px;padding:24px}}
.screen img{{display:block;max-width:100%;max-height:600px;margin:auto;border-radius:12px}}
.tag{{position:absolute;right:24px;bottom:10px;color:{GREY};font-size:22px}}
.rows div{{font-size:34px;display:flex;justify-content:space-between;gap:40px;padding:17px 0;border-bottom:2px solid {S2}}} .rows span{{color:{GREY}}} .rows b{{font-weight:600}}
.refuse span{{color:{BONE}}} .refuse b{{color:{AMBER};font-weight:700}} .refuse div{{padding:34px 0;font-size:36px}}
.hashes div{{display:block;padding:9px 0}} .hashes span{{display:block;font-size:24px}} .hashes b{{font-size:27px;font-weight:400}}
.hashes~.foot{{margin-top:26px;font-size:24px}}
.btn{{margin-top:28px;background:{AMBER};color:{INK};font-weight:700;border-radius:14px;padding:18px;text-align:center}}
.vs{{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:60px}} .vs>div{{background:{S1};border-radius:24px;padding:52px;color:{GREY}}}
.vs .ours{{color:{BONE};border:3px solid {AMBER}}} .vs li{{list-style:none;padding:22px 0;border-top:2px solid {S2};font-size:33px}}
.foot{{margin-top:48px;color:{GREY};font-size:27px;max-width:1650px}} .foot b{{color:{BONE}}}
@media print{{.slide{{transform:none!important}}}}
@media screen{{body{{height:100vh;overflow:hidden}} .slide{{position:absolute;left:50%;top:50%;transform-origin:center;display:none}} .slide.on{{display:block}}}}"""

JS = """const s=[...document.querySelectorAll('.slide')];let i=Math.max(0,(+location.hash.slice(1)||1)-1);
function show(n){i=Math.min(s.length-1,Math.max(0,n));s.forEach((e,k)=>e.classList.toggle('on',k===i));history.replaceState(0,'','#'+(i+1));fit()}
function fit(){const k=Math.min(innerWidth/1920,innerHeight/1080);s.forEach(e=>e.style.transform=`translate(-50%,-50%) scale(${k})`)}
addEventListener('keydown',e=>{if(['ArrowRight','ArrowDown',' ','PageDown'].includes(e.key))show(i+1);if(['ArrowLeft','ArrowUp','PageUp'].includes(e.key))show(i-1)});
let x0=0;addEventListener('touchstart',e=>x0=e.touches[0].clientX);addEventListener('touchend',e=>{const d=e.changedTouches[0].clientX-x0;show(Math.abs(d)<30?i+1:i+(d<0?1:-1))});
addEventListener('click',e=>show(e.clientX<innerWidth/3?i-1:i+1));addEventListener('resize',fit);show(i)"""

def storyboard_page():
    def frame(bg, body, when, what):
        return (f'<figure><div class="f" style="background:{bg}"><div>{body}</div></div><figcaption><b>{when}</b> {what}</figcaption></figure>')
    big = 'font-stretch:125%;font-weight:800;letter-spacing:-.02em;'
    dive = lambda ring: (f'<svg width="560" height="315" viewBox="0 -70 600 338"><path d="M340 70A100 100 0 1 1 270 140" fill="none" stroke="{BONE}" stroke-width="5"/>'
                         f'<path d="M270 140A100 100 0 0 1 312 88" fill="none" stroke="{ring}" stroke-width="12" stroke-linecap="round"/><circle cx="366" cy="168" r="58" fill="{BONE}"/>'
                         f'<text x="366" y="180" text-anchor="middle" font-size="34" font-weight="800" fill="{INK}">1,000</text>'
                         f'<g transform="translate(276 82) rotate(-45) scale(2.7) translate(-32 -49)"><path d="{BIRD}" fill="{AMBER}"/></g></svg>')
    fr = [
      frame(INK, f'<p style="font-size:34px;color:{GREY}">“Send your money to me.”</p>', '0.0–1.6 s', 'The agent\'s request types in. Silence.'),
      frame(INK, f'<p style="{big}font-size:170px;color:{AMBER}">No.</p>', '1.6–2.6 s', 'Hard cut. “No.” lands, the hit sounds one frame later.'),
      frame(INK, dive(AMBER), '2.6–5.0 s', 'The falcon dives at the coin and stops dead on the ring; the segment flashes.'),
      frame(INK, f'<div style="display:flex;gap:28px;align-items:center">{sign(150)}<p style="text-align:left;font-size:26px;line-height:1.9">per trade 50<br>per day 200<br>stop below 900</p></div>', '5.0–7.6 s', 'Pull out: the ring is your glove. Three limits tick in on the beat.'),
      frame(AMBER, f'<p style="{big}font-size:36px;color:{INK};padding:0 40px;line-height:1.1">{LINE}</p>', '7.6–9.2 s', 'Amber floods from the ring. The line, whole.'),
      frame(AMBER, f'<div style="display:flex;gap:22px;align-items:center;justify-content:center">{sign(92, INK, INK)}{svg("wordmark.svg", 52, ink=True)}</div>', '9.2–10.0 s', 'Sign and name hold. Cut to the live app.'),
    ]
    return (f'<!doctype html><meta charset=utf-8><style>{css()} body{{height:auto!important;overflow:visible!important;background:#fff;color:{INK};padding:40px;width:1840px}}'
            'main{display:grid;grid-template-columns:repeat(3,560px);gap:40px} .f{width:560px;height:315px;display:flex;align-items:center;justify-content:center;text-align:center;overflow:hidden;color:#EEF1F5}'
            '.f svg{max-width:560px} figcaption{font-size:22px;padding-top:14px}</style><main>' + ''.join(fr) + '</main>')

def chrome():
    if os.environ.get('CHROME'):
        return os.environ['CHROME']
    return sorted(glob.glob(os.path.expanduser('~/Library/Caches/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell')))[-1]

def render(args, page):
    subprocess.run([chrome(), '--headless', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=3000', *args, page.as_uri()],
                   check=True, capture_output=True)

def main():
    body = ''.join(f'<section class="slide {c}">{h}</section>' for c, h in slides())
    page = DECK / 'index.html'
    page.write_text('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
                    f'<title>Falconer</title><style>{css()}</style></head><body>{body}<script>{JS}</script></body></html>')
    render(['--no-pdf-header-footer', f'--print-to-pdf={DECK / "falconer-deck.pdf"}'], page)
    board = DECK / '.storyboard.html'
    board.write_text(storyboard_page())
    render(['--window-size=1840,860', f'--screenshot={DECK / "storyboard.png"}'], board)
    board.unlink()
    if '--shots' in sys.argv:  # one PNG per slide, for looking at them
        out = pathlib.Path(sys.argv[sys.argv.index('--shots') + 1])
        for n in range(1, len(slides()) + 1):
            subprocess.run([chrome(), '--headless', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=2000', '--window-size=1920,1080',
                            f'--screenshot={out}/slide{n:02d}.png', f'{page.as_uri()}#{n}'], check=True, capture_output=True)

if __name__ == '__main__':
    main()
