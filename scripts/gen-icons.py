#!/usr/bin/env python3
"""產生 PWA 圖示 PNG（無外部依賴，只用標準庫 zlib + struct）。

為什麼不用 SVG：Chrome 的安裝提示與 Android 開機 splash 只接受 PNG 圖示，
SVG 會被忽略，導致「加到主畫面」後是空白灰底圖示。
重生成：python3 scripts/gen-icons.py
"""
import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'images' / 'icons'

BRAND = (0x0F, 0x76, 0x6E)   # 與 life-game.html 的 --brand / theme_color 一致
LEAF = (0xEA, 0xFD, 0xF6)
STEM = (0x99, 0xF6, 0xE4)


def blend(dst, src, a):
    return tuple(round(d + (s - d) * a) for d, s in zip(dst, src))


def rounded_rect_coverage(x, y, w, h, r):
    """回傳 (0..1) 的反鋸齒覆蓋率：內部 1、邊界依距邊距內插。"""
    cx = min(max(x, r), w - r)
    cy = min(max(y, r), h - r)
    d = math.hypot(x - cx, y - cy)
    return max(0.0, min(1.0, r - d + 0.5))


def leaf_shape(x, y, s):
    """兩片對稱的嫩芽葉片：以橢圓旋轉判定。回傳覆蓋率。"""
    cov = 0.0
    for ang, cx, cy in ((-0.62, 0.5 - 0.155, 0.39), (0.62, 0.5 + 0.155, 0.39)):
        dx, dy = x - cx, y - cy
        ca, sa = math.cos(ang), math.sin(ang)
        rx, ry = dx * ca + dy * sa, -dx * sa + dy * ca
        a, b = 0.175, 0.085
        e = (rx / a) ** 2 + (ry / b) ** 2
        cov = max(cov, max(0.0, min(1.0, (1.0 - e) * 18.0)))
    return cov


def stem_shape(x, y):
    """中央幼苗莖：從葉片下方往下延伸的細長圓頭條。
    葉片末端約在 y≈0.52，莖從那裡接到 0.78，才不會被葉子完全蓋住。"""
    top, bottom, halfw = 0.40, 0.80, 0.024
    edge = 1.0 / 512
    # 與底邊的圓頭：距 bottom 的超額若大於 halfw 就不在莖內
    dy = max(0.0, y - bottom)
    if y > bottom + halfw or y < top:
        return 0.0
    dist = math.hypot(x - 0.5, dy)
    if dist > halfw + edge:
        return 0.0
    return max(0.0, min(1.0, (halfw + edge - dist) / (2 * edge)))


def render(size, maskable):
    # maskable 圖示需保留安全區（中央 80%），所以圖形整體縮小。
    scale = 0.78 if maskable else 1.0
    px = bytearray()
    for y in range(size):
        px.append(0)  # PNG 每列的 filter byte
        for x in range(size):
            u, v = (x + 0.5) / size, (y + 0.5) / size
            # 背景：非 maskable 用圓角方塊，maskable 填滿正方形讓系統自行裁切
            if maskable:
                bgc = (1.0,)
            else:
                bgc = (rounded_rect_coverage(x, y, size, size, size * 0.22),)
            color = (244, 246, 248)  # 圓角外的透明區以 bg 近似（iOS 不支援透明底）
            color = blend(color, BRAND, bgc[0])

            # 圖形座標換算到安全區
            gx = (u - 0.5) / scale + 0.5
            gy = (v - 0.5) / scale + 0.5
            if 0 <= gx <= 1 and 0 <= gy <= 1:
                lc = leaf_shape(gx, gy, size)
                if lc > 0:
                    color = blend(color, LEAF, lc)
                sc = stem_shape(gx, gy)
                if sc > 0:
                    color = blend(color, STEM, sc)
            px.extend(color)
    return bytes(px)


def write_png(path, size, rgba_rows):
    raw = zlib.compress(rgba_rows, 9)

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
    png += chunk(b'IDAT', raw)
    png += chunk(b'IEND', b'')
    path.write_bytes(png)
    print(f'  {path.relative_to(ROOT)}  {size}x{size}  {len(png) / 1024:.1f} KB')


def main():
    OUT.mkdir(exist_ok=True)
    write_png(OUT / 'icon-192.png', 192, render(192, False))
    write_png(OUT / 'icon-512.png', 512, render(512, False))
    write_png(OUT / 'icon-maskable-512.png', 512, render(512, True))
    write_png(OUT / 'apple-touch-icon.png', 180, render(180, True))


if __name__ == '__main__':
    main()
