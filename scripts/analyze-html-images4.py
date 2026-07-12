import re
import base64
import struct
from pathlib import Path

try:
    from PIL import Image
    from io import BytesIO
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

html = Path(r"C:/Users/owner/Downloads/dooray-4306018180950213337-2026-07-10T06-36-06.html").read_text(
    encoding="utf-8", errors="replace"
)
body = html.split("</head>", 1)[-1]

for m in re.finditer(
    r'class="sc-eqIVtm enkLUd"[^>]*data-src="([^"]+file/[^"]+)"[^>]*><img([^>]*)>',
    body,
):
    url = m.group(1)
    attrs = m.group(2)
    print("URL:", url)
    print("IMG attrs:", attrs[:300])

    src_m = re.search(r'src="(data:image/[^"]+)"', attrs)
    if not src_m:
        print("no src")
        continue
    src = src_m.group(1)
    raw = base64.b64decode(re.search(r"base64,([A-Za-z0-9+/=]+)", src).group(1))
    if HAS_PIL:
        im = Image.open(BytesIO(raw))
        print("embedded size:", im.size, im.format)
    print()

# CSS for img inside ziQwa/gdAMoC
css = html.split("</head>", 1)[0]
for cls in ["ziQwa", "gdAMoC", "enkLUd", "cyMfDX", "sc-eqIVtm img", "fBSsVY"]:
    hits = re.findall(rf"\.{re.escape(cls.split()[0])}[^{{]*\{{[^}}]+\}}", css)
    for h in hits[:3]:
        print("CSS", h[:200])

# global img rules
for h in re.findall(r"img[^{]*\{[^}]+\}", css)[:10]:
    print("img rule:", h[:150])
