#!/usr/bin/env python3
"""Renders the share images (og:image, 1200x630) of the fixed pages: public/og.png (home) and public/og/<slug>.png for
the four demo pages and the libraries comparison. Inter on warm paper with a soft teal glow, and a capture of the
page's demo on the right (scripts/og-src/*.png, made by scripts/capture-og.mjs); the comparison card draws a table of
the lab's numbers instead. No browser needed here.

  python3 scripts/render-og.py --font /path/to/InterVariable.ttf   (needs Pillow with raqm, and numpy)

The font is NOT in the repo: use Inter's variable font (family Inter, axes opsz + wght; https://fonts.google.com/specimen/Inter
or the rsms/inter release). Edit CARDS below to change the wording; the use-case pages and articles get theirs from
render-og-pages.py."""
import argparse, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))
W, H = 1200, 630
INK, MUTED, FAINT, ACCENT = (27, 28, 31), (85, 86, 92), (104, 105, 112), (10, 118, 151)
FAINT_LINE = (104, 105, 112)   # the mark's target line: the site's --text-3 in light
# out file, small label, headline, sub line, capture (in scripts/og-src), picture box (width, height)
CARDS = [
    ("public/og.png", "n-uf motion", "Windows that move, fit and dock", "@n-uf/motion moves them, @n-uf/placement fits them, @n-uf/docking docks panels and toolbars", "home.png", (560, 420)),
    ("public/og/window-motion.png", "@n-uf/motion · Window motion", "Fast at the start, gentle at the end", "Settle against Hyprland's springs and hypr-tiling's tweens", "window-motion.png", (560, 470)),
    ("public/og/drag-intent.png", "@n-uf/motion · Drag intent", "A drop indicator only once you aim", "No flicker at boundaries; the drop lands where it showed", "drag-intent.png", (560, 440)),
    ("public/og/docking-layouts.png", "@n-uf/docking · Docking layouts", "Nine ways to lay out a workspace", "Four docked windows and five page sketches: docks, tabs and floating panels", "docking-layouts.png", (560, 440)),
    ("public/og/toolbar-groups.png", "@n-uf/docking · Toolbar groups", "One grip per group", "Five toolbar areas, three zones, and a freeze switch that hides every grip", "toolbar-groups.png", (560, 440)),
    # no capture: the picture is the lab's own numbers, drawn by libraries_picture() below (docking-compare.ts has them)
    ("public/og/docking-layout-libraries.png", "n-uf motion · Comparison", "Golden Layout alternatives", "One layout built with six libraries: sizes, setup lines and drag results", "libraries", (560, 400)),
]

# the lab's table for the share image: library, framework needed, setup lines (without imports). A copy of LAB in
# src/data/docking-compare.ts: keep it in step, and re-render this card when LAB's framework or setup figures change.
LIBRARIES = [("Golden Layout", "None", "31"), ("dockview", "None (core)", "17"), ("FlexLayout", "React", "28"),
             ("rc-dock", "React", "20"), ("react-mosaic", "React", "25"), ("@n-uf/docking", "None", "89")]

ap = argparse.ArgumentParser()
ap.add_argument("--font", required=True)
ap.add_argument("--only", help="render only the cards whose file name contains this text (e.g. docking-layout-libraries)")
args = ap.parse_args()

def font(size, wght):
    f = ImageFont.truetype(args.font, size, layout_engine=ImageFont.Layout.RAQM)
    f.set_variation_by_axes([14, wght])
    return f

def background():
    yy, xx = np.mgrid[0:H, 0:W].astype(float) + 0.5
    a = np.clip(1 - np.sqrt(((xx - 900) / 520) ** 2 + ((yy - 315) / 420) ** 2), 0, 1) * 0.16   # a soft teal glow behind the picture
    im = np.array([247, 246, 243], float)[None, None] * (1 - a[..., None]) + np.array([92, 196, 224], float)[None, None] * a[..., None]
    return Image.fromarray(np.clip(im + 0.5, 0, 255).astype("uint8")).convert("RGBA")

def wrap(text, f, width):
    lines, line = [], ""
    for word in text.split(" "):
        trial = f"{line} {word}".strip()
        if f.getlength(trial) <= width or not line:
            line = trial
        else:
            lines.append(line); line = word
    lines.append(line)
    return lines

def picture(path, box_w, box_h):
    """The capture scaled into its box, on a white card with rounded corners and a hairline."""
    im = Image.open(path).convert("RGBA")
    s = min(box_w / im.width, box_h / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    pad, r = 14, 16
    card = Image.new("RGBA", (im.width + 2 * pad, im.height + 2 * pad), (0, 0, 0, 0))
    mask = Image.new("L", card.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, card.width - 1, card.height - 1), r, fill=255)
    card.paste((255, 255, 255, 255), (0, 0), mask)
    ImageDraw.Draw(card).rounded_rectangle((0, 0, card.width - 1, card.height - 1), r, outline=(222, 220, 214, 255), width=2)
    card.alpha_composite(im, (pad, pad))
    return card

