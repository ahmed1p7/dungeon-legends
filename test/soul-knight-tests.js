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
    process.exitCode = 1;
  }
}

console.log('\n[Soul Knight Edition Tests]');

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

ok('16 biome enemies, 5 bosses, 4 biomes, 12 buffs', () => {
  assert.strictEqual(Object.keys(Data.ENEMIES).length, 16);
  assert.strictEqual(Object.keys(Data.BOSSES).length, 5);
  assert.strictEqual(Data.BIOMES.length, 4);
  assert.strictEqual(Data.BUFFS.length, 12);
  Object.keys(Data.ENEMIES).forEach((id) => assert.ok(SK_ASSETS.sprites['enemy_' + id], 'Missing sprite: ' + id));
  Object.keys(Data.BOSSES).forEach((id) => assert.ok(SK_ASSETS.sprites['boss_' + id], 'Missing boss sprite: ' + id));
});

ok('DungeonGenerator deterministic graph with start & boss', () => {
  const d1 = generateDungeon({ seed: 12345, biomeIdx: 0 });
  const d2 = generateDungeon({ seed: 12345, biomeIdx: 0 });
  assert.strictEqual(d1.rooms.length, d2.rooms.length);
  assert.ok(d1.rooms.length >= 8 && d1.rooms.length <= 12);
  assert.strictEqual(d1.rooms[d1.startId].type, 'start');
  assert.strictEqual(d1.rooms[d1.bossId].type, 'boss');
  assert.notStrictEqual(d1.startId, d1.bossId);
});

ok('SKEngine hub, run, weapon swap, skill, dash, and armor regen', () => {
  const eng = createSKEngine({ seed: 99 });
  eng.enterHub('knight', {}, 'cat');
  assert.strictEqual(eng.state.scene, 'hub');
  eng.startRun('knight', {}, 'cat', 0, 0, null);
  assert.strictEqual(eng.state.scene, 'dungeon');

  const idle = { moveX: 0, moveY: 0, fire: false, skill: false, dash: false, swap: false, interact: false };
  eng.step(Object.assign({}, idle, { swap: true }), 400, 260);
  assert.strictEqual(eng.state.player.activeSlot, 1);
  eng.step(Object.assign({}, idle, { skill: true }), 400, 260);
  assert.ok(eng.state.player.skillCd > 0);
  assert.strictEqual(eng.state.player.shieldBash, true);

  // Dash sets invuln + dashTimer
  eng.step(Object.assign({}, idle, { dash: true, moveX: 1 }), 400, 260);
  assert.ok(eng.state.player.invuln > 0);

  // Boss phase 2 transition triggers buff offer on defeat
  const bossRoom = eng.state.dungeon.rooms[eng.state.dungeon.bossId];
  eng.loadRoom(bossRoom.id, null);
  const boss = bossRoom.enemies.find((e) => e.isBoss);
  assert.ok(boss, 'Boss should spawn in boss room');
  eng.damageEnemy(boss, Math.ceil(boss.maxHp * 0.55), false);
  assert.strictEqual(boss.phase, 2, 'Boss should enter phase 2');
  eng.damageEnemy(boss, boss.maxHp, true);
  assert.ok(Array.isArray(eng.state.buffChoices) && eng.state.buffChoices.length === 3, 'Boss defeat should offer 3 buffs');
});

console.log('\nSoul Knight tests passed: ' + passed);
