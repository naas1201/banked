#!/usr/bin/env python3
"""Draw the Banked mark (paper tile, orange arc ring, ink centre dot) and export the
full icon set the web-app-installability skill requires: 180/192/512/1024, a 54 % mark
for the maskable variant, a 32 px favicon, and a root /apple-touch-icon.png copy."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

PAPER = (246, 242, 233)
ACCENT = (255, 90, 31)
INK = (20, 18, 16)


def render(size: int, mark_ratio: float, supersample: int = 4) -> Image.Image:
    s = size * supersample
    img = Image.new("RGB", (s, s), PAPER)
    draw = ImageDraw.Draw(img)
    mark = s * mark_ratio
    cx = cy = s / 2
    radius = mark / 2
    stroke = max(1, int(radius * 0.26))
    # ring: 288 degrees starting at -90 (top), rounded caps
    bbox = [cx - radius, cy - radius, cx + radius, cy + radius]
    draw.arc(bbox, start=-90, end=198, fill=ACCENT, width=stroke)
    cap = stroke / 2
    import math

    for angle in (-90, 198):
        rad = math.radians(angle)
        px = cx + (radius - stroke / 2) * math.cos(rad)
        py = cy + (radius - stroke / 2) * math.sin(rad)
        draw.ellipse([px - cap, py - cap, px + cap, py + cap], fill=ACCENT)
    # centre dot
    dot = radius * 0.24
    draw.ellipse([cx - dot, cy - dot, cx + dot, cy + dot], fill=INK)
    return img.resize((size, size), Image.LANCZOS)


def main(out_dir: Path) -> None:
    icons = out_dir / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    for name, size, ratio in [
        ("app-180.png", 180, 0.70),
        ("app-192.png", 192, 0.70),
        ("app-512.png", 512, 0.70),
        ("app-1024.png", 1024, 0.70),
        ("app-maskable-512.png", 512, 0.54),
        ("favicon-32.png", 32, 0.86),
    ]:
        img = render(size, ratio)
        img.save(icons / name, "PNG")
        print(f"{name} {img.size} {img.mode}")
    apple = render(180, 0.70)
    apple.save(out_dir / "apple-touch-icon.png", "PNG")
    print("apple-touch-icon.png", apple.size, apple.mode)


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("public")
    main(target)
