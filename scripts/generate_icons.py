"""Gera os ícones PNG do app a partir da mesma marca usada na interface.

Uso:  python scripts/generate_icons.py
Requer Pillow. O desenho é feito com supersampling para bordas suaves.
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "icons"

GREEN = "#2D624B"
CREAM = "#FBF8F1"
TERRACOTTA = "#DD8A5F"

# Geometria da marca no viewBox 40 x 40 (mesma de js/icons.js).
ARC_CX, ARC_CY = 18.983, 20.0
ARC_R = 10.5
ARC_W = 4.4
ARC_START = 48.86  # graus, sentido horário a partir de 3h (Pillow)
ARC_END = 311.14
DOT_CX, DOT_CY, DOT_R = 29.2, 20.0, 2.7


def draw_brand(
    size: int,
    *,
    scale: float = 1.0,
    rounded_background: bool = True,
    background: str = GREEN,
    ss: int = 4,
) -> Image.Image:
    """Desenha a marca em um quadrado `size` x `size`."""
    big = size * ss
    image = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    # Fundo
    if rounded_background:
        radius = 12.5 / 40 * big
        draw.rounded_rectangle((0, 0, big - 1, big - 1), radius=radius, fill=background)
    else:
        draw.rectangle((0, 0, big, big), fill=background)

    # Conteúdo (centralizado e escalado)
    unit = big / 40.0 * scale
    offset = (big - 40.0 * unit) / 2.0

    def px(x: float, y: float) -> tuple[float, float]:
        return (offset + x * unit, offset + y * unit)

    # Arco em "C": o Pillow desenha o traço para dentro da caixa, então
    # somamos metade da espessura ao raio externo.
    outer = ARC_R + ARC_W / 2.0
    x0, y0 = px(ARC_CX - outer, ARC_CY - outer)
    x1, y1 = px(ARC_CX + outer, ARC_CY + outer)
    draw.arc((x0, y0, x1, y1), start=ARC_START, end=ARC_END, fill=CREAM, width=max(1, round(ARC_W * unit)))

    # Pontas arredondadas
    cap_r = ARC_W / 2.0
    for angle in (ARC_START, ARC_END):
        rad = math.radians(angle)
        ex = ARC_CX + ARC_R * math.cos(rad)
        ey = ARC_CY + ARC_R * math.sin(rad)
        cx, cy = px(ex, ey)
        r = cap_r * unit
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=CREAM)

    # Ponto terracota
    cx, cy = px(DOT_CX, DOT_CY)
    r = DOT_R * unit
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=TERRACOTTA)

    return image.resize((size, size), Image.Resampling.LANCZOS)


def save(image: Image.Image, name: str, *, opaque: bool = False) -> None:
    path = OUT / name
    if opaque:
        flat = Image.new("RGB", image.size, GREEN)
        flat.paste(image, mask=image.split()[3])
        flat.save(path, "PNG", optimize=True)
    else:
        image.save(path, "PNG", optimize=True)
    print(f"gerado {path.relative_to(ROOT)} ({path.stat().st_size} bytes)")


FAVICON_SVG = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <rect width="40" height="40" rx="12.5" fill="{GREEN}"/>
  <path d="M25.9 12.1a10.5 10.5 0 1 0 0 15.8" fill="none" stroke="{CREAM}" stroke-width="4.4" stroke-linecap="round"/>
  <circle cx="29.2" cy="20" r="2.7" fill="{TERRACOTTA}"/>
</svg>
"""


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)

    save(draw_brand(192), "icon-192.png")
    save(draw_brand(512), "icon-512.png")

    # Maskable: fundo inteiro e conteúdo dentro da zona segura (~80%).
    save(draw_brand(512, scale=0.74, rounded_background=False), "icon-maskable-512.png")

    # Apple touch icon: opaco, sem cantos transparentes (o iOS aplica a máscara).
    save(draw_brand(180), "apple-touch-icon.png", opaque=True)

    favicon = OUT / "favicon.svg"
    favicon.write_text(FAVICON_SVG, encoding="utf-8", newline="\n")
    print(f"gerado {favicon.relative_to(ROOT)} ({favicon.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
