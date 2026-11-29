"""Regenerates the app icons from the tarte.eat logo (M9.2-03).

Sources (1500px): brand/logo-source.webp (transparent), brand/logo-bg-source.webp (orange).
Run: python3 scripts/brand-icons.py   (needs Pillow)
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ORANGE = (255, 136, 1, 255)
logo = Image.open(ROOT / 'brand/logo-source.webp').convert('RGBA')
logo_bg = Image.open(ROOT / 'brand/logo-bg-source.webp').convert('RGBA')


def fit(img: Image.Image, size: int) -> Image.Image:
    return img.resize((size, size), Image.LANCZOS)


def maskable(size: int) -> Image.Image:
    # Android crops to a circle/squircle: keep the cake inside the central 72%
    canvas = Image.new('RGBA', (size, size), ORANGE)
    inner = int(size * 0.72)
    canvas.alpha_composite(fit(logo, inner), ((size - inner) // 2, (size - inner) // 2))
    return canvas


icons = ROOT / 'public/icons'
for s in (192, 512):
    fit(logo_bg, s).save(icons / f'icon-{s}.png', optimize=True)
    maskable(s).save(icons / f'maskable-{s}.png', optimize=True)
fit(logo_bg, 180).convert('RGB').save(icons / 'apple-touch-icon-180.png', optimize=True)

brand = ROOT / 'public/brand'
for s in (64, 128, 512):
    fit(logo, s).save(brand / f'logo-{s}.png', optimize=True)
fit(logo, 48).save(ROOT / 'public/favicon.png', optimize=True)
print('ok')
