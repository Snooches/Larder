"""Regenerates the PWA icon set in wwwroot/icons/ from the app's colour
palette. Run from anywhere: `python3 scripts/make_icons.py`. Requires Pillow
(`pip install pillow`); not a runtime dependency of the app itself.

There's no separate icon source file (no .ai/.svg master) — this script IS
the source. If the brand colours in style.css change, update the constants
below to match and re-run.
"""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "src/Larder.Api/wwwroot/icons"

BG = (28, 21, 15, 255)        # --deep, dark walnut
FG = (242, 232, 218, 255)     # --text, warm cream
ACCENT = (201, 145, 90, 255)  # --accent, oak


def make_icon(size, maskable=False):
    img = Image.new("RGBA", (size, size), BG)
    draw = ImageDraw.Draw(img)

    # Maskable icons get clipped to an arbitrary OS-chosen shape (circle,
    # squircle, ...); the glyph must stay inside the ~safe zone the spec
    # defines, so it needs noticeably more padding than a plain icon.
    pad_ratio = 0.30 if maskable else 0.17
    pad = int(size * pad_ratio)
    x0, y0, x1, y1 = pad, pad, size - pad, size - pad

    stroke = max(2, round(size / 42))

    # Cupboard glyph, same shape as the in-app brand mark (#mark symbol in
    # index.html): an outer frame, one shelf line, one knob.
    draw.rounded_rectangle([x0, y0, x1, y1], radius=size * 0.05, outline=FG, width=stroke)
    shelf_y = y0 + (y1 - y0) * 0.44
    draw.line([x0 + stroke / 2, shelf_y, x1 - stroke / 2, shelf_y], fill=FG, width=stroke)

    knob_r = max(2, size * 0.022)
    knob_cx = x1 - (x1 - x0) * 0.22
    knob_cy = y0 + (y1 - y0) * 0.72
    draw.ellipse([knob_cx - knob_r, knob_cy - knob_r, knob_cx + knob_r, knob_cy + knob_r], fill=ACCENT)

    return img


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    make_icon(192).save(OUT / "icon-192.png")
    make_icon(512).save(OUT / "icon-512.png")
    make_icon(512, maskable=True).save(OUT / "icon-512-maskable.png")
    make_icon(180).convert("RGB").save(OUT / "apple-touch-icon.png")  # iOS wants no alpha
    make_icon(32).save(OUT / "favicon-32.png")
    print(f"Wrote 5 icons to {OUT}")
