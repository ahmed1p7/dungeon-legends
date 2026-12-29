'use strict';

/*
 * Dungeon Legends — خادم اللعب الجماعي عبر Wi-Fi
 * يقدّم ملفات اللعبة، ويدير غرفاً مستقلة، ويشغّل محرك اللعب بشكل موثوق
 * (الخادم هو المصدر الوحيد للحقيقة: الحركة، الأعداء، الطلقات، الصحة، العملات).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const WebSocket = require('ws');

const { createGame } = require('../game/engine.js');
const { HEROES } = require('../game/heroes.js');
const { WEAPONS } = require('../game/weapons.js');

const PORT = Number(process.env.PORT || 8080);
const ROOT = path.join(__dirname, '..');
const MAX_PLAYERS = 4;
const RESUME_TTL_MS = 30000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

/* ---------------- HTTP: تقديم ملفات اللعبة ---------------- */

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch (e) {
    res.writeHead(400);
    return res.end('Bad request');
  }

  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/\/+/, '');

  /* ---------------- Minecraft-style LAN Discovery API ---------------- */
  if (urlPath === '/api/lan/rooms' || urlPath === '/api/lan/info') {
    const list = [];
    for (const r of rooms.values()) {
      const host = r.players.get(r.hostId);
      list.push({
        code: r.code,
        mode: r.mode || 'classic',
        hostName: host ? host.name : 'Host',
        status: r.status,
        players: r.players.size,
        maxPlayers: MAX_PLAYERS,
        createdAt: r.createdAt
      });
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache'
    });
    return res.end(JSON.stringify({
      game: 'dungeon-legends',
      port: PORT,
      lanIps: getLanIps(),
      rooms: list
    }));
  }

  const file = path.join(ROOT, rel);

  if (!file.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
});

/* ---------------- الغرف ---------------- */

const wss = new WebSocket.Server({ server });
const rooms = new Map();
let nextPlayerId = 1;

function makeCode() {
  for (;;) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
}

function createRoom() {
  const code = makeCode();
  const room = {
    code: code,
    hostId: null,
    status: 'lobby',            /* lobby | playing */
    engine: null,
    players: new Map(),         /* id -> { id, name, ws, token, connected, classId, weaponId, expire } */
    tickTimer: null,
    createdAt: Date.now()
  };
  rooms.set(code, room);
  return room;
}

function send(ws, msg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function sendError(ws, message) {
  send(ws, { t: 'error', message: message });
}

/* إرسال نص جاهز بدون إعادة التسلسل (لحالة اللعب التي تُبثّ 30 مرة في الثانية) */
function rawSend(ws, raw) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(raw);
}

function cleanName(name) {
  return String(name || '').replace(/[<>]/g, '').trim().slice(0, 14);
}

function roomInfo(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      classId: p.classId,
      weaponId: p.weaponId,
      isHost: p.id === room.hostId
    }))
  };
}

function broadcastRoom(room) {
  const raw = JSON.stringify({ t: 'room', room: roomInfo(room) });
  for (const p of room.players.values()) {
    if (p.connected) rawSend(p.ws, raw);
  }
}

function addPlayer(room, ws, info) {
  const id = 'p' + (nextPlayerId++);
  const token = crypto.randomBytes(12).toString('hex');
  const player = {
    id: id,
    name: cleanName(info.name) || 'لاعب',
    ws: ws,
    token: token,
    connected: true,
    classId: HEROES[info.classId] ? info.classId : 'knight',
    weaponId: WEAPONS[info.weaponId] ? info.weaponId : 0,
    expire: null
  };
  room.players.set(id, player);
  ws.meta = { room: room, playerId: id, token: token };
  if (!room.hostId) room.hostId = id;
  return player;
}

function promoteHost(room) {
  const current = room.players.get(room.hostId);
  if (current && current.connected) return;
  let next = null;
  for (const p of room.players.values()) {
    if (p.connected) { next = p.id; break; }
  }
  room.hostId = next;
}

function stopRoomLoop(room) {
  if (room.tickTimer) {
    clearInterval(room.tickTimer);
    room.tickTimer = null;
  }
}

function destroyRoom(room) {
  stopRoomLoop(room);
  rooms.delete(room.code);
}

function removePlayer(room, playerId) {
  const p = room.players.get(playerId);
  if (!p) return;
  if (p.expire) { clearTimeout(p.expire); p.expire = null; }
  room.players.delete(playerId);
  if (room.engine) room.engine.removePlayer(playerId);

  if (room.hostId === playerId) {
    room.hostId = null;
    promoteHost(room);
  }

  if (room.players.size === 0) {
    destroyRoom(room);
    return;
  }
  broadcastRoom(room);
}

