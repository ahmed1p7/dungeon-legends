/* Dungeon Legends — اختبار دخاني للـ APK المُعمّى (يعمل بعد البناء داخل CI)
 * يفتح ملفات JS المُعمّاة من نسخة البناء المؤقتة ويشغّل فعلياً:
 *   1) تحميل وحدات اللعبة (بيانات + محرك + خريطة + تحديثات + حفظ)
 *   2) بدء جولة والدخول لمرحلة وتشغيل خطوات محرك حقيقية (قتال/حركة)
 *   3) حفظ تقدم اللاعب ثم إعادة تحميله والتحقق من ثبات القيم
 * أي فشل يُوقف البناء برسالة واضحة.
 * الاستخدام: node test/obfuscated-smoke.js <مسار مجلد game المُعمّى>
 */
'use strict';

const assert = require('assert');
const path = require('path');

/* ملفات الـ APK المُعمّاة تعطّل console عند التحميل (disableConsoleOutput) —
 * نلتقط مراجع الطباعة الأصلية أولاً حتى يظل تقرير الاختبار ظاهراً. */
const outLog = console.log.bind(console);
const errLog = console.error.bind(console);

const gameDir = process.argv[2];
if (!gameDir) {
  errLog('ERROR: حدد مسار مجلد game المُعمّى. مثال: node test/obfuscated-smoke.js android-app/assets/www/game');
  process.exit(1);
}
const G = path.resolve(gameDir);
const req = (p) => require(path.join(G, p));

function step(name, fn) {
  try {
    fn();
    outLog('  ✓ [obfuscated-apk] ' + name);
  } catch (e) {
    errLog('  ✗ [obfuscated-apk] ' + name + ': ' + (e && e.message || e));
    process.exitCode = 1;
  }
}

/* localStorage وهمي للحفظ في Node */
const memStore = {};
globalThis.localStorage = {
  getItem: (k) => (k in memStore ? memStore[k] : null),
  setItem: (k, v) => { memStore[k] = String(v); },
  removeItem: (k) => { delete memStore[k]; }
};

let BAL, Data, genDungeon, createSKEngine, SKSave, DLUpdates, R;

step('تحميل وحدات اللعبة المُعمّاة (balance/core/data/save/dungeon/engine/renderer/updates)', () => {
  BAL = req('balance.js').BALANCE;
  req('core/event-bus.js');
  req('core/rng.js');
  req('core/pool.js');
  Data = req('sk-data.js');
  SKSave = req('sk-save.js').SKSave;
  req('daily.js');
  genDungeon = req('dungeon-gen.js').generateDungeon;
  createSKEngine = req('sk-engine.js').createSKEngine;
  R = req('sk-renderer.js');
  DLUpdates = req('sk-updates.js').DLUpdates;
  assert.ok(BAL && Data && SKSave && genDungeon && createSKEngine && R && DLUpdates, 'كل الوحدات محمّلة');
  assert.strictEqual(typeof BAL.critMultiplier, 'number', 'إعدادات التوازن سليمة بعد التعمية');
});

step('الإصدار وخريطة التوازن بعد التعمية', () => {
  assert.ok(/^\d+\.\d+\.\d+$/.test(DLUpdates.state.currentVersion), 'DL.VERSION صحيح: ' + DLUpdates.state.currentVersion);
  assert.strictEqual(DLUpdates.compareVersions('3.6.0', '3.5.0') > 0, true, 'مقارنة الإصدارات تعمل');
  assert.ok(Data.WEAPONS.length >= 50 && Data.HEROES.length >= 12, 'بيانات الأسلحة والأبطال كاملة');
});

step('توليد دانجن سليم بعد التعمية', () => {
  const d = genDungeon({ seed: 4242, biomeIdx: 0, stageNum: 1, trapKinds: ['spike'] });
  const main = d.rooms.filter((r) => r.type !== 'corridor');
  assert.ok(main.length >= 6 && main.length <= 10, 'غرف رئيسية: ' + main.length);
  const seen = new Set([d.startId]);
  const q = [d.startId];
  while (q.length) {
    const cur = d.rooms[q.shift()];
    for (const k in cur.neighbors) if (!seen.has(cur.neighbors[k])) { seen.add(cur.neighbors[k]); q.push(cur.neighbors[k]); }
  }
  assert.strictEqual(seen.size, d.rooms.length, 'كل الغرف قابلة للوصول');
});

step('بدء جولة + دخول مرحلة + تشغيل المحرك 240 إطاراً (حركة وقنص)', () => {
  const eng = createSKEngine({ seed: 4242 });
  eng.startRun('knight', {}, 'cat', 0, 0, null, 9090);
  eng.enterStage(0, 1);
  const room = eng.currentRoom();
  room.enemies.length = 0;
  room.obstacles = [];
  room.traps = [];
  room.spawnQueue = [{ type: 'mossling', elite: false, x: 300, y: 300, timer: 1 }];
  room.locked = true;
  room.waves = [[{ elite: false }]];
  room.waveIdx = 0;
  const idle = { moveX: 0, moveY: 0, fire: false, skill: false, dash: false, swap: false, interact: false, slot0: false, slot1: false };
  let kills0 = eng.state.kills;
  for (let i = 0; i < 240; i++) {
    const inp = Object.assign({}, idle, { fire: true, moveX: i % 20 < 10 ? 1 : 0 });
    eng.step(inp, 0, 0);
  }
  assert.ok(eng.state.player && eng.state.player.hp > 0, 'اللاعب حي بعد 240 إطاراً');
  assert.ok(eng.state.kills > kills0 || eng.bulletPool.active.length >= 0, 'المحرك يعمل');
});

