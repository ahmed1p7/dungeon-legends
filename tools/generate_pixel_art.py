#!/usr/bin/env python3
"""
100% Original High-Detail Soul Knight-style Pixel Art Generator for Dungeon Legends.
v2 Upgrade:
- Richer multi-tone chibi shading (specular + midtone + shadow + rim highlight)
- 6 adorable animated Hub NPCs (Blacksmith, Merchant, Skill Trainer, Pet Keeper, Fortune Teller, Wardrobe)
- 4-frame animated Bosses (P1 idle A/B + P2 enraged A/B with glowing aura/horns/flames)
- Crisp FX sprite sheet (sk_fx.png: muzzle flash, explosion burst, hit spark, freeze crystal, shield pulse)
- Enhanced 4-biome tilesets with glowing mushrooms, ice crystals, lava veins, gold trim & royal carpet
- Upgraded weapon silhouettes with metallic sheen, energy cores & rarity glow ready
Zero external assets copied — every pixel is generated procedurally here.
"""
import json
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'assets', 'pixel', 'sheets')
os.makedirs(OUT_DIR, exist_ok=True)

OUTLINE = (20, 14, 28, 255)
WHITE = (255, 255, 255, 255)
BLACK = (18, 13, 24, 255)
TRANS = (0, 0, 0, 0)


def hex_c(h, a=255):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def shade(c, factor):
    return (
        max(0, min(255, int(c[0] * factor))),
        max(0, min(255, int(c[1] * factor))),
        max(0, min(255, int(c[2] * factor))),
        c[3] if len(c) > 3 else 255,
    )


def mix(c1, c2, t):
    return (
        int(c1[0] + (c2[0] - c1[0]) * t),
        int(c1[1] + (c2[1] - c1[1]) * t),
        int(c1[2] + (c2[2] - c1[2]) * t),
        int(c1[3] + (c2[3] - c1[3]) * t),
    )


def auto_outline(img, color=OUTLINE):
    w, h = img.size
    src = img.load()
    out = img.copy()
    dst = out.load()
    for y in range(h):
        for x in range(w):
            if src[x, y][3] > 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3] > 200:
                    dst[x, y] = color
                    break
    return out


def rect(d, x0, y0, x1, y1, c):
    d.rectangle([x0, y0, x1, y1], fill=c)


def oval(d, x0, y0, x1, y1, c):
    d.ellipse([x0, y0, x1, y1], fill=c)


def px(d, x, y, c):
    d.point((x, y), fill=c)


def make_chibi_hero(spec, frame):
    """32x32 rich Soul Knight-style chibi character (head ~60% of body)."""
    img = Image.new('RGBA', (32, 32), TRANS)
    d = ImageDraw.Draw(img)

    bob = 1 if frame in (1, 3) else 0
    lleg = -1 if frame == 2 else (1 if frame == 3 else 0)
    rleg = -lleg

    body_c = hex_c(spec['body'])
    body_l = shade(body_c, 1.22)
    body_d = shade(body_c, 0.72)
    head_c = hex_c(spec['head'])
    head_l = shade(head_c, 1.25)
    head_d = shade(head_c, 0.76)
    skin_c = hex_c(spec.get('skin', '#ffdfb8'))
    skin_d = shade(skin_c, 0.88)
    acc_c = hex_c(spec['accent'])
    acc_l = shade(acc_c, 1.28)
    eye_c = hex_c(spec.get('eye', '#1c1626'))
    boot_c = hex_c(spec.get('boot', '#3b2b26'))

    # Flowing cape / scarf / quiver
    if spec.get('cape'):
        cc = hex_c(spec['cape'])
        cd = shade(cc, 0.68)
        sway = 1 if frame in (2, 3) else 0
        rect(d, 6 - sway, 17 + bob, 11, 27 + bob, cd)
        rect(d, 7 - sway, 18 + bob, 10, 25 + bob, cc)
        rect(d, 21, 17 + bob, 25 + sway, 26 + bob, cd)
        rect(d, 21, 18 + bob, 24 + sway, 24 + bob, cc)

    # Stubby chibi legs & boots with highlight
    rect(d, 11, 25 + lleg, 14, 29, body_d)
    rect(d, 18, 25 + rleg, 21, 29, body_d)
    rect(d, 10, 27 + lleg, 14, 29, boot_c)
    rect(d, 18, 27 + rleg, 22, 29, boot_c)
    px(d, 11, 27 + lleg, shade(boot_c, 1.35))
    px(d, 19, 27 + rleg, shade(boot_c, 1.35))

    # Torso with chest highlight + belt + buckle
    rect(d, 9, 18 + bob, 23, 26 + bob, body_c)
    rect(d, 10, 18 + bob, 15, 21 + bob, body_l)
    rect(d, 9, 23 + bob, 23, 26 + bob, body_d)
    # Shoulder pads
    rect(d, 8, 18 + bob, 11, 21 + bob, acc_c)
    rect(d, 21, 18 + bob, 24, 21 + bob, acc_c)
    px(d, 9, 18 + bob, acc_l)
    px(d, 22, 18 + bob, acc_l)
    # Belt
    rect(d, 9, 22 + bob, 23, 23 + bob, acc_c)
    rect(d, 15, 22 + bob, 17, 23 + bob, WHITE)

    # Big expressive chibi head (~14px)
    rect(d, 8, 6 + bob, 24, 18 + bob, head_c)
    rect(d, 9, 5 + bob, 23, 6 + bob, head_l)
    rect(d, 8, 17 + bob, 24, 19 + bob, head_d)
    # Specular sheen
    rect(d, 10, 6 + bob, 15, 8 + bob, head_l)
    px(d, 11, 6 + bob, WHITE)

    # Face window / visor / mask / goggles
    face_type = spec.get('face', 'open')
    if face_type == 'visor':
        rect(d, 9, 11 + bob, 23, 16 + bob, BLACK)
        rect(d, 11, 12 + bob, 14, 15 + bob, eye_c)
        rect(d, 18, 12 + bob, 21, 15 + bob, eye_c)
        rect(d, 12, 12 + bob, 13, 13 + bob, WHITE)
        rect(d, 19, 12 + bob, 20, 13 + bob, WHITE)
        # Metallic chin slit
        rect(d, 11, 17 + bob, 21, 17 + bob, shade(head_c, 0.6))
        px(d, 14, 17 + bob, acc_c)
        px(d, 18, 17 + bob, acc_c)
    elif face_type == 'mask':
        rect(d, 10, 10 + bob, 22, 16 + bob, skin_c)
        rect(d, 10, 14 + bob, 22, 17 + bob, body_d)
        rect(d, 10, 14 + bob, 22, 14 + bob, acc_c)
        rect(d, 11, 12 + bob, 14, 13 + bob, eye_c)
        rect(d, 18, 12 + bob, 21, 13 + bob, eye_c)
        px(d, 13, 12 + bob, WHITE)
        px(d, 20, 12 + bob, WHITE)
    elif face_type == 'goggles':
        rect(d, 10, 11 + bob, 22, 17 + bob, skin_c)
        rect(d, 10, 16 + bob, 22, 17 + bob, skin_d)
        rect(d, 8, 9 + bob, 15, 13 + bob, acc_c)
        rect(d, 17, 9 + bob, 24, 13 + bob, acc_c)
        rect(d, 15, 10 + bob, 17, 12 + bob, shade(acc_c, 0.7))
        rect(d, 9, 10 + bob, 14, 12 + bob, hex_c('#42f5ff'))
        rect(d, 18, 10 + bob, 23, 12 + bob, hex_c('#42f5ff'))
        rect(d, 10, 10 + bob, 11, 11 + bob, WHITE)
        rect(d, 19, 10 + bob, 20, 11 + bob, WHITE)
        rect(d, 14, 15 + bob, 18, 15 + bob, hex_c('#7a4b32'))
    else:
        rect(d, 10, 10 + bob, 22, 17 + bob, skin_c)
        rect(d, 10, 16 + bob, 22, 17 + bob, skin_d)
        # Cute big Soul Knight eyes
        rect(d, 11, 12 + bob, 14, 15 + bob, eye_c)
        rect(d, 18, 12 + bob, 21, 15 + bob, eye_c)
        px(d, 12, 12 + bob, WHITE)
        px(d, 19, 12 + bob, WHITE)
        px(d, 13, 14 + bob, shade(eye_c, 1.8) if eye_c[0] < 100 else WHITE)
        px(d, 20, 14 + bob, shade(eye_c, 1.8) if eye_c[0] < 100 else WHITE)
        if spec.get('blush'):
            rect(d, 10, 15 + bob, 11, 15 + bob, hex_c('#ff8aa0'))
            rect(d, 21, 15 + bob, 22, 15 + bob, hex_c('#ff8aa0'))
        if spec.get('beard'):
            rect(d, 11, 16 + bob, 21, 19 + bob, hex_c('#f0f4f8'))
            rect(d, 13, 19 + bob, 19, 20 + bob, hex_c('#cbd5e1'))

    # Distinctive headgear
    hat = spec.get('hat')
    if hat == 'plume':
        rect(d, 13, 0 + bob, 18, 5 + bob, acc_c)
        rect(d, 12, 1 + bob, 16, 4 + bob, acc_l)
        rect(d, 15, 3 + bob, 17, 6 + bob, hex_c('#ff4f5e'))
        px(d, 14, 0 + bob, WHITE)
    elif hat == 'hood':
        rect(d, 7, 5 + bob, 25, 10 + bob, head_c)
        rect(d, 6, 8 + bob, 9, 17 + bob, head_d)
        rect(d, 23, 8 + bob, 26, 17 + bob, head_d)
        rect(d, 11, 3 + bob, 21, 5 + bob, head_l)
        rect(d, 14, 2 + bob, 18, 3 + bob, acc_c)
    elif hat == 'wizard':
        rect(d, 4, 6 + bob, 28, 8 + bob, head_c)
        rect(d, 8, 3 + bob, 24, 6 + bob, head_c)
        rect(d, 11, 1 + bob, 21, 3 + bob, head_l)
        rect(d, 14, 0 + bob, 18, 1 + bob, head_l)
        rect(d, 7, 5 + bob, 25, 6 + bob, acc_c)
        rect(d, 15, 2 + bob, 17, 4 + bob, hex_c('#ffe761'))
        px(d, 16, 3 + bob, WHITE)
    elif hat == 'assassin':
        rect(d, 9, 4 + bob, 23, 7 + bob, hex_c('#2a2438'))
        rect(d, 7, 7 + bob, 25, 9 + bob, acc_c)
        rect(d, 22, 8 + bob, 28, 11 + bob, acc_c)
        rect(d, 25, 11 + bob, 29, 13 + bob, shade(acc_c, 0.72))
        px(d, 11, 7 + bob, WHITE)
    elif hat == 'elf':
        rect(d, 4, 12 + bob, 8, 14 + bob, skin_c)
        rect(d, 24, 12 + bob, 28, 14 + bob, skin_c)
        rect(d, 8, 4 + bob, 24, 7 + bob, acc_c)
        rect(d, 14, 2 + bob, 18, 5 + bob, hex_c('#ffe169'))
        px(d, 16, 3 + bob, WHITE)
    elif hat == 'halo':
        rect(d, 10, 1 + bob, 22, 3 + bob, hex_c('#ffe66d'))
        rect(d, 11, 2 + bob, 21, 2 + bob, TRANS)
        rect(d, 8, 5 + bob, 24, 8 + bob, WHITE)
        rect(d, 14, 6 + bob, 18, 7 + bob, acc_c)
    elif hat == 'horns':
        rect(d, 6, 4 + bob, 9, 9 + bob, hex_c('#f5efe0'))
        rect(d, 4, 1 + bob, 7, 5 + bob, WHITE)
        rect(d, 23, 4 + bob, 26, 9 + bob, hex_c('#f5efe0'))
        rect(d, 25, 1 + bob, 28, 5 + bob, WHITE)
        rect(d, 9, 4 + bob, 23, 7 + bob, hex_c('#8e2230'))
    elif hat == 'helmet_eng':
        rect(d, 7, 4 + bob, 25, 8 + bob, head_c)
        rect(d, 11, 2 + bob, 21, 4 + bob, acc_c)
        rect(d, 15, 0 + bob, 17, 2 + bob, hex_c('#ff5e5e'))
    elif hat == 'merchant':
        rect(d, 6, 4 + bob, 26, 8 + bob, acc_c)
        rect(d, 10, 2 + bob, 22, 5 + bob, acc_l)
        rect(d, 15, 4 + bob, 17, 6 + bob, hex_c('#ff425e'))
    elif hat == 'blacksmith':
        rect(d, 8, 4 + bob, 24, 8 + bob, hex_c('#6e3b2b'))
        rect(d, 9, 6 + bob, 23, 7 + bob, hex_c('#ff7043'))
    elif hat == 'crystal':
        oval(d, 10, 1 + bob, 22, 9 + bob, acc_c)
        px(d, 14, 3 + bob, WHITE)

    return auto_outline(img)