function startMatch(room) {
  if (room.status !== 'lobby') return;
  room.status = 'playing';

  const engine = createGame({ mode: 'online' });
  for (const p of room.players.values()) {
    engine.addPlayer(p.id, { name: p.name, classId: p.classId, weaponId: p.weaponId });
  }
  engine.start();
  room.engine = engine;

  room.tickTimer = setInterval(() => {
    if (!room.engine) return;
    room.engine.update();
    const raw = JSON.stringify(room.engine.serialize());
    for (const p of room.players.values()) {
      if (p.connected) rawSend(p.ws, raw);
    }
  }, 33);

  broadcastRoom(room);
}

/* ---------------- الرسائل ---------------- */

function handleCreate(ws, msg) {
  const name = cleanName(msg.name);
  if (!name) return sendError(ws, 'أدخل اسم اللاعب أولاً');

  const room = createRoom();
  const player = addPlayer(room, ws, msg);
  send(ws, {
    t: 'welcome',
    playerId: player.id,
    token: player.token,
    code: room.code
  });
  broadcastRoom(room);
}

function handleJoin(ws, msg) {
  const name = cleanName(msg.name);
  if (!name) return sendError(ws, 'أدخل اسم اللاعب أولاً');

  const code = String(msg.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return sendError(ws, 'الغرفة غير موجودة');
  if (room.status !== 'lobby') return sendError(ws, 'المباراة بدأت بالفعل');
  if (room.players.size >= MAX_PLAYERS) return sendError(ws, 'الغرفة ممتلئة');

  const player = addPlayer(room, ws, msg);
  send(ws, {
    t: 'welcome',
    playerId: player.id,
    token: player.token,
    code: room.code
  });
  broadcastRoom(room);
}

function handleResume(ws, msg) {
  const code = String(msg.code || '').trim().toUpperCase();
  const token = String(msg.token || '');
  const room = rooms.get(code);
  if (!room) return sendError(ws, 'انتهت صلاحية الجلسة');

  let found = null;
  for (const p of room.players.values()) {
    if (p.token === token) { found = p; break; }
  }
  if (!found) return sendError(ws, 'انتهت صلاحية الجلسة');
  if (found.ws && found.ws !== ws && found.ws.readyState === WebSocket.OPEN) {
    return sendError(ws, 'هذا اللاعب متصل بالفعل');
  }

  found.ws = ws;
  found.connected = true;
  if (found.expire) { clearTimeout(found.expire); found.expire = null; }
  if (!room.hostId) room.hostId = found.id;

  ws.meta = { room: room, playerId: found.id, token: found.token };
  send(ws, {
    t: 'welcome',
    playerId: found.id,
    token: found.token,
    code: room.code,
    resumed: true
  });
  broadcastRoom(room);
  if (room.engine) send(ws, room.engine.serialize());
}

function handleSelect(ws, msg) {
  const meta = ws.meta;
  if (!meta) return;
  const p = meta.room.players.get(meta.playerId);
  if (!p) return;

  if (HEROES[msg.classId]) p.classId = msg.classId;
  if (WEAPONS[msg.weaponId]) p.weaponId = msg.weaponId;

  if (meta.room.engine) {
    meta.room.engine.setClass(meta.playerId, p.classId);
    meta.room.engine.setWeapon(meta.playerId, p.weaponId);
  }
  broadcastRoom(meta.room);
}

function handleInput(ws, msg) {
  const meta = ws.meta;
  if (!meta || !meta.room.engine) return;
  meta.room.engine.setInput(meta.playerId, {
    x: Number(msg.x) || 0,
    y: Number(msg.y) || 0,
    aim: Number(msg.aim) || 0,
    fire: !!msg.fire,
    skill: !!msg.skill
  });
}

function handleStart(ws) {
  const meta = ws.meta;
  if (!meta) return;
  if (meta.room.hostId !== meta.playerId) {
    return sendError(ws, 'المضيف فقط من يبدأ المباراة');
  }
  startMatch(meta.room);
}

function handleLeave(ws) {
  const meta = ws.meta;
  if (!meta) return;
  const room = meta.room;
  const playerId = meta.playerId;
  ws.meta = null;
  removePlayer(room, playerId);
  send(ws, { t: 'left', reason: 'left' });
}

function onDisconnect(ws) {
  const meta = ws.meta;
  if (!meta) return;
  ws.meta = null;

  const room = meta.room;
  const p = room.players.get(meta.playerId);
  if (!p) return;

  p.connected = false;
  p.ws = null;

  if (room.engine) {
    room.engine.setInput(meta.playerId, { x: 0, y: 0, aim: 0, fire: false, skill: false });
  }
  if (room.hostId === meta.playerId) promoteHost(room);
  broadcastRoom(room);

  /* نحتفظ بمقعد اللاعب 30 ثانية ليتمكن من العودة */
  p.expire = setTimeout(() => removePlayer(room, meta.playerId), RESUME_TTL_MS);
}

wss.on('connection', (ws) => {
  ws.meta = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (e) {
      return;
    }
    if (!msg || typeof msg.t !== 'string') return;

    try {
      switch (msg.t) {
        case 'create': return handleCreate(ws, msg);
        case 'join': return handleJoin(ws, msg);
        case 'resume': return handleResume(ws, msg);
        case 'select': return handleSelect(ws, msg);
        case 'input': return handleInput(ws, msg);
        case 'start': return handleStart(ws);
        case 'leave': return handleLeave(ws);
        case 'list_rooms': return send(ws, { t: 'rooms_update', rooms: getPublicRooms() });
        case 'sk_create': {
          const room = createRoom();
          room.mode = 'sk';
          room.seed = Number(msg.seed) || Math.floor(Math.random() * 999999);
          room.status = 'playing';
          const p = addPlayer(room, ws, { name: msg.name || 'Host', classId: msg.heroId || 'knight', weaponId: 0 });
          p.heroId = msg.heroId || 'knight';
          ws.meta.isSK = true;
          send(ws, { t: 'sk_welcome', code: room.code, playerId: p.id, seed: room.seed });
          return;
        }
        case 'sk_join': {
          const code = String(msg.code || '').toUpperCase().trim();
          const room = rooms.get(code);
          if (!room || room.mode !== 'sk') return sendError(ws, 'Room not found');
          if (room.players.size >= MAX_PLAYERS) return sendError(ws, 'Room full');
          const p = addPlayer(room, ws, { name: msg.name || 'Player', classId: msg.heroId || 'knight', weaponId: 0 });
          p.heroId = msg.heroId || 'knight';
          ws.meta.isSK = true;
          send(ws, { t: 'sk_welcome', code: room.code, playerId: p.id, seed: room.seed });
          return;
        }
        case 'sk_state': {
          const meta = ws.meta;
          if (!meta || !meta.room || meta.room.mode !== 'sk') return;
          const payload = JSON.stringify({
            t: 'sk_peer_state',
            playerId: meta.playerId,
            name: cleanName(msg.name) || 'Ally',
            heroId: msg.heroId || 'knight',
            x: Number(msg.x) || 400,
            y: Number(msg.y) || 260,
            aim: Number(msg.aim) || 0,
            roomId: Number(msg.roomId),
            biomeIdx: Number(msg.biomeIdx) || 0
          });
          for (const pl of meta.room.players.values()) {
            if (pl.id !== meta.playerId && pl.connected) rawSend(pl.ws, payload);
          }
          return;
        }
        case 'ping': return send(ws, { t: 'pong', ts: msg.ts });
        default: return;
      }
    } catch (e) {
      console.error('message error:', e.message);
    }
  });

  ws.on('close', () => {
    if (ws.meta && ws.meta.isSK && ws.meta.room) {
      const r = ws.meta.room;
      const pid = ws.meta.playerId;
      for (const pl of r.players.values()) {
        if (pl.id !== pid && pl.connected) send(pl.ws, { t: 'sk_peer_left', playerId: pid });
      }
    }
    onDisconnect(ws);
  });
  ws.on('error', () => { /* تجاهل */ });
});

