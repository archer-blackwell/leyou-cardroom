"""Verify delivered pixels against the print specification, independently of the renderer."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
RANKS = ['A', *map(str, range(2, 11)), 'J', 'Q', 'K']
SUITS = '♠♥♣♦'
KEYS = [rank + suit for suit in SUITS for rank in RANKS] + ['小王', '大王']
W, H = 155, 217
GREEN = '#405749'

# A table of expected pixel centres. No coordinates are imported from the art.
TOP, MID, BOTTOM = 42.5, 108.5, 174.5
ENDS = (TOP, BOTTOM)
THREE = (TOP, MID, BOTTOM)
FOUR = (TOP, 86.5, 130.5, BOTTOM)
LANES = {
    '2': ((), ENDS, ()), '3': ((), THREE, ()),
    '4': (ENDS, (), ENDS), '5': (ENDS, (MID,), ENDS),
    '6': (THREE, (), THREE), '7': (THREE, (59, 92), ENDS),
    '8': (THREE, (75.5, 141.5), THREE),
    '9': (FOUR, (MID,), FOUR), '10': (FOUR, (59, 92), FOUR),
}


def open_atlas(manifest, images):
    spec = json.loads(manifest.read_text('utf8'))
    atlas = Image.open(images / spec['image']).convert('RGBA')
    assert atlas.size == (spec['width'], spec['height']), manifest
    for name, expected in spec.get('hashes', {}).items():
        assert sha256((images / name).read_bytes()).hexdigest() == expected, name
    return spec['frames'], atlas


def cut(atlas, rect, expected):
    x, y, w, h = rect
    assert (w, h) == expected and x >= 1 and y >= 1
    assert x + w < atlas.width and y + h < atlas.height, rect
    return atlas.crop((x, y, x + w, y + h))


def ink_mask(card):
    pixels = card.load()
    return {(x, y) for y in range(5,H-6) for x in range(4,W-4)
            if pixels[x, y][3] >= 230 and pixels[x, y][1] < 148}


def components(mask):
    todo = set(mask)
    while todo:
        start = todo.pop()
        group, stack = [start], [start]
        while stack:
            x, y = stack.pop()
            for pt in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
                if pt in todo:
                    todo.remove(pt)
                    stack.append(pt)
                    group.append(pt)
        if len(group) >= 30:
            yield group


def bounds(points):
    xs, ys = zip(*points)
    return min(xs), min(ys), max(xs)+1, max(ys)+1


def mirror(points):
    return {(W-1-x,H-1-y) for x,y in points}


def check_corner(card, key, mask):
    # The nearest centre pip grazes the ten's bounding rectangle; isolate
    # whole connected components that belong to the printed corner.
    def index(points):
        return set().union(*(set(group) for group in components(points)
                             if bounds(group)[2] <= 35 and bounds(group)[3] <= 60))
    top, opposite = index(mask), index(mirror(mask))
    assert top and len(top & opposite)/len(top | opposite) > .97, (key,'rotated index')
    upper = [(x,y) for x,y in top if y < 40]
    lower = [(x,y) for x,y in top if y >= 40]
    l, t, r, b = bounds(upper)
    assert 30 <= b-t <= 33 and 23 <= r <= 35, (key,'rank bounds',l,t,r,b)
    lower_y = bounds(lower)[1]
    assert 0 <= lower_y-b <= 4, (key,'gap',lower_y-b)
    color = (230,0,18,255) if key[-1] in '♥♦' else (0,0,0,255)
    assert Counter(card.getpixel(pt) for pt in top).most_common(1)[0][0] == color, key


def centre_pieces(mask):
    for group in components(mask):
        l,t,r,b = bounds(group)
        if 32 <= (l+r)/2 <= W-32:
            yield group, (l,t,r,b)


def check_numeric(key, mask):
    rank = key[:-1]
    expected = [(x,y) for x,ys in zip((44.5,77.5,110.5),LANES[rank]) for y in ys]
    for group, (l,t,r,b) in centre_pieces(mask):
        assert 23 <= r-l <= 25 and 24 <= b-t <= 27, (key,'pip extent',l,t,r,b)
        px,py = (l+r)/2,(t+b)/2
        matches = [pt for pt in expected if abs(pt[0]-px) <= 1 and abs(pt[1]-py) <= 1]
        assert len(matches) == 1, (key,'misplaced pip',px,py)
        expected.remove(matches[0])
    assert not expected, (key,'missing pips',expected)


def check_ace(card, key, mask):
    parts = list(centre_pieces(mask))
    assert len(parts) == 1, (key,'single pip')
    body, (l,t,r,b) = parts[0]
    assert r-l > 75 and b-t > 76 and abs((l+r)/2-W/2) < 1.5 and abs((t+b)/2-H/2) < 2
    # Per-row interior of each continuous stroke should contain only that ink.
    body = set(body)
    rgb = (230,0,18) if key[-1] in '♥♦' else (0,0,0)
    core = [(x,y) for x,y in body if all((x+dx,y+dy) in body for dx in range(-2,3) for dy in range(-2,3))]
    assert all(max(abs(a-b) for a,b in zip(card.getpixel(pt)[:3],rgb)) < 12 for pt in core), key
    # Enclosed cream linework would be disconnected from the surrounding paper.
    blank = {(x,y) for y in range(t-1,b+1) for x in range(l-1,r+1)} - body
    assert len(list(components(blank))) == 1, (key,'decoration in ace')


def check_joker(card, key, mask):
    top = {(x,y) for x,y in mask if x <= 25 and y <= 107}
    opposite = {(x,y) for x,y in mirror(mask) if x <= 25 and y <= 107}
    assert len(top & opposite)/len(top | opposite) > .97, (key,'mirrored JOKER')
    lines = {y for _,y in top}
    starts = sorted(y for y in lines if y-1 not in lines)
    ends = sorted(y for y in lines if y+1 not in lines)
    assert starts == [12,31,50,69,88] and all(b-a >= 15 for a,b in zip(starts,ends)), (key,starts,ends)
    rgb = (230,0,18) if key == '大王' else (0,0,0)
    assert sum(max(abs(a-b) for a,b in zip(card.getpixel(pt)[:3],rgb)) <= 12 for pt in top) > len(top)/3
    for l,t,r,b in ((58,6,97,19),(40,196,115,208)):
        assert sum(l <= x < r and t <= y < b for x,y in mask) > 45, (key,'edge title')
    centre = card.crop((28,22,127,194))
    pixels = list(centre.getdata())
    red = sum(r > 125 and r > 1.5*g and r > 1.6*b for r,g,b,a in pixels)
    assert red > 1000 if key == '大王' else red < 5, (key,red)
    dark = [(x,y) for x,y in mask if 28 <= x < 127 and 22 <= y < 194]
    _,t,_,b = bounds(dark)
    assert b-t > 150 and len(dark) > 1300, (key,'figure',t,b)


def verify():
    art = ROOT / 'client/print'
    hd_dir = ROOT / 'docs/设计稿'
    hmap, hd = open_atlas(hd_dir/'扑克高清图集.json', hd_dir)
    rmap, live = open_atlas(ROOT/'client/assets/resources/tea/playing-pieces.json', art)
    assert set(hmap) == set(KEYS) and len(rmap) == 95
    frames = {}
    master = Image.open(art/'poker.png').convert('RGBA')
    for i,key in enumerate(KEYS):
        hcard = cut(hd,hmap[key],(2*W,2*H))
        card = cut(live,rmap[key],(W,H))
        row,col = divmod(i,13)
        direct = master.crop((W*col,H*row,W*(col+1),H*(row+1)))
        assert card.tobytes() == direct.tobytes() == hcard.resize((W,H),Image.Resampling.LANCZOS).tobytes(), key
        mask = ink_mask(card)
        if key.endswith('王'):
            check_joker(card,key,mask)
        else:
            check_corner(card,key,mask)
            if key[:-1] in LANES:
                check_numeric(key,mask)
            elif key.startswith('A'):
                check_ace(card,key,mask)
            else:
                central = {(x,y) for x,y in mask if 38 <= x < W-38 and 22 <= y < H-22}
                assert len(central & mirror(central))/len(central) > .985, (key,'court symmetry')
        frames[key] = card
    return frames


def proof(frames):
    dest = ROOT / 'docs/验收'
    for keys,cols,filename in ((KEYS,9,'扑克整副牌面.webp'),
                               (['A♥','3♠','7♦','8♣','10♥','小王','大王'],7,'扑克终审-七八与双王.png')):
        gap = 7
        rows = (len(keys)+cols-1)//cols
        img = Image.new('RGB',(cols*(W+gap)+gap,rows*(H+gap)+gap),GREEN)
        for i,key in enumerate(keys):
            frame = frames[key]
            img.paste(frame,(gap+(i%cols)*(W+gap),gap+(i//cols)*(H+gap)),frame)
        img.save(dest/filename, **({'lossless':True,'method':6} if filename.endswith('webp') else {}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--proof',action='store_true',help='write visual proofs from verified client crops')
    args = parser.parse_args()
    frames = verify()
    if args.proof:
        proof(frames)
    print('PASS: 54 HD and client faces, all 36 pip layouts, 4 plain aces, 12 mirrored courts, 2 upright Jokers, atlas hashes.')

