"""Draws the app icon (a comic page with three panels). Usage: python tools/make_icon.py OUT.png"""
import struct, sys, zlib

SIZE = 1024
BACK, CYAN, WHITE, TEAL = (22, 27, 29), (98, 230, 250), (236, 244, 246), (38, 122, 138)

def cover(d):  # signed distance in pixels -> 0..1 coverage, for smooth edges
    return min(1.0, max(0.0, 0.5 - d))

def page(x, y, l=222, t=162, r=802, b=862, rad=52):
    dx, dy = max(l + rad - x, x - r + rad, 0), max(t + rad - y, y - b + rad, 0)
    return (dx * dx + dy * dy) ** 0.5 - rad

rows = []
for y in range(SIZE):
    row = bytearray([0])
    for x in range(SIZE):
        px = BACK
        p = cover(page(x, y))
        if p:
            h = (y - 500) + (x - 512) * 0.18      # slanted gutter across
            v = (x - 520) - (y - 680) * 0.22      # slanted gutter down the lower half
            for color, d in ((CYAN, h + 17), (WHITE, max(17 - h, v + 17)), (TEAL, max(17 - h, 17 - v))):
                a = p * cover(d)
                if a:
                    px = tuple(round(o + (c - o) * a) for o, c in zip(px, color))
        row += bytes(px)
    rows.append(bytes(row))

def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

with open(sys.argv[1], "wb") as f:
    f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", SIZE, SIZE, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b""))