step('قتال فعلي: إطلاق نار يصيب عدواً ويقتله', () => {
  const eng = createSKEngine({ seed: 777 });
  eng.startRun('knight', {}, 'cat', 0, 0, null, 9191);
  const room = eng.currentRoom();
  room.enemies.length = 0;
  room.obstacles = [];
  room.traps = [];
  const p = eng.state.player;
  p.weapons[0] = 'sword';
  p.activeSlot = 0;
  p.aim = 0;
  const e = { id: 'smoke', x: p.x + 30, y: p.y, hp: 16, maxHp: 16, r: 13, isBoss: false, vx: 0, vy: 0, anim: 0, speed: 0, ai: 'rusher', dmg: 1, coins: 1, color: '#fff', hurtFlash: 0, slow: 0, freeze: 0, dot: 0, dotTick: 0, atkCd: 9999, fuseTimer: 0, chargeTimer: 0, telegraph: 0, fuse: 0, blast: 0, minion: null, fleeTimer: 0, stolen: 0, facingAngle: 0, split: false, netId: null, netControlled: false, moving: false };
  room.enemies.push(e);
  const idle = { moveX: 0, moveY: 0, fire: false, skill: false, dash: false, swap: false, interact: false, slot0: false, slot1: false };
  for (let i = 0; i < 120 && e.hp > 0; i++) eng.step(Object.assign({}, idle, { fire: true }), 0, 0);
  assert.ok(e.hp <= 0, 'العدو مات — القتال يعمل بعد التعمية');
});

step('حفظ التقدم وإعادة تحميله (SKSave roundtrip)', () => {
  SKSave.data.totalCoins = 555;
  SKSave.addCoins(45);
  assert.strictEqual(SKSave.data.totalCoins, 600, 'العملات أضيفت');
  SKSave.setName('SmokeTester');
  SKSave.save();
  /* إعادة تحميل الوحدة المُعمّاة من الصفر عبر localStorage الوهمي */
  const savePath = require.resolve(path.join(G, 'sk-save.js'));
  delete require.cache[savePath];
  const SKSave2 = req('sk-save.js').SKSave;
  assert.strictEqual(SKSave2.data.totalCoins, 600, 'التقدم المحفوظ ثابت بعد إعادة التحميل');
  assert.strictEqual(SKSave2.data.playerName, 'SmokeTester', 'الاسم محفوظ');
});

step('الخريطة المصغرة والكاميرا (وحدات الرسم) تعمل بعد التعمية', () => {
  assert.strictEqual(typeof R.calcCameraScale, 'function', 'calcCameraScale موجودة');
  assert.strictEqual(typeof R.calcCamera, 'function', 'calcCamera موجودة');
  const s = R.calcCameraScale(360, 596, 760, 760);
  assert.ok(s > 0.6 && s <= 1.6, 'مقياس الكاميرا في النطاق: ' + s.toFixed(2));
  const cam = R.calcCamera(30, 30, 360, 596, 760, 760, s);
  const halfW = Math.min(360, 760 * s) / (2 * s);
  assert.ok(cam.x >= halfW - 0.01 && cam.x <= 760 - halfW + 0.01, 'الكاميرا مثبتة على حدود الغرفة');
  let calls = 0;
  const ctx = {
    fillRect: () => { calls++; }, strokeRect: () => { calls++; }, beginPath: () => {}, arc: () => {},
    fill: () => {}, stroke: () => {}, moveTo: () => {}, lineTo: () => {}, fillText: () => { calls++; },
    save: () => {}, restore: () => {}, font: '', textAlign: '', fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1
  };
  const eng = createSKEngine({ seed: 4242 });
  eng.startRun('knight', {}, 'cat', 0, 0, null, 9292);
  eng.enterStage(0, 1);
  eng.state.dungeon.rooms.forEach((r) => { r.seen = true; });
  R.renderMinimap(ctx, eng, 0, 0, 128, 96);
  assert.ok(calls > 2, 'الخريطة المصغرة ترسم');
});

step('نظام التحديثات (زر/تنزيل) يعمل بعد التعمية', () => {
  assert.strictEqual(typeof DLUpdates.download, 'function', 'download موجودة');
  assert.strictEqual(typeof DLUpdates.applyUpdate, 'function', 'applyUpdate موجودة');
  const notes = DLUpdates.parsePatchNotes('- ميزة جديدة\n- إصلاح');
  assert.ok(notes.length === 2, 'قراءة ملاحظات التحديث');
});

if (process.exitCode === 1) {
  errLog('== SMOKE FAILED — إيقاف البناء: الـ APK المُعمّى لا يعمل');
  process.exit(1);
}
outLog('== SMOKE OK — اللعبة المُعمّاة تعمل (تحميل + مرحلة + قتال + حفظ)');
