/* Dungeon Legends — Soul Knight Core: Object Pool (Zero-GC update loop) */
(function (root) {
  'use strict';

  function ObjectPool(factory, reset, initialSize, maxSize) {
    this._factory = factory;
    this._reset = reset || function () {};
    this._max = maxSize || 512;
    this.free = [];
    this.active = [];
    const init = initialSize || 32;
    for (let i = 0; i < init; i++) {
      this.free.push(this._factory());
    }
  }

  ObjectPool.prototype.acquire = function () {
    let item;
    if (this.free.length > 0) {
      item = this.free.pop();
    } else if (this.active.length < this._max) {
      item = this._factory();
    } else {
      item = this.active.shift();
    }
    this._reset(item);
    item._alive = true;
    this.active.push(item);
    return item;
  };

  ObjectPool.prototype.releaseAt = function (index) {
    const last = this.active.length - 1;
    const item = this.active[index];
    if (!item) return;
    item._alive = false;
    if (index !== last) {
      this.active[index] = this.active[last];
    }
    this.active.pop();
    this.free.push(item);
  };

  ObjectPool.prototype.releaseAll = function () {
    while (this.active.length > 0) {
      const item = this.active.pop();
      item._alive = false;
      this.free.push(item);
    }
  };

  ObjectPool.prototype.forEach = function (fn) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      fn(this.active[i], i);
    }
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = { ObjectPool };
  } else {
    root.DL = root.DL || {};
    root.DL.ObjectPool = ObjectPool;
  }
})(typeof window !== 'undefined' ? window : globalThis);
