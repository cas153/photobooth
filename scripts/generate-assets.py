#!/usr/bin/env python3
"""Generate sample BoothStack content: backgrounds, sticker packs, PWA icons.

Run: python3 scripts/generate-assets.py   (or `npm run assets`)

All assets are original, procedurally drawn — no external sources. Replace or
extend freely; the server discovers content by scanning these folders.
"""
import math
import os
import random
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BG_DIR = os.path.join(ROOT, "backgrounds")
STICKER_DIR = os.path.join(ROOT, "stickers")
ICON_DIR = os.path.join(ROOT, "apps", "web", "public", "icons")

random.seed(42)


def save(img: Image.Image, path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    print("wrote", os.path.relpath(path, ROOT))


# ---------------------------------------------------------------- backgrounds

def gradient_bg(name: str, stops: list[tuple[float, tuple[int, int, int]]], size=(1920, 1080)) -> Image.Image:
    w, h = size
    img = Image.new("RGB", (w, h))
    px = img.load()
    for y in range(h):
        t = y / (h - 1)
        # find surrounding stops
        for i in range(len(stops) - 1):
            t0, c0 = stops[i]
            t1, c1 = stops[i + 1]
            if t0 <= t <= t1:
                f = (t - t0) / (t1 - t0) if t1 > t0 else 0
                for x in range(w):
                    px[x, y] = tuple(int(c0[k] + (c1[k] - c0[k]) * f) for k in range(3))
                break
    return img


def bg_sunset() -> Image.Image:
    img = gradient_bg("sunset", [(0.0, (255, 159, 67)), (0.45, (255, 107, 107)), (0.75, (190, 49, 68)), (1.0, (67, 20, 60))])
    d = ImageDraw.Draw(img, "RGBA")
    # sun
    d.ellipse([860, 300, 1060, 500], fill=(255, 236, 179, 230))
    # hills
    d.polygon([(0, 1080), (0, 820), (400, 700), (900, 860), (1400, 720), (1920, 850), (1920, 1080)], fill=(45, 20, 50, 255))
    return img


def bg_party() -> Image.Image:
    img = gradient_bg("party", [(0.0, (15, 23, 42)), (1.0, (30, 27, 75))])
    d = ImageDraw.Draw(img, "RGBA")
    # confetti
    colors = [(225, 29, 72), (245, 158, 11), (34, 197, 94), (59, 130, 246), (236, 72, 153), (250, 204, 21)]
    for _ in range(220):
        x, y = random.randint(0, 1919), random.randint(0, 1079)
        w, h = random.randint(8, 26), random.randint(4, 10)
        c = random.choice(colors) + (random.randint(120, 230),)
        rot = random.randint(0, 180)
        conf = Image.new("RGBA", (w * 2, h * 2), (0, 0, 0, 0))
        cd = ImageDraw.Draw(conf)
        cd.rectangle([w // 2 - w // 2, h // 2 - h // 2, w // 2 + w // 2, h // 2 + h // 2], fill=c)
        conf = conf.rotate(rot, expand=True)
        img.paste(conf, (x, y), conf)
    # bokeh lights
    for _ in range(24):
        x, y = random.randint(0, 1919), random.randint(0, 1079)
        r = random.randint(30, 90)
        c = random.choice(colors) + (35,)
        d.ellipse([x - r, y - r, x + r, y + r], fill=c)
    return img


def bg_green_screen() -> Image.Image:
    # True chroma green (#00b140) — pairs with the default chroma key color.
    return Image.new("RGB", (1920, 1080), (0, 177, 64))


def bg_red_carpet() -> Image.Image:
    img = gradient_bg("carpet", [(0.0, (60, 10, 20)), (1.0, (20, 5, 10))])
    d = ImageDraw.Draw(img, "RGBA")
    # carpet runner with perspective
    d.polygon([(760, 1080), (1160, 1080), (1020, 300), (900, 300)], fill=(153, 27, 27, 255))
    d.polygon([(790, 1080), (1130, 1080), (1010, 320), (910, 320)], fill=(185, 28, 28, 255))
    # rope lights
    for i in range(14):
        x = 120 + i * 130
        d.ellipse([x - 8, 240 - 8, x + 8, 240 + 8], fill=(255, 214, 102, 220))
    d.line([(120, 240), (1820, 240)], fill=(120, 90, 40, 200), width=4)
    return img


def bg_beach() -> Image.Image:
    img = gradient_bg("beach", [(0.0, (125, 211, 252)), (0.5, (224, 242, 254)), (0.62, (254, 243, 199)), (1.0, (253, 230, 138))])
    d = ImageDraw.Draw(img, "RGBA")
    # sea band
    d.rectangle([0, 560, 1920, 700], fill=(14, 165, 233, 200))
    # sun
    d.ellipse([1500, 120, 1650, 270], fill=(253, 224, 71, 235))
    # palm silhouette
    d.line([(240, 1080), (280, 620)], fill=(60, 40, 20, 255), width=26)
    for ang in range(-70, 80, 30):
        rad = math.radians(ang - 90)
        x2 = 280 + math.cos(rad) * 190
        y2 = 620 + math.sin(rad) * 120
        d.line([(280, 620), (x2, y2)], fill=(34, 120, 60, 255), width=18)
    return img


# ------------------------------------------------------------------ stickers

STICKER = 512


def sticker_canvas() -> tuple[Image.Image, ImageDraw.Draw]:
    img = Image.new("RGBA", (STICKER, STICKER), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def _cubic_bezier(p0, p1, p2, p3, steps=40):
    pts = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y, t))
    return pts


def st_mustache() -> Image.Image:
    """Handlebar mustache: two tapered bezier-swept wings with upturned tips."""
    img, d = sticker_canvas()
    c = (40, 26, 20, 255)
    # Left wing: starts at center, sweeps out/down, tip curls up.
    path = _cubic_bezier((250, 250), (180, 238), (118, 330), (84, 244))
    for x, y, t in path:
        r = 30 * (1 - t) + 11 * t  # taper toward the tip
        d.ellipse([x - r, y - r, x + r, y + r], fill=c)
    # Right wing (mirror).
    path = _cubic_bezier((262, 250), (332, 238), (394, 330), (428, 244))
    for x, y, t in path:
        r = 30 * (1 - t) + 11 * t
        d.ellipse([x - r, y - r, x + r, y + r], fill=c)
    # Center philtrum dip connecting the wings.
    d.ellipse([226, 226, 286, 286], fill=c)
    return img


def st_glasses() -> Image.Image:
    img, d = sticker_canvas()
    c = (20, 20, 25, 255)
    d.ellipse([60, 170, 230, 340], outline=c, width=26)
    d.ellipse([282, 170, 452, 340], outline=c, width=26)
    d.line([(230, 240), (282, 240)], fill=c, width=22)
    d.line([(60, 220), (20, 180)], fill=c, width=18)
    d.line([(452, 220), (492, 180)], fill=c, width=18)
    return img


def st_top_hat() -> Image.Image:
    img, d = sticker_canvas()
    c = (25, 25, 30, 255)
    d.rectangle([150, 90, 362, 330], fill=c)
    d.ellipse([110, 300, 402, 390], fill=c)
    d.rectangle([150, 270, 362, 320], fill=(180, 30, 50, 255))
    return img


def st_bowtie() -> Image.Image:
    img, d = sticker_canvas()
    c = (220, 38, 38, 255)
    d.polygon([(60, 170), (60, 350), (240, 260)], fill=c)
    d.polygon([(452, 170), (452, 350), (272, 260)], fill=c)
    d.ellipse([225, 225, 287, 295], fill=(150, 20, 30, 255))
    return img


def st_crown() -> Image.Image:
    img, d = sticker_canvas()
    gold = (250, 204, 21, 255)
    d.polygon([(70, 360), (70, 180), (160, 260), (256, 140), (352, 260), (442, 180), (442, 360)], fill=gold)
    d.rectangle([70, 330, 442, 380], fill=(234, 179, 8, 255))
    for x in (140, 256, 372):
        d.ellipse([x - 18, 280, x + 18, 316], fill=(220, 38, 38, 255))
    return img


def st_heart() -> Image.Image:
    img, d = sticker_canvas()
    c = (236, 72, 153, 255)
    d.ellipse([90, 120, 260, 290], fill=c)
    d.ellipse([252, 120, 422, 290], fill=c)
    d.polygon([(105, 240), (407, 240), (256, 430)], fill=c)
    return img


def st_star() -> Image.Image:
    img, d = sticker_canvas()
    pts = []
    cx, cy, r1, r2 = 256, 266, 200, 85
    for i in range(10):
        r = r1 if i % 2 == 0 else r2
        a = math.radians(-90 + i * 36)
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    d.polygon(pts, fill=(250, 204, 21, 255), outline=(202, 138, 4, 255))
    return img


def st_party_hat() -> Image.Image:
    img, d = sticker_canvas()
    d.polygon([(256, 70), (120, 400), (392, 400)], fill=(139, 92, 246, 255))
    d.ellipse([226, 40, 286, 100], fill=(244, 63, 94, 255))
    for y in (180, 250, 320):
        d.line([(170 + (y - 180) // 4, y), (342 - (y - 180) // 4, y)], fill=(250, 204, 21, 255), width=14)
    return img


def st_sunglasses() -> Image.Image:
    img, d = sticker_canvas()
    lens = (30, 30, 35, 235)
    frame = (90, 60, 40, 255)
    d.rounded_rectangle([50, 180, 235, 330], radius=40, fill=lens, outline=frame, width=16)
    d.rounded_rectangle([277, 180, 462, 330], radius=40, fill=lens, outline=frame, width=16)
    d.line([(235, 220), (277, 220)], fill=frame, width=16)
    d.line([(50, 210), (16, 170)], fill=frame, width=14)
    d.line([(462, 210), (496, 170)], fill=frame, width=14)
    return img


def st_flower() -> Image.Image:
    img, d = sticker_canvas()
    for i in range(6):
        a = math.radians(i * 60)
        x, y = 256 + 110 * math.cos(a), 256 + 110 * math.sin(a)
        d.ellipse([x - 80, y - 80, x + 80, y + 80], fill=(244, 114, 182, 255))
    d.ellipse([206, 206, 306, 306], fill=(250, 204, 21, 255))
    return img


def st_lightning() -> Image.Image:
    img, d = sticker_canvas()
    d.polygon([(290, 40), (140, 290), (240, 290), (190, 470), (380, 200), (270, 200), (350, 40)], fill=(250, 204, 21, 255), outline=(202, 138, 4, 255))
    return img


def st_moon_star() -> Image.Image:
    """Crescent moon + small star, built with an alpha mask subtraction."""
    img = Image.new("RGBA", (STICKER, STICKER), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([110, 90, 400, 380], fill=(226, 232, 240, 255))
    # punch out an offset circle to form the crescent
    mask = Image.new("L", (STICKER, STICKER), 255)
    md = ImageDraw.Draw(mask)
    md.ellipse([210, 50, 500, 340], fill=0)
    alpha = Image.composite(img.split()[3], Image.new("L", (STICKER, STICKER), 0), mask)
    img.putalpha(alpha)
    d = ImageDraw.Draw(img)
    # small star, top-right
    pts = []
    cx, cy, r1, r2 = 400, 130, 60, 26
    for i in range(10):
        r = r1 if i % 2 == 0 else r2
        a = math.radians(-90 + i * 36)
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    d.polygon(pts, fill=(250, 204, 21, 255))
    return img


# ---------------------------------------------------------------------- icons

def app_icon(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = int(size * 0.08)
    r = int(size * 0.22)
    # rounded square background
    d.rounded_rectangle([pad, pad, size - pad, size - pad], radius=r, fill=(15, 23, 42, 255))
    d.rounded_rectangle([pad, pad, size - pad, size - pad], radius=r, outline=(225, 29, 72, 255), width=max(2, size // 48))
    # camera lens
    cx = cy = size // 2
    lr = int(size * 0.26)
    d.ellipse([cx - lr, cy - lr, cx + lr, cy + lr], fill=(225, 29, 72, 255))
    d.ellipse([cx - lr // 2, cy - lr // 2, cx + lr // 2, cy + lr // 2], fill=(15, 23, 42, 255))
    d.ellipse([cx - lr // 5, cy - lr // 2 + lr // 6, cx, cy - lr // 6], fill=(248, 250, 252, 220))
    # flash dot
    d.ellipse([size - pad - int(size * 0.16), pad + int(size * 0.08), size - pad - int(size * 0.08), pad + int(size * 0.16)], fill=(245, 158, 11, 255))
    return img


def main() -> None:
    save(bg_sunset(), os.path.join(BG_DIR, "sunset.png"))
    save(bg_party(), os.path.join(BG_DIR, "party-confetti.png"))
    save(bg_green_screen(), os.path.join(BG_DIR, "green-screen.png"))
    save(bg_red_carpet(), os.path.join(BG_DIR, "red-carpet.png"))
    save(bg_beach(), os.path.join(BG_DIR, "beach.png"))

    classic = {
        "mustache": st_mustache,
        "glasses": st_glasses,
        "top-hat": st_top_hat,
        "bow-tie": st_bowtie,
    }
    party = {
        "crown": st_crown,
        "heart": st_heart,
        "star": st_star,
        "party-hat": st_party_hat,
        "sunglasses": st_sunglasses,
        "flower": st_flower,
        "lightning": st_lightning,
        "moon-star": st_moon_star,
    }
    for pack, items in (("classic", classic), ("party", party)):
        for name, fn in items.items():
            save(fn(), os.path.join(STICKER_DIR, pack, f"{name}.png"))

    for s in (192, 512):
        save(app_icon(s), os.path.join(ICON_DIR, f"icon-{s}.png"))

    print("done.")


if __name__ == "__main__":
    main()