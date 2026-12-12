"""Pack complete print masters with a one-texel border for linear sampling."""
from pathlib import Path
import json
from hashlib import sha256

from PIL import Image, ImageDraw, ImageFilter


PROJECT = Path(__file__).resolve().parents[1] / "client"
ART = PROJECT / "print"
MAP_PATH = PROJECT / "assets/resources/tea/playing-pieces.json"
RANKS = ["A", *map(str, range(2, 11)), "J", "Q", "K"]
POKER = [[rank + suit for rank in RANKS] for suit in "♠♥♣♦"]
POKER.append(["小王", "大王", "牌背", "竹背"])
TILES = [[rank + suit for rank in "一二三四五六七八九"] for suit in "万筒条"]
TILES.extend([list("东南西北中发白") + ["麻将背"], list("梅兰竹菊")])


def placements():
    """Yield name, source sheet, source rectangle, packed rectangle (top left)."""
    top = 0
    for sheet, rows, w, h, columns in (
        ("poker", POKER, 155, 217, 13),
        ("tiles", TILES, 128, 176, 15),
    ):
        i = 0
        for row, names in enumerate(rows):
            for col, name in enumerate(names):
                x = (i % columns) * (w + 2) + 1
                y = top + (i // columns) * (h + 2) + 1
                yield name, sheet, (col*w, row*h, (col+1)*w, (row+1)*h), (x, y, w, h)
                i += 1
        top += (i + columns - 1) // columns * (h + 2)


def layout():
    frames = {name: rect for name, _, _, rect in placements()}
    width = max(x + w + 1 for x, y, w, h in frames.values())
    height = max(y + h + 1 for x, y, w, h in frames.values())
    return dict(image="playing-pieces.png", width=width, height=height, shadow=[786,877,64,64], frames=frames)


def write_layout(spec):
    spec["hashes"] = {name: sha256((ART/name).read_bytes()).hexdigest()
                      for name in ("poker.png", "tiles.png", spec["image"], "card-materials.png", "card-impressions.png")}
    data = json.dumps(spec, ensure_ascii=False, indent=None,
                      separators=(",", ":")).encode("utf8") + b"\n"
    if not MAP_PATH.exists() or MAP_PATH.read_bytes() != data:
        MAP_PATH.write_bytes(data)


def paste_with_gutter(atlas, face, x, y):
    w, h = face.size
    atlas.paste(face, (x, y))
    for dy, edge in [(-1, 0), (h, h-1)]:
        atlas.paste(face.crop((0, edge, w, edge+1)), (x, y+dy))
        for dx, side in [(-1, 0), (w, w-1)]:
            atlas.putpixel((x+dx, y+dy), face.getpixel((side, edge)))
    for dx, edge in [(-1, 0), (w, w-1)]:
        atlas.paste(face.crop((edge, 0, edge+1, h)), (x+dx, y))


def pack():
    spec = layout()
    atlas = Image.new("RGBA", (spec["width"], spec["height"]))
    with Image.open(ART / "poker.png") as poker, Image.open(ART / "tiles.png") as tiles:
        sheets = {"poker": poker, "tiles": tiles}
        for name, sheet, src, (x, y, w, h) in placements():
            master = sheets[sheet]
            if src[2] > master.width or src[3] > master.height:
                raise ValueError(f"{sheet}.png 缺少 {name} 的完整切图")
            face = master.crop(src).convert("RGBA")
            if not face.getbbox():
                raise ValueError(f"{name} 牌面为空")
            paste_with_gutter(atlas, face, x, y)
    # The last poker row has room for one reusable nine-slice shadow.
    matte = Image.new("L", (64, 64))
    ImageDraw.Draw(matte).rounded_rectangle((10, 10, 53, 53), radius=8, fill=235)
    shadow = Image.new("RGBA", (64, 64), (34, 25, 16, 0))
    shadow.putalpha(matte.filter(ImageFilter.GaussianBlur(3.6)))
    atlas.paste(shadow, tuple(spec["shadow"][:2]))
    dest = ART / spec["image"]
    atlas.save(dest, optimize=True)
    from card_materials import pack_materials
    spec.update(pack_materials(ART, spec, placements, paste_with_gutter))
    write_layout(spec)
    print(f"{dest.name} {atlas.width}x{atlas.height} | {len(spec['frames'])} frames | {dest.stat().st_size} bytes")


if __name__ == "__main__":
    pack()