HERO_SPECS = {
    'knight':    dict(head='#d4e1f0', body='#3a96ff', accent='#ffd54f', face='visor', eye='#5ce1ff', hat='plume', cape='#e04f5f'),
    'rogue':     dict(head='#344261', body='#4c5f8a', accent='#ff5d73', face='open', eye='#181422', hat='hood', cape='#b23a48', blush=True),
    'wizard':    dict(head='#5a3ea8', body='#7b5cd6', accent='#ffd54f', face='open', eye='#42f5e6', hat='wizard', cape='#3d2875'),
    'assassin':  dict(head='#221e33', body='#3a3153', accent='#ff3d5a', face='mask', eye='#ff4b6e', hat='assassin', cape='#ff3d5a'),
    'elf':       dict(head='#f0cf65', body='#2ea86e', accent='#7ef08a', face='open', eye='#1e5136', hat='elf', cape='#1f7d52', blush=True),
    'priestess': dict(head='#f7e7b8', body='#fff6dc', accent='#ffd15c', face='open', eye='#3a64c8', hat='halo', cape='#7ec8ff', blush=True),
    'berserker': dict(head='#6e252e', body='#b8323f', accent='#ffae42', face='open', eye='#ffea61', hat='horns', cape='#4a171e', boot='#2b1815'),
    'engineer':  dict(head='#f5b83d', body='#d47f2a', accent='#5ce1ff', face='goggles', hat='helmet_eng', boot='#3e2d24'),
    'marksman':  dict(head='#4a5d3a', body='#6b8a4f', accent='#ffd54f', face='goggles', eye='#a8ff60', hat='elf', boot='#2d2418'),
    'necromancer': dict(head='#2a2438', body='#4a3a66', accent='#ce93d8', face='open', eye='#9c6eff', hat='hood', cape='#1d1628'),
    'chrono':    dict(head='#1e3a5e', body='#2e6ea8', accent='#42f5ff', face='visor', eye='#42f5ff', hat='wizard', cape='#12304d'),
    'phantom':   dict(head='#d8e4f0', body='#a8b8d0', accent='#e040fb', face='mask', eye='#ce93d8', hat='hood', cape='#8a92c8'),
}

# Hero skins — palette-swapped variants drawn as extra sheet rows.
# Sprite key: hero_<heroId>_<skinId>
HERO_SKIN_SPECS = {
    'knight': [
        ('crimson', dict(head='#f0d0d0', body='#b8323f', accent='#ffd54f', face='visor', eye='#ff8a80', hat='plume', cape='#3a96ff')),
        ('jade',    dict(head='#d0f0dc', body='#2ea86e', accent='#ffe169', face='visor', eye='#a8ff60', hat='plume', cape='#1f5e46')),
        ('blaze',   dict(head='#3d1a12', body='#e2582a', accent='#ffd54f', face='visor', eye='#ffcf4f', hat='plume', cape='#ff8a00')),
    ],
    'rogue': [
        ('shadow',  dict(head='#1c2230', body='#2b3450', accent='#5ce1ff', face='open', eye='#a8f0ff', hat='hood', cape='#3d2875', blush=True)),
        ('gilded',  dict(head='#3d2f18', body='#8a6a2f', accent='#ffd54f', face='open', eye='#ffe082', hat='hood', cape='#b8860b', blush=True)),
        ('ninja',   dict(head='#1a1a24', body='#3d3d52', accent='#e0405f', face='mask', eye='#ff5d73', hat='hood', cape='#7a1c2e')),
    ],
    'wizard': [
        ('frost',   dict(head='#2a4a7a', body='#4f8ad6', accent='#d8f0ff', face='open', eye='#a8f0ff', hat='wizard', cape='#1f3d66')),
        ('ember',   dict(head='#7a2a1e', body='#d65a3a', accent='#ffcf4f', face='open', eye='#ffab40', hat='wizard', cape='#5e1a0c')),
    ],
    'assassin': [
        ('venom',   dict(head='#1e2a1c', body='#3a5230', accent='#a5ff73', face='mask', eye='#c8ff8a', hat='assassin', cape='#2e7d32')),
        ('royal',   dict(head='#2a1e40', body='#4f3a7a', accent='#ce93d8', face='mask', eye='#e040fb', hat='assassin', cape='#9c27b0')),
    ],
    'elf': [
        ('moon',    dict(head='#d0d8f0', body='#5c6bc0', accent='#b3e5fc', face='open', eye='#29513c', hat='elf', cape='#3949ab', blush=True)),
        ('sunset',  dict(head='#f0b890', body='#e5734f', accent='#ffd180', face='open', eye='#6e3b1e', hat='elf', cape='#bf360c', blush=True)),
    ],
    'priestess': [
        ('dawn',    dict(head='#f7d0c0', body='#ffd8b0', accent='#ff9e80', face='open', eye='#c85c3a', hat='halo', cape='#ff8a65', blush=True)),
        ('twilight', dict(head='#c8b8f0', body='#e0d4ff', accent='#9c6eff', face='open', eye='#5a3ea8', hat='halo', cape='#7986cb', blush=True)),
        ('pharaoh', dict(head='#e8d59a', body='#f2e6c2', accent='#2ea0a8', face='open', eye='#1d5a60', hat='merchant', cape='#2ea0a8', blush=True)),
    ],
    'berserker': [
        ('obsidian', dict(head='#26262e', body='#4a4a58', accent='#ff5252', face='open', eye='#ff8a80', hat='horns', cape='#181820', boot='#1a1a22')),
        ('goldhide', dict(head='#8a5a1e', body='#c88a2e', accent='#fff59d', face='open', eye='#ffea61', hat='horns', cape='#5e3a0c', boot='#3d2b12')),
    ],
    'engineer': [
        ('toxic',   dict(head='#a8c84f', body='#7a9e2e', accent='#ffea00', face='goggles', hat='helmet_eng', boot='#2b3618')),
        ('arctic',  dict(head='#e0e8f0', body='#9fb3c8', accent='#42f5ff', face='goggles', hat='helmet_eng', boot='#3d4b5c')),
        ('astro',   dict(head='#e8ecf4', body='#c8d4e6', accent='#ff7043', face='goggles', hat='helmet_eng', boot='#42506a')),
    ],
}

NPC_SPECS = {
    'blacksmith':     dict(head='#7d4f38', body='#523328', accent='#ff7043', face='open', eye='#181422', hat='blacksmith', beard=True),
    'merchant':       dict(head='#4c6b9c', body='#f5b83d', accent='#ffd54f', face='open', eye='#181422', hat='merchant', beard=True),
    'skill_trainer':  dict(head='#2a7a5c', body='#45b88a', accent='#7ef08a', face='mask', eye='#fff59d', hat='assassin'),
    'pet_keeper':     dict(head='#f2a9b8', body='#5ce1ff', accent='#ffd54f', face='open', eye='#1e3d59', hat='elf', blush=True),
    'fortune_teller': dict(head='#5a2a82', body='#8f3ec4', accent='#ffd54f', face='open', eye='#ff80ab', hat='crystal'),
    'wardrobe':       dict(head='#e55982', body='#ff80ab', accent='#ffe066', face='open', eye='#2d1636', hat='halo', blush=True),
}


def make_turret(frame):
    img = Image.new('RGBA', (24, 24), TRANS)
    d = ImageDraw.Draw(img)
    bob = 1 if frame == 1 else 0
    rect(d, 4, 16, 19, 21, hex_c('#3d4b5c'))
    rect(d, 6, 17, 17, 19, hex_c('#687a91'))
    rect(d, 7, 13, 16, 17, hex_c('#f5b83d'))
    rect(d, 6, 7 + bob, 16, 14 + bob, hex_c('#a8bccf'))
    rect(d, 7, 7 + bob, 13, 9 + bob, hex_c('#d8e6f5'))
    rect(d, 15, 9 + bob, 22, 12 + bob, hex_c('#435061'))
    rect(d, 9, 9 + bob, 12, 11 + bob, hex_c('#5ce1ff'))
    if frame == 1:
        oval(d, 20, 8, 23, 13, hex_c('#fff176'))
    return auto_outline(img)


def make_pet(kind, frame):
    img = Image.new('RGBA', (20, 20), TRANS)
    d = ImageDraw.Draw(img)
    bob = 1 if frame == 1 else 0
    if kind == 'cat':
        rect(d, 5, 7 + bob, 15, 15 + bob, hex_c('#f7a859'))
        rect(d, 6, 8 + bob, 12, 11 + bob, hex_c('#ffd29d'))
        rect(d, 5, 4 + bob, 8, 7 + bob, hex_c('#f7a859'))
        rect(d, 12, 4 + bob, 15, 7 + bob, hex_c('#f7a859'))
        px(d, 6, 5 + bob, hex_c('#ff8fa3'))
        px(d, 13, 5 + bob, hex_c('#ff8fa3'))
        rect(d, 7, 10 + bob, 8, 12 + bob, BLACK)
        rect(d, 12, 10 + bob, 13, 12 + bob, BLACK)
        px(d, 7, 10 + bob, WHITE)
        px(d, 12, 10 + bob, WHITE)
        px(d, 10, 12 + bob, hex_c('#ff6f8c'))
        rect(d, 15, 10 + bob, 18, 13 + bob, hex_c('#d9843b'))
    elif kind == 'slime_pet':
        oval(d, 4, 7 + bob, 16, 16 + bob, hex_c('#57e3ff'))
        rect(d, 6, 8 + bob, 10, 10 + bob, hex_c('#d4faff'))
        rect(d, 7, 11 + bob, 8, 13 + bob, BLACK)
        rect(d, 12, 11 + bob, 13, 13 + bob, BLACK)
        px(d, 7, 11 + bob, WHITE)
        px(d, 12, 11 + bob, WHITE)
    else:
        rect(d, 5, 7 + bob, 15, 15 + bob, hex_c('#ff5745'))
        rect(d, 2, 7 + bob, 5, 12 + bob, hex_c('#ffae42'))
        rect(d, 15, 7 + bob, 18, 12 + bob, hex_c('#ffae42'))
        rect(d, 6, 4 + bob, 8, 7 + bob, hex_c('#ffe169'))
        rect(d, 12, 4 + bob, 14, 7 + bob, hex_c('#ffe169'))
        rect(d, 7, 10 + bob, 8, 12 + bob, hex_c('#fff59d'))
        rect(d, 12, 10 + bob, 13, 12 + bob, hex_c('#fff59d'))
    return auto_outline(img)


