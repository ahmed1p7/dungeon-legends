/* Dungeon Legends — جلسة اللعب الفردي (المحرك يعمل محلياً بالكامل) */
(function (root) {
  'use strict';

  const DL = root.DL;
  const TICK_MS = DL.TICK_MS || 33;

  function OfflineSession(opts) {
    opts = opts || {};
    this.engine = DL.createGame({ mode: 'offline' });
    this.playerId = 'local';
    this.engine.addPlayer(this.playerId, {
      name: 'أنت',
      classId: opts.classId,
      weaponId: opts.weaponId
    });
    this.engine.start();
  }

  OfflineSession.prototype.step = function () {
    this.engine.update();
  };

  OfflineSession.prototype.setInput = function (input) {
    this.engine.setInput(this.playerId, input);
  };

  OfflineSession.prototype.getState = function () {
    return this.engine.serialize();
  };

  OfflineSession.prototype.dispose = function () {
    this.engine = null;
  };

  DL.OfflineSession = OfflineSession;
  DL.OFFLINE_TICK_MS = TICK_MS;
})(typeof window !== 'undefined' ? window : globalThis);
