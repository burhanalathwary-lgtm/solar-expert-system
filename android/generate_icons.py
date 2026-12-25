#!/usr/bin/env python3
"""Generate crisp solar expert system launcher icons (pure stdlib PNG)."""
import math
import os
import struct
import zlib

def write_png(path, width, height, rgba_bytes):
    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", crc)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba_bytes[y * stride:(y + 1) * stride])

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), 9)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", ihdr))
        f.write(chunk(b"IDAT", idat))
        f.write(chunk(b"IEND", b""))

def render_icon(size):
    buf = bytearray(size * size * 4)
    cx, cy = size / 2.0, size / 2.0
    r_bg = size * 0.46
    corner = size * 0.22

    for y in range(size):
        for x in range(size):
            # Rounded square mask
            dx = max(abs(x + 0.5 - cx) - (r_bg - corner), 0.0)
            dy = max(abs(y + 0.5 - cy) - (r_bg - corner), 0.0)
            dist_corner = math.hypot(dx, dy)
            if dist_corner > corner + 0.5:
                continue
            alpha = 255 if dist_corner <= corner - 0.5 else int(255 * max(0.0, corner + 0.5 - dist_corner))

            # Navy gradient background
            t = (y / size) * 0.7 + (x / size) * 0.3
            r = int(15 * (1 - t) + 12 * t)
            g = int(23 * (1 - t) + 74 * t)
            b = int(42 * (1 - t) + 110 * t)

            # Warm glowing sun
            sx, sy = size * 0.5, size * 0.36
            sd = math.hypot(x - sx, y - sy)
            sun_r = size * 0.16
            if sd < sun_r * 2.1:
                glow = max(0.0, 1.0 - sd / (sun_r * 2.1)) ** 2 * 0.45
                r = min(255, int(r + 251 * glow))
                g = min(255, int(g + 191 * glow))
                b = min(255, int(b + 36 * glow))
            if sd < sun_r:
                st = sd / sun_r
                r = int(254 * (1 - st) + 245 * st)
                g = int(240 * (1 - st) + 158 * st)
                b = int(138 * (1 - st) + 11 * st)

            # Solar panel trapezoid near bottom
            py0, py1 = size * 0.57, size * 0.80
            if py0 <= y <= py1:
                pt = (y - py0) / (py1 - py0)
                half_w = size * (0.24 + 0.12 * pt)
                if abs(x - cx) <= half_w:
                    nx = (x - (cx - half_w)) / (2 * half_w)
                    ny = pt
                    grid = (
                        abs(nx * 3 - round(nx * 3)) < 0.045
                        or abs(ny * 2 - round(ny * 2)) < 0.065
                        or abs(x - cx) > half_w - size * 0.015
                        or y < py0 + size * 0.015
                        or y > py1 - size * 0.015
                    )
                    if grid:
                        r, g, b = 226, 232, 240
                    else:
                        r = int(2 * (1 - ny) + 3 * ny)
                        g = int(132 * (1 - ny) + 105 * ny)
                        b = int(199 * (1 - ny) + 161 * ny)

            i = (y * size + x) * 4
            buf[i:i + 4] = bytes((r, g, b, alpha))
    return buf

if __name__ == "__main__":
    base = os.path.dirname(os.path.abspath(__file__))
    densities = [
        ("mipmap-mdpi", 48),
        ("mipmap-hdpi", 72),
        ("mipmap-xhdpi", 96),
        ("mipmap-xxhdpi", 144),
        ("mipmap-xxxhdpi", 192),
    ]
    for folder, sz in densities:
        out_dir = os.path.join(base, "res", folder)
        os.makedirs(out_dir, exist_ok=True)
        write_png(os.path.join(out_dir, "ic_launcher.png"), sz, sz, render_icon(sz))
    print("Generated launcher icons for all densities.")
