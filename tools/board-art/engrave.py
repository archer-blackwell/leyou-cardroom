"""Make the registered, transparent engraving and interaction plates for all board games.

The 15x15 and 9x10 boards and the 121-hole star share a 7/8-width field.
The supplied type subset is Noto Serif SC, distributed under client/ui-licenses/NotoSerifSC.txt.
"""
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'client/print'
SIZE = 768
SS = 2
FONT = str(HERE / 'inscription.ttf')
atlas = Image.new('RGBA', (1544, 1544))
frames = {}


def insert(key, image, x, y):
    atlas.paste(image, (x, y))
    frames[key] = [x, y, *image.size]


def layout(game):
    width, height = {'gomoku': (15, 15), 'xiangqi': (9, 10), 'checkers': (17, 17)}[game]
    star = game == 'checkers'
    step = SIZE * .875 / (8 * math.sqrt(3) if star else max(width, height) - 1)
    pts = {}
    for row in range(height):
        for col in range(width):
            r, q = row - (height - 1) / 2, col - (width - 1) / 2
            if star and sum(abs(c) <= 4 for c in [q, r, -q - r]) < 2:
                continue
            x, y = (q + r / 2, r * math.sqrt(3) / 2) if star else (q, r)
            pts[col, row] = ((SIZE / 2 + x * step) * SS, (SIZE / 2 + y * step) * SS)
    return pts, step * SS


def gold_letter(text, size, silver=False):
    # Directional bevel follows the outline of the actual stroke, including interior counters.
    scale = 2
    edge = size * scale
    mask = Image.new('L', (edge, edge))
    paint = ImageDraw.Draw(mask)
    ft = ImageFont.truetype(FONT, round(edge * .85))
    x, y, r, b = paint.textbbox((0, 0), text, font=ft)
    paint.text(((edge - x - r) / 2, (edge - y - b) / 2), text, font=ft, fill=255)
    a = np.asarray(mask.filter(ImageFilter.GaussianBlur(1.4)), dtype=float) / 255
    dy, dx = np.gradient(a)
    relief = np.clip((dx * .6 + dy) * 2.8, -.65, .8)
    base = np.array([237, 240, 223] if silver else [255, 211, 116])[None, None, :]
    gleam = np.cos(np.arange(edge) / edge * 5.8)[:, None, None] * 4
    rgb = np.clip(base + 110 * relief[:, :, None] + gleam, 0, 255).astype('uint8')
    body = Image.fromarray(np.dstack((rgb, np.asarray(mask))))
    shadow = Image.new('RGBA', mask.size)
    shadow.paste((36, 21, 14, 220), (1, 3, edge + 1, edge + 3), mask.filter(ImageFilter.GaussianBlur(2.1)))
    shadow.alpha_composite(body)
    return shadow.resize((size, size), Image.Resampling.LANCZOS)


