"""Render the social share image (assets/og.png, 1200x630).

    python tools/build_og.py [path/to/Ember-App/ember/assets/fonts]

Uses the app's own fonts (variable TTFs, driven through their wght/opsz axes)
and a real app screenshot from assets/app/, so the card shown when someone
shares the link looks exactly like the product.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONTS = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "Ember-App" / "ember" / "assets" / "fonts"
OUT = ROOT / "assets" / "og.png"
W, H = 1200, 630

BG1, BG0 = (27, 19, 15), (17, 11, 7)
TEXT_HI, TEXT_MID = (246, 239, 232), (169, 155, 146)
EMBER_HI, EMBER = (249, 200, 128), (242, 145, 60)


def font(name, size, axes):
    f = ImageFont.truetype(str(FONTS / name), size)
    try:
        f.set_variation_by_axes(axes)
    except OSError:
        pass  # static build of FreeType: fall back to the default instance
    return f


def radial(size, center, radius, color, alpha):
    """A soft warm pool, as an RGBA layer."""
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = center
    d.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=color + (alpha,))
    return layer.filter(ImageFilter.GaussianBlur(radius * 0.45))


def main():
    # ground: the app's page gradient plus two warm pools
    img = Image.new("RGB", (W, H), BG0)
    grad = Image.new("RGB", (1, H))
    for y in range(H):
        t = min(1, y / (H * 0.64))
        grad.putpixel((0, y), tuple(round(BG1[i] + (BG0[i] - BG1[i]) * t) for i in range(3)))
    img.paste(grad.resize((W, H)))
    img = img.convert("RGBA")
    img.alpha_composite(radial((W, H), (900, 300), 330, (240, 122, 46), 46))
    img.alpha_composite(radial((W, H), (160, 560), 260, (53, 33, 18), 160))

    # the phone: a real screenshot in a dark bezel, tilted, running off the bottom
    shot = Image.open(ROOT / "assets" / "app" / "board.png").convert("RGBA")
    sw = 318
    sh = round(shot.height * sw / shot.width)
    shot = shot.resize((sw, sh), Image.LANCZOS)
    pad = 12
    frame = Image.new("RGBA", (sw + pad * 2, sh + pad * 2), (0, 0, 0, 0))
    fd = ImageDraw.Draw(frame)
    fd.rounded_rectangle((0, 0, sw + pad * 2 - 1, sh + pad * 2 - 1), radius=56, fill=(26, 19, 16, 255),
                         outline=(70, 56, 47, 255), width=2)
    mask = Image.new("L", (sw, sh), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw - 1, sh - 1), radius=44, fill=255)
    frame.paste(shot, (pad, pad), mask)
    island = (sw // 2 + pad - 50, pad + 20, sw // 2 + pad + 50, pad + 50)
    fd.rounded_rectangle(island, radius=15, fill=(0, 0, 0, 255))
    frame = frame.rotate(5, resample=Image.BICUBIC, expand=True)
    shadow = Image.new("RGBA", frame.size, (0, 0, 0, 0))
    shadow.paste((0, 0, 0, 170), (0, 0), frame.split()[3])
    shadow = shadow.filter(ImageFilter.GaussianBlur(24))
    px, py = 772, 70
    img.alpha_composite(shadow, (px + 10, py + 26))
    img.alpha_composite(frame, (px, py))

    # type
    d = ImageDraw.Draw(img)
    # the orb + wordmark
    ox, oy, r = 88, 92, 17
    img.alpha_composite(radial((W, H), (ox, oy), 40, (253, 158, 50), 120))
    d = ImageDraw.Draw(img)
    d.ellipse((ox - r, oy - r, ox + r, oy + r), fill=EMBER)
    d.ellipse((ox - r + 6, oy - r + 4, ox + r - 12, oy + r - 14), fill=EMBER_HI)
    d.text((ox + 30, oy), "Ember", font=font("Newsreader.ttf", 40, [450, 40]), fill=TEXT_HI, anchor="lm")

    head = font("Newsreader.ttf", 78, [430, 72])
    ital = font("Newsreader-Italic.ttf", 78, [430, 72])
    x, y = 72, 196
    d.text((x, y), "Say the thing you", font=head, fill=TEXT_HI)
    d.text((x, y + 86), "haven't said", font=ital, fill=EMBER_HI)
    d.text((x, y + 172), "out loud.", font=ital, fill=EMBER_HI)
    sub = font("HankenGrotesk.ttf", 27, [450])
    d.text((x + 2, y + 292), "A private place to say it. Anonymous by design.", font=sub, fill=TEXT_MID)

    img.convert("RGB").save(OUT, optimize=True)
    print(OUT, img.size, f"{OUT.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