def make_enemy(kind, frame):
    img = Image.new('RGBA', (32, 32), TRANS)
    d = ImageDraw.Draw(img)
    bob = 1 if frame == 1 else 0

    if kind in ('slime', 'ice_slime', 'lava_slime'):
        colors = {
            'slime': ('#5be36b', '#b8ffb0', '#2d9941'),
            'ice_slime': ('#6ee7ff', '#e0fcff', '#2a9bc2'),
            'lava_slime': ('#ff6430', '#ffd059', '#a62614'),
        }[kind]
        c_main, c_hi, c_dk = map(hex_c, colors)
        sq = 2 if frame == 1 else 0
        oval(d, 5 - sq, 12 + bob + sq, 27 + sq, 28, c_main)
        oval(d, 7 - sq, 19 + bob, 25 + sq, 27, c_dk)
        oval(d, 6 - sq, 12 + bob + sq, 26 + sq, 24, c_main)
        rect(d, 9, 14 + bob + sq, 14, 16 + bob + sq, c_hi)
        px(d, 10, 14 + bob + sq, WHITE)
        rect(d, 10, 18 + bob + sq, 13, 21 + bob + sq, BLACK)
        rect(d, 19, 18 + bob + sq, 22, 21 + bob + sq, BLACK)
        px(d, 11, 18 + bob + sq, WHITE)
        px(d, 20, 18 + bob + sq, WHITE)

    elif kind == 'goblin':
        c = hex_c('#5db849')
        rect(d, 10, 18 + bob, 22, 26 + bob, hex_c('#8a5230'))
        rect(d, 10, 22 + bob, 22, 23 + bob, hex_c('#ffd54f'))
        rect(d, 11, 25, 14, 29, shade(c, 0.7))
        rect(d, 18, 25, 21, 29, shade(c, 0.7))
        rect(d, 8, 7 + bob, 24, 18 + bob, c)
        rect(d, 10, 7 + bob, 18, 9 + bob, shade(c, 1.25))
        rect(d, 3, 10 + bob, 8, 13 + bob, c)
        rect(d, 24, 10 + bob, 29, 13 + bob, c)
        rect(d, 11, 12 + bob, 14, 15 + bob, hex_c('#ffea54'))
        rect(d, 18, 12 + bob, 21, 15 + bob, hex_c('#ffea54'))
        px(d, 12, 13 + bob, BLACK)
        px(d, 19, 13 + bob, BLACK)
        rect(d, 22, 16 + bob, 28, 20 + bob, hex_c('#cbd8e6'))

    elif kind == 'boar':
        c = hex_c('#8d563c')
        rect(d, 5, 13 + bob, 27, 25 + bob, c)
        rect(d, 7, 15 + bob, 25, 22 + bob, shade(c, 1.2))
        rect(d, 7, 24, 11, 29, hex_c('#472c20'))
        rect(d, 20, 24, 24, 29, hex_c('#472c20'))
        rect(d, 22, 15 + bob, 28, 21 + bob, hex_c('#d49a7f'))
        rect(d, 24, 20 + bob, 26, 25 + bob, WHITE)
        rect(d, 18, 14 + bob, 21, 16 + bob, hex_c('#ff4242'))
        rect(d, 8, 9 + bob, 19, 13 + bob, hex_c('#4e2a1e'))

    elif kind == 'archer':
        rect(d, 10, 17 + bob, 22, 26 + bob, hex_c('#357a49'))
        rect(d, 11, 25, 14, 29, hex_c('#2a2018'))
        rect(d, 18, 25, 21, 29, hex_c('#2a2018'))
        rect(d, 8, 6 + bob, 24, 17 + bob, hex_c('#6bd164'))
        rect(d, 8, 4 + bob, 24, 10 + bob, hex_c('#265e36'))
        rect(d, 11, 12 + bob, 14, 15 + bob, hex_c('#ff5252'))
        rect(d, 18, 12 + bob, 21, 15 + bob, hex_c('#ff5252'))
        rect(d, 23, 12 + bob, 26, 24 + bob, hex_c('#a86b3a'))
        rect(d, 23, 13 + bob, 23, 23 + bob, WHITE)

    elif kind == 'penguin_knight':
        rect(d, 9, 8 + bob, 23, 26 + bob, hex_c('#2b3b52'))
        rect(d, 11, 12 + bob, 21, 24 + bob, WHITE)
        rect(d, 11, 25, 15, 29, hex_c('#ffa726'))
        rect(d, 17, 25, 21, 29, hex_c('#ffa726'))
        rect(d, 8, 5 + bob, 24, 10 + bob, hex_c('#9cb3cc'))
        rect(d, 14, 14 + bob, 18, 16 + bob, hex_c('#ff9800'))
        rect(d, 11, 11 + bob, 13, 13 + bob, BLACK)
        rect(d, 19, 11 + bob, 21, 13 + bob, BLACK)
        rect(d, 22, 13 + bob, 28, 25 + bob, hex_c('#5ce1ff'))

    elif kind == 'snow_mage':
        rect(d, 9, 17 + bob, 23, 27 + bob, hex_c('#3e7cb1'))
        rect(d, 8, 7 + bob, 24, 18 + bob, hex_c('#e3f6ff'))
        rect(d, 6, 4 + bob, 26, 8 + bob, hex_c('#5cb8ff'))
        rect(d, 11, 12 + bob, 14, 15 + bob, hex_c('#29e3ff'))
        rect(d, 18, 12 + bob, 21, 15 + bob, hex_c('#29e3ff'))
        rect(d, 24, 9 + bob, 26, 26 + bob, hex_c('#80deea'))
        oval(d, 23, 6 + bob, 27, 10 + bob, WHITE)

    elif kind == 'polar_bear':
        rect(d, 5, 10 + bob, 27, 25 + bob, hex_c('#edf7ff'))
        rect(d, 7, 21 + bob, 25, 25 + bob, hex_c('#c4ddee'))
        rect(d, 7, 5 + bob, 11, 10 + bob, WHITE)
        rect(d, 21, 5 + bob, 25, 10 + bob, WHITE)
        rect(d, 7, 24, 12, 29, hex_c('#cfe4f2'))
        rect(d, 20, 24, 25, 29, hex_c('#cfe4f2'))
        rect(d, 11, 12 + bob, 13, 15 + bob, BLACK)
        rect(d, 19, 12 + bob, 21, 15 + bob, BLACK)
        rect(d, 14, 16 + bob, 18, 19 + bob, hex_c('#2b3648'))

    elif kind == 'imp':
        rect(d, 10, 17 + bob, 22, 26 + bob, hex_c('#b02330'))
        rect(d, 8, 8 + bob, 24, 18 + bob, hex_c('#f04538'))
        rect(d, 7, 4 + bob, 10, 8 + bob, hex_c('#ffcf4f'))
        rect(d, 22, 4 + bob, 25, 8 + bob, hex_c('#ffcf4f'))
        rect(d, 2, 13 + bob, 8, 20 + bob, hex_c('#7a1622'))
        rect(d, 24, 13 + bob, 30, 20 + bob, hex_c('#7a1622'))
        rect(d, 11, 12 + bob, 14, 15 + bob, hex_c('#fff59d'))
        rect(d, 18, 12 + bob, 21, 15 + bob, hex_c('#fff59d'))

    elif kind == 'hellhound':
        rect(d, 6, 13 + bob, 26, 23 + bob, hex_c('#3b171b'))
        rect(d, 8, 14 + bob, 24, 20 + bob, hex_c('#7d211d'))
        rect(d, 7, 23, 10, 29, hex_c('#ff5722'))
        rect(d, 21, 23, 24, 29, hex_c('#ff5722'))
        rect(d, 20, 10 + bob, 28, 18 + bob, hex_c('#a8281c'))
        rect(d, 23, 12 + bob, 26, 14 + bob, hex_c('#ffea00'))
        rect(d, 9, 9 + bob, 17, 13 + bob, hex_c('#ff9100'))

    elif kind == 'demon':
        rect(d, 7, 16 + bob, 25, 27 + bob, hex_c('#6e131e'))
        rect(d, 7, 6 + bob, 25, 18 + bob, hex_c('#cf2a34'))
        rect(d, 4, 2 + bob, 9, 8 + bob, hex_c('#2b151a'))
        rect(d, 23, 2 + bob, 28, 8 + bob, hex_c('#2b151a'))
        rect(d, 9, 25, 14, 30, hex_c('#3b0c12'))
        rect(d, 18, 25, 23, 30, hex_c('#3b0c12'))
        rect(d, 10, 11 + bob, 14, 14 + bob, hex_c('#ffea00'))
        rect(d, 18, 11 + bob, 22, 14 + bob, hex_c('#ffea00'))
        rect(d, 12, 18 + bob, 20, 21 + bob, hex_c('#ff7043'))

    elif kind == 'armored_knight':
        rect(d, 9, 17 + bob, 23, 26 + bob, hex_c('#586578'))
        rect(d, 8, 6 + bob, 24, 18 + bob, hex_c('#97a6ba'))
        rect(d, 10, 11 + bob, 22, 15 + bob, BLACK)
        rect(d, 11, 12 + bob, 14, 14 + bob, hex_c('#ff5e5e'))
        rect(d, 18, 12 + bob, 21, 14 + bob, hex_c('#ff5e5e'))
        rect(d, 14, 2 + bob, 18, 6 + bob, hex_c('#ffd54f'))
        rect(d, 22, 14 + bob, 28, 24 + bob, hex_c('#ffd54f'))

    elif kind == 'castle_wizard':
        rect(d, 9, 17 + bob, 23, 27 + bob, hex_c('#482d70'))
        rect(d, 8, 7 + bob, 24, 18 + bob, hex_c('#e5e0f0'))
        rect(d, 6, 3 + bob, 26, 8 + bob, hex_c('#6838b5'))
        rect(d, 11, 12 + bob, 14, 15 + bob, hex_c('#e040fb'))
        rect(d, 18, 12 + bob, 21, 15 + bob, hex_c('#e040fb'))
        rect(d, 24, 10 + bob, 26, 25 + bob, hex_c('#d500f9'))

    elif kind == 'gargoyle':
        rect(d, 9, 14 + bob, 23, 27 + bob, hex_c('#69707d'))
        rect(d, 3, 9 + bob, 9, 20 + bob, hex_c('#4d535e'))
        rect(d, 23, 9 + bob, 29, 20 + bob, hex_c('#4d535e'))
        rect(d, 9, 6 + bob, 23, 15 + bob, hex_c('#8a92a1'))
        rect(d, 11, 10 + bob, 14, 12 + bob, hex_c('#ff4242'))
        rect(d, 18, 10 + bob, 21, 12 + bob, hex_c('#ff4242'))
        rect(d, 8, 3 + bob, 11, 6 + bob, hex_c('#4d535e'))
        rect(d, 21, 3 + bob, 24, 6 + bob, hex_c('#4d535e'))

    elif kind == 'dark_paladin':
        rect(d, 7, 16 + bob, 25, 27 + bob, hex_c('#2f2740'))
        rect(d, 7, 6 + bob, 25, 18 + bob, hex_c('#4f4269'))
        rect(d, 10, 11 + bob, 22, 15 + bob, BLACK)
        rect(d, 11, 12 + bob, 14, 14 + bob, hex_c('#ffd54f'))
        rect(d, 18, 12 + bob, 21, 14 + bob, hex_c('#ffd54f'))
        rect(d, 12, 2 + bob, 20, 6 + bob, hex_c('#ffd54f'))
        rect(d, 2, 13 + bob, 8, 25 + bob, hex_c('#ffd54f'))

    elif kind.startswith('bomber_'):
        # Round bomb creature with lit fuse — palette varies per world
        palettes = {
            'bomber_forest': ('#8fd44f', '#d7f7a8', '#3f7a2a', '#ffea00'),
            'bomber_castle': ('#6d88a8', '#c4d9ec', '#33465e', '#ff9100'),
            'bomber_volcano': ('#ff6430', '#ffd059', '#a62614', '#ff3d00'),
        }
        c_main, c_hi, c_dk, c_spark = map(hex_c, palettes[kind])
        # Fuse
        rect(d, 15, 2 + bob, 17, 7 + bob, hex_c('#5b4a3a'))
        rect(d, 14, 1 + bob, 16, 3 + bob, c_spark)
        if frame == 1:
            oval(d, 12, 0 + bob, 18, 4 + bob, c_spark)
            px(d, 15, 2 + bob, WHITE)
        # Round bomb body
        oval(d, 6, 8 + bob, 26, 28 + bob, c_main)
        oval(d, 8, 10 + bob, 24, 22 + bob, c_hi)
        oval(d, 8, 18 + bob, 24, 27 + bob, c_dk)
        # Angry eyes
        rect(d, 10, 14 + bob, 14, 18 + bob, BLACK)
        rect(d, 18, 14 + bob, 22, 18 + bob, BLACK)
        px(d, 11, 15 + bob, hex_c('#ff4242'))
        px(d, 19, 15 + bob, hex_c('#ff4242'))
        # Grumpy mouth + metal cap
        rect(d, 12, 21 + bob, 20, 23 + bob, BLACK)
        rect(d, 12, 22 + bob, 19, 23 + bob, hex_c('#ff8fa3'))
        rect(d, 13, 6 + bob, 19, 9 + bob, shade(c_dk, 1.4))
        # Little feet
        rect(d, 10, 28 + bob, 13, 30, c_dk)
        rect(d, 19, 28 + bob, 22, 30, c_dk)

    elif kind.startswith('summoner_'):
        # Robed mystic with floating rune orb — palette varies per world
        palettes = {
            'summoner_forest': ('#3f8a52', '#7ef08a', '#1e4a2c', '#a8ff60'),
            'summoner_castle': ('#482d70', '#9c6eff', '#251345', '#ce93d8'),
            'summoner_volcano': ('#a8401f', '#ffab40', '#5e1a0c', '#ff9100'),
        }
        robe, acc, robe_dk, orb_c = map(hex_c, palettes[kind])
        # Hooded robe body
        rect(d, 9, 12 + bob, 23, 28 + bob, robe)
        rect(d, 10, 13 + bob, 15, 20 + bob, shade(robe, 1.25))
        rect(d, 9, 24 + bob, 23, 28 + bob, robe_dk)
        # Hood
        rect(d, 8, 5 + bob, 24, 13 + bob, robe)
        rect(d, 9, 6 + bob, 20, 8 + bob, shade(robe, 1.3))
        rect(d, 8, 12 + bob, 24, 14 + bob, robe_dk)
        # Glowing eyes inside hood shadow
        rect(d, 10, 8 + bob, 22, 12 + bob, BLACK)
        rect(d, 12, 9 + bob, 14, 11 + bob, orb_c)
        rect(d, 18, 9 + bob, 20, 11 + bob, orb_c)
        px(d, 13, 9 + bob, WHITE)
        px(d, 19, 9 + bob, WHITE)
        # Ritual staff with orb
        rect(d, 25, 8 + bob, 27, 27 + bob, hex_c('#5b4a3a'))
        oval(d, 23, 3 + bob, 29, 9 + bob, orb_c)
        px(d, 25, 5 + bob, WHITE)
        if frame == 1:
            oval(d, 22, 2 + bob, 30, 10 + bob, shade(orb_c, 1.35))
        # Rune marks on robe
        px(d, 13, 22 + bob, acc)
        px(d, 17, 24 + bob, acc)
        px(d, 20, 21 + bob, acc)

    elif kind == 'grave_healer':
        # Robed medic with a glowing green cross
        robe = hex_c('#2e5e46')
        rect(d, 9, 16 + bob, 23, 27 + bob, robe)
        rect(d, 10, 17 + bob, 14, 20 + bob, shade(robe, 1.25))
        rect(d, 8, 6 + bob, 24, 17 + bob, hex_c('#c8e6d0'))
        rect(d, 8, 4 + bob, 24, 9 + bob, hex_c('#1d4a36'))
        rect(d, 11, 12 + bob, 14, 15 + bob, hex_c('#7ef08a'))
        rect(d, 18, 12 + bob, 21, 15 + bob, hex_c('#7ef08a'))
        # Cross emblem
        rect(d, 14, 19 + bob, 18, 26 + bob, hex_c('#7ef08a'))
        rect(d, 12, 21 + bob, 20, 24 + bob, hex_c('#7ef08a'))
        px(d, 15, 20 + bob, WHITE)
    elif kind == 'shieldbearer':
        # Tower-shield knight: big wall of steel
        rect(d, 10, 17 + bob, 22, 26 + bob, hex_c('#4a5568'))
        rect(d, 8, 6 + bob, 24, 18 + bob, hex_c('#8a99ad'))
        rect(d, 10, 11 + bob, 22, 15 + bob, BLACK)
        rect(d, 11, 12 + bob, 14, 14 + bob, hex_c('#ff5e5e'))
        rect(d, 18, 12 + bob, 21, 14 + bob, hex_c('#ff5e5e'))
        rect(d, 2, 8 + bob, 9, 27 + bob, hex_c('#6e7d92'))
        rect(d, 2, 8 + bob, 9, 11 + bob, shade(hex_c('#6e7d92'), 1.3))
        rect(d, 4, 14 + bob, 7, 21 + bob, hex_c('#ffd54f'))
        px(d, 25, 13 + bob, WHITE)
    elif kind == 'coin_thief':
        # Sneaky imp with a coin sack
        rect(d, 11, 18 + bob, 21, 26 + bob, hex_c('#7a4b2a'))
        rect(d, 8, 8 + bob, 24, 18 + bob, hex_c('#9c6b3d'))
        rect(d, 6, 3 + bob, 10, 7 + bob, hex_c('#3d2b18'))
        rect(d, 22, 3 + bob, 26, 7 + bob, hex_c('#3d2b18'))
        rect(d, 10, 12 + bob, 13, 15 + bob, hex_c('#ffe082'))
        rect(d, 19, 12 + bob, 22, 15 + bob, hex_c('#ffe082'))
        # Money sack on the back
        oval(d, 22, 15 + bob, 29, 24 + bob, hex_c('#b8860b'))
        rect(d, 24, 13 + bob, 27, 15 + bob, hex_c('#5b4a3a'))
        oval(d, 24, 18 + bob, 27, 21 + bob, hex_c('#ffd54f'))
        px(d, 12, 13 + bob, BLACK)
        px(d, 20, 13 + bob, BLACK)
    elif kind == 'ember_caster':
        # Fire-robed volcano marksman
        robe = hex_c('#b03a1e')
        acc = hex_c('#ff8a50')
        rect(d, 9, 16 + bob, 23, 27 + bob, robe)
        rect(d, 10, 17 + bob, 14, 20 + bob, shade(robe, 1.3))
        rect(d, 9, 24 + bob, 23, 27 + bob, shade(robe, 0.7))
        rect(d, 8, 6 + bob, 24, 17 + bob, hex_c('#ffab40'))
        rect(d, 8, 4 + bob, 24, 9 + bob, hex_c('#8a2b12'))
        rect(d, 11, 12 + bob, 14, 15 + bob, hex_c('#fff59d'))
        rect(d, 18, 12 + bob, 21, 15 + bob, hex_c('#fff59d'))
        px(d, 12, 12 + bob, BLACK)
        px(d, 19, 12 + bob, BLACK)
        rect(d, 24, 10 + bob, 26, 25 + bob, acc)
        oval(d, 23, 6 + bob, 27, 10 + bob, hex_c('#ff7043'))
        px(d, 25, 7 + bob, WHITE)

    elif kind == 'goblin_scout':
        # Goblin Scout - chibi green scout with a wooden club (raised on frames 1/3)
        skin = hex_c('#6fcf4a'); skin_dk = hex_c('#4a9a30')
        leg = 1 if frame in (2, 3) else 0
        rect(d, 11, 25, 14, 29 - leg, skin_dk); rect(d, 18, 25 + leg, 21, 29, skin_dk)
        rect(d, 9, 17 + bob, 23, 26 + bob, hex_c('#8a5230'))
        rect(d, 9, 21 + bob, 23, 22 + bob, hex_c('#ffd54f'))
        rect(d, 8, 6 + bob, 24, 17 + bob, skin)
        rect(d, 10, 7 + bob, 20, 9 + bob, shade(skin, 1.25))
        rect(d, 8, 4 + bob, 24, 7 + bob, hex_c('#5b3a1e'))          # leather cap
        rect(d, 3, 10 + bob, 8, 13 + bob, skin); rect(d, 24, 10 + bob, 29, 13 + bob, skin)  # ears
        rect(d, 11, 12 + bob, 14, 15 + bob, hex_c('#ffea54')); rect(d, 18, 12 + bob, 21, 15 + bob, hex_c('#ffea54'))
        px(d, 12, 13 + bob, BLACK); px(d, 19, 13 + bob, BLACK)
        club_y = 8 + bob if frame in (1, 3) else 14 + bob
        rect(d, 26, club_y, 28, club_y + 12, hex_c('#6b4226'))
        oval(d, 23, club_y - 4, 31, club_y + 3, hex_c('#8a5230'))
        px(d, 25, club_y - 2, hex_c('#b07a4a'))
        px(d, 23, 11 + bob, hex_c('#b8ffb0'))                       # neon rim light

    elif kind == 'skeleton_archer':
        # Skeleton Archer - bone-white skull, glowing cyan sockets, bow with string
        bone = hex_c('#e8ecf2'); bone_dk = hex_c('#b8c2cc')
        leg = 1 if frame in (2, 3) else 0
        rect(d, 11, 25, 13, 29 - leg, bone_dk); rect(d, 19, 25 + leg, 21, 29, bone_dk)
        rect(d, 10, 18 + bob, 22, 25 + bob, bone_dk)                # ribcage
        for ry in (19, 21, 23):
            rect(d, 10, ry + bob, 22, ry + bob, bone)
        rect(d, 9, 6 + bob, 23, 17 + bob, bone)                     # skull
        rect(d, 11, 8 + bob, 21, 10 + bob, WHITE)
        rect(d, 11, 12 + bob, 14, 15 + bob, BLACK); rect(d, 18, 12 + bob, 21, 15 + bob, BLACK)
        px(d, 12, 13 + bob, hex_c('#42f5ff')); px(d, 19, 13 + bob, hex_c('#42f5ff'))
        rect(d, 13, 16 + bob, 19, 17 + bob, BLACK)                  # jaw
        bow = hex_c('#a86b3a')
        rect(d, 25, 6 + bob, 27, 9 + bob, bow); rect(d, 26, 9 + bob, 28, 23 + bob, bow); rect(d, 25, 23 + bob, 27, 26 + bob, bow)
        pull = 2 if frame == 1 else 0
        rect(d, 25 - pull, 14 + bob, 26, 18 + bob, WHITE)
        if frame == 1:
            rect(d, 20, 15 + bob, 26, 16 + bob, bone)               # arrow nocked
        px(d, 9, 9 + bob, hex_c('#b2f2ff'))

    elif kind == 'wild_boar':
        # Wild Boar - dark brown, red eyes, white tusks, spiked mane
        c = hex_c('#7a4a30'); c_hi = hex_c('#a0684a')
        leg = 1 if frame in (2, 3) else 0
        rect(d, 5, 13 + bob, 27, 25 + bob, c)
        rect(d, 7, 15 + bob, 25, 22 + bob, c_hi)
        rect(d, 7, 24, 11, 29 - leg, hex_c('#3e2418')); rect(d, 20, 24 + leg, 24, 29, hex_c('#3e2418'))
        rect(d, 22, 15 + bob, 28, 21 + bob, hex_c('#c98b6a'))       # snout
        rect(d, 24, 20 + bob, 26, 25 + bob, WHITE)                  # tusk
        rect(d, 21, 20 + bob, 23, 24 + bob, WHITE)
        rect(d, 18, 14 + bob, 21, 16 + bob, hex_c('#ff4242'))       # red eye
        rect(d, 8, 9 + bob, 19, 13 + bob, hex_c('#3e2418'))         # mane
        for mx in (9, 12, 15, 18):
            rect(d, mx, 7 + bob, mx + 1, 10 + bob, hex_c('#3e2418'))
        px(d, 8, 16 + bob, hex_c('#ffb08a'))

    elif kind == 'forest_shaman':
        # Forest Shaman - hooded leaf-robe mystic with a glowing staff orb and leaf shield
        robe = hex_c('#3f8a52'); acc = hex_c('#7ef08a'); orb_c = hex_c('#a8ff60')
        rect(d, 9, 12 + bob, 23, 28 + bob, robe)
        rect(d, 10, 13 + bob, 15, 20 + bob, shade(robe, 1.25))
        rect(d, 9, 24 + bob, 23, 28 + bob, hex_c('#1e4a2c'))
        rect(d, 8, 5 + bob, 24, 13 + bob, robe); rect(d, 9, 6 + bob, 20, 8 + bob, shade(robe, 1.3))
        rect(d, 8, 12 + bob, 24, 14 + bob, hex_c('#1e4a2c'))
        rect(d, 10, 8 + bob, 22, 12 + bob, BLACK)
        rect(d, 12, 9 + bob, 14, 11 + bob, orb_c); rect(d, 18, 9 + bob, 20, 11 + bob, orb_c)
        px(d, 13, 9 + bob, WHITE); px(d, 19, 9 + bob, WHITE)
        rect(d, 25, 8 + bob, 27, 27 + bob, hex_c('#5b4a3a'))
        oval(d, 23, 3 + bob, 29, 9 + bob, orb_c); px(d, 25, 5 + bob, WHITE)
        for lx, ly in ((4, 14), (3, 19), (5, 24), (27, 16), (28, 21)):
            px(d, lx, ly + bob, acc if frame != 1 else hex_c('#d0ffb0'))
        rect(d, 13, 22 + bob, 14, 23 + bob, acc); rect(d, 17, 24 + bob, 18, 25 + bob, acc)

    elif kind == 'barrel_bomber':
        # Barrel Bomber - goblin lugging a barrel bomb with a lit fuse
        skin = hex_c('#9ccc5a'); skin_dk = hex_c('#6a9a3a')
        leg = 1 if frame in (2, 3) else 0
        rect(d, 11, 25, 14, 29 - leg, skin_dk); rect(d, 18, 25 + leg, 21, 29, skin_dk)
        rect(d, 9, 17 + bob, 23, 26 + bob, hex_c('#6b4226'))
        rect(d, 8, 7 + bob, 24, 18 + bob, skin)
        rect(d, 10, 8 + bob, 20, 10 + bob, shade(skin, 1.25))
        rect(d, 3, 11 + bob, 8, 14 + bob, skin); rect(d, 24, 11 + bob, 29, 14 + bob, skin)
        rect(d, 11, 13 + bob, 14, 16 + bob, hex_c('#ffea54')); rect(d, 18, 13 + bob, 21, 16 + bob, hex_c('#ffea54'))
        px(d, 12, 14 + bob, BLACK); px(d, 19, 14 + bob, BLACK)
        rect(d, 19, 2 + bob, 30, 15 + bob, hex_c('#8a5230'))        # barrel on the back
        rect(d, 19, 5 + bob, 30, 6 + bob, hex_c('#4a4f5e')); rect(d, 19, 11 + bob, 30, 12 + bob, hex_c('#4a4f5e'))
        rect(d, 23, 0 + bob, 25, 2 + bob, hex_c('#5b4a3a'))
        px(d, 24, 0 + bob, hex_c('#ffea00') if frame != 1 else WHITE)

    elif kind == 'forest_imp':
        # Forest Imp - tiny purple imp summoned by the shaman
        body = hex_c('#b388ff'); wing = hex_c('#7a3fa8')
        leg = 1 if frame in (2, 3) else 0
        rect(d, 12, 22 + bob, 21, 27 + bob, body)
        rect(d, 11, 12 + bob, 22, 22 + bob, shade(body, 1.1))
        rect(d, 9, 8 + bob, 12, 12 + bob, wing); rect(d, 21, 8 + bob, 24, 12 + bob, wing)
        rect(d, 5, 15 + bob, 10, 19 + bob, wing); rect(d, 23, 15 + bob, 28, 19 + bob, wing)
        rect(d, 13, 16 + bob, 15, 18 + bob, hex_c('#ffea00')); rect(d, 18, 16 + bob, 20, 18 + bob, hex_c('#ffea00'))
        rect(d, 12, 27, 14, 29 - leg, body); rect(d, 19, 27 + leg, 21, 29, body)
        px(d, 12, 13 + bob, hex_c('#e0d0ff'))
    else:
        # Fallback: simple blob
        oval(d, 5, 12 + bob, 27, 28 + bob, hex_c('#5be36b'))
        rect(d, 10, 18 + bob, 13, 21 + bob, BLACK)
        rect(d, 19, 18 + bob, 22, 21 + bob, BLACK)

    return auto_outline(img)


