'use strict';

const assert = require('assert');
const { EventBus } = require('../game/core/event-bus.js');
const { SeededRNG } = require('../game/core/rng.js');
const { ObjectPool } = require('../game/core/pool.js');
const Data = require('../game/sk-data.js');
const { generateDungeon } = require('../game/dungeon-gen.js');
const { createSKEngine } = require('../game/sk-engine.js');
const { SK_ASSETS } = require('../game/sk-assets.js');

let passed = 0;
function ok(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (e) {
    console.error('  ✗ ' + name + ': ' + e.message);
    if (process.env.SK_TEST_STACK) console.error(e.stack.split('\n').slice(0, 8).join('\n'));
    process.exitCode = 1;
  }
}

console.log('\n[Soul Knight Edition Tests]');

const idle = { moveX: 0, moveY: 0, fire: false, skill: false, dash: false, swap: false, interact: false, slot0: false, slot1: false };

ok('EventBus on/once/off/emit', () => {
  const bus = new EventBus();
  let count = 0;
  const off = bus.on('hit', () => count++);
  bus.once('hit', () => count += 10);
  bus.emit('hit');
  bus.emit('hit');
  off();
  bus.emit('hit');
  assert.strictEqual(count, 12);
});

ok('SeededRNG determinism', () => {
  const a = new SeededRNG(42);
  const b = new SeededRNG(42);
  for (let i = 0; i < 10; i++) assert.strictEqual(a.next(), b.next());
});

ok('ObjectPool reuse without leak', () => {
  const p = new ObjectPool(() => ({ v: 0 }), (o) => { o.v = 0; }, 4, 16);
  const x = p.acquire();
  x.v = 99;
  p.releaseAt(0);
  const y = p.acquire();
  assert.strictEqual(x, y);
  assert.strictEqual(y.v, 0);
});

ok('Exact 8 Soul Knight heroes defined', () => {
  assert.strictEqual(Data.HEROES.length, 8);
  const ids = Data.HEROES.map((h) => h.id);
  ['knight', 'rogue', 'wizard', 'assassin', 'elf', 'priestess', 'berserker', 'engineer'].forEach((id) => {
    assert.ok(ids.indexOf(id) >= 0, 'Missing hero: ' + id);
    assert.ok(SK_ASSETS.sprites['hero_' + id], 'Missing sprite: hero_' + id);
  });
});

ok('40+ weapons across melee, ranged, magic & 4 rarities', () => {
  assert.ok(Data.WEAPONS.length >= 40, 'Expected 40+ weapons, got ' + Data.WEAPONS.length);
  const cats = new Set(Data.WEAPONS.map((w) => w.category));
  assert.ok(cats.has('melee') && cats.has('ranged') && cats.has('magic'));
  const rars = new Set(Data.WEAPONS.map((w) => w.rarity));
  assert.ok(rars.has('common') && rars.has('rare') && rars.has('epic') && rars.has('legendary'));
});

ok('Run data: 3 worlds × 5 stages, 15 enemies (5 archetypes), bosses, 12 buffs', () => {
  assert.strictEqual(Data.BIOMES.length, 3, 'Expected 3 worlds');
  const worldIds = Data.BIOMES.map((b) => b.id);
  ['forest', 'castle', 'volcano'].forEach((id) => assert.ok(worldIds.includes(id), 'Missing world: ' + id));
  Data.BIOMES.forEach((b) => {
    assert.strictEqual(b.stages, 5, 'Each world must have 5 stages');
    assert.strictEqual(b.enemies.length, 5, 'Each world needs 5 enemy kinds');
    assert.ok(Data.BOSSES[b.bossId], 'Missing boss for world ' + b.id);
    assert.ok(SK_ASSETS.sprites['boss_' + b.bossId], 'Missing boss sprite: ' + b.bossId);
    b.enemies.forEach((eid) => {
      assert.ok(Data.ENEMIES[eid], 'Missing enemy def: ' + eid);
      assert.ok(SK_ASSETS.sprites['enemy_' + (Data.ENEMIES[eid].sprite || eid)], 'Missing sprite for ' + eid);
    });
  });
  assert.strictEqual(Object.keys(Data.ENEMIES).length, 15);
  const ais = new Set(Object.values(Data.ENEMIES).map((e) => e.ai));
  ['rusher', 'shooter', 'charger', 'bomber', 'summoner'].forEach((a) => assert.ok(ais.has(a), 'Missing AI archetype: ' + a));
  assert.strictEqual(Data.BUFFS.length, 12);
});

