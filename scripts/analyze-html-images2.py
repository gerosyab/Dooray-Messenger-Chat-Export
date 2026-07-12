import re
from pathlib import Path

html = Path(r"C:/Users/owner/Downloads/dooray-4306018180950213337-2026-07-10T06-36-06.html").read_text(
    encoding="utf-8", errors="replace"
)

# isThumb urls in body (after </style>)
body = html.split("</head>", 1)[-1] if "</head>" in html else html
urls = re.findall(r'https://[^"\')\s>]+isThumb[^"\')\s>]*', body)
print("isThumb urls in body:", len(urls))
for u in urls[:10]:
    print(" ", u[:160])

# data-src with file
ds = re.findall(r'data-src="([^"]+)"', body)
print("\ndata-src count", len(ds))
for u in ds:
    if "profile" in u or "emoji" in u:
        continue
    print(" ", u[:180])

# inline style background with url
bgs = re.findall(r'style="[^"]*background[^"]*"', body)
print("\ninline bg styles", len(bgs))
for s in bgs[:15]:
    if "url" in s or "image" in s:
        print(s[:250])

# elements with sc-eqIVtm (avatar wrapper) - check attachment image wrappers
# search class patterns for image attachments
for pat in [r'class="[^"]*image[^"]*"', r'class="[^"]*thumb[^"]*"', r'class="[^"]*attach[^"]*"', r'class="[^"]*preview[^"]*"']:
    hits = re.findall(pat, body, re.I)
    uniq = sorted(set(hits))
    print(f"\n{pat}: {len(uniq)} unique")
    for h in uniq[:8]:
        print(" ", h)

# find img inside data-logid blocks with png base64 dimensions AEAAA = 64x64?
png_imgs = re.findall(r'<img src="data:image/png;base64,[^"]{0,80}', body)
print("\npng img prefixes", len(png_imgs))
for p in png_imgs[:5]:
    print(p)

# look for width/height on attachment containers
wh = re.findall(r'width="(\d+px)"[^>]{0,80}data-src="([^"]+)"', body)
print("\nwidth+data-src pairs", len(wh))
for w, u in wh[:20]:
    print(w, u[:120])
