/* Dungeon Legends — جلسة اللعب الفردي (المحرك يعمل محلياً بالكامل) */
(function (root) {
  'use strict';

  const DL = root.DL;
  const TICK_MS = DL.TICK_MS || 33;

  function OfflineSession(opts) {
    opts = opts || {};
    /* reviveLimit: عدد الإحياءات المتاحة في الجولة (إعلان/جواهر) — الفردي فقط */
    this.engine = DL.createGame({
      mode: 'offline',
      reviveLimit: Number.isFinite(opts.reviveLimit) ? opts.reviveLimit : 0
    });
    this.playerId = 'local';
    /* الترقيات الدائمة تُطبَّق هنا فقط (اللعب الفردي) — الأونلاين بلا تغيير */
    this.engine.addPlayer(this.playerId, {
      name: 'أنت',
      classId: opts.classId,
      weaponId: opts.weaponId,
      upgrades: opts.upgrades
    });
    this.engine.start();
  }

  /* إحياء اللاعب المحلي أثناء نافذة الانتظار (بإعلان أو جواهر) */
  OfflineSession.prototype.revive = function () {
    return this.engine ? this.engine.revive(this.playerId) : false;
  };

  /* الاستسلام أثناء نافذة الإحياء — ينهي الجولة فوراً */
  OfflineSession.prototype.surrender = function () {
    return this.engine ? this.engine.surrender() : false;
  };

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
