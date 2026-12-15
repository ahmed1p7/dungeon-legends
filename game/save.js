/* Dungeon Legends — حفظ التقدم محلياً (المتصفح / WebView) */
(function (root) {
  'use strict';

  const KEY = 'dungeonLegends.save.v1';

  const DEFAULTS = {
    coins: 0,
    bestWave: 0,
    bestKills: 0,
    runs: 0,
    hero: 'knight',
    weapon: 0,
    settings: {
      sound: true,
      autoAim: true,
      vibration: true
    }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    let data = clone(DEFAULTS);
    try {
      const raw = root.localStorage && root.localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        data = Object.assign(data, parsed);
        data.settings = Object.assign(clone(DEFAULTS.settings), parsed.settings || {});
      }
    } catch (e) { /* تخزين غير متاح: نعمل بالذاكرة */ }
    return data;
  }

  let data = load();

  function save() {
    try {
      if (root.localStorage) root.localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) { /* تجاهل */ }
  }

  function addCoins(n) {
    data.coins = Math.max(0, data.coins + n);
    save();
    return data.coins;
  }

  function recordRun(wave, kills, coinsEarned) {
    data.runs++;
    if (wave > data.bestWave) data.bestWave = wave;
    if (kills > data.bestKills) data.bestKills = kills;
    data.coins += coinsEarned;
    save();
  }

  function setSetting(key, value) {
    data.settings[key] = value;
    save();
  }

  function reset() {
    data = clone(DEFAULTS);
    save();
  }

  root.DL = root.DL || {};
  root.DL.Save = {
    get data() { return data; },
    load: load,
    save: save,
    addCoins: addCoins,
    recordRun: recordRun,
    setSetting: setSetting,
    reset: reset
  };
})(typeof window !== 'undefined' ? window : globalThis);
