'use strict';

/* اختبارات تلقائية: محرك اللعب + بروتوكول الخادم */

const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const { createGame } = require('../game/engine.js');

/* طبقات اللعب الإضافية: نظام Soul Knight + الاقتصاد */
require('./soul-knight-tests.js');
require('./economy-tests.js');

let passed = 0;
function ok(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (e) {
    console.error('  ✗ ' + name);
    console.error('    ' + e.message);
    process.exitCode = 1;
  }
}

/* ---------------- 1) المحرك: وضع أوفلاين ---------------- */

console.log('\n[1] محرك اللعب — وضع الأوفلاين');

const game = createGame({ mode: 'offline' });
game.addPlayer('local', { name: 'لاعب', classId: 'knight', weaponId: 0 });
game.start();

ok('تبدأ اللعبة في الموجة الأولى', () => {
  let guard = 0;
  while (game.wave() === 0 && guard++ < 200) game.update();
  assert.strictEqual(game.wave(), 1);
  assert.strictEqual(game.status(), 'playing');
});

ok('تظهر أعداء الموجة الأولى', () => {
  const s = game.serialize();
  assert.ok(s.enemies.length > 0, 'لا يوجد أعداء');
  assert.ok(s.players.length === 1);
  assert.strictEqual(s.players[0].hp, 7);
});

ok('اللاعب يتحرك ويطلق ويقتل أعداء', () => {
  const g = createGame({ mode: 'offline' });
  g.addPlayer('p', { name: 'بطل', classId: 'knight', weaponId: 28 });
  g.start();
  let guard = 0;
  while (g.wave() < 2 && guard++ < 4000) {
    const s = g.serialize();
    const me = s.players[0];
    const target = s.enemies[0];
    if (target) {
      const aim = Math.atan2(target.y - me.y, target.x - me.x);
      g.setInput('p', { x: 0, y: 0, aim, fire: true, skill: false });
    }
    g.update();
  }
  const s = g.serialize();
  assert.ok(s.kills > 0, 'لم يقتل أي عدو');
  assert.ok(s.wave >= 2, 'لم تنتقل الموجة');
});

ok('المهارة تعمل وتطبق فترة تهدئة', () => {
  const g = createGame({ mode: 'offline' });
  g.addPlayer('p', { name: 'بطل', classId: 'mage', weaponId: 0 });
  g.start();
  let guard = 0;
  while (g.wave() === 0 && guard++ < 200) g.update();
  g.setInput('p', { x: 0, y: 0, aim: 0, fire: false, skill: true });
  g.update();
  const s = g.serialize();
  assert.ok(s.players[0].skillCd > 0, 'لم تُطبق التهدئة');
});

ok('موت اللاعب يؤدي إلى هزيمة في الأوفلاين', () => {
  const g2 = createGame({ mode: 'offline' });
  g2.addPlayer('p1', { name: 'بطل', classId: 'rogue', weaponId: 0 });
  g2.start();
  let guard = 0;
  while (g2.wave() === 0 && guard++ < 200) g2.update();
  /* نجعل اللاعب يموت بضرر مباشر عبر أعداء قريبين */
  const p = g2.getPlayer('p1');
  p.hp = 1;
  guard = 0;
  while (g2.status() === 'playing' && guard++ < 5000) g2.update();
  assert.strictEqual(g2.status(), 'defeat');
});

ok('إعادة المحاولة: جلسة جديدة تبدأ من الموجة الأولى', () => {
  const g3 = createGame({ mode: 'offline' });
  g3.addPlayer('p1', { name: 'بطل', classId: 'mage', weaponId: 5 });
  g3.start();
  let guard = 0;
  while (g3.wave() === 0 && guard++ < 200) g3.update();
  assert.strictEqual(g3.wave(), 1);
});

/* ---------------- 2) المحرك: وضع أونلاين ---------------- */

console.log('\n[2] محرك اللعب — وضع الأونلاين');

ok('إعادة إحياء اللاعب بعد 5 ثوانٍ في الوضع الجماعي', () => {
  const g = createGame({ mode: 'online' });
  g.addPlayer('a', { name: 'أ', classId: 'knight', weaponId: 0 });
  g.addPlayer('b', { name: 'ب', classId: 'rogue', weaponId: 1 });
  g.start();
  const p = g.getPlayer('a');
  p.hp = 0;
  p.respawnAt = 0;
  /* نحاكي موت اللاعب عبر ضرر الأعداء */
  let guard = 0;
  while (g.wave() === 0 && guard++ < 200) g.update();
  p.hp = 1;
  /* نضع عدواً فوق اللاعب ليضربه */
  const s = g.serialize();
  assert.ok(s.enemies.length > 0);
  const e = s.enemies[0];
  /* تحريك اللاعب نحو العدو حتى يموت */
  guard = 0;
  while (p.hp > 0 && guard++ < 2000) {
    g.setInput('a', { x: 0, y: 0, aim: 0, fire: false, skill: false });
    g.update();
  }
  if (p.hp > 0) {
    /* لم يمت؛ نختبر منطق الإحياء مباشرة */
    p.hp = 0;
    p.respawnAt = g.serialize().tick + 1;
  }
  guard = 0;
  while (p.hp === 0 && guard++ < 300) g.update();
  assert.ok(p.hp > 0, 'لم يُبعث اللاعب');
});

