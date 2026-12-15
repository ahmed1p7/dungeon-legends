#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""توليد أيقونة Dungeon Legends (pixel art) بشكل حتمي — بدون ملفات صور ثنائية في git،
حتى تتطابق الأيقونة بين البناء المحلي وبناء CI."""
import os
import sys

try:
    from PIL import Image, ImageDraw
except ImportError:
    sys.exit("Pillow مفقود — نفّذ: pip install pillow")

S = 64
HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.normpath(os.path.join(HERE, "..", "res"))
DENSITIES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
RESAMPLE = getattr(Image, "LANCZOS", None) or getattr(Image, "ANTIALIAS", None)

GOLD = (230, 172, 66, 255)
GOLD_DK = (196, 138, 40, 255)
BLADE = (232, 241, 250, 255)
BLADE_DK = (159, 180, 200, 255)
GRIP = (122, 74, 43, 255)
GRIP_DK = (94, 56, 32, 255)
STONE = (74, 90, 110, 255)
STONE_DK = (58, 72, 90, 255)
MORTAR = (38, 48, 61, 255)
DARK = (6, 9, 15, 255)
FLOOR = (18, 26, 34, 255)
FLAME = (255, 155, 61, 255)
FLAME_HI = (255, 224, 138, 255)
TORCH = (94, 56, 32, 255)

img = Image.new("RGBA", (S, S), DARK)
d = ImageDraw.Draw(img)

def px(x, y, w=1, h=1, c=DARK):
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=c)

# 1) تدرج الخلفية
for y in range(S):
    t = y / (S - 1)
    px(0, y, S, 1, (int(14 - 8 * t), int(22 - 12 * t), int(38 - 20 * t), 255))

# 2) توهج دافئ خلف السيف
glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
for r, a in [(28, 26), (22, 34), (16, 44), (11, 58), (7, 78)]:
    gd.ellipse([32 - r, 32 - r, 32 + r, 32 + r], fill=(255, 186, 92, a))
img = Image.alpha_composite(img, glow)
d = ImageDraw.Draw(img)

# 3) بوابة الدنجن الحجرية
px(8, 10, 48, 6, STONE)          # العارضة العلوية
px(8, 10, 48, 1, STONE_DK)
px(8, 15, 48, 1, MORTAR)
px(8, 16, 6, 40, STONE)          # العمود الأيسر
px(50, 16, 6, 40, STONE)         # العمود الأيمن
px(14, 16, 1, 40, MORTAR)        # الحافة الداخلية
px(49, 16, 1, 40, MORTAR)
for yy in range(20, 56, 6):     # خطوط الطوب
    px(8, yy, 6, 1, MORTAR)
    px(50, yy, 6, 1, MORTAR)
    px(10, yy + 3, 2, 2, MORTAR)
    px(52, yy + 3, 2, 2, MORTAR)

# 4) فتحة البوابة الداكنة وأرضيتها
px(15, 16, 34, 40, DARK)
px(15, 48, 34, 8, FLOOR)
for x, y in [(20, 52), (28, 54), (38, 51), (44, 53)]:
    px(x, y, 1, 1, FLAME_HI)

# 5) السيف (سنّه مغروس في الأرض)
px(31, 8, 2, 2, GOLD)                        # الرأس
px(30, 10, 4, 7, GRIP)                       # القبضة
px(30, 11, 4, 1, GRIP_DK)
px(30, 14, 4, 1, GRIP_DK)
px(23, 17, 18, 3, GOLD)                      # واقي اليد
px(23, 19, 18, 1, GOLD_DK)
px(21, 18, 2, 1, GOLD_DK)
px(41, 18, 2, 1, GOLD_DK)
px(30, 20, 1, 26, BLADE_DK)                  # النصل
px(31, 20, 2, 26, BLADE)
px(33, 20, 1, 26, BLADE_DK)
px(30, 46, 4, 1, BLADE_DK)                  # بداية السن
px(31, 47, 2, 1, BLADE)
px(31, 48, 1, 2, BLADE_DK)                  # رأس السن

# 6) شعلا المشاعل على العمودين
for tx in (10, 50):
    px(tx, 24, 3, 4, FLAME)
    px(tx + 1, 25, 1, 2, FLAME_HI)
    px(tx + 1, 28, 1, 3, TORCH)

# 7) لمسة ضوء على العارضة
for x in range(10, 54, 7):
    px(x, 10, 3, 1, (120, 150, 180, 255))

big = img.resize((512, 512), Image.NEAREST)
for name, size in DENSITIES.items():
    folder = os.path.join(RES, "mipmap-" + name)
    os.makedirs(folder, exist_ok=True)
    big.resize((size, size), RESAMPLE).save(os.path.join(folder, "ic_launcher.png"))

print("icon OK ->", RES)
