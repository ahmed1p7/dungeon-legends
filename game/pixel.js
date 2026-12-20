/* Dungeon Legends — طبقة الرسم البكسلي (أسلوب Soul Knight)
 * ============================================================
 * تعتمد على game/assets.js (DLAssets + DL_PACK) وأوراق الرسومات في
 * assets/pixel/sheets/. إن فشل تحميل الأوراق لأي سبب تعود اللعبة
 * تلقائياً إلى الرسم الهندسي القديم (Pixel.ready() === false).
 *
 * ملاحظة: بناء الخلفية حتمي (hash ثابت لكل إحداثي) لذلك يرى جميع
 * اللاعبين في الغرفة نفس تخطيط البلاطات والديكالات على شاشاتهم.
 */
(function (root) {
  'use strict';

  var A = null;                 /* DLAssets */
  var readyFlag = false;
  var bgCache = {};             /* worldIndex -> {canvas, torches, braziers, banners} */
  var animState = {};            /* مفتاح -> حالة الحركة لكل كيان */

  var W = 800, H = 600, T = 16;

  /* ---------- جداول المطابقة بين منطق اللعبة والرسومات ---------- */

  var HERO_SPRITE = {
    knight: 'knight', rogue: 'ranger', mage: 'wizard',
    engineer: 'ranger', alchemist: 'wizard', paladin: 'knight'
  };

  var ENEMY_SPRITE = { grunt: 'goblin', runner: 'skeleton', tank: 'zombie', spitter: 'slime' };
  var BOSS_SPRITE = ['goblin_king', 'skeleton_king'];

  /* id السلاح -> [العائلة، الندرة] (تتدرج الندرة مع قوة السلاح) */
  var WEAPON_SPRITE = {
    0: ['pistol', 'common'], 1: ['pistol', 'uncommon'], 2: ['energy_bow', 'common'],
    3: ['staff', 'uncommon'], 4: ['staff', 'rare'], 5: ['staff', 'epic'],
    6: ['shotgun', 'common'], 7: ['shotgun', 'rare'], 8: ['machine_gun', 'common'],
    9: ['machine_gun', 'uncommon'], 10: ['machine_gun', 'rare'], 11: ['machine_gun', 'epic'],
    12: ['pistol', 'rare'], 13: ['machine_gun', 'epic'], 14: ['shotgun', 'epic'],
    15: ['pistol', 'epic'], 16: ['shotgun', 'uncommon'], 17: ['machine_gun', 'legendary'],
    18: ['energy_bow', 'rare'], 19: ['energy_bow', 'epic'], 20: ['staff', 'rare'],
    21: ['staff', 'epic'], 22: ['machine_gun', 'epic'], 23: ['shotgun', 'legendary'],
    24: ['pistol', 'legendary'], 25: ['machine_gun', 'rare'], 26: ['staff', 'legendary'],
    27: ['sword', 'legendary'], 28: ['machine_gun', 'mythic'], 29: ['staff', 'mythic']
  };

  /* لكل عالم: بلاط الأرضية (توزيع موزون) + الديكالات [اسم، عدد] + عناصر ثابتة */
  var WORLDS_CFG = [
    { /* 0 الغابة المنسية */
      floors: ['floor_dirt', 'floor_dirt', 'floor_dirt', 'floor_dirt', 'floor_stone_c'],
      decals: [['grass_a', 14], ['grass_b', 9], ['mushroom_a', 3], ['mushroom_b', 2], ['bones_small', 1]],
      props: [['bones_pile', 2]],
      banners: false, braziers: false
    },
    { /* 1 سراديب الجليد */
      floors: ['floor_stone_a', 'floor_stone_a', 'floor_stone_b', 'floor_stone_c', 'floor_stone_a'],
      decals: [['crack_decal', 5], ['bones_small', 3]],
      props: [['bones_pile', 5], ['gold_pile', 1], ['crate', 1]],
      banners: false, braziers: false
    },
    { /* 2 الصحراء المحترقة */
      floors: ['floor_dirt', 'floor_stone_c', 'floor_dirt', 'floor_dirt', 'floor_stone_c'],
      decals: [['bones_small', 6], ['crack_decal', 3]],
      props: [['barrel', 5], ['crate', 4], ['bones_pile', 3]],
      banners: false, braziers: false
    },
    { /* 3 مصنع الظلال */
      floors: ['floor_wood', 'floor_stone_c', 'floor_wood', 'floor_stone_c', 'floor_stone_b'],
      decals: [['crack_decal', 6]],
      props: [['crate', 6], ['barrel', 4], ['gold_pile', 1]],
      banners: false, braziers: true
    },
    { /* 4 قلعة التنين */
      floors: ['floor_stone_b', 'floor_stone_a', 'floor_stone_b', 'floor_stone_c', 'floor_stone_a'],
      decals: [['crack_decal', 4], ['bones_small', 3]],
      props: [['gold_pile', 2], ['bones_pile', 2], ['barrel', 2]],
      banners: true, braziers: false
    }
  ];

  var PILLARS = [[270, 130], [530, 130], [270, 470], [530, 470]];

  /* ألوان مقذوفات الحزمة لتحويل لون السلاح إلى أقرب sprite */
  var BULLET_COLORS = [
    ['bullet_red', 255, 74, 68],
    ['bullet_cyan', 85, 230, 255],
    ['bullet_yel', 255, 225, 77],
    ['bullet_grn', 125, 255, 94],
    ['bullet_pur', 176, 106, 255],
    ['bullet_white', 255, 255, 255]
  ];

  /* ---------- أدوات مساعدة ---------- */

  function hash2(x, y, seed) {
    var n = (x * 374761393 + y * 668265263 + seed * 974634571) | 0;
    n = ((n ^ (n >>> 13)) * 1274126177) | 0;
    n = (n ^ (n >>> 16)) >>> 0;
    return n / 4294967296;
  }

  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function parseHex(hex) {
    var s = String(hex || '').replace('#', '');
    if (s.length !== 6) return null;
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }

  function bulletSprite(color) {
    var c = parseHex(color);
    if (!c) return 'bullet_white';
    var best = 'bullet_white', bestD = Infinity;
    for (var i = 0; i < BULLET_COLORS.length; i++) {
      var r = BULLET_COLORS[i];
      var d = (c[0] - r[1]) * (c[0] - r[1]) + (c[1] - r[2]) * (c[1] - r[2]) + (c[2] - r[3]) * (c[2] - r[3]);
      if (d < bestD) { bestD = d; best = r[0]; }
    }
    return best;
  }

  /* رسم سب رايت متحرك بحيث تقع نقطة الارتكاز عند (X,Y) */
  function drawAnimAt(ctx, id, anim, frame, X, Y, scale, flip) {
    var e = A.get(id);
    if (!e) return;
    var an = (e.animations && e.animations[anim]) || (e.animations && e.animations.idle);
    if (!an) return;
    A.drawAnim(ctx, id, anim, frame,
      X - e.anchor[0] * scale, Y - e.anchor[1] * scale, scale, flip);
  }

  /* توهج جمعي (Additive) */
  function glow(ctx, id, x, y, scale, alpha, frame, anim) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    if (frame === undefined) A.drawCenteredOn(ctx, id, x, y, scale, false);
    else drawAnimAt(ctx, id, anim, frame, x, y, scale, false);
    ctx.restore();
  }

  /* حالة الحركة لكل كيان (المسافة/الأذى/الزمن) */
  function entState(key, x, y, hp, t) {
    var st = animState[key];
    if (!st) {
      st = animState[key] = { px: x, py: y, hp: hp, anim: 'idle', since: t, lastMove: -9, lastHurt: -9, face: 1, seen: t };
    }
    st.seen = t;
    var dx = x - st.px, dy = y - st.py;
    if (Math.abs(dx) + Math.abs(dy) > 0.25) {
      st.lastMove = t;
      if (Math.abs(dx) > 0.2) st.face = dx < 0 ? -1 : 1;
    }
    if (hp < st.hp) st.lastHurt = t;
    st.hp = hp; st.px = x; st.py = y;
    return st;
  }

  function pickAnim(st, t, attacking) {
    if (t - st.lastHurt < 0.45) return 'hurt';
    if (attacking) return 'attack';
    if (t - st.lastMove < 0.2) return 'walk';
    return 'idle';
  }

  /* حساب إطار الحركة الحالي */
  function animFrame(st, t) {
    var e = st.sprite && A.get(st.sprite);
    var an = e && e.animations && e.animations[st.anim];
    if (!an) return 0;
    var len = an.frames.length;
    if (an.loop) return Math.floor(t * an.fps) % len;
    var f = Math.floor((t - st.since) * an.fps);
    return clamp(f, 0, len - 1);
  }

  function setAnim(st, anim, t, loopRestart) {
    if (st.anim !== anim) {
      st.anim = anim; st.since = t;
    } else if (loopRestart && !isLoop(st)) {
      var e = A.get(st.sprite);
      var an = e.animations[st.anim];
      if ((t - st.since) * an.fps >= an.frames.length) st.since = t;
    }
  }

  function isLoop(st) {
    var e = A.get(st.sprite);
    return !!(e.animations[st.anim] && e.animations[st.anim].loop);
  }

  function cleanupStates(t) {
    var n = 0;
    for (var k in animState) {
      if (t - animState[k].seen > 30) delete animState[k];
      else n++;
    }
    return n;
  }

  /* ---------- بناء الخلفية (مرة واحدة لكل عالم) ---------- */

  function buildBg(worldIndex) {
    var cfg = WORLDS_CFG[worldIndex] || WORLDS_CFG[0];
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var b = c.getContext('2d');
    b.imageSmoothingEnabled = false;

    /* 1) أرضية البلاط */
    for (var ty = 0; ty < Math.ceil(H / T); ty++) {
      for (var tx = 0; tx < Math.ceil(W / T); tx++) {
        var f = cfg.floors[Math.floor(hash2(tx, ty, worldIndex * 7 + 1) * cfg.floors.length)];
        A.draw(b, f, tx * T, ty * T, 1, false);
      }
    }

    /* 2) الديكالات فوق الأرضية */
    for (var di = 0; di < cfg.decals.length; di++) {
      var name = cfg.decals[di][0], count = cfg.decals[di][1];
      for (var i = 0; i < count; i++) {
        var dx = Math.floor(hash2(i + 1, di * 31 + 7, worldIndex * 13 + 3) * (W / T));
        var dy = Math.floor(hash2(i + 1, di * 17 + 3, worldIndex * 29 + 5) * (H / T - 4)) + 3;
        A.draw(b, name, dx * T, dy * T, 1, false);
      }
    }

    /* 3) جدران المحيط: سطر علوي (سطح الجدار) + وجه سفلي + أعمدة جانبية وسفلية */
    for (var wx = 0; wx < W / T; wx++) {
      A.draw(b, 'wall_top', wx * T, 0, 1, false);
      A.draw(b, 'wall_shadow', wx * T, T, 1, false);   /* ظل الجدار يسقط على الأرض */
      A.draw(b, 'wall', wx * T, H - T, 1, false);
    }
    for (var wy = 1; wy < H / T - 1; wy++) {
      A.draw(b, 'wall', 0, wy * T, 1, false);
      A.draw(b, 'wall', W - T, wy * T, 1, false);
    }
    /* ظل ناعم تحت الجدار السفلي وعلى جانبيه */
    var g = b.createLinearGradient(0, H - 3 * T, 0, H - T);
    g.addColorStop(0, 'rgba(26,20,32,0)');
    g.addColorStop(1, 'rgba(26,20,32,0.45)');
    b.fillStyle = g;
    b.fillRect(0, H - 3 * T, W, 2 * T);
    b.fillStyle = 'rgba(26,20,32,0.28)';
    b.fillRect(T, T, 10, H - 3 * T);
    b.fillRect(W - T - 10, T, 10, H - 3 * T);

    /* 4) الأعمدة */
    for (var pi = 0; pi < PILLARS.length; pi++) {
      var pos = PILLARS[pi];
      var pid = (worldIndex === 4 && pi % 2 === 1) ? 'pillar_cracked' : 'pillar';
      A.drawCenteredOn(b, pid, pos[0], pos[1] + 24, 1.5, false);
    }

    /* 5) عناصر ثابتة (براميل/صناديق/عظام/ذهب) بمواضع حتمية بعيدة عن الأعمدة */
    for (var pri = 0; pri < cfg.props.length; pri++) {
      var pname = cfg.props[pri][0], pcount = cfg.props[pri][1];
      for (var j = 0; j < pcount; j++) {
        var px = 60 + hash2(j + 1, pri * 13 + 1, worldIndex * 11 + pcount) * (W - 120);
        var py = 70 + hash2(j + 1, pri * 29 + 5, worldIndex * 17 + pri) * (H - 140);
        var ok = true;
        for (var q = 0; q < PILLARS.length; q++) {
          if (Math.hypot(px - PILLARS[q][0], py - PILLARS[q][1]) < 52) { ok = false; break; }
        }
        if (ok) A.drawCenteredOn(b, pname, px, py, 1, false);
      }
    }

    /* 6) مواضع العناصر المتحركة: مشاعل/مجامر/رايات */
    var torches = [];
    for (var tx2 = 80; tx2 <= W - 80; tx2 += 80) torches.push({ x: tx2, y: 20 });
    var braziers = cfg.braziers ? [{ x: 170, y: 110 }, { x: 630, y: 120 }, { x: 170, y: 500 }, { x: 630, y: 490 }] : [];
    var banners = [];
    if (cfg.banners) {
      banners = [{ x: 140, y: 42 }, { x: 400, y: 42 }, { x: 660, y: 42 }];
    }

    var bg = { canvas: c, torches: torches, braziers: braziers, banners: banners, cfg: cfg };
    bgCache[worldIndex] = bg;
    return bg;
  }

  /* ================= الواجهة العامة ================= */

  function init() {
    try {
      if (typeof DLAssets === 'undefined') return false;
      A = new DLAssets('assets/pixel/');
      A.load().then(function () {
        readyFlag = true;
        bgCache = {};
        animState = {};
      }).catch(function () {
        readyFlag = false;   /* تبقى اللعبة على الرسم الهندسي */
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  function ready() { return readyFlag; }

  /* الخلفية + العناصر المتحركة للديكور (مشاعل/مجامر/رايات) */
  function drawBackground(ctx, worldIndex, t) {
    var bg = bgCache[worldIndex] || buildBg(worldIndex);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bg.canvas, 0, 0);
    var i;
    for (i = 0; i < bg.torches.length; i++) {
      drawAnimAt(ctx, 'torch', 'burn', Math.floor(t * 8) % 4, bg.torches[i].x, bg.torches[i].y, 1, false);
    }
    for (i = 0; i < bg.braziers.length; i++) {
      drawAnimAt(ctx, 'brazier', 'burn', Math.floor(t * 8 + i) % 4, bg.braziers[i].x, bg.braziers[i].y, 1, false);
    }
    for (i = 0; i < bg.banners.length; i++) {
      drawAnimAt(ctx, 'banner', 'wave', Math.floor(t * 4 + i) % 2, bg.banners[i].x, bg.banners[i].y, 1, false);
    }
  }

  function drawPickups(ctx, g, t) {
    for (var i = 0; i < g.pickups.length; i++) {
      var item = g.pickups[i];
      var bob = Math.sin(t * 3 + item.x * 0.31) * 1.6;
      if (item.type === 'coin') {
        A.drawCenteredOn(ctx, 'icon_coin', item.x, item.y + bob, 0.8, false);
      } else if (item.type === 'heart') {
        A.drawCenteredOn(ctx, 'icon_heart', item.x, item.y + bob, 0.9, false);
      }
    }
  }

  function drawEnemies(ctx, g, t) {
    var bossSprite = BOSS_SPRITE[(g.worldIndex || 0) % BOSS_SPRITE.length];
    for (var i = 0; i < g.enemies.length; i++) {
      var e = g.enemies[i];
      var isBoss = !!e.isBoss;
      var spriteId = isBoss ? bossSprite : (ENEMY_SPRITE[e.type] || 'goblin');

      /* أقرب لاعب — لتشغيل حركة الهجوم عند الاقتراب */
      var nearD = Infinity;
      for (var q = 0; q < g.players.length; q++) {
        var pl = g.players[q];
        if (!pl.dead) {
          var d = Math.hypot(pl.x - e.x, pl.y - e.y);
          if (d < nearD) nearD = d;
        }
      }

      var st = entState('E' + e.id, e.x, e.y, e.hp, t);
      st.sprite = spriteId;
      /* الباصق يطلق من بعيد — لا يلعب حركة الهجوم إلا عن قرب */
      var attacking = !isBoss && e.type !== 'spitter' && nearD < e.radius + 26;
      setAnim(st, pickAnim(st, t, attacking), t, true);

      var scale = isBoss ? 1 : clamp(e.radius / 15, 0.85, 1.4);
      var feetY = e.y + e.radius * 0.8;
      var frame = animFrame(st, t);

      /* الظل ثم الجسم */
      A.drawCenteredOn(ctx, isBoss ? 'shadow_boss' : 'shadow_enemy', e.x, e.y + e.radius * 0.82, 1, false);
      drawAnimAt(ctx, spriteId, st.anim, frame, e.x, feetY, scale, st.face < 0);

      /* شريط الصحة */
      var barW = isBoss ? 64 : Math.max(30, e.radius * 2.4);
      var barY = isBoss ? e.y - 46 : e.y - e.radius - (scale * 32 - e.radius) - 8;
      ctx.fillStyle = '#1a1420';
      ctx.fillRect(e.x - barW / 2 - 1, barY - 1, barW + 2, 7);
      ctx.fillStyle = isBoss ? '#e04848' : '#ed5d64';
      ctx.fillRect(e.x - barW / 2, barY, barW * Math.max(0, e.hp / e.maxHp), 5);

      if (isBoss) {
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 13px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(e.name, e.x, barY - 6);
      }

      if (e.slow) {
        ctx.strokeStyle = 'rgba(139,227,239,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (cleanupStates(t) > 900) animState = {};
  }

  function drawBullets(ctx, g) {
    for (var i = 0; i < g.bullets.length; i++) {
      var b = g.bullets[i];
      A.drawCenteredOn(ctx, bulletSprite(b.color), b.x, b.y, 0.62, false);
    }
  }

  function drawPlayers(ctx, g, t, opts) {
    opts = opts || {};
    for (var i = 0; i < g.players.length; i++) {
      var p = g.players[i];
      if (p.dead) {
        if (p.respawnIn > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.font = 'bold 13px system-ui';
          ctx.textAlign = 'center';
          ctx.fillText('عودة خلال ' + p.respawnIn + ' ث', p.x, p.y);
        }
        continue;
      }

      var isLocal = opts.isLocal ? opts.isLocal(p) : (i === 0);
      var firing = isLocal && opts.firing;

      var st = entState('P' + p.id, p.x, p.y, p.hp, t);
      st.sprite = HERO_SPRITE[p.classId] || 'knight';
      setAnim(st, pickAnim(st, t, firing), t, true);

      var frame = animFrame(st, t);
      var flip = Math.cos(p.aim) < 0;

      /* الظل ثم البطل */
      A.drawCenteredOn(ctx, 'shadow_hero', p.x, p.y + 15, 1, false);
      drawAnimAt(ctx, st.sprite, st.anim, frame, p.x, p.y + 14, 1, flip);

      /* السلاح بين يدي البطل — يُدار مع التصويب */
      var wmap = WEAPON_SPRITE[p.weaponId] || WEAPON_SPRITE[0];
      var wid = wmap[0] + '_' + wmap[1];
      ctx.save();
      ctx.translate(p.x, p.y - 2);
      ctx.rotate(p.aim);
      if (flip) ctx.scale(1, -1);
      A.draw(ctx, wid, 7, -11, 0.9, false);
      ctx.restore();

      /* وميض الفوهة عند الإطلاق */
      if (firing && (t - st.since) < 0.16) {
        var mf = Math.floor((t - st.since) * 20);
        drawAnimAt(ctx, 'muzzle', 'flash', clamp(mf, 0, 2),
          p.x + Math.cos(p.aim) * 26, p.y - 2 + Math.sin(p.aim) * 26, 1, false);
      }

      /* الدرع */
      if (p.shield) {
        ctx.strokeStyle = 'rgba(99,201,244,0.9)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 24, 0, Math.PI * 2);
        ctx.stroke();
      }

      /* شريط الصحة */
      ctx.fillStyle = '#1a1420';
      ctx.fillRect(p.x - 19, p.y - 36, 38, 7);
      ctx.fillStyle = '#63d58a';
      ctx.fillRect(p.x - 18, p.y - 35, 36 * Math.max(0, p.hp / p.maxHp), 5);

      /* الاسم ومؤشر اللاعب المحلي */
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(p.name, p.x, p.y + 32);
      if (isLocal) {
        ctx.fillStyle = 'rgba(255,209,107,0.9)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 46);
        ctx.lineTo(p.x - 5, p.y - 54);
        ctx.lineTo(p.x + 5, p.y - 54);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawEffects(ctx, g, t) {
    for (var i = 0; i < g.effects.length; i++) {
      var fx = g.effects[i];
      var t01 = fx.life / fx.maxLife;          /* 1 -> 0 */
      var elapsed = 1 - t01;

      if (fx.type === 'skill') {
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = t01;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, 40 + elapsed * 70, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        glow(ctx, 'charge', fx.x, fx.y, 3.4, t01 * 0.55, Math.floor(t * 12) % 3, 'glow');
      } else if (fx.type === 'death') {
        drawAnimAt(ctx, 'explosion', 'burst', clamp(Math.floor(elapsed * 6), 0, 5),
          fx.x, fx.y, 1.1, false);
      } else if (fx.type === 'hit' && fx.text) {
        glow(ctx, 'hit_spark', fx.x, fx.y + 10, 1, t01 * 0.9,
          clamp(Math.floor(elapsed * 4), 0, 3), 'burst');
        ctx.globalAlpha = Math.min(1, t01 * 1.5);
        ctx.fillStyle = fx.color;
        ctx.font = 'bold 14px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(fx.text, fx.x, fx.y);
        ctx.globalAlpha = 1;
      } else if (fx.text) {
        ctx.globalAlpha = Math.min(1, t01 * 1.5);
        ctx.fillStyle = fx.color;
        ctx.font = 'bold 14px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(fx.text, fx.x, fx.y);
        ctx.globalAlpha = 1;
      }
    }
  }

  /* طبقة الإضاءة الجمعية: توهجات المشاعل/المجامر/الزعماء */
  function drawLighting(ctx, g, t) {
    var bg = bgCache[g.worldIndex || 0];
    if (!bg) return;
    var i;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < bg.torches.length; i++) {
      var to = bg.torches[i];
      var flick = 0.3 + Math.sin(t * 11 + to.x) * 0.05;
      glow(ctx, 'glow_torch', to.x, to.y + 16, 1.6, flick);
    }
    for (i = 0; i < bg.braziers.length; i++) {
      var bz = bg.braziers[i];
      glow(ctx, 'glow_torch', bz.x, bz.y - 6, 1.9, 0.34 + Math.sin(t * 9 + bz.x) * 0.04);
    }
    for (i = 0; i < g.enemies.length; i++) {
      var e = g.enemies[i];
      if (e.isBoss && e.hp > 0) {
        glow(ctx, 'glow_red', e.x, e.y + 8, 1.15, 0.2 + Math.sin(t * 5) * 0.06);
      }
    }
    ctx.restore();
  }

  var api = {
    init: init,
    ready: ready,
    drawBackground: drawBackground,
    drawPickups: drawPickups,
    drawEnemies: drawEnemies,
    drawBullets: drawBullets,
    drawPlayers: drawPlayers,
    drawEffects: drawEffects,
    drawLighting: drawLighting
  };

  if (typeof module === 'object' && module.exports) {
    /* على خادم Node لا توجد رسومات — كعب آمن للاختبارات */
    module.exports = { init: function () { return false; }, ready: function () { return false; } };
  } else {
    root.DL = root.DL || {};
    root.DL.Pixel = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