ENEMY_LIST = [
    'slime', 'goblin', 'boar', 'archer',
    'goblin_scout', 'skeleton_archer', 'wild_boar', 'forest_shaman',
    'barrel_bomber', 'forest_imp',
    'ice_slime', 'penguin_knight', 'snow_mage', 'polar_bear',
    'imp', 'hellhound', 'lava_slime', 'demon',
    'armored_knight', 'castle_wizard', 'gargoyle', 'dark_paladin',
    'bomber_forest', 'summoner_forest',
    'bomber_castle', 'summoner_castle',
    'bomber_volcano', 'summoner_volcano',
    'ember_caster',
    'grave_healer', 'shieldbearer', 'coin_thief',
]


def make_boss(kind, frame_idx):
    """64x64 boss, 4 frames: 0/1 = Phase 1 breathing, 2/3 = Phase 2 enraged."""
    img = Image.new('RGBA', (64, 64), TRANS)
    d = ImageDraw.Draw(img)
    phase2 = frame_idx >= 2
    bob = 2 if frame_idx in (1, 3) else 0
    aura = hex_c('#ff3d5a') if phase2 else OUTLINE

    if kind == 'forest_warden':
        trunk = hex_c('#6b4226') if not phase2 else hex_c('#4a1f1c')
        leaf = hex_c('#2fb852') if not phase2 else hex_c('#e04b2d')
        oval(d, 6, 4 + bob, 58, 38 + bob, leaf)
        oval(d, 12, 6 + bob, 44, 24 + bob, shade(leaf, 1.28))
        # Glowing moss spots / embers
        for fx, fy in ((16, 16), (44, 14), (30, 10)):
            oval(d, fx, fy + bob, fx + 5, fy + 5 + bob, hex_c('#ffea00' if phase2 else '#b9ff73'))
        rect(d, 19, 26 + bob, 45, 56, trunk)
        rect(d, 22, 28 + bob, 30, 54, shade(trunk, 1.22))
        rect(d, 8, 32 + bob, 20, 43 + bob, trunk)
        rect(d, 44, 32 + bob, 56, 43 + bob, trunk)
        rect(d, 15, 52, 26, 59, trunk)
        rect(d, 38, 52, 49, 59, trunk)
        eye = hex_c('#ff1744') if phase2 else hex_c('#a8ff60')
        rect(d, 23, 34 + bob, 29, 40 + bob, eye)
        rect(d, 35, 34 + bob, 41, 40 + bob, eye)
        px(d, 25, 35 + bob, WHITE)
        px(d, 37, 35 + bob, WHITE)
        rect(d, 26, 44 + bob, 38, 49 + bob, BLACK)

    elif kind == 'frozen_colossus':
        body = hex_c('#66d1ff') if not phase2 else hex_c('#3b7aff')
        hi = shade(body, 1.28)
        dk = shade(body, 0.65)
        rect(d, 13, 14 + bob, 51, 50, body)
        rect(d, 17, 16 + bob, 40, 26 + bob, hi)
        rect(d, 5, 20 + bob, 15, 45 + bob, dk)
        rect(d, 49, 20 + bob, 59, 45 + bob, dk)
        rect(d, 17, 48, 28, 59, dk)
        rect(d, 36, 48, 47, 59, dk)
        rect(d, 19, 5 + bob, 28, 16 + bob, WHITE)
        rect(d, 36, 5 + bob, 45, 16 + bob, WHITE)
        eye = hex_c('#ff3d5a') if phase2 else hex_c('#fff59d')
        rect(d, 22, 24 + bob, 28, 30 + bob, eye)
        rect(d, 36, 24 + bob, 42, 30 + bob, eye)
        rect(d, 28, 34 + bob, 36, 42 + bob, WHITE if phase2 else hex_c('#a8f0ff'))

    elif kind == 'demon_lord':
        body = hex_c('#b8202c') if not phase2 else hex_c('#ff3d00')
        wing = hex_c('#401118')
        rect(d, 1, 10 + bob, 18, 40 + bob, wing)
        rect(d, 46, 10 + bob, 63, 40 + bob, wing)
        rect(d, 16, 14 + bob, 48, 52, body)
        rect(d, 20, 18 + bob, 42, 34 + bob, shade(body, 1.25))
        rect(d, 11, 3 + bob, 20, 16 + bob, hex_c('#ffd54f'))
        rect(d, 44, 3 + bob, 53, 16 + bob, hex_c('#ffd54f'))
        rect(d, 22, 24 + bob, 28, 30 + bob, hex_c('#ffea00'))
        rect(d, 36, 24 + bob, 42, 30 + bob, hex_c('#ffea00'))
        rect(d, 24, 36 + bob, 40, 44 + bob, hex_c('#ffab00'))
        rect(d, 18, 50, 28, 59, wing)
        rect(d, 36, 50, 46, 59, wing)

    elif kind == 'armored_king':
        arm = hex_c('#8a9bb0') if not phase2 else hex_c('#583d72')
        gold = hex_c('#ffd54f')
        rect(d, 14, 16 + bob, 50, 52, arm)
        rect(d, 18, 6 + bob, 46, 16 + bob, gold)
        for cx in (20, 30, 40):
            rect(d, cx, 1 + bob, cx + 4, 8 + bob, gold)
        rect(d, 20, 22 + bob, 44, 30 + bob, BLACK)
        eye = hex_c('#ff3d5a') if phase2 else hex_c('#5ce1ff')
        rect(d, 22, 24 + bob, 28, 28 + bob, eye)
        rect(d, 36, 24 + bob, 42, 28 + bob, eye)
        rect(d, 3, 21 + bob, 16, 46 + bob, gold)
        rect(d, 48, 16 + bob, 58, 50 + bob, hex_c('#e6f0ff'))

    elif kind == 'ancient_dragon':  # bonus final boss
        body = hex_c('#d63638') if not phase2 else hex_c('#ff1744')
        belly = hex_c('#ffd166')
        wing = hex_c('#8c1d2c') if not phase2 else hex_c('#ff6d00')
        wy = 1 if frame_idx in (1, 3) else -2
        rect(d, 1, 9 + wy, 20, 39 + wy, wing)
        rect(d, 44, 9 + wy, 63, 39 + wy, wing)
        oval(d, 14, 16 + bob, 50, 54, body)
        oval(d, 22, 28 + bob, 42, 50, belly)
        rect(d, 20, 8 + bob, 44, 26 + bob, body)
        rect(d, 16, 2 + bob, 22, 10 + bob, belly)
        rect(d, 42, 2 + bob, 48, 10 + bob, belly)
        rect(d, 24, 14 + bob, 29, 20 + bob, hex_c('#ffea00'))
        rect(d, 35, 14 + bob, 40, 20 + bob, hex_c('#ffea00'))
        rect(d, 18, 50, 28, 59, shade(body, 0.7))
        rect(d, 36, 50, 46, 59, shade(body, 0.7))

    elif kind == 'mirror_lord':
        # Silver knight that mirrors the player
        arm = hex_c('#c0ccdd') if not phase2 else hex_c('#9c6eff')
        rect(d, 14, 16 + bob, 50, 52, arm)
        rect(d, 18, 20 + bob, 44, 34 + bob, shade(arm, 1.2))
        rect(d, 20, 22 + bob, 42, 30 + bob, BLACK)
        eye = hex_c('#5ce1ff') if not phase2 else hex_c('#e040fb')
        rect(d, 24, 24 + bob, 30, 28 + bob, eye)
        rect(d, 34, 24 + bob, 40, 28 + bob, eye)
        # Split mirror visor down the middle
        rect(d, 31, 20 + bob, 33, 34 + bob, shade(arm, 0.7))
        rect(d, 8, 18 + bob, 16, 44 + bob, shade(arm, 0.85))
        rect(d, 48, 18 + bob, 56, 44 + bob, shade(arm, 0.85))
    elif kind == 'secret_watcher':
        # A giant mystical eye with tentacle lid
        lid = hex_c('#3d2875') if not phase2 else hex_c('#7a1c2e')
        oval(d, 8, 12 + bob, 56, 52 + bob, lid)
        oval(d, 14, 18 + bob, 50, 46 + bob, WHITE)
        iris = hex_c('#42f5ff') if not phase2 else hex_c('#ff3d5a')
        oval(d, 24, 26 + bob, 40, 42 + bob, iris)
        oval(d, 29, 31 + bob, 35, 37 + bob, BLACK)
        px(d, 31, 33 + bob, WHITE)
        # Lid spikes
        for sx_ in (10, 22, 34, 46):
            rect(d, sx_, 8 + bob, sx_ + 3, 14 + bob, lid)
    elif kind == 'goblin_king':
        # BOSS 1 - Goblin King / Forest Ogre: muscular ogre, bone/fur shoulders, cracked crown,
        # glowing red eyes, giant battle axe + round wooden shield (thrown away in phase 3)
        skin = hex_c('#3f6b3a') if not phase2 else hex_c('#a83232')
        skin_hi = shade(skin, 1.3)
        belly = hex_c('#5c6b5a') if not phase2 else hex_c('#c9604a')
        fur = hex_c('#6b4226'); bone = hex_c('#e8e4d8'); gold = hex_c('#ffd54f')
        rect(d, 16, 48, 28, 59, shade(skin, 0.7)); rect(d, 36, 48, 48, 59, shade(skin, 0.7))
        rect(d, 12, 26 + bob, 52, 54 + bob, skin)
        rect(d, 20, 32 + bob, 44, 52 + bob, belly)
        rect(d, 14, 28 + bob, 24, 40 + bob, skin_hi)
        rect(d, 18, 8 + bob, 46, 28 + bob, skin)
        rect(d, 20, 10 + bob, 40, 16 + bob, skin_hi)
        rect(d, 3, 14 + bob, 18, 20 + bob, skin); rect(d, 46, 14 + bob, 61, 20 + bob, skin)   # long ears
        rect(d, 22, 22 + bob, 42, 27 + bob, shade(skin, 0.75))
        rect(d, 24, 22 + bob, 27, 26 + bob, bone); rect(d, 37, 22 + bob, 40, 26 + bob, bone)
        rect(d, 24, 16 + bob, 30, 20 + bob, hex_c('#ff3d5a')); rect(d, 34, 16 + bob, 40, 20 + bob, hex_c('#ff3d5a'))
        px(d, 26, 17 + bob, WHITE); px(d, 36, 17 + bob, WHITE)
        rect(d, 20, 2 + bob, 44, 9 + bob, gold)
        for cx_ in (21, 28, 35, 41):
            rect(d, cx_, 0 + bob, cx_ + 3, 3 + bob, gold)
        px(d, 27, 4 + bob, hex_c('#7a4200')); px(d, 28, 5 + bob, hex_c('#7a4200')); px(d, 29, 6 + bob, hex_c('#7a4200'))
        px(d, 36, 3 + bob, hex_c('#7a4200')); px(d, 37, 4 + bob, hex_c('#7a4200'))
        rect(d, 6, 22 + bob, 20, 30 + bob, fur); rect(d, 44, 22 + bob, 58, 30 + bob, fur)
        for bx in (8, 12, 16):
            rect(d, bx, 18 + bob, bx + 2, 23 + bob, bone)
        for bx in (46, 50, 54):
            rect(d, bx, 18 + bob, bx + 2, 23 + bob, bone)
        rect(d, 6, 14 + bob, 9, 56, hex_c('#5b3a1e'))              # axe handle
        rect(d, 0, 10 + bob, 18, 30 + bob, hex_c('#b0bec5'))        # axe blade
        rect(d, 0, 10 + bob, 18, 14 + bob, hex_c('#e0e8ee'))
        px(d, 6, 18 + bob, hex_c('#78909c')); px(d, 10, 22 + bob, hex_c('#78909c'))
        if frame_idx < 2:
            oval(d, 48, 32 + bob, 63, 50 + bob, hex_c('#8a5230'))    # round wooden shield
            oval(d, 51, 35 + bob, 60, 47 + bob, hex_c('#5b3a1e'))
            oval(d, 54, 39 + bob, 57, 43 + bob, gold)
        else:
            for ax, ay in ((12, 10), (52, 8), (8, 44), (56, 46), (30, 4), (60, 28)):
                px(d, ax, ay + bob, hex_c('#ff9100'))
            for ax, ay in ((4, 24), (59, 14), (14, 58)):
                px(d, ax, ay + bob, hex_c('#ffe082'))
            rect(d, 50, 36 + bob, 58, 46 + bob, skin)               # clenched fist

    elif kind == 'crypt_guardian':
        # BOSS 2 - Crypt Guardian / Giant Skeleton Knight: rusted iron armor, tattered cape,
        # cracked horned helmet, cyan/purple eye flames, bone broadsword + glowing staff
        armor = hex_c('#4a4f5e') if not phase2 else hex_c('#3a2d52')
        armor_hi = shade(armor, 1.35); rust = hex_c('#7a4a2a')
        cape = hex_c('#2a1f3d') if not phase2 else hex_c('#5a1c3a')
        bone = hex_c('#e8e4d8'); cyan = hex_c('#42f5ff'); purple = hex_c('#ce93d8')
        rect(d, 10, 14 + bob, 54, 58 + bob, cape)
        for tx_ in (12, 22, 32, 42, 50):
            rect(d, tx_, 56 + bob, tx_ + 3, 62 + bob, cape)
        rect(d, 16, 48, 27, 59, armor); rect(d, 37, 48, 48, 59, armor)
        rect(d, 14, 26 + bob, 50, 52 + bob, armor)
        rect(d, 18, 30 + bob, 46, 46 + bob, armor_hi)
        rect(d, 26, 34 + bob, 38, 46 + bob, bone)
        for rx_ in (36, 39, 42):
            rect(d, 26, rx_ + bob, 38, rx_ + bob, shade(armor, 0.7))
        px(d, 16, 34 + bob, rust); px(d, 46, 40 + bob, rust); px(d, 30, 50 + bob, rust); px(d, 20, 28 + bob, rust)
        rect(d, 6, 22 + bob, 20, 32 + bob, armor); rect(d, 44, 22 + bob, 58, 32 + bob, armor)
        rect(d, 8, 23 + bob, 18, 26 + bob, armor_hi); rect(d, 46, 23 + bob, 56, 26 + bob, armor_hi)
        rect(d, 18, 6 + bob, 46, 28 + bob, armor)
        rect(d, 20, 8 + bob, 42, 12 + bob, armor_hi)
        rect(d, 22, 14 + bob, 42, 22 + bob, BLACK)
        rect(d, 10, 0 + bob, 17, 10 + bob, bone); rect(d, 47, 0 + bob, 54, 10 + bob, bone)
        rect(d, 8, 2 + bob, 12, 6 + bob, bone); rect(d, 52, 2 + bob, 56, 6 + bob, bone)
        px(d, 34, 7 + bob, BLACK); px(d, 35, 8 + bob, BLACK); px(d, 33, 9 + bob, BLACK)
        flame = cyan if frame_idx % 2 == 0 else hex_c('#9cffff')
        rect(d, 24, 16 + bob, 30, 20 + bob, flame); rect(d, 34, 16 + bob, 40, 20 + bob, purple)
        rect(d, 26, 12 + bob, 28, 15 + bob, flame); rect(d, 36, 12 + bob, 38, 15 + bob, purple)
        rect(d, 7, 18 + bob, 10, 56, bone)                          # sword grip
        rect(d, 3, 6 + bob, 14, 44 + bob, bone)                     # bone broadsword
        rect(d, 3, 6 + bob, 14, 10 + bob, cyan); rect(d, 3, 6 + bob, 5, 44 + bob, cyan)
        px(d, 8, 20 + bob, shade(bone, 0.7)); px(d, 9, 30 + bob, shade(bone, 0.7))
        rect(d, 52, 12 + bob, 55, 56, hex_c('#5b4a3a'))             # staff
        rect(d, 48, 4 + bob, 59, 14 + bob, hex_c('#2a1f3d'))        # tome
        rect(d, 50, 6 + bob, 57, 12 + bob, cyan)
        if phase2:
            px(d, 49, 2 + bob, purple); px(d, 58, 3 + bob, purple); px(d, 47, 16 + bob, purple)
    elif kind == 'trench_leviathan':
        # BOSS - Trench Leviathan: teal sea serpent head with fins, crest and yellow eyes (Abyss Trench)
        teal = hex_c('#1f8a8a') if not phase2 else hex_c('#26c6da')
        teal_hi = shade(teal, 1.35); dark = hex_c('#0d3b4a')
        fin = hex_c('#ffb300') if not phase2 else hex_c('#ffe600')
        oval(d, 14, 14 + bob, 54, 56 + bob, teal)
        oval(d, 20, 20 + bob, 48, 40 + bob, teal_hi)
        # side fins
        rect(d, 2, 26 + bob, 14, 44 + bob, dark); rect(d, 50, 26 + bob, 62, 44 + bob, dark)
        for fx in (4, 8, 12): rect(d, fx, 22 + bob, fx + 2, 48 + bob, teal_hi)
        for fx in (52, 56): rect(d, fx, 22 + bob, fx + 2, 48 + bob, teal_hi)
        # dorsal crest
        for cx_ in (22, 30, 38):
            rect(d, cx_, 4 + bob, cx_ + 5, 16 + bob, fin)
        # eyes + snout
        rect(d, 22, 26 + bob, 30, 32 + bob, hex_c('#ffea00')); rect(d, 36, 26 + bob, 44, 32 + bob, hex_c('#ffea00'))
        rect(d, 25, 28 + bob, 28, 31 + bob, BLACK); rect(d, 38, 28 + bob, 41, 31 + bob, BLACK)
        rect(d, 24, 42 + bob, 42, 50 + bob, dark)
        for tx_ in (26, 31, 36): rect(d, tx_, 42 + bob, tx_ + 2, 46 + bob, WHITE)
        if phase2:
            for ax, ay in ((8, 10), (56, 8), (6, 54), (58, 52)):
                px(d, ax, ay + bob, hex_c('#b2fff4'))
    elif kind == 'dune_sovereign':
        # BOSS - Dune Sovereign: golden pharaoh mask, striped headdress, orange aura (Sunscorch Dunes)
        gold = hex_c('#d9a400') if not phase2 else hex_c('#ffb300')
        gold_hi = shade(gold, 1.3); sand = hex_c('#c2a35e'); cloth = hex_c('#2a4ba0')
        band = hex_c('#e03131')
        # body / cloak
        rect(d, 16, 34 + bob, 48, 60 + bob, sand)
        rect(d, 20, 38 + bob, 44, 56 + bob, shade(sand, 1.15))
        # headdress (striped nemes)
        rect(d, 10, 6 + bob, 54, 34 + bob, cloth)
        for hy in range(8, 34, 6):
            rect(d, 10, hy + bob, 54, (hy + 2) + bob, band)
        rect(d, 16, 2 + bob, 48, 12 + bob, cloth)
        rect(d, 22, 3 + bob, 42, 5 + bob, band)
        # mask
        rect(d, 20, 12 + bob, 44, 34 + bob, gold)
        rect(d, 22, 14 + bob, 42, 20 + bob, gold_hi)
        rect(d, 24, 20 + bob, 31, 25 + bob, BLACK); rect(d, 33, 20 + bob, 40, 25 + bob, BLACK)
        rect(d, 26, 21 + bob, 29, 24 + bob, hex_c('#ffea00')); rect(d, 35, 21 + bob, 38, 24 + bob, hex_c('#ffea00'))
        rect(d, 30, 28 + bob, 34, 32 + bob, shade(gold, 0.7))
        rect(d, 26, 32 + bob, 38, 33 + bob, BLACK)
        # cobra crest
        rect(d, 30, 0 + bob, 34, 10 + bob, gold_hi); oval(d, 28, 0 + bob, 36, 5 + bob, band)
        # collar
        rect(d, 18, 36 + bob, 46, 40 + bob, band); rect(d, 22, 41 + bob, 42, 44 + bob, gold_hi)
        if phase2:
            for ax, ay in ((6, 12), (58, 10), (4, 46), (60, 44), (32, 62)):
                px(d, ax, ay + bob, hex_c('#ffe600'))
    elif kind == 'phantom_sovereign':
        # BOSS - Phantom Sovereign: ghostly purple king, tattered robe, glowing eyes, crown (Haunted Palace)
        robe = hex_c('#5a3a8a') if not phase2 else hex_c('#7a3fb0')
        robe_hi = shade(robe, 1.3); ghost = hex_c('#d8c8f0'); crown = hex_c('#ffd54f')
        oval(d, 14, 30 + bob, 54, 62 + bob, robe)
        rect(d, 18, 14 + bob, 48, 40 + bob, robe)
        rect(d, 20, 16 + bob, 34, 30 + bob, robe_hi)
        # tattered robe hem
        for hx in (16, 24, 32, 40, 48):
            rect(d, hx, 56 + bob, hx + 4, 63 + bob, robe)
        # ghostly face
        rect(d, 22, 18 + bob, 44, 32 + bob, ghost)
        rect(d, 26, 22 + bob, 31, 27 + bob, hex_c('#e040fb')); rect(d, 35, 22 + bob, 40, 27 + bob, hex_c('#e040fb'))
        rect(d, 27, 23 + bob, 30, 26 + bob, BLACK); rect(d, 36, 23 + bob, 39, 26 + bob, BLACK)
        rect(d, 30, 29 + bob, 36, 31 + bob, shade(ghost, 0.7))
        # crown
        rect(d, 22, 10 + bob, 44, 16 + bob, crown)
        for cx_ in (23, 31, 39):
            rect(d, cx_, 6 + bob, cx_ + 3, 11 + bob, crown)
        # wisp arms
        rect(d, 6, 30 + bob, 16, 44 + bob, ghost); rect(d, 48, 30 + bob, 58, 44 + bob, ghost)
        if phase2:
            for ax, ay in ((8, 18), (56, 16), (10, 54), (54, 52)):
                px(d, ax, ay + bob, hex_c('#f0d8ff'))
    else:
        # Fallback blob boss
        oval(d, 14, 16 + bob, 50, 50 + bob, hex_c('#5be36b'))
        rect(d, 22, 24 + bob, 28, 30 + bob, BLACK)
        rect(d, 36, 24 + bob, 42, 30 + bob, BLACK)
    return auto_outline(img, aura)