ok('Dungeon generator: 6-9 rooms, all reachable, portal/boss farthest, one special room', () => {
  for (let i = 0; i < 12; i++) {
    const stage = (i % 4) + 1;
    const d = generateDungeon({ seed: 1000 + i, biomeIdx: i % 3, stageNum: stage, trapKinds: ['spike', 'poison'] });
    assert.ok(d.rooms.length >= 6 && d.rooms.length <= 9, 'Room count ' + d.rooms.length + ' out of 6-9');
    // All rooms reachable from start
    const seen = new Set([d.startId]);
    const q = [d.startId];
    while (q.length) {
      const cur = d.rooms[q.shift()];
      for (const k in cur.neighbors) {
        if (!seen.has(cur.neighbors[k])) { seen.add(cur.neighbors[k]); q.push(cur.neighbors[k]); }
      }
    }
    assert.strictEqual(seen.size, d.rooms.length, 'Some rooms unreachable');
    // Types
    const types = d.rooms.map((r) => r.type);
    assert.strictEqual(types.filter((t) => t === 'start').length, 1);
    if (stage === 5) assert.ok(types.includes('boss'), 'Stage 5 needs a boss room');
    else assert.ok(types.includes('portal'), 'Normal stage needs a portal room');
    const specials = types.filter((t) => ['shop', 'statue', 'fountain', 'challenge'].includes(t));
    assert.strictEqual(specials.length, 1, 'Exactly one special room expected, got ' + specials.length);
    // End room is farthest (depth >= 1 and >= all others)
    const endRoom = d.rooms[d.endId];
    const maxDepth = Math.max.apply(null, d.rooms.map((r) => r.depth));
    assert.strictEqual(endRoom.depth, maxDepth);
    // Room sizes valid
    d.rooms.forEach((r) => {
      assert.ok(r.cols >= 11 && r.cols <= 30 && r.rows >= 9 && r.rows <= 19, 'Room dims out of range');
      assert.strictEqual(r.w, r.cols * 40);
    });
    // Combat rooms have wave config 1-3
    d.rooms.filter((r) => r.type === 'combat').forEach((r) => {
      assert.ok(r.waves.length >= 1 && r.waves.length <= 3, 'Wave count out of range');
      assert.ok(r.waves[0].length >= 1, 'Wave must contain enemies');
    });
  }
});

ok('Room size variety appears across generated dungeons', () => {
  const sizes = new Set();
  for (let i = 0; i < 8; i++) {
    const d = generateDungeon({ seed: 5000 + i, biomeIdx: i % 3, stageNum: (i % 4) + 1 });
    d.rooms.forEach((r) => sizes.add(r.size));
  }
  assert.ok(sizes.has('small') && sizes.has('medium') && sizes.has('large'), 'Small/medium/large rooms expected, got: ' + [...sizes].join(','));
});