function getLanIps() {
  const out = [];
  for (const ns of Object.values(os.networkInterfaces())) {
    for (const n of ns || []) {
      if (n.family === 'IPv4' && !n.internal) out.push(n.address);
    }
  }
  return out;
}

function getPublicRooms() {
  const list = [];
  for (const r of rooms.values()) {
    const host = r.players.get(r.hostId);
    list.push({
      code: r.code,
      mode: r.mode || 'classic',
      hostName: host ? host.name : 'Host',
      status: r.status,
      players: r.players.size,
      maxPlayers: MAX_PLAYERS,
      createdAt: r.createdAt
    });
  }
  return list;
}

/* Broadcast live LAN room updates to all connected clients (Minecraft-style) */
setInterval(() => {
  const payload = JSON.stringify({ t: 'rooms_update', rooms: getPublicRooms() });
  wss.clients.forEach((c) => {
    if (c.readyState === WebSocket.OPEN && !c.meta) {
      try { c.send(payload); } catch (e) {}
    }
  });
}, 2000).unref();

/* UDP LAN Discovery Beacon (port 41234) */
try {
  const dgram = require('dgram');
  const beacon = dgram.createSocket('udp4');
  beacon.on('error', () => {});
  beacon.bind(() => {
    try { beacon.setBroadcast(true); } catch (e) {}
    setInterval(() => {
      try {
        const msg = Buffer.from(JSON.stringify({
          game: 'dungeon-legends',
          port: PORT,
          ips: getLanIps(),
          rooms: getPublicRooms()
        }));
        beacon.send(msg, 0, msg.length, 41234, '255.255.255.255');
      } catch (e) {}
    }, 2000).unref();
  });
} catch (e) {}

server.listen(PORT, '0.0.0.0', () => {
  console.log('Dungeon Legends multiplayer server listening on ' + PORT);
  for (const ip of getLanIps()) {
    console.log('Open: http://' + ip + ':' + PORT);
  }
});

module.exports = { server: server, wss: wss, rooms: rooms, getPublicRooms: getPublicRooms };
