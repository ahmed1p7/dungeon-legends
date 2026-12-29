/*
 * Dungeon Legends — Soul Knight Wi-Fi LAN Co-op Sync Client
 * Minecraft-style automatic discovery + shared-seed dungeon sync!
 */
(function (root) {
  'use strict';

  function SKCoop() {
    this.ws = null;
    this.code = null;
    this.playerId = null;
    this.seed = null;
    this.isHost = false;
    this.peers = new Map();
    this.syncTimer = null;
    this.onJoined = null;
    this.onPeers = null;
  }

  SKCoop.prototype._wsUrl = function (customBase) {
    if (customBase) return customBase.replace(/^http/, 'ws');
    if (typeof location !== 'undefined' && location.host && /^https?:/.test(location.protocol)) {
      return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
    }
    return 'ws://127.0.0.1:8080';
  };

  SKCoop.prototype._connect = function (onOpen) {
    this.disconnect();
    const ws = new WebSocket(this._wsUrl());
    this.ws = ws;
    const self = this;
    ws.onopen = function () { if (onOpen) onOpen(ws); };
    ws.onmessage = function (ev) {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      self._handle(msg);
    };
    ws.onclose = function () { self._stopLoop(); };
    ws.onerror = function () {};
  };

  SKCoop.prototype.host = function (name, heroId, seed, onJoined) {
    this.onJoined = onJoined;
    this.isHost = true;
    const self = this;
    this._connect(function (ws) {
      ws.send(JSON.stringify({ t: 'sk_create', name: name || 'Host', heroId: heroId || 'knight', seed: seed || Math.floor(Math.random() * 999999) }));
    });
  };

  SKCoop.prototype.join = function (code, name, heroId, onJoined) {
    this.onJoined = onJoined;
    this.isHost = false;
    const self = this;
    this._connect(function (ws) {
      ws.send(JSON.stringify({ t: 'sk_join', code: String(code || '').toUpperCase(), name: name || 'Player', heroId: heroId || 'knight' }));
    });
  };

  SKCoop.prototype._handle = function (msg) {
    if (msg.t === 'sk_welcome') {
      this.playerId = msg.playerId;
      this.code = msg.code;
      this.seed = msg.seed;
      if (this.onJoined) this.onJoined(msg);
    } else if (msg.t === 'sk_peer_state') {
      if (msg.playerId === this.playerId) return;
      this.peers.set(msg.playerId, {
        id: msg.playerId,
        name: msg.name,
        heroId: msg.heroId,
        x: msg.x,
        y: msg.y,
        aim: msg.aim,
        roomId: msg.roomId,
        biomeIdx: msg.biomeIdx,
        ts: Date.now()
      });
      if (this.onPeers) this.onPeers(Array.from(this.peers.values()));
    } else if (msg.t === 'sk_peer_left') {
      this.peers.delete(msg.playerId);
      if (this.onPeers) this.onPeers(Array.from(this.peers.values()));
    }
  };

  SKCoop.prototype.startSync = function (engine, name) {
    this._stopLoop();
    const self = this;
    this.syncTimer = setInterval(function () {
      if (!self.ws || self.ws.readyState !== 1 || !engine || !engine.state.player) return;
      const p = engine.state.player;
      self.ws.send(JSON.stringify({
        t: 'sk_state',
        name: name || 'Hero',
        heroId: p.heroId,
        x: Math.round(p.x),
        y: Math.round(p.y),
        aim: Number(p.aim.toFixed(2)),
        roomId: engine.state.dungeon ? engine.state.dungeon.currentId : -1,
        biomeIdx: engine.state.biomeIdx || 0
      }));
      // Inject same-room teammates into renderer
      const myRoom = engine.state.dungeon ? engine.state.dungeon.currentId : -1;
      const now = Date.now();
      const visible = [];
      for (const [id, pr] of self.peers.entries()) {
        if (now - pr.ts > 6000) { self.peers.delete(id); continue; }
        if (pr.roomId === myRoom && pr.biomeIdx === (engine.state.biomeIdx || 0)) {
          visible.push(pr);
        }
      }
      engine.state.remotePlayers = visible;
    }, 50);
  };

  SKCoop.prototype._stopLoop = function () {
    if (this.syncTimer) { clearInterval(this.syncTimer); this.syncTimer = null; }
  };

  SKCoop.prototype.disconnect = function () {
    this._stopLoop();
    this.peers.clear();
    if (this.ws) { try { this.ws.close(); } catch (e) {} this.ws = null; }
  };

  if (typeof module === 'object' && module.exports) module.exports = { SKCoop };
  else { root.DL = root.DL || {}; root.DL.SKCoop = SKCoop; }
})(typeof window !== 'undefined' ? window : globalThis);