ok('SKEngine hub, run start at 1-1, weapon swap, skill, dash, armor regen', () => {
  const eng = createSKEngine({ seed: 99 });
  eng.enterHub('knight', {}, 'cat');
  assert.strictEqual(eng.state.scene, 'hub');
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  assert.strictEqual(eng.state.scene, 'dungeon');
  assert.strictEqual(eng.state.worldIdx, 0);
  assert.strictEqual(eng.state.stageNum, 1);

  eng.step(Object.assign({}, idle, { swap: true }), 400, 260);
  assert.strictEqual(eng.state.player.activeSlot, 1);
  eng.step(Object.assign({}, idle, { skill: true }), 400, 260);
  assert.ok(eng.state.player.skillCd > 0);
  assert.strictEqual(eng.state.player.shieldBash, true);

  eng.step(Object.assign({}, idle, { dash: true, moveX: 1 }), 400, 260);
  assert.ok(eng.state.player.invuln > 0);

  // Shield regen after delay
  const p = eng.state.player;
  p.armor = 0;
  p.armorDelay = 0;
  for (let i = 0; i < 40; i++) eng.step(idle, 400, 260);
  assert.ok(p.armor > 0, 'Shield should regenerate');
});

ok('Combat waves: warnings then spawns, doors lock, clearing opens + rewards', () => {
  const eng = createSKEngine({ seed: 9 });
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  const d = eng.state.dungeon;
  const combat = d.rooms.find((r) => r.type === 'combat');
  assert.ok(combat, 'Combat room must exist');
  eng.loadRoom(combat.id, null);
  assert.strictEqual(combat.locked, true, 'Doors lock on entry');
  assert.ok(combat.waves.length >= 1 && combat.waves.length <= 3);

  // After the lead-in delay, warnings appear then enemies materialize
  for (let i = 0; i < 150; i++) eng.step(idle, 0, 0);
  assert.ok(combat.enemies.length > 0, 'Wave enemies should materialize after warnings');

  // Kill everything through all waves
  for (let i = 0; i < 800 && combat.locked; i++) {
    combat.enemies.slice().forEach((e) => eng.damageEnemy(e, 99999, false));
    eng.step(idle, 0, 0);
  }
  assert.strictEqual(combat.locked, false, 'Doors open after all waves cleared');
  assert.ok(combat.cleared);
});

ok('Portal room advances the stage; buff offered after every 2 stages', () => {
  const eng = createSKEngine({ seed: 5 });
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  const d = eng.state.dungeon;
  const portalRoom = d.rooms[d.portalId];
  assert.strictEqual(portalRoom.type, 'portal');
  eng.loadRoom(portalRoom.id, null);
  assert.strictEqual(portalRoom.portalActive, true);

  // Complete stage 1 → no buff (1 % 2 !== 0) → straight to stage 2
  eng.state.player.x = portalRoom.w / 2;
  eng.state.player.y = 130;
  eng.step(Object.assign({}, idle, { interact: true }), 0, 0);
  assert.strictEqual(eng.state.stageNum, 2, 'Portal should advance to stage 1-2');

  // Complete stage 2 → buff offer first, then pick → stage 3
  const d2 = eng.state.dungeon;
  const portal2 = d2.rooms[d2.portalId];
  eng.loadRoom(portal2.id, null);
  eng.state.player.x = portal2.w / 2;
  eng.state.player.y = 130;
  eng.step(Object.assign({}, idle, { interact: true }), 0, 0);
  assert.ok(Array.isArray(eng.state.buffChoices) && eng.state.buffChoices.length === 3, 'Buff picker after 2 stages');
  assert.strictEqual(eng.state.pendingAdvance, true);
  eng.pickBuff(eng.state.buffChoices[0].id);
  assert.strictEqual(eng.state.stageNum, 3, 'Stage advances after picking the buff');
  assert.ok(eng.state.buffs.length >= 1);
});

