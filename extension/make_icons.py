"""Generate extension icons: a dark rounded tile with a 3x3 grid of GitHub-style
contribution squares (green shades), a nod to the profile heatmap."""
import struct, zlib, os


BG = (13, 17, 23)
EMPTY = (22, 27, 34)
LEVELS = [(14, 68, 41), (0, 109, 50), (38, 166, 65), (57, 211, 83)]
EMPTY = (33, 38, 45)
COMMIT = (240, 246, 252)
# 7 rows (Sun..Sat) x 7 columns of "weeks": a fixed, believable heatmap pattern.
# Simplified for tiny sizes (about 1 cm on screen): 3x3 bold tiles.
PATTERN = [
    [2, 0, 4],
    [4, 3, 1],
    [1, 3, 4],
]

def render(size):
    px = [[(0, 0, 0, 0)] * size for _ in range(size)]
    r = size * 0.18
    for y in range(size):
        for x in range(size):
            cx = min(max(x + 0.5, r), size - r)
            cy = min(max(y + 0.5, r), size - r)
            if (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r:
                px[y][x] = BG + (255,)
    cols = len(PATTERN[0])
    rows = len(PATTERN)
    pad = size * 0.12
    cell = (size - 2 * pad) / cols
    cellh = (size * 0.56) / rows
    gap = cell * 0.22
    for ri, row in enumerate(PATTERN):
        for ci, lvl in enumerate(row):
            color = EMPTY if lvl == 0 else LEVELS[lvl - 1]
            x0 = pad + ci * cell + gap / 2
            x1 = x0 + cell - gap
            y0 = pad + ri * cell + gap / 2
            y1 = y0 + cell - gap
            for y in range(size):
                for x in range(size):
                    if px[y][x][3] and x0 <= x + 0.5 <= x1 and y0 <= y + 0.5 <= y1:
                        px[y][x] = color + (255,)
    return px

def png(size, pixels):
    raw = b""
    for row in pixels:
        raw += b"\x00" + b"".join(bytes(p) for p in row)
    def chunk(tag, data):
        c = tag + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xffffffff)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")

here = os.path.dirname(os.path.abspath(__file__))
for s in (16, 48, 128):
    with open(os.path.join(here, f"icon{s}.png"), "wb") as f:
        f.write(png(s, render(s)))
print("wrote icons")
