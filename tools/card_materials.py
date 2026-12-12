"""Offline separations for the physical playing pieces. Nothing here runs on a player's device."""
from io import BytesIO
import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from resvg_py import svg_to_bytes

ART = Path(__file__).resolve().parent / 'poker-art'
ROOT = ART.parents[1]
sys.path.insert(0, str(ART))
from render import render

SAMPLE = Image.Resampling.LANCZOS
PAPER = (180, 252)
JADE = (152, 209)
SVG = '{http://www.w3.org/2000/svg}'


def raster(source, size):
    png = svg_to_bytes(svg_string=source, zoom=2, skip_system_fonts=True)
    return Image.open(BytesIO(png)).convert('RGBA').resize(size, SAMPLE)


def incise(ink, tile):
    """Use the full separation as a shallow printing die; preserve its solid ink."""
    a = np.asarray(ink).copy()
    alpha = a[:, :, 3].astype(float)/255
    dy, dx = np.gradient(alpha)
    bevel = np.clip(dx + dy, -1, 1)
    offset = bevel * (48 if tile else 18)
    a[:, :, :3] = np.clip(a[:, :, :3].astype(float) - offset[:, :, None], 0, 255)
    lip = Image.new('RGBA', ink.size, (255, 253, 228) if tile else (212, 180, 113))
    lip.putalpha(Image.fromarray(np.uint8(np.maximum(-bevel, 0)*(200 if tile else 132))))
    plate = Image.new('RGBA', ink.size)
    plate.alpha_composite(lip, (1, 1))
    plate.alpha_composite(Image.fromarray(a))
    return plate


def tile_separations():
    raw = (ROOT/'docs/设计稿/麻将完整切图.svg').read_text('utf8')
    root = ET.fromstring(raw)
    # The artist's master includes a body per tile. Strip only those impressions.
    for group in root.findall(SVG+'g'):
        for item in group.findall(SVG+'use'):
            if item.get('href') == '#cast-body':
                group.remove(item)
    traditional = json.loads((ART/'traditional-ink.json').read_text('utf8'))
    # Map the new outlined glyph into the original optical box, keeping the composition.
    glyphs = {g.get('id'): g for g in root.find(SVG+'defs')}
    for before, after in zip('东发贰陆兰', '東發貳陸蘭'):
        group = glyphs['glyph-'+format(ord(before),'x')]
        data = traditional[after]
        left, top, right, bottom = data['bounds']
        for parent in root.findall(SVG+'g'):
            for use in parent.findall(SVG+'use'):
                if use.get('href') != '#'+group.get('id'):
                    continue
                box = (78,57) if before in '贰陆' else ((33,28) if before=='兰' else (86,103))
                scale = min(box[0]/(right-left),box[1]/(bottom-top))
                pos = use.get('transform').split(' scale(')[0]
                use.set('transform',f'{pos} scale({scale} {-scale}) translate({-(left+right)/2} {-(top+bottom)/2})')
        group.find(SVG+'path').set('d', data['d'])
    ET.register_namespace('', SVG[1:-1])
    return raster(ET.tostring(root,encoding='unicode'), (9*JADE[0],5*JADE[1]))


def stocks():
    p = (ART/'card-stock.svg').read_text('utf8')
    j = (ART/'tile-stock.svg').read_text('utf8')
    light = j.replace('#fffbea','#e7f3dc').replace('#f5efda','#d6e6d3').replace('#e9dfc5','#a9c8b3').replace('#c6c4a3','#85ad97').replace('#f1deb2','#c5d5b8').replace('#a78a65','#658d79').replace('#f4dea9','#a7cfc4')
    result = {}
    for key, size, svg in [('paper',PAPER,p),('silk-paper',PAPER,p.replace('#f7efda','#e9e7d4').replace('#f4ecd7','#e6e5d0')),('ivory',JADE,j),('celadon',JADE,light)]:
        body=np.array(raster(svg,size));y,x=np.mgrid[:size[1],:size[0]]
        rnd=np.random.default_rng(540)
        if size==PAPER:
            fibres=rnd.normal(0,.83,(size[1],size[0]))+(.54 if key=='paper' else 1.4)*np.cos((x+y*.14)*3.1)
        else:
            fibres=1.65*np.sin(y*.039+x*.024+.6*np.sin(x*.09))+2*np.cos(y*.025-x*.038)+rnd.normal(0,.38,x.shape)
        body[:,:,:3]=np.uint8(np.clip(body[:,:,:3]+fibres[:,:,None],0,255))
        result['stock-'+key]=Image.fromarray(body)
    return result


def cloth(image, velvet):
    a=np.array(image.convert('RGBA').resize(PAPER,SAMPLE));y,x=np.mgrid[:PAPER[1],:PAPER[0]]
    weave=.6*np.cos(x*2.72)+.8*np.sin(y*2.25)+.5*np.cos((x+y)*2)
    if velvet:
        # Keep the gold embroidered edge and medallion of the commissioned back.
        # Replace the field with a directional velvet nap and a quiet silk damask.
        u=x/PAPER[0];v=y/PAPER[1];rng=np.random.default_rng(1926)
        gold=(a[:,:,0].astype(float)>.99*a[:,:,1])&(a[:,:,1].astype(float)>a[:,:,2]+26)&(a[:,:,1]>139)
        keep=gold|(((u-.5)/.201)**2+((v-.5)/.141)**2<1)
        shoulder=19*np.exp(-((u*.86+v*.26-.30)/.29)**2)
        petals=(np.cos(u*16*np.pi+np.sin(v*16*np.pi)*.75)+np.cos(v*16*np.pi))*.85
        field=shoulder+petals+1.4*weave+rng.normal(0,1.45,x.shape)-8*(u-.4)**2
        velvet_rgb=np.stack([40+field*.95,53+field,72+field*1.22],axis=2)
        a[:,:,:3]=np.uint8(np.clip(np.where(keep[:,:,None],a[:,:,:3],velvet_rgb),0,255))
    else:
        pile=np.sin(x*.012+y*.025)*3
        a[:,:,:3]=np.uint8(np.clip(a[:,:,:3]+(weave+pile)[:,:,None],0,255))
    return Image.fromarray(a)