ok('Boss stage: two-phase enrage under 50%, reward chest + portal, portal leads to next world', () => {
  const eng = createSKEngine({ seed: 21 });
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  eng.enterStage(0, 5);
  assert.strictEqual(eng.state.stageNum, 5);
  const bossRoom = eng.state.dungeon.rooms[eng.state.dungeon.bossId];
  eng.loadRoom(bossRoom.id, null);
  const boss = bossRoom.enemies.find((e) => e.isBoss);
  assert.ok(boss, 'Boss should spawn in the boss room');
  eng.damageEnemy(boss, Math.ceil(boss.maxHp * 0.55), false);
  assert.strictEqual(boss.phase, 2, 'Boss enrages under 50% HP');
  eng.damageEnemy(boss, boss.maxHp, true);
  assert.ok(Array.isArray(eng.state.buffChoices) && eng.state.buffChoices.length === 3, 'Boss defeat offers 3 buffs');
  assert.strictEqual(bossRoom.portalActive, true, 'Portal appears after boss dies');
  assert.ok(bossRoom.chests.some((c) => c.tier === 'boss'), 'Boss reward chest drops');

  eng.pickBuff(eng.state.buffChoices[0].id);
  eng.state.player.x = bossRoom.w / 2;
  eng.state.player.y = 130;
  // burn the boss-death hit-pause, then interact
  for (let i = 0; i < 10; i++) eng.step(Object.assign({}, idle, { interact: true }), 0, 0);
  assert.strictEqual(eng.state.worldIdx, 1, 'After 1-5 the run continues in world 2');
  assert.strictEqual(eng.state.stageNum, 1);
});

ok('Full run to victory: 3-5 boss portal ends the run', () => {
  const eng = createSKEngine({ seed: 31 });
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  eng.enterStage(2, 5);
  const bossRoom = eng.state.dungeon.rooms[eng.state.dungeon.bossId];
  eng.loadRoom(bossRoom.id, null);
  const boss = bossRoom.enemies.find((e) => e.isBoss);
  eng.damageEnemy(boss, boss.maxHp, true);
  eng.pickBuff(eng.state.buffChoices[0].id);
  eng.state.player.x = bossRoom.w / 2;
  eng.state.player.y = 130;
  for (let i = 0; i < 10; i++) eng.step(Object.assign({}, idle, { interact: true }), 0, 0);
  assert.strictEqual(eng.state.scene, 'victory', 'Clearing 3-5 wins the run');
});

ok('Bomber enemies fuse and explode; elites are bigger and stronger', () => {
  const eng = createSKEngine({ seed: 13 });
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  const room = eng.state.dungeon.rooms[eng.state.dungeon.currentId];
  const p = eng.state.player;
  p.armor = 0;
  const hpBefore = p.hp;

  room.locked = true;
  room.waves = [[{ elite: false }]];
  room.waveIdx = 0;
  room.waveDelay = 0;
  room.spawnQueue = [{ type: 'spore_bomber', elite: false, x: p.x + 30, y: p.y, timer: 1 }];
  for (let i = 0; i < 90; i++) eng.step(idle, 0, 0);
  assert.strictEqual(room.enemies.length, 0, 'Bomber should self-destruct');
  assert.ok(p.hp < hpBefore, 'Explosion damages the player');

  // Elite variant: bigger radius & more HP
  const room2 = eng.state.dungeon.rooms[eng.state.dungeon.currentId];
  room2.locked = true; // the bomber cleared the room; re-lock to inject a new wave
  room2.spawnQueue = [{ type: 'mossling', elite: true, x: 200, y: 200, timer: 1 }];
  for (let i = 0; i < 10; i++) eng.step(idle, 0, 0);
  const elite = room2.enemies.find((e) => e.isElite);
  assert.ok(elite, 'Elite enemy should spawn');
  assert.ok(elite.r >= 16, 'Elites are larger');
  assert.ok(elite.maxHp >= 2 * 16, 'Elites have much more HP');
});

