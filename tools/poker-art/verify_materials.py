"""Check the shipped stock + impression, independently of the authoring recipe."""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from verify import KEYS, LANES, check_numeric, check_ace, ink_mask, components

ROOT=Path(__file__).resolve().parents[2]
spec=json.loads((ROOT/'client/assets/resources/tea/playing-pieces.json').read_text('utf8'))


def page(name, size):
    sheet=Image.open(ROOT/'client/print'/name).convert('RGBA')
    assert sheet.size==tuple(size)
    return sheet


def sprite(atlas, rect):
    x,y,w,h=rect
    assert x>0 and y>0 and x+w<atlas.width and y+h<atlas.height
    return atlas.crop((x,y,x+w,y+h))


def count_motifs(im):
    a=np.array(im,dtype=int)
    rgb=a[:,:,:3]
    pigment=((rgb.max(axis=2)-rgb.min(axis=2)>43)&(rgb.min(axis=2)<125)&(a[:,:,3]>=160))
    edges=Image.fromarray(np.uint8(pigment)*255).copy()
    ImageDraw.floodfill(edges,(0,0),127)
    y,x=np.where(np.asarray(edges)!=127)
    return sum(len(group)>80 for group in components(set(zip(x,y))))


def verify():
    art=page('card-materials.png',spec['materialSize'])
    inks=page('card-impressions.png',spec['impressionSize'])
    expected=set(spec['frames'])-{'牌背','竹背'}
    assert set(spec['impressions'])==expected
    assert max(*art.size,*inks.size)<=2048
    inks_by_name={key:sprite(inks,cut) for key,cut in spec['impressions'].items()}
    for key,piece in inks_by_name.items():
        alpha=piece.getchannel('A')
        assert alpha.getbbox() and alpha.getpixel((0,0))==0 and alpha.getextrema()==(0,255),key
    for stock in ['paper','silk-paper','ivory','celadon']:
        base=sprite(art,spec['materials']['stock-'+stock])
        assert base.getchannel('A').getpixel((0,0))==0
        if stock not in ('paper','silk-paper'):
            continue
        for key in KEYS:
            card=base.copy()
            card.alpha_composite(inks_by_name[key])
            card=card.resize((155,217), Image.Resampling.LANCZOS)
            mask=ink_mask(card)
            if key[:-1] in LANES:
                check_numeric(key,mask)
            if key.startswith('A'):
                check_ace(card,key,mask)
            if key.endswith('王'):
                continue
            for x,y in [(18,22),(155-18,217-22)]:
                count=sum((x+dx,y+dy) in mask for dx in range(-13,14) for dy in range(-14,15))
                assert count>90,(key,'missing index')
    for n,face in enumerate('一二三四五六七八九',1):
        assert count_motifs(inks_by_name[face+'筒'])==n,(face,'筒')
        if n>1:
            assert count_motifs(inks_by_name[face+'条'])==n,(face,'条')
    print('PASS 54 poker fronts, both paper finishes, 39 entire tile impressions, two jade bodies, dot and bamboo counts.')


if __name__=='__main__':
    verify()
