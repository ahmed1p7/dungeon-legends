/*
 * Dungeon Legends — عميل اللعب الجماعي
 * يتصل بخادم Wi-Fi، ينشئ غرفة أو ينضم إليها، ويعيد المحاولة تلقائياً عند انقطاع الاتصال.
 */
(function (root) {
  'use strict';

  const DL = root.DL;

  function OnlineClient(opts) {
    opts = opts || {};
    this.serverUrl = opts.serverUrl;
    this.name = opts.name || 'لاعب';
    this.classId = opts.classId || 'knight';
    this.weaponId = opts.weaponId || 0;
    this.roomCode = opts.roomCode || null;   /* null = إنشاء غرفة جديدة */
    this.handlers = opts.handlers || {};

    this.ws = null;
    this.playerId = null;
    this.token = null;
    this.code = null;
    this.room = null;
    this.status = 'idle';
    this.lastState = null;

    this.input = { x: 0, y: 0, aim: 0, fire: false, skill: false };
    this.reconnectAttempts = 0;
    this.maxReconnect = 10;
    this.reconnectTimer = null;
    this.inputTimer = null;
    this.intentionalClose = false;
  }

  OnlineClient.prototype.emitStatus = function (status, extra) {
    this.status = status;
    if (this.handlers.onStatus) this.handlers.onStatus(status, extra || null);
  };

  OnlineClient.prototype.send = function (msg) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  };

  OnlineClient.prototype.connect = function () {
    this.intentionalClose = false;
    this.open();
  };

  OnlineClient.prototype.open = function () {
    const self = this;
    this.emitStatus(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    let ws;
    try {
      ws = new WebSocket(this.serverUrl);
    } catch (e) {
      this.emitStatus('failed');
      return;
    }
    this.ws = ws;

    ws.onopen = function () {
      self.reconnectAttempts = 0;
      self.emitStatus('online');
      if (self.token && self.code) {
        self.send({ t: 'resume', code: self.code, token: self.token });
      } else if (self.roomCode) {
        self.send({
          t: 'join',
          code: self.roomCode,
          name: self.name,
          classId: self.classId,
          weaponId: self.weaponId
        });
      } else {
        self.send({
          t: 'create',
          name: self.name,
          classId: self.classId,
          weaponId: self.weaponId
        });
      }
      self.startInputLoop();
    };

    ws.onmessage = function (ev) {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      self.handle(msg);
    };

    ws.onerror = function () { /* يتبعه onclose */ };

    ws.onclose = function () {
      self.stopInputLoop();
      self.ws = null;
      if (self.intentionalClose) {
        self.emitStatus('closed');
        return;
      }
      self.tryReconnect();
    };
  };

  OnlineClient.prototype.handle = function (msg) {
    switch (msg.t) {
      case 'welcome':
        this.playerId = msg.playerId;
        this.token = msg.token;
        this.code = msg.code;
        if (this.handlers.onWelcome) this.handlers.onWelcome(msg);
        break;
      case 'room':
        this.room = msg.room;
        if (this.handlers.onRoom) this.handlers.onRoom(msg.room);
        break;
      case 'state':
        this.lastState = msg;
        if (this.handlers.onState) this.handlers.onState(msg);
        break;
      case 'error':
        if (this.handlers.onError) this.handlers.onError(msg.message);
        break;
      case 'left':
        if (this.handlers.onLeft) this.handlers.onLeft(msg.reason);
        break;
      case 'pong':
        if (this.handlers.onPong) this.handlers.onPong(msg.ts);
        break;
      default:
        break;
    }
  };

  OnlineClient.prototype.tryReconnect = function () {
    const self = this;
    if (this.reconnectAttempts >= this.maxReconnect) {
      this.emitStatus('failed');
      return;
    }
    this.reconnectAttempts++;
    this.emitStatus('reconnecting', { attempt: this.reconnectAttempts, max: this.maxReconnect });
    const delay = Math.min(5000, 1000 * this.reconnectAttempts);
    this.reconnectTimer = setTimeout(function () { self.open(); }, delay);
  };

  OnlineClient.prototype.startInputLoop = function () {
    const self = this;
    this.stopInputLoop();
    this.inputTimer = setInterval(function () {
      if (self.ws && self.ws.readyState === 1) {
        self.send({ t: 'input', x: self.input.x, y: self.input.y, aim: self.input.aim, fire: self.input.fire, skill: self.input.skill });
      }
    }, 33);
  };

  OnlineClient.prototype.stopInputLoop = function () {
    if (this.inputTimer) { clearInterval(this.inputTimer); this.inputTimer = null; }
  };

  OnlineClient.prototype.setInput = function (input) {
    this.input.x = input.x || 0;
    this.input.y = input.y || 0;
    this.input.aim = input.aim || 0;
    this.input.fire = !!input.fire;
    this.input.skill = !!input.skill;
  };

  OnlineClient.prototype.select = function (classId, weaponId) {
    this.classId = classId;
    this.weaponId = weaponId;
    this.send({ t: 'select', classId: classId, weaponId: weaponId });
  };

  OnlineClient.prototype.startMatch = function () {
    this.send({ t: 'start' });
  };

  OnlineClient.prototype.leave = function () {
    this.intentionalClose = true;
    this.send({ t: 'leave' });
    this.dispose();
  };

  OnlineClient.prototype.dispose = function () {
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this.stopInputLoop();
    this.intentionalClose = true;
    if (this.ws) {
      try { this.ws.close(); } catch (e) { /* تجاهل */ }
      this.ws = null;
    }
    this.emitStatus('closed');
  };

  DL.OnlineClient = OnlineClient;
})(typeof window !== 'undefined' ? window : globalThis);
