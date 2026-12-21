/* Dungeon Legends — Soul Knight Core: Event Bus (Browser + Node) */
(function (root) {
  'use strict';

  function EventBus() {
    this._listeners = new Map();
  }

  EventBus.prototype.on = function (event, fn) {
    if (!this._listeners.has(event)) this._listeners.set(event, []);
    this._listeners.get(event).push(fn);
    const self = this;
    return function unsubscribe() { self.off(event, fn); };
  };

  EventBus.prototype.once = function (event, fn) {
    const self = this;
    const wrap = function (payload) {
      self.off(event, wrap);
      fn(payload);
    };
    return this.on(event, wrap);
  };

  EventBus.prototype.off = function (event, fn) {
    const list = this._listeners.get(event);
    if (!list) return;
    const idx = list.indexOf(fn);
    if (idx >= 0) list.splice(idx, 1);
  };

  EventBus.prototype.emit = function (event, payload) {
    const list = this._listeners.get(event);
    if (!list || list.length === 0) return;
    const copy = list.slice();
    for (let i = 0; i < copy.length; i++) {
      copy[i](payload);
    }
  };

  EventBus.prototype.clear = function () {
    this._listeners.clear();
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = { EventBus };
  } else {
    root.DL = root.DL || {};
    root.DL.EventBus = EventBus;
  }
})(typeof window !== 'undefined' ? window : globalThis);
