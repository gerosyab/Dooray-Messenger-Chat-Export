"""Dooray Export 아이콘 생성 — 사용자 제공 마스터 이미지 리사이즈."""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "store" / "icon-source" / "dooray-export-icon.png"
OUT = ROOT / "extension" / "icons"


def make_icon(base: Image.Image, size: int) -> Image.Image:
    img = base.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    return img


def main():
    if not MASTER.exists():
        raise SystemExit(f"Missing master icon: {MASTER}")

    OUT.mkdir(parents=True, exist_ok=True)
    base = Image.open(MASTER)

    for size in (16, 48, 128):
        out = OUT / f"icon{size}.png"
        make_icon(base, size).save(out, optimize=True)
        print(out.name)

    make_icon(base, 128).save(ROOT / "store" / "icon-source" / "preview-128.png")


if __name__ == "__main__":
    main()