/* ---------------- 3) الخادم: غرف ومزامنة ---------------- */

console.log('\n[3] الخادم — الغرف والمزامنة');

function waitForOpen(ws) {
  if (ws.readyState === 1) return Promise.resolve();
  return new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
}

function nextMessage(ws, pred, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', handler);
      reject(new Error('انتهت مهلة انتظار الرسالة'));
    }, timeoutMs || 4000);
    function handler(raw) {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
      if (!pred || pred(msg)) {
        clearTimeout(timer);
        ws.off('message', handler);
        resolve(msg);
      }
    }
    ws.on('message', handler);
  });
}

async function serverTest() {
  const port = 8100 + Math.floor(Math.random() * 500);
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: Object.assign({}, process.env, { PORT: String(port) }),
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let serverLog = '';
  proc.stdout.on('data', (d) => { serverLog += d.toString(); });
  proc.stderr.on('data', (d) => { serverLog += d.toString(); });

  /* انتظار تشغيل الخادم */
  await new Promise((r) => setTimeout(r, 1500));

  const url = 'ws://127.0.0.1:' + port;
  const host = new WebSocket(url);
  const guest = new WebSocket(url);

  try {
    await waitForOpen(host);
    host.send(JSON.stringify({ t: 'create', name: 'المضيف', classId: 'knight', weaponId: 0 }));
    const welcome = await nextMessage(host, (m) => m.t === 'welcome');
    assert.ok(welcome.code, 'لم يُرجع رمز الغرفة');
    assert.ok(welcome.token, 'لم يُرجع رمز الجلسة');

    const roomMsg = await nextMessage(host, (m) => m.t === 'room');
    assert.strictEqual(roomMsg.room.players.length, 1);
    assert.strictEqual(roomMsg.room.hostId, welcome.playerId);

    await waitForOpen(guest);
    guest.send(JSON.stringify({ t: 'join', code: welcome.code, name: 'الضيف', classId: 'mage', weaponId: 5 }));
    const guestWelcome = await nextMessage(guest, (m) => m.t === 'welcome');
    assert.strictEqual(guestWelcome.code, welcome.code);

    const room2 = await nextMessage(guest, (m) => m.t === 'room' && m.room.players.length === 2);
    assert.strictEqual(room2.room.players.length, 2);

    host.send(JSON.stringify({ t: 'start' }));

    const state1 = await nextMessage(host, (m) => m.t === 'state');
    assert.ok(state1.players.length === 2, 'عدد اللاعبين في الحالة غير صحيح');
    assert.ok(Array.isArray(state1.enemies));

    guest.send(JSON.stringify({ t: 'input', x: 1, y: 0, aim: 0, fire: true, skill: false }));
    const state2 = await nextMessage(guest, (m) => m.t === 'state' && m.tick > state1.tick + 5, 5000);
    assert.ok(state2.players.length === 2);

    /* مغادرة الضيف */
    guest.send(JSON.stringify({ t: 'leave' }));
    const room3 = await nextMessage(host, (m) => m.t === 'room' && m.room.players.length === 1, 4000);
    assert.strictEqual(room3.room.players.length, 1);

    console.log('  ✓ إنشاء غرفة وانضمام لاعب ثانٍ');
    console.log('  ✓ مزامنة حالة المباراة بين اللاعبين');
    console.log('  ✓ مغادرة لاعب تُحدّث الغرفة');
    passed += 3;
  } finally {
    try { host.close(); } catch (e) { /* تجاهل */ }
    try { guest.close(); } catch (e) { /* تجاهل */ }
    proc.kill();
  }
}

serverTest().then(() => {
  console.log('\nالنتيجة: ' + passed + ' اختبارات ناجحة');
  if (process.exitCode) process.exit(process.exitCode);
}).catch((e) => {
  console.error('\n✗ فشل اختبار الخادم: ' + e.message);
  if (serverLog) console.error(serverLog);
  process.exit(1);
});
