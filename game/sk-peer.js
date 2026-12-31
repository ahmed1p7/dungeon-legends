/*
 * Dungeon Legends — اللعب مع الأصدقاء عبر PeerJS (WebRTC، بلا سيرفر خاص)
 * المضيف هو المصدر الموثوق: يولّد الخريطة والأعداء والموجات ويحسب الضرر.
 * الضيوف يحاكون حركتهم وإطلاقهم ويُرسلون الضرر للمضيف، ويعرضون لقطة
 * حالة الأعداء من المضيف. الغنائم مخصصة لكل لاعب، والإحياء قرب الأصدقاء.
 *
 * نقل الرسائل مجرد عن المحرك حتى يمكن اختباره في Node بدون PeerJS:
 *   SKPeer.useTransport({ send(id,msg), broadcast(msg), onClose(id), ... })
 */
(function (root) {
  'use strict';

  const DL = root.DL || {};
  let PeerCtor = root.Peer || null; // PeerJS global (loaded from CDN)

  const SKPeer = {
    active: false,
    isHost: false,
    myId: null,
    code: null,
    peer: null,
    conns: {},            // peerId -> DataConnection
    players: {},          // peerId -> profile { name, level, heroId, skinId }
    started: false,

    handlers: {},         // msg type -> fn (set by sk-game)
    onCloseCb: null,      // peerId => void
    onStartCb: null,      // payload => void
    onLobbyCb: null,      // players => void
    onDownedCb: null,     // peerId => void
    onReviveCb: null,     // peerId => void
    onGoodbyeCb: null     // peerId, reason => void
  };

  function code6() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function hostPeerId(code) { return 'DLG-' + code; }

  /* ------------ transport abstraction (testable) ------------ */
  let transport = null;
  SKPeer.useTransport = function (t) { transport = t; };

  function rawBroadcast(msg, exceptId) {
    if (transport) return transport.broadcast(msg, exceptId);
    for (const pid in SKPeer.conns) {
      if (pid === exceptId) continue;
      try { SKPeer.conns[pid].send(msg); } catch (e) {}
    }
  }

  function rawSend(peerId, msg) {
    if (transport) return transport.send(peerId, msg);
    const c = SKPeer.conns[peerId];
    if (c) { try { c.send(msg); } catch (e) {} }
  }

  /* ------------ message routing ------------ */
  function handleMessage(fromId, msg) {
    if (!msg || typeof msg.t !== 'string') return;
    const h = SKPeer.handlers[msg.t];
    if (h) h(fromId, msg);
  }

  function wireConn(conn) {
    conn.on('data', function (msg) { handleMessage(conn.peer, msg); });
    conn.on('close', function () {
      delete SKPeer.conns[conn.peer];
      delete SKPeer.players[conn.peer];
      if (SKPeer.onCloseCb) SKPeer.onCloseCb(conn.peer, 'closed');
      if (SKPeer.started || !SKPeer.isHost) SKPeer.broadcastPlayers();
    });
    conn.on('error', function () { /* ignore — close handles cleanup */ });
  }

  /* ------------ host ------------ */
  SKPeer.create = function (profile, cb) {
    if (!PeerCtor) { if (cb) cb(null, 'no-peerjs'); return; }
    SKPeer.isHost = true;
    SKPeer.myId = 'HOST';
    SKPeer.players['HOST'] = profile;
    const attempt = function (triesLeft) {
      const code = code6();
      const peer = new PeerCtor(hostPeerId(code), { debug: 0 });
      peer.on('open', function () {
        SKPeer.peer = peer;
        SKPeer.code = code;
        SKPeer.active = true;
        peer.on('connection', function (conn) {
          SKPeer.conns[conn.peer] = conn;
          wireConn(conn);
        });
        if (cb) cb(code);
      });
      peer.on('error', function (err) {
        // id taken → room code collision: retry with a new code
        if (err && err.type === 'unavailable-id' && triesLeft > 0) {
          try { peer.destroy(); } catch (e) {}
          attempt(triesLeft - 1);
        } else if (cb) {
          cb(null, err && err.type || 'error');
          SKPeer.active = false;
        }
      });
    };
    attempt(5);
  };

  /* ------------ guest ------------ */
  SKPeer.join = function (code, profile, cb) {
    if (!PeerCtor) { if (cb) cb(null, 'no-peerjs'); return; }
    SKPeer.isHost = false;
    const peer = new PeerCtor(null, { debug: 0 });
    peer.on('open', function (myId) {
      SKPeer.myId = myId;
      const conn = peer.connect(hostPeerId(String(code).toUpperCase()), { reliable: true });
      const failTimer = setTimeout(function () {
        if (!SKPeer.active) { if (cb) cb(null, 'timeout'); try { peer.destroy(); } catch (e) {} }
      }, 12000);
      conn.on('open', function () {
        clearTimeout(failTimer);
        SKPeer.peer = peer;
        SKPeer.code = String(code).toUpperCase();
        SKPeer.conns[conn.peer] = conn;
        SKPeer.players[conn.peer] = profile;
        SKPeer.active = true;
        wireConn(conn);
        SKPeer.sendHello(profile);
        if (cb) cb(SKPeer.code);
      });
      conn.on('error', function () { /* handled by close/timeout */ });
    });
    peer.on('error', function (err) {
      if (!SKPeer.active && cb) cb(null, err && err.type || 'error');
    });
  };

  /* ------------ leaving ------------ */
  SKPeer.leave = function (reason) {
    if (SKPeer.started) {
      rawBroadcast({ t: 'goodbye', id: SKPeer.myId, reason: reason || 'left' }, null);
    }
    for (const pid in SKPeer.conns) {
      try { SKPeer.conns[pid].close(); } catch (e) {}
    }
    if (SKPeer.peer) { try { SKPeer.peer.destroy(); } catch (e) {} }
    SKPeer.conns = {};
    SKPeer.players = {};
    SKPeer.peer = null;
    SKPeer.active = false;
    SKPeer.started = false;
    SKPeer.code = null;
    SKPeer.myId = null;
  };

  /* ------------ lobby & profile exchange ------------ */
  SKPeer.sendHello = function (profile) {
    rawBroadcast({ t: 'hello', id: SKPeer.myId, profile: profile }, SKPeer.isHost ? null : SKPeer.myId);
    if (!SKPeer.isHost) {
      // الضيف يرسل مباشرة للمضيف أيضاً (broadcast يمر عبر الجميع)
    }
  };

  SKPeer.broadcastPlayers = function () {
    const list = SKPeer.playersSnapshot();
    rawBroadcast({ t: 'lobby', players: list }, null);
    if (SKPeer.onLobbyCb) SKPeer.onLobbyCb(list);
  };

  SKPeer.playersSnapshot = function () {
    const list = [];
    for (const pid in SKPeer.players) {
      const pl = SKPeer.players[pid];
      list.push({ id: pid, name: pl.name, level: pl.level || 1, heroId: pl.heroId || 'knight', skinId: pl.skinId || null });
    }
    return list;
  };

  /* ------------ start & game relay ------------ */
  SKPeer.startGame = function (payload) {
    SKPeer.started = true;
    rawBroadcast(Object.assign({ t: 'start' }, payload || {}), null);
    if (SKPeer.onStartCb) SKPeer.onStartCb(payload || {});
  };

  SKPeer.sendGame = function (msg) {
    if (!SKPeer.started) return;
    rawBroadcast(msg, SKPeer.isHost ? null : SKPeer.myId);
  };

  SKPeer.onMessage = function (type, fn) {
    SKPeer.handlers[type] = fn;
  };

  SKPeer.handleExternal = function (fromId, msg) { handleMessage(fromId, msg); };

  /* lobby handlers wired once */
  SKPeer.onMessage('hello', function (fromId, msg) {
    SKPeer.players[fromId] = msg.profile || { name: 'Player' };
    // المضيف يعيد إرسال قائمة اللاعبين للجميع
    if (SKPeer.isHost) {
      const list = SKPeer.playersSnapshot();
      rawBroadcast({ t: 'lobby', players: list }, null);
      if (SKPeer.onLobbyCb) SKPeer.onLobbyCb(list);
    }
  });
  SKPeer.onMessage('lobby', function (fromId, msg) {
    if (msg.players) {
      SKPeer.players = {};
      msg.players.forEach(function (pl) { SKPeer.players[pl.id] = pl; });
      if (SKPeer.onLobbyCb) SKPeer.onLobbyCb(msg.players);
    }
  });
  SKPeer.onMessage('start', function (fromId, msg) {
    SKPeer.started = true;
    if (SKPeer.onStartCb) SKPeer.onStartCb(msg);
  });
  SKPeer.onMessage('goodbye', function (fromId, msg) {
    if (SKPeer.onGoodbyeCb) SKPeer.onGoodbyeCb(msg.id || fromId, msg.reason || 'left');
  });
  SKPeer.onMessage('downed', function (fromId) {
    if (SKPeer.onDownedCb) SKPeer.onDownedCb(fromId);
  });
  SKPeer.onMessage('revive', function (fromId, msg) {
    if (SKPeer.onReviveCb) SKPeer.onReviveCb(msg && msg.target || fromId);
  });

  SKPeer.isAvailable = function () { return !!PeerCtor; };

  if (typeof module === 'object' && module.exports) {
    module.exports = { SKPeer };
  } else {
    root.DL = root.DL || {};
    root.DL.SKPeer = SKPeer;
  }
})(typeof window !== 'undefined' ? window : globalThis);
