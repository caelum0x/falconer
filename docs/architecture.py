# Draws docs/architecture.svg. Run: python3 docs/architecture.py
from pathlib import Path

INK, BONE, DIM, AMBER, CARD, LINE = '#0D1117', '#EEF1F5', '#9AA4B2', '#F5A524', '#161B23', '#2A313C'
out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 640" font-family="Archivo, Helvetica, Arial, sans-serif">',
       f'<rect width="1200" height="640" rx="20" fill="{INK}"/>',
       f'<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="{BONE}"/></marker></defs>']

def text(x, y, s, size=15, fill=BONE, weight=400, anchor='start'):
    out.append(f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" font-weight="{weight}" text-anchor="{anchor}">{s}</text>')

def box(x, y, w, h, title, rows, stroke=LINE):
    out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="{CARD}" stroke="{stroke}" stroke-width="2"/>')
    text(x + 18, y + 32, title, 19, BONE, 800)
    for i, row in enumerate(rows):
        text(x + 18, y + 58 + i * 22, row, 14, DIM)

def arrow(d, label=None, x=0, y=0, anchor='middle'):
    out.append(f'<path d="{d}" fill="none" stroke="{BONE}" stroke-width="1.6" marker-end="url(#a)"/>')
    if label:
        text(x, y, label, 13, AMBER, 600, anchor)

text(40, 46, 'ON THIS MACHINE', 13, DIM, 800)
text(440, 46, 'ON STELLAR TESTNET', 13, DIM, 800)
box(40, 70, 300, 130, 'App (browser)', ['hire, watch, call back', 'passkey or one-press demo key', 'every order opens its proof'])
box(40, 270, 300, 190, 'Engine (Node)', ['five falcons: 3 rules, 2 AI', 'keeper calls the loss stop', 'market maker for our pools', 'fee sponsor for owners', 'event index, HTTP API'])
box(440, 70, 330, 190, 'Your glove account', ['your own smart account', 'owner: your passkey', 'sizes, prices and limits computed here', 'pays the flock, demands the floor back', 'no falcon key is a signer'], AMBER)
box(440, 330, 330, 150, 'Flock contract', ['one falcon signature', 'one swap for many accounts', 'shares pro rata, settles each', 'public record of every falcon'])
box(860, 70, 300, 140, 'Gauge contract', ['median of fresh oracles', 'Reflector, RedStone, Chainlink', 'disagreement: nothing trades'])
box(860, 330, 300, 150, 'Soroswap pairs', ['real pair contracts', 'our test tokens and liquidity', 'fUSD / tXLM, tBTC, tETH'])

arrow('M340 135 L438 135', 'owner signs', 389, 125)
arrow('M190 200 L190 268', 'API, live events', 200, 240, 'start')
arrow('M340 405 L438 405', 'fly', 389, 395)
arrow('M560 330 L560 262', '1 take', 550, 300, 'end')
arrow('M650 330 L650 262', '3 settle', 660, 300, 'start')
arrow('M770 405 L858 405', '2 swap', 815, 395)
arrow('M770 130 L858 130', 'price?', 815, 120)

out.append(f'<rect x="40" y="520" width="1120" height="84" rx="14" fill="none" stroke="{AMBER}" stroke-width="2"/>')
text(60, 554, 'All in one transaction. If an account would get back less than oracle price minus its tolerance, the whole trade is undone.', 16, BONE, 800)
text(60, 582, 'It cannot take your money. It can lose some by trading badly. A stop acts only when somebody trades or calls it.', 15, DIM)
out.append('</svg>')
Path(__file__).with_name('architecture.svg').write_text('\n'.join(out) + '\n')