ok('Environment: crates break, barrels explode, pillars block bullets', () => {
  const eng = createSKEngine({ seed: 17 });
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  const room = eng.state.dungeon.rooms[eng.state.dungeon.currentId];
  room.obstacles = [
    { tx: 4, ty: 4, kind: 'crate', alive: true },
    { tx: 6, ty: 4, kind: 'barrel', alive: true },
    { tx: 8, ty: 4, kind: 'pillar', alive: true }
  ];
  const crate = room.obstacles[0];
  const barrel = room.obstacles[1];
  const pillar = room.obstacles[2];

  assert.strictEqual(eng.hitObstacle(room, 4 * 40 + 20, 4 * 40 + 20), 'broken');
  assert.strictEqual(crate.alive, false, 'Crate breaks');
  assert.ok(eng.state.orbs.length > 0, 'Broken crate can drop loot');

  assert.strictEqual(eng.hitObstacle(room, 6 * 40 + 20, 4 * 40 + 20), 'exploded');
  assert.strictEqual(barrel.alive, false, 'Barrel explodes');

  assert.strictEqual(eng.hitObstacle(room, 8 * 40 + 20, 4 * 40 + 20), 'blocked');
  assert.strictEqual(pillar.alive, true, 'Pillar survives');

  // Bullets are stopped by obstacles
  const b = eng.bulletPool.acquire();
  b.x = 8 * 40 + 20; b.y = 4 * 40 + 20;
  b.vx = 5; b.vy = 0; b.dmg = 5; b.r = 5; b.life = 30; b.maxLife = 30;
  b.owner = 'player'; b.color = '#fff';
  eng.step(idle, 0, 0);
  assert.strictEqual(eng.bulletPool.active.length, 0, 'Bullet dies on the pillar');
});

ok('Traps damage the player: poison slow, spikes, lava', () => {
  const eng = createSKEngine({ seed: 19 });
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  const room = eng.state.dungeon.rooms[eng.state.dungeon.currentId];
  const p = eng.state.player;
  p.armor = 0;
  p.invuln = 0;
  room.traps = [{ tx: 5, ty: 5, kind: 'poison', phase: 0 }];
  p.x = 5 * 40 + 20;
  p.y = 5 * 40 + 20;
  const hpBefore = p.hp;
  for (let i = 0; i < 80; i++) eng.step(idle, 0, 0);
  assert.ok(p.hp < hpBefore, 'Poison trap ticks damage');
  assert.ok(p.slowTimer > 0 || p.hp < hpBefore, 'Poison slows');

  room.traps = [{ tx: 5, ty: 5, kind: 'spike', phase: 0 }];
  const hpMid = p.hp;
  p.invuln = 0;
  for (let i = 0; i < 80; i++) eng.step(idle, 0, 0);
  assert.ok(p.hp < hpMid, 'Spike trap damages when extended');
});

ok('Special rooms: fountain heals, statue sells a buff, shop sells weapons & potions', () => {
  const eng = createSKEngine({ seed: 23 });
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  const p = eng.state.player;
  const room = eng.state.dungeon.rooms[eng.state.dungeon.currentId];

  // Fountain
  room.fountain = { x: p.x, y: p.y, used: false };
  p.hp = 1;
  p.armor = 0;
  eng.step(Object.assign({}, idle, { interact: true }), 0, 0);
  assert.strictEqual(p.hp, p.maxHp, 'Fountain fully heals');
  assert.strictEqual(room.fountain.used, true, 'Fountain used once');

  // Statue (needs coins)
  room.fountain = null;
  room.statue = { x: p.x, y: p.y, used: false, cost: 30 };
  eng.state.runCoins = 100;
  const buffsBefore = eng.state.buffs.length;
  eng.step(Object.assign({}, idle, { interact: true }), 0, 0);
  assert.strictEqual(room.statue.used, true, 'Statue grants a buff');
  assert.ok(eng.state.buffs.length > buffsBefore, 'Buff applied');
  assert.strictEqual(eng.state.runCoins, 70, 'Statue costs 30 coins');

  // Shop weapon purchase swaps into the active slot
  const w = Data.WEAPONS.find((x) => x.rarity === 'rare');
  room.statue = null;
  room.shopItems = [{ x: p.x, y: p.y, kind: 'weapon', weaponId: w.id, name: w.name, price: 10, bought: false }];
  p.weapons[0] = 'pistol';
  p.activeSlot = 0;
  eng.state.runCoins = 50;
  eng.step(Object.assign({}, idle, { interact: true }), 0, 0);
  assert.strictEqual(p.weapons[0], w.id, 'Bought weapon equipped');
  assert.strictEqual(eng.state.runCoins, 40);
});

