import re
import base64
import struct
from pathlib import Path

html = Path(r"C:/Users/owner/Downloads/dooray-4306018180950213337-2026-07-10T06-36-06.html").read_text(
    encoding="utf-8", errors="replace"
)
body = html.split("</head>", 1)[-1]

# file attachment blocks
for m in re.finditer(
    r'width="320px"[^>]{0,400}data-src="([^"]+isThumb[^"]+)"[^>]{0,400}<img src="(data:image/[^"]+)"',
    body,
):
    url = m.group(1)
    src = m.group(2)
    raw = base64.b64decode(re.search(r"base64,([A-Za-z0-9+/=]+)", src).group(1)[:200] + "==")
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", raw[16:24])
        print("FILE", w, h, url[-40:])

# sample one full block around 320px file
idx = body.find('width="320px"')
if idx >= 0:
    snippet = body[idx : idx + 800]
    print("\nSNIPPET:\n", snippet)
