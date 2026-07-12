import re
import base64
import struct
from pathlib import Path

html = Path(r"C:/Users/owner/Downloads/dooray-4306018180950213337-2026-07-10T06-36-06.html").read_text(
    encoding="utf-8", errors="replace"
)

imgs = re.findall(r"<img[^>]{0,800}>", html)
print("total img tags", len(imgs))


def png_size(data_url: str):
    m = re.search(r"base64,([A-Za-z0-9+/=]+)", data_url)
    if not m:
        return None
    raw = base64.b64decode(m.group(1)[:200] + "==")
    if raw[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    w, h = struct.unpack(">II", raw[16:24])
    return w, h


for pat in ["profile-image", "emoji", "isThumb", "/file/", "preview"]:
    hits = [m for m in imgs if pat in m]
    print(f"{pat}: {len(hits)}")

others = [m for m in imgs if "profile-image" not in m and "emoji" not in m]
print("other imgs", len(others))
for m in others[:10]:
    src = re.search(r'src="([^"]{0,120})', m)
    ds = re.search(r'data-src="([^"]+)"', m)
    print("---")
    print("src:", (src.group(1) if src else "")[:100])
    print("data-src:", (ds.group(1) if ds else "")[:120])
    if src and src.group(1).startswith("data:image/png"):
        sz = png_size(src.group(1))
        print("png embedded size:", sz)

# background-image inline on elements mentioning file/thumb
for pat in [r"background-image:[^;]{0,200}file", r"isThumb", r"preview-image", r"chat-image"]:
    hits = re.findall(pat, html, re.I)
    print(pat, len(hits))