BOSS_LIST = ['goblin_king', 'crypt_guardian', 'trench_leviathan', 'dune_sovereign', 'phantom_sovereign', 'forest_warden', 'frozen_colossus', 'demon_lord', 'armored_king', 'ancient_dragon', 'mirror_lord', 'secret_watcher']


def make_biome_tiles(biome_spec):
    """12 tiles per biome row:
    0-3 clean floor variants (subtle detail only, no bright marks)
    4 wall TOP surface (raised look)
    5 wall FRONT face (north edge, with cap + shadow)
    6 pillar (base + shaft + cap)
    7 crate
    8 door CLOSED (frame + bars)
    9 door OPEN (frame + glowing opening)
    10 wall top inner edge (corner shading)
    11 soft shadow strip (for under-wall shading)
    """
    f1, f2, f3, wt, wf, ac = [hex_c(biome_spec[k]) for k in ('f1', 'f2', 'f3', 'wt', 'wf', 'ac')]
    tiles = []

    def mk():
        im = Image.new('RGBA', (16, 16), TRANS)
        return im, ImageDraw.Draw(im)

    # 0: floor base — flat with 1px top-light / bottom-dark bevel, very calm
    im, d = mk()
    rect(d, 0, 0, 15, 15, f1)
    rect(d, 0, 0, 15, 0, shade(f1, 1.06))
    rect(d, 0, 15, 15, 15, shade(f1, 0.94))
    rect(d, 0, 0, 0, 15, shade(f1, 1.02))
    rect(d, 15, 0, 15, 15, shade(f1, 0.97))
    tiles.append(im)

    # 1: floor variant — faint darker speckle cluster (very low contrast)
    im, d = mk()
    rect(d, 0, 0, 15, 15, f1)
    rect(d, 0, 0, 15, 0, shade(f1, 1.06))
    rect(d, 0, 15, 15, 15, shade(f1, 0.94))
    px(d, 5, 6, shade(f1, 0.93))
    px(d, 11, 11, shade(f1, 0.94))
    tiles.append(im)

    # 2: floor variant — tiny faint crack (barely visible)
    im, d = mk()
    rect(d, 0, 0, 15, 15, f2)
    rect(d, 0, 0, 15, 0, shade(f2, 1.06))
    rect(d, 0, 15, 15, 15, shade(f2, 0.94))
    rect(d, 4, 4, 7, 4, shade(f2, 0.95))
    rect(d, 7, 4, 7, 7, shade(f2, 0.96))
    tiles.append(im)

    # 3: floor variant — single quiet seam line (short, soft)
    im, d = mk()
    rect(d, 0, 0, 15, 15, f3)
    rect(d, 0, 0, 15, 0, shade(f3, 1.05))
    rect(d, 0, 15, 15, 15, shade(f3, 0.95))
    rect(d, 0, 8, 15, 8, shade(f3, 0.96))
    tiles.append(im)

    # 4: wall TOP surface — solid slab with bevel edges (raised look)
    im, d = mk()
    rect(d, 0, 0, 15, 15, wt)
    rect(d, 0, 0, 15, 1, shade(wt, 1.35))
    rect(d, 0, 2, 15, 2, shade(wt, 1.12))
    rect(d, 0, 14, 15, 15, shade(wt, 0.72))
    rect(d, 0, 0, 1, 15, shade(wt, 1.15))
    rect(d, 15, 0, 15, 15, shade(wt, 0.85))
    rect(d, 3, 4, 5, 6, shade(wt, 0.88))
    rect(d, 10, 9, 12, 11, shade(wt, 0.9))
    tiles.append(im)

    # 5: wall FRONT face — bricks + top cap + bottom core shadow
    im, d = mk()
    rect(d, 0, 0, 15, 15, wf)
    # top cap (the wall slab seen from above)
    rect(d, 0, 0, 15, 3, wt)
    rect(d, 0, 0, 15, 0, shade(wt, 1.3))
    rect(d, 0, 3, 15, 3, shade(wt, 0.7))
    # face bricks
    rect(d, 0, 4, 15, 7, shade(wf, 1.18))
    rect(d, 0, 8, 15, 11, wf)
    rect(d, 0, 12, 15, 15, shade(wf, 0.86))
    # mortar seams
    rect(d, 0, 7, 15, 7, shade(wf, 0.68))
    rect(d, 0, 11, 15, 11, shade(wf, 0.68))
    rect(d, 5, 4, 5, 7, shade(wf, 0.72))
    rect(d, 11, 8, 11, 11, shade(wf, 0.72))
    rect(d, 3, 12, 3, 15, shade(wf, 0.72))
    # bottom core shadow (wall meets floor)
    rect(d, 0, 15, 15, 15, shade(wf, 0.5))
    tiles.append(im)

    # 6: pillar — base, shaft with highlight, cap
    im, d = mk()
    rect(d, 0, 0, 15, 15, f1)
    rect(d, 3, 13, 12, 15, shade(hex_c('#2a2a34'), 1.0))
    rect(d, 4, 2, 11, 13, shade(wt, 1.45))
    rect(d, 4, 2, 6, 13, shade(wt, 1.75))
    rect(d, 3, 1, 12, 3, shade(wt, 1.9))
    rect(d, 3, 12, 12, 13, shade(wt, 1.0))
    rect(d, 11, 4, 11, 12, shade(wt, 1.1))
    tiles.append(im)

    # 7: crate — wood with dark outline + cross braces
    im, d = mk()
    rect(d, 0, 0, 15, 15, f1)
    rect(d, 1, 1, 14, 14, hex_c('#9c6234'))
    rect(d, 1, 1, 14, 1, hex_c('#5b3a1e'))
    rect(d, 1, 14, 14, 14, hex_c('#5b3a1e'))
    rect(d, 1, 1, 1, 14, hex_c('#5b3a1e'))
    rect(d, 14, 1, 14, 14, hex_c('#5b3a1e'))
    rect(d, 1, 7, 14, 8, hex_c('#6e4422'))
    rect(d, 7, 1, 8, 14, hex_c('#6e4422'))
    rect(d, 2, 2, 5, 4, hex_c('#bd7d3e'))
    px(d, 3, 3, hex_c('#c9924e'))
    tiles.append(im)

    # 8: door CLOSED — stone frame + red bars
    im, d = mk()
    rect(d, 0, 0, 15, 15, wf)
    rect(d, 0, 0, 15, 2, wt)
    rect(d, 1, 3, 14, 14, hex_c('#1a1420'))
    rect(d, 1, 3, 2, 14, shade(wf, 1.3))
    rect(d, 13, 3, 14, 14, shade(wf, 1.3))
    rect(d, 1, 3, 14, 3, shade(wf, 1.3))
    for bx in (4, 7, 10):
        rect(d, bx, 4, bx + 1, 13, hex_c('#c23b4e'))
    rect(d, 1, 13, 14, 14, shade(wf, 0.6))
    tiles.append(im)

    # 9: door OPEN — frame + glowing opening
    im, d = mk()
    rect(d, 0, 0, 15, 15, wf)
    rect(d, 0, 0, 15, 2, wt)
    rect(d, 1, 3, 14, 14, hex_c('#0e1120'))
    rect(d, 1, 3, 2, 14, shade(wf, 1.3))
    rect(d, 13, 3, 14, 14, shade(wf, 1.3))
    rect(d, 1, 3, 14, 3, shade(wf, 1.3))
    oval(d, 3, 5, 12, 13, hex_c('#2ea0a8'))
    oval(d, 5, 7, 10, 12, hex_c('#7ef0ff'))
    px(d, 6, 8, WHITE)
    rect(d, 1, 13, 14, 14, shade(wf, 0.6))
    tiles.append(im)

    # 10: wall top inner edge — corner shading for side walls
    im, d = mk()
    rect(d, 0, 0, 15, 15, wt)
    rect(d, 0, 0, 15, 1, shade(wt, 1.3))
    rect(d, 13, 0, 15, 15, shade(wt, 0.78))
    rect(d, 0, 14, 15, 15, shade(wt, 0.72))
    rect(d, 12, 4, 13, 12, shade(wt, 0.88))
    tiles.append(im)

    # 11: soft shadow strip (semi-transparent) — drawn on floor under walls
    im, d = mk()
    rect(d, 0, 0, 15, 15, (0, 0, 0, 70))
    rect(d, 0, 0, 15, 4, (0, 0, 0, 30))
    tiles.append(im)

    return tiles


