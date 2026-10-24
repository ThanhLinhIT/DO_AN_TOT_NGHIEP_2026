"""Sinh bộ icon TL Health (chữ lồng đặc) cho Android, iOS, web. Chạy: python tool/gen_brand_icons.py (cần Pillow)."""
import json
import os
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
BLUE = (0x2B, 0x5A, 0xA8)
MINT = (0x9F, 0xE0, 0xD3)
WHITE = (255, 255, 255)
TL = [(26, 30), (76, 30), (76, 45), (59, 45), (59, 74), (92, 74), (92, 90), (43, 90), (43, 45), (26, 45)]
CROSS = [(72, 50), (80, 50), (80, 58), (88, 58), (88, 66), (80, 66), (80, 74), (72, 74), (72, 66), (64, 66),
         (64, 58), (72, 58)]
SS = 4  # siêu mẫu rồi thu nhỏ cho mịn cạnh


def render(size, *, box=1.0, bg=BLUE, radius=0.0, mono=False):
    """box: tỉ lệ cạnh viewBox 120 so với ảnh (1 = tràn khung). radius: bo góc nền theo tỉ lệ cạnh."""
    n = size * SS
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if bg is not None:
        if radius:
            d.rounded_rectangle([0, 0, n - 1, n - 1], radius=int(n * radius), fill=bg)
        else:
            d.rectangle([0, 0, n, n], fill=bg)
    k = n * box / 120
    off = (n - 120 * k) / 2
    pts = lambda poly: [(off + x * k, off + y * k) for x, y in poly]
    d.polygon(pts(TL), fill=WHITE)
    d.polygon(pts(CROSS), fill=WHITE if mono else MINT)
    return img.resize((size, size), Image.LANCZOS)


def save(img, path, rgb=False):
    path = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    (img.convert('RGB') if rgb else img).save(path, optimize=True)


# Android: icon cũ (bo góc) + adaptive icon (nền màu + tiền cảnh 108dp, hình nằm trong 72dp)
for dpi, s in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
    save(render(s, radius=0.22), f'android/app/src/main/res/mipmap-{dpi}/ic_launcher.png')
    f = s * 108 // 48
    save(render(f, box=72 / 108, bg=None), f'android/app/src/main/res/mipmap-{dpi}/ic_launcher_foreground.png')
    save(render(f, box=72 / 108, bg=None, mono=True), f'android/app/src/main/res/mipmap-{dpi}/ic_launcher_monochrome.png')

# iOS: ảnh vuông tràn khung, không kênh alpha (iOS tự bo góc)
iset = 'ios/Runner/Assets.xcassets/AppIcon.appiconset'
for im in json.load(open(os.path.join(ROOT, iset, 'Contents.json')))['images']:
    px = round(float(im['size'].split('x')[0]) * int(im['scale'][0]))
    save(render(px), f"{iset}/{im['filename']}", rgb=True)

# Web / PWA: hình nằm gọn vùng an toàn 80% nên dùng chung cho maskable
for s in (192, 512):
    save(render(s), f'web/icons/Icon-{s}.png')
    save(render(s), f'web/icons/Icon-maskable-{s}.png')
save(render(180), 'web/icons/apple-touch-icon.png', rgb=True)
save(render(64, radius=0.22), 'web/favicon.png')
# Bản lớn dùng cho tài liệu / cửa hàng
save(render(1024, radius=0.22), 'assets/brand/tl_health_icon.png')
print('done')
