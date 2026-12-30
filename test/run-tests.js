'use strict';

/* اختبارات تلقائية: نظام Soul Knight + خادم اللعب الجماعي SK */

const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

/* طبقة اللعب: نظام Soul Knight الكامل */
require('./soul-knight-tests.js');

/* ---------------- خادم اللعب الجماعي (وضع SK) ---------------- */

console.log('\n[4] الخادم — غرف SK ومزامنة اللاعبين');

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

let serverPassed = 0;
function sok(name) {
  serverPassed++;
  console.log('  ✓ ' + name);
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
    host.send(JSON.stringify({ t: 'sk_create', name: 'المضيف', heroId: 'knight', seed: 12345 }));
    const welcome = await nextMessage(host, (m) => m.t === 'sk_welcome');
    assert.ok(welcome.code, 'لم يُرجع رمز الغرفة');
    assert.strictEqual(welcome.seed, 12345, 'بذرة الدنجن غير صحيحة');
    assert.ok(welcome.playerId, 'لم يُرجع معرف اللاعب');
    sok('إنشاء غرفة SK ببذرة محددة');

    /* الغرفة تظهر في واجهة اكتشاف الشبكة المحلية */
    const res = await fetch('http://127.0.0.1:' + port + '/api/lan/rooms');
    const data = await res.json();
    const listed = (data.rooms || []).find((r) => r.code === welcome.code);
    assert.ok(listed, 'الغرفة غير ظاهرة في /api/lan/rooms');
    assert.strictEqual(listed.mode, 'sk');
    sok('اكتشاف الغرفة عبر /api/lan/rooms');

    await waitForOpen(guest);
    guest.send(JSON.stringify({ t: 'sk_join', code: welcome.code, name: 'الضيف', heroId: 'rogue' }));
    const guestWelcome = await nextMessage(guest, (m) => m.t === 'sk_welcome');
    assert.strictEqual(guestWelcome.code, welcome.code);
    assert.strictEqual(guestWelcome.seed, 12345, 'الضيف يستلم نفس بذرة الدنجن');
    sok('انضمام لاعب ثانٍ بنفس البذرة');

    /* مزامنة حالة اللاعب: المضيف يبث، الضيف يستلم */
    host.send(JSON.stringify({
      t: 'sk_state', name: 'المضيف', heroId: 'knight',
      x: 411, y: 233, aim: 1.2, roomId: 3, biomeIdx: 0
    }));
    const peer = await nextMessage(guest, (m) => m.t === 'sk_peer_state');
    assert.strictEqual(peer.playerId, welcome.playerId);
    assert.strictEqual(peer.x, 411);
    assert.strictEqual(peer.roomId, 3);
    sok('مزامنة حالة اللاعبين داخل الغرفة');

    /* خروج الضيف يُبلغ المضيف */
    guest.send(JSON.stringify({ t: 'leave' }));
    await nextMessage(host, (m) => m.t === 'sk_peer_left');
    sok('خروج اللاعب يُبلّغ البقية');

    console.log('\nنتيجة اختبارات الخادم: ' + serverPassed + ' ناجحة');
  } finally {
    try { host.close(); } catch (e) { /* تجاهل */ }
    try { guest.close(); } catch (e) { /* تجاهل */ }
    proc.kill();
  }
}

serverTest().then(() => {
  if (process.exitCode) process.exit(process.exitCode);
}).catch((e) => {
  console.error('\n✗ فشل اختبار الخادم: ' + e.message);
  if (serverLog) console.error(serverLog);
  process.exit(1);
});
