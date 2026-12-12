"""Build the offline operations palette from the same transparent sprites as the game."""
from pathlib import Path
import json
from PIL import Image, ImageOps

root = Path(__file__).resolve().parents[1]
prints = root / 'client/print'
manifests = root / 'client/assets/resources/tea'
frames = {}
def load(sheet, cuts):
    with Image.open(prints / sheet) as texture:
        for key, (x, y, w, h) in cuts.items():
            frames[key] = texture.crop((x, y, x+w, y+h)).convert('RGBA')

for sheet in json.loads((manifests / 'material-atlas.json').read_text('utf8'))['sheets']:
    load(sheet['file'], sheet['frames'])
cards = json.loads((manifests / 'playing-pieces.json').read_text('utf8'))
load('card-impressions.png', cards['impressions'])
load('card-materials.png', cards['materials'])
size = (180, 112)
def crop(name, zoom=1, center=(.5, .5)):
    image = frames[name]
    w, h = image.size
    area = (int(w*(1-zoom)*center[0]), int(h*(1-zoom)*center[1]))
    box = image.crop((*area, area[0]+int(w*zoom), area[1]+int(h*zoom)))
    return ImageOps.fit(box, size, method=Image.Resampling.LANCZOS).convert('RGBA')

def place(parent, sprite, cx, cy, width, height):
    img = ImageOps.contain(sprite, (width, height), Image.Resampling.LANCZOS)
    parent.alpha_composite(img, (cx-img.width//2, cy-img.height//2))

def pair(a, b, gold=None):
    im = crop('panel-hongmu', .62)
    for i, name in enumerate((a,b)):
        obj = frames['carver-'+name].copy()
        if gold is not None:
            glyph = 'glyph-'+(('gold','silver') if gold else ('silver','gold'))[i]+'-'+str(i)+'-1'
            place(obj, frames[glyph], obj.width//2, obj.height//2, int(obj.width*.59), int(obj.height*.59))
        place(im, obj, 51+i*75, 55, 92, 92)
    return im

def card(stock, face=None):
    obj = frames[stock].copy()
    if face: obj.alpha_composite(frames[face].resize(obj.size, Image.Resampling.LANCZOS))
    im = crop('table-tea', .40)
    place(im, obj, 90, 55, 126, 109)
    return im

samples = [crop('table-tea',.58),crop('table-ink',.58),
           crop('panel-hongmu',.82),crop('panel-walnut',.82),crop('panel-marble',.82),
           pair('obsidian','whitejade'),pair('whitejade','obsidian'),
           pair('agate','inkjade'),pair('agate-satin','inkjade-satin'),
           pair('agate','inkjade',True),pair('agate','inkjade',False),
           pair('amber','peacock'),pair('amethyst','aqua'),
           card('stock-paper','7♦'),card('stock-silk-paper','7♦'),
           card('stock-ivory','中'),card('stock-celadon','中'),
           card('back-brocade'),card('back-velvet')]
for key in ('finish-jade','finish-gold'):
    im = crop('table-ink',.48)
    place(im, frames[key], 90, 56, 167, 103)
    samples.append(im)
atlas = Image.new('RGB', (size[0]*3, size[1]*7), '#eae0c7')
for index, sprite in enumerate(samples):
    atlas.paste(sprite, (size[0]*(index%3), size[1]*(index//3)), sprite)
atlas.save(root / 'server/admin-material-samples.webp', quality=90, method=6)