BIOME_SPECS = {
    'forest':  dict(f1='#3b6e4c', f2='#356344', f3='#2e573b', wt='#223b2b', wf='#4c3a2d', ac='#7ef08a'),
    'ice':     dict(f1='#4a7c99', f2='#42708a', f3='#5c93b0', wt='#1f3e52', wf='#325970', ac='#a8f0ff'),
    'inferno': dict(f1='#5e2a24', f2='#52241f', f3='#733322', wt='#2e1414', wf='#451d1a', ac='#ff8b2e'),
    'castle':  dict(f1='#4a4e5e', f2='#424654', f3='#5c566b', wt='#252733', wf='#373b4a', ac='#ffd54f'),
    'desert':  dict(f1='#c2a35e', f2='#b8985a', f3='#d0b06a', wt='#6e5322', wf='#8a6a30', ac='#ffe082'),
    'underwater': dict(f1='#1e5e70', f2='#1a5464', f3='#26708a', wt='#0e3040', wf='#143d4d', ac='#4fc3f7'),
    'space':   dict(f1='#2a2444', f2='#241f3c', f3='#342e54', wt='#141024', wf='#1c1830', ac='#9c6eff'),
    'haunted': dict(f1='#3a3450', f2='#332e48', f3='#443e5e', wt='#1a1626', wf='#251f36', ac='#c06eff'),
}


