'use strict';

/*
 * Dungeon Legends — خادم اللعب الجماعي عبر Wi-Fi (Soul Knight Edition)
 * يقدّم ملفات اللعبة، ويدير غرف SK، ويحوّل حالة اللاعبين بينهم (P2P-lite relay).
 * الوضع الكلاسيكي أُزيل مع واجهته القديمة — كل الغرف الآن وضع «sk».
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const WebSocket = require('ws');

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

  /* ---------------- Cloud API (real, file-backed — LAN scoped) ---------------- */
  const LB_FILE = path.join(__dirname, 'leaderboard.json');

  function readLB() {
    try { return JSON.parse(fs.readFileSync(LB_FILE, 'utf8')); } catch (e) { return []; }
  }
  function writeLB(list) {
    try { fs.writeFileSync(LB_FILE, JSON.stringify(list.slice(0, 50))); } catch (e) {}
  }

  if (urlPath === '/api/cloud/ping' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache'
    });
    return res.end(JSON.stringify({ game: 'dungeon-legends', leaderboard: true, cloudCapable: true, duelCapable: false }));
  }

  if (urlPath === '/api/cloud/leaderboard' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache'
    });
    return res.end(JSON.stringify({ entries: readLB() }));
  }

  if (urlPath === '/api/cloud/leaderboard' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      try {
        const entry = JSON.parse(body);
        const clean = {
          name: String(entry.name || 'Player').replace(/[<>]/g, '').slice(0, 14),
          kills: Math.max(0, Math.min(999999, Math.floor(Number(entry.kills) || 0))),
          coins: Math.max(0, Math.min(9999999, Math.floor(Number(entry.coins) || 0))),
          time: Math.max(0, Math.min(999999, Math.floor(Number(entry.time) || 0))),
          mode: String(entry.mode || 'stages').slice(0, 16),
          won: !!entry.won,
          ts: Date.now()
        };
        const list = readLB();
        list.push(clean);
        list.sort(function (a, b) { return (b.kills * 2 + b.coins) - (a.kills * 2 + a.coins); });
        writeLB(list);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        return res.end(JSON.stringify({ ok: true, rank: list.findIndex(function (e) { return e.ts === clean.ts; }) + 1 }));
      } catch (e) {
        res.writeHead(400);
        return res.end('bad json');
      }
    });
    return;
  }

  /* ---------------- Minecraft-style LAN Discovery API ---------------- */
  if (urlPath === '/api/lan/rooms' || urlPath === '/api/lan/info') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache'
    });
    return res.end(JSON.stringify({
      game: 'dungeon-legends',
      port: PORT,
      lanIps: getLanIps(),
      rooms: getPublicRooms()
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

function createRoom(mode) {
  const code = makeCode();
  const room = {
    code: code,
    mode: mode || 'sk',
    hostId: null,
    status: 'lobby',
    seed: Math.floor(Math.random() * 999999),
    players: new Map(),         /* id -> { id, name, ws, token, connected, heroId, expire } */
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
    mode: room.mode,
    hostId: room.hostId,
    status: room.status,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      heroId: p.heroId,
      connected: p.connected,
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
    name: cleanName(info.name) || 'Player',
    ws: ws,
    token: token,
    connected: true,
    heroId: info.heroId || 'knight',
    expire: null
  };
  room.players.set(id, player);
  ws.meta = { room: room, playerId: id, token: token, isSK: room.mode === 'sk' };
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

function destroyRoom(room) {
  rooms.delete(room.code);
}

function removePlayer(room, playerId) {
  const p = room.players.get(playerId);
  if (!p) return;
  if (p.expire) { clearTimeout(p.expire); p.expire = null; }
  room.players.delete(playerId);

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

/* ---------------- رسائل SK ---------------- */

function skWelcome(ws, room, player, resumed) {
  send(ws, {
    t: 'sk_welcome',
    code: room.code,
    playerId: player.id,
    token: player.token,
    seed: room.seed,
    resumed: !!resumed
  });
}

function handleSkCreate(ws, msg) {
  const room = createRoom('sk');
  room.status = 'playing';
  room.seed = Number(msg.seed) || Math.floor(Math.random() * 999999);
  const player = addPlayer(room, ws, { name: msg.name || 'Host', heroId: msg.heroId || 'knight' });
  skWelcome(ws, room, player);
}

function handleSkJoin(ws, msg) {
  const code = String(msg.code || '').toUpperCase().trim();
  const room = rooms.get(code);
  if (!room || room.mode !== 'sk') return sendError(ws, 'Room not found');
  if (room.players.size >= MAX_PLAYERS) return sendError(ws, 'Room full');
  const player = addPlayer(room, ws, { name: msg.name || 'Player', heroId: msg.heroId || 'knight' });
  skWelcome(ws, room, player);
  broadcastRoom(room);
}

function handleSkResume(ws, msg) {
  const code = String(msg.code || '').toUpperCase().trim();
  const token = String(msg.token || '');
  const room = rooms.get(code);
  if (!room || room.mode !== 'sk') return sendError(ws, 'Session expired');

  let found = null;
  for (const p of room.players.values()) {
    if (p.token === token) { found = p; break; }
  }
  if (!found) return sendError(ws, 'Session expired');
  if (found.ws && found.ws !== ws && found.ws.readyState === WebSocket.OPEN) {
    return sendError(ws, 'This player is already connected');
  }

  found.ws = ws;
  found.connected = true;
  if (found.expire) { clearTimeout(found.expire); found.expire = null; }
  if (!room.hostId) room.hostId = found.id;

  ws.meta = { room: room, playerId: found.id, token: found.token, isSK: true };
  skWelcome(ws, room, found, true);
  broadcastRoom(room);
}

function handleSkState(ws, msg) {
  const meta = ws.meta;
  if (!meta || !meta.room || meta.room.mode !== 'sk') return;
  const payload = JSON.stringify({
    t: 'sk_peer_state',
    playerId: meta.playerId,
    name: cleanName(msg.name) || 'Ally',
    heroId: msg.heroId || 'knight',
    skinId: msg.skinId || null,
    x: Number(msg.x) || 400,
    y: Number(msg.y) || 260,
    aim: Number(msg.aim) || 0,
    roomId: Number(msg.roomId),
    biomeIdx: Number(msg.biomeIdx) || 0
  });
  for (const pl of meta.room.players.values()) {
    if (pl.id !== meta.playerId && pl.connected) rawSend(pl.ws, payload);
  }
}

function handleLeave(ws) {
  const meta = ws.meta;
  if (!meta) return;
  const room = meta.room;
  const playerId = meta.playerId;
  ws.meta = null;
  if (room.mode === 'sk') {
    for (const pl of room.players.values()) {
      if (pl.id !== playerId && pl.connected) send(pl.ws, { t: 'sk_peer_left', playerId: playerId });
    }
  }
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

  if (room.mode === 'sk') {
    for (const pl of room.players.values()) {
      if (pl.id !== meta.playerId && pl.connected) send(pl.ws, { t: 'sk_peer_left', playerId: meta.playerId });
    }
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
        case 'sk_create': return handleSkCreate(ws, msg);
        case 'sk_join': return handleSkJoin(ws, msg);
        case 'sk_resume': return handleSkResume(ws, msg);
        case 'sk_state': return handleSkState(ws, msg);
        case 'room_info': {
          const meta = ws.meta;
          if (meta && meta.room) return send(ws, { t: 'room', room: roomInfo(meta.room) });
          return;
        }
        case 'list_rooms': return send(ws, { t: 'rooms_update', rooms: getPublicRooms() });
        case 'ping': return send(ws, { t: 'pong', ts: msg.ts });
        case 'leave': return handleLeave(ws);
        default: return;
      }
    } catch (e) {
      console.error('message error:', e.message);
    }
  });

  ws.on('close', () => onDisconnect(ws));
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
      mode: r.mode,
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
