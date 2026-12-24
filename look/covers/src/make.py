#!/usr/bin/env python3
"""Draws the four covers in three sizes and renders them with a headless Chromium.
Usage: python3 make.py   (set CHROME to the browser binary if it is not found)"""
import glob, os, subprocess, pathlib
HERE = pathlib.Path(__file__).resolve().parent
LOOK = HERE.parent.parent
OUT = HERE.parent
INK, BONE, AMBER, GREY = '#0D1117', '#EEF1F5', '#F5A524', '#9AA4B2'
LINE = 'AI agents that trade for you onchain and can never take your money.'
NOTE = 'Stellar testnet, test money'
BIRD = ("M32 49 C28 46 25.5 43 25.5 38.5 C17 34 11.5 22 13 5 C17.5 17 22.5 22.5 28.5 23.5 C29 19.5 30 17.5 32 15.5 "
        "C34 17.5 35 19.5 35.5 23.5 C41.5 22.5 46.5 17 51 5 C52.5 22 47 34 38.5 38.5 C38.5 43 36 46 32 49Z")
SIZES = {'16x9': (1920, 1080), '1x1': (1080, 1080), '1200x630': (1200, 630)}

def chrome():
    if os.environ.get('CHROME'):
        return os.environ['CHROME']
    found = glob.glob(os.path.expanduser('~/Library/Caches/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell'))
    return sorted(found)[-1]

def lockup(x, y, h, bone=BONE, amber=AMBER):
    svg = (LOOK / 'lockup.svg').read_text()
    svg = svg.replace('#EEF1F5', bone).replace('#F5A524', amber)
    svg = svg.replace('<svg ', f'<svg style="position:absolute;left:{x}px;top:{y}px;height:{h}px" ', 1)
    return svg

def text(x, y, w, size, colour, body, extra=''):
    return (f'<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;font-size:{size}px;color:{colour};{extra}">'
            f'{body}</div>')

DISPLAY = 'font-stretch:125%;font-weight:800;letter-spacing:-.022em;line-height:1.04'

def fence(W, H, k):
    """A: the falcon dives at your money and stops dead at the line you drew."""
    if k == '16x9':   cx, cy, r, lx, ly, lw, fs = 1525, 700, 285, 120, 340, 900, 92
    elif k == '1x1':  cx, cy, r, lx, ly, lw, fs = 668, 848, 170, 76, 186, 940, 70
    else:             cx, cy, r, lx, ly, lw, fs = 978, 418, 168, 66, 188, 590, 58
    # the bird's head sits just outside the ring, at its upper left
    import math
    ang = math.radians(-45)
    hx, hy = cx + (r + 18) * math.sin(ang), cy - (r + 18) * math.cos(ang)
    s = r * 1.12 / 44
    sw = max(5, r * .022)
    def arc(a0, a1, col, width):
        p = lambda a: (cx + r * math.sin(math.radians(a)), cy - r * math.cos(math.radians(a)))
        x0, y0 = p(a0); x1, y1 = p(a1)
        large = 1 if (a1 - a0) % 360 > 180 else 0
        return f'<path d="M{x0:.1f} {y0:.1f}A{r} {r} 0 {large} 1 {x1:.1f} {y1:.1f}" fill="none" stroke="{col}" stroke-width="{width}" stroke-linecap="round"/>'
    art = f'<svg style="position:absolute;left:0;top:0" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
    art += arc(22, 298, BONE, sw) + arc(298, 338, AMBER, sw * 3.2)
    art += f'<circle cx="{cx}" cy="{cy}" r="{r*.6:.0f}" fill="{BONE}"/><circle cx="{cx}" cy="{cy}" r="{r*.49:.0f}" fill="none" stroke="{INK}" stroke-width="{r*.022:.1f}"/>'
    art += f'<text x="{cx}" y="{cy+r*.105:.0f}" text-anchor="middle" font-family="A" font-weight="800" style="font-stretch:110%;font-variant-numeric:tabular-nums" font-size="{r*.3:.0f}" fill="{INK}">1,000</text>'
    # flight trail
    tx, ty = hx - r * .98, hy - r * .98
    for off, op, wid in ((0, .9, sw), (r * .2, .45, sw * .7), (-r * .2, .45, sw * .7)):
        ox, oy = off * .707, -off * .707
        art += f'<path d="M{tx+ox-r*.25:.0f} {ty+oy-r*.25:.0f}L{tx+ox+r*.14:.0f} {ty+oy+r*.14:.0f}" stroke="{AMBER}" stroke-opacity="{op}" stroke-width="{wid:.1f}" stroke-linecap="round"/>'
    art += f'<g transform="translate({hx:.1f} {hy:.1f}) rotate(-45) scale({s:.3f}) translate(-32 -49)"><path d="{BIRD}" fill="{AMBER}"/></g></svg>'
    lk = {'16x9': (120, 130, 96), '1x1': (76, 72, 74), '1200x630': (66, 66, 58)}[k]
    note = {'16x9': (124, 962, 30), '1x1': (78, 1018, 24), '1200x630': (68, 572, 20)}[k]
    return INK, art + lockup(*lk) + text(lx, ly, lw, fs, BONE, LINE, DISPLAY) + text(note[0], note[1], 700, note[2], GREY, NOTE)

