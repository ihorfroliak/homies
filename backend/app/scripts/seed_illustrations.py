"""Drawn interiors for the fictional E2E seed: no camera, no stock, no metadata.

Flat illustrations, so nobody can take one for a photo of a real flat. Three
scenes, coloured from the listing's own seed colour; deterministic.
"""

from __future__ import annotations

import io

from PIL import Image, ImageDraw

RGB = tuple[int, int, int]
W, H = 1200, 900
SCENES = ("living", "bedroom", "kitchen")


def _mix(a: RGB, b: RGB, t: float) -> RGB:
    return (round(a[0] + (b[0] - a[0]) * t), round(a[1] + (b[1] - a[1]) * t), round(a[2] + (b[2] - a[2]) * t))


WHITE: RGB = (255, 255, 255)
INK: RGB = (38, 50, 46)
WOOD: RGB = (201, 160, 118)
LEAF: RGB = (62, 122, 88)


def _room(d: ImageDraw.ImageDraw, base: RGB) -> None:
    d.rectangle((0, 0, W, H), fill=_mix(base, WHITE, 0.62))
    d.rectangle((0, 640, W, H), fill=_mix(WOOD, WHITE, 0.45))
    for i, y in enumerate(range(640, H, 52)):
        d.line((0, y, W, y), fill=_mix(WOOD, WHITE, 0.25), width=3)
        for x in range(-120 + (i % 2) * 150, W, 300):
            d.line((x, y, x, y + 52), fill=_mix(WOOD, WHITE, 0.25), width=3)
    d.rectangle((0, 622, W, 642), fill=WHITE)


