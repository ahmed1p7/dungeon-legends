/*
 * Dungeon Legends — محرك اللعب المشترك
 * يعمل في المتصفح (الوضع الفردي) وعلى خادم Node (اللعب الجماعي)،
 * لذلك تبقى قواعد اللعب والحسابات واحدة في الوضعين.
 */
(function (root) {
  'use strict';

  const isNode = typeof module === 'object' && module.exports;
  const HEROES = isNode ? require('./heroes.js').HEROES : root.DL.HEROES;
  const WEAPONS = isNode ? require('./weapons.js').WEAPONS : root.DL.WEAPONS;
  const EN = isNode ? require('./enemies.js') : root.DL;
  const WAVES = isNode ? require('./waves.js') : root.DL;

  const W = 800;
  const H = 600;
  const TICK_MS = 33;            /* 30 خطوة في الثانية */
  const RESPAWN_TICKS = 150;     /* 5 ثوانٍ في الوضع الجماعي */
  const REVIVE_WINDOW_TICKS = 150; /* 5 ثوانٍ لقرار الإحياء في اللعب الفردي */
  const REVIVE_SHIELD_TICKS = 60;  /* ثانيتان حصانة بعد الإحياء */

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }

  function createGame(options) {
    options = options || {};

    const game = {
      mode: options.mode || 'offline',
      respawn: options.mode === 'online',
      /* الإحياء في اللعب الفردي: عدد محدود من الإحياءات في الجولة
       * (0 = معطّل — الخادم الجماعي لا يمرّره فبسلوكه الأصلي حرفياً) */
      reviveLimit: Number.isFinite(options.reviveLimit)
        ? Math.max(0, Math.floor(options.reviveLimit)) : 0,
      revivesUsed: 0,
      reviveUntil: 0,
      players: new Map(),
      enemies: [],
      bullets: [],
      pickups: [],
      effects: [],
      wave: 0,
      worldIndex: 0,
      world: WAVES.WORLDS[0],
      tick: 0,
      status: 'playing',          /* playing | revive-pending | defeat */
      waveDelay: 30,              /* الموجة الأولى بعد ثانية من بدء اللعب */
      kills: 0,
      ids: { enemy: 1, bullet: 1, pickup: 1, effect: 1 }
    };

    /* ---------------- اللاعبون ---------------- */

    function addPlayer(id, info) {
      info = info || {};
      const hero = HEROES[info.classId] || HEROES.knight;
      const idx = game.players.size;

      /* الترقيات الدائمة (تُمرَّر من اللعب الفردي فقط — الأونلاين بلا تغيير):
       *   maxHp +1 صحة/مستوى، damage ×(1+0.05lv)، coinBonus ×(1+0.10lv)،
       *   skillCooldown ×(1−0.04lv) بحد أدنى 0.6، startShield +30 خطوة/مستوى */
      const up = info.upgrades && typeof info.upgrades === 'object' ? info.upgrades : {};
      const upLv = function (k) {
        const v = Number(up[k]);
        return Number.isFinite(v) ? Math.max(0, Math.min(10, Math.floor(v))) : 0;
      };
      const bonusHp = upLv('maxHp');
      const maxHp = hero.hp + bonusHp;
      const shieldTicks = upLv('startShield') * 30;

      const p = {
        id: String(id),
        name: info.name || 'لاعب',
        x: 110 + idx * 55,
        y: 300 + (idx % 2) * 50,
        hp: maxHp,
        maxHp: maxHp,
        classId: hero.id,
        weaponId: Number.isInteger(info.weaponId) ? info.weaponId : 0,
        coins: 0,
        kills: 0,
        skillReady: 0,
        lastShot: -999,
        shieldUntil: shieldTicks > 0 ? shieldTicks : 0,
        speedUntil: 0,
        respawnAt: 0,
        deaths: 0,
        color: hero.color,
        aim: 0,
        dmgMul: 1 + 0.05 * upLv('damage'),
        skillCdMul: Math.max(0.6, 1 - 0.04 * upLv('skillCooldown')),
        coinMul: 1 + 0.10 * upLv('coinBonus'),
        input: { x: 0, y: 0, aim: 0, fire: false, skill: false }
      };
      game.players.set(p.id, p);
      return p;
    }

    function removePlayer(id) {
      game.players.delete(String(id));
    }

    function getPlayer(id) {
      return game.players.get(String(id));
    }

    function setClass(id, classId) {
      const p = getPlayer(id);
      const hero = HEROES[classId];
      if (!p || !hero) return;
      p.classId = hero.id;
      p.maxHp = hero.hp;
      p.hp = Math.min(p.hp, hero.hp);
      p.color = hero.color;
    }

    function setWeapon(id, weaponId) {
      const p = getPlayer(id);
      if (!p || !WEAPONS[weaponId]) return;
      p.weaponId = weaponId;
    }

    function setInput(id, input) {
      const p = getPlayer(id);
      if (!p || !input) return;
      p.input.x = clamp(Number(input.x) || 0, -1, 1);
      p.input.y = clamp(Number(input.y) || 0, -1, 1);
      p.input.aim = Number(input.aim) || 0;
      p.input.fire = !!input.fire;
      p.input.skill = !!input.skill;
    }

    /* ---------------- أدوات مساعدة ---------------- */

    function addEffect(type, x, y, color, text) {
      if (game.effects.length > 40) game.effects.shift();
      game.effects.push({
        id: game.ids.effect++,
        type: type,
        x: x, y: y,
        color: color || '#ffffff',
        text: text || '',
        life: 40,
        maxLife: 40
      });
    }

    function spawnPos(minDist) {
      for (let i = 0; i < 40; i++) {
        const x = rand(70, W - 70);
        const y = rand(70, H - 70);
        let ok = true;
        for (const p of game.players.values()) {
          if (dist(x, y, p.x, p.y) < minDist) { ok = false; break; }
        }
        if (ok) return { x: x, y: y };
      }
      return { x: rand(70, W - 70), y: rand(70, H - 70) };
    }

    function bossBase(wave, worldIndex) {
      const boss = EN.BOSSES[worldIndex % EN.BOSSES.length];
      return {
        id: 'boss', name: boss.name,
        hp: 34 + wave * 8, speed: 0.55, damage: 2,
        radius: 30, coins: 15 + wave, color: boss.color
      };
    }

    /* ---------------- الموجات ---------------- */

    function spawnWave() {
      game.wave++;
      game.worldIndex = Math.floor((game.wave - 1) / 5) % WAVES.WORLDS.length;
      game.world = WAVES.WORLDS[game.worldIndex];

      const spec = WAVES.buildWave(game.wave);
      for (const s of spec) {
        const base = s.boss ? bossBase(game.wave, game.worldIndex) : EN.ENEMY_TYPES[s.type];
        if (!base) continue;

        const pos = spawnPos(180);
        const hp = Math.round(base.hp * (1 + Math.max(0, game.wave - 1) * 0.10));

        game.enemies.push({
          id: game.ids.enemy++,
          type: base.id,
          name: base.name,
          x: pos.x, y: pos.y,
          hp: hp, maxHp: hp,
          speed: base.speed * (1 + Math.min(0.5, game.wave * 0.008)),
          damage: base.damage + Math.floor(game.wave / 6),
          radius: base.radius,
          color: base.color,
          coins: base.coins,
          ranged: !!base.ranged,
          fireEvery: base.fireEvery || 0,
          lastShot: 0,
          isBoss: !!s.boss,
          slowUntil: 0,
          poisonUntil: 0
        });
      }
    }

    /* ---------------- الضرر ---------------- */

    function damageEnemy(e, dmg, source) {
      if (e.hp <= 0) return;
      e.hp -= dmg;
      if (dmg >= 1) addEffect('hit', e.x, e.y - e.radius - 6, '#fff0d6', String(Math.round(dmg)));
      if (e.hp <= 0) {
        game.kills++;
        if (source) source.kills = (source.kills || 0) + 1;
        dropLoot(e);
        addEffect('death', e.x, e.y, e.color);
      }
    }

    function dropLoot(e) {
      const n = e.isBoss ? 6 : 1;
      for (let i = 0; i < n; i++) {
        game.pickups.push({
          id: game.ids.pickup++,
          type: 'coin',
          value: e.isBoss ? Math.ceil(e.coins / n) : e.coins,
          x: e.x + rand(-14, 14),
          y: e.y + rand(-14, 14)
        });
      }
      if (!e.isBoss && Math.random() < 0.08) {
        game.pickups.push({
          id: game.ids.pickup++,
          type: 'heart',
          value: 1,
          x: e.x + rand(-10, 10),
          y: e.y + rand(-10, 10)
        });
      }
    }

    function damagePlayer(p, dmg) {
      if (p.hp <= 0) return;
      if (game.tick < p.shieldUntil) {
        addEffect('shield', p.x, p.y, '#63c9f4');
        return;
      }
      p.hp -= dmg;
      addEffect('hurt', p.x, p.y - 26, '#ff6b6b');
      if (p.hp <= 0) {
        p.hp = 0;
        p.deaths++;
        addEffect('death', p.x, p.y, p.color);
        if (game.respawn) {
          p.respawnAt = game.tick + RESPAWN_TICKS;
        } else {
          let anyAlive = false;
          for (const q of game.players.values()) if (q.hp > 0) { anyAlive = true; break; }
          if (!anyAlive) {
            /* الفردي: إن بقي إحياء متاح تُجمّد اللعبة وتنتظر قرار اللاعب */
            if (game.reviveLimit > game.revivesUsed) {
              game.status = 'revive-pending';
              game.reviveUntil = game.tick + REVIVE_WINDOW_TICKS;
            } else {
              game.status = 'defeat';
            }
          }
        }
      }
    }

    function areaDamage(p, radius, dmg) {
      for (const e of game.enemies) {
        if (e.hp > 0 && dist(e.x, e.y, p.x, p.y) <= radius + e.radius) {
          damageEnemy(e, dmg, p);
        }
      }
    }

    /* ---------------- المهارات ---------------- */

    function castSkill(p) {
      const hero = HEROES[p.classId] || HEROES.knight;
      /* تبريد المهارة مع خصم ترقية الورشة (−4%/مستوى حتى −40%) */
      p.skillReady = game.tick + Math.round(hero.skill.cooldown * (p.skillCdMul || 1));
      addEffect('skill', p.x, p.y, p.color);

      switch (p.classId) {
        case 'knight':
          p.shieldUntil = game.tick + 90;
          p.hp = Math.min(p.maxHp, p.hp + 1);
          break;
        case 'rogue': {
          const a = p.input.aim;
          p.x = clamp(p.x + Math.cos(a) * 120, 30, W - 30);
          p.y = clamp(p.y + Math.sin(a) * 120, 30, H - 30);
          p.speedUntil = game.tick + 45;
          break;
        }
        case 'mage':
          areaDamage(p, 150, 4);
          break;
        case 'engineer':
          areaDamage(p, 120, 3);
          for (const e of game.enemies) {
            if (e.hp > 0 && dist(e.x, e.y, p.x, p.y) < 160) e.slowUntil = game.tick + 90;
          }
          break;
        case 'alchemist':
          for (const e of game.enemies) {
            if (e.hp > 0 && dist(e.x, e.y, p.x, p.y) < 175) {
              e.poisonUntil = game.tick + 150;
              damageEnemy(e, 2, p);
            }
          }
          break;
        case 'paladin':
          for (const q of game.players.values()) {
            if (q.hp > 0) q.hp = Math.min(q.maxHp, q.hp + 2);
          }
          break;
        default:
          break;
      }
    }

    /* ---------------- الإطلاق ---------------- */

    function fireWeapon(p, w) {
      const shots = w.pellets || 1;
      for (let i = 0; i < shots; i++) {
        const spread = shots > 1 ? (i - (shots - 1) / 2) * 0.14 : 0;
        const a = p.input.aim + spread + rand(-0.02, 0.02);
        game.bullets.push({
          id: game.ids.bullet++,
          team: 'player',
          ownerId: p.id,
          x: p.x + Math.cos(a) * 22,
          y: p.y + Math.sin(a) * 22,
          vx: Math.cos(a) * w.speed,
          vy: Math.sin(a) * w.speed,
          damage: w.damage * (HEROES[p.classId] || HEROES.knight).damage * (p.dmgMul || 1),
          life: w.life,
          color: w.color,
          r: 5
        });
      }
    }

    function fireEnemyBullet(e, target, angleOffset) {
      const a = Math.atan2(target.y - e.y, target.x - e.x) + (angleOffset || 0);
      game.bullets.push({
        id: game.ids.bullet++,
        team: 'enemy',
        ownerId: e.id,
        x: e.x + Math.cos(a) * (e.radius + 6),
        y: e.y + Math.sin(a) * (e.radius + 6),
        vx: Math.cos(a) * 3.4,
        vy: Math.sin(a) * 3.4,
        damage: e.damage,
        life: 140,
        color: '#ff8d6b',
        r: 6
      });
    }

    /* ---------------- التحديث ---------------- */

    function updatePlayer(p) {
      if (p.hp <= 0) { p.input.fire = false; return; }

      const hero = HEROES[p.classId] || HEROES.knight;
      const speed = hero.speed * (game.tick < p.speedUntil ? 1.8 : 1);

      let x = p.input.x;
      let y = p.input.y;
      const d = Math.hypot(x, y);
      if (d > 1) { x /= d; y /= d; }
      p.x = clamp(p.x + x * speed, 30, W - 30);
      p.y = clamp(p.y + y * speed, 30, H - 30);
      p.aim = p.input.aim;

      if (p.input.skill && game.tick >= p.skillReady) castSkill(p);

      const w = WEAPONS[p.weaponId] || WEAPONS[0];
      const cdTicks = Math.max(1, Math.round(w.cooldown / TICK_MS));
      if (p.input.fire && game.tick - p.lastShot >= cdTicks) {
        p.lastShot = game.tick;
        fireWeapon(p, w);
      }
    }

    function updateEnemy(e) {
      if (e.hp <= 0) return;

      /* السم */
      if (e.poisonUntil > game.tick) {
        e.hp -= 0.03;
        if (e.hp <= 0) { damageEnemy(e, 0, null); return; }
      }

      const alive = [];
      for (const p of game.players.values()) if (p.hp > 0) alive.push(p);
      if (!alive.length) return;

      let target = alive[0];
      let best = Infinity;
      for (const p of alive) {
        const d = dist(e.x, e.y, p.x, p.y);
        if (d < best) { best = d; target = p; }
      }

      const speed = e.speed * (game.tick < e.slowUntil ? 0.5 : 1);
      const dx = target.x - e.x;
      const dy = target.y - e.y;
      const d = Math.hypot(dx, dy) || 1;

      if (e.ranged) {
        /* يبقى على مسافة ويطلق مقذوفات */
        if (d > 220) { e.x += dx / d * speed; e.y += dy / d * speed; }
        else if (d < 150) { e.x -= dx / d * speed; e.y -= dy / d * speed; }
        if (game.tick - e.lastShot > e.fireEvery) {
          e.lastShot = game.tick;
          fireEnemyBullet(e, target, 0);
        }
      } else {
        e.x += dx / d * speed;
        e.y += dy / d * speed;

        if (e.isBoss && game.tick - e.lastShot > 120) {
          e.lastShot = game.tick;
          for (let i = -2; i <= 2; i++) fireEnemyBullet(e, target, i * 0.22);
        }

        const reach = e.radius + (e.isBoss ? 16 : 14);
        if (d < reach && game.tick % 30 === 0) damagePlayer(target, e.damage);
      }

      e.x = clamp(e.x, 24, W - 24);
      e.y = clamp(e.y, 24, H - 24);
    }

    function updateBullets() {
      for (const b of game.bullets) {
        b.x += b.vx;
        b.y += b.vy;
        b.life--;
        if (b.life <= 0) continue;
        if (b.x < 0 || b.x > W || b.y < 0 || b.y > H) { b.life = 0; continue; }

        if (b.team === 'player') {
          for (const e of game.enemies) {
            if (e.hp > 0 && dist(b.x, b.y, e.x, e.y) < e.radius + b.r) {
              damageEnemy(e, b.damage, getPlayer(b.ownerId));
              b.life = 0;
              break;
            }
          }
        } else {
          for (const p of game.players.values()) {
            if (p.hp > 0 && dist(b.x, b.y, p.x, p.y) < 17 + b.r) {
              damagePlayer(p, b.damage);
              b.life = 0;
              break;
            }
          }
        }
      }
      game.bullets = game.bullets.filter(function (b) { return b.life > 0; });
    }

    function updatePickups() {
      for (const item of game.pickups) {
        let target = null;
        let best = 110;
        for (const p of game.players.values()) {
          if (p.hp <= 0) continue;
          const d = dist(item.x, item.y, p.x, p.y);
          if (d < best) { best = d; target = p; }
        }
        if (target && best > 20) {
          const dx = target.x - item.x;
          const dy = target.y - item.y;
          const d = Math.hypot(dx, dy) || 1;
          item.x += dx / d * 4;
          item.y += dy / d * 4;
        }
        if (target && dist(item.x, item.y, target.x, target.y) < 24) {
          if (item.type === 'coin') {
            /* مكافأة العملات من الورشة (+10%/مستوى) — تُقرّب عند العرض */
            target.coins += item.value * (target.coinMul || 1);
            addEffect('coin', item.x, item.y, '#ffda67');
          } else if (item.type === 'heart') {
            target.hp = Math.min(target.maxHp, target.hp + 1);
            addEffect('heal', item.x, item.y, '#ff8d9a');
          }
          item.dead = true;
        }
      }
      game.pickups = game.pickups.filter(function (i) { return !i.dead; });
    }

    function updateEffects() {
      for (const fx of game.effects) {
        fx.life--;
        if (fx.type === 'hit' || fx.type === 'coin' || fx.type === 'hurt') fx.y -= 0.6;
      }
      game.effects = game.effects.filter(function (fx) { return fx.life > 0; });
    }

    /* ---------------- الإحياء (اللعب الفردي) ---------------- */

    /* إحياء اللاعب الساقط أثناء نافذة الانتظار — يرجع true عند النجاح */
    function revive(id) {
      if (game.status !== 'revive-pending') return false;
      const p = game.players.get(String(id));
      if (!p || p.hp > 0) return false;
      p.hp = p.maxHp;
      p.x = 110;
      p.y = 300;
      p.respawnAt = 0;
      p.shieldUntil = game.tick + REVIVE_SHIELD_TICKS;
      game.revivesUsed++;
      game.status = 'playing';
      addEffect('revive', p.x, p.y, p.color);
      return true;
    }

    /* الاستسلام أثناء نافذة الإحياء — ينهي الجولة مباشرة */
    function surrender() {
      if (game.status !== 'revive-pending') return false;
      game.status = 'defeat';
      return true;
    }

    function update() {
      /* نافذة الإحياء: اللعبة مجمّدة ويُحسب عدّاد القرار فقط */
      if (game.status === 'revive-pending') {
        game.tick++;
        if (game.tick >= game.reviveUntil) game.status = 'defeat';
        return;
      }
      if (game.status !== 'playing') return;
      game.tick++;

      const players = Array.from(game.players.values());

      /* إعادة الإحياء في الوضع الجماعي */
      for (const p of players) {
        if (p.hp <= 0 && p.respawnAt && game.tick >= p.respawnAt) {
          p.hp = p.maxHp;
          p.x = 110;
          p.y = 300;
          p.respawnAt = 0;
          addEffect('revive', p.x, p.y, p.color);
        }
      }

      if (game.waveDelay > 0) {
        game.waveDelay--;
        if (game.waveDelay === 0) spawnWave();
      }

      for (const p of players) updatePlayer(p);
      for (const e of game.enemies) updateEnemy(e);
      updateBullets();
      updatePickups();
      updateEffects();

      game.enemies = game.enemies.filter(function (e) { return e.hp > 0; });

      /* انتقال الموجة */
      if (game.status === 'playing' && game.wave > 0 &&
          game.enemies.length === 0 && game.waveDelay === 0) {
        game.waveDelay = 45;
        for (const p of players) {
          if (p.hp > 0) p.hp = Math.min(p.maxHp, p.hp + 1);
        }
        addEffect('wave', 400, 300, '#ffd16b', 'الموجة التالية…');
      }
    }

    /* ---------------- الحالة ---------------- */

    function serialize() {
      const players = [];
      for (const p of game.players.values()) {
        players.push({
          id: p.id, name: p.name,
          x: Math.round(p.x), y: Math.round(p.y),
          hp: Math.max(0, Math.round(p.hp)), maxHp: p.maxHp,
          color: p.color, classId: p.classId, weaponId: p.weaponId,
          coins: Math.round(p.coins), kills: p.kills,
          aim: Math.round(p.aim * 100) / 100,
          skillCd: Math.max(0, p.skillReady - game.tick),
          shield: game.tick < p.shieldUntil,
          dead: p.hp <= 0,
          respawnIn: p.respawnAt ? Math.max(0, Math.ceil((p.respawnAt - game.tick) / 30)) : 0
        });
      }

      return {
        t: 'state',
        tick: game.tick,
        wave: game.wave,
        worldIndex: game.worldIndex,
        world: game.world,
        status: game.status,
        reviveIn: game.status === 'revive-pending'
          ? Math.max(0, Math.ceil((game.reviveUntil - game.tick) / 30)) : 0,
        revivesLeft: Math.max(0, game.reviveLimit - game.revivesUsed),
        kills: game.kills,
        players: players,
        enemies: game.enemies.map(function (e) {
          return {
            id: e.id, type: e.type, name: e.name,
            x: Math.round(e.x), y: Math.round(e.y),
            hp: Math.max(0, Math.round(e.hp)), maxHp: e.maxHp,
            color: e.color, radius: e.radius, isBoss: e.isBoss,
            slow: game.tick < e.slowUntil
          };
        }),
        bullets: game.bullets.map(function (b) {
          return { x: Math.round(b.x), y: Math.round(b.y), team: b.team, color: b.color, r: b.r };
        }),
        pickups: game.pickups.map(function (i) {
          return { x: Math.round(i.x), y: Math.round(i.y), type: i.type, value: i.value };
        }),
        effects: game.effects.slice(-30).map(function (fx) {
          return {
            type: fx.type, x: Math.round(fx.x), y: Math.round(fx.y),
            color: fx.color, text: fx.text, life: fx.life, maxLife: fx.maxLife
          };
        })
      };
    }

    return {
      addPlayer: addPlayer,
      removePlayer: removePlayer,
      getPlayer: getPlayer,
      setClass: setClass,
      setWeapon: setWeapon,
      setInput: setInput,
      revive: revive,
      surrender: surrender,
      update: update,
      serialize: serialize,
      start: function () {
        if (game.wave === 0 && game.waveDelay === 0) game.waveDelay = 30;
      },
      status: function () { return game.status; },
      wave: function () { return game.wave; },
      mode: game.mode
    };
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { createGame: createGame, TICK_MS: TICK_MS };
  } else {
    root.DL = root.DL || {};
    root.DL.createGame = createGame;
    root.DL.TICK_MS = TICK_MS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