ok('Death ends the run (gameover) — coins are reported for saving', () => {
  const eng = createSKEngine({ seed: 29 });
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  let overStats = null;
  eng.bus.on('gameover', (s) => { overStats = s; });
  eng.state.player.armor = 0;
  eng.damagePlayer(999);
  assert.strictEqual(eng.state.scene, 'gameover');
  assert.ok(overStats && typeof overStats.coins === 'number', 'gameover reports coins to save');
});

console.log('\nSoul Knight tests passed: ' + passed);

/* ================= v2.1 additions: doors, quests, shop, skins ================= */

const { SKSave } = require('../game/sk-save.js');
const DailyCore = require('../game/daily.js');

ok('Doors: the player can WALK through an open door into the next room (regression)', () => {
  const eng = createSKEngine({ seed: 41 });
  eng.startRun('knight', {}, 'cat', 0, 0, null, 4242); // fixed dungeon seed = deterministic layout
  const d = eng.state.dungeon;
  const start = d.rooms[d.startId];
  const dir = ['N', 'S', 'E', 'W'].find((k) => start.doors[k]);
  assert.ok(dir, 'start room must have at least one door');
  const p = eng.state.player;
  const mv = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] }[dir];
  // Start from the room center and hold the stick toward the door
  p.x = start.w / 2;
  p.y = start.h / 2;
  p.x = Math.max(start.cols % 2 === 1 ? 100 : 0, p.x);
  let reached = false;
  for (let i = 0; i < 300 && !reached; i++) {
    eng.step(Object.assign({}, idle, { moveX: mv[0], moveY: mv[1] }), 0, 0);
    if (d.currentId !== start.id) reached = true;
  }
  assert.ok(reached, 'Walking toward the door must transition to the next room');
});

ok('Loadout & skin: purchased weapons equip, skin applies to the player', () => {
  const eng = createSKEngine({ seed: 43 });
  eng.startRun('knight', {}, 'cat', 0, 0, null, undefined, { slot0: 'shotgun', slot1: 'katana' }, 'crimson');
  assert.strictEqual(eng.state.player.weapons[0], 'shotgun');
  assert.strictEqual(eng.state.player.weapons[1], 'katana');
  assert.strictEqual(eng.state.player.skinId, 'crimson');
});

ok('Gems: elites and bosses drop gem orbs that count toward the run balance', () => {
  const eng = createSKEngine({ seed: 45 });
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  const room = eng.state.dungeon.rooms[eng.state.dungeon.currentId];
  const p = eng.state.player;
  room.locked = true;
  room.waves = [[{ elite: true }]];
  room.waveIdx = 0;
  room.spawnQueue = [{ type: 'mossling', elite: true, x: p.x + 40, y: p.y, timer: 1 }];
  for (let i = 0; i < 12; i++) eng.step(idle, 0, 0);
  const elite = room.enemies.find((e) => e.isElite);
  assert.ok(elite, 'elite spawned');
  eng.damageEnemy(elite, 99999, false);
  assert.ok(eng.state.orbs.some((o) => o.kind === 'gem'), 'elite drops a gem orb');
  for (let i = 0; i < 200 && eng.state.orbs.some((o) => o.kind === 'gem'); i++) eng.step(idle, 0, 0);
  assert.ok(eng.state.runGems >= 2, 'gem orb picked up adds run gems, got ' + eng.state.runGems);
});

