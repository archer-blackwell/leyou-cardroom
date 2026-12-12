"""Slice the approved RGBA masters and assemble the production Cocos material manifest."""
from pathlib import Path
import hashlib
import json
import math
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(__file__).resolve().parent / 'source'
PRINT = ROOT / 'client/print'
TEA = ROOT / 'client/assets/resources/tea'
LANCZOS = Image.Resampling.LANCZOS


def slice_cell(master, cols, rows, col, row, side, fill):
    w, h = master.size
    cell = master.crop((round(col*w/cols), round(row*h/rows),
                        round((col+1)*w/cols), round((row+1)*h/rows)))
    # Trim to the physical tile, retaining the soft perimeter of the source cut.
    mask = cell.getchannel('A')
    x, y, right, bottom = mask.point(lambda a: 255 if a > 28 else 0).getbbox()
    margin = max(3, round((right-x)*.016))
    cell = cell.crop((x-margin, y-margin, right+margin, bottom+margin))
    cell.thumbnail((round(side*fill), round(side*fill)), LANCZOS)
    image = Image.new('RGBA', (side, side))
    image.alpha_composite(cell, ((side-cell.width)//2, (side-cell.height)//2))
    return image


def contact_sheet(images, cols, cell):
    # Two clear texels around every frame keep adjacent sprites out of linear filtering.
    stride = cell+4
    sheet = Image.new('RGBA', (cols*stride, math.ceil(len(images)/cols)*stride))
    frames = {}
    for i, (key, item) in enumerate(images.items()):
        x, y = i%cols*stride+2, i//cols*stride+2
        sheet.alpha_composite(item, (x,y))
        frames[key] = [x, y, cell, cell]
    return sheet, frames


def index(file, frames):
    path = PRINT / file
    im = Image.open(path)
    for key, (x, y, w, h) in frames.items():
        assert min(x,y)>=0 and min(w,h)>0 and x+w<=im.width and y+h<=im.height, key
    return dict(file=file, width=im.width, height=im.height, frames=frames,
                hash=hashlib.sha256(path.read_bytes()).hexdigest())


def sprites():
    cuts = {}
    for source, rows in [
        ('counters',[['agate','inkjade','obsidian'],['whitejade','amber','peacock']]),
        ('alternates',[['agate-satin','inkjade-satin'],['amethyst','aqua']])]:
        master = Image.open(SRC / (source+'.png')).convert('RGBA')
        for y, row in enumerate(rows):
            for x, name in enumerate(row):
                cuts['carver-'+name] = slice_cell(master,len(row),len(rows),x,y,196,.96)
    return cuts


def flat_image(path, key, image):
    # Table artwork is full bleed. Only the outer board and pieces require cutout pixels.
    image.save(PRINT / path,optimize=True)
    return index(path, {key:[0,0,*image.size]})


def art_direction(cuts, panels, plates):
    etch = Image.open(PRINT / 'board-etch.png').convert('RGBA')
    def symbol(key):
        x,y,w,h = plates[key]
        return etch.crop((x,y,x+w,y+h))
    def paste(im,piece,x,y,size):
        asset = piece.resize((size,size),LANCZOS)
        im.alpha_composite(asset,(round(x-size/2),round(y-size/2)))
    swatches = {}
    for key, skin in [('gomoku','hongmu'),('xiangqi','walnut'),('checkers','marble')]:
        side = 600
        im = panels[skin].resize((side,side),LANCZOS)
        im.alpha_composite(symbol('grid-'+key).resize((side,side),LANCZOS))
        if key=='gomoku':
            step = side*.875/14
            for col,row,kind in [(6,6,'obsidian'),(7,6,'whitejade'),(7,7,'obsidian'),(8,7,'whitejade'),(6,7,'obsidian')]:
                paste(im,cuts['carver-'+kind],300+(col-7)*step,300+(row-7)*step,round(step*1.12))
        elif key=='xiangqi':
            step=side*.875/9
            for col,row,seat,kind in [(3,6,0,4),(4,7,0,1),(5,6,1,6)]:
                px,py=300+(col-4)*step,300+(row-4.5)*step
                paste(im,cuts['carver-'+('agate' if seat==0 else 'inkjade')],px,py,round(step*1.12))
                paste(im,symbol('glyph-'+('gold' if seat==0 else 'silver')+'-'+str(seat)+'-'+str(kind)),px,py,round(step*1.02))
        else:
            step=side*.875/(8*math.sqrt(3))
            for col,row,kind in [(-1,0,'amber'),(0,-1,'peacock'),(1,-1,'amber'),(1,0,'peacock'),(0,1,'peacock')]:
                paste(im,cuts['carver-'+kind],300+(col+row/2)*step,300+row*math.sqrt(3)/2*step,round(step*1.13))
        crop=(112,150,488,430) if key!='xiangqi' else (100,307,500,605)
        hero=im.crop(crop)
        if key=='xiangqi':  # Last few pixels below the bevel are transparent.
            under=Image.new('RGBA',hero.size,'#4D3528');under.alpha_composite(hero);hero=under
        hero.convert('RGB').save(TEA / ('tile-'+key+'.jpg'),quality=93,optimize=True)
    for name,board in panels.items():
        tile=board.resize((192,192),LANCZOS)
        tile.alpha_composite(symbol('grid-gomoku').resize((192,192),LANCZOS))
        for j,kind in enumerate(['obsidian','whitejade','obsidian']):
            paste(tile,cuts['carver-'+kind],[84,96,108][j],[96,84,96][j],18)
        swatches['swatch-'+name]=tile
    sheet,frames=contact_sheet(swatches,3,192)
    sheet.save(PRINT / 'board-swatches.png',optimize=True)
    return index('board-swatches.png',frames)


def main():
    cuts=sprites()
    sheet,frames=contact_sheet(cuts,5,196)
    sheet.save(PRINT / 'carvers.png',optimize=True)
    sheets=[index('carvers.png',frames)]
    master=Image.open(SRC / 'panels.png').convert('RGBA')
    panels={}
    for col,key in enumerate(['hongmu','walnut','marble']):
        board=slice_cell(master,3,1,col,0,640,1)
        panels[key]=board
        surface=board.quantize(255,method=Image.Quantize.FASTOCTREE)
        sheets.append(flat_image('panel-'+key+'.png','panel-'+key,surface))
    for name in ['table-tea','table-ink']:
        # A palette stores continuous-tone cloth efficiently. Reserve transparency
        # for the outermost corners that sit behind the device's rounded safe area.
        full=Image.open(SRC / (name+'.png')).convert('RGB')
        full.thumbnail((720,1560),LANCZOS)
        full=full.quantize(255)
        full.info['transparency']=255
        for x in (0,full.width-1):
            for y in (0,full.height-1):full.putpixel((x,y),255)
        sheets.append(flat_image(name+'.png',name,full))
    engraving=json.loads((PRINT / 'board-etch.json').read_text('utf8'))['frames']
    sheets.extend([index('board-etch.png',engraving),art_direction(cuts,panels,engraving)])
    keys=[key for sh in sheets for key in sh['frames']]
    assert len(keys)==len(set(keys))
    (TEA / 'material-atlas.json').write_text(json.dumps({'sheets':sheets},ensure_ascii=False,indent=2)+'\n','utf8')
    print(f'{len(keys)} frames, {sum((PRINT/s["file"]).stat().st_size for s in sheets):,} bytes')


if __name__=='__main__':
    main()