def refusal(W, H, k):
    """B: the question everybody has about a trading bot, answered by the account."""
    p = {'16x9': (120, 108, 82, 250, 58, 340, 430, 860, 62, 1680),
         '1x1':  (76, 72, 66, 224, 44, 300, 350, 670, 54, 940),
         '1200x630': (66, 52, 50, 148, 36, 196, 262, 440, 38, 1080)}[k]
    x, ly, lh, ay, asz, ny, nfs, liney, lfs, lw = p
    art = lockup(x, ly, lh)
    ask = f'<span style="color:{GREY}">Trading agent:</span> “Send your money to me.”'
    art += text(x, ay, W - x, asz, BONE, ask, 'font-weight:600;white-space:nowrap')
    art += text(x - nfs * .06, ny, W, nfs, AMBER, 'No.', 'font-stretch:125%;font-weight:900;letter-spacing:-.05em;line-height:1')
    art += text(x, liney, lw, lfs, BONE, LINE, DISPLAY)
    note = {'16x9': (None), '1x1': (78, 1018, 24), '1200x630': (None)}[k]
    if note:
        art += text(note[0], note[1], 700, note[2], GREY, NOTE)
    else:
        art += text(W - 640 - x, ly + lh * .3, 640, {'16x9': 30, '1200x630': 20}[k], GREY, NOTE, 'text-align:right')
    return INK, art

def amber(W, H, k):
    """C: one loud field. The sign, huge; the line; nothing else."""
    bird = lambda cx, cy, d: (f'<svg style="position:absolute;left:{cx-d/2}px;top:{cy-d/2}px" width="{d}" height="{d}" viewBox="2 2 60 60">'
        f'<path fill="none" stroke="{INK}" stroke-width="5.5" stroke-linecap="round" d="M51.53 17.61A25.5 25.5 0 1 1 12.47 17.61"/><path fill="{INK}" d="{BIRD}"/></svg>')
    def centre(width, h):
        _, _, vw, vh = map(float, (LOOK / 'wordmark.svg').read_text().split('viewBox="')[1].split('"')[0].split())
        return (width - h * vw / vh) / 2
    name = lambda x, y, h: (LOOK / 'wordmark.svg').read_text().replace('#EEF1F5', INK).replace('<svg ', f'<svg style="position:absolute;left:{x}px;top:{y}px;height:{h}px" ', 1)
    if k == '16x9':
        art = bird(1500, 540, 760) + name(112, 118, 150) + text(120, 430, 1000, 94, INK, LINE, DISPLAY) + text(124, 962, 700, 30, INK, NOTE, 'font-weight:600')
    elif k == '1x1':
        art = bird(540, 310, 500) + name(centre(1080, 116), 566, 116) + text(60, 726, 960, 70, INK, LINE, DISPLAY + ';text-align:center') + text(0, 1018, 1080, 24, INK, NOTE, 'font-weight:600;text-align:center')
    else:
        art = bird(948, 315, 440) + name(62, 60, 92) + text(66, 242, 600, 60, INK, LINE, DISPLAY) + text(68, 572, 600, 20, INK, NOTE, 'font-weight:600')
    return AMBER, art

def live(W, H, k):
    """D, chosen: the first screen of the app: the amber field, the line, and the real theft being refused."""
    shot = (LOOK.parent / 'deck' / 'screens' / 'theft-card.png').as_uri()
    name = lambda x, y, h: (LOOK / 'wordmark.svg').read_text().replace('#EEF1F5', INK).replace('<svg ', f'<svg style="position:absolute;left:{x}px;top:{y}px;height:{h}px" ', 1)
    sign = lambda x, y, d: (f'<svg style="position:absolute;left:{x}px;top:{y}px" width="{d}" height="{d}" viewBox="2 2 60 60">'
        f'<path fill="none" stroke="{INK}" stroke-width="5.5" stroke-linecap="round" d="M51.53 17.61A25.5 25.5 0 1 1 12.47 17.61"/><path fill="{INK}" d="{BIRD}"/></svg>')
    def card(x, y, w, pad):
        return (f'<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;padding:{pad}px;background:#161C25;border-radius:{pad}px;'
                f'box-shadow:0 40px 80px -30px rgba(13,17,23,.6)"><img src="{shot}" style="display:block;width:100%"></div>')
    if k == '16x9':
        art = sign(116, 112, 124) + name(268, 122, 102) + text(120, 360, 900, 92, INK, LINE, DISPLAY) + card(1110, 150, 650, 40) + text(124, 962, 800, 30, INK, NOTE, 'font-weight:600')
    elif k == '1x1':
        art = sign(64, 58, 84) + name(168, 66, 68) + text(66, 182, 960, 62, INK, LINE, DISPLAY) + card(230, 448, 560, 30) + text(0, 1036, 1080, 22, INK, NOTE, 'font-weight:600;text-align:center')
    else:
        art = sign(58, 54, 78) + name(154, 62, 62) + text(62, 190, 600, 56, INK, LINE, DISPLAY) + card(718, 70, 420, 24) + text(64, 566, 600, 20, INK, NOTE, 'font-weight:600')
    return AMBER, art

def main():
    font = (LOOK / 'fonts' / 'archivo.woff2').as_uri()
    for name, fn in (('a-fence', fence), ('b-no', refusal), ('c-amber', amber), ('d-live', live)):
        for k, (W, H) in SIZES.items():
            bg, body = fn(W, H, k)
            page = HERE / f'{name}-{k}.html'
            page.write_text(f"<!doctype html><meta charset=utf-8><style>@font-face{{font-family:A;src:url('{font}');font-weight:100 900;font-stretch:62% 125%}}"
                            f"body{{margin:0;width:{W}px;height:{H}px;overflow:hidden;background:{bg};font-family:A;position:relative}}</style><body>{body}")
            subprocess.run([chrome(), '--headless', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
                            '--virtual-time-budget=2000', f'--window-size={W},{H}', f'--screenshot={OUT}/{name}-{k}.png', page.as_uri()],
                           check=True, capture_output=True)
            page.unlink()
            if name == 'd-live':
                (OUT / f'cover-{k}.png').write_bytes((OUT / f'{name}-{k}.png').read_bytes())
            print(name, k)

if __name__ == '__main__':
    main()