def material_layers(masters):
    material=stocks()
    outfits=Image.open(ROOT/'client/print/outfits.png').convert('RGBA')
    material['back-default']=cloth(masters['牌背'],False)
    material['back-brocade']=cloth(outfits.crop((2,163,154,375)),False)
    material['back-velvet']=cloth(outfits.crop((163,163,315,375)),True)
    for name,palette in [('jade',('#d9e7a8','#5d9b78','#243f34')),('gold',('#ffedbd','#d4a155','#876535'))]:
        src=f'''<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><defs><linearGradient id="g" x2=".5" y2="1"><stop stop-color="{palette[0]}"/><stop offset=".5" stop-color="{palette[1]}"/><stop offset="1" stop-color="{palette[2]}"/></linearGradient></defs><path d="M10 81Q12 46 45 34Q62 28 84 10Q80 45 66 60Q45 80 14 80Z" fill="url(#g)"/><path d="M9 87Q24 65 44 52Q65 38 79 19" fill="none" stroke="{palette[0]}" stroke-width="2"/><path d="M22 68Q29 56 35 52M38 59Q53 58 65 48" fill="none" stroke="{palette[0]}" stroke-width="1" opacity=".58"/></svg>'''
        material['finish-'+name]=raster(src,(96,96))
    badge='<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><defs><linearGradient id="t" x2="0" y2="1"><stop stop-color="#fffbee"/><stop offset="1" stop-color="#dcdac8"/></linearGradient></defs><rect x="1.5" y="1.5" width="61" height="29" rx="7" fill="url(#t)" stroke="#aaa286" stroke-width="2"/></svg>'
    material['stock-label']=raster(badge,(64,32))
    for kind,size in [('card',PAPER),('tile',JADE)]:
        w,h=size
        m=Image.new('L',size);d=ImageDraw.Draw(m);d.rounded_rectangle((4,4,w-5,h-5),radius=11,outline=165,width=3)
        light=m.filter(ImageFilter.GaussianBlur(2.2))
        img=Image.new('RGBA',size,(225,208,145));img.putalpha(light)
        material[kind+'-glow']=img
    for kind,color in [('poker',(241,217,161)),('tiles',(199,234,203))]:
        # Two diffused caustics and a narrow engraved lip mark the receiving area.
        w,h=320,120;y,x=np.mgrid[-1:1:complex(h),-1:1:complex(w)]
        rad=np.sqrt((x/.93)**2+(y/.78)**2)
        gain=np.exp(-((rad-.92)/.040)**2)*(.14+.34*(1-x*x))+np.exp(-((rad-.88)/.14)**2)*.18
        glow=Image.new('RGBA',(w,h),color);glow.putalpha(Image.fromarray(np.uint8(np.clip(gain,0,1)*255)))
        material['landing-'+kind]=glow
    return material


def pack_materials(dest, spec, placements, gutter):
    """Pack independent high-resolution stock and complete face ink into two GPU pages."""
    hd, frames=render(ink_only=True)
    tiles=tile_separations()
    face_atlas=Image.new('RGBA',(2002,1903))
    cut={};masters={};order={'poker':0,'tiles':0}
    for key, family, raw, _ in placements():
        i=order[family];order[family]+=1
        width,height=PAPER if family=='poker' else JADE
        columns,top=(11,0) if family=='poker' else (13,1270)
        x,y=1+i%columns*(width+2),top+1+i//columns*(height+2)
        if family=='poker':
            if key in frames:
                px,py,pw,ph=frames[key];piece=hd.crop((px,py,px+pw,py+ph)).resize(PAPER,SAMPLE)
                piece=incise(piece,False)
            else:
                with Image.open(dest/'poker.png') as sheet:
                    piece=sheet.crop(raw).convert('RGBA').resize(PAPER,SAMPLE)
                masters[key]=piece
                continue
        else:
            col=raw[0]//128;row=raw[1]//176
            piece=tiles.crop((col*width,row*height,(col+1)*width,(row+1)*height))
            piece=incise(piece,True)
        if not piece.getchannel('A').getbbox():
            raise ValueError(f'{key}: missing impression')
        gutter(face_atlas,piece,x,y);cut[key]=[x,y,width,height]
    layers=material_layers(masters)
    with Image.open(dest/spec['image']) as legacy:
        x,y,w,h=spec['shadow'];layers['牌影']=legacy.crop((x,y,x+w,y+h)).convert('RGBA')
    decor=Image.new('RGBA',(1024,1024));rects={};x=y=1;row=0
    for key,im in layers.items():
        if x+im.width+1>decor.width:
            x=1;y+=row+2;row=0
        gutter(decor,im,x,y);rects[key]=[x,y,im.width,im.height]
        row=max(row,im.height);x+=im.width+2
    decor=decor.crop((0,0,decor.width,y+row+1))
    face_atlas.save(dest/'card-impressions.png',optimize=True)
    decor.save(dest/'card-materials.png',optimize=True)
    return dict(impressions=cut,impressionSize=face_atlas.size,materials=rects,materialSize=decor.size)