def libraries_picture(box_w, box_h):
    """The six libraries as a small table on a white card, in the same card look as picture()."""
    pad, r = 22, 16
    card = Image.new("RGBA", (box_w, box_h), (0, 0, 0, 0))
    mask = Image.new("L", card.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, card.width - 1, card.height - 1), r, fill=255)
    card.paste((255, 255, 255, 255), (0, 0), mask)
    d = ImageDraw.Draw(card)
    d.rounded_rectangle((0, 0, card.width - 1, card.height - 1), r, outline=(222, 220, 214, 255), width=2)
    head, body, num = font(17, 650), font(25, 600), font(25, 650)
    cols = (pad, 268, box_w - pad)   # the library, the framework needed, the setup lines (right-aligned)
    y = pad + 20
    d.text((cols[0], y), "LIBRARY", font=head, fill=FAINT, anchor="ls")
    d.text((cols[1], y), "FRAMEWORK", font=head, fill=FAINT, anchor="ls")
    d.text((cols[2], y), "SETUP LINES", font=head, fill=FAINT, anchor="rs")
    step = (box_h - 2 * pad - 20) // len(LIBRARIES)
    for i, (name, fw, lines) in enumerate(LIBRARIES):
        y0 = pad + 32 + i * step
        d.line((pad, y0, box_w - pad, y0), fill=(227, 225, 219, 255), width=2)
        y = y0 + step // 2 + 9
        ours = name.startswith("@n-uf")
        d.text((cols[0], y), name, font=body, fill=ACCENT if ours else INK, anchor="ls")
        d.text((cols[1], y), fw, font=font(25, 450), fill=MUTED, anchor="ls")
        d.text((cols[2], y), lines, font=num, fill=ACCENT if ours else INK, anchor="rs")
    return card

def mark(img, x, y, s):
    """The site's mark (components/Mark.astro: a settle curve that arrives flat into its solid target line, the dot on it)
    at (x, y), s px square, drawn at 4x and scaled down so the edges are smooth."""
    q = 4
    layer = Image.new("RGBA", (s * q, s * q), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    k = s * q / 24
    ends = [(3 * k, 5 * k), (22 * k, 5 * k)]
    d.line(ends, fill=FAINT_LINE, width=round(1.2 * k))
    for e in ends:
        d.ellipse((e[0] - 0.6 * k, e[1] - 0.6 * k, e[0] + 0.6 * k, e[1] + 0.6 * k), fill=FAINT_LINE)
    pts = []
    for i in range(61):
        t = i / 60   # the cubic of the mark's path: M3 20 C6.1 10 9.8 5 19.6 5
        bx = (1 - t) ** 3 * 3 + 3 * (1 - t) ** 2 * t * 6.1 + 3 * (1 - t) * t * t * 9.8 + t ** 3 * 19.6
        by = (1 - t) ** 3 * 20 + 3 * (1 - t) ** 2 * t * 10 + 3 * (1 - t) * t * t * 5 + t ** 3 * 5
        pts.append((bx * k, by * k))
    w = round(2.6 * k)
    d.line(pts, fill=INK, width=w, joint="curve")
    for p in (pts[0], pts[-1]):   # round caps
        d.ellipse((p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2), fill=INK)
    d.ellipse((19.6 * k - 2.5 * k, 5 * k - 2.5 * k, 19.6 * k + 2.5 * k, 5 * k + 2.5 * k), fill=ACCENT)
    img.alpha_composite(layer.resize((s, s), Image.LANCZOS), (x, y))

for out_path, label, head, sub, pic, box in CARDS:
    if args.only and args.only not in out_path:
        continue
    out = background()
    d = ImageDraw.Draw(out)
    mark(out, 64, 74, 38)
    d.text((114, 104), label, font=font(26, 650), fill=FAINT, anchor="ls")
    size = 60
    while True:
        f = font(size, 700)
        lines = wrap(head, f, 470)
        if (len(lines) <= 4 and max(f.getlength(l) for l in lines) <= 470) or size <= 40:
            break
        size -= 2
    y = 210
    for line in lines:
        d.text((64, y), line, font=f, fill=INK, anchor="ls")
        y += round(size * 1.12)
    sf = font(24, 450)
    for line in wrap(sub, sf, 460):
        d.text((64, y + 22), line, font=sf, fill=MUTED, anchor="ls")
        y += 34
    d.text((64, 578), "motion.n-uf.com", font=font(20, 550), fill=ACCENT, anchor="ls")
    img = libraries_picture(*box) if pic == "libraries" else picture(os.path.join(ROOT, "scripts/og-src", pic), *box)
    x, y0 = 1200 - 48 - img.width, (H - img.height) // 2
    shadow = Image.new("RGBA", out.size, (0, 0, 0, 0))
    shadow.paste((20, 20, 16, 60), (x, y0 + 16), img.split()[3])
    out = Image.alpha_composite(out, shadow.filter(ImageFilter.GaussianBlur(22)))
    out.alpha_composite(img, (x, y0))
    path = os.path.join(ROOT, out_path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    out.convert("RGB").save(path, optimize=True)
    print(f"wrote {out_path}  {os.path.getsize(path) // 1024} KB  {size}px x{len(lines)}")
