"""Build web-ready variants of the app screenshots.

    python tools/build_images.py

Reads assets/app/*.png (1179x2556 captures rendered from the real app, see
the Ember-App repo: test/_site_shots) and writes assets/app/web/<name>-<w>.webp
at the widths the site's srcset uses. Re-run after re-capturing screens.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "app"
OUT = SRC / "web"
WIDTHS = (400, 800)  # phone shown at <=400 CSS px; 800 covers 2x screens
QUALITY = 84


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    pngs = sorted(SRC.glob("*.png"))
    if not pngs:
        print("no PNGs in", SRC)
        return
    total_in = total_out = 0
    for png in pngs:
        im = Image.open(png).convert("RGB")
        total_in += png.stat().st_size
        for w in WIDTHS:
            h = round(im.height * w / im.width)
            out = OUT / f"{png.stem}-{w}.webp"
            im.resize((w, h), Image.LANCZOS).save(out, "WEBP", quality=QUALITY, method=6)
            total_out += out.stat().st_size
        print(f"{png.stem}: {im.width}x{im.height} -> " + ", ".join(f"{w}w" for w in WIDTHS))
    print(f"{len(pngs)} screens, {total_in/1e6:.1f} MB png -> {total_out/1e6:.2f} MB webp (all widths)")


if __name__ == "__main__":
    main()