def ruling(game):
    dim = SIZE * SS
    img = Image.new('RGBA', (dim, dim))
    d = ImageDraw.Draw(img)
    pts, step = layout(game)
    edges = []
    for (x, y), start in pts.items():
        for dx, dy in ([(1, 0), (0, 1), (-1, 1)] if game == 'checkers' else [(1, 0), (0, 1)]):
            if game == 'xiangqi' and dy and y == 4 and x not in [0, 8]:
                continue
            if (x + dx, y + dy) in pts:
                edges.append((start, pts[x + dx, y + dy]))
    if game == 'xiangqi':
        for row in (0, 7):
            for a, b in ((3, 5), (5, 3)):
                edges.append((pts[a, row], pts[b, row + 2]))
        # L-shaped registration marks flank the cannon and pawn stations.
        for y in (2, 3, 6, 7):
            for x in ((1, 7) if y in (2, 7) else (0, 2, 4, 6, 8)):
                cx, cy = pts[x, y]
                for sx in (-1, 1):
                    if x + sx not in range(9):
                        continue
                    for sy in (-1, 1):
                        a, b = step * .07, step * .18
                        corner = (cx + sx * a, cy + sy * a)
                        edges += [(corner, (cx + sx * b, cy + sy * a)), (corner, (cx + sx * a, cy + sy * b))]
    # Warm dark incisions, lit along the lower edge only.
    for shift, width, color in [(1.1, 2.7, (254, 231, 180, 133)), (-.4, 2.1, (55, 38, 27, 202)),
                                  (0, .85, (73, 47, 30, 224))]:
        for a, b in edges:
            d.line([(a[0], a[1] + shift * SS), (b[0], b[1] + shift * SS)], fill=color, width=round(width * SS))
    if game == 'gomoku':
        for x in (3, 7, 11):
            for y in (3, 7, 11):
                cx, cy = pts[x, y]
                r = step * .095
                d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(64, 40, 24, 240))
    if game == 'checkers':
        assert len(pts) == 121
        r = step * .145
        for cx, cy in pts.values():
            box = (cx - r, cy - r, cx + r, cy + r)
            d.ellipse(box, fill=(47, 33, 26, 164), outline=(64, 49, 32, 196), width=SS)
            d.arc(box, 15, 162, fill=(255, 238, 196, 206), width=SS * 2)
    if game == 'xiangqi':
        ft = ImageFont.truetype(FONT, round(step * .59))
        mask = Image.new('L', (dim, dim))
        pen = ImageDraw.Draw(mask)
        for part, offset in [('楚河', -.22), ('漢界', .22)]:
            for i, char in enumerate(part):
                pen.text((dim * (.5 + offset) + (i - .5) * step * .77, dim * .50), char, font=ft, anchor='mm', fill=255)
        mist = mask.filter(ImageFilter.GaussianBlur(SS * 2.2))
        img.paste((74, 47, 37, 106), (0, 0), mist)
        img.paste((62, 37, 24, 237), (0, 0), mask)
    return img.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def fx(key):
    n = 160
    y, x = np.mgrid[:n, :n] / ((n - 1) / 2) - 1
    r = np.hypot(x, y)
    angle = np.arctan2(y, x)
    if key == 'shadow':
        alpha = np.exp(-((x / .54) ** 2 + ((y - .19) / .43) ** 2) * 1.9) * 190
        rgb = (32, 22, 22)
    elif key == 'socket':
        v = np.clip(.42 - y * .55, 0, 1)
        alpha = 115 * np.exp(-(r / .75) ** 10) + 110 * np.exp(-((r - .71) / .09) ** 2)
        rgb = np.stack((184 - v * 143, 206 - v * 129, 173 - v * 102), axis=-1)
    elif key == 'ripple':
        alpha = 155 * np.exp(-((r - .57) / .055) ** 2) + 48 * np.exp(-((r - .86) / .04) ** 2)
        rgb = (206, 239, 209)
    elif key == 'reflection':
        alpha = (36 + 135 * (.5 + .5 * np.cos(angle + 1.95)) ** 4) * np.exp(-((r - .72) / .12) ** 2)
        rgb = (246, 218, 142)
    elif key == 'last':
        alpha = 165 * np.exp(-((r - .76) / .047) ** 2) * np.maximum(0, np.cos(angle * 4 + .5)) ** 2
        rgb = (235, 211, 156)
    else:  # Brief highlight travels over the interior of the two sides' glass marbles.
        alpha = 173 * np.exp(-x ** 2 / .004 - y ** 2 / .13) + 144 * np.exp(-y ** 2 / .004 - x ** 2 / .18)
        rgb = (252, 245, 213)
    color = np.broadcast_to(np.asarray(rgb), (n, n, 3))
    rgba = np.dstack((color, np.clip(alpha, 0, 255))).astype('uint8')
    return Image.fromarray(rgba)


for i, game in enumerate(['gomoku', 'xiangqi', 'checkers']):
    insert('grid-' + game, ruling(game), 2 + (i % 2) * 772, 2 + (i // 2) * 772)
for j, metal in enumerate(['gold', 'silver']):
    for side, chars in enumerate(['帥仕相馬車炮兵', '將士象馬車砲卒']):
        for i, char in enumerate(chars):
            k = 7 * (2 * j + side) + i
            insert(f'glyph-{metal}-{side}-{i+1}', gold_letter(char, 108, j == 1),
                   774 + (k % 6) * 112, 774 + (k // 6) * 112)
for i, key in enumerate(['socket', 'ripple', 'reflection', 'shadow', 'last', 'star']):
    insert('fx-' + key, fx(key).resize((116, 116), Image.Resampling.LANCZOS),
           774 + i * 122, 1342)
atlas.quantize(colors=244, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(OUT / 'board-etch.png', optimize=True)
(OUT / 'board-etch.json').write_text(json.dumps({'frames': frames}, indent=1), encoding='utf8')
