"""Bake the tea-room deck for Cocos. Run with Python, Pillow and resvg-py."""
from io import BytesIO
from pathlib import Path
import json
import random
import sys

from PIL import Image, ImageDraw, ImageFilter
from resvg_py import svg_to_bytes

ART = Path(__file__).resolve().parent
ROOT = ART.parents[1]
sys.path.insert(0, str(ART.parent))
from pack_card_atlas import paste_with_gutter

W, H = 155, 217
SCALE = 2
SIZE = (W*SCALE, H*SCALE)
RANKS = ['A', *map(str, range(2, 11)), 'J', 'Q', 'K']
SUITS = ('spade', 'heart', 'club', 'diamond')
BLACK, RED = '#000000', '#E60012'
GLYPHS = json.loads((ART / 'indices.json').read_text(encoding='utf8'))
SERIF = json.loads((ART / 'joker-lettering.json').read_text(encoding='utf8'))
LANCZOS = Image.Resampling.LANCZOS

# Outlines use the same 100-unit em for corner and table pips.
PIPS = {
    'spade': 'M50 2C40 18 6 38 6 58C6 78 32 89 47 68C45 81 39 92 32 98H68C61 92 55 81 53 68C68 89 94 78 94 58C94 38 60 18 50 2Z',
    'heart': 'M50 96C43 85 3 59 3 31C3 4 36-4 50 20C64-4 97 4 97 31C97 59 57 85 50 96Z',
    'club': 'M50 2C31 2 23 20 32 36C12 29 1 44 3 58C5 79 31 84 47 66C46 80 40 91 33 98H67C60 91 54 80 53 66C69 84 95 79 97 58C99 44 88 29 68 36C77 20 69 2 50 2Z',
    'diamond': 'M50 1L94 50L50 99L6 50Z',
}


def glyph(char, x, y, width, height, color, font=GLYPHS):
    outline = font[char]
    view = ' '.join(str(n) for n in outline['view'])
    return (f'<svg x="{x}" y="{y}" width="{width}" height="{height}" '
            f'viewBox="{view}" preserveAspectRatio="none"><path fill="{color}" d="{outline["path"]}"/></svg>')


def pip(suit, x, y, size, color, down=False):
    return (f'<g transform="translate({x} {y}) rotate({180 if down else 0}) scale({size / 100}) '
            f'translate(-50 -50)"><path d="{PIPS[suit]}" fill="{color}"/></g>')


def corner(rank, suit, color):
    y, height = 7, 32
    if rank == '10':
        number = glyph('1', 5.5, y, 8.4, height, color) + glyph('0', 15.6, y, 18.5, height, color)
        center = 20
    else:
        width = {'A': 25, 'J': 20, 'Q': 25, 'K': 24}.get(rank, 22)
        center = 6 + width/2
        number = glyph(rank, 6, y, width, height, color)
    return number + pip(suit, center, 49, 18, color)


# Tight outline bounds in the original 100-unit design grid. All numerical
# cards print the four suits to the same 24 by 26 pixel die, at every rank.
PIP_BOUNDS = {'spade': (6, 2, 94, 98), 'heart': (3, 5.72, 97, 96),
              'club': (2.77, 2, 97.23, 98), 'diamond': (6, 1, 94, 99)}

def table_pip(suit, x, y, ink):
    l, t, r, b = PIP_BOUNDS[suit]
    angle = 180 if y > H/2 else 0
    return (f'<g transform="translate({x} {y}) rotate({angle}) scale({24/(r-l)} {26/(b-t)}) '
            f'translate({-(r+l)/2} {-(b+t)/2})"><path d="{PIPS[suit]}" fill="{ink}"/></g>')


def mirror_corner(mark):
    return mark + f'<g transform="rotate(180 {W/2} {H/2})">{mark}</g>'


def stations(rank):
    # Locations are defined on the card, independent of glyph and suit. Seven
    # and ten follow the project's upper-centre pair; eight is conventional.
    left, center, right = 44.5, W/2, W-44.5
    top, middle, bottom = 42.5, H/2, H-42.5
    two = (top,bottom)
    three = (top,middle,bottom)
    four = (top,86.5,130.5,bottom)
    upper_pair = (59,92)
    lanes = {
        2: ((),two,()),                  3: ((),three,()),
        4: (two,(),two),                 5: (two,(middle,),two),
        6: (three,(),three),             7: (three,upper_pair,two),
        8: (three,(75.5,141.5),three),   9: (four,(middle,),four),
        10: (four,upper_pair,four),
    }
    return [(x,y) for x,ys in zip((left,center,right),lanes[rank]) for y in ys]


def joker_index(color):
    widths = {'J': 14, 'O': 16, 'K': 16, 'E': 15, 'R': 16}
    edge = ''.join(glyph(c, 16-widths[c]/2, 12+i*19, widths[c], 17, color, SERIF)
                   for i,c in enumerate('JOKER'))
    return (mirror_corner(edge)
            +glyph('Poker',60,7,35,10,color,SERIF)
            +glyph('PLAYING CARDS',42,198,71,7.5,color,SERIF))


