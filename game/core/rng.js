/* Dungeon Legends — Soul Knight Core: Seeded RNG (Mulberry32) */
(function (root) {
  'use strict';

  function hashSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0;
    const s = String(seed || Date.now());
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function SeededRNG(seed) {
    this.seed = hashSeed(seed);
    this._state = this.seed || 1;
  }

  SeededRNG.prototype.next = function () {
    let t = (this._state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  SeededRNG.prototype.range = function (min, max) {
    return min + this.next() * (max - min);
  };

  SeededRNG.prototype.int = function (min, max) {
    return Math.floor(this.range(min, max + 1));
  };

  SeededRNG.prototype.chance = function (p) {
    return this.next() < p;
  };

  SeededRNG.prototype.pick = function (arr) {
    if (!arr || arr.length === 0) return null;
    return arr[Math.floor(this.next() * arr.length)];
  };

  SeededRNG.prototype.shuffle = function (arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = { SeededRNG, hashSeed };
  } else {
    root.DL = root.DL || {};
    root.DL.SeededRNG = SeededRNG;
    root.DL.hashSeed = hashSeed;
  }
})(typeof window !== 'undefined' ? window : globalThis);