def _window(d: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int, base: RGB) -> None:
    d.rectangle((x - 16, y - 16, x + w + 16, y + h + 16), fill=WHITE)
    d.rectangle((x, y, x + w, y + h), fill=(196, 224, 238))
    d.ellipse((x + w - 95, y + 28, x + w - 35, y + 88), fill=(255, 226, 150))
    roofs = _mix(base, INK, 0.38)
    step = w // 5
    for i in range(5):
        left, top = x + i * step, y + h - 90 - (i * 37) % 70
        d.rectangle((left, top, left + step, y + h), fill=_mix(roofs, WHITE, 0.12 * (i % 3)))
        d.polygon(((left, top), (left + step // 2, top - 38), (left + step, top)), fill=_mix((176, 92, 70), WHITE, 0.1 * (i % 2)))
        d.rectangle((left + 14, top + 22, left + 32, top + 46), fill=(255, 238, 190))
    d.rectangle((x + w // 2 - 6, y, x + w // 2 + 6, y + h), fill=WHITE)
    d.rectangle((x - 30, y + h + 14, x + w + 30, y + h + 34), fill=_mix(WHITE, INK, 0.06))


def _plant(d: ImageDraw.ImageDraw, x: int, floor: int) -> None:
    for dx, dy, r in ((0, -250, 58), (-52, -190, 52), (54, -196, 54), (-22, -140, 46), (34, -132, 44)):
        d.line((x, floor - 70, x + dx, floor + dy), fill=_mix(LEAF, INK, 0.3), width=7)
        d.ellipse((x + dx - r, floor + dy - r, x + dx + r, floor + dy + r), fill=_mix(LEAF, WHITE, 0.1 + (r % 5) * 0.05))
    d.polygon(((x - 52, floor - 86), (x + 52, floor - 86), (x + 36, floor), (x - 36, floor)), fill=(214, 128, 94))


def _picture(d: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int, tone: RGB) -> None:
    d.rectangle((x, y, x + w, y + h), fill=INK)
    d.rectangle((x + 9, y + 9, x + w - 9, y + h - 9), fill=_mix(tone, WHITE, 0.78))
    d.ellipse((x + w * 0.28, y + h * 0.24, x + w * 0.74, y + h * 0.62), fill=tone)


def _living(d: ImageDraw.ImageDraw, base: RGB, deep: RGB) -> None:
    _window(d, 110, 120, 390, 330, base)
    _picture(d, 690, 170, 150, 190, deep)
    _picture(d, 870, 210, 120, 150, (222, 164, 86))
    d.ellipse((240, 742, 1010, 872), fill=_mix(base, WHITE, 0.3))
    d.rounded_rectangle((560, 430, 1050, 640), 44, fill=deep)
    d.rounded_rectangle((520, 540, 1090, 710), 40, fill=_mix(deep, WHITE, 0.14))
    d.line((805, 545, 805, 640), fill=deep, width=5)
    d.rounded_rectangle((600, 470, 715, 580), 20, fill=(240, 190, 104))
    d.rounded_rectangle((900, 470, 1015, 580), 20, fill=_mix(base, WHITE, 0.5))
    for x in (570, 1020):
        d.rectangle((x, 708, x + 20, 752), fill=_mix(WOOD, INK, 0.35))
    d.ellipse((430, 738, 720, 806), fill=_mix(WOOD, INK, 0.08))
    d.rectangle((560, 795, 590, 846), fill=_mix(WOOD, INK, 0.3))
    d.rounded_rectangle((520, 716, 560, 760), 8, fill=WHITE)
    _plant(d, 170, 800)


def _bedroom(d: ImageDraw.ImageDraw, base: RGB, deep: RGB) -> None:
    _window(d, 700, 110, 370, 320, base)
    _picture(d, 260, 130, 210, 160, deep)
    d.rounded_rectangle((120, 370, 640, 700), 36, fill=_mix(WOOD, INK, 0.1))
    d.rounded_rectangle((100, 540, 660, 760), 34, fill=WHITE)
    d.rounded_rectangle((160, 480, 360, 590), 32, fill=_mix(WHITE, base, 0.16))
    d.rounded_rectangle((400, 480, 600, 590), 32, fill=_mix(WHITE, base, 0.16))
    d.rounded_rectangle((90, 620, 670, 790), 34, fill=deep)
    d.rounded_rectangle((90, 620, 670, 672), 26, fill=_mix(deep, WHITE, 0.3))
    d.rectangle((740, 600, 880, 780), fill=_mix(WOOD, WHITE, 0.08))
    d.line((740, 690, 880, 690), fill=_mix(WOOD, INK, 0.3), width=5)
    d.rectangle((802, 520, 818, 600), fill=INK)
    d.polygon(((764, 530), (856, 530), (836, 452), (784, 452)), fill=(255, 224, 150))
    _plant(d, 1020, 800)


def _kitchen(d: ImageDraw.ImageDraw, base: RGB, deep: RGB) -> None:
    d.rectangle((0, 330, 760, 520), fill=_mix(base, WHITE, 0.82))
    for x in range(0, 760, 76):
        d.line((x, 330, x, 520), fill=_mix(base, WHITE, 0.55), width=2)
    for y in range(330, 520, 48):
        d.line((0, y, 760, y), fill=_mix(base, WHITE, 0.55), width=2)
    for i in range(4):
        d.rounded_rectangle((i * 190 + 6, 90, i * 190 + 184, 330), 8, fill=deep)
        d.rounded_rectangle((i * 190 + 6, 540, i * 190 + 184, 760), 8, fill=deep)
        d.rounded_rectangle((i * 190 + 70, 300, i * 190 + 120, 310), 4, fill=WOOD)
        d.rounded_rectangle((i * 190 + 70, 562, i * 190 + 120, 572), 4, fill=WOOD)
    d.rectangle((0, 512, 772, 542), fill=_mix(WOOD, WHITE, 0.2))
    d.rounded_rectangle((250, 440, 350, 512), 10, fill=(222, 120, 86))
    d.arc((560, 420, 640, 520), 180, 330, fill=INK, width=10)
    _window(d, 850, 120, 260, 300, base)
    d.ellipse((800, 610, 1160, 676), fill=_mix(WOOD, WHITE, 0.12))
    d.rectangle((968, 660, 992, 830), fill=_mix(WOOD, INK, 0.3))
    d.ellipse((940, 588, 1024, 632), fill=(240, 190, 104))
    d.line((980, 0, 980, 60), fill=INK, width=5)
    d.pieslice((900, 20, 1060, 150), 180, 360, fill=INK)


def interior(rgb: RGB, scene: str) -> bytes:
    """One JPEG of a drawn room. `scene` is one of SCENES."""
    image = Image.new("RGB", (W, H), rgb)
    draw = ImageDraw.Draw(image)
    deep = _mix(rgb, (32, 78, 74), 0.6)
    _room(draw, rgb)
    {"living": _living, "bedroom": _bedroom, "kitchen": _kitchen}[scene](draw, rgb, deep)
    out = io.BytesIO()
    image.save(out, "JPEG", quality=86)
    return out.getvalue()