def print_layer(markup):
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{markup}</svg>'
    raw = svg_to_bytes(svg_string=svg, zoom=4, skip_system_fonts=True)
    return Image.open(BytesIO(raw)).convert('RGBA').resize(SIZE,LANCZOS)


def paper():
    # Sparse pin-sized fibres are printed into the stock; one shared sheet also
    # prevents noise crawling between individual cards when a hand is sorted.
    sw,sh=SIZE
    mask=Image.new('L',(sw*2,sh*2))
    unit=SCALE*2
    ImageDraw.Draw(mask).rounded_rectangle((2*unit,unit,(W-3)*unit,(H-5)*unit),radius=9*unit,fill=255)
    mask=mask.resize(SIZE,LANCZOS)
    shade=Image.new('L',SIZE);shade.paste(mask,(0,2*SCALE))
    shade=shade.filter(ImageFilter.GaussianBlur(1.7*SCALE))
    card=Image.new('RGBA',SIZE,(39,35,25));card.putalpha(shade.point(lambda v:round(v*.52)))
    paper=Image.new('RGBA',SIZE,'#F8F4E6');p=ImageDraw.Draw(paper)
    rng=random.Random(154)
    for _ in range(1550*SCALE):
        x,y=rng.randrange(sw),rng.randrange(sh)
        color=rng.choice(('#F6F1E4','#FAF6EB','#F4EFDF'))
        p.line((x,y,x+rng.randrange(1,3*SCALE),y),fill=color)
    paper.putalpha(mask);card.alpha_composite(paper)
    return card


def court_portraits():
    source=Image.open(ART/'court-busts.png').convert('RGBA')
    result=[]
    for i in range(3):
        bust=source.crop((240*i,0,240*(i+1),256))
        bust=bust.crop(bust.getchannel('A').getbbox())
        bust.thumbnail((89*SCALE,88*SCALE),LANCZOS)
        upper=Image.new('RGBA',(SIZE[0],SIZE[1]//2))
        upper.alpha_composite(bust,((upper.width-bust.width)//2,upper.height-bust.height))
        both=Image.new('RGBA',SIZE)
        both.alpha_composite(upper)
        both.alpha_composite(upper.transpose(Image.Transpose.ROTATE_180),(0,upper.height))
        result.append(both)
    return result


def joker_figure(i):
    figures=Image.open(ART/'joker-figures.png').convert('RGBA')
    width=figures.width//2
    figure=figures.crop((i*width,0,(i+1)*width,figures.height))
    figure=figure.crop(figure.getchannel('A').getbbox())
    figure.thumbnail((109*SCALE,172*SCALE),LANCZOS)
    return figure


def render(*, ink_only=False):
    master=Image.new('RGBA',(W*13,H*5))
    cw,ch=SIZE
    cols,rows=9,6
    hd=Image.new('RGBA',(cols*(cw+2),rows*(ch+2)))
    frames={}
    stock=Image.new("RGBA",SIZE) if ink_only else paper()
    portraits=court_portraits()

    def store(card, key, row, col):
        master.paste(card.resize((W,H),LANCZOS),(col*W,row*H))
        slot=len(frames)
        x=(slot%cols)*(cw+2)+1
        y=(slot//cols)*(ch+2)+1
        paste_with_gutter(hd,card,x,y)
        frames[key]=[x,y,cw,ch]

    for row,suit in enumerate(SUITS):
        ink=RED if suit in ('heart','diamond') else BLACK
        for col,rank in enumerate(RANKS):
            card=stock.copy();center=''
            if rank == 'A':
                center=pip(suit,W/2,H/2,91,ink)
            elif rank in ('J','Q','K'):
                card.alpha_composite(portraits[col-10])
            else:
                points=stations(int(rank))
                assert len(set(points))==int(rank)
                center=''.join(table_pip(suit,x,y,ink) for x,y in points)
            index=corner(rank,suit,ink)
            if ink_only and rank=='10':
                # Clear one print unit between the wide zero and the upper-left table pip after embossing.
                index=f'<g transform="translate(-1.2 0)">{index}</g>'
            card.alpha_composite(print_layer(center+mirror_corner(index)))
            store(card,rank+'♠♥♣♦'[row],row,col)
    for i,ink in enumerate((BLACK,RED)):
        card=stock.copy()
        figure=joker_figure(i)
        card.alpha_composite(figure,((cw-figure.width)//2,(ch-figure.height)//2))
        card.alpha_composite(print_layer(joker_index(ink)))
        store(card,('小王','大王')[i],4,i)
    if ink_only:
        return hd,frames
    master.paste(Image.open(ART/'backs.png').convert('RGBA'),(2*W,4*H))
    master.save(ROOT/'client/print/poker.png',optimize=True)
    dest=ROOT/'docs/设计稿'
    hd.save(dest/'扑克高清图集.png',optimize=True)
    spec=dict(image='扑克高清图集.png',width=hd.width,height=hd.height,frames=frames)
    (dest/'扑克高清图集.json').write_text(json.dumps(spec,ensure_ascii=False,indent=1)+'\n',encoding='utf8')


if __name__ == '__main__':
    render()
