#!/usr/bin/env python3
"""يبني og.png (1200x630) من نفس فن اللعبة.

قاعدة مهمة: صورة الشارع بتتحط مرة واحدة بعرض الكارت كامل، من غير أي قلب،
عشان لافتات المحلات (الأمل / مكتبة النور / خيرات البلد) تفضل مقروءة زي ما هي
في الصورة الأصلية. لو حد عدّل هنا وحطّ قلب للبانل، اللافتات هتطلع مقلوبة.
"""
import base64, io, re, sys
from PIL import Image, ImageDraw

SRC = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'og.png'
W, H = 1200, 630

html = open(SRC, encoding='utf-8').read()
imgs = [base64.b64decode(b) for _, b in re.findall(r'data:image/([a-z]+);base64,([A-Za-z0-9+/=]+)', html)]
street = Image.open(io.BytesIO(imgs[0])).convert('RGB')
bus = Image.open(io.BytesIO(imgs[1])).convert('RGBA')
people = [Image.open(io.BytesIO(imgs[i])).convert('RGBA') for i in (4, 5, 6, 7)]

card = Image.new('RGB', (W, H), (233, 224, 208))

# 1) الشارع: بانل واحد بعرض الكارت، من غير قلب
sw = W
sh = round(street.height * sw / street.width)
band = street.resize((sw, sh), Image.LANCZOS)
WALK, ROAD = 44, 152           # الرصيف والطريق
top = H - ROAD - WALK - sh     # ممكن يبقى سالب: بنقص من فوق الصورة شوية
card.paste(band.crop((0, max(0, -top), sw, sh + min(0, top))), (0, max(top, 0)))
street_bottom = max(top, 0) + sh + min(0, top)

d = ImageDraw.Draw(card, 'RGBA')
# 2) الرصيف
walk_top = street_bottom - 6
d.rectangle([0, walk_top, W, walk_top + WALK], fill=(230, 219, 198, 255))
d.rectangle([0, walk_top, W, walk_top + 3], fill=(214, 200, 176, 255))
d.rectangle([0, walk_top + WALK - 5, W, walk_top + WALK], fill=(196, 181, 157, 255))
# 3) الأسفلت
road_top = walk_top + WALK
d.rectangle([0, road_top, W, H], fill=(72, 73, 74, 255))
d.rectangle([0, road_top, W, road_top + 4], fill=(96, 97, 98, 255))
for x in range(-40, W, 150):
    d.rectangle([x, road_top + 74, x + 84, road_top + 82], fill=(224, 219, 203, 235))
d.rectangle([0, H - 10, W, H], fill=(58, 59, 60, 255))

# 4) الميكروباص على الطريق
bh = 146
bw = round(bus.width * bh / bus.height)
bus_r = bus.resize((bw, bh), Image.LANCZOS)
bus_x, bus_y = W - bw - 30, H - 8 - bh
d.ellipse([bus_x + 10, bus_y + bh - 10, bus_x + bw - 10, bus_y + bh + 6], fill=(40, 41, 42, 110))
card.paste(bus_r, (bus_x, bus_y), bus_r)

# 5) واقف مستني على الرصيف
ph = 96
for i, p in enumerate(people[:2]):
    pw = round(p.width * ph / p.height)
    pr = p.resize((pw, ph), Image.LANCZOS)
    px, py = 172 + i * 58, walk_top + WALK - 6 - ph
    d.ellipse([px - 4, py + ph - 6, px + pw + 4, py + ph + 3], fill=(120, 106, 86, 90))
    card.paste(pr, (px, py), pr)

card.save(OUT, 'PNG', optimize=True)
print('og.png', card.size, 'street band y', top, '->', street_bottom, 'bus', bw, 'x', bh)