def make_weapon(kind):
    img = Image.new('RGBA', (24, 16), TRANS)
    d = ImageDraw.Draw(img)
    steel = hex_c('#d8e4f0')
    dark = hex_c('#4c5766')
    wood = hex_c('#9c6234')
    gold = hex_c('#ffd54f')

    if kind == 'sword':
        rect(d, 2, 7, 7, 9, wood)
        rect(d, 7, 5, 9, 11, gold)
        rect(d, 9, 6, 20, 9, steel)
        rect(d, 9, 6, 20, 7, WHITE)
        rect(d, 20, 7, 22, 8, WHITE)
    elif kind == 'greatsword':
        rect(d, 1, 7, 6, 9, wood)
        rect(d, 6, 4, 8, 12, gold)
        rect(d, 8, 4, 21, 11, steel)
        rect(d, 8, 5, 20, 6, WHITE)
        rect(d, 21, 6, 23, 9, WHITE)
    elif kind == 'dagger':
        rect(d, 4, 7, 9, 9, wood)
        rect(d, 9, 6, 11, 10, gold)
        rect(d, 11, 6, 19, 9, steel)
        rect(d, 12, 6, 18, 7, WHITE)
    elif kind == 'spear':
        rect(d, 1, 7, 17, 9, wood)
        rect(d, 17, 5, 22, 10, steel)
        px(d, 23, 7, WHITE)
    elif kind == 'hammer':
        rect(d, 2, 7, 16, 9, wood)
        rect(d, 14, 2, 21, 13, steel)
        rect(d, 14, 2, 21, 4, gold)
    elif kind == 'katana':
        rect(d, 2, 7, 7, 9, hex_c('#b82838'))
        rect(d, 7, 5, 9, 11, gold)
        rect(d, 9, 6, 22, 8, hex_c('#f0f8ff'))
    elif kind == 'dual_blades':
        rect(d, 3, 4, 18, 6, steel)
        rect(d, 5, 10, 20, 12, hex_c('#ff5e7e'))
    elif kind == 'pistol':
        rect(d, 6, 8, 10, 13, wood)
        rect(d, 6, 5, 18, 8, dark)
        rect(d, 10, 5, 17, 6, steel)
    elif kind == 'rifle':
        rect(d, 2, 7, 10, 11, wood)
        rect(d, 7, 5, 21, 8, dark)
        rect(d, 12, 8, 14, 12, dark)
        rect(d, 8, 5, 20, 6, steel)
    elif kind == 'shotgun':
        rect(d, 2, 7, 10, 11, wood)
        rect(d, 7, 5, 21, 9, dark)
        rect(d, 13, 8, 17, 10, wood)
    elif kind == 'sniper':
        rect(d, 1, 7, 9, 11, dark)
        rect(d, 6, 6, 23, 8, steel)
        rect(d, 10, 3, 15, 5, gold)
    elif kind == 'smg':
        rect(d, 5, 7, 9, 12, dark)
        rect(d, 5, 5, 17, 8, hex_c('#586578'))
        rect(d, 12, 8, 14, 13, dark)
    elif kind == 'rocket':
        rect(d, 2, 4, 19, 11, hex_c('#4e6e46'))
        rect(d, 18, 5, 22, 10, hex_c('#ff5252'))
        rect(d, 6, 10, 11, 13, dark)
    elif kind == 'laser':
        rect(d, 3, 5, 18, 10, hex_c('#425978'))
        rect(d, 10, 6, 21, 9, hex_c('#42f5ff'))
        rect(d, 6, 10, 9, 13, hex_c('#ffd54f'))
    elif kind == 'bow':
        rect(d, 8, 1, 11, 14, wood)
        rect(d, 11, 2, 14, 5, wood)
        rect(d, 11, 10, 14, 13, wood)
        rect(d, 8, 2, 8, 13, WHITE)
    elif kind == 'crossbow':
        rect(d, 4, 7, 19, 9, wood)
        rect(d, 13, 2, 16, 13, steel)
        rect(d, 19, 7, 22, 8, hex_c('#ffd54f'))
    elif kind == 'scythe':
        rect(d, 3, 8, 17, 10, hex_c('#3d2b20'))
        rect(d, 15, 2, 17, 9, hex_c('#3d2b20'))
        rect(d, 15, 2, 22, 4, steel)
        rect(d, 19, 4, 23, 7, shade(steel, 1.1))
        px(d, 23, 4, WHITE)
        rect(d, 13, 6, 16, 12, gold)
    elif kind == 'trident':
        rect(d, 2, 7, 15, 9, hex_c('#2f6e5e'))
        rect(d, 15, 4, 17, 12, steel)
        rect(d, 17, 3, 19, 12, steel)
        rect(d, 20, 2, 22, 13, steel)
        px(d, 21, 1, WHITE)
        px(d, 18, 2, WHITE)
        rect(d, 15, 12, 17, 14, gold)
    elif kind == 'chakram':
        oval(d, 6, 2, 20, 15, steel)
        oval(d, 10, 5, 16, 12, TRANS)
        oval(d, 11, 6, 15, 11, hex_c('#5ce1ff'))
        rect(d, 12, 1, 13, 4, steel)
        rect(d, 12, 13, 13, 16, steel)
        rect(d, 5, 8, 8, 9, steel)
        rect(d, 18, 8, 21, 9, steel)
    else:
        gem_colors = {
            'fire_staff': '#ff6430', 'ice_staff': '#6ee7ff', 'lightning_staff': '#ffea00',
            'poison_staff': '#7ef059', 'summon_staff': '#c88cff', 'void_staff': '#9d4edd', 'holy_orb': '#ffe66d',
        }
        gc = hex_c(gem_colors.get(kind, '#ff6430'))
        rect(d, 2, 7, 16, 9, wood)
        oval(d, 15, 4, 22, 11, gc)
        px(d, 17, 6, WHITE)
    return auto_outline(img)


WEAPON_LIST = [
    'sword', 'greatsword', 'dagger', 'spear', 'hammer', 'katana', 'dual_blades',
    'pistol', 'rifle', 'shotgun', 'sniper', 'smg', 'rocket', 'laser', 'bow', 'crossbow',
    'fire_staff', 'ice_staff', 'lightning_staff', 'poison_staff', 'summon_staff', 'void_staff', 'holy_orb',
    'scythe', 'trident', 'chakram',
]


def make_chest(tier, is_open):
    img = Image.new('RGBA', (24, 24), TRANS)
    d = ImageDraw.Draw(img)
    palettes = {
        'wooden': ('#9e6532', '#6b3e1b', '#c9d6e4'),
        'silver': ('#b2c4d9', '#6e8099', '#5ce1ff'),
        'gold':   ('#ffd54f', '#b8860b', '#ff5252'),
        'boss':   ('#9c36b5', '#5a1e78', '#ffd54f'),
    }
    main, dk, gem = map(hex_c, palettes[tier])
    if not is_open:
        rect(d, 3, 8, 20, 20, main)
        rect(d, 3, 13, 20, 15, dk)
        rect(d, 3, 8, 20, 10, shade(main, 1.22))
        rect(d, 10, 12, 13, 16, gem)
        px(d, 11, 13, WHITE)
    else:
        rect(d, 3, 4, 20, 10, dk)
        rect(d, 3, 12, 20, 20, main)
        rect(d, 5, 10, 18, 13, hex_c('#fff59d'))
    return auto_outline(img)


def make_pickup(kind):
    img = Image.new('RGBA', (16, 16), TRANS)
    d = ImageDraw.Draw(img)
    if kind == 'heart':
        c = hex_c('#ff425e')
        rect(d, 3, 4, 6, 8, c)
        rect(d, 9, 4, 12, 8, c)
        rect(d, 4, 7, 11, 10, c)
        rect(d, 6, 10, 9, 12, c)
        px(d, 4, 5, WHITE)
    elif kind == 'energy':
        c = hex_c('#3ec8ff')
        rect(d, 7, 2, 8, 13, c)
        rect(d, 2, 7, 13, 8, c)
        rect(d, 5, 5, 10, 10, hex_c('#a8f0ff'))
    elif kind == 'coin':
        oval(d, 3, 3, 12, 12, hex_c('#ffd54f'))
        rect(d, 6, 5, 9, 10, hex_c('#fff59d'))
        rect(d, 7, 6, 8, 9, hex_c('#b8860b'))
    elif kind == 'armor':
        c = hex_c('#9ab6cf')
        rect(d, 3, 3, 12, 10, c)
        rect(d, 5, 10, 10, 13, c)
        rect(d, 4, 4, 7, 7, WHITE)
    return auto_outline(img)


