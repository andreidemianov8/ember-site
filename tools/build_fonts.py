"""Build the site's self-hosted web fonts from the app's own font files.

    pip install fonttools brotli
    python tools/build_fonts.py [path/to/Ember-App/ember/assets/fonts]

Why self-hosted: embedding Google Fonts sends every visitor's IP to Google,
which EU courts have ruled a GDPR problem. Ember is a privacy-first EU
product, so its site serves its own fonts. Using the app's TTFs (not Google's
copies) guarantees the site's type matches the app exactly.

Output (assets/fonts/), each split into latin / latin-ext so an English page
only ever downloads the latin file (the browser picks by unicode-range):
  newsreader-*.woff2         upright, variable wght 400-600 + opsz 6-72
  newsreader-italic-*.woff2  italic, wght 400-600, opsz pinned at 60
                             (italic is only used for large accent words)
  hanken-grotesk-*.woff2     variable wght 400-700
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from fontTools.varLib import instancer
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "fonts"
DEFAULT_SRC = ROOT.parent / "Ember-App" / "ember" / "assets" / "fonts"

LATIN = ("U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,"
         "U+2000-206F,U+2074,U+20AC,U+2122,U+2190-2199,U+2212,U+2215,U+FEFF,U+FFFD")
LATIN_EXT = "U+0100-0130,U+0132-0151,U+0154-017F"
FEATURES = "kern,liga,clig,calt,ccmp,locl,mark,mkmk,lnum,onum,tnum,case"

FONTS = [
    # (source file, output stem, axis limits)
    ("Newsreader.ttf", "newsreader", {"wght": (400, 600)}),
    ("Newsreader-Italic.ttf", "newsreader-italic", {"wght": (400, 600), "opsz": 60}),
    ("HankenGrotesk.ttf", "hanken-grotesk", {"wght": (400, 700)}),
]


def main() -> None:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SRC
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name, stem, limits in FONTS:
            font = instancer.instantiateVariableFont(TTFont(src / name), limits)
            trimmed = Path(tmp) / f"{stem}.ttf"
            font.save(trimmed)
            for suffix, unicodes in (("latin", LATIN), ("latin-ext", LATIN_EXT)):
                out = OUT / f"{stem}-{suffix}.woff2"
                subprocess.run(
                    [sys.executable, "-m", "fontTools.subset", str(trimmed),
                     f"--unicodes={unicodes}", f"--layout-features={FEATURES}",
                     "--flavor=woff2", f"--output-file={out}"],
                    check=True,
                )
                print(f"{out.name:36} {out.stat().st_size / 1024:6.1f} KB")


if __name__ == "__main__":
    main()