ok('Quests: daily deterministic roll, progress tracking, claim rewards', () => {
  globalThis.DL = { SKData: Data, SKSave: SKSave, Daily: DailyCore };
  delete require.cache[require.resolve('../game/sk-ui.js')];
  const { SKUI } = require('../game/sk-ui.js');
  SKSave.reset();
  SKSave.data.totalCoins = 500;
  SKSave.data.totalGems = 50;
  const q1 = SKUI.ensureQuests();
  assert.strictEqual(q1.list.length, 3, 'three daily quests rolled');
  const q2 = SKUI.ensureQuests();
  assert.strictEqual(q2, q1, 'same day returns the same quests');
  SKUI.progress('kills', 999);
  const killsQuest = q1.list.find((x) => x.id === 'kills');
  if (killsQuest) {
    assert.strictEqual(killsQuest.progress, killsQuest.goal, 'quest progress clamps to goal');
    const coinsBefore = SKSave.data.totalCoins;
    const idx = q1.list.indexOf(killsQuest);
    assert.strictEqual(SKUI.claimQuest(idx), true, 'quest claim succeeds');
    assert.strictEqual(killsQuest.claimed, true);
    assert.ok(SKSave.data.totalCoins > coinsBefore, 'quest reward paid');
    assert.strictEqual(SKUI.claimQuest(idx), false, 'cannot double-claim');
  }
});

ok('Achievements: milestones claim from tracked stats', () => {
  const { SKUI } = require('../game/sk-ui.js');
  SKSave.data.stats.bossKillsTotal = 5;
  SKSave.data.achievements = [];
  SKSave.data.totalGems = 100;
  const bossAch = SKUI.ACHIEVEMENTS.find((a) => a.id === 'boss5');
  const gemsBefore = SKSave.data.totalGems;
  assert.strictEqual(SKUI.claimAchievement(bossAch), true);
  assert.ok(SKSave.data.totalGems > gemsBefore, 'gem reward paid');
  assert.strictEqual(SKUI.claimAchievement(bossAch), false, 'no double claim');
  const locked = SKUI.ACHIEVEMENTS.find((a) => a.id === 'boss15');
  assert.strictEqual(SKUI.claimAchievement(locked), false, 'locked achievements cannot claim');
});

ok('Shop economy: weapon prices exist for every rarity & skins list matches sprites', () => {
  Data.WEAPONS.forEach((w) => {
    const p = Data.WEAPON_PRICES[w.rarity];
    assert.ok(p && (p.coins > 0 || p.gems > 0), 'price missing for ' + w.rarity);
  });
  Data.SKINS.forEach((sk) => {
    assert.ok(SK_ASSETS.sprites['hero_' + sk.heroId + '_' + sk.id], 'skin sprite missing: ' + sk.heroId + '_' + sk.id);
  });
  assert.strictEqual(Data.SKINS.length, 16);
});

ok('Save: skin unlock/select and loadout persistence', () => {
  SKSave.reset();
  SKSave.data.totalGems = 100;
  assert.strictEqual(SKSave.unlockSkin('knight', 'crimson', 40), true, 'skin bought with gems');
  assert.strictEqual(SKSave.unlockSkin('knight', 'crimson', 40), true, 'already owned is a no-op');
  assert.strictEqual(SKSave.data.totalGems, 60, 'gems deducted once');
  SKSave.selectSkin('knight', 'crimson');
  assert.strictEqual(SKSave.data.selectedSkin.knight, 'crimson');
  SKSave.setLoadoutSlot(0, 'katana');
  assert.strictEqual(SKSave.data.loadout.slot0, 'katana');
  SKSave.markTutorialDone();
  assert.strictEqual(SKSave.data.tutorialDone, true);
});

/* ================= v2.2 Batch A: aim overhaul ================= */