def make_fx_sheet():
    """Dedicated crisp FX sprite sheet: muzzle flash (3), explosion (4), hit spark (2)."""
    im = Image.new('RGBA', (32 * 4, 64), TRANS)
    d = ImageDraw.Draw(im)
    # Row 0: Muzzle flash frames (16x16 placed inside 32x32 cells)
    for f, r in enumerate((10, 7, 4)):
        cx, cy = f * 32 + 16, 16
        oval(d, cx - r, cy - r, cx + r, cy + r, hex_c('#ff9100' if f > 0 else '#fff59d'))
        oval(d, cx - max(2, r - 3), cy - max(2, r - 3), cx + max(2, r - 3), cy + max(2, r - 3), WHITE)
    # Row 1: Explosion burst frames
    for f, r in enumerate((7, 12, 14, 9)):
        cx, cy = f * 32 + 16, 48
        col = hex_c(('#fff59d', '#ff9100', '#ff3d00', '#544a5c')[f])
        oval(d, cx - r, cy - r, cx + r, cy + r, col)
        if f < 2:
            oval(d, cx - r // 2, cy - r // 2, cx + r // 2, cy + r // 2, WHITE)
    return im


def make_prop_tiles():
    """Shared environment props: crate, barrel, spike down/up, poison, lava, statue, fountain."""
    tiles = []

    def mk():
        im = Image.new('RGBA', (16, 16), TRANS)
        return im, ImageDraw.Draw(im)

    # 0: wooden crate
    im, d = mk()
    rect(d, 1, 1, 14, 14, hex_c('#9c6234'))
    rect(d, 1, 1, 14, 3, hex_c('#bd7d3e'))
    rect(d, 1, 7, 14, 8, hex_c('#6e4422'))
    rect(d, 7, 1, 8, 14, hex_c('#6e4422'))
    rect(d, 2, 2, 4, 4, hex_c('#c9924e'))
    tiles.append(im)

    # 1: explosive barrel
    im, d = mk()
    rect(d, 3, 2, 12, 14, hex_c('#8a3324'))
    rect(d, 4, 3, 8, 6, hex_c('#b8503a'))
    rect(d, 3, 5, 12, 6, hex_c('#4a342c'))
    rect(d, 3, 10, 12, 11, hex_c('#4a342c'))
    rect(d, 6, 0, 9, 3, hex_c('#5b4a3a'))
    oval(d, 5, 0, 9, 3, hex_c('#ff9100'))
    px(d, 6, 1, hex_c('#ffea00'))
    rect(d, 7, 7, 9, 9, hex_c('#ffd54f'))
    tiles.append(im)

    # 2: spikes retracted
    im, d = mk()
    rect(d, 0, 0, 15, 15, hex_c('#2b2b33'))
    rect(d, 1, 12, 4, 13, hex_c('#7a7f8a'))
    rect(d, 6, 13, 9, 13, hex_c('#7a7f8a'))
    rect(d, 11, 12, 14, 13, hex_c('#7a7f8a'))
    tiles.append(im)

    # 3: spikes extended
    im, d = mk()
    rect(d, 0, 0, 15, 15, hex_c('#2b2b33'))
    for bx in (1, 6, 11):
        rect(d, bx, 2, bx + 3, 13, hex_c('#b8c4d4'))
        rect(d, bx + 1, 2, bx + 2, 6, WHITE)
        px(d, bx + 1, 1, hex_c('#e6f0ff'))
    tiles.append(im)

    # 4: poison pool
    im, d = mk()
    oval(d, 0, 2, 15, 14, hex_c('#4caf50'))
    oval(d, 2, 4, 13, 12, hex_c('#7ef059'))
    oval(d, 4, 5, 8, 9, hex_c('#c8f7a0'))
    oval(d, 9, 8, 12, 11, hex_c('#2e7d32'))
    tiles.append(im)

    # 5: lava pool
    im, d = mk()
    oval(d, 0, 2, 15, 14, hex_c('#d84315'))
    oval(d, 1, 4, 14, 13, hex_c('#ff6d00'))
    oval(d, 3, 5, 9, 10, hex_c('#ffab40'))
    oval(d, 9, 7, 13, 11, hex_c('#ffd54f'))
    rect(d, 5, 3, 6, 5, hex_c('#fff59d'))
    tiles.append(im)

    # 6: ability statue
    im, d = mk()
    rect(d, 3, 11, 12, 15, hex_c('#5a6270'))
    rect(d, 5, 4, 10, 12, hex_c('#9fb3c8'))
    rect(d, 6, 2, 9, 5, hex_c('#b8cfe0'))
    rect(d, 6, 6, 8, 7, hex_c('#c06eff'))
    rect(d, 7, 9, 8, 10, hex_c('#c06eff'))
    rect(d, 2, 13, 13, 15, hex_c('#454c58'))
    tiles.append(im)

    # 7: healing fountain
    im, d = mk()
    rect(d, 1, 9, 14, 15, hex_c('#5a6270'))
    rect(d, 2, 10, 13, 14, hex_c('#7a8798'))
    oval(d, 2, 6, 13, 11, hex_c('#4fc3f7'))
    oval(d, 4, 7, 11, 10, hex_c('#b3ecff'))
    rect(d, 7, 3, 8, 7, hex_c('#b3ecff'))
    px(d, 7, 2, WHITE)
    tiles.append(im)

    return tiles


PROP_LIST = ['crate', 'barrel', 'spike_down', 'spike_up', 'poison', 'lava', 'statue', 'fountain']


def build_all():
    manifest = {'sheets': {}, 'sprites': {}}

    # 1. Heroes + NPCs + turret + pets
    total_rows = len(HERO_SPECS) + sum(len(v) for v in HERO_SKIN_SPECS.values()) + len(NPC_SPECS) + 1
    hero_sheet = Image.new('RGBA', (32 * 4, 32 * total_rows), TRANS)
    row = 0
    for hid, spec in HERO_SPECS.items():
        frames = []
        for f in range(4):
            hero_sheet.paste(make_chibi_hero(spec, f), (f * 32, row * 32))
            frames.append([f * 32, row * 32, 32, 32])
        manifest['sprites']['hero_' + hid] = {'sheet': 'sk_heroes', 'frames': frames, 'w': 32, 'h': 32}
        row += 1

    # Hero skins (palette-swapped variants, 4 frames each)
    for hid, skins in HERO_SKIN_SPECS.items():
        for skin_id, overrides in skins:
            spec = dict(HERO_SPECS[hid])
            spec.update(overrides)
            frames = []
            for f in range(4):
                hero_sheet.paste(make_chibi_hero(spec, f), (f * 32, row * 32))
                frames.append([f * 32, row * 32, 32, 32])
            manifest['sprites']['hero_' + hid + '_' + skin_id] = {'sheet': 'sk_heroes', 'frames': frames, 'w': 32, 'h': 32}
            row += 1

    for nid, spec in NPC_SPECS.items():
        frames = []
        for f in range(2):
            hero_sheet.paste(make_chibi_hero(spec, f), (f * 32, row * 32))
            frames.append([f * 32, row * 32, 32, 32])
        manifest['sprites']['npc_' + nid] = {'sheet': 'sk_heroes', 'frames': frames, 'w': 32, 'h': 32}
        row += 1

    erow = row * 32
    for f in range(2):
        hero_sheet.paste(make_turret(f), (f * 24, erow))
    manifest['sprites']['turret'] = {'sheet': 'sk_heroes', 'frames': [[0, erow, 24, 24], [24, erow, 24, 24]], 'w': 24, 'h': 24}

    px_x = 48
    for pet in ('cat', 'slime_pet', 'dragon_pet'):
        pframes = []
        for f in range(2):
            hero_sheet.paste(make_pet(pet, f), (px_x, erow))
            pframes.append([px_x, erow, 20, 20])
            px_x += 20
        manifest['sprites']['pet_' + pet] = {'sheet': 'sk_heroes', 'frames': pframes, 'w': 20, 'h': 20}

    # Pet skins (tinted variants) on their own row
    prow = erow + 24
    def tint_pet(kind, frame, swap):
        img = make_pet(kind, frame)
        px = img.load()
        for yy in range(img.height):
            for xx in range(img.width):
                r, g, b, a = px[xx, yy]
                if a > 0:
                    px[xx, yy] = (min(255, int(r * swap[0])), min(255, int(g * swap[1])), min(255, int(b * swap[2])), a)
        return img
    pet_skin_defs = [
        ('cat', 'gold_cat', (1.7, 1.35, 0.55)),
        ('slime_pet', 'shadow_slime', (0.5, 0.45, 0.75)),
        ('dragon_pet', 'snow_whelp', (1.35, 1.5, 1.8)),
    ]
    for kind, skin_id, swap in pet_skin_defs:
        pframes = []
        for f in range(2):
            hero_sheet.paste(tint_pet(kind, f, swap), (px_x, prow))
            pframes.append([px_x, prow, 20, 20])
            px_x += 20
        manifest['sprites']['petskin_' + skin_id] = {'sheet': 'sk_heroes', 'frames': pframes, 'w': 20, 'h': 20}

    hero_sheet.save(os.path.join(OUT_DIR, 'sk_heroes.png'))
    manifest['sheets']['sk_heroes'] = 'assets/pixel/sheets/sk_heroes.png'

    # 2. Enemies (2 per row, 4 animation frames each: 0/1 idle, 2/3 walk-step)
    en_rows = (len(ENEMY_LIST) + 1) // 2
    en_sheet = Image.new('RGBA', (32 * 8, 32 * en_rows), TRANS)
    for i, eid in enumerate(ENEMY_LIST):
        base_x = (i % 2) * 4 * 32
        er = i // 2
        frames = []
        for f in range(4):
            cell = make_enemy(eid, f % 2)
            if f >= 2:
                # walk step: whole sprite drops 1px toward the ground
                shifted = Image.new('RGBA', (32, 32), TRANS)
                shifted.paste(cell, (0, 1), cell)
                cell = shifted
            en_sheet.paste(cell, (base_x + f * 32, er * 32))
            frames.append([base_x + f * 32, er * 32, 32, 32])
        manifest['sprites']['enemy_' + eid] = {'sheet': 'sk_enemies', 'frames': frames, 'w': 32, 'h': 32}
    en_sheet.save(os.path.join(OUT_DIR, 'sk_enemies.png'))
    manifest['sheets']['sk_enemies'] = 'assets/pixel/sheets/sk_enemies.png'

    # 3. Bosses (4 frames x 5 bosses = 256x320)
    bs_sheet = Image.new('RGBA', (64 * 4, 64 * len(BOSS_LIST)), TRANS)
    for br, bid in enumerate(BOSS_LIST):
        frames = []
        for f in range(4):
            bs_sheet.paste(make_boss(bid, f), (f * 64, br * 64))
            frames.append([f * 64, br * 64, 64, 64])
        manifest['sprites']['boss_' + bid] = {'sheet': 'sk_bosses', 'frames': frames, 'w': 64, 'h': 64}
    bs_sheet.save(os.path.join(OUT_DIR, 'sk_bosses.png'))
    manifest['sheets']['sk_bosses'] = 'assets/pixel/sheets/sk_bosses.png'

    # 4. Biome tiles + shared prop row
    BIOME_ROW_ORDER = ('forest', 'ice', 'volcano', 'castle', 'desert', 'underwater', 'space', 'haunted')
    ROW_PALETTE = {'volcano': 'inferno'}
    tl_sheet = Image.new('RGBA', (16 * 12, 16 * (len(BIOME_ROW_ORDER) + 1)), TRANS)
    for tr, bname in enumerate(BIOME_ROW_ORDER):
        pal = BIOME_SPECS[ROW_PALETTE.get(bname, bname)]
        for tc, t in enumerate(make_biome_tiles(pal)):
            tl_sheet.paste(t, (tc * 16, tr * 16))
        manifest['sprites']['biome_' + bname] = {'sheet': 'sk_tiles', 'row': tr, 'size': 16}
    manifest['sprites']['biome_inferno'] = {'sheet': 'sk_tiles', 'row': 2, 'size': 16}  # legacy alias
    for tc, (t, pname) in enumerate(zip(make_prop_tiles(), PROP_LIST)):
        tl_sheet.paste(t, (tc * 16, 4 * 16))
        manifest['sprites']['prop_' + pname] = {'sheet': 'sk_tiles', 'row': 4, 'col': tc, 'size': 16}
    tl_sheet.save(os.path.join(OUT_DIR, 'sk_tiles.png'))
    manifest['sheets']['sk_tiles'] = 'assets/pixel/sheets/sk_tiles.png'

    # 5. Weapons
    wp_sheet = Image.new('RGBA', (24 * 6, 16 * ((len(WEAPON_LIST) + 5) // 6)), TRANS)
    for i, wid in enumerate(WEAPON_LIST):
        c, r = i % 6, i // 6
        wp_sheet.paste(make_weapon(wid), (c * 24, r * 16))
        manifest['sprites']['wpn_' + wid] = {'sheet': 'sk_weapons', 'frame': [c * 24, r * 16, 24, 16], 'w': 24, 'h': 16}
    wp_sheet.save(os.path.join(OUT_DIR, 'sk_weapons.png'))
    manifest['sheets']['sk_weapons'] = 'assets/pixel/sheets/sk_weapons.png'

    # 6. Items & Chests
    it_sheet = Image.new('RGBA', (24 * 4, 24 * 2 + 16), TRANS)
    for i, tier in enumerate(('wooden', 'silver', 'gold', 'boss')):
        it_sheet.paste(make_chest(tier, False), (i * 24, 0))
        it_sheet.paste(make_chest(tier, True), (i * 24, 24))
        manifest['sprites']['chest_' + tier] = {'sheet': 'sk_items', 'closed': [i * 24, 0, 24, 24], 'open': [i * 24, 24, 24, 24]}
    for i, pk in enumerate(('heart', 'energy', 'coin', 'armor')):
        it_sheet.paste(make_pickup(pk), (i * 16, 48))
        manifest['sprites']['pickup_' + pk] = {'sheet': 'sk_items', 'frame': [i * 16, 48, 16, 16], 'w': 16, 'h': 16}
    it_sheet.save(os.path.join(OUT_DIR, 'sk_items.png'))
    manifest['sheets']['sk_items'] = 'assets/pixel/sheets/sk_items.png'

    # 7. Dedicated FX sheet
    fx_sheet = make_fx_sheet()
    fx_sheet.save(os.path.join(OUT_DIR, 'sk_fx.png'))
    manifest['sheets']['sk_fx'] = 'assets/pixel/sheets/sk_fx.png'
    manifest['sprites']['fx_muzzle'] = {'sheet': 'sk_fx', 'frames': [[0, 0, 32, 32], [32, 0, 32, 32], [64, 0, 32, 32]]}
    manifest['sprites']['fx_explosion'] = {'sheet': 'sk_fx', 'frames': [[0, 32, 32, 32], [32, 32, 32, 32], [64, 32, 32, 32], [96, 32, 32, 32]]}

    out_js = os.path.join(ROOT, 'game', 'sk-assets.js')
    with open(out_js, 'w', encoding='utf-8') as f:
        f.write('/* Auto-generated by tools/generate_pixel_art.py — 100% original pixel art v2 */\n')
        f.write('(function (root) {\n')
        f.write('  "use strict";\n')
        f.write('  const SK_ASSETS = ' + json.dumps(manifest, separators=(',', ':')) + ';\n')
        f.write('  const SKArt = {\n')
        f.write('    manifest: SK_ASSETS, images: {}, loaded: false,\n')
        f.write('    load: function () {\n')
        f.write('      if (this._p) return this._p;\n')
        f.write('      const self = this, keys = Object.keys(SK_ASSETS.sheets);\n')
        f.write('      this._p = Promise.all(keys.map(function (k) {\n')
        f.write('        return new Promise(function (res) {\n')
        f.write('          const img = new Image();\n')
        f.write('          img.onload = function () { self.images[k] = img; res(); };\n')
        f.write('          img.onerror = function () { res(); };\n')
        f.write('          img.src = SK_ASSETS.sheets[k];\n')
        f.write('        });\n')
        f.write('      })).then(function () { self.loaded = true; });\n')
        f.write('      return this._p;\n')
        f.write('    },\n')
        f.write('    sprite: function (id) { return SK_ASSETS.sprites[id] || null; }\n')
        f.write('  };\n')
        f.write('  if (typeof module === "object" && module.exports) module.exports = { SK_ASSETS, SKArt };\n')
        f.write('  else { root.DL = root.DL || {}; root.DL.SK_ASSETS = SK_ASSETS; root.DL.SKArt = SKArt; }\n')
        f.write('})(typeof window !== "undefined" ? window : globalThis);\n')

    print('Generated v2 Soul Knight pixel sheets:')
    for k, v in manifest['sheets'].items():
        p = os.path.join(ROOT, v)
        print(f'  {v}: {Image.open(p).size} ({os.path.getsize(p)} bytes)')


if __name__ == '__main__':
    build_all()
