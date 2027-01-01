/*
 * Dungeon Legends — Soul Knight Full Simulation Engine (Browser + Node)
 * Run structure: 3 Worlds × 5 Stages (1-1 … 3-5), stage 5 = boss, death ends the run.
 * Procedural dungeons: 5×5 grid, 6–9 connected rooms, variable sizes/shapes,
 * combat waves with spawn warnings, breakable crates, exploding barrels,
 * traps (spikes/poison/lava), special rooms (shop/statue/fountain/challenge),
 * 5 enemy archetypes incl. bombers & summoners + elite variants,
 * two-phase bosses (enrage under 50%), pick 1 of 3 buffs every 2 stages.
 */
(function (root) {
  'use strict';

  const isNode = typeof module === 'object' && module.exports;
    const BAL = (isNode ? require('./balance.js') : (root.DL && root.DL.BALANCE)) || {};
  const Data = isNode ? require('./sk-data.js') : root.DL.SKData;
  const { generateDungeon } = isNode ? require('./dungeon-gen.js') : root.DL;
  const { ObjectPool } = isNode ? require('./core/pool.js') : root.DL;
  const { EventBus } = isNode ? require('./core/event-bus.js') : root.DL;
  const { SeededRNG } = isNode ? require('./core/rng.js') : root.DL;

  const TILE = 40;
  const ROOM_COLS = 20;
  const ROOM_ROWS = 13;
  const ROOM_W = ROOM_COLS * TILE; // hub reference room 800
  const ROOM_H = ROOM_ROWS * TILE; // hub reference room 520
  const STAGES_PER_WORLD = 5;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }

  function createSKEngine(opts) {
    opts = opts || {};
    const bus = opts.bus || new EventBus();
    const rng = new SeededRNG(opts.seed || Date.now());

    // Zero-GC Object Pools
    const bulletPool = new ObjectPool(
      () => ({ x: 0, y: 0, vx: 0, vy: 0, dmg: 1, r: 5, life: 0, maxLife: 60, owner: 'player', color: '#ffe58a', crit: false, pierce: false, explosive: 0, slow: 0, freeze: false, dot: 0, chain: 0, pull: 0, arrow: false, laser: false, hitIds: null, returning: false, sticky: false, fuse: 0, stuckTo: null, stickDX: 0, stickDY: 0, lifesteal: false }),
      (b) => { b.hitIds = null; b.crit = false; b.pierce = false; b.explosive = 0; b.slow = 0; b.freeze = false; b.dot = 0; b.chain = 0; b.pull = 0; b.arrow = false; b.laser = false; b.returning = false; b.sticky = false; b.fuse = 0; b.stuckTo = null; b.stickDX = 0; b.stickDY = 0; b.lifesteal = false; },
      128, 600
    );

    const particlePool = new ObjectPool(
      () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 20, size: 4, color: '#fff', gravity: 0 }),
      (p) => { p.gravity = 0; },
      128, 500
    );

    const textPool = new ObjectPool(
      () => ({ x: 0, y: 0, vy: -1.1, life: 0, maxLife: 40, text: '', color: '#fff', scale: 1 }),
      (t) => { t.vy = -1.1; t.scale = 1; },
      64, 150
    );

    const hubNPCs = [
      { id: 'blacksmith',     x: 150, y: 150, color: '#ff8a65', name: 'Blacksmith',     nameAr: 'الحدّاد' },
      { id: 'merchant',       x: 650, y: 150, color: '#ffd54f', name: 'Merchant',       nameAr: 'التاجر' },
      { id: 'skill_trainer',  x: 150, y: 375, color: '#69f0ae', name: 'Skill Trainer',  nameAr: 'مدرب المهارات' },
      { id: 'pet_keeper',     x: 650, y: 375, color: '#80deea', name: 'Pet Keeper',     nameAr: 'مربي المرافقين' },
      { id: 'fortune_teller', x: 270, y: 260, color: '#ce93d8', name: 'Fortune Teller', nameAr: 'العرّافة' },
      { id: 'wardrobe',       x: 530, y: 260, color: '#ff80ab', name: 'Wardrobe',       nameAr: 'خزانة الملابس' }
    ];

    const state = {
      scene: 'hub', // 'hub' | 'dungeon' | 'gameover' | 'victory'
      paused: false,
      mode: 'stages', // 'stages' | 'endless' | 'bossrush' | 'timerace' | 'daily' | 'weekly' | 'towerdef' | 'nightmare' | 'onelife' | 'duel'
      endlessWave: 0,
      crystal: null,
      worldIdx: 0,
      stageNum: 1,
      biomeIdx: 0, // alias of worldIdx (kept for co-op / renderer compatibility)
      newGamePlus: 0,
      seed: opts.seed || Math.floor(Math.random() * 999999),
      dungeon: null,
      tick: 0,
      runTime: 0,
      hitPause: 0,
      slowMo: 0,
      shake: 0,
      shakeMag: 0,
      flash: 0,
      flashColor: '#ffffff',
      bannerText: '',
      bannerSub: '',
      bannerTimer: 0,

      // Player
      player: null,
      pet: null,
      minions: [],
      timeField: 0,
      secondSkill: null,
      turrets: [],
      slashes: [],
      fxAnims: [],
      hazards: [],
      rings: [],
      bombs: [],
      orbs: [],
      doorCd: 0,
      transition: null,   // مشي الانتقال بين الغرف: { fromId, toId, dir, dx, dy, sx, sy, ex, ey, t, dur, wx, wy }
      afterimages: [],
      groundLoot: [],
      remotePlayers: [],
      dying: [],
      corridor: null,
      peerRole: null,        // 'host' | 'guest' | null (solo)
      downed: null,          // { timer } when downed in peer mode
      stageGrace: null,      // host waits for friends at the portal

      // Run state
      buffs: [],
      buffChoices: null,
      pendingAdvance: false,
      kills: 0,
      runCoins: 0,
      runGems: 0,
      combo: 0,
      comboTimer: 0,
      reverseT: 0,
      coinMul: 1,
      fuseNext: false,
      roomsCleared: 0,
      stagesCleared: 0,
      bossKills: [],
      interactTarget: null,
      autoAim: opts.autoAim !== false,
      aimMode: 'auto', // 'auto' | 'semi' | 'manual'
      currentTarget: null,   // enemy shown with the target marker
      lockTargetId: null,    // hard lock from a tap
      softTargetId: null,    // sticky auto-aim target
      shakeEnabled: opts.shakeEnabled !== false,
      lowFx: false // تفعيله من الإعدادات (توفير البطارية)
    };

    function spawnParticles(x, y, color, count, speed, size) {
      // سقف الجسيمات + تخفيض في وضع توفير البطارية (60 إطاراً ثابتة على الجوال)
      const cap = BAL.maxParticles || 240;
      if (particlePool.active.length >= cap) return;
      if (state.lowFx) { count = Math.ceil(count / 2); size = Math.min(size, 4); }
      count = Math.min(count, cap - particlePool.active.length);
      for (let i = 0; i < count; i++) {
        const p = particlePool.acquire();
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.4 + Math.random() * 0.8) * (speed || 3);
        p.x = x;
        p.y = y;
        p.vx = Math.cos(ang) * spd;
        p.vy = Math.sin(ang) * spd;
        p.life = 14 + Math.floor(Math.random() * 14);
        p.maxLife = p.life;
        p.size = (size || 4) * (0.7 + Math.random() * 0.6);
        p.color = color;
      }
    }

    function spawnText(x, y, text, color, scale) {
      const t = textPool.acquire();
      t.x = x + (Math.random() - 0.5) * 14;
      t.y = y - 10;
      t.vy = -1.25;
      t.life = 36;
      t.maxLife = 36;
      t.text = String(text);
      t.color = color || '#ffffff';
      t.scale = scale || 1;
    }

    function addShake(mag, ticks) {
      if (!state.shakeEnabled) return;
      state.shakeMag = Math.max(state.shakeMag, mag);
      state.shake = Math.max(state.shake, ticks);
    }

    function showBanner(text, sub, ticks) {
      state.bannerText = text;
      state.bannerSub = sub || '';
      state.bannerTimer = ticks || 90;
    }

    function hasBuff(id) { return state.buffs.indexOf(id) >= 0; }

    /* Global difficulty: grows with world, stage and New Game+ */
    function difficultyScale() {
      let scale = 1 + state.worldIdx * 0.15 + (state.stageNum - 1) * 0.25 + state.newGamePlus * 0.45;
      if (state.mode === 'nightmare') scale *= 1.6;
      if (state.mode === 'endless') scale += state.endlessWave * 0.12;
      return scale;
    }

    function initPlayer(heroId, upgrades, petId, loadout, skinId, cosmetics, meta) {
      const h = Data.getHero(heroId);
      const up = upgrades || {};
      const lo = loadout || {};
      const cos = cosmetics || {};
      const mt = meta || {};
      const heroLv = mt.heroLevel || 1;
      const mods = mt.skillMods || {};
      state.skillMods = { skillDmgMul: mods.skillDmgMul || 1, skillCdMul: mods.skillCdMul || 1 };
      state.secondSkill = mt.secondSkill || null;
      const maxHp = h.hp + (up.maxHp || 0) + Math.max(0, heroLv - 1);
      const maxArmor = h.armor + (up.armor || 0);
      const maxEnergy = h.energy + (up.energy || 0) * 20;

      state.player = {
        heroId: h.id,
        skinId: skinId || null,
        cosmetics: {
          weaponColor: cos.weaponColor || null,
          trailColor: cos.trailColor || null,
          accessory: cos.accessory || null,
          petSkin: cos.petSkin || null
        },
        celebrateTimer: 0,
        x: ROOM_W / 2,
        y: ROOM_H / 2 + 40,
        vx: 0,
        vy: 0,
        r: 13,
        aim: 0,
        facing: 1,
        hp: maxHp,
        maxHp: maxHp,
        armor: maxArmor,
        maxArmor: maxArmor,
        armorDelay: 0,
        energy: maxEnergy,
        maxEnergy: maxEnergy,
        energyAcc: 0,
        crit: h.crit + (up.crit || 0) * 0.03,
        baseSpeed: h.speed * (1 + (hasBuff('speed_15') ? 0.15 : 0)),
        dmgMul: (1 + (up.damage || 0) * 0.08) * (1 + Math.max(0, heroLv - 1) * 0.02),
        weapons: [lo.slot0 || h.startWeapon, lo.slot1 || h.secondWeapon],
        activeSlot: 0,
        fireCd: 0,
        skillCd: 0,
        skillMaxCd: h.skillCd,
        heroLevel: heroLv,
        dashCd: 0,
        dashTimer: 0,
        dashDx: 0,
        dashDy: 0,
        invuln: 0,
        shieldBash: false,
        rageTimer: 0,
        bladeStormTimer: 0,
        slowTimer: 0,
        vanishTimer: 0,
        extraLives: 0,
        hurtFlash: 0,
        anim: 0,
        skinTint: 0,
        recoil: 0,
        swingTimer: 0,
        swingDir: 1
      };

      const pDef = Data.PETS.find((p) => p.id === petId) || Data.PETS[0];
      state.pet = {
        id: pDef.id,
        skinKey: cos.petSkin ? 'petskin_' + cos.petSkin : 'pet_' + pDef.id,
        x: ROOM_W / 2 - 36,
        y: ROOM_H / 2 + 46,
        dmg: pDef.dmg,
        speed: pDef.speed,
        atkCd: 0,
        anim: 0
      };
    }

    function currentRoom() {
      if (!state.dungeon) return null;
      return state.dungeon.rooms[state.dungeon.currentId];
    }

    function enterHub(heroId, upgrades, petId, skinId) {
      bulletPool.releaseAll();
      particlePool.releaseAll();
      textPool.releaseAll();
      state.turrets = [];
      state.minions = [];
      state.dying = [];
      state.slashes = [];
      state.hazards = [];
      state.rings = [];
      state.bombs = [];
      state.orbs = [];
      state.groundLoot = [];
      state.afterimages = [];
      state.buffChoices = null;
      state.pendingAdvance = false;
      state.timeField = 0;
      state.mode = 'stages';
      state.endlessWave = 0;
      state.crystal = null;
      state.scene = 'hub';
      state.paused = false;
      state.runGems = 0;
      initPlayer(heroId || (state.player ? state.player.heroId : 'knight'), upgrades, petId, null, skinId);
      state.player.x = ROOM_W / 2;
      state.player.y = ROOM_H / 2 + 55;
      bus.emit('scene', { scene: 'hub' });
    }

    function startRun(heroId, upgrades, petId, startWorldIdx, ngPlus, bonusBuff, customSeed, loadout, skinId, cosmetics, meta) {
      state.mode = (meta && meta.mode) || 'stages';
      state.challengeKey = (meta && meta.challengeKey) || null;
      state.dailyDone = !!(meta && meta.challengeDone);
      state.endlessWave = 0;
      state.crystal = null;
      state.newGamePlus = ngPlus || 0;
      state.kills = 0;
      state.runCoins = 0;
      state.runGems = 0;
      state.roomsCleared = 0;
      state.stagesCleared = 0;
      state.runTime = 0;
      state.bossKills = [];
      state.buffs = bonusBuff ? [bonusBuff] : [];
      state.buffChoices = null;
      state.pendingAdvance = false;
      state.seed = Number.isFinite(customSeed) ? customSeed : Math.floor(Math.random() * 999999);
      initPlayer(heroId, upgrades, petId, loadout, skinId, cosmetics, meta);
      if (bonusBuff) applyBuffImmediate(bonusBuff);
      if (state.mode === 'endless' || state.mode === 'towerdef') {
        enterArena();
      } else {
        enterStage((meta && meta.startWorld) || startWorldIdx || 0, 1);
      }
    }

    /* Single-arena room for endless waves & tower defense */
    function enterArena() {
      state.dungeon = generateDungeon({
        seed: state.seed + 4242,
        biomeIdx: state.worldIdx,
        stageNum: state.stageNum,
        trapKinds: Data.getBiome(state.worldIdx).trapKinds,
        roomCount: 1
      });
      // Flatten to one big arena
      const arena = state.dungeon.rooms[0];
      arena.type = 'arena';
      arena.cols = 30; arena.rows = 16;
      arena.w = arena.cols * TILE; arena.h = arena.rows * TILE;
      arena.size = 'large'; arena.shape = 'wide';
      arena.doors = { N: false, S: false, E: false, W: false };
      arena.neighbors = {};
      arena.obstacles = arena.obstacles.filter(function (o) { return o.tx > 2 && o.tx < arena.cols - 3; });
      arena.slippery = !!Data.getBiome(state.worldIdx).slippery;
      state.scene = 'dungeon';
      state.paused = false;
      loadRoom(0, null);
      arena.locked = true;
      arena.waveIdx = 0;
      arena.waveDelay = 40;
      arena.waves = [];
      if (state.mode === 'towerdef') {
        state.crystal = { x: arena.w / 2, y: arena.h / 2, hp: 40, maxHp: 40, r: 20 };
      }
      const b = Data.getBiome(state.worldIdx);
      showBanner(state.mode === 'towerdef' ? 'TOWER DEFENSE' : 'ENDLESS WAVES', b.nameAr, 100);
      bus.emit('scene', { scene: 'dungeon', biome: b });
    }

    function applyBuffImmediate(buffId) {
      const p = state.player;
      if (!p) return;
      if (buffId === 'armor_1') { p.maxArmor += 1; p.armor += 1; }
      if (buffId === 'max_hp_3') { p.maxHp += 3; p.hp += 3; }
            if (buffId === 'dmg_20') {
        if (p.dmgMul < (BAL.buffDmgCap || 2.5)) p.dmgMul = Math.min(2.5, p.dmgMul * 1.15);
        else { state.runCoins += 30; spawnText(p.x, p.y - 20, '+30◈', '#ffd54f', 1.0); }
      }
      if (buffId === 'crit_10') { p.crit += 0.10; }
      if (buffId === 'speed_15') { p.baseSpeed *= 1.15; }
      if (buffId === 'extra_life') { p.extraLives += 1; }
      if (buffId === 'cursed_glass') { p.dmgMul *= 1.4; p.maxHp = Math.max(2, p.maxHp - 2); p.hp = Math.min(p.hp, p.maxHp); }
      if (buffId === 'cursed_sloth') { p.maxArmor += 2; p.armor += 2; p.baseSpeed *= 0.85; }
      if (buffId === 'cursed_greed') { state.coinMul *= 1.5; p.maxArmor = Math.max(0, p.maxArmor - 1); p.armor = Math.min(p.armor, p.maxArmor); }
      spawnParticles(p.x, p.y, '#ffd54f', 18, 4.5, 5);
      bus.emit('sfx', 'buff');
    }

    function pickBuff(buffId) {
      if (!state.buffChoices) return;
      if (state.buffs.indexOf(buffId) >= 0) {
        state.runCoins += 30;
        spawnText(state.player.x, state.player.y - 20, '+30◈', '#ffd54f', 1.0);
        state.buffChoices = null;
        bus.emit('buffPicked', buffId);
        return;
      }
      state.buffs.push(buffId);
      applyBuffImmediate(buffId);
      if (state.fuseNext) {
        // Buff fusion: the picked buff applies twice
        applyBuffImmediate(buffId);
        state.fuseNext = false;
        spawnText(state.player.x, state.player.y - 30, 'FUSED ×2!', '#c06eff', 1.2);
      }
      state.buffChoices = null;
      bus.emit('buffPicked', buffId);
      if (state.pendingAdvance) {
        state.pendingAdvance = false;
        goToNextStage();
      }
    }

    /* ---------------- Run / Stage progression (3 Worlds × 5 Stages) ---------------- */

    function enterStage(worldIdx, stageNum) {
      state.worldIdx = clamp(worldIdx, 0, Data.BIOMES.length - 1);
      state.stageNum = clamp(stageNum, 1, STAGES_PER_WORLD);
      state.biomeIdx = state.worldIdx;
      const b = Data.getBiome(state.worldIdx);
      state.dungeon = generateDungeon({
        seed: state.seed + state.worldIdx * 1013 + state.stageNum * 977,
        biomeIdx: state.worldIdx,
        stageNum: state.stageNum,
        trapKinds: b.trapKinds,
        slippery: !!b.slippery,
        darkChance: b.darkChance || 0,
        gatedPortal: state.worldIdx >= 3
      });
      state.scene = 'dungeon';
      state.paused = false;
      state.transition = null;
      loadRoom(state.dungeon.startId, null);
      validateStage();
      showBanner((state.worldIdx + 1) + '-' + state.stageNum + '  ' + b.name, b.nameAr, 110);
      bus.emit('stage', { worldIdx: state.worldIdx, stageNum: state.stageNum, biome: b });
      bus.emit('scene', { scene: 'dungeon', biome: b });
    }

    /* تحقق شامل قبل بدء المرحلة (Map Validator):
       1) اتصال كامل: كل الغرف (عدا السرية) تصل لغرفة البداية عبر BFS على رسم الغرف.
       2) لا أبواب وهمية: الوجه غير المرتبط بلا بلاطات أبواب، والوجه المرتبط له بلاطات على أرضية.
       3) لا كيان داخل جدار أو خارج الحدود: العوائق، الفخاخ، المفتاح، البوابة، الأزرار.
       4) مركز غرفة البداية أرضية آمنة للاعب + كل أبوابها مرتبطة تصل منه (BFS داخل الغرفة).
       عند فشل أي شرط: إعادة توليد ببذرة مشتقة (لاعب مفرد فقط) ثم تصحيح مواضع العناصر فوراً،
       وتسجيل المشكلة في console. في اللعب الجماعي لا نعيد التوليد (توافق البذرة) — تصحيح فقط. */
    function validateStage() {
      const d = state.dungeon;
      if (!d) return true;
      const b = Data.getBiome(state.worldIdx);
      for (let attempt = 0; attempt < 2; attempt++) {
        const problems = [];

        /* 1) اتصال الرسم البياني من غرفة البداية */
        const seen = new Set([d.startId]);
        const gq = [d.startId];
        while (gq.length > 0) {
          const cur = d.rooms[gq.shift()];
          Object.keys(cur.neighbors).forEach(function (dir) {
            const nid = cur.neighbors[dir];
            if (nid !== undefined && d.rooms[nid] && !seen.has(nid)) { seen.add(nid); gq.push(nid); }
          });
        }
        d.rooms.forEach(function (r) {
          if (r.type !== 'secret' && !seen.has(r.id)) problems.push('غرفة معزولة #' + r.id);
        });

        /* 2+3) فحص كل غرفة: الأبواب والعوائق والفخاخ والمفتاح والبوابة داخل الحدود وعلى الأرضية */
        d.rooms.forEach(function (room) {
          const fs = floorSetOf(room);
          ['N', 'S', 'E', 'W'].forEach(function (dir) {
            const linked = room.doors[dir] && room.neighbors[dir] !== undefined;
            const tiles = room.doorTiles[dir] || [];
            if (!linked) {
              if (tiles.length > 0) problems.push('باب وهمي #' + room.id + '-' + dir);
              return;
            }
            if (tiles.length === 0) { problems.push('باب بلا بلاطات #' + room.id + '-' + dir); return; }
            tiles.forEach(function (t) {
              if (t[0] < 0 || t[0] >= room.cols || t[1] < 0 || t[1] >= room.rows) { problems.push('باب خارج الحدود #' + room.id); return; }
              const inner = dir === 'N' ? [t[0], t[1] + 1] : dir === 'S' ? [t[0], t[1] - 1] : dir === 'W' ? [t[0] + 1, t[1]] : [t[0] - 1, t[1]];
              if (!fs.has(inner[0] + ',' + inner[1])) problems.push('باب بلا أرضية خلفه #' + room.id + '-' + dir);
            });
          });
          room.obstacles.forEach(function (o) {
            if (o.tx < 1 || o.ty < 1 || o.tx >= room.cols - 1 || o.ty >= room.rows - 1 || !fs.has(o.tx + ',' + o.ty)) {
              problems.push('عائق داخل جدار #' + room.id);
              const safe = safeEntryPos(room, o.tx * TILE + TILE / 2, o.ty * TILE + TILE / 2);
              o.tx = Math.floor(safe.x / TILE); o.ty = Math.floor(safe.y / TILE);
              o.alive = fs.has(o.tx + ',' + o.ty) ? o.alive : false;
              room.obsVersion = (room.obsVersion || 0) + 1;
            }
          });
          room.traps.forEach(function (t) {
            /* مصائد المحور (المنشار/جدار السهام الرأسي) تُعرَّف بإحداثي واحد — نتحقق من المحور فقط */
            if (t.tx !== undefined && t.ty === undefined) {
              const colOk = t.tx >= 1 && t.tx <= room.cols - 2 && room.floor.some(function (f) { return f[0] === t.tx; });
              if (!colOk) { problems.push('فخ محور خارج الأرضية #' + room.id); t.tx = -99; }
              return;
            }
            if (t.ty !== undefined && t.tx === undefined) {
              const rowOk = t.ty >= 1 && t.ty <= room.rows - 2 && room.floor.some(function (f) { return f[1] === t.ty; });
              if (!rowOk) { problems.push('فخ محور خارج الأرضية #' + room.id); t.ty = -99; }
              return;
            }
            if (t.tx === undefined) return;
            if (t.tx < 1 || t.ty < 1 || t.tx >= room.cols - 1 || t.ty >= room.rows - 1 || !fs.has(t.tx + ',' + t.ty)) {
              problems.push('فخ داخل جدار #' + room.id);
              t.tx = -99; t.ty = -99; // فخ معطّل خارج الرسم (renderer يرسم داخل الأرضية فقط)
            }
          });
          if (room.trapButton && !fs.has(room.trapButton.tx + ',' + room.trapButton.ty)) {
            const spot = room.floor[0];
            if (spot) { room.trapButton.tx = spot[0]; room.trapButton.ty = spot[1]; }
            problems.push('زر فخاخ داخل جدار #' + room.id);
          }
          if (room.keyItem) {
            const ktx = Math.floor(room.keyItem.x / TILE), kty = Math.floor(room.keyItem.y / TILE);
            if (!fs.has(ktx + ',' + kty)) {
              problems.push('مفتاح داخل جدار #' + room.id);
              const safe = safeEntryPos(room, room.keyItem.x, room.keyItem.y);
              room.keyItem.x = safe.x; room.keyItem.y = safe.y;
            }
          }
          if (room.portalPos) {
            const ptx = Math.floor(room.portalPos.x / TILE), pty = Math.floor(room.portalPos.y / TILE);
            if (!fs.has(ptx + ',' + pty)) {
              problems.push('بوابة داخل جدار #' + room.id);
              const safe = safeEntryPos(room, room.portalPos.x, room.portalPos.y);
              room.portalPos = { x: safe.x, y: safe.y };
              room.portalRect = { x0: ptx - 1, x1: ptx + 1, y0: pty - 1, y1: pty + 1 };
            }
          }
          room.chests.forEach(function (c) {
            const ctx0 = Math.floor(c.x / TILE), cty0 = Math.floor(c.y / TILE);
            if (!fs.has(ctx0 + ',' + cty0)) {
              problems.push('صندوق داخل جدار #' + room.id);
              const safe = safeEntryPos(room, c.x, c.y);
              c.x = safe.x; c.y = safe.y;
            }
          });
        });

        /* 4) غرفة البداية: اللاعب على مركز آمن وكل أبوابها تصل منه */
        const start = d.rooms[d.startId];
        const safe = safeEntryPos(start, start.w / 2, start.h / 2);
        state.player.x = safe.x;
        state.player.y = safe.y;
        start._reach = null;
        const reach = reachMap(start);
        ['N', 'S', 'E', 'W'].forEach(function (dir) {
          if (!start.doors[dir] || start.neighbors[dir] === undefined) return;
          (start.doorTiles[dir] || []).forEach(function (t) {
            const inner = dir === 'N' ? [t[0], t[1] + 1] : dir === 'S' ? [t[0], t[1] - 1] : dir === 'W' ? [t[0] + 1, t[1]] : [t[0] - 1, t[1]];
            if (!reach.has(inner[0] + ',' + inner[1])) problems.push('باب البداية غير قابل للوصول-' + dir);
          });
        });

        if (problems.length === 0) return true;

        console.warn('[MapValidator] مرحلة ' + (state.worldIdx + 1) + '-' + state.stageNum + ' — ' + problems.length + ' مشكلة: ' + problems.slice(0, 10).join(' | '));

        if (attempt === 0 && !state.peerRole) {
          /* إعادة توليد تلقائية ببذرة مشتقة حتمياً (لاعب مفرد) */
          state.seed = (state.seed + 7919) >>> 0;
          state.dungeon = generateDungeon({
            seed: state.seed,
            biomeIdx: state.worldIdx,
            stageNum: state.stageNum,
            trapKinds: b.trapKinds,
            slippery: !!b.slippery,
            darkChance: b.darkChance || 0,
            gatedPortal: state.worldIdx >= 3
          });
          loadRoom(state.dungeon.startId, null);
        }
      }
      return false;
    }

    function goToNextStage() {
      // الضيف لا يقدّم المرحلة بنفسه — المضيف يرسل الأمر للجميع
      if (state.peerRole === 'guest') {
        bus.emit('stageCompleted', { worldIdx: state.worldIdx, stageNum: state.stageNum, stagesCleared: state.stagesCleared });
        return;
      }
      // المضيف ينتظر أصدقاءه عند البوابة قبل الانتقال
      if (state.peerRole === 'host' && state.remotePlayers.length > 0 && !state.stageGrace) {
        state.stageGrace = 240;
        showBanner('WARP GATE OPEN', 'الانتقال بعد لحظات…', 120);
        return;
      }
      state.stagesCleared++;
      bus.emit('stageCompleted', { worldIdx: state.worldIdx, stageNum: state.stageNum, stagesCleared: state.stagesCleared });

      // Boss rush: cycle boss stages across all worlds until 8 bosses fall
      if (state.mode === 'bossrush') {
        if (state.stagesCleared >= 8) {
          finishVictory();
          return;
        }
        enterStage(state.stagesCleared % Data.BIOMES.length, 5);
        return;
      }

      // Daily / weekly challenges: 3 stages, reward once per period
      if ((state.mode === 'daily' || state.mode === 'weekly') && state.stageNum >= 3) {
        finishVictory();
        return;
      }

      // Time race: 3 stages against the clock
      if (state.mode === 'timerace') {
        if (state.stageNum >= 3) {
          const bonus = state.runTime < 240 ? 25 : state.runTime < 360 ? 12 : 5;
          state.runGems += bonus;
          finishVictory();
          return;
        }
        enterStage(state.worldIdx, state.stageNum + 1);
        return;
      }

      if (state.stageNum < STAGES_PER_WORLD) {
        enterStage(state.worldIdx, state.stageNum + 1);
        return;
      }
      if (state.worldIdx < Data.BIOMES.length - 1) {
        enterStage(state.worldIdx + 1, 1);
        return;
      }
      finishVictory();
    }

    function finishVictory() {
      // Daily / weekly challenge completion rewards (once per period; sk-game persists)
      if ((state.mode === 'daily' || state.mode === 'weekly') && !state.dailyDone) {
        state.runGems += state.mode === 'daily' ? 15 : 40;
        state.dailyDone = true;
        bus.emit('challengeCompleted', { mode: state.mode, key: state.challengeKey });
      }
      state.scene = 'victory';
      bus.emit('sfx', 'victory');
      bus.emit('victory', { kills: state.kills, coins: state.runCoins, gems: state.runGems, time: state.runTime, bossKills: state.bossKills, ngPlus: state.newGamePlus, roomsCleared: state.roomsCleared, stagesCleared: state.stagesCleared, endlessWave: state.endlessWave, mode: state.mode });
    }

    /* Pick 1 of 3 buffs after every 2 completed stages (before entering the next one) */
    function advanceStage() {
      const completed = state.worldIdx * STAGES_PER_WORLD + state.stageNum;
      if (completed % 2 === 0) {
        const nonCursed = Data.BUFFS.filter((b) => !b.cursed && state.buffs.indexOf(b.id) < 0);
        const pickPool = nonCursed.length >= 3 ? nonCursed : Data.BUFFS.filter((b) => !b.cursed);
        const choices = rng.shuffle(pickPool).slice(0, 3);
        if (rng.chance(0.25)) {
          choices[rng.int(0, 2)] = Data.CURSED_BUFFS[rng.int(0, Data.CURSED_BUFFS.length - 1)];
        }
        state.buffChoices = choices;
        state.pendingAdvance = true;
        bus.emit('buffOffer', state.buffChoices);
        return;
      }
      goToNextStage();
    }

    /* Back-compat alias: enter a world directly */
    function enterBiome(bIdx) { enterStage(bIdx, 1); }

    /* ---------------- Entities ---------------- */

    function spawnEnemyEntity(typeId, x, y, room, opts) {
      opts = opts || {};
      const scale = difficultyScale();

      if (opts.isBoss) {
        const bd = Data.BOSSES[opts.bossId] || Data.BOSSES.forest_warden;
        const hp = Math.floor(bd.hp * (1 + state.newGamePlus * 0.5 + state.worldIdx * 0.1));
        room.enemies.push({
          id: Math.random().toString(36).slice(2),
          type: opts.bossId,
          isBoss: true,
          name: bd.name,
          nameAr: bd.nameAr,
          x: x, y: y, vx: 0, vy: 0, r: 34,
          hp: hp, maxHp: hp,
          shield: 0,
          dmg: 2,
          speed: 1.15,
          color: bd.color,
          ai: 'boss',
          phase: 1,
          phaseTimer: 0,
          atkCd: 60,
          patternIdx: 0,
          telegraph: 0,
          chargeTimer: 0,
          chargeDx: 0,
          chargeDy: 0,
          hurtFlash: 0,
          slow: 0, freeze: 0, dot: 0, dotTick: 0,
          coins: 35,
          summon: bd.summon,
          anim: 0,
          intro: 55,          // زئير تحذيري قبل أول هجوم
          stagger: 0,         // نافذة إنهاك (ضرر مضاعف)
          script: null,
          hidden: 0, headSpin: 0, airT: 0, spinT: 0,
          shieldGone: false
        });
        bus.emit('sfx', 'boss_roar');
        showBanner(bd.name.toUpperCase() + '!', (bd.nameAr || '') + '!', 80);
        bus.emit('bossEnter', { boss: bd, phase: 1 });
        addShake(9, 18);
        return;
      }

      const def = Data.ENEMIES[typeId] || Data.ENEMIES.mossling;
      const isElite = !!opts.elite;
      const isMini = !!opts.mini;
      const eliteMul = isElite ? (isMini ? 4.2 : 2.2) : 1;
      const weakMul = opts.weak ? 0.55 : 1;
      const hp = Math.max(4, Math.floor(def.hp * scale * eliteMul * weakMul));
      room.enemies.push({
        id: Math.random().toString(36).slice(2),
        type: def.id,
        sprite: def.sprite || def.id,
        isBoss: false,
        isElite: isElite,
        x: x, y: y, vx: 0, vy: 0,
        r: Math.round(def.radius * (isElite ? (isMini ? 1.7 : 1.3) : 1)),
        hp: hp, maxHp: hp,
        shield: Math.round((def.shield || 0) * eliteMul),
        dmg: def.dmg + (isElite ? 1 : 0) + (scale >= 1.7 ? 1 : 0) + (state.mode === 'nightmare' ? 1 : 0),
        speed: def.speed * (isElite ? 1.05 : 1),
        color: def.color,
        bulletColor: def.bulletColor || '#ff6e40',
        ai: def.ai,
        burst: state.stageNum >= 3 || isElite,
        blast: def.blast || 0,
        minion: def.minion || null,
        split: !!def.split,
        slowHit: !!def.slowHit,
        freezeHit: !!def.freezeHit,
        teleport: !!def.teleport,
        atkCd: 40 + Math.floor(Math.random() * 50),
        cdMul: isElite ? 0.72 : 1, // النخبة تهاجم أسرع
        patternIdx: 0,
        slashT: 0, glint: 0, stunT: 0, leafT: 0, leafShield: false,
        fuseTimer: 0,
        telegraph: 0,
        chargeTimer: 0,
        chargeDx: 0,
        chargeDy: 0,
        hurtFlash: 0,
        slow: 0, freeze: 0, dot: 0, dotTick: 0,
        lavaTick: 0,
        coins: def.coins * (isElite ? 3 : 1),
        anim: Math.random() * 10
      });
    }

    function randomWeaponByTier(tier) {
      const pool = Data.WEAPONS.filter(function (w) {
        if (tier === 'wooden') return w.rarity === 'common' || w.rarity === 'rare';
        if (tier === 'silver') return w.rarity === 'rare' || w.rarity === 'epic';
        return w.rarity === 'epic' || w.rarity === 'legendary';
      });
      return rng.pick(pool) || Data.WEAPONS[0];
    }

    function weaponPrice(weaponId) {
      const rar = Data.RARITIES[Data.getWeapon(weaponId).rarity] || Data.RARITIES.common;
      return Math.round((rar.price * 0.45) / 5) * 5;
    }

    function startWave(room) {
      const b = Data.getBiome(state.biomeIdx);
      if (room.type === 'arena') {
        // Procedural arena wave: grows with the wave counter
        state.endlessWave++;
        const n = Math.min(10, 3 + Math.floor(state.endlessWave / 2));
        const eliteChance = Math.min(0.6, state.endlessWave * 0.06);
        const mini = state.endlessWave > 0 && state.endlessWave % 5 === 0;
        room.spawnQueue = [];
        for (let i = 0; i < n; i++) {
          const fp = pickFloor(room);
          room.spawnQueue.push({
            type: b.enemies[rng.int(0, b.enemies.length - 1)],
            elite: rng.chance(eliteChance),
            mini: mini && i === 0,
            x: fp.x,
            y: fp.y,
            timer: 40 + i * 6
          });
        }
        showBanner('WAVE ' + state.endlessWave, 'الموجة ' + state.endlessWave, 60);
        bus.emit('sfx', 'wave');
        return;
      }
      const wave = room.waves[room.waveIdx] || [];
      room.spawnQueue = wave.map(function (entry, i) {
        const pos = pickFloor(room);
        return {
          type: b.enemies[rng.int(0, b.enemies.length - 1)],
          elite: entry.elite,
          mini: entry.mini,
          x: pos.x,
          y: pos.y,
          timer: 40 + i * 7
        };
      });
      showBanner((room.waveIdx + 1) + '/' + room.waves.length + ' · WAVE ' + (room.waveIdx + 1), 'الموجة ' + (room.waveIdx + 1) + ' من ' + room.waves.length, 70);
      bus.emit('sfx', 'wave');
    }

    /* بلاطة ظهور آمنة: أرضية + خلو من الجدار ببلاطة + خلو من الفخاخ والعوائق والأبواب */
    function spawnTileOk(room, tx, ty) {
      if (!room.floor || !room.floor.length) return false;
      if (tx < 1 || ty < 1 || tx >= room.cols - 1 || ty >= room.rows - 1) return false;
      const fs = floorSetOf(room);
      if (!fs.has(tx + ',' + ty)) return false;
      // مسافة آمنة من الجدار: الجيران الأربعة أرضية
      if (!fs.has((tx + 1) + ',' + ty) || !fs.has((tx - 1) + ',' + ty) ||
          !fs.has(tx + ',' + (ty + 1)) || !fs.has(tx + ',' + (ty - 1))) return false;
      // بعيدة بلاطة عن كل فخ
      for (const t of room.traps) {
        if (t.tx !== undefined && Math.abs(t.tx - tx) <= 1 && Math.abs(t.ty - ty) <= 1) return false;
        if (t.kind === 'laser' && t.tx2 !== undefined &&
            ((t.horizontal && Math.abs((t.tx + t.tx2) / 2 - tx) <= 1 && Math.abs(t.ty - ty) <= 1) ||
             (!t.horizontal && Math.abs((t.ty + t.ty2) / 2 - ty) <= 1 && Math.abs(t.tx - tx) <= 1))) return false;
      }
      // بعيدة بلاطة عن كل عائق حي
      for (const o of room.obstacles) {
        if (o.alive !== false && Math.abs(o.tx - tx) <= 1 && Math.abs(o.ty - ty) <= 1) return false;
      }
      if (room.trapButton && Math.abs(room.trapButton.tx - tx) <= 1 && Math.abs(room.trapButton.ty - ty) <= 1) return false;
      // لا ظهور فوق البوابة النشطة (مساحة 2×2 + هامش)
      if (room.portalActive && room.portalRect) {
        const pr = room.portalRect;
        if (tx >= pr.x0 && tx <= pr.x1 && ty >= pr.y0 && ty <= pr.y1) return false;
      }
      // بعيدة عن مناطق الأبواب
      const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
      const nearDoor = Object.keys(room.doorLane || {}).some(function (dir) {
        const lane = room.doorLane[dir];
        if (!lane) return false;
        if (dir === 'N') return Math.abs(cx - lane) < TILE * 2 && cy < TILE * 3;
        if (dir === 'S') return Math.abs(cx - lane) < TILE * 2 && cy > room.h - TILE * 3;
        if (dir === 'W') return Math.abs(cy - lane) < TILE * 2 && cx < TILE * 3;
        return Math.abs(cy - lane) < TILE * 2 && cx > room.w - TILE * 3;
      });
      return !nearDoor;
    }

    /* خريطة الوصول (BFS) من موضع اللاعب الحالي على البلاطات القابلة للمشي بلا عوائق —
       كل عدو يجب أن يظهر على بلاطة قابلة للوصول، وإلا يُنقل لأقرب بلاطة واصلة */
    function reachMap(room) {
      const p = state.player;
      const fromKey = p ? p.x + ',' + p.y : 'c';
      if (!room._reach || room._reachFrom !== fromKey || room._reachObs !== (room.obsVersion || 0)) {
        const fs = floorSetOf(room);
        const blocked = new Set();
        room.obstacles.forEach(function (o) { if (o.alive !== false) blocked.add(o.tx + ',' + o.ty); });
        const sx = Math.floor((p ? p.x : room.w / 2) / TILE), sy = Math.floor((p ? p.y : room.h / 2) / TILE);
        const seen = new Set();
        const startOk = fs.has(sx + ',' + sy) && !blocked.has(sx + ',' + sy);
        const q = startOk ? [[sx, sy]] : [];
        if (startOk) seen.add(sx + ',' + sy);
        while (q.length > 0) {
          const cur = q.shift();
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dd) {
            const nk = (cur[0] + dd[0]) + ',' + (cur[1] + dd[1]);
            if (seen.has(nk) || !fs.has(nk) || blocked.has(nk)) return;
            seen.add(nk);
            q.push([cur[0] + dd[0], cur[1] + dd[1]]);
          });
        }
        room._reach = seen;
        room._reachFrom = fromKey;
        room._reachObs = room.obsVersion || 0;
      }
      return room._reach;
    }

    /* الفحص النهائي قبل ظهور أي عدو: موضع خارج عن الأرضية/قريب من الجدار/غير واصل يُنقل */
    function validSpawnPos(room, x, y) {
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      const reach = reachMap(room);
      if (spawnTileOk(room, tx, ty) && reach.has(tx + ',' + ty)) return { x: x, y: y };
      let best = null, bestD = Infinity;
      reach.forEach(function (k) {
        const parts = k.split(',');
        if (!spawnTileOk(room, +parts[0], +parts[1])) return;
        const bx = (+parts[0]) * TILE + TILE / 2, by = (+parts[1]) * TILE + TILE / 2;
        const d = dist(bx, by, x, y);
        if (d < bestD) { bestD = d; best = { x: bx, y: by }; }
      });
      return best || pickFloor(room);
    }

    /* موضع عشوائي على أرضية الغرفة الفعلية (يحترم أشكال الغرف + قواعد الأمان) */
    function pickFloor(room, nearX, nearY, maxDist) {
      if (!room.floor || room.floor.length === 0) return { x: room.w / 2, y: room.h / 2 };
      const fs = floorSetOf(room);
      const valid = room.floor.filter(function (f) { return spawnTileOk(room, f[0], f[1]); });
      const pool = valid.length > 0 ? valid
        : room.floor.filter(function (f) {
            // احتياط: أرضية بجيران أرضيين (بدون شرط الفخاخ)
            return fs.has(f[0] + ',' + f[1]) && fs.has((f[0] + 1) + ',' + f[1]) && fs.has((f[0] - 1) + ',' + f[1]) &&
                   fs.has(f[0] + ',' + (f[1] + 1)) && fs.has(f[0] + ',' + (f[1] - 1));
          });
      const list2 = pool.length > 0 ? pool : room.floor;
      if (nearX === undefined) {
        const f = list2[rng.int(0, list2.length - 1)];
        return { x: f[0] * TILE + TILE / 2, y: f[1] * TILE + TILE / 2 };
      }
      let best = null, bestD = Infinity;
      for (let i = 0; i < 10; i++) {
        const f = list2[rng.int(0, list2.length - 1)];
        const x = f[0] * TILE + TILE / 2;
        const y = f[1] * TILE + TILE / 2;
        const d = dist(x, y, nearX, nearY);
        if (d <= (maxDist || 9999)) return { x: x, y: y };
        if (d < bestD) { bestD = d; best = { x: x, y: y }; }
      }
      return best || { x: room.w / 2, y: room.h / 2 };
    }

    /* موضع البوابة (Next Stage): من المولّد (مساحة 2×2 خالية) — احتياط: الموضع التقليدي */
    function portalPosOf(room) {
      if (room.portalPos) return room.portalPos;
      return { x: room.w / 2, y: room.type === 'boss' ? room.h / 2 : 110 };
    }

    /* أقرب موضع خالي لنقطة تفاعل (صندوق/تمثال/نافورة/متجر): أرضية + جيران أرضيون + لا عائق/فخ */
    function clearSpot(room, x, y) {
      const fs = floorSetOf(room);
      function okAt(tx, ty) {
        if (!fs.has(tx + ',' + ty)) return false;
        if (!fs.has((tx + 1) + ',' + ty) || !fs.has((tx - 1) + ',' + ty) ||
            !fs.has(tx + ',' + (ty + 1)) || !fs.has(tx + ',' + (ty - 1))) return false;
        for (const o of room.obstacles) {
          if (o.alive !== false && Math.abs(o.tx - tx) <= 1 && Math.abs(o.ty - ty) <= 1) return false;
        }
        for (const t of room.traps) {
          if (t.tx !== undefined && Math.abs(t.tx - tx) <= 1 && Math.abs(t.ty - ty) <= 1) return false;
        }
        return true;
      }
      const tx0 = Math.floor(x / TILE), ty0 = Math.floor(y / TILE);
      if (okAt(tx0, ty0)) return { x: x, y: y };
      let best = null, bestD = Infinity;
      room.floor.forEach(function (f) {
        if (!okAt(f[0], f[1])) return;
        const cx = f[0] * TILE + TILE / 2, cy = f[1] * TILE + TILE / 2;
        const d = dist(cx, cy, x, y);
        if (d < bestD) { bestD = d; best = { x: cx, y: cy }; }
      });
      return best || { x: x, y: y };
    }

    function populateRoom(room) {
      if (room.spawned) return;
      room.spawned = true;
      if (state.peerRole === 'guest') {
        // الأعداء تأتي من لقطات المضيف — الغرف والتقدم تُدار شبكياً
        if (room.type === 'combat' || room.type === 'challenge') room.locked = true;
        room.obsVersion = (room.obsVersion || 0) + 1;
        return;
      }

      if (room.type === 'combat' || room.type === 'challenge') {
        room.locked = true;
        room.lockedT = 0;
        room.waveIdx = 0;
        room.waveDelay = 40; // short breath before wave 1 warnings appear
        bus.emit('sfx', 'door_lock');
      } else if (room.type === 'boss') {
        const b = Data.getBiome(state.biomeIdx);
        const useDragon = b.bonusBoss && (state.newGamePlus > 0 || rng.chance(0.25));
        const bossId = useDragon ? b.bonusBoss : b.bossId;
        // الزعيم يظهر فوق البوابة المخفية (وسط الغرفة) — البوابة تظهر بعد هزيمته في الموضع نفسه
        const pp = portalPosOf(room);
        const bpos = validSpawnPos(room, pp.x, pp.y);
        spawnEnemyEntity(null, bpos.x, bpos.y, room, { isBoss: true, bossId: bossId });
        room.locked = true;
        bus.emit('sfx', 'door_lock');
      } else if (room.type === 'treasure') {
        const tier = rng.chance(0.35) ? 'gold' : 'silver';
        const mimic = state.stageNum >= 2 && rng.chance(0.25);
        const cp = clearSpot(room, room.w / 2, room.h / 2);
        room.chests.push({ x: cp.x, y: cp.y, tier: tier, opened: false, mimic: mimic });
      } else if (room.type === 'shop') {
        const w1 = randomWeaponByTier('wooden');
        const w2 = randomWeaponByTier('silver');
        const w3 = randomWeaponByTier('gold');
        // كل عنصر على أرضية خالية (لا جدار/عائق/فخ تحت العنصر)
        const sp = function (fx, fy) { return clearSpot(room, room.w * fx, room.h * fy); };
        const s1 = sp(0.28, 0.45), s2 = sp(0.5, 0.45), s3 = sp(0.72, 0.45), s4 = sp(0.36, 0.72), s5 = sp(0.64, 0.72);
        room.shopItems.push(
          { x: s1.x, y: s1.y, kind: 'weapon', weaponId: w1.id, name: w1.name, nameAr: w1.nameAr, price: weaponPrice(w1.id), bought: false },
          { x: s2.x, y: s2.y, kind: 'weapon', weaponId: w2.id, name: w2.name, nameAr: w2.nameAr, price: weaponPrice(w2.id), bought: false },
          { x: s3.x, y: s3.y, kind: 'weapon', weaponId: w3.id, name: w3.name, nameAr: w3.nameAr, price: weaponPrice(w3.id), bought: false },
          { x: s4.x, y: s4.y, kind: 'heal', name: 'Health Potion', nameAr: 'جرعة صحة', price: 20, bought: false },
          { x: s5.x, y: s5.y, kind: 'energy', name: 'Energy Crystal', nameAr: 'بلورة طاقة', price: 15, bought: false }
        );
      } else if (room.type === 'statue') {
        const sp = clearSpot(room, room.w / 2, room.h / 2);
        room.statue = { x: sp.x, y: sp.y, used: false, cost: 30 };
      } else if (room.type === 'fountain') {
        const sp = clearSpot(room, room.w / 2, room.h / 2);
        room.fountain = { x: sp.x, y: sp.y, used: false };
      } else if (room.type === 'portal') {
        room.portalActive = !room.gate; // gated portals open later
      } else if (room.type === 'secret') {
        const sp = clearSpot(room, room.w / 2, room.h / 2);
        const sp2 = clearSpot(room, room.w / 2 + 60, room.h / 2);
        room.chests.push({ x: sp.x, y: sp.y, tier: 'gold', opened: false });
        room.statue = { x: sp2.x, y: sp2.y, used: false, cost: 20 }; // discounted statue
      }
    }

    /* موضع دخول آمن لأي كيان: أرضية + جيران أرضيون + لا عائق فوقه — وإلا أقرب بلاطة صالحة */
    function safeEntryPos(room, x, y) {
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      const fs = floorSetOf(room);
      const okTile = function (ax, ay) {
        if (!fs.has(ax + ',' + ay)) return false;
        if (!fs.has((ax + 1) + ',' + ay) || !fs.has((ax - 1) + ',' + ay) ||
            !fs.has(ax + ',' + (ay + 1)) || !fs.has(ax + ',' + (ay - 1))) return false;
        for (const o of room.obstacles) {
          if (o.alive !== false && Math.abs(o.tx - ax) <= 1 && Math.abs(o.ty - ay) <= 1) return false;
        }
        return true;
      };
      if (okTile(tx, ty)) return { x: x, y: y };
      let best = null, bestD = Infinity;
      fs.forEach(function (k) {
        const parts = k.split(',');
        const ax = +parts[0], ay = +parts[1];
        if (!okTile(ax, ay)) return;
        const cx = ax * TILE + TILE / 2, cy = ay * TILE + TILE / 2;
        const d = dist(cx, cy, x, y);
        if (d < bestD) { bestD = d; best = { x: cx, y: cy }; }
      });
      if (best) return best;
      let fb = null, fbd = Infinity;
      fs.forEach(function (k) {
        const parts = k.split(',');
        const cx = (+parts[0]) * TILE + TILE / 2, cy = (+parts[1]) * TILE + TILE / 2;
        const d = dist(cx, cy, x, y);
        if (d < fbd) { fbd = d; fb = { x: cx, y: cy }; }
      });
      return fb || { x: room.w / 2, y: room.h / 2 };
    }

    function loadRoom(roomId, fromDir) {
      bulletPool.releaseAll();
      state.minions = [];
      state.currentTarget = null;
      state.lockTargetId = null;
      state.softTargetId = null;
      state.turrets = [];
      state.slashes = [];
      state.hazards = [];
      state.rings = [];
      state.bombs = [];
      state.orbs = [];
      state.groundLoot = [];
      state.afterimages = [];
      state.dungeon.currentId = roomId;

      const room = state.dungeon.rooms[roomId];
      room.visited = true;
      room.seen = true;
      Object.keys(room.neighbors).forEach(function (d) {
        const nid = room.neighbors[d];
        if (nid !== undefined && state.dungeon.rooms[nid].type !== 'secret') state.dungeon.rooms[nid].seen = true;
      });

      const p = state.player;
      /* الدخول من باب: اللاعب يظهر عند الباب المقابل (على محور فتحته الفعلي) وليس في منتصف الجدار
         مثال: عبور الباب الشمالي ⇒ الظهور عند الباب الجنوبي للغرفة الجديدة */
      const ep = fromDir ? entryPointIn(room, fromDir) : { x: room.w / 2, y: room.h / 2 + 50 };
      // التحقق النهائي: اللاعب على أرضية سالمة دائماً (لا ظهور داخل جدار أو خارج الخريطة)
      const safe = safeEntryPos(room, ep.x, ep.y);
      p.x = clamp(safe.x, TILE + p.r, room.w - TILE - p.r);
      p.y = clamp(safe.y, TILE + p.r, room.h - TILE - p.r);
      p.vx = 0; p.vy = 0;
      // مهلة قصيرة قبل السماح بعبور باب آخر (منع الارتداد الفوري بين غرفتين)
      state.doorCd = fromDir ? 16 : 0;
      if (state.pet) { state.pet.x = p.x - 28; state.pet.y = p.y + 8; }
      room._reach = null; // إعادة حساب خريطة الوصول من موضع الدخول الجديد

      populateRoom(room);
      rollRoomEvent(room);
      bus.emit('roomEnter', room);
    }

    /* Line of sight: sample along the segment; any obstacle blocks it */
    function hasLineOfSight(room, x0, y0, x1, y1) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.ceil(len / 14));
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const x = x0 + dx * t;
        const y = y0 + dy * t;
        if (obstacleAt(room, Math.floor(x / TILE), Math.floor(y / TILE))) return false;
      }
      return true;
    }

    /* Sticky auto-aim: keep the current target while valid; switch only when
       another visible enemy is clearly (25%) closer — no rapid flickering. */
    function acquireTarget(room, p, aimRange) {
      // Hard lock (tap) wins until the target dies
      if (state.lockTargetId) {
        const locked = room.enemies.find((e) => e.id === state.lockTargetId && e.hp > 0);
        if (locked && dist(p.x, p.y, locked.x, locked.y) < (aimRange || 480)) return locked;
        state.lockTargetId = null;
      }
      const soft = state.softTargetId ? room.enemies.find((e) => e.id === state.softTargetId && e.hp > 0) : null;
      const softValid = soft && dist(p.x, p.y, soft.x, soft.y) < (aimRange || 480);
      let best = null;
      let bestD = Infinity;
      for (const e of room.enemies) {
        if (e.hp <= 0) continue;
        if (!hasLineOfSight(room, p.x, p.y, e.x, e.y)) continue;
        const d = dist(p.x, p.y, e.x, e.y);
        if (d < bestD) { bestD = d; best = e; }
      }
      if (softValid && soft && (!best || best.id === soft.id || bestD > dist(p.x, p.y, soft.x, soft.y) * 0.75)) {
        return soft;
      }
      state.softTargetId = best ? best.id : null;
      return best;
    }

    /* Tap-to-lock: an enemy within reach of the tap point gets hard-locked */
    function tapAim(room, wx, wy) {
      if (!room) return;
      let hit = null;
      let bestD = 34;
      for (const e of room.enemies) {
        const d = dist(wx, wy, e.x, e.y);
        if (d < bestD + e.r) { bestD = d; hit = e; }
      }
      state.lockTargetId = hit ? hit.id : null;
      if (hit) state.softTargetId = hit.id;
    }

    function damagePlayer(amount) {
      const p = state.player;
      if (!p || p.invuln > 0 || state.scene === 'hub') return;

      if (p.shieldBash) {
        p.shieldBash = false;
        p.invuln = 24;
        spawnParticles(p.x, p.y, '#4da6ff', 14, 4, 4);
        spawnText(p.x, p.y - 16, 'BLOCK!', '#4da6ff', 1.15);
        bus.emit('sfx', 'hit');
        const room = currentRoom();
        if (room) {
          room.enemies.forEach((e) => {
            const d = dist(p.x, p.y, e.x, e.y);
            if (d < 130) {
              const a = Math.atan2(e.y - p.y, e.x - p.x);
              e.vx += Math.cos(a) * 9; e.vy += Math.sin(a) * 9;
            }
          });
        }
        return;
      }

      p.armorDelay = 120; // shield regens after 4s without being hit
      p.invuln = BAL.playerInvulnFrames || 45;
      p.hurtFlash = 10;
      addShake(6, 9);
      state.flash = 6;
      state.flashColor = '#ff3d5a';
      bus.emit('sfx', 'hurt');
      bus.emit('vibrate', 70);

      let rem = amount;
      if (p.armor > 0) {
        const take = Math.min(p.armor, rem);
        p.armor -= take;
        rem -= take;
        spawnText(p.x, p.y - 14, '-' + take + ' 🛡', '#9ab6cf', 1.0);
      }
      if (rem > 0) {
        p.hp = Math.max(0, p.hp - rem);
        spawnText(p.x, p.y - 24, '-' + rem, '#ff425e', 1.2);
      }
      spawnParticles(p.x, p.y, '#ff425e', 8, 3, 4);

      if (p.hp <= 0) {
        if (p.extraLives > 0 && state.mode !== 'onelife') {
          p.extraLives--;
          p.hp = Math.ceil(p.maxHp * 0.6);
          p.armor = p.maxArmor;
          p.invuln = 90;
          spawnParticles(p.x, p.y, '#ffd54f', 24, 5, 5);
          spawnText(p.x, p.y - 20, 'REVIVE!', '#ffd54f', 1.3);
          bus.emit('sfx', 'buff');
        } else if (state.peerRole) {
          // لعب تعاوني: سقوط بدل موت فوري — يمكن للأصدقاء إحيائك
          p.hp = 0;
          state.downed = { timer: 20 * 30, reviveProgress: 0 };
          p.invuln = 30;
          spawnText(p.x, p.y - 30, 'DOWN!', '#ff425e', 1.3);
          bus.emit('sfx', 'defeat');
          bus.emit('peerDowned');
        } else {
          state.scene = 'gameover';
          bus.emit('sfx', 'defeat');
          bus.emit('gameover', { kills: state.kills, coins: state.runCoins, gems: state.runGems, time: state.runTime, bossKills: state.bossKills, worldIdx: state.worldIdx, stageNum: state.stageNum, roomsCleared: state.roomsCleared, stagesCleared: state.stagesCleared, endlessWave: state.endlessWave, mode: state.mode });
        }
      }
    }

    function damageEnemy(e, dmg, isCrit, kx, ky, opts) {
      if (e.hp <= 0) return;
      opts = opts || {};
      if (e.hidden > 0) { spawnText(e.x, e.y - 20, 'MISS', '#8a99ad', 0.9); return; } // غارق في الظل
      let finalDmg = Math.max(1, Math.round(dmg));
      if (e.stagger > 0) finalDmg *= 2; // نافذة الإنهاك: ضرر مضاعف
      // في وضع الضيف: الضرر يُحسب لدى المضيف — نرسل الطلب ونعرض الأثر فقط
      if (state.peerRole === 'guest' && !opts.fromNet && e.netId && typeof opts.noRelay === 'undefined') {
        if (root.DL && root.DL.SKPeer && root.DL.SKPeer.started) {
          root.DL.SKPeer.sendGame({ t: 'dmg', id: e.netId, dmg: finalDmg, crit: !!isCrit });
        }
        e.hurtFlash = 3;
        spawnText(e.x, e.y - 14, finalDmg + (isCrit ? '!' : ''), isCrit ? '#ffea00' : '#ffffff', isCrit ? 1.3 : 1.0);
        spawnParticles(e.x, e.y, '#fff59d', 4, 3.2, 3);
        bus.emit('sfx', isCrit ? 'crit' : 'hit');
        return;
      }
      if (isCrit) finalDmg = Math.round(finalDmg * (BAL.critMultiplier || 1.5));

      // Shield bearer: frontal block — 80% of damage stopped from the facing side
      if (e.ai === 'shielder' && !opts.pierceShield && (kx !== undefined || ky !== undefined)) {
        const incoming = Math.atan2(-(ky || 0), -(kx || 0));
        let diff = incoming - (e.facingAngle || 0);
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) < 1.1) {
          const blocked = Math.round(finalDmg * 0.8);
          finalDmg -= blocked;
          spawnText(e.x, e.y - 16, 'BLOCK!', '#8a99ad', 0.9);
          spawnParticles(e.x + Math.cos(e.facingAngle || 0) * e.r, e.y + Math.sin(e.facingAngle || 0) * e.r, '#8a99ad', 5, 2.5, 3);
        }
      }
      if (e.shield > 0) {
        const sTake = Math.min(e.shield, finalDmg);
        e.shield -= sTake;
        finalDmg -= sTake;
        spawnText(e.x, e.y - 16, sTake, '#90caf9', 0.9);
      }
      if (finalDmg > 0) {
        e.hp -= finalDmg;
        spawnText(e.x, e.y - 14, finalDmg + (isCrit ? '!' : ''), isCrit ? '#ffea00' : '#ffffff', isCrit ? 1.3 : 1.0);
      }
      e.hurtFlash = 3;
      if (!e.isBoss && kx !== undefined) {
        e.vx += kx;
        e.vy += ky;
      }
      if (opts.slow) e.slow = Math.max(e.slow, 90);
      if (opts.freeze && Math.random() < opts.freeze) e.freeze = Math.max(e.freeze, 65);
      if (opts.dot) { e.dot = Math.max(e.dot, opts.dot); e.dotTick = 120; }

      spawnParticles(e.x, e.y, isCrit ? '#ffea00' : '#fff59d', isCrit ? 8 : 4, 3.2, 3);
      bus.emit('sfx', isCrit ? 'crit' : 'hit');
      if (isCrit) state.hitPause = Math.max(state.hitPause, 2);

      if (isCrit && hasBuff('lifesteal') && Math.random() < 0.25 && state.player.hp < state.player.maxHp) {
        state.player.hp++;
        spawnText(state.player.x, state.player.y - 18, '+1', '#ff5252', 0.95);
      }
      // Lifesteal weapons (e.g. Reaper Scythe): heal on hit
      if (opts.lifesteal && state.player.hp < state.player.maxHp && Math.random() < 0.3) {
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1);
        spawnText(state.player.x, state.player.y - 18, '+1', '#ff8fa3', 0.95);
      }

      // Boss phases: عتبات لكل زعيم (phaseAt) — الافتراضي طور الغضب عند 50%
      if (e.isBoss && e.hp > 0) {
        const bd = Data.BOSSES[e.type] || {};
        const thresholds = bd.phaseAt || [0.5];
        if (e.phase <= thresholds.length && e.hp <= e.maxHp * thresholds[e.phase - 1]) {
          e.phase = (bd.phaseAt || [0.5]).reduce(function (ph, th) { return e.hp <= e.maxHp * th ? ph + 1 : ph; }, 1);
          const last = e.phase >= 3;
          state.slowMo = last ? 12 : 18;
          state.flash = last ? 16 : 14;
          state.flashColor = last ? '#ff1744' : '#ff3d5a';
          addShake(last ? 16 : 14, last ? 26 : 24);
          showBanner(last ? 'FINAL PHASE!' : 'ENRAGED!', last ? 'الطور الأخير!' : 'طور الغضب!', 90);
          bus.emit('sfx', 'phase2');
          bus.emit('bossPhase2', e);
          spawnParticles(e.x, e.y, last ? '#ff1744' : '#ff5252', last ? 34 : 28, last ? 6 : 5.5, 6);
          if (e.type === 'goblin_king' && last) {
            // يرمي الدراق بعيداً ويهاجم أسرع
            e.shieldGone = true;
            spawnParticles(e.x + 30, e.y, '#b0bec5', 16, 5, 5);
          }
          if (e.script) { e.script = null; e.atkCd = 20; } // القطع عند تغيّر الطور
        }
      }

      if (e.hp <= 0) {
        onEnemyDeath(e);
      }
    }

    function onEnemyDeath(e) {
      const room = currentRoom();
      state.kills++;
      // Kill combo: chain kills within 6s → bonus coins
      state.combo++;
      state.comboTimer = 180;
      if (state.combo >= 5 && state.combo % 5 === 0) {
        const bonus = Math.ceil(state.combo / 5);
        state.runCoins += bonus;
        spawnText(e.x, e.y - 30, 'COMBO ×' + state.combo + ' +' + bonus + '◈', '#ff9f43', 1.15);
        bus.emit('sfx', 'coin');
      }
      bus.emit('enemyKilled', e);
      spawnParticles(e.x, e.y, e.color, e.isBoss ? 36 : 12, e.isBoss ? 5.8 : 3.8, e.isBoss ? 6 : 4);
      // نفخة دخان رمادية عند الاختفاء
      for (let i = 0; i < (e.isBoss ? 14 : 6); i++) {
        const sp = particlePool.acquire();
        sp.x = e.x + rng.range(-e.r, e.r); sp.y = e.y + rng.range(-e.r, e.r);
        sp.vx = rng.range(-1.2, 1.2); sp.vy = rng.range(-1.6, -0.3);
        sp.life = 22 + rng.int(0, 10); sp.maxLife = sp.life; sp.size = e.isBoss ? 9 : 6;
        sp.color = '#b8c2cc';
      }
      state.fxAnims.push({ kind: 'explosion', x: clamp(e.x, 0, (currentRoom() || { w: 9999 }).w), y: clamp(e.y, 0, (currentRoom() || { h: 9999 }).h), life: 12, maxLife: 12, size: e.isBoss ? 108 : 48 });
      addShake(e.isBoss ? 14 : 3.5, e.isBoss ? 24 : 5);
      state.hitPause = Math.max(state.hitPause, e.isBoss ? 6 : 2);
      bus.emit('sfx', 'death');

      // Drop coins / energy / hearts that magnet toward the player
      const coinCount = e.isBoss ? 14 : Math.max(1, Math.min(4, Math.ceil(e.coins / 2)));
      for (let i = 0; i < coinCount; i++) {
        state.orbs.push({ kind: 'coin', x: e.x + rng.range(-18, 18), y: e.y + rng.range(-18, 18), val: e.isBoss ? 4 : 2, life: 600 });
      }
      if (rng.chance(0.55) || e.isBoss) {
        state.orbs.push({ kind: 'energy', x: e.x + rng.range(-14, 14), y: e.y + rng.range(-14, 14), val: e.isBoss ? 40 : 10, life: 600 });
      }
      if ((rng.chance(0.14) || e.isBoss) && state.mode !== 'onelife') {
        state.orbs.push({ kind: 'heart', x: e.x + rng.range(-12, 12), y: e.y + rng.range(-12, 12), val: e.isBoss ? 3 : 1, life: 600 });
      }
      // Death animation: sprite tips over and fades
      state.dying.push({ type: e.sprite || e.type, x: e.x, y: e.y, timer: 14, dur: 14 });
      // Thieves drop what they stole — double
      if (e.stolen > 0) {
        const back = Math.min(6, Math.ceil((e.stolen * 2) / 2));
        for (let i = 0; i < back; i++) {
          state.orbs.push({ kind: 'coin', x: e.x + rng.range(-14, 14), y: e.y + rng.range(-14, 14), val: Math.ceil((e.stolen * 2) / back), life: 600 });
        }
        spawnText(e.x, e.y - 22, '+' + (e.stolen * 2) + ' ◈', '#ffd54f', 1.2);
      }
      // Gem orbs (premium currency earned from gameplay): elites and bosses
      if (e.isElite) {
        state.orbs.push({ kind: 'gem', x: e.x + rng.range(-10, 10), y: e.y + rng.range(-10, 10), val: 2, life: 600 });
      }
      if (e.isBoss) {
        state.orbs.push({ kind: 'gem', x: e.x + rng.range(-14, 14), y: e.y + rng.range(-14, 14), val: 10, life: 600 });
      }

      // Slime-type enemies split on death
      if (e.split && !e.isMini && room) {
        for (let i = 0; i < 2; i++) {
          const mini = {
            id: Math.random().toString(36).slice(2),
            type: 'mossling', sprite: 'slime', isBoss: false, isMini: true,
            x: e.x + (i === 0 ? -16 : 16), y: e.y, vx: 0, vy: 0, r: 9,
            hp: 7, maxHp: 7, shield: 0, dmg: 1, speed: 1.45, color: e.color,
            ai: 'rusher', split: false, atkCd: 40, hurtFlash: 0,
            slow: 0, freeze: 0, dot: 0, dotTick: 0, coins: 1, anim: 0
          };
          room.enemies.push(mini);
        }
      }

      if (e.isBoss && room) {
        if (state.player) state.player.celebrateTimer = 60;
        bus.emit('roomState', { locked: room.locked, cleared: room.cleared, portalActive: room.portalActive });
        if (room.secretBossActive) {
          room.secretBossActive = false;
          room.locked = false;
          room.cleared = true;
          state.runGems += 25;
          spawnText(room.w / 2, room.h / 2 - 40, '+25 ◆ SECRET!', '#42f5ff', 1.3);
        }
        state.bossKills.push(e.type);
        // الغنيمة: صندوق الزعيم + سلاح نادر + جواهر بجانب البوابة (وسط الغرفة الخالي)
        const pp = portalPosOf(room);
        const cp = clearSpot(room, pp.x, pp.y + TILE * 2.2);
        room.chests.push({ x: cp.x, y: cp.y, tier: 'boss', opened: false, weaponId: randomWeaponByTier('gold').id });
        for (let i = 0; i < 6; i++) {
          state.orbs.push({ kind: 'gem', x: pp.x + rng.range(-30, 30), y: pp.y + rng.range(-30, 30), val: 2, life: 900 });
        }
        room.portalActive = true;
        room.locked = false;
        room.cleared = true;
        const nonCursed = Data.BUFFS.filter((b) => !b.cursed && state.buffs.indexOf(b.id) < 0);
        const pickPool = nonCursed.length >= 3 ? nonCursed : Data.BUFFS.filter((b) => !b.cursed);
        const choices = rng.shuffle(pickPool).slice(0, 3);
        // 25% chance one offer slot is a cursed trade
        if (rng.chance(0.25)) {
          choices[rng.int(0, 2)] = Data.CURSED_BUFFS[rng.int(0, Data.CURSED_BUFFS.length - 1)];
        }
        state.buffChoices = choices;
        bus.emit('buffOffer', state.buffChoices);
        bus.emit('bossDefeated', e);
      }
    }

    /* ---------------- Weapon fire ---------------- */

    function fireWeapon(p, w) {
      const rar = Data.RARITIES[w.rarity] || Data.RARITIES.common;
      const dmgBase = w.damage * rar.dmgMul * p.dmgMul * (p.rageTimer > 0 ? 2.0 : 1.0);
      const critChance = Math.min(BAL.critCapTotal || 0.45, p.crit + (w.crit || 0) + rar.critBonus + (hasBuff("crit_10") ? 0.1 : 0));
      const rateMul = (p.rageTimer > 0 ? 0.66 : 1.0) * (hasBuff('fire_15') ? 0.85 : 1.0);

      if (w.energy > 0 && p.energy < w.energy) {
        p.fireCd = 10;
        spawnText(p.x, p.y - 18, 'NO ENERGY', '#42c8ff', 0.85);
        return;
      }
      p.energy = Math.max(0, p.energy - (w.energy || 0));
      p.fireCd = Math.max(3, Math.round(w.rate * 30 * rateMul));

      if (w.category === 'melee') {
        bus.emit('sfx', 'swing');
        const ang = p.aim;
        const arc = w.arc || 1.6;
        const range = w.range || 54;
        const room = currentRoom();
        p.swingTimer = 9;
        p.swingDir = (p.swingDir || 1) * -1;
        state.slashes.push({ x: p.x, y: p.y, ang: ang, arc: arc, range: range, color: (p.cosmetics && p.cosmetics.weaponColor) || rar.color, life: 9, maxLife: 9 });
        if (w.dashStrike) {
          p.vx += Math.cos(ang) * 7;
          p.vy += Math.sin(ang) * 7;
        }
        // Melee deflects enemy bullets (signature Soul Knight mechanic).
        // Reflect shields turn them into player bullets fired back at the enemy.
        bulletPool.forEach((b, idx) => {
          if (b.owner === 'enemy' && dist(p.x, p.y, b.x, b.y) < range + 8) {
            if (w.reflect) {
              let tgt = null, tD = Infinity;
              if (room) room.enemies.forEach((e) => {
                const d = dist(b.x, b.y, e.x, e.y);
                if (d < tD) { tD = d; tgt = e; }
              });
              const ang = tgt ? Math.atan2(tgt.y - b.y, tgt.x - b.x) : (b.vx > 0 ? Math.PI : 0);
              b.owner = 'player';
              b.vx = Math.cos(ang) * 7.5;
              b.vy = Math.sin(ang) * 7.5;
              b.dmg = Math.max(4, Math.round(b.dmg + 3));
              b.color = '#ffe082';
              b.crit = true;
              spawnParticles(b.x, b.y, '#ffe082', 6, 3, 3);
              bus.emit('sfx', 'crit');
            } else {
              spawnParticles(b.x, b.y, '#ffffff', 4, 2.5, 3);
              bulletPool.releaseAt(idx);
            }
          }
        });
        if (room) {
          for (let i = room.enemies.length - 1; i >= 0; i--) {
            const e = room.enemies[i];
            const d = dist(p.x, p.y, e.x, e.y);
            if (d <= range + e.r) {
              let diff = Math.atan2(e.y - p.y, e.x - p.x) - ang;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              if (arc >= 6.0 || Math.abs(diff) <= arc / 2 + 0.3) {
                const crit = Math.random() < critChance;
                const ka = Math.atan2(e.y - p.y, e.x - p.x);
                damageEnemy(e, dmgBase, crit, Math.cos(ka) * (w.knockback || 8), Math.sin(ka) * (w.knockback || 8), { slow: w.slow, lifesteal: !!w.lifesteal });
              }
            }
          }
        }
        return;
      }

      if (w.pellets >= 5) bus.emit('sfx', 'shotgun');
      else if (w.laser) bus.emit('sfx', 'laser');
      else if (w.category === 'magic') bus.emit('sfx', 'magic');
      else bus.emit('sfx', 'shoot');

      if (w.summon && state.turrets.length < 3) {
        state.turrets.push({ x: p.x + Math.cos(p.aim) * 28, y: p.y + Math.sin(p.aim) * 28, life: 280, atkCd: 15, color: '#ce93d8' });
        spawnParticles(p.x + Math.cos(p.aim) * 28, p.y + Math.sin(p.aim) * 28, '#ce93d8', 12, 3, 4);
        return;
      }

      const pellets = w.pellets || 1;
      const spread = w.spread || 0.04;
      for (let i = 0; i < pellets; i++) {
        const b = bulletPool.acquire();
        const offset = pellets > 1 ? ((i / (pellets - 1)) - 0.5) * spread : (Math.random() - 0.5) * spread;
        const a = p.aim + offset;
        const spd = w.speed || 9;
        b.x = p.x + Math.cos(a) * 18;
        b.y = p.y + Math.sin(a) * 18;
        b.vx = Math.cos(a) * spd;
        b.vy = Math.sin(a) * spd;
        b.dmg = dmgBase;
        b.r = w.explosive ? 7 : 5;
        b.life = w.laser ? 32 : 70;
        b.maxLife = b.life;
        b.owner = 'player';
        b.color = (p.cosmetics && p.cosmetics.weaponColor) || w.color || rar.color;
        b.crit = Math.random() < critChance;
        b.pierce = !!w.pierce || hasBuff('pierce');
        b.explosive = w.explosive || 0;
        b.slow = w.slow || 0;
        b.freeze = w.freezeChance || 0;
        b.dot = w.dot || 0;
        b.chain = w.chain || 0;
        b.pull = w.pull || 0;
        b.arrow = !!w.arrow;
        b.laser = !!w.laser;
        b.lifesteal = !!w.lifesteal;
        b.returning = !!w.returning;
        b.sticky = !!w.sticky;
        b.fuse = w.sticky ? 42 : 0;
      }
      p.recoil = Math.min(10, w.pellets >= 5 || w.explosive ? 9 : 5);
      state.fxAnims.push({
        kind: 'muzzle',
        x: p.x + Math.cos(p.aim) * 26,
        y: p.y + Math.sin(p.aim) * 26 + 2,
        life: 6, maxLife: 6, size: w.pellets >= 5 ? 34 : 24
      });
      spawnParticles(p.x + Math.cos(p.aim) * 22, p.y + Math.sin(p.aim) * 22, '#fff59d', 3, 2.2, 4);
      addShake(w.pellets >= 5 || w.explosive ? 3.5 : 1.0, 3);
    }

    /* ---------------- Hero skills ---------------- */

    function useSkill(p) {
      if (p.skillCd > 0) return;
      const h = Data.getHero(p.heroId);
      const cdMul = (state.skillMods && state.skillMods.skillCdMul) || 1;
      p.skillCd = Math.max(30, Math.round(h.skillCd * 30 * cdMul));
      p.skillMaxCd = p.skillCd;
      bus.emit('sfx', 'skill');

      const room = currentRoom();
      if (h.skillId === 'shield_bash') {
        p.shieldBash = true;
        p.armor = Math.min(p.maxArmor, p.armor + 2);
        spawnParticles(p.x, p.y, '#4da6ff', 18, 4.5, 5);
        showBanner('SHIELD!', '', 28);
        if (room) {
          room.enemies.forEach((e) => {
            if (dist(p.x, p.y, e.x, e.y) < 120) {
              const a = Math.atan2(e.y - p.y, e.x - p.x);
              damageEnemy(e, 14 * p.dmgMul, false, Math.cos(a) * 14, Math.sin(a) * 14);
            }
          });
        }
      } else if (h.skillId === 'shadow_dash') {
        p.invuln = 22;
        p.dashTimer = 10;
        p.dashDx = Math.cos(p.aim) * 11;
        p.dashDy = Math.sin(p.aim) * 11;
        spawnParticles(p.x, p.y, '#7986cb', 16, 4, 4);
      } else if (h.skillId === 'arcane_nova') {
        addShake(7, 10);
        spawnParticles(p.x, p.y, '#c06eff', 28, 6, 5);
        state.slashes.push({ x: p.x, y: p.y, ang: 0, arc: Math.PI * 2, range: 145, color: '#c06eff', life: 14, maxLife: 14 });
        if (room) {
          for (let i = room.enemies.length - 1; i >= 0; i--) {
            const e = room.enemies[i];
            if (dist(p.x, p.y, e.x, e.y) <= 145 + e.r) {
              damageEnemy(e, 26 * p.dmgMul, Math.random() < 0.25, 0, 0, { freeze: 0.4 });
            }
          }
        }
      } else if (h.skillId === 'blade_storm') {
        p.bladeStormTimer = 55;
        p.invuln = Math.max(p.invuln, 35);
        spawnParticles(p.x, p.y, '#ff3d5a', 20, 5, 4);
      } else if (h.skillId === 'arrow_rain') {
        const tx = p.x + Math.cos(p.aim) * 140;
        const ty = p.y + Math.sin(p.aim) * 140;
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          const b = bulletPool.acquire();
          b.x = tx + Math.cos(ang) * 26;
          b.y = ty + Math.sin(ang) * 26;
          b.vx = Math.cos(ang) * 9.5;
          b.vy = Math.sin(ang) * 9.5;
          b.dmg = 12 * p.dmgMul;
          b.r = 5; b.life = 35; b.maxLife = 35;
          b.owner = 'player'; b.color = '#7ef08a'; b.crit = true; b.pierce = true; b.arrow = true;
        }
        spawnParticles(tx, ty, '#7ef08a', 22, 4.5, 4);
      } else if (h.skillId === 'holy_light') {
        p.hp = Math.min(p.maxHp, p.hp + 2);
        p.armor = Math.min(p.maxArmor, p.armor + 2);
        spawnText(p.x, p.y - 20, '+2 ❤', '#ff5252', 1.2);
        spawnParticles(p.x, p.y, '#ffe66d', 26, 4.5, 5);
        state.slashes.push({ x: p.x, y: p.y, ang: 0, arc: Math.PI * 2, range: 135, color: '#ffe66d', life: 16, maxLife: 16 });
        if (room) {
          for (let i = room.enemies.length - 1; i >= 0; i--) {
            const e = room.enemies[i];
            if (dist(p.x, p.y, e.x, e.y) <= 135 + e.r) {
              damageEnemy(e, 18 * p.dmgMul, false, 0, 0);
            }
          }
        }
      } else if (h.skillId === 'rage') {
        p.rageTimer = 150;
        spawnParticles(p.x, p.y, '#ff3d00', 24, 5, 5);
        spawnText(p.x, p.y - 22, 'RAGE x2!', '#ff7043', 1.3);
      } else if (h.skillId === 'turret') {
        const tMul = (state.skillMods && state.skillMods.skillDmgMul) || 1;
        state.turrets.push({ x: p.x + Math.cos(p.aim) * 32, y: p.y + Math.sin(p.aim) * 32, life: 420, atkCd: 10, color: '#f5b83d', dmg: 7 * tMul });
        spawnParticles(p.x + Math.cos(p.aim) * 32, p.y + Math.sin(p.aim) * 32, '#f5b83d', 16, 3.5, 4);
      } else if (h.skillId === 'sniper_volley') {
        const dmgMul = (state.skillMods && state.skillMods.skillDmgMul) || 1;
        for (let i = -2; i <= 2; i++) {
          const b = bulletPool.acquire();
          const a = p.aim + i * 0.12;
          b.x = p.x + Math.cos(a) * 16; b.y = p.y + Math.sin(a) * 16;
          b.vx = Math.cos(a) * 15; b.vy = Math.sin(a) * 15;
          b.dmg = 16 * dmgMul; b.r = 4; b.life = 60; b.maxLife = 60;
          b.owner = 'player'; b.color = '#d8f0a0'; b.crit = true; b.pierce = true; b.laser = true;
        }
        addShake(4, 6);
        spawnParticles(p.x + Math.cos(p.aim) * 20, p.y + Math.sin(p.aim) * 20, '#d8f0a0', 10, 3, 4);
      } else if (h.skillId === 'raise_skeletons') {
        const dmgMul = (state.skillMods && state.skillMods.skillDmgMul) || 1;
        for (let i = 0; i < 2; i++) {
          state.minions.push({
            x: p.x + (i === 0 ? -34 : 34), y: p.y + 12, life: 640, atkCd: 20,
            dmg: 6 * dmgMul, color: '#ce93d8'
          });
        }
        spawnParticles(p.x, p.y + 14, '#ce93d8', 20, 4, 4);
        bus.emit('sfx', 'summon');
      } else if (h.skillId === 'time_field') {
        state.timeField = 150;
        state.slowMo = 8;
        spawnParticles(p.x, p.y, '#42f5ff', 30, 5, 5);
        showBanner('TIME FIELD!', 'حقل الزمن!', 60);
        bus.emit('sfx', 'skill');
      } else if (h.skillId === 'vanish') {
        p.vanishTimer = 105;
        p.invuln = Math.max(p.invuln, 40);
        spawnParticles(p.x, p.y, '#ce93d8', 24, 4.5, 4);
        showBanner('VANISH!', 'اختفاء!', 50);
        bus.emit('sfx', 'dash');
      }
    }

    /* ---------------- Enemies ---------------- */

    function enemyShoot(e, ang, spd, dmg, color, opts) {
      opts = opts || {};
      const b = bulletPool.acquire();
      b.x = e.x;
      b.y = e.y;
      b.vx = Math.cos(ang) * spd;
      b.vy = Math.sin(ang) * spd;
      b.dmg = dmg;
      b.r = opts.r !== undefined ? opts.r : (e.isBoss ? 7 : 5);
      b.life = opts.life || 130;
      b.maxLife = b.life;
      b.owner = 'enemy';
      b.color = color || e.bulletColor || '#ff5252';
    }

    function explodeBomber(e, room) {
      const blast = e.blast || 80;
      spawnParticles(e.x, e.y, '#ff9100', 26, 5.5, 6);
      state.fxAnims.push({ kind: 'explosion', x: e.x, y: e.y, life: 12, maxLife: 12, size: Math.min(150, blast * 1.3) });
      addShake(8, 12);
      bus.emit('sfx', 'explosion');
      const p = state.player;
      if (p && dist(e.x, e.y, p.x, p.y) < blast + p.r) damagePlayer(e.dmg);
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const o = room.enemies[i];
        if (o !== e && !o.isBoss && dist(e.x, e.y, o.x, o.y) < blast) {
          damageEnemy(o, 24, false);
        }
      }
      onEnemyDeath(e);
      e.hp = 0;
    }

    /* انفجار لمرة واحدة عند نقطة تحذير (قنبلة/صخرة ساقطة/وتد عظمي) */
    function detonateHazard(h) {
      spawnParticles(h.x, h.y, h.color || '#ff9100', 18, 5, 5);
      state.fxAnims.push({ kind: 'explosion', x: h.x, y: h.y, life: 12, maxLife: 12, size: Math.min(140, (h.r || 40) * 1.8) });
      addShake(5, 8);
      bus.emit('sfx', 'explosion');
      const pl = state.player;
      if (pl && dist(h.x, h.y, pl.x, pl.y) < (h.r || 40) + pl.r * 0.5) damagePlayer(h.dmg || 2);
    }

    /* تلقيم شبحي لأعداء الغرفة: تباعد بحيث لا يتكدس عدوان فوق بعضهما */
    function separateEnemies(room) {
      const list = room.enemies;
      // دفعة ضد التعلّق: عدو لم يتحرك لثانية وهو غير متوقف عمداً يُدفع نحو أقرب بلاطة خالية
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.isBoss || e.netControlled) continue;
        const idleOnPurpose = e.telegraph > 0 || e.stunT > 0 || e.slashT > 0 || e.glint > 0 || e.freeze > 0 ||
          (e.ai === 'kiter' || e.ai === 'shaman' || e.ai === 'lobber' || e.ai === 'summoner' || e.ai === 'healer');
        if (e.moving || idleOnPurpose) { e.stuckT = 0; continue; }
        e.stuckT = (e.stuckT || 0) + 1;
        if (e.stuckT >= 30) {
          e.stuckT = 0;
          const target = pickFloor(room, e.x, e.y, 160);
          const a = Math.atan2(target.y - e.y, target.x - e.x);
          e.vx += Math.cos(a) * 3.5; e.vy += Math.sin(a) * 3.5;
        }
      }
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j];
          const dx = b.x - a.x, dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          const min = a.r + b.r - 2;
          if (d > 0.01 && d < min) {
            const push = (min - d) / 2;
            const nx = dx / d, ny = dy / d;
            if (!a.isBoss) { a.x -= nx * push; a.y -= ny * push; }
            if (!b.isBoss) { b.x += nx * push; b.y += ny * push; }
          }
        }
      }
    }

    /* ---------------- مشغّل أنماط الزعماء (Zelda/Soul Knight style telegraphs) ----------------
       كل هجوم = سلسلة خطوات { tele, dur, every, onStart, onAct, onTick, onEnd }:
       tele = إطارات تحذير أرضي أحمر قبل التنفيذ · dur = مدة التنفيذ · recover بعدها.
       القاعدة: لا هجوم ثقيل بدون تحذير واضح (≥ 30 إطاراً) ونافذة استرداد (≥ 30 إطاراً). */
    function bossStart(e, steps, recover) {
      e.script = { steps: steps, idx: 0, t: 0, phase: 'tele' };
      e.recover = recover;
    }
    function bossRunScript(e, p, room) {
      const s = e.script;
      if (!s) return false;
      const step = s.steps[s.idx];
      if (!step) { e.script = null; e.atkCd = e.recover || 36; return false; }
      s.t++;
      if (s.phase === 'tele') {
        if (s.t === 1 && step.onStart) step.onStart(e, p, room);
        if (s.t >= (step.tele || 0)) {
          s.phase = 'act'; s.t = 0;
          if (step.onAct) step.onAct(e, p, room);
        }
      } else {
        if (step.onTick && s.t % (step.every || 1) === 0) step.onTick(e, p, room);
        if (s.t >= (step.dur || 0)) {
          if (step.onEnd) step.onEnd(e, p, room);
          s.phase = 'tele'; s.t = 0; s.idx++;
        }
      }
      return true;
    }
    /* دائرة تحذير أرضية حمراء: drop = تنفجر مرة واحدة عند انتهاء العد · silent = علامة فقط (الهجوم يُنفَّذ من الزعيم) */
    function warnCircle(x, y, r, ticks, opts) {
      opts = opts || {};
      state.hazards.push({ x: x, y: y, r: r, timer: ticks, life: ticks + 1, color: opts.color || '#ff3d5a', drop: !opts.silent, silent: !!opts.silent, dmg: opts.dmg || 2 });
    }
    function bossMove(e, room, tx, ty, spd) {
      const a = Math.atan2(ty - e.y, tx - e.x);
      e.x += Math.cos(a) * spd; e.y += Math.sin(a) * spd;
      e.x = clamp(e.x, 82, room.w - 82); e.y = clamp(e.y, 82, room.h - 82);
      collideObstacles(room, e);
    }
    function bossStepSpawn(e, type, room, n, spread) {
      const alive = room.enemies.length;
      for (let i = 0; i < n && alive + i < 9; i++) {
        const ang = (i / n) * Math.PI * 2;
        const mp = validSpawnPos(room, e.x + Math.cos(ang) * (spread || 70), e.y + Math.sin(ang) * (spread || 70));
        spawnEnemyEntity(type, mp.x, mp.y, room, { weak: true });
      }
      spawnParticles(e.x, e.y, '#ce93d8', 16, 4, 4);
      bus.emit('sfx', 'summon');
    }

    /* ============ الزعيم 1: ملك الغوبلن (Goblin King / Forest Ogre) ============
       الطور 1 (100–65%): دورة فأس + قفزة ارتطام بموجة صخرية + استدعاء غوبلن
       الطور 2 (65–30%):  صخور ساقطة + إعصار شظايا 360° + اندفاع مزدوج
       الطور 3 (<30%):    يرمي الدرع · 3 ارتطامات متتالية + شظايا دوارة · ثم إنهاك 1.5 ثانية (ضرر مضاعف) */
    function bossGoblinKing(e, p, room) {
      const p2 = e.phase >= 2, p3 = e.phase >= 3;
      const fast = p3 ? 0.6 : p2 ? 0.8 : 1;
      if (e.stagger > 0) { e.stagger--; e.x = clamp(e.x, 82, room.w - 82); e.y = clamp(e.y, 82, room.h - 82); return; }
      if (e.airT > 0) e.airT--;
      if (e.spinT > 0) e.spinT--;
      if (bossRunScript(e, p, room)) { e.x = clamp(e.x, 82, room.w - 82); e.y = clamp(e.y, 82, room.h - 82); return; }

      e.atkCd--;
      // اقتراب بطيء أثناء الانتظار
      if (dist(e.x, e.y, p.x, p.y) > 150 && p.vanishTimer <= 0) bossMove(e, room, p.x, p.y, e.speed * (p3 ? 1.25 : p2 ? 1.1 : 0.9));
      if (e.atkCd > 0) return;

      const toP = Math.atan2(p.y - e.y, p.x - e.x);
      const pat = e.patternIdx % (p3 ? 2 : p2 ? 6 : 3);
      e.patternIdx++;
      const jumpSlam = function (count) {
        const steps = [];
        for (let i = 0; i < count; i++) {
          steps.push({ tele: p3 ? 30 : 40, onStart: function (b, pl) {
            b.jumpTarget = { x: clamp(pl.x, 120, room.w - 120), y: clamp(pl.y, 110, room.h - 110) };
            b.airT = p3 ? 30 : 40;
            warnCircle(b.jumpTarget.x, b.jumpTarget.y, 84, p3 ? 30 : 40, { silent: true });
          }, onAct: function (b) {
            b.x = b.jumpTarget.x; b.y = b.jumpTarget.y; b.airT = 0;
            state.rings.push({ x: b.x, y: b.y, r: 20, maxR: 170, speed: 4.2, dmg: 2, color: '#ff9100' });
            spawnParticles(b.x, b.y, '#c9b38c', 22, 5.5, 5);
            addShake(9, 14);
            bus.emit('sfx', 'explosion');
          } });
        }
        return steps;
      };
      if (!p2) {
        if (pat === 0) {
          // دورة الفأس: دائرة تحذير حول الزعيم ثم دوران كامل
          bossStart(e, [
            { tele: 34, onStart: function (b) { warnCircle(b.x, b.y, 124, 34, { silent: true }); } },
            { dur: 24, every: 6, onAct: function (b) { b.spinT = 24; bus.emit('sfx', 'swing'); },
              onTick: function (b, pl) {
                state.slashes.push({ x: b.x, y: b.y, ang: b.anim * 2, arc: Math.PI * 2, range: 118, color: '#ff5252', life: 6, maxLife: 6 });
                if (dist(b.x, b.y, pl.x, pl.y) < 126 && pl.dashTimer <= 0) damagePlayer(b.dmg);
              } }
          ], 38);
        } else if (pat === 1) {
          bossStart(e, jumpSlam(1), 42);
        } else {
          bossStart(e, [{ tele: 30, onStart: function (b) { spawnParticles(b.x, b.y, '#ffd54f', 10, 3, 4); },
            onAct: function (b, pl, rm) { bossStepSpawn(b, 'goblin_scout', rm, p2 ? 3 : 2, 80); } }], 34);
        }
      } else if (!p3) {
        if (pat === 0) {
          // صخور ساقطة من السقف
          bossStart(e, [
            { tele: 1, onAct: function (b, pl) {
              for (let i = 0; i < 4; i++) {
                const rx = clamp(pl.x + rng.range(-150, 150), 110, room.w - 110);
                const ry = clamp(pl.y + rng.range(-110, 110), 100, room.h - 100);
                warnCircle(rx, ry, 44, 40 + i * 8, { dmg: 2 });
              }
              bus.emit('sfx', 'boss_roar');
            } },
            { dur: 50 }
          ], 32);
        } else if (pat === 1) {
          // إعصار: حلقتان من الشظايا المتوهجة
          bossStart(e, [
            { tele: 30, onStart: function (b) { warnCircle(b.x, b.y, 110, 30, { silent: true }); } },
            { dur: 40, every: 20, onTick: function (b) {
              const n = 14;
              const off = b.anim * 0.7;
              for (let i = 0; i < n; i++) enemyShoot(b, (i / n) * Math.PI * 2 + off, 4.6, 1, '#ffea00', { r: 6, life: 110 });
              bus.emit('sfx', 'swing');
            } }
          ], 36);
        } else if (pat === 2) {
          // اندفاع مزدوج متتالٍ
          bossStart(e, [0, 1].map(function (k) {
            return { tele: 26, onStart: function (b, pl) { b.chargeAng = Math.atan2(pl.y - b.y, pl.x - b.x); spawnParticles(b.x, b.y, '#ff3d5a', 10, 3, 4); } };
          }).reduce(function (acc, teleStep, k) {
            acc.push(teleStep);
            acc.push({ dur: 18, onAct: function (b) { b.chargeDx = Math.cos(b.chargeAng) * 10; b.chargeDy = Math.sin(b.chargeAng) * 10; bus.emit('sfx', 'dash'); },
              onTick: function (b, pl) { bossMove(b, room, b.x + b.chargeDx, b.y + b.chargeDy, 10); if (dist(b.x, b.y, pl.x, pl.y) < b.r + pl.r) damagePlayer(b.dmg); } });
            return acc;
          }, []), 40);
        } else {
          bossStart(e, jumpSlam(1), 40);
        }
      } else {
        if (pat === 0) {
          // 3 ارتطامات متتالية ثم شظايا دوارة ثم إنهاك
          bossStart(e, jumpSlam(3).concat([
            { tele: 12, onStart: function (b) { spawnParticles(b.x, b.y, '#ffea00', 12, 3, 4); } },
            { dur: 36, every: 12, onTick: function (b) {
              const off = b.anim * 1.3;
              for (let i = 0; i < 10; i++) enemyShoot(b, (i / 10) * Math.PI * 2 + off, 5.2, 1, '#ffea00', { r: 6, life: 100 });
              bus.emit('sfx', 'swing');
            } },
            { dur: 1, onAct: function (b) { b.stagger = 45; spawnText(b.x, b.y - 60, 'EXHAUSTED!', '#7ef08a', 1.2); } }
          ]), 10);
        } else {
          bossStart(e, jumpSlam(2), 36);
        }
      }
      e.atkCd = Math.round((e.recover || 36) * fast);
    }

    /* ============ الزعيم 2: حارس السرداب (Crypt Guardian / Giant Skeleton Knight) ============
       الطور 1 (100–60%): كومبو 3 ضربات (هلال طاقة) + مروحة 5 أرواح
       الطور 2 (60–25%):  أعمدة عظمية تقلّص الساحة + 12 كرة حلزونية + انبثاق من الظل وتد عظمي
       الطور 3 (<25%):    رأس منفصل دوّار بحلقة نار + ضربات محمومة · ثم نافذة عقاب 1.5 ثانية */
    function bossCryptGuardian(e, p, room) {
      const p2 = e.phase >= 2, p3 = e.phase >= 3;
      const fast = p3 ? 0.62 : p2 ? 0.8 : 1;
      if (e.stagger > 0) { e.stagger--; return; }
      if (e.hidden > 0) e.hidden--;
      if (bossRunScript(e, p, room)) { e.x = clamp(e.x, 82, room.w - 82); e.y = clamp(e.y, 82, room.h - 82); return; }
      e.atkCd--;
      if (e.hidden <= 0 && dist(e.x, e.y, p.x, p.y) > 160 && p.vanishTimer <= 0) bossMove(e, room, p.x, p.y, e.speed * (p3 ? 1.2 : p2 ? 1.05 : 0.85));
      if (e.atkCd > 0) return;
      const pat = e.patternIdx % (p3 ? 2 : p2 ? 5 : 2);
      e.patternIdx++;
      const crescent = function (side) {
        return { tele: 14, onStart: function (b, pl) { b.slashSide = side; b.slashAng = Math.atan2(pl.y - b.y, pl.x - b.x); },
          onAct: function (b) {
            const ang = b.slashAng + (side === 'left' ? -0.35 : side === 'right' ? 0.35 : 0);
            enemyShoot(b, ang, 6.4, 1, '#42f5ff', { r: 10, life: 60 });
            state.slashes.push({ x: b.x, y: b.y, ang: ang, arc: 1.4, range: 120, color: '#42f5ff', life: 10, maxLife: 10 });
            bus.emit('sfx', 'swing');
          } };
      };
      if (!p2) {
        if (pat === 0) {
          bossStart(e, [crescent('left'), crescent('right'), crescent('vertical')], 38);
        } else {
          bossStart(e, [{ tele: 30, onStart: function (b) { spawnParticles(b.x, b.y, '#ce93d8', 10, 3, 4); },
            onAct: function (b, pl) {
              const ang = Math.atan2(pl.y - b.y, pl.x - b.x);
              for (let i = -2; i <= 2; i++) enemyShoot(b, ang + i * 0.22, 4.2, 1, '#ce93d8', { r: 6, life: 120 });
              bus.emit('sfx', 'shoot');
            } }], 32);
        }
      } else if (!p3) {
        if (pat === 0) {
          // أعمدة عظمية حول الساحة (تقلّص مساحة الحركة مؤقتاً)
          bossStart(e, [{ tele: 1, onAct: function (b) {
            const cx = room.w / 2, cy = room.h / 2, rad = Math.min(room.w, room.h) * 0.36;
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2 + 0.3;
              warnCircle(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, 34, 36, { color: '#e0f7ff', dmg: 2 });
            }
            bus.emit('sfx', 'boss_roar');
          } }, { dur: 40 }], 30);
        } else if (pat === 1) {
          // 12 كرة في حلزون
          bossStart(e, [{ tele: 26, onStart: function (b) { b.spiralAng = rng.range(0, Math.PI * 2); } },
            { dur: 36, every: 3, onTick: function (b) { b.spiralAng += 0.52; enemyShoot(b, b.spiralAng, 4.0, 1, '#ce93d8', { r: 6, life: 130 }); } }], 32);
        } else if (pat === 2) {
          // يغوص في الظل وينبثق تحت اللاعب مع وتد عظمي
          bossStart(e, [
            { tele: 1, onAct: function (b) { b.hidden = 32; spawnParticles(b.x, b.y, '#1a1030', 18, 4, 5); bus.emit('sfx', 'dash'); } },
            { dur: 32 },
            { tele: 36, onStart: function (b, pl) { b.emergeAt = { x: clamp(pl.x, 110, room.w - 110), y: clamp(pl.y, 100, room.h - 100) }; warnCircle(b.emergeAt.x, b.emergeAt.y, 68, 36, { silent: true, color: '#ce93d8' }); } },
            { dur: 1, onAct: function (b) {
              b.hidden = 0; b.x = b.emergeAt.x; b.y = b.emergeAt.y;
              state.rings.push({ x: b.x, y: b.y, r: 10, maxR: 70, speed: 3, dmg: 2, color: '#e0f7ff' });
              spawnParticles(b.x, b.y, '#e0f7ff', 20, 5, 5);
              addShake(8, 12);
              bus.emit('sfx', 'explosion');
            } }
          ], 46);
        } else {
          bossStart(e, [crescent('left'), crescent('right')], 32);
        }
      } else {
        if (pat === 0) {
          // الرأس المنفصل يدور حول الجسد بحلقة نار ثم يهبط → نافذة عقاب
          bossStart(e, [
            { tele: 20, onStart: function (b) { spawnParticles(b.x, b.y - 50, '#ff9100', 14, 4, 4); } },
            { dur: 90, onAct: function (b) { b.headSpin = 90; bus.emit('sfx', 'boss_roar'); },
              onTick: function (b, pl) {
                const a = b.anim * 0.22;
                const hx = b.x + Math.cos(a) * 96, hy = b.y + Math.sin(a) * 96;
                if (dist(hx, hy, pl.x, pl.y) < 30 + pl.r && pl.dashTimer <= 0) damagePlayer(b.dmg);
              } },
            { dur: 1, onAct: function (b) { b.headSpin = 0; b.stagger = 45; spawnText(b.x, b.y - 60, 'OPENING!', '#7ef08a', 1.2); } }
          ], 10);
        } else {
          const steps = [];
          for (let i = 0; i < 5; i++) steps.push(crescent(i % 2 ? 'right' : 'left'));
          bossStart(e, steps, 42);
        }
      }
      e.atkCd = Math.round((e.recover || 36) * fast);
    }

    /* ============ ليفياثان الخندق (Trench Leviathan) — زعيم الأعماق: ثعبان بحري فيروزي
       الطور 1: حلقة فقاعات بطيئة + تيار سفلي يشدّ اللاعب · الطور 2: 3 ضربات مجاس + حلزون فقاعات
       الطور 3: دوّامة سحب ثم نافذة إنهاك ============ */
    function bossTrenchLeviathan(e, p, room) {
      const p2 = e.phase >= 2, p3 = e.phase >= 3;
      const fast = p3 ? 0.62 : p2 ? 0.8 : 1;
      if (e.stagger > 0) { e.stagger--; return; }
      if (bossRunScript(e, p, room)) { e.x = clamp(e.x, 82, room.w - 82); e.y = clamp(e.y, 82, room.h - 82); return; }
      e.atkCd--;
      if (dist(e.x, e.y, p.x, p.y) > 170 && p.vanishTimer <= 0) bossMove(e, room, p.x, p.y, e.speed * (p3 ? 1.25 : 0.95));
      if (e.atkCd > 0) return;
      const pat = e.patternIdx % (p3 ? 2 : p2 ? 4 : 2);
      e.patternIdx++;
      const slam = function (count) {
        const steps = [];
        for (let i = 0; i < count; i++) {
          steps.push({ tele: 34, onStart: function (b, pl) { b.slamAt = { x: clamp(pl.x, 110, room.w - 110), y: clamp(pl.y, 100, room.h - 100) }; warnCircle(b.slamAt.x, b.slamAt.y, 70, 34, { silent: true, color: '#26c6da' }); } },
            { dur: 1, onAct: function (b) {
              state.rings.push({ x: b.slamAt.x, y: b.slamAt.y, r: 12, maxR: 120, speed: 4.5, dmg: 2, color: '#26c6da' });
              spawnParticles(b.slamAt.x, b.slamAt.y, '#80deea', 16, 5, 5);
              addShake(7, 10); bus.emit('sfx', 'explosion');
            } });
        }
        return steps;
      };
      if (!p2) {
        if (pat === 0) {
          bossStart(e, [{ tele: 30, onStart: function (b) { spawnParticles(b.x, b.y, '#80deea', 10, 3, 4); } },
            { dur: 1, onAct: function (b) {
              for (let i = 0; i < 12; i++) enemyShoot(b, (i / 12) * Math.PI * 2, 2.8, 1, '#80deea', { r: 7, life: 170 });
              bus.emit('sfx', 'shoot');
            } }], 34);
        } else {
          // تيار سفلي: سحب اللاعب نحو الزعيم مع تحذير واسع
          bossStart(e, [{ tele: 36, onStart: function (b) { warnCircle(b.x, b.y, 170, 36, { silent: true, color: '#26c6da' }); } },
            { dur: 34, onTick: function (b, pl) {
              const a = Math.atan2(b.y - pl.y, b.x - pl.x);
              pl.vx += Math.cos(a) * 0.9; pl.vy += Math.sin(a) * 0.9;
              if (dist(b.x, b.y, pl.x, pl.y) < b.r + pl.r + 10 && pl.dashTimer <= 0) damagePlayer(b.dmg);
            } }], 40);
        }
      } else if (!p3) {
        if (pat === 0 || pat === 2) bossStart(e, slam(3), 38);
        else if (pat === 1) {
          bossStart(e, [{ tele: 26, onStart: function (b) { b.spiralAng = rng.range(0, Math.PI * 2); } },
            { dur: 42, every: 3, onTick: function (b) { b.spiralAng += 0.45; enemyShoot(b, b.spiralAng, 3.6, 1, '#4fc3f7', { r: 6, life: 140 }); } }], 34);
        } else {
          bossStart(e, [{ tele: 1, onAct: function (b, pl, rm) { bossStepSpawn(b, 'bubble_fish', rm, 2, 80); } }], 30);
        }
      } else {
        if (pat === 0) {
          // دوّامة: سحب مستمر + حلقتان ثم إنهاك
          bossStart(e, [{ tele: 26, onStart: function (b) { warnCircle(b.x, b.y, 200, 26, { silent: true, color: '#26c6da' }); } },
            { dur: 60, every: 20, onTick: function (b, pl) {
              const a = Math.atan2(b.y - pl.y, b.x - pl.x);
              pl.vx += Math.cos(a) * 1.1; pl.vy += Math.sin(a) * 1.1;
              for (let i = 0; i < 14; i++) enemyShoot(b, (i / 14) * Math.PI * 2 + b.anim, 3.2, 1, '#80deea', { r: 6, life: 120 });
            } },
            { dur: 1, onAct: function (b) { b.stagger = 45; spawnText(b.x, b.y - 60, 'OPENING!', '#7ef08a', 1.2); } }], 10);
        } else {
          bossStart(e, slam(2), 36);
        }
      }
      e.atkCd = Math.round((e.recover || 36) * fast);
    }

    /* ============ سيّد الكثبان (Dune Sovereign) — زعيم الصحراء: فرعون رملي ذهبي
       الطور 1: عاصفة رملية (مروحة 3×5) + ضربة زلزال بحلقة وصخور · الطور 2: استدعاء سراب + اندفاعة دفن
       الطور 3: وهج شمسي (3 حلقات) ثم نافذة إنهاك ============ */
    function bossDuneSovereign(e, p, room) {
      const p2 = e.phase >= 2, p3 = e.phase >= 3;
      const fast = p3 ? 0.62 : p2 ? 0.8 : 1;
      if (e.stagger > 0) { e.stagger--; return; }
      if (bossRunScript(e, p, room)) { e.x = clamp(e.x, 82, room.w - 82); e.y = clamp(e.y, 82, room.h - 82); return; }
      e.atkCd--;
      if (dist(e.x, e.y, p.x, p.y) > 160 && p.vanishTimer <= 0) bossMove(e, room, p.x, p.y, e.speed * (p3 ? 1.2 : 0.95));
      if (e.atkCd > 0) return;
      const pat = e.patternIdx % (p3 ? 2 : p2 ? 4 : 2);
      e.patternIdx++;
      if (!p2) {
        if (pat === 0) {
          bossStart(e, [{ tele: 28, onStart: function (b) { spawnParticles(b.x, b.y, '#ffe082', 12, 3, 4); } },
            { dur: 40, every: 8, onTick: function (b, pl) {
              const ang = Math.atan2(pl.y - b.y, pl.x - b.x);
              for (let i = -1; i <= 1; i++) enemyShoot(b, ang + i * 0.25, 4.4, 1, '#ffe082', { r: 6, life: 110 });
              bus.emit('sfx', 'swing');
            } }], 34);
        } else {
          bossStart(e, [{ tele: 34, onStart: function (b) { warnCircle(b.x, b.y, 150, 34, { silent: true, color: '#ffb300' }); } },
            { dur: 1, onAct: function (b, pl) {
              state.rings.push({ x: b.x, y: b.y, r: 20, maxR: 160, speed: 4.2, dmg: 2, color: '#ffb300' });
              for (let i = 0; i < 3; i++) warnCircle(clamp(pl.x + rng.range(-140, 140), 110, room.w - 110), clamp(pl.y + rng.range(-100, 100), 100, room.h - 100), 40, 36 + i * 8, { dmg: 2 });
              addShake(8, 12); bus.emit('sfx', 'explosion');
            } }], 38);
        }
      } else if (!p3) {
        if (pat === 0) {
          bossStart(e, [{ tele: 30, onStart: function (b) { spawnParticles(b.x, b.y, '#ffd54f', 10, 3, 4); },
            onAct: function (b, pl, rm) { bossStepSpawn(b, 'sand_stalker', rm, 2, 90); } }], 32);
        } else if (pat === 1) {
          // دفن: تحذير تحت اللاعب ثم اندفاعة سريعة نحوه بحلقة
          bossStart(e, [{ tele: 30, onStart: function (b, pl) { b.dashAng = Math.atan2(pl.y - b.y, pl.x - b.x); } },
            { dur: 16, onAct: function (b) { b.chargeDx = Math.cos(b.dashAng) * 11; b.chargeDy = Math.sin(b.dashAng) * 11; bus.emit('sfx', 'dash'); },
              onTick: function (b, pl) { bossMove(b, room, b.x + b.chargeDx, b.y + b.chargeDy, 11); if (dist(b.x, b.y, pl.x, pl.y) < b.r + pl.r) damagePlayer(b.dmg); } },
            { dur: 1, onAct: function (b) { state.rings.push({ x: b.x, y: b.y, r: 14, maxR: 110, speed: 4.6, dmg: 2, color: '#ffb300' }); addShake(7, 10); } }], 40);
        } else if (pat === 2) {
          bossStart(e, [{ tele: 26, onStart: function (b) { b.spiralAng = rng.range(0, Math.PI * 2); } },
            { dur: 36, every: 4, onTick: function (b) { b.spiralAng += 0.6; enemyShoot(b, b.spiralAng, 4.0, 1, '#ffe082', { r: 6, life: 120 }); } }], 32);
        } else {
          bossStart(e, [{ tele: 34, onStart: function (b) { warnCircle(b.x, b.y, 150, 34, { silent: true, color: '#ffb300' }); } },
            { dur: 1, onAct: function (b) { state.rings.push({ x: b.x, y: b.y, r: 20, maxR: 160, speed: 4.2, dmg: 2, color: '#ffb300' }); addShake(8, 12); } }], 36);
        }
      } else {
        if (pat === 0) {
          bossStart(e, [{ tele: 24, onStart: function (b) { spawnParticles(b.x, b.y, '#fff59d', 16, 4, 4); } },
            { dur: 36, every: 12, onTick: function (b) {
              const off = b.anim * 1.1;
              for (let i = 0; i < 16; i++) enemyShoot(b, (i / 16) * Math.PI * 2 + off, 5.0, 1, '#ffe600', { r: 6, life: 100 });
              bus.emit('sfx', 'swing');
            } },
            { dur: 1, onAct: function (b) { b.stagger = 45; spawnText(b.x, b.y - 60, 'OPENING!', '#7ef08a', 1.2); } }], 10);
        } else {
          bossStart(e, [{ tele: 30, onStart: function (b, pl) { b.dashAng = Math.atan2(pl.y - b.y, pl.x - b.x); } },
            { dur: 16, onAct: function (b) { b.chargeDx = Math.cos(b.dashAng) * 12; b.chargeDy = Math.sin(b.dashAng) * 12; bus.emit('sfx', 'dash'); },
              onTick: function (b, pl) { bossMove(b, room, b.x + b.chargeDx, b.y + b.chargeDy, 12); if (dist(b.x, b.y, pl.x, pl.y) < b.r + pl.r) damagePlayer(b.dmg); } },
            { dur: 1, onAct: function (b) { state.rings.push({ x: b.x, y: b.y, r: 14, maxR: 120, speed: 4.6, dmg: 2, color: '#ffb300' }); } }], 36);
        }
      }
      e.atkCd = Math.round((e.recover || 36) * fast);
    }

    /* ============ السيّد الشبح (Phantom Sovereign) — زعيم القصر المسكون: ملك أشباح بنفسجي
       الطور 1: رميات أرواح + وميبات ظل · الطور 2: حلقات شبحية + استدعاء أرواح · الطور 3: عاصفة أرواح ثم إنهاك ============ */
    function bossPhantomSovereign(e, p, room) {
      const p2 = e.phase >= 2, p3 = e.phase >= 3;
      const fast = p3 ? 0.62 : p2 ? 0.8 : 1;
      if (e.stagger > 0) { e.stagger--; return; }
      if (bossRunScript(e, p, room)) { e.x = clamp(e.x, 82, room.w - 82); e.y = clamp(e.y, 82, room.h - 82); return; }
      e.atkCd--;
      if (dist(e.x, e.y, p.x, p.y) > 170 && p.vanishTimer <= 0) bossMove(e, room, p.x, p.y, e.speed * (p3 ? 1.25 : 0.95));
      if (e.atkCd > 0) return;
      const pat = e.patternIdx % (p3 ? 2 : p2 ? 4 : 2);
      e.patternIdx++;
      const blink = function (b, pl) {
        // وميبة ظل: يختفي ويظهر خلف اللاعب مع 6 أرواح
        spawnParticles(b.x, b.y, '#ce93d8', 16, 4, 4);
        const a = Math.atan2(pl.y - b.y, pl.x - b.x) + Math.PI;
        b.x = clamp(pl.x + Math.cos(a) * 120, 110, room.w - 110);
        b.y = clamp(pl.y + Math.sin(a) * 120, 100, room.h - 100);
        spawnParticles(b.x, b.y, '#ce93d8', 16, 4, 4);
        for (let i = 0; i < 6; i++) enemyShoot(b, (i / 6) * Math.PI * 2, 4.0, 1, '#ce93d8', { r: 6, life: 110 });
        bus.emit('sfx', 'dash');
      };
      if (!p2) {
        if (pat === 0) {
          bossStart(e, [{ tele: 28, onAct: function (b, pl) {
            const ang = Math.atan2(pl.y - b.y, pl.x - b.x);
            for (let i = -2; i <= 2; i++) enemyShoot(b, ang + i * 0.2, 4.4, 1, '#e040fb', { r: 6, life: 120 });
            bus.emit('sfx', 'shoot');
          } }], 32);
        } else {
          bossStart(e, [{ tele: 22, onAct: blink }], 34);
        }
      } else if (!p3) {
        if (pat === 0 || pat === 2) {
          bossStart(e, [{ tele: 30, onAct: function (b) {
            for (let i = 0; i < 16; i++) enemyShoot(b, (i / 16) * Math.PI * 2 + b.anim, 3.8, 1, '#ce93d8', { r: 6, life: 130 });
            bus.emit('sfx', 'swing');
          } }], 32);
        } else if (pat === 1) {
          bossStart(e, [{ tele: 26, onAct: blink }], 30);
        } else {
          bossStart(e, [{ tele: 30, onAct: function (b, pl, rm) { bossStepSpawn(b, 'ghost_wisp', rm, 2, 80); } }], 30);
        }
      } else {
        if (pat === 0) {
          bossStart(e, [{ tele: 24, onStart: function (b) { spawnParticles(b.x, b.y, '#e040fb', 14, 4, 4); } },
            { dur: 36, every: 12, onTick: function (b) {
              const off = b.anim * 1.2;
              for (let i = 0; i < 14; i++) enemyShoot(b, (i / 14) * Math.PI * 2 + off, 5.0, 1, '#e040fb', { r: 6, life: 100 });
            } },
            { dur: 1, onAct: function (b) { b.stagger = 45; spawnText(b.x, b.y - 60, 'OPENING!', '#7ef08a', 1.2); } }], 10);
        } else {
          bossStart(e, [{ tele: 20, onAct: blink }], 28);
        }
      }
      e.atkCd = Math.round((e.recover || 36) * fast);
    }

    function updateBossAI(e, p, room) {
      if (e.intro > 0) { e.intro--; return; } // زئير الافتتاح: لا هجوم قبل انتهائه
      if (e.type === 'goblin_king') return bossGoblinKing(e, p, room);
      if (e.type === 'crypt_guardian') return bossCryptGuardian(e, p, room);
      if (e.type === 'trench_leviathan') return bossTrenchLeviathan(e, p, room);
      if (e.type === 'dune_sovereign') return bossDuneSovereign(e, p, room);
      if (e.type === 'phantom_sovereign') return bossPhantomSovereign(e, p, room);
      if (e.chargeTimer > 0) {
        e.x = clamp(e.x + e.chargeDx, 82, room.w - 82);
        e.y = clamp(e.y + e.chargeDy, 82, room.h - 82);
        e.chargeTimer--;
        if (dist(e.x, e.y, p.x, p.y) < e.r + p.r) damagePlayer(2);
        return;
      }

      e.atkCd--;
      if (e.atkCd <= 0) {
        const p2 = e.phase >= 2;
        const p3 = e.phase >= 3;
        const pat = e.patternIdx % 3;
        e.patternIdx++;
        const toP = Math.atan2(p.y - e.y, p.x - e.x);
        const RW = room.w, RH = room.h;

        if (e.type === 'forest_warden') {
          if (pat === 0) {
            const n = p2 ? 16 : 10;
            for (let i = 0; i < n; i++) enemyShoot(e, (i / n) * Math.PI * 2 + e.anim * 0.4, p2 ? 4.3 : 3.5, 1, '#a8ff60');
            e.atkCd = p2 ? 48 : 72;
          } else if (pat === 1) {
            if (room.enemies.length < (p2 ? 6 : 4)) {
              spawnEnemyEntity('mossling', e.x + rng.range(-65, 65), e.y + rng.range(-45, 45), room, { weak: true });
            }
            for (let i = -2; i <= 2; i++) enemyShoot(e, toP + i * 0.2, 4.4, 1, '#5be36b');
            e.atkCd = p2 ? 56 : 80;
          } else {
            const count = p2 ? 3 : 1;
            for (let i = 0; i < count; i++) {
              const fp = pickFloor(room, p.x, p.y, 80); state.hazards.push({ x: fp.x, y: fp.y, r: p2 ? 46 : 38, timer: 36, life: 105, color: '#5be36b' });
            }
            addShake(5, 8);
            e.atkCd = p2 ? 52 : 76;
          }
        } else if (e.type === 'frozen_colossus') {
          if (pat === 0) {
            const spread = p2 ? 9 : 5;
            for (let i = 0; i < spread; i++) enemyShoot(e, toP + (i - Math.floor(spread / 2)) * 0.16, p2 ? 5.6 : 4.6, 1, '#6ee7ff');
            e.atkCd = p2 ? 42 : 66;
          } else if (pat === 1) {
            e.chargeDx = Math.cos(toP) * (p2 ? 8.2 : 6.4);
            e.chargeDy = Math.sin(toP) * (p2 ? 8.2 : 6.4);
            e.chargeTimer = 20;
            addShake(6, 10);
            e.atkCd = p2 ? 55 : 80;
          } else {
            if (p2) p.slowTimer = Math.max(p.slowTimer, 70);
            for (let i = 0; i < (p2 ? 4 : 2); i++) {
              state.hazards.push({ x: rng.range(120, RW - 120), y: rng.range(100, RH - 100), r: 40, timer: 38, life: 100, color: '#6ee7ff' });
            }
            if (p2 && room.enemies.length < 5) spawnEnemyEntity('mossling', e.x + 55, e.y, room, { weak: true });
            e.atkCd = p2 ? 54 : 78;
          }
        } else if (e.type === 'demon_lord') {
          if (pat === 0) {
            const n = p3 ? 20 : p2 ? 16 : 10;
            for (let i = 0; i < n; i++) enemyShoot(e, (i / n) * Math.PI * 2, p2 ? 4.8 : 3.9, 1, '#ff7043');
            e.atkCd = p2 ? 44 : 68;
          } else if (pat === 1) {
            spawnParticles(e.x, e.y, '#ff3d00', 18, 4.5, 4);
            e.x = rng.range(130, RW - 130);
            e.y = rng.range(110, RH - 110);
            const nt = Math.atan2(p.y - e.y, p.x - e.x);
            for (let i = -3; i <= 3; i++) enemyShoot(e, nt + i * 0.22, 4.7, 1, '#ffea00');
            e.atkCd = p2 ? 46 : 70;
          } else {
            for (let i = 0; i < (p2 ? 4 : 2); i++) {
              state.hazards.push({ x: p.x + rng.range(-80, 80), y: p.y + rng.range(-60, 60), r: 42, timer: 30, life: 120, color: '#ff3d00' });
            }
            if (p2 && room.enemies.length < 5) spawnEnemyEntity('cinder_imp', e.x - 55, e.y, room, { weak: true });
            e.atkCd = p2 ? 54 : 78;
          }
        } else if (e.type === 'armored_king') {
          if (pat === 0) {
            state.slashes.push({ x: e.x, y: e.y, ang: toP, arc: 2.2, range: 96, color: '#ffd54f', life: 12, maxLife: 12 });
            for (let i = -2; i <= 2; i++) enemyShoot(e, toP + i * 0.2, 5.2, 1, '#ffd54f');
            e.atkCd = p2 ? 42 : 64;
          } else if (pat === 1) {
            e.chargeDx = Math.cos(toP) * (p2 ? 8.8 : 7.0);
            e.chargeDy = Math.sin(toP) * (p2 ? 8.8 : 7.0);
            e.chargeTimer = 18;
            addShake(7, 10);
            e.atkCd = p2 ? 50 : 74;
          } else {
            const n = p2 ? 18 : 12;
            for (let i = 0; i < n; i++) enemyShoot(e, (i / n) * Math.PI * 2 + e.anim, 4.4, 1, '#e6f0ff');
            if (p2 && room.enemies.length < 5) spawnEnemyEntity('iron_squire', e.x + 60, e.y, room, { weak: true });
            state.hazards.push({ x: p.x, y: p.y, r: 44, timer: 34, life: 95, color: '#ffd54f' });
            e.atkCd = p2 ? 50 : 72;
          }
        } else if (e.type === 'mirror_lord') {
          // Mirror boss: copies the player's weapon behavior
          if (pat === 0) {
            // Mirror volley: mimics the player's active weapon pellet count & color
            const pw = Data.getWeapon(p.weapons[p.activeSlot]);
            const pellets = Math.min(5, pw.pellets || 1);
            const col = pw.color || '#5ce1ff';
            for (let i = 0; i < pellets; i++) {
              enemyShoot(e, toP + (i - (pellets - 1) / 2) * 0.18, p2 ? 5.2 : 4.4, 1, col);
            }
            e.atkCd = p2 ? 40 : 62;
          } else if (pat === 1) {
            // Mirror step: teleport to the player's mirrored position
            spawnParticles(e.x, e.y, '#5ce1ff', 16, 4, 4);
            e.x = clamp(p.x + (p.x - e.x) * 0.6, 110, room.w - 110);
            e.y = clamp(p.y + (p.y - e.y) * 0.6, 90, room.h - 90);
            for (let i = 0; i < 8; i++) enemyShoot(e, (i / 8) * Math.PI * 2, 4.2, 1, '#5ce1ff');
            spawnParticles(e.x, e.y, '#5ce1ff', 16, 4, 4);
            e.atkCd = p2 ? 46 : 70;
          } else {
            // Reflected slash ring
            state.slashes.push({ x: e.x, y: e.y, ang: toP, arc: 2.4, range: 90, color: '#5ce1ff', life: 12, maxLife: 12 });
            const tMul = p3 ? 1.5 : 1;
            for (let i = -1; i <= 1; i++) enemyShoot(e, toP + i * 0.3, 5.4 * tMul, 1, '#e0f7ff');
            e.atkCd = p2 ? 44 : 66;
          }
        } else if (e.type === 'secret_watcher') {
          // Secret boss: gaze beams + sweeping blinks
          if (pat === 0) {
            // Gaze beam: fast aimed triplet
            for (let i = -1; i <= 1; i++) enemyShoot(e, toP + i * 0.08, p2 ? 7 : 6, 1, p2 ? '#ff3d5a' : '#42f5ff');
            e.atkCd = p2 ? 34 : 52;
          } else if (pat === 1) {
            // Blink around the player + point-blank ring
            spawnParticles(e.x, e.y, '#42f5ff', 18, 4.5, 4);
            const ang = rng.range(0, Math.PI * 2);
            e.x = clamp(p.x + Math.cos(ang) * 130, 110, room.w - 110);
            e.y = clamp(p.y + Math.sin(ang) * 130, 90, room.h - 90);
            const n = p2 ? 12 : 8;
            for (let i = 0; i < n; i++) enemyShoot(e, (i / n) * Math.PI * 2 + rng.range(0, 0.3), 4.6, 1, '#42f5ff');
            e.atkCd = p2 ? 42 : 62;
          } else {
            // Lid slam: AoE hazards
            for (let i = 0; i < (p2 ? 3 : 2); i++) {
              state.hazards.push({ x: p.x + rng.range(-70, 70), y: p.y + rng.range(-50, 50), r: 44, timer: 30, life: 100, color: '#42f5ff' });
            }
            addShake(6, 10);
            e.atkCd = p2 ? 48 : 70;
          }
        } else {
          // ancient_dragon — bonus final boss
          if (pat === 0) {
            const count = p2 ? 11 : 7;
            for (let i = 0; i < count; i++) {
              enemyShoot(e, toP + (i - Math.floor(count / 2)) * 0.14, p2 ? 5.8 : 4.8, 1, '#ff6d00');
            }
            e.atkCd = p2 ? 36 : 58;
          } else if (pat === 1) {
            const n = p2 ? 18 : 12;
            for (let i = 0; i < n; i++) enemyShoot(e, (i / n) * Math.PI * 2 + e.anim * 0.5, 4.6, 1, '#ff1744');
            if (dist(e.x, e.y, p.x, p.y) < 160) {
              const pa = Math.atan2(p.y - e.y, p.x - e.x);
              p.vx += Math.cos(pa) * 9; p.vy += Math.sin(pa) * 9;
            }
            e.atkCd = p2 ? 44 : 66;
          } else {
            for (let i = 0; i < (p2 ? 5 : 3); i++) {
              state.hazards.push({ x: rng.range(110, RW - 110), y: rng.range(95, RH - 95), r: 46, timer: 28, life: 110, color: '#ff1744' });
            }
            if (p2 && room.enemies.length < 6) spawnEnemyEntity('cinder_imp', e.x + rng.range(-60, 60), e.y + rng.range(-40, 40), room, { weak: true });
            addShake(8, 12);
            e.atkCd = p2 ? 46 : 70;
          }
        }
      }

      const a = Math.atan2(p.y - e.y, p.x - e.x);
      const spd = e.speed * (e.phase >= 2 ? 1.35 : 0.92) * (e.phase >= 3 ? 1.3 : 1);
      if (dist(e.x, e.y, p.x, p.y) > 115 && p.vanishTimer <= 0) {
        e.x += Math.cos(a) * spd;
        e.y += Math.sin(a) * spd;
      }
      e.x = clamp(e.x, 82, room.w - 82);
      e.y = clamp(e.y, 82, room.h - 82);
    }

    function updateEnemy(e, p, room) {
      const prevX = e.x, prevY = e.y;
      e.anim += 0.14;
      if (e.hurtFlash > 0) e.hurtFlash--;
      if (e.dotTick > 0) {
        e.dotTick--;
        if (e.dotTick % 30 === 0) damageEnemy(e, e.dot, false);
        if (e.hp <= 0) return;
      }
      if (e.netControlled) {
        // أعداء يحكم بها المضيف عبر الشبكة: الموضع والصحة من اللقطة — يبقى ضرر التلامس
        e.anim += 0.14;
        if (e.hurtFlash > 0) e.hurtFlash--;
        if (e.ai !== 'bomber' && dist(e.x, e.y, p.x, p.y) < e.r + p.r) {
          damagePlayer(e.dmg);
        }
        return;
      }
      if (e.freeze > 0) { e.freeze--; return; }
      let slowMul = e.slow > 0 ? 0.5 : 1.0;
      if (e.slow > 0) e.slow--;
      if (state.timeField > 0) slowMul *= 0.4;
      if (room.curse) slowMul *= 1.25;
      if (p.vanishTimer > 0) {
        e.x += Math.cos(e.anim * 1.7) * e.speed * 0.5;
        e.y += Math.sin(e.anim * 1.3) * e.speed * 0.5;
        e.x = clamp(e.x, TILE + e.r, room.w - TILE - e.r);
        e.y = clamp(e.y, TILE + e.r, room.h - TILE - e.r);
        return;
      }

      e.x += e.vx;
      e.y += e.vy;
      e.vx *= 0.8;
      e.vy *= 0.8;

      if (e.isBoss) {
        updateBossAI(e, p, room);
        collideObstacles(room, e);
        return;
      }

      let tx = p.x, ty = p.y;
      if (state.mode === 'towerdef' && state.crystal && state.crystal.hp > 0) {
        tx = state.crystal.x;
        ty = state.crystal.y;
      }
      const d = dist(e.x, e.y, tx, ty);
      const a = Math.atan2(ty - e.y, tx - e.x);

      if (e.ai === 'bomber') {
        // Rushes the player, fuses up close, then explodes
        if (e.fuseTimer > 0) {
          e.fuseTimer--;
          e.x += (Math.random() - 0.5) * 2;
          e.y += (Math.random() - 0.5) * 2;
          if (e.fuseTimer <= 0) { explodeBomber(e, room); return; }
        } else {
          e.x += Math.cos(a) * e.speed * slowMul;
          e.y += Math.sin(a) * e.speed * slowMul;
          if (d < 76 + e.r) {
            e.fuseTimer = 34;
            bus.emit('sfx', 'fuse');
          }
        }
      } else if (e.ai === 'summoner') {
        // Keeps its distance and summons minions
        if (e.telegraph > 0) {
          e.telegraph--;
          if (e.telegraph === 0 && room.enemies.length < 9) {
            const minionId = e.minion || 'mossling';
            for (let i = 0; i < 2; i++) {
              spawnEnemyEntity(minionId, e.x + rng.range(-46, 46), e.y + rng.range(-40, 40), room, { weak: true });
            }
            spawnParticles(e.x, e.y, '#ce93d8', 16, 4, 4);
            bus.emit('sfx', 'summon');
          }
        } else {
          if (d < 150) { e.x -= Math.cos(a) * e.speed * slowMul; e.y -= Math.sin(a) * e.speed * slowMul; }
          else if (d > 250) { e.x += Math.cos(a) * e.speed * slowMul; e.y += Math.sin(a) * e.speed * slowMul; }
          e.atkCd--;
          if (e.atkCd <= 0 && d < 320) {
            e.telegraph = 32;
            e.atkCd = 135;
          }
        }
      } else if (e.ai === 'charger') {
        if (e.chargeTimer > 0) {
          e.x += e.chargeDx * slowMul;
          e.y += e.chargeDy * slowMul;
          e.chargeTimer--;
        } else if (e.telegraph > 0) {
          e.telegraph--;
          if (e.telegraph === 0) {
            e.chargeDx = Math.cos(a) * 6.8;
            e.chargeDy = Math.sin(a) * 6.8;
            e.chargeTimer = 22;
          }
        } else {
          e.x += Math.cos(a) * e.speed * slowMul;
          e.y += Math.sin(a) * e.speed * slowMul;
          e.atkCd--;
          if (e.atkCd <= 0 && d < 260) {
            e.telegraph = 30;
            e.atkCd = 110;
          }
        }
      } else if (e.ai === 'shooter') {
        if (d > 190) { e.x += Math.cos(a) * e.speed * slowMul; e.y += Math.sin(a) * e.speed * slowMul; }
        else if (d < 120) { e.x -= Math.cos(a) * e.speed * 0.7 * slowMul; e.y -= Math.sin(a) * e.speed * 0.7 * slowMul; }
        e.atkCd--;
        if (e.atkCd <= 0) {
          // Later stages: 2-shot spread that must be dodged
          if (e.burst) {
            enemyShoot(e, a - 0.1, 3.7, 1, e.bulletColor);
            enemyShoot(e, a + 0.1, 3.7, 1, e.bulletColor);
          } else {
            enemyShoot(e, a, 3.9, 1, e.bulletColor);
          }
          e.atkCd = 78;
          if (e.teleport && Math.random() < 0.35) {
            spawnParticles(e.x, e.y, '#e040fb', 10, 3, 3);
            e.x = rng.range(90, room.w - 90);
            e.y = rng.range(90, room.h - 90);
          }
        }
      } else if (e.ai === 'healer') {
        if (d < 140) { e.x -= Math.cos(a) * e.speed * slowMul; e.y -= Math.sin(a) * e.speed * slowMul; }
        else if (d > 260) { e.x += Math.cos(a) * e.speed * slowMul; e.y += Math.sin(a) * e.speed * slowMul; }
        e.atkCd--;
        if (e.telegraph > 0) {
          e.telegraph--;
          if (e.telegraph === 0) {
            let target = null, missing = 0;
            for (const o of room.enemies) {
              if (o === e || o.hp <= 0 || o.hp >= o.maxHp) continue;
              const miss = o.maxHp - o.hp;
              if (miss > missing && dist(e.x, e.y, o.x, o.y) < 150) { missing = miss; target = o; }
            }
            if (target) {
              const amount = Math.min(e.healAmount || 4, missing);
              target.hp = Math.min(target.maxHp, target.hp + amount);
              spawnText(target.x, target.y - 20, '+' + amount, '#7ef08a', 1.0);
              spawnParticles(target.x, target.y, '#7ef08a', 10, 3, 3);
              bus.emit('sfx', 'heal');
            }
            e.atkCd = 130;
          }
        } else if (e.atkCd <= 0) {
          e.telegraph = 30;
        }
      } else if (e.ai === 'shielder') {
        e.x += Math.cos(a) * e.speed * slowMul;
        e.y += Math.sin(a) * e.speed * slowMul;
        e.facingAngle = a;
      } else if (e.ai === 'thief') {
        if (e.fleeTimer > 0) {
          e.fleeTimer--;
          e.x -= Math.cos(a) * e.speed * slowMul;
          e.y -= Math.sin(a) * e.speed * slowMul;
          if (e.fleeTimer <= 0) { e.hp = 0; e.despawned = true; return; }
        } else {
          e.x += Math.cos(a) * e.speed * slowMul;
          e.y += Math.sin(a) * e.speed * slowMul;
          if (d < e.r + p.r + 4 && state.runCoins > 0) {
            const steal = Math.min(10 + (e.isElite ? 10 : 0), state.runCoins);
            state.runCoins -= steal;
            e.stolen = steal;
            e.fleeTimer = 420;
            spawnText(p.x, p.y - 26, '-' + steal + ' ◈!', '#ffd54f', 1.2);
            bus.emit('sfx', 'hurt');
          }
        }
      } else if (e.ai === 'slasher') {
        /* الغوبلن الكشّاف: يقترب → يتوقف ويهزّ هراوته (تحذير) → ضربة قوس قصيرة → استرداد */
        const cdMul = e.cdMul || 1;
        if (e.slashT > 0) {
          e.slashT--;
          if (e.slashT === 16) {
            state.slashes.push({ x: e.x, y: e.y, ang: e.slashAng, arc: 1.7, range: e.r + 38, color: '#ffe082', life: 8, maxLife: 8 });
            bus.emit('sfx', 'swing');
            const da = Math.atan2(p.y - e.y, p.x - e.x) - e.slashAng;
            const diff = Math.atan2(Math.sin(da), Math.cos(da));
            if (dist(e.x, e.y, p.x, p.y) < e.r + 40 && Math.abs(diff) < 1.0) damagePlayer(e.dmg);
          }
        } else {
          if (d > e.r + 34) { e.x += Math.cos(a) * e.speed * slowMul; e.y += Math.sin(a) * e.speed * slowMul; }
          e.atkCd--;
          if (e.atkCd <= 0 && d < e.r + 60) {
            e.slashT = 36; e.slashAng = a; e.telegraph = 20;
            e.atkCd = Math.round(92 * cdMul);
          }
        }
      } else if (e.ai === 'kiter') {
        /* رامي الهيكل العظمي: يحافظ على المسافة، بريق سهم (تحذير) ثم سهم سريع، يتراجع عند الاقتراب */
        const cdMul = e.cdMul || 1;
        if (e.glint > 0) {
          e.glint--;
          if (e.glint === 0) {
            const ang = Math.atan2(p.y - e.y, p.x - e.x);
            enemyShoot(e, ang, 7.4, e.dmg, e.bulletColor, { r: 4, life: 90 });
            if (e.burst) { enemyShoot(e, ang - 0.14, 7.4, e.dmg, e.bulletColor, { r: 4, life: 90 }); enemyShoot(e, ang + 0.14, 7.4, e.dmg, e.bulletColor, { r: 4, life: 90 }); }
            bus.emit('sfx', 'shoot');
            e.atkCd = Math.round(88 * cdMul);
          }
        } else {
          if (d < 150) { e.x -= Math.cos(a) * e.speed * 1.15 * slowMul; e.y -= Math.sin(a) * e.speed * 1.15 * slowMul; }
          else if (d > 270) { e.x += Math.cos(a) * e.speed * slowMul; e.y += Math.sin(a) * e.speed * slowMul; }
          else { e.x += Math.cos(a + Math.PI / 2) * e.speed * 0.45 * slowMul * (e.id.length % 2 ? 1 : -1); e.y += Math.sin(a + Math.PI / 2) * e.speed * 0.45 * slowMul * (e.id.length % 2 ? 1 : -1); }
          e.atkCd--;
          if (e.atkCd <= 0 && d < 360 && hasLineOfSight(room, e.x, e.y, p.x, p.y)) {
            e.glint = 26; e.telegraph = 26;
          }
        }
      } else if (e.ai === 'boar') {
        /* الخنزير البري: يحفر الأرض (خط أحمر على الأرض نحو الهدف) ثم ينطلق بخط مستقيم حتى يرتطم بجدار */
        const cdMul = e.cdMul || 1;
        if (e.chargeTimer > 0) {
          const px0 = e.x, py0 = e.y;
          e.x += e.chargeDx * slowMul; e.y += e.chargeDy * slowMul;
          collideObstacles(room, e);
          e.chargeTimer--;
          const blocked = Math.hypot(e.x - px0, e.y - py0) < Math.hypot(e.chargeDx, e.chargeDy) * 0.45;
          if (blocked || e.chargeTimer <= 0) {
            e.chargeTimer = 0; e.stunT = 40;
            addShake(5, 8);
            spawnParticles(e.x, e.y, '#c9b38c', 10, 4, 4);
            bus.emit('sfx', 'hit');
          }
          if (dist(e.x, e.y, p.x, p.y) < e.r + p.r) damagePlayer(e.dmg);
        } else if (e.telegraph > 0) {
          e.telegraph--;
          if (e.telegraph === 0) {
            e.chargeDx = Math.cos(e.boarAng) * 9.6; e.chargeDy = Math.sin(e.boarAng) * 9.6;
            e.chargeTimer = 70;
            bus.emit('sfx', 'dash');
          }
        } else if (e.stunT > 0) {
          e.stunT--;
        } else {
          // يتحرك ببطء نحو الهدف حتى مسافة مناسبة ثم يحفر الأرض استعداداً للانطلاق
          if (d > 150) { e.x += Math.cos(a) * e.speed * slowMul; e.y += Math.sin(a) * e.speed * slowMul; }
          e.atkCd--;
          if (e.atkCd <= 0 && d < 340 && d > 40 && hasLineOfSight(room, e.x, e.y, p.x, p.y)) {
            e.telegraph = 38; e.boarAng = a;
            e.atkCd = Math.round(140 * cdMul);
          }
        }
      } else if (e.ai === 'shaman') {
        /* شامان الغابة: كرات طاقة بطيئة + استدعاء 2 غوبلن صغير + درع أوراق مؤقت */
        const cdMul = e.cdMul || 1;
        if (e.leafT > 0) {
          e.leafT--;
          if (e.leafT === 0 && e.leafShield) { e.leafShield = false; e.shield = 0; spawnParticles(e.x, e.y, '#7ef08a', 12, 3, 4); }
        }
        if (d < 160) { e.x -= Math.cos(a) * e.speed * slowMul; e.y -= Math.sin(a) * e.speed * slowMul; }
        else if (d > 270) { e.x += Math.cos(a) * e.speed * slowMul; e.y += Math.sin(a) * e.speed * slowMul; }
        e.atkCd--;
        if (e.telegraph > 0) {
          e.telegraph--;
          if (e.telegraph === 0) {
            const pat = e.patternIdx % 3;
            e.patternIdx++;
            if (pat === 0) {
              for (let i = -1; i <= 1; i++) enemyShoot(e, a + i * 0.32, 2.6, e.dmg, e.bulletColor, { r: 7, life: 200 });
              bus.emit('sfx', 'shoot');
            } else if (pat === 1) {
              if (room.enemies.length < 8) {
                for (let i = 0; i < 2; i++) {
                  const mp = validSpawnPos(room, e.x + (i === 0 ? -46 : 46), e.y + 20);
                  spawnEnemyEntity(e.minion || 'forest_imp', mp.x, mp.y, room, { weak: true });
                }
                spawnParticles(e.x, e.y, '#ce93d8', 16, 4, 4);
                bus.emit('sfx', 'summon');
              }
            } else {
              e.shield = Math.max(e.shield, 10 + Math.floor(e.maxHp * 0.3));
              e.leafT = 300; e.leafShield = true;
              spawnParticles(e.x, e.y, '#7ef08a', 18, 3.5, 4);
              bus.emit('sfx', 'buff');
            }
            e.atkCd = Math.round(150 * cdMul);
          }
        } else if (e.atkCd <= 0 && d < 380) {
          e.telegraph = 30;
        }
      } else if (e.ai === 'lobber') {
        /* رامي البراميل: يقذف برميلاً لموقع اللاعب — دائرة حمراء تحذيرية + فتيل 1.5 ثانية */
        const cdMul = e.cdMul || 1;
        if (d < 110) { e.x -= Math.cos(a) * e.speed * slowMul; e.y -= Math.sin(a) * e.speed * slowMul; }
        else if (d > 250) { e.x += Math.cos(a) * e.speed * slowMul; e.y += Math.sin(a) * e.speed * slowMul; }
        e.atkCd--;
        if (e.telegraph > 0) {
          e.telegraph--;
          if (e.telegraph === 0) {
            const tx = clamp(p.x + (p.vx || 0) * 6, TILE * 2, room.w - TILE * 2);
            const ty = clamp(p.y + (p.vy || 0) * 6, TILE * 2, room.h - TILE * 2);
            state.bombs.push({ sx: e.x, sy: e.y, tx: tx, ty: ty, x: e.x, y: e.y, fly: 22, flyMax: 22, fuse: 45, r: 46, dmg: e.dmg });
            bus.emit('sfx', 'fuse');
            e.atkCd = Math.round(125 * cdMul);
          }
        } else if (e.atkCd <= 0 && d < 400) {
          e.telegraph = 24;
        }
      } else {
        // Rusher (melee attacker)
        e.x += Math.cos(a) * e.speed * slowMul;
        e.y += Math.sin(a) * e.speed * slowMul;
      }

      e.x = clamp(e.x, TILE + e.r, room.w - TILE - e.r);
      e.y = clamp(e.y, TILE + e.r, room.h - TILE - e.r);
      collideObstacles(room, e);
      e.moving = Math.abs(e.x - prevX) + Math.abs(e.y - prevY) > 0.15;

      // Contact damage
      if (state.mode === 'towerdef' && state.crystal && state.crystal.hp > 0 && d < e.r + state.crystal.r) {
        state.crystal.hp -= e.dmg;
        spawnParticles(state.crystal.x, state.crystal.y, '#42f5ff', 8, 3, 4);
        addShake(4, 6);
        bus.emit('sfx', 'hurt');
        if (state.crystal.hp <= 0) {
          state.crystal.hp = 0;
          state.scene = 'gameover';
          bus.emit('sfx', 'defeat');
          bus.emit('gameover', { kills: state.kills, coins: state.runCoins, gems: state.runGems, time: state.runTime, bossKills: state.bossKills, worldIdx: state.worldIdx, stageNum: state.stageNum, roomsCleared: state.roomsCleared, stagesCleared: state.stagesCleared, endlessWave: state.endlessWave, crystalDestroyed: true });
        }
        return;
      }
      if (e.ai !== 'bomber' && d < e.r + p.r) {
        damagePlayer(e.dmg);
        if (state.secondSkill === 'thorns') damageEnemy(e, 2, false);
      }
    }

    /* ---------------- Environment: obstacles & traps ---------------- */

    function obstacleAt(room, tx, ty) {
      for (const o of room.obstacles) {
        if (o.alive && o.tx === tx && o.ty === ty) return o;
      }
      return null;
    }

    /* مجموعة بلاطات الأرضية لكل غرفة (كاش يتبدل عند إعادة بناء الشكل) */
    function floorSetOf(room) {
      if (room._fsFloor !== room.floor) {
        room._fsFloor = room.floor;
        room._fs = new Set((room.floor || []).map(function (f) { return f[0] + ',' + f[1]; }));
        room._ds = new Set();
        const self = room;
        ['N', 'S', 'E', 'W'].forEach(function (d) {
          // بلاطات الأبواب المفتوحة فقط: باب بلا غرفة مجاورة = جدار مصمت
          if (!self.doors[d] || self.neighbors[d] === undefined) return;
          (self.doorTiles[d] || []).forEach(function (t) { self._ds.add(t[0] + ',' + t[1]); });
        });
      }
      return room._fs || new Set();
    }

    function tileWalkable(room, tx, ty) {
      if (!room.floor || !room.floor.length) return true; // اللوبي بلا قناع
      if (tx < 0 || ty < 0 || tx >= room.cols || ty >= room.rows) return false;
      const k = tx + ',' + ty;
      const fs = floorSetOf(room);
      if (fs.has(k)) return true;
      return room._ds && room._ds.has(k); // باب متصل فقط
    }

    /* اصطدام مفصول المحاور (Axis-Separated + Sliding): عند تمرير إزاحة الحركة (mvx, mvy)
       يُحلّ المحور X ثم المحور Y بشكل مستقل — اللاعب ينزلق على الجدران بدل التعلّق بها */
    function collideObstacles(room, ent, mvx, mvy) {
      if (mvx === undefined) return collidePush(room, ent);
      const ox = ent.x, oy = ent.y;
      ent.x = ox + mvx;
      if (collidePush(room, ent, 'x')) { ent.x = clamp(ent.x, TILE + ent.r, room.w - TILE - ent.r); if (ent === state.player) ent.vx = 0; }
      const nx = ent.x;
      ent.y = oy + mvy;
      if (collidePush(room, ent, 'y')) { ent.y = clamp(ent.y, TILE + ent.r, room.h - TILE - ent.r); if (ent === state.player) ent.vy = 0; }
      return false;
    }

    function collidePush(room, ent, axis) {
      const tx0 = Math.floor(ent.x / TILE);
      const ty0 = Math.floor(ent.y / TILE);
      let hit = false;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const wtx = tx0 + dx, wty = ty0 + dy;
          /* جدار القالب/الماء/حافة الغرفة: مصمت — العبور فقط من باب متصل */
          if (room.floor && room.floor.length && !tileWalkable(room, wtx, wty)) {
            const wMinX = wtx * TILE, wMinY = wty * TILE;
            const wcx = clamp(ent.x, wMinX, wMinX + TILE);
            const wcy = clamp(ent.y, wMinY, wMinY + TILE);
            let wdx = ent.x - wcx, wdy = ent.y - wcy;
            const wd2 = wdx * wdx + wdy * wdy;
            if (wd2 < ent.r * ent.r) {
              hit = true;
              if (axis === 'x') { ent.x = (ent.x < wMinX + TILE / 2) ? wMinX - ent.r : wMinX + TILE + ent.r; }
              else if (axis === 'y') { ent.y = (ent.y < wMinY + TILE / 2) ? wMinY - ent.r : wMinY + TILE + ent.r; }
              else if (wd2 > 0.001) {
                const wd = Math.sqrt(wd2);
                const wp = ent.r - wd;
                ent.x += (wdx / wd) * wp;
                ent.y += (wdy / wd) * wp;
              } else {
                const wleft = ent.x - wMinX, wright = wMinX + TILE - ent.x;
                const wtop = ent.y - wMinY, wbot = wMinY + TILE - ent.y;
                const wm = Math.min(wleft, wright, wtop, wbot);
                if (wm === wleft) ent.x = wMinX - ent.r;
                else if (wm === wright) ent.x = wMinX + TILE + ent.r;
                else if (wm === wtop) ent.y = wMinY - ent.r;
                else ent.y = wMinY + TILE + ent.r;
              }
            }
            continue;
          }
          const o = obstacleAt(room, wtx, wty);
          if (!o) continue;
          const minX = o.tx * TILE, minY = o.ty * TILE;
          const cx = clamp(ent.x, minX, minX + TILE);
          const cy = clamp(ent.y, minY, minY + TILE);
          let ddx = ent.x - cx;
          let ddy = ent.y - cy;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 < ent.r * ent.r) {
            hit = true;
            if (axis === 'x') { ent.x = (ent.x < minX + TILE / 2) ? minX - ent.r : minX + TILE + ent.r; }
            else if (axis === 'y') { ent.y = (ent.y < minY + TILE / 2) ? minY - ent.r : minY + TILE + ent.r; }
            else if (d2 > 0.001) {
              const d = Math.sqrt(d2);
              const push = ent.r - d;
              ent.x += (ddx / d) * push;
              ent.y += (ddy / d) * push;
            } else {
              // Center inside the tile — eject along the shallowest axis
              const left = ent.x - minX, right = minX + TILE - ent.x;
              const top = ent.y - minY, bot = minY + TILE - ent.y;
              const m = Math.min(left, right, top, bot);
              if (m === left) ent.x = minX - ent.r;
              else if (m === right) ent.x = minX + TILE + ent.r;
              else if (m === top) ent.y = minY - ent.r;
              else ent.y = minY + TILE + ent.r;
            }
            ddx = 0; ddy = 0;
          }
        }
      }
      /* ضمان نهائي: لا يبقى الكيان داخل بلاطة جدار (حصر بين جدارين متجاورين) */
      if (room.floor && room.floor.length) {
        const etx = Math.floor(ent.x / TILE), ety = Math.floor(ent.y / TILE);
        if (!tileWalkable(room, etx, ety)) {
          hit = true;
          const fs = floorSetOf(room);
          let best = null, bestD = Infinity;
          fs.forEach(function (k) {
            const parts = k.split(',');
            const fx = +parts[0], fy = +parts[1];
            const dd = (fx * TILE + TILE / 2 - ent.x) * (fx * TILE + TILE / 2 - ent.x) +
                       (fy * TILE + TILE / 2 - ent.y) * (fy * TILE + TILE / 2 - ent.y);
            if (dd < bestD) { bestD = dd; best = [fx, fy]; }
          });
          if (best) {
            const bx = best[0] * TILE + TILE / 2, by = best[1] * TILE + TILE / 2;
            const dd = Math.max(0.001, Math.sqrt(bestD));
            const step2 = Math.min(10, dd);
            ent.x += ((bx - ent.x) / dd) * step2;
            ent.y += ((by - ent.y) / dd) * step2;
          }
        }
      }
      return hit;
    }

    function hitObstacle(room, bx, by) {
      const o = obstacleAt(room, Math.floor(bx / TILE), Math.floor(by / TILE));
      if (!o) return null;
      if (o.kind === 'crate') {
        o.alive = false;
        room.obsVersion = (room.obsVersion || 0) + 1;
        spawnParticles(o.tx * TILE + 20, o.ty * TILE + 20, '#bd7d3e', 12, 3.6, 4);
        bus.emit('sfx', 'break');
        // Crates sometimes hide loot
        if (rng.chance(0.45)) {
          state.orbs.push({ kind: 'coin', x: o.tx * TILE + 20, y: o.ty * TILE + 20, val: 3, life: 600 });
        }
        if (rng.chance(0.3)) {
          state.orbs.push({ kind: 'energy', x: o.tx * TILE + 20, y: o.ty * TILE + 20, val: 8, life: 600 });
        }
        return 'broken';
      }
      if (o.kind === 'barrel') {
        o.alive = false;
        room.obsVersion = (room.obsVersion || 0) + 1;
        // Explosive barrel: damages everyone nearby
        const cx = o.tx * TILE + 20, cy = o.ty * TILE + 20;
        spawnParticles(cx, cy, '#ff9100', 24, 5.5, 6);
        state.fxAnims.push({ kind: 'explosion', x: cx, y: cy, life: 12, maxLife: 12, size: 120 });
        addShake(7, 10);
        bus.emit('sfx', 'explosion');
        const p = state.player;
        if (p && dist(cx, cy, p.x, p.y) < 92 + p.r) damagePlayer(2);
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const en = room.enemies[i];
          if (!en.isBoss && dist(cx, cy, en.x, en.y) < 92) damageEnemy(en, 26, false);
        }
        return 'exploded';
      }
      if (o.kind === 'rock') {
        o.alive = false;
        room.obsVersion = (room.obsVersion || 0) + 1;
        spawnParticles(o.tx * TILE + 20, o.ty * TILE + 20, '#9aa0ab', 14, 3.2, 4);
        bus.emit('sfx', 'break');
        if (rng.chance(0.25)) {
          state.orbs.push({ kind: 'coin', x: o.tx * TILE + 20, y: o.ty * TILE + 20, val: 2, life: 600 });
        }
        return 'broken';
      }
      if (o.kind === 'bush') {
        o.alive = false;
        room.obsVersion = (room.obsVersion || 0) + 1;
        spawnParticles(o.tx * TILE + 20, o.ty * TILE + 20, '#3d8a45', 12, 3, 4);
        bus.emit('sfx', 'break');
        if (rng.chance(0.3)) {
          state.orbs.push({ kind: 'heart', x: o.tx * TILE + 20, y: o.ty * TILE + 20, val: 1, life: 600 });
        }
        return 'broken';
      }
      // Pillar: bullets stop
      spawnParticles(bx, by, '#cfd8e0', 5, 2.5, 3);
      return 'blocked';
    }

    function playerOnTrapTile(t) {
      const p = state.player;
      const cx = (t.tx + 0.5) * TILE;
      const cy = (t.ty + 0.5) * TILE;
      return Math.abs(p.x - cx) < TILE / 2 + p.r * 0.55 && Math.abs(p.y - cy) < TILE / 2 + p.r * 0.55;
    }

    function updateTraps(room) {
      const p = state.player;
      if (!p) return;
      const TRAP_N = BAL.trapDamageNormal || 2;  // ضرر الفخاخ الخفيفة
      const TRAP_H = BAL.trapDamageHeavy || 3;   // ضرر الفخاخ الثقيلة
      // زر الأرضي: الوقوف عليه يوقف فخاخ الغرفة
      if (room.trapButton && !room.trapButton.pressed) {
        const bx = room.trapButton.tx * TILE + TILE / 2;
        const by = room.trapButton.ty * TILE + TILE / 2;
        if (dist(p.x, p.y, bx, by) < TILE * 0.6) {
          room.trapButton.pressed = true;
          room.trapsDisabled = true;
          if (room.boulder) { room.boulder.vx = 0; room.boulder.vy = 0; }
          spawnText(bx, by - 20, 'TRAPS OFF!', '#7ef08a', 1.1);
          bus.emit('sfx', 'buff');
          spawnParticles(bx, by, '#7ef08a', 16, 3.5, 4);
        }
      }
      if (room.trapsDisabled) return;

      for (const t of room.traps) {
        if (t.kind === 'saw') {
          if (t.vertical) {
            t.y += t.vy;
            if (t.y < t.y1) { t.y = t.y1; t.vy = Math.abs(t.vy); }
            if (t.y > t.y2) { t.y = t.y2; t.vy = -Math.abs(t.vy); }
            const cx = t.tx * TILE + TILE / 2;
            if (dist(p.x, p.y, cx, t.y) < t.r + p.r && state.tick % 18 === 0) damagePlayer(TRAP_H);
          } else {
            t.x += t.vx;
            if (t.x < t.x1) { t.x = t.x1; t.vx = Math.abs(t.vx); }
            if (t.x > t.x2) { t.x = t.x2; t.vx = -Math.abs(t.vx); }
            const cy = t.ty * TILE + TILE / 2;
            if (dist(p.x, p.y, t.x, cy) < t.r + p.r && state.tick % 18 === 0) damagePlayer(TRAP_H);
          }
          continue;
        }
        if (t.kind === 'arrowWall') {
          t.phase = (t.phase + 1) % (t.cycle || 150);
          if (t.phase === 60) {
            const vert = !!t.vertical;
            const originX = vert ? t.tx * TILE + TILE / 2 : (t.side === 'W' ? TILE : room.w - TILE);
            const originY = vert ? (t.side === 'N' ? TILE : room.h - TILE) : t.ty * TILE + TILE / 2;
            const toward = vert ? (t.side === 'N' ? 1 : -1) : (t.side === 'W' ? 1 : -1);
            for (let i = -1; i <= 1; i++) {
              const b = bulletPool.acquire();
              const ang = vert ? (toward > 0 ? Math.PI / 2 : -Math.PI / 2) + i * 0.18
                               : (toward > 0 ? 0 : Math.PI) + i * 0.18;
              b.x = originX; b.y = originY;
              b.vx = Math.cos(ang) * 6.5; b.vy = Math.sin(ang) * 6.5;
              b.dmg = 1; b.r = 4; b.life = 70; b.maxLife = 70;
              b.owner = 'enemy'; b.color = '#d4c49a'; b.arrow = true;
            }
            bus.emit('sfx', 'shoot');
          }
          continue;
        }
        if (t.kind === 'fireStatue') {
          t.phase = (t.phase + 1) % (t.cycle || 160);
          const sx2 = t.tx * TILE + TILE / 2;
          const sy2 = t.ty * TILE + TILE / 2;
          if (t.phase === 50) {
            t.fireDir = Math.atan2(room.h / 2 - sy2, room.w / 2 - sx2);
          }
          if (t.phase >= 50 && t.phase <= 89 && t.phase % 15 === 0 && t.fireDir !== undefined) {
            for (let i = 1; i <= 3; i++) {
              state.hazards.push({ x: sx2 + Math.cos(t.fireDir) * i * 42, y: sy2 + Math.sin(t.fireDir) * i * 42, r: 22, timer: 26, life: 34, color: '#ff9100' });
            }
            bus.emit('sfx', 'shoot');
            spawnParticles(sx2, sy2, '#ff9100', 8, 3, 4);
          }
          continue;
        }
        if (t.kind === 'crack') {
          t.phase = (t.phase + 1) % 240;
          const hole = t.phase >= 190;
          if (hole && playerOnTrapTile(t) && state.tick % 22 === 0) {
            damagePlayer(TRAP_N);
            p.slowTimer = Math.max(p.slowTimer, 20);
          }
          continue;
        }
        if (t.kind === 'plate') {
          // بلاطة ضغط: تحذير 0.8 ثانية ثم ضرر + عكس اتجاه العصا 3 ثوانٍ
          if (t.cd > 0) { t.cd--; continue; }
          if (playerOnTrapTile(t) && !(t.charge > 0)) { t.charge = 48; bus.emit('sfx', 'click'); }
          if (t.charge > 0) {
            t.charge--;
            if (t.charge === 0) {
              const pcx = (t.tx + 0.5) * TILE, pcy = (t.ty + 0.5) * TILE;
              if (dist(p.x, p.y, pcx, pcy) < TILE * 1.4) {
                damagePlayer(TRAP_N);
                state.reverseT = 180;
                spawnText(p.x, p.y - 30, '↔ ' + tr('controlsReversed', 'الاتجاه معكوس!'), '#c06eff', 1.1);
                bus.emit('sfx', 'buff');
              }
              t.cd = 150;
            }
          }
          continue;
        }
        if (t.kind === 'laser') {
          // ليزر يتحرك بين عمودين: تحذير 0.8 ثانية ثم شعاع ضرره 3
          t.phase = (t.phase + 1) % (t.cycle || 220);
          const span = t.horizontal ? (t.x2 - t.x1) : (t.y2 - t.y1);
          const mid = 0.5 + 0.5 * Math.sin(state.tick * 0.02 + (t.tx || 0));
          if (t.horizontal) t.beamX = t.x1 + span * mid; else t.beamY = t.y1 + span * mid;
          t.warn = t.phase >= 120 && t.phase < 168;
          const firing = t.phase >= 168 && t.phase < 204;
          t.firing = firing;
          if (firing) {
            const perp = t.horizontal ? Math.abs(p.y - t.y) : Math.abs(p.x - t.x);
            const along = t.horizontal ? (p.x >= t.x1 - 4 && p.x <= t.x2 + 4) : (p.y >= t.y1 - 4 && p.y <= t.y2 + 4);
            if (perp < 10 && along && state.tick % 20 === 0) damagePlayer(TRAP_H);
          }
          continue;
        }
        if (t.kind === 'fallCeil') {
          // سقف يسقط ببطء: ظل متضخم كتحذير ثم ضرر 3 في نطاق
          t.phase = (t.phase + 1) % (t.cycle || 280);
          const fcx = (t.tx + 0.5) * TILE, fcy = (t.ty + 0.5) * TILE;
          t.warn = t.phase >= 150 && t.phase < 198;
          if (t.warn && t.phase % 14 === 0) spawnParticles(fcx, fcy - 34, '#8a7f72', 2, 1.1, 3);
          if (t.phase === 198) {
            addShake(6, 8);
            spawnParticles(fcx, fcy, '#6b6258', 18, 4.2, 5);
            bus.emit('sfx', 'explosion');
            if (dist(p.x, p.y, fcx, fcy) < TILE * 1.7) damagePlayer(TRAP_H);
            t.rubbleT = 34;
          }
          if (t.rubbleT > 0) t.rubbleT--;
          continue;
        }
        if (t.kind === 'fireJet') {
          // نار أرضية بإيقاع واضح: مطفأة → دخان (تحذير) → لهب
          t.phase = (t.phase + 1) % (t.cycle || 220);
          t.firing = t.phase >= 168 && t.phase < 218;
          t.warn = t.phase >= 120 && t.phase < 168;
          if (t.firing) {
            if (state.tick % 4 === 0) spawnParticles((t.tx + 0.5) * TILE, (t.ty + 0.2) * TILE, '#ff9100', 2, 2.4, 4);
            if (playerOnTrapTile(t) && state.tick % 24 === 0) damagePlayer(TRAP_H);
          } else if (t.warn && state.tick % 7 === 0) {
            spawnParticles((t.tx + 0.5) * TILE, (t.ty + 0.3) * TILE, '#5c5348', 1, 1.2, 4);
          }
          continue;
        }
        t.phase = (t.phase + 1) % 120;
        if (t.kind === 'spike') {
          if (t.phase >= 45 && t.phase < 90 && playerOnTrapTile(t) && state.tick % 20 === 0) damagePlayer(TRAP_N);
        } else if (t.kind === 'poison') {
          if (playerOnTrapTile(t) && state.tick % 26 === 0) {
            damagePlayer(TRAP_N);
            p.slowTimer = Math.max(p.slowTimer, 45);
            spawnParticles(p.x, p.y, '#7ef059', 5, 2.2, 3);
          }
        } else if (t.kind === 'lava') {
          if (playerOnTrapTile(t) && state.tick % 30 === 0) {
            damagePlayer(TRAP_H);
            spawnParticles(p.x, p.y, '#ff7043', 6, 2.6, 3);
          }
        }
      }
      // صخرة متدحرجة في ممر الفخاخ
      if (room.boulder) {
        const bo = room.boulder;
        if (bo.vertical) {
          bo.y += bo.vy;
          if (bo.y < TILE) { bo.y = TILE; bo.vy = Math.abs(bo.vy); }
          if (bo.y > room.h - TILE) { bo.y = room.h - TILE; bo.vy = -Math.abs(bo.vy); }
          if (dist(p.x, p.y, bo.x, bo.y) < bo.r + p.r && state.tick % 18 === 0) damagePlayer(1);
        } else {
          bo.x += bo.vx;
          if (bo.x < TILE) { bo.x = TILE; bo.vx = Math.abs(bo.vx); }
          if (bo.x > room.w - TILE) { bo.x = room.w - TILE; bo.vx = -Math.abs(bo.vx); }
          if (dist(p.x, p.y, bo.x, bo.y) < bo.r + p.r && state.tick % 18 === 0) damagePlayer(1);
        }
      }
    }

    /* ---------------- Waves ---------------- */

    function updateWaves(room) {
      if (!room.locked) return;

      for (let i = room.spawnQueue.length - 1; i >= 0; i--) {
        const s = room.spawnQueue[i];
        s.timer--;
        if (s.timer <= 0) {
          // الفحص النهائي قبل ظهور العدو للاعب: أي موضع خارج الأرضية أو قرب الجدار يُنقل
          const okPos = validSpawnPos(room, s.x, s.y);
          s.x = okPos.x; s.y = okPos.y;
          spawnEnemyEntity(s.type, s.x, s.y, room, { elite: s.elite || s.mini, mini: s.mini });
          spawnParticles(s.x, s.y, s.mini ? '#ff9100' : '#ff5252', s.mini ? 22 : 10, s.mini ? 4.5 : 3.2, s.mini ? 5 : 4);
          if (s.mini) showBanner('MINI BOSS!', 'زعيم صغير!', 60);
          room.spawnQueue.splice(i, 1);
        }
      }

      if (room.waveDelay > 0) {
        room.waveDelay--;
        if (room.waveDelay === 0) startWave(room);
        return;
      }

      if (room.enemies.length === 0 && room.spawnQueue.length === 0) {
        if (room.type === 'arena') {
          // Endless / tower defense: waves never stop, difficulty climbs
          room.waveDelay = 60;
          bus.emit('sfx', 'wave');
          return;
        }
        if (room.waves.length === 0) return; // boss rooms unlock via onEnemyDeath
        if (room.waveIdx < room.waves.length - 1) {
          room.waveIdx++;
          room.waveDelay = 55;
        } else {
          room.locked = false;
          room.cleared = true;
          state.roomsCleared++;
          if (state.player) state.player.celebrateTimer = 44;
          bus.emit('sfx', 'door_open');
          bus.emit('roomCleared', room);
          bus.emit('roomState', { locked: room.locked, cleared: room.cleared, portalActive: room.portalActive });
          checkGate(room);
          dropRewardBurst(room, room.type === 'challenge');
          if (room.type === 'challenge') {
            const ccp = clearSpot(room, room.w / 2, room.h / 2);
            room.chests.push({ x: ccp.x, y: ccp.y, tier: 'gold', opened: false });
            spawnText(ccp.x, ccp.y - 30, 'CHALLENGE CLEAR!', '#ffd54f', 1.2);
            // Secret boss ambush: rare — more common in New Game+
            if (state.newGamePlus > 0 || rng.chance(0.08)) {
              room.locked = true;
              room.cleared = false;
              room.secretBossActive = true;
              spawnEnemyEntity(null, room.w / 2, room.h / 2 - 30, room, { isBoss: true, bossId: 'secret_watcher' });
              showBanner('SECRET BOSS!', 'الزعيم السري!', 90);
              bus.emit('sfx', 'boss_roar');
            }
          }
        }
      }
    }

    function dropRewardBurst(room, rich) {
      const p = state.player;
      if (!p) return;
      const nCoins = rich ? 14 : 6 + rng.int(0, 5);
      for (let i = 0; i < nCoins; i++) {
        const ang = rng.range(0, Math.PI * 2);
        const d = 28 + rng.range(0, 62);
        state.orbs.push({ kind: 'coin', x: p.x + Math.cos(ang) * d, y: p.y + Math.sin(ang) * d, val: 2, life: 600 });
      }
      const nEnergy = rich ? 4 : 2;
      for (let i = 0; i < nEnergy; i++) {
        const ang = rng.range(0, Math.PI * 2);
        const d = 30 + rng.range(0, 55);
        state.orbs.push({ kind: 'energy', x: p.x + Math.cos(ang) * d, y: p.y + Math.sin(ang) * d, val: 10, life: 600 });
      }
      if (rng.chance(0.35) || rich) {
        state.orbs.push({ kind: 'heart', x: p.x + rng.range(-40, 40), y: p.y + rng.range(-40, 40), val: 1, life: 600 });
      }
    }

    /* ---------------- Interaction ---------------- */

    function checkInteract() {
      const p = state.player;
      state.interactTarget = null;
      if (state.scene === 'hub') {
        if (dist(p.x, p.y, ROOM_W / 2, 115) < 58) {
          state.interactTarget = { kind: 'portal', label: 'Enter Dungeon', labelAr: 'دخول الدنجن' };
          return;
        }
        for (const npc of hubNPCs) {
          if (dist(p.x, p.y, npc.x, npc.y) < 52) {
            state.interactTarget = { kind: 'npc', id: npc.id, label: npc.name, labelAr: npc.nameAr };
            return;
          }
        }
        return;
      }

      const room = currentRoom();
      if (!room) return;
      // Portal (next stage / next world) — in portal rooms or after a boss dies
      const pp = portalPosOf(room);
      if (room.portalActive && dist(p.x, p.y, pp.x, pp.y) < 70) {
        const isWorldEnd = room.type === 'boss';
        state.interactTarget = {
          kind: 'next_stage',
          label: isWorldEnd ? 'Next World' : 'Next Stage',
          labelAr: isWorldEnd ? 'العالم التالي' : 'المرحلة التالية'
        };
        return;
      }
      for (const c of room.chests) {
        if (!c.opened && dist(p.x, p.y, c.x, c.y) < 50) {
          state.interactTarget = { kind: 'chest', chest: c, label: 'Open Chest', labelAr: 'افتح الصندوق' };
          return;
        }
      }
      for (const s of room.shopItems) {
        if (!s.bought && dist(p.x, p.y, s.x, s.y) < 46) {
          state.interactTarget = { kind: 'shop', item: s, label: s.name + ' (' + s.price + '◈)', labelAr: (s.nameAr || s.name) + ' (' + s.price + '◈)' };
          return;
        }
      }
      if (room.statue && !room.statue.used && dist(p.x, p.y, room.statue.x, room.statue.y) < 54) {
        state.interactTarget = { kind: 'statue', label: 'Pray (30◈)', labelAr: 'التمثال — قدرة (30◈)' };
        return;
      }
      if (room.fountain && !room.fountain.used && dist(p.x, p.y, room.fountain.x, room.fountain.y) < 54) {
        state.interactTarget = { kind: 'fountain', label: 'Drink (Heal)', labelAr: 'نافورة الشفاء' };
        return;
      }
      for (const g of state.groundLoot) {
        if (dist(p.x, p.y, g.x, g.y) < 44) {
          const w = Data.getWeapon(g.weaponId);
          state.interactTarget = { kind: 'loot', loot: g, label: w.name, labelAr: w.nameAr };
          return;
        }
      }
    }

    function doInteract() {
      const t = state.interactTarget;
      const p = state.player;
      if (!t) return;

      if (t.kind === 'portal') {
        bus.emit('hubEnterDungeon');
      } else if (t.kind === 'npc') {
        bus.emit('hubNpc', t.id);
      } else if (t.kind === 'next_stage') {
        advanceStage();
      } else if (t.kind === 'chest') {
        if (t.chest.mimic && !t.chest.mimicRevealed) {
          t.chest.mimicRevealed = true;
          bus.emit('sfx', 'boss_roar');
          addShake(7, 10);
          const bm = Data.getBiome(state.biomeIdx);
          spawnEnemyEntity(bm.enemies[rng.int(0, bm.enemies.length - 1)], t.chest.x, t.chest.y + 10, currentRoom(), { elite: true, mini: true });
          showBanner('MIMIC!', 'صندوق وحش!', 70);
          spawnParticles(t.chest.x, t.chest.y, '#ff5252', 24, 5, 5);
          return;
        }
        t.chest.opened = true;
        t.chest.openT = 20;
        bus.emit('sfx', 'chest');
        spawnParticles(t.chest.x, t.chest.y, '#ffd54f', 22, 4.5, 4);
        const coins = t.chest.tier === 'gold' ? 28 : t.chest.tier === 'boss' ? 45 : 16;
        state.runCoins += coins;
        spawnText(t.chest.x, t.chest.y - 18, '+' + coins + ' ◈', '#ffd54f', 1.2);
        const w = t.chest.weaponId ? Data.getWeapon(t.chest.weaponId) : randomWeaponByTier(t.chest.tier === 'boss' || t.chest.tier === 'gold' ? 'gold' : t.chest.tier);
        const lp = clearSpot(currentRoom(), t.chest.x, t.chest.y + 30);
        state.groundLoot.push({ x: lp.x, y: lp.y, weaponId: w.id });
      } else if (t.kind === 'shop') {
        if (state.runCoins < t.item.price) {
          spawnText(p.x, p.y - 18, 'Need ' + t.item.price + '◈', '#ff5252', 1.0);
          return;
        }
        state.runCoins -= t.item.price;
        t.item.bought = true;
        bus.emit('sfx', 'chest');
        if (t.item.kind === 'heal') {
          p.hp = p.maxHp;
          spawnText(p.x, p.y - 20, 'FULL HP!', '#ff5252', 1.2);
        } else if (t.item.kind === 'energy') {
          p.energy = Math.min(p.maxEnergy, p.energy + 80);
          spawnText(p.x, p.y - 20, '+80 ENERGY', '#42c8ff', 1.1);
        } else {
          const old = p.weapons[p.activeSlot];
          p.weapons[p.activeSlot] = t.item.weaponId;
          if (old) state.groundLoot.push({ x: p.x + 30, y: p.y, weaponId: old });
          spawnText(p.x, p.y - 20, t.item.name, '#ffd54f', 1.1);
        }
      } else if (t.kind === 'statue') {
        const room = currentRoom();
        if (state.runCoins < 30) {
          spawnText(p.x, p.y - 18, 'Need 30◈', '#ff5252', 1.0);
          return;
        }
        state.runCoins -= 30;
        room.statue.used = true;
        const avail = Data.BUFFS.filter((b) => state.buffs.indexOf(b.id) < 0);
        const buff = rng.pick(avail.length > 0 ? avail : Data.BUFFS);
        state.buffs.push(buff.id);
        applyBuffImmediate(buff.id);
        spawnText(p.x, p.y - 24, buff.icon + ' ' + buff.nameAr, '#c06eff', 1.15);
        spawnParticles(room.statue.x, room.statue.y - 20, '#c06eff', 24, 4.5, 5);
      } else if (t.kind === 'fountain') {
        const room = currentRoom();
        room.fountain.used = true;
        p.hp = p.maxHp;
        p.armor = p.maxArmor;
        bus.emit('sfx', 'heal');
        spawnText(p.x, p.y - 22, 'FULL HEAL!', '#4fc3f7', 1.2);
        spawnParticles(room.fountain.x, room.fountain.y - 14, '#4fc3f7', 26, 4.5, 5);
      } else if (t.kind === 'loot') {
        const old = p.weapons[p.activeSlot];
        p.weapons[p.activeSlot] = t.loot.weaponId;
        if (old) t.loot.weaponId = old; else state.groundLoot.splice(state.groundLoot.indexOf(t.loot), 1);
        bus.emit('sfx', 'swap');
        spawnText(p.x, p.y - 18, Data.getWeapon(p.weapons[p.activeSlot]).name, '#ffd54f', 1.05);
      }
    }

    /* Gate portal: opens when every combat room is cleared */
    function checkGate(clearedRoom) {
      const d = state.dungeon;
      if (!d) return;
      const portal = d.rooms.find((r) => r.type === 'portal' && r.gate && !r.portalActive);
      if (!portal) return;
      const combat = d.rooms.filter((r) => r.type === 'combat' || r.type === 'challenge');
      const allClear = combat.every((r) => r.cleared);
      if (allClear) {
        portal.portalActive = true;
        bus.emit('sfx', 'door_open');
        bus.emit('roomState', { locked: portal.locked, cleared: portal.cleared, portalActive: portal.portalActive });
        showBanner('GATE OPEN!', 'البوابة فُتحت!', 70);
      }
    }

    /* Random room events (أحداث عشوائية) */
    function rollRoomEvent(room) {
      if (state.scene !== 'dungeon') return;
      if (room.type !== 'combat' && room.type !== 'treasure' && room.type !== 'secret') return;
      if (!rng.chance(0.12)) return;
      const roll = rng.int(0, 4);
      const p = state.player;
      if (roll === 0) {
        // Coin rain
        showBanner('COIN RAIN!', 'مطر العملات!', 70);
        for (let i = 0; i < 14; i++) {
          const ang = rng.range(0, Math.PI * 2);
          const dd = 30 + rng.range(0, 70);
          state.orbs.push({ kind: 'coin', x: p.x + Math.cos(ang) * dd, y: p.y + Math.sin(ang) * dd, val: 2, life: 700 });
        }
      } else if (roll === 1) {
        // Blessing
        showBanner('BLESSING!', 'بركة!', 70);
        p.armor = p.maxArmor;
        state.runGems += 1;
        spawnParticles(p.x, p.y, '#ffe082', 24, 4.5, 5);
        bus.emit('sfx', 'buff');
      } else if (roll === 2) {
        // Curse: enemies in this room move faster
        room.curse = true;
        showBanner('CURSE!', 'لعنة — أعداء أسرع!', 70);
        bus.emit('sfx', 'phase2');
      } else if (roll === 3) {
        // Ambush: immediate extra wave
        showBanner('AMBUSH!', 'كمين!', 70);
        const b = Data.getBiome(state.biomeIdx);
        room.locked = true;
        room.waves.push([{ elite: false }, { elite: false }, { elite: false }]);
        room.waveIdx = room.waves.length - 1;
        room.spawnQueue = [];
        startWave(room);
      } else {
        // Mystery: small heal + coins
        showBanner('MYSTERY!', 'لغز!', 70);
        p.hp = Math.min(p.maxHp, p.hp + 2);
        state.runCoins += 15;
        spawnParticles(p.x, p.y, '#c06eff', 20, 4, 4);
        bus.emit('sfx', 'heal');
      }
    }

    function checkDoors() {
      const room = currentRoom();
      const p = state.player;
      if (!room || room.locked) return;
      if (state.doorCd > 0) { state.doorCd--; return; }
      /* doorLane: computed from each shape's open edge tiles at generation —
         works for every room shape (cross arms, L legs, islands, octagon) */
      const edge = TILE + 26;
      for (const dir of ['N', 'S', 'W', 'E']) {
        if (!room.doors[dir]) continue;
        if (room.neighbors[dir] === undefined) continue; // باب غير مرتبط = لا عبور
        const lane = room.doorLane ? room.doorLane[dir] : (dir === 'N' || dir === 'S' ? room.w / 2 : room.h / 2);
        if (lane === undefined || lane === null || lane === 0) continue;
        let hit = false;
        // الفتحة بعرض بلاطتين (80px): لا عبور من الزوايا أو من داخل الجدار
        const half = TILE - p.r;
        if (dir === 'N') hit = Math.abs(p.x - lane) < half && p.y < edge;
        else if (dir === 'S') hit = Math.abs(p.x - lane) < half && p.y > room.h - edge;
        else if (dir === 'W') hit = Math.abs(p.y - lane) < half && p.x < edge;
        else hit = Math.abs(p.y - lane) < half && p.x > room.w - edge;
        if (!hit) continue;
        if (state.transition) return;
        // locked doors need a key — بما في ذلك الغرفة عبر الممر (لا يعبر المشي البوابة المقفلة)
        const next = state.dungeon.rooms[room.neighbors[dir]];
        let gated = next && next.needsKey && !state.hasKey;
        if (!gated && next && next.type === 'corridor') {
          for (const dn in next.neighbors) {
            const fn = state.dungeon.rooms[next.neighbors[dn]];
            if (fn && next.neighbors[dn] !== room.id && fn.needsKey && !state.hasKey) { gated = true; break; }
          }
        }
        if (gated) {
          if (state.tick % 40 === 0) spawnText(p.x, p.y - 34, '🔒 ' + tr('needKey', 'تحتاج مفتاحاً!'), '#ffd54f', 1.0);
          if (dir === 'N') p.y = Math.max(p.y, TILE + p.r + 4);
          else if (dir === 'S') p.y = Math.min(p.y, room.h - TILE - p.r - 4);
          else if (dir === 'W') p.x = Math.max(p.x, TILE + p.r + 4);
          else p.x = Math.min(p.x, room.w - TILE - p.r - 4);
          return;
        }
        startTransition(room.neighbors[dir], dir);
        return;
      }
    }

    /* ---------- انتقال المشي عبر الباب (Soul Knight): الغرفة القديمة والجديدة تُرسمان معاً،
       اللاعب يمشي فعلياً من فتحة الباب إلى داخل الغرفة المجاورة، والكاميرا تتبعه بثبات ----------
       الإحداثيات: الغرفة القديمة عند (0,0) والغرفة الجديدة عند (dx,dy) بحيث يتطابق محورا البابين. */
    function laneOf(room, dir, fallback) {
      const l = room.doorLane ? room.doorLane[dir] : 0;
      return (l === undefined || l === null || l === 0) ? fallback : l;
    }
    const ENTRY_INSET = TILE + 52;
    function entryPointIn(room, dir) {
      // dir = اتجاه الحركة؛ اللاعب يدخل من الباب المقابل له في الغرفة الجديدة
      if (dir === 'N') return { x: laneOf(room, 'S', room.w / 2), y: room.h - ENTRY_INSET };
      if (dir === 'S') return { x: laneOf(room, 'N', room.w / 2), y: ENTRY_INSET };
      if (dir === 'E') return { x: ENTRY_INSET, y: laneOf(room, 'W', room.h / 2) };
      return { x: room.w - ENTRY_INSET, y: laneOf(room, 'E', room.h / 2) };
    }
    function transitionGeometry(from, to, dir) {
      if (dir === 'N') return { dx: laneOf(from, 'N', from.w / 2) - laneOf(to, 'S', to.w / 2), dy: -to.h };
      if (dir === 'S') return { dx: laneOf(from, 'S', from.w / 2) - laneOf(to, 'N', to.w / 2), dy: from.h };
      if (dir === 'W') return { dx: -to.w, dy: laneOf(from, 'W', from.h / 2) - laneOf(to, 'E', to.h / 2) };
      return { dx: from.w, dy: laneOf(from, 'E', from.h / 2) - laneOf(to, 'W', to.h / 2) };
    }
    function startTransition(toId, dir) {
      const from = currentRoom();
      const to = state.dungeon.rooms[toId];
      if (!to) return;
      const p = state.player;

      /* مشي الممر المتصل (Soul Knight): عبور الغرفة ← الممر كاملاً ← الغرفة التالية في
         مشي واحد متصل بلا قفزة. ثلاث غرف تُرسم معاً أثناء الانزلاق فقط، القديمة تتلاشى
         تدريجياً والجديدة تظهر من الممر. الارتباط المباشر (غرفة سرية) يبقى بمشي غرفتين. */
      if (to.type === 'corridor') {
        let farId = null;
        for (const dn in to.neighbors) {
          const nid = to.neighbors[dn];
          if (nid !== undefined && nid !== from.id && state.dungeon.rooms[nid]) { farId = nid; break; }
        }
        const far = farId !== null ? state.dungeon.rooms[farId] : null;
        if (far) {
          const geo1 = transitionGeometry(from, to, dir);
          const geo2 = transitionGeometry(to, far, dir);
          const cox = geo1.dx, coy = geo1.dy;
          const box = cox + geo2.dx, boy = coy + geo2.dy;
          const ep = entryPointIn(far, dir);
          const entry = safeEntryPos(far, ep.x, ep.y);
          const ex = entry.x + box, ey = entry.y + boy;
          const spd = Math.max(2.4, Math.min(7, Math.hypot(p.vx, p.vy)));
          const dist = Math.hypot(ex - p.x, ey - p.y);
          state.transition = {
            fromId: from.id, toId: far.id, viaId: to.id, dir: dir,
            dx: geo1.dx, dy: geo1.dy,
            rooms: [
              { id: from.id, ox: 0, oy: 0 },
              { id: to.id, ox: cox, oy: coy },
              { id: far.id, ox: box, oy: boy }
            ],
            sx: p.x, sy: p.y, ex: ex, ey: ey, entryX: entry.x, entryY: entry.y,
            t: 0, dur: Math.max(20, Math.round(dist / spd)), wx: p.x, wy: p.y, chained: true
          };
          bulletPool.releaseAll();
          state.hazards = []; state.rings = []; state.bombs = []; state.slashes = [];
          state.minions = []; state.turrets = [];
          p.vx = 0; p.vy = 0;
          if (dir === 'E') p.facing = 1; else if (dir === 'W') p.facing = -1;
          if (state.pet) { state.pet.x = p.x - 28 * p.facing; state.pet.y = p.y + 8; }
          return;
        }
      }

      const geo = transitionGeometry(from, to, dir);
      const ep = entryPointIn(to, dir);
      const entry = safeEntryPos(to, ep.x, ep.y);
      const ex = entry.x + geo.dx, ey = entry.y + geo.dy;
      const spd = Math.max(2.4, Math.min(7, Math.hypot(p.vx, p.vy)));
      const dist = Math.hypot(ex - p.x, ey - p.y);
      state.transition = {
        fromId: from.id, toId: toId, dir: dir, dx: geo.dx, dy: geo.dy,
        sx: p.x, sy: p.y, ex: ex, ey: ey, entryX: entry.x, entryY: entry.y,
        t: 0, dur: Math.max(16, Math.round(dist / spd)), wx: p.x, wy: p.y
      };
      // إيقاف فيزياء الغرفة القديمة وتنظيف كياناتها المؤقتة
      bulletPool.releaseAll();
      state.hazards = []; state.rings = []; state.bombs = []; state.slashes = [];
      state.minions = []; state.turrets = [];
      p.vx = 0; p.vy = 0;
      if (dir === 'E') p.facing = 1; else if (dir === 'W') p.facing = -1;
      if (state.pet) { state.pet.x = p.x - 28 * p.facing; state.pet.y = p.y + 8; }
    }
    function updateTransition() {
      const tr = state.transition;
      const p = state.player;
      tr.t++;
      const k = Math.min(1, tr.t / tr.dur);
      const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; // مشي ناعم
      tr.wx = tr.sx + (tr.ex - tr.sx) * ease;
      tr.wy = tr.sy + (tr.ey - tr.sy) * ease;
      p.anim += 0.22;
      if (state.pet) {
        const pet = state.pet;
        pet.anim += 0.15;
        pet.x += (tr.wx - 28 * p.facing - pet.x) * 0.2;
        pet.y += (tr.wy + 8 - pet.y) * 0.2;
      }
      if (tr.t >= tr.dur) {
        const toId = tr.toId;
        /* الممر زُار: يظهر كـ visited على الخريطة المصغرة ويبقى بحالته عند العودة */
        if (tr.viaId !== undefined && state.dungeon.rooms[tr.viaId]) state.dungeon.rooms[tr.viaId].visited = true;
        state.transition = null;
        loadRoom(toId, tr.dir);
        p.x = tr.entryX; p.y = tr.entryY;
        p.vx = 0; p.vy = 0;
      }
    }

    /* Net snapshot: guests mirror the host's authoritative enemies */
    function applyNetSnapshot(enemies) {
      const room = currentRoom();
      if (!room || state.peerRole !== 'guest') return;
      const seen = {};
      for (let i = 0; i < enemies.length; i++) {
        const ne = enemies[i];
        seen[ne.id] = true;
        let e = null;
        for (let j = 0; j < room.enemies.length; j++) {
          if (room.enemies[j].netId === ne.id) { e = room.enemies[j]; break; }
        }
        if (!e) {
          spawnEnemyEntity(ne.type, ne.x, ne.y, room, { elite: ne.elite, mini: ne.mini });
          e = room.enemies[room.enemies.length - 1];
          e.netId = ne.id;
          e.netControlled = true;
          e.hp = ne.hp;
        }
        e.x = ne.x; e.y = ne.y;
        e.hp = ne.hp;
        e.hurtFlash = Math.min(e.hurtFlash, 4);
      }
      // enemies the host no longer reports are dead
      for (let j = room.enemies.length - 1; j >= 0; j--) {
        const e = room.enemies[j];
        if (e.netId && !seen[e.netId]) {
          spawnParticles(e.x, e.y, e.color, 12, 3.8, 4);
          room.enemies.splice(j, 1);
        }
      }
    }

    function reviveMe() {
      const p = state.player;
      state.downed = null;
      p.hp = Math.max(1, Math.ceil(p.maxHp / 2));
      p.armor = p.maxArmor;
      p.invuln = 60;
      spawnText(p.x, p.y - 30, 'REVIVED!', '#7ef08a', 1.3);
      bus.emit('sfx', 'heal');
    }


    /* ---------------- Main step ---------------- */

    function step(input, worldMouseX, worldMouseY) {
      if (state.paused || state.scene === 'gameover' || state.scene === 'victory' || state.buffChoices) return;

      state.tick++;
      if (state.bannerTimer > 0) state.bannerTimer--;
      if (state.flash > 0) state.flash--;
      if (state.shake > 0) state.shake--;
      else state.shakeMag = 0;

      if (state.hitPause > 0) { state.hitPause--; return; }
      if (state.slowMo > 0) {
        state.slowMo--;
        if (state.slowMo % 3 !== 0) return;
      }

      // Dying enemies fade out
      for (let i = state.dying.length - 1; i >= 0; i--) {
        state.dying[i].timer--;
        if (state.dying[i].timer <= 0) state.dying.splice(i, 1);
      }

      // Host portal grace: everyone gets time to walk through
      if (state.stageGrace) {
        state.stageGrace--;
        if (state.stageGrace <= 0) { state.stageGrace = null; goToNextStage(); }
      }

      if (state.reverseT > 0) state.reverseT--;

      // مشي الانتقال بين الغرف: المحاكاة القتالية متوقفة حتى يدخل اللاعب الغرفة الجديدة
      if (state.transition) { updateTransition(); return; }

      // Downed in peer co-op: countdown; revive via nearby allies
      if (state.downed) {
        const pd = state.player;
        state.downed.timer--;
        pd.invuln = 30;
        if (state.downed.timer <= 0) {
          state.downed = null;
          state.scene = 'gameover';
          bus.emit('sfx', 'defeat');
          bus.emit('gameover', { kills: state.kills, coins: state.runCoins, gems: state.runGems, time: state.runTime, bossKills: state.bossKills, worldIdx: state.worldIdx, stageNum: state.stageNum, roomsCleared: state.roomsCleared, stagesCleared: state.stagesCleared, endlessWave: state.endlessWave, mode: state.mode });
          return;
        }
      }

      if (state.scene === 'dungeon') state.runTime += 1 / 30;

      const p = state.player;
      if (!p) return;
      if (p.invuln > 0) p.invuln--;
      if (p.hurtFlash > 0) p.hurtFlash--;
      if (p.fireCd > 0) p.fireCd--;
      if (p.skillCd > 0) p.skillCd--;
      if (p.dashCd > 0) p.dashCd--;
      if (p.rageTimer > 0) p.rageTimer--;
      if (p.slowTimer > 0) p.slowTimer--;
      if (p.recoil > 0) p.recoil = Math.max(0, p.recoil - 1.4);
      if (p.swingTimer > 0) p.swingTimer--;
      if (p.celebrateTimer > 0) p.celebrateTimer--;
      if (p.vanishTimer > 0) p.vanishTimer--;
      if (state.comboTimer > 0) { state.comboTimer--; if (state.comboTimer === 0) state.combo = 0; }
      if (state.timeField > 0) state.timeField--;
      if (state.secondSkill === 'lifeguard' && state.tick % 1800 === 0 && p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + 1);
        spawnText(p.x, p.y - 20, '+1', '#ff5252', 1.0);
      }

      // Shield regen after 4s out of combat hits (Soul Knight core mechanic)
      if (p.armorDelay > 0) p.armorDelay--;
      else if (state.mode !== 'onelife' && p.armor < p.maxArmor && state.tick % 24 === 0) {
        p.armor++;
        spawnParticles(p.x, p.y, '#9ab6cf', 4, 2, 3);
      }

      // Passive energy regen
      const eRegen = hasBuff('energy_50') ? 0.12 : 0.08;
      p.energyAcc += eRegen;
      if (p.energyAcc >= 1) {
        p.energy = Math.min(p.maxEnergy, p.energy + Math.floor(p.energyAcc));
        p.energyAcc -= Math.floor(p.energyAcc);
      }
      if (hasBuff('auto_heal') && state.tick % 240 === 0 && p.hp < p.maxHp) p.hp++;

      // Weapon swap
      if (input.swap) { p.activeSlot = p.activeSlot === 0 ? 1 : 0; bus.emit('sfx', 'swap'); }
      if (input.slot0 && p.activeSlot !== 0) { p.activeSlot = 0; bus.emit('sfx', 'swap'); }
      if (input.slot1 && p.activeSlot !== 1) { p.activeSlot = 1; bus.emit('sfx', 'swap'); }

      const room = currentRoom();
      const RW = room ? room.w : ROOM_W;
      const RH = room ? room.h : ROOM_H;

      // Movement (locked while downed)
      if (state.downed) {
        p.vx = 0; p.vy = 0;
        if (input.skill || input.fire || input.dash || input.swap) { /* ممنوع أثناء السقوط */ }
        const roomD = currentRoom();
        if (roomD) {
          let nearAlly = false;
          state.remotePlayers.forEach(function (rp) {
            if (!rp.downed && dist(rp.x, rp.y, p.x, p.y) < 80) nearAlly = true;
          });
          if (nearAlly) state.downed.reviveProgress = (state.downed.reviveProgress || 0) + 1;
          else state.downed.reviveProgress = 0;
          // شريط 2.5 ثانية من قرب الأصدقاء → إحياء فوري محلياً (والرسالة تعمم للحالة)
          if (state.downed.reviveProgress >= 75) {
            state.downed = null;
            p.hp = Math.max(1, Math.ceil(p.maxHp / 2));
            p.armor = p.maxArmor;
            spawnText(p.x, p.y - 30, 'REVIVED!', '#7ef08a', 1.3);
            bus.emit('sfx', 'heal');
            bus.emit('peerRevivedMe');
            return;
          }
        }
        return; // باقي المحاكاة تتوقف أثناء السقوط
      }

      // Movement (بلاطة الضغط تعكس اتجاه العصا مؤقتاً)
      const pPrevX = p.x, pPrevY = p.y;
      const spdMul = p.slowTimer > 0 ? 0.6 : 1.0;
      const rv = state.reverseT > 0 ? -1 : 1;
      if (p.dashTimer > 0) {
        p.x += p.dashDx;
        p.y += p.dashDy;
        p.dashTimer--;
        if (state.tick % 2 === 0) {
          state.afterimages.push({ x: p.x, y: p.y, heroId: p.heroId, skinId: p.skinId, facing: p.facing, life: 10 });
        }
      } else {
        const tx = input.moveX * rv * p.baseSpeed * spdMul * 1.45;
        const ty = input.moveY * rv * p.baseSpeed * spdMul * 1.45;
        const accel = room && room.slippery ? 0.07 : 0.35; // ice: slow drift
        p.vx += (tx - p.vx) * accel;
        p.vy += (ty - p.vy) * accel;
        p.x += p.vx;
        p.y += p.vy;
        if (Math.hypot(input.moveX, input.moveY) > 0.2) {
          p.anim += 0.22;
          bus.emit('sfx', 'step');
          // Cosmetic walk trail
          if (p.cosmetics && p.cosmetics.trailColor && state.tick % 5 === 0) {
            const tp = particlePool.acquire();
            tp.x = p.x + (Math.random() - 0.5) * 8;
            tp.y = p.y + 14 + (Math.random() - 0.5) * 6;
            tp.vx = (Math.random() - 0.5) * 0.8;
            tp.vy = -0.4;
            tp.life = 16;
            tp.maxLife = 16;
            tp.size = 4;
            tp.color = p.cosmetics.trailColor;
          }
        }
      }

      // Dash / Roll: pressing dash while stationary performs a defensive roll
      if (input.dash && p.dashCd <= 0) {
        const moving2 = Math.hypot(input.moveX, input.moveY) > 0.2;
        const da = moving2 ? Math.atan2(input.moveY, input.moveX) : p.aim;
        if (moving2) {
          p.dashDx = Math.cos(da) * 9.5;
          p.dashDy = Math.sin(da) * 9.5;
          p.dashTimer = 8;
          p.dashCd = 36;
          p.invuln = Math.max(p.invuln, 14);
        } else {
          // Roll: short hop, heavy invulnerability window
          p.dashDx = Math.cos(da) * 5.5;
          p.dashDy = Math.sin(da) * 5.5;
          p.dashTimer = 6;
          p.dashCd = 30;
          p.invuln = Math.max(p.invuln, 26);
          spawnText(p.x, p.y - 24, 'ROLL', '#5ce1ff', 0.95);
        }
        bus.emit('sfx', 'dash');
        spawnParticles(p.x, p.y, '#ffffff', 6, 2.5, 3);
      }

      p.x = clamp(p.x, TILE + p.r, RW - TILE - p.r);
      p.y = clamp(p.y, TILE + p.r, RH - TILE - p.r);
      if (room) collideObstacles(room, p, p.x - pPrevX, p.y - pPrevY);

      // Aiming: tap-to-lock > aim mode (auto / semi / manual)
      state.currentTarget = null;
      // auto-aim weakens if player stationary >1s (60 frames)
      if (!state.stationaryFrames) state.stationaryFrames = 0;
      if (Math.abs(input.moveX) + Math.abs(input.moveY) > 0.2) state.stationaryFrames = 0;
      else state.stationaryFrames++;
      const aimRange = state.stationaryFrames > 60 ? 240 : 480;

      if (room && input.tap) {
        const wtx = (input.tapX - (state._view ? state._view.ox : 0)) / Math.max(0.01, state._view ? state._view.scale : 1);
        const wty = (input.tapY - (state._view ? state._view.oy : 0)) / Math.max(0.01, state._view ? state._view.scale : 1);
        tapAim(room, wtx, wty);
      }
      const mode = state.aimMode || 'auto';
      const moving = Math.hypot(input.moveX, input.moveY) > 0.2;
      if (room && (mode === 'auto' || (mode === 'semi' && !input.touchAimActive))) {
        const tgt = acquireTarget(room, p, aimRange);
        if (tgt) {
          p.aim = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          state.currentTarget = tgt;
        } else if (moving) {
          // No enemy visible: shoot in the movement direction
          p.aim = Math.atan2(input.moveY, input.moveX);
        }
      } else if (input.touchAimActive) {
        p.aim = Math.atan2(input.touchAimY, input.touchAimX);
      } else if (worldMouseX !== undefined && worldMouseY !== undefined) {
        p.aim = Math.atan2(worldMouseY - p.y, worldMouseX - p.x);
      }
      if (Math.cos(p.aim) > 0.1) p.facing = 1;
      else if (Math.cos(p.aim) < -0.1) p.facing = -1;

      // Blade storm spin
      if (p.bladeStormTimer > 0) {
        p.bladeStormTimer--;
        if (p.bladeStormTimer % 8 === 0) {
          state.slashes.push({ x: p.x, y: p.y, ang: p.bladeStormTimer * 0.9, arc: Math.PI * 2, range: 66, color: '#ff3d5a', life: 6, maxLife: 6 });
          bus.emit('sfx', 'swing');
          if (room) {
            for (let i = room.enemies.length - 1; i >= 0; i--) {
              const e = room.enemies[i];
              if (dist(p.x, p.y, e.x, e.y) <= 68 + e.r) damageEnemy(e, 10 * p.dmgMul, Math.random() < 0.3);
            }
          }
        }
      }

      // Skill & firing
      if (state.scene === 'dungeon') {
        if (input.skill) useSkill(p);
        if (input.fire && p.fireCd <= 0) {
          fireWeapon(p, Data.getWeapon(p.weapons[p.activeSlot]));
        }
      }

      checkInteract();
      if (input.interact) doInteract();
      if (state.scene === 'dungeon') checkDoors();

      // Pet companion
      if (state.pet) {
        const pet = state.pet;
        pet.anim += 0.15;
        const dx = p.x - 28 * p.facing - pet.x;
        const dy = p.y + 10 - pet.y;
        const d = Math.hypot(dx, dy);
        if (d > 14) {
          pet.x += (dx / d) * Math.min(pet.speed, d * 0.15);
          pet.y += (dy / d) * Math.min(pet.speed, d * 0.15);
        }
        if (pet.atkCd > 0) pet.atkCd--;
        if (state.scene === 'dungeon' && room && room.enemies.length > 0 && pet.atkCd <= 0) {
          let near = null, nd = 210;
          for (const e of room.enemies) {
            const ed = dist(pet.x, pet.y, e.x, e.y);
            if (ed < nd) { nd = ed; near = e; }
          }
          if (near) {
            const a = Math.atan2(near.y - pet.y, near.x - pet.x);
            const b = bulletPool.acquire();
            b.x = pet.x; b.y = pet.y;
            b.vx = Math.cos(a) * 8.5; b.vy = Math.sin(a) * 8.5;
            b.dmg = pet.dmg; b.r = 4; b.life = 45; b.maxLife = 45;
            b.owner = 'player'; b.color = '#ffe58a';
            pet.atkCd = 38;
          }
        }
      }

      // Turrets
      for (let i = state.turrets.length - 1; i >= 0; i--) {
        const t = state.turrets[i];
        t.life--;
        if (t.life <= 0) { state.turrets.splice(i, 1); continue; }
        t.atkCd--;
        if (room && room.enemies.length > 0 && t.atkCd <= 0) {
          const e = room.enemies[0];
          const a = Math.atan2(e.y - t.y, e.x - t.x);
          const b = bulletPool.acquire();
          b.x = t.x; b.y = t.y; b.vx = Math.cos(a) * 10; b.vy = Math.sin(a) * 10;
          b.dmg = (t.dmg || 7) * p.dmgMul; b.r = 4; b.life = 60; b.maxLife = 60;
          b.owner = 'player'; b.color = '#ffd54f';
          t.atkCd = 16;
        }
      }

      // Skeleton minions (friendly ranged fighters)
      for (let i = state.minions.length - 1; i >= 0; i--) {
        const m = state.minions[i];
        m.life--;
        if (m.life <= 0) { spawnParticles(m.x, m.y, '#ce93d8', 8, 2.5, 3); state.minions.splice(i, 1); continue; }
        const mdx = p.x - 34 * p.facing - m.x;
        const mdy = p.y + 16 - m.y;
        const md = Math.hypot(mdx, mdy);
        if (md > 18) { m.x += (mdx / md) * 2.4; m.y += (mdy / md) * 2.4; }
        m.atkCd--;
        if (room && room.enemies.length > 0 && m.atkCd <= 0 && p.vanishTimer <= 0) {
          let near = null, nd = 240;
          for (const e of room.enemies) {
            const ed = dist(m.x, m.y, e.x, e.y);
            if (ed < nd) { nd = ed; near = e; }
          }
          if (near) {
            const a = Math.atan2(near.y - m.y, near.x - m.x);
            const b = bulletPool.acquire();
            b.x = m.x; b.y = m.y;
            b.vx = Math.cos(a) * 8; b.vy = Math.sin(a) * 8;
            b.dmg = m.dmg; b.r = 4; b.life = 50; b.maxLife = 50;
            b.owner = 'player'; b.color = '#ce93d8';
            m.atkCd = 26;
          }
        }
      }

      // Bullets
      bulletPool.forEach((b, idx) => {
        // Sticky bombs follow their host, then detonate
        if (b.stuckTo) {
          const host = b.stuckTo;
          if (host.hp <= 0 || room.enemies.indexOf(host) < 0) b.stuckTo = null;
          else { b.x = host.x + b.stickDX; b.y = host.y + b.stickDY; }
          b.fuse--;
          if (b.fuse <= 0) {
            spawnParticles(b.x, b.y, '#ff9100', 20, 5, 5);
            state.fxAnims.push({ kind: 'explosion', x: b.x, y: b.y, life: 12, maxLife: 12, size: 100 });
            addShake(5, 8);
            bus.emit('sfx', 'explosion');
            if (room) room.enemies.forEach((e) => {
              if (dist(b.x, b.y, e.x, e.y) <= 84) damageEnemy(e, Math.round(b.dmg * 1.6), false);
            });
            const pp = state.player;
            if (pp && dist(b.x, b.y, pp.x, pp.y) < 84) damagePlayer(1);
            bulletPool.releaseAt(idx);
            return;
          }
          b.life = Math.max(b.life, 2);
          return;
        }
        // Returning spears: halfway out they steer back and hit on the return pass
        if (b.returning && b.life < b.maxLife / 2) {
          const ang = Math.atan2(p.y - b.y, p.x - b.x);
          b.vx = Math.cos(ang) * 8.5;
          b.vy = Math.sin(ang) * 8.5;
          if (dist(b.x, b.y, p.x, p.y) < p.r + b.r + 4) {
            bulletPool.releaseAt(idx);
            return;
          }
        }
        b.x += b.vx;
        b.y += b.vy;
        b.life--;
        if (b.life <= 0 || b.x < TILE || b.x > RW - TILE || b.y < TILE || b.y > RH - TILE) {
          if (b.explosive && b.owner === 'player' && room) {
            spawnParticles(b.x, b.y, '#ff7043', 14, 4, 4);
            addShake(4, 6);
            room.enemies.forEach((e) => {
              if (dist(b.x, b.y, e.x, e.y) <= b.explosive) damageEnemy(e, b.dmg, false);
            });
          }
          bulletPool.releaseAt(idx);
          return;
        }

        // Bullets stop on walls-of-room handled above; check obstacles now
        if (room) {
          // جدران قالب الغرفة تسد الرصاص (رحمة 4 إطارات لرصاص الأعداء المنطلق من الجدار)
          if (room.floor && room.floor.length) {
            const age = b.maxLife - b.life;
            if (!(b.owner === 'enemy' && age < 4) &&
                !tileWalkable(room, Math.floor(b.x / TILE), Math.floor(b.y / TILE))) {
              spawnParticles(b.x, b.y, b.color || '#cfd8e0', 3, 2, 3);
              bulletPool.releaseAt(idx);
              return;
            }
          }
          const obResult = hitObstacle(room, b.x, b.y);
          if (obResult) {
            bulletPool.releaseAt(idx);
            return;
          }
        }

        if (b.owner === 'enemy') {
          if (state.mode === 'towerdef' && state.crystal && state.crystal.hp > 0 && dist(b.x, b.y, state.crystal.x, state.crystal.y) < state.crystal.r + b.r) {
            state.crystal.hp -= b.dmg;
            spawnParticles(state.crystal.x, state.crystal.y, '#42f5ff', 6, 3, 3);
            if (state.crystal.hp <= 0) {
              state.crystal.hp = 0;
              state.scene = 'gameover';
              bus.emit('sfx', 'defeat');
              bus.emit('gameover', { kills: state.kills, coins: state.runCoins, gems: state.runGems, time: state.runTime, bossKills: state.bossKills, worldIdx: state.worldIdx, stageNum: state.stageNum, roomsCleared: state.roomsCleared, stagesCleared: state.stagesCleared, endlessWave: state.endlessWave, crystalDestroyed: true });
            }
            bulletPool.releaseAt(idx);
            return;
          }
          if (dist(b.x, b.y, p.x, p.y) < p.r + b.r) {
            damagePlayer(b.dmg);
            bulletPool.releaseAt(idx);
          }
        } else if (room) {
          for (let i = room.enemies.length - 1; i >= 0; i--) {
            const e = room.enemies[i];
            if (b.hitIds && b.hitIds.indexOf(e.id) >= 0) continue;
            if (dist(b.x, b.y, e.x, e.y) < e.r + b.r) {
              const ka = Math.atan2(b.vy, b.vx);
              if (b.sticky && !b.stuckTo) {
                b.stuckTo = e;
                b.stickDX = b.x - e.x;
                b.stickDY = b.y - e.y;
                damageEnemy(e, Math.round(b.dmg * 0.5), false);
                bus.emit('sfx', 'fuse');
                return;
              }
              damageEnemy(e, b.dmg, b.crit, Math.cos(ka) * 4, Math.sin(ka) * 4, { slow: b.slow, freeze: b.freeze, dot: b.dot, lifesteal: b.lifesteal });
              if (b.explosive) {
                spawnParticles(b.x, b.y, b.color, 14, 4.2, 4);
                addShake(4, 5);
                room.enemies.forEach((o) => {
                  if (o !== e && dist(b.x, b.y, o.x, o.y) <= b.explosive) damageEnemy(o, b.dmg * 0.7, false);
                });
              }
              if (b.pull) {
                room.enemies.forEach((o) => {
                  const d = dist(b.x, b.y, o.x, o.y);
                  if (d < b.pull && d > 1) {
                    o.x += ((b.x - o.x) / d) * 26;
                    o.y += ((b.y - o.y) / d) * 26;
                  }
                });
              }
              if (b.chain > 0) {
                let chained = 0;
                for (const o of room.enemies) {
                  if (o !== e && chained < b.chain && dist(e.x, e.y, o.x, o.y) < 120) {
                    damageEnemy(o, b.dmg * 0.65, false);
                    spawnParticles(o.x, o.y, '#ffea00', 5, 2.5, 3);
                    chained++;
                  }
                }
              }
              if (b.pierce) {
                b.hitIds = b.hitIds || [];
                b.hitIds.push(e.id);
              } else {
                bulletPool.releaseAt(idx);
                break;
              }
            }
          }
        }
      });

      // Enemies + wave logic
      if (state.scene === 'dungeon' && room) {
        updateWaves(room);
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e.hp <= 0) { room.enemies.splice(i, 1); continue; }
          if (e.despawned) { room.enemies.splice(i, 1); continue; }
          updateEnemy(e, p, room);
          if (e.hp <= 0) room.enemies.splice(i, 1);
        }
        separateEnemies(room);
        updateTraps(room);
      }

      // Hazards (boss AoE): دائرة حمراء تحذيرية ثم ضرر — القنابل/الصخور تنفجر مرة واحدة
      for (let i = state.hazards.length - 1; i >= 0; i--) {
        const h = state.hazards[i];
        h.life--;
        if (h.timer > 0) { h.timer--; if (h.timer === 0 && (h.bomb || h.drop)) detonateHazard(h); }
        else if (!(h.bomb || h.drop) && dist(p.x, p.y, h.x, h.y) < h.r && state.tick % 18 === 0) damagePlayer(BAL.trapDamageNormal || 2);
        if (h.life <= 0) state.hazards.splice(i, 1);
      }
      // Shockwave rings: حلقة صخرية تتوسع من نقطة الارتطام — تُتفادى بالاندفاع (Shadow Dash)
      for (let i = state.rings.length - 1; i >= 0; i--) {
        const rg = state.rings[i];
        rg.r += rg.speed;
        if (Math.abs(dist(p.x, p.y, rg.x, rg.y) - rg.r) < 16 && p.dashTimer <= 0) damagePlayer(rg.dmg || 2);
        if (rg.r >= rg.maxR) state.rings.splice(i, 1);
      }
      // Lobbed bombs (Barrel Bomber): قنبلة مقذوفة بدائرة تحذير حمراء وفتيل 1.5 ثانية
      for (let i = state.bombs.length - 1; i >= 0; i--) {
        const b = state.bombs[i];
        if (b.fly > 0) {
          b.fly--;
          const prog = 1 - b.fly / b.flyMax;
          b.x = b.sx + (b.tx - b.sx) * prog;
          b.y = b.sy + (b.ty - b.sy) * prog - Math.sin(prog * Math.PI) * 60;
          if (b.fly === 0) { b.x = b.tx; b.y = b.ty; }
          continue;
        }
        b.fuse--;
        if (b.fuse <= 0) {
          detonateHazard({ x: b.x, y: b.y, r: b.r, dmg: b.dmg, color: '#ff9100', bomb: true, life: 1 });
          state.bombs.splice(i, 1);
        }
      }

      // Orbs (magnet pickup)
      const magRange = hasBuff('magnet') ? 220 : 95;
      for (let i = state.orbs.length - 1; i >= 0; i--) {
        const o = state.orbs[i];
        o.life--;
        const d = dist(o.x, o.y, p.x, p.y);
        if (d < magRange) {
          o.x += ((p.x - o.x) / Math.max(1, d)) * 5.2;
          o.y += ((p.y - o.y) / Math.max(1, d)) * 5.2;
        }
        if (d < p.r + 12) {
          if (o.kind === 'coin') {
            let gain = o.val * (state.coinMul || 1);
            if (state.secondSkill === 'scavenge') gain = Math.ceil(gain * 1.1);
            gain = Math.ceil(gain);
            state.runCoins += gain;
            bus.emit('sfx', 'coin');
            bus.emit('coinsGained', gain);
          }
          else if (o.kind === 'gem') { state.runGems += o.val; bus.emit('sfx', 'coin'); bus.emit('gemsGained', o.val); }
          else if (o.kind === 'energy') { p.energy = Math.min(p.maxEnergy, p.energy + o.val); bus.emit('sfx', 'energy'); }
          else if (o.kind === 'heart') { p.hp = Math.min(p.maxHp, p.hp + o.val); bus.emit('sfx', 'heal'); }
          state.orbs.splice(i, 1);
          continue;
        }
        if (o.life <= 0) state.orbs.splice(i, 1);
      }

      // FX
      particlePool.forEach((pt, idx) => {
        pt.x += pt.vx; pt.y += pt.vy;
        pt.vx *= 0.9; pt.vy *= 0.9;
        pt.life--;
        if (pt.life <= 0) particlePool.releaseAt(idx);
      });
      textPool.forEach((t, idx) => {
        t.y += t.vy; t.life--;
        if (t.life <= 0) textPool.releaseAt(idx);
      });
      for (let i = state.slashes.length - 1; i >= 0; i--) {
        state.slashes[i].life--;
        if (state.slashes[i].life <= 0) state.slashes.splice(i, 1);
      }
      for (let i = state.afterimages.length - 1; i >= 0; i--) {
        state.afterimages[i].life--;
        if (state.afterimages[i].life <= 0) state.afterimages.splice(i, 1);
      }
      for (let i = state.fxAnims.length - 1; i >= 0; i--) {
        state.fxAnims[i].life--;
        if (state.fxAnims[i].life <= 0) state.fxAnims.splice(i, 1);
      }
    }

    return {
      ROOM_W, ROOM_H, TILE, ROOM_COLS, ROOM_ROWS, STAGES_PER_WORLD,
      state, bus, hubNPCs,
      bulletPool, particlePool, textPool,
      currentRoom, enterHub, startRun, enterStage, enterBiome, advanceStage, goToNextStage, loadRoom,
      step, pickBuff, doInteract, damagePlayer, damageEnemy,
      startWave, dropRewardBurst, hitObstacle, explodeBomber, updateWaves, hasLineOfSight, acquireTarget, tapAim, checkGate, rollRoomEvent, enterArena,
      validSpawnPos, spawnTileOk, tileWalkable, collideObstacles,
      applyNetSnapshot, reviveMe
    };
  }

  if (isNode) {
    module.exports = { createSKEngine, ROOM_W, ROOM_H, TILE };
  } else {
    root.DL = root.DL || {};
    root.DL.createSKEngine = createSKEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