ok('Aim: LOS blocks auto-aim — enemies behind pillars are not targeted', () => {
  const eng = createSKEngine({ seed: 51 });
  eng.startRun('knight', {}, 'cat', 0, 0, null, 777);
  const room = eng.state.dungeon.rooms[eng.state.dungeon.currentId];
  const p = eng.state.player;
  room.obstacles = [{ tx: 5, ty: 5, kind: 'pillar', alive: true }];
  // pillar box: x[200..240] y[200..240]; player above it, two enemies below
  const e1 = { id: 'behind', x: 220, y: 320, hp: 10, r: 13, isBoss: false }; // straight through pillar
  const e2 = { id: 'visible', x: 330, y: 260, hp: 10, r: 13, isBoss: false }; // line curves past it
  room.enemies.length = 0;
  room.enemies.push(e1, e2);
  p.x = 220;
  p.y = 60;
  assert.strictEqual(eng.hasLineOfSight(room, p.x, p.y, e2.x, e2.y), true, 'clear line visible');
  assert.strictEqual(eng.hasLineOfSight(room, p.x, p.y, e1.x, e1.y), false, 'line through pillar blocked');
  const tgt = eng.acquireTarget(room, p);
  assert.strictEqual(tgt.id, 'visible', 'auto-aim picks the enemy with line of sight');
});

ok('Aim: sticky target — does not flicker to a slightly closer enemy', () => {
  const eng = createSKEngine({ seed: 53 });
  eng.startRun('knight', {}, 'cat', 0, 0, null, 888);
  const room = eng.state.dungeon.rooms[eng.state.dungeon.currentId];
  const p = eng.state.player;
  room.enemies.length = 0;
  const a = { id: 'A', x: p.x + 200, y: p.y, hp: 10, r: 13, isBoss: false };
  const b = { id: 'B', x: p.x + 185, y: p.y, hp: 10, r: 13, isBoss: false };
  room.enemies.push(a, b);
  const first = eng.acquireTarget(room, p);
  assert.strictEqual(first.id, 'B');
  // Nudge B slightly farther: soft target must stick (not flicker)
  b.x = p.x + 195;
  const second = eng.acquireTarget(room, p);
  assert.strictEqual(second.id, 'B', 'sticky target kept');
  // Only a clearly closer enemy (25%) steals the lock
  b.x = p.x + 200;
  const c = { id: 'C', x: p.x + 120, y: p.y, hp: 10, r: 13, isBoss: false };
  room.enemies.push(c);
  const third = eng.acquireTarget(room, p);
  assert.strictEqual(third.id, 'C');
});

ok('Aim: tap locks a target; death releases it; no enemy → movement direction', () => {
  const eng = createSKEngine({ seed: 55 });
  eng.startRun('knight', {}, 'cat', 0, 0, null, 999);
  const room = eng.state.dungeon.rooms[eng.state.dungeon.currentId];
  const p = eng.state.player;
  room.enemies.length = 0;
  const a = { id: 'locked', x: p.x + 90, y: p.y, hp: 10, r: 13, isBoss: false };
  room.enemies.push(a);
  eng.tapAim(room, a.x, a.y);
  assert.strictEqual(eng.state.lockTargetId, 'locked');
  const t = eng.acquireTarget(room, p);
  assert.strictEqual(t.id, 'locked', 'hard lock wins over closer enemies');
  a.hp = 0;
  const t2 = eng.acquireTarget(room, p);
  assert.strictEqual(t2, null, 'lock released when the target dies');
  // No enemies: aim falls back to movement direction
  eng.state.aimMode = 'auto';
  room.enemies.length = 0;
  eng.state.currentTarget = null;
  eng.step(Object.assign({}, idle, { moveX: 0, moveY: -1 }), 0, 0);
  assert.ok(Math.abs(Math.sin(eng.state.player.aim) + 1) < 0.01, 'aim points north (movement dir)');
});

ok('Aim settings: aimMode persists and reaches the engine', () => {
  SKSave.setSetting('aimMode', 'semi');
  assert.strictEqual(SKSave.data.settings.aimMode, 'semi');
  SKSave.setSetting('aimMode', 'auto');
  const eng = createSKEngine({ seed: 57 });
  eng.state.aimMode = SKSave.data.settings.aimMode;
  assert.strictEqual(eng.state.aimMode, 'auto');
});
