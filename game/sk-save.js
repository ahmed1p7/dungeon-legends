/* Dungeon Legends — Soul Knight Progression Save (localStorage, separate key so DL.Save v2 tests stay intact) */
(function (root) {
  'use strict';

  const KEY = 'dungeonLegends.sk.v1';

  function defaultData() {
    return {
      profileId: 'dl-' + Math.random().toString(36).slice(2, 10),
      version: 1,
      selectedHero: 'knight',
      selectedPet: 'cat',
      selectedSkin: {},
      characterUnlocks: ['knight', 'rogue'],
      permanentUpgrades: { maxHp: 0, armor: 0, damage: 0, energy: 0, crit: 0 },
      unlockedWeapons: ['pistol', 'sword', 'dagger', 'twin_pistols'],
      pets: ['cat'],
      totalCoins: 150,
      totalGems: 20,
      skillUpgrades: {},
      stats: { totalKills: 0, totalRuns: 0, wins: 0, bestTime: 0, bossKills: [] },
      settings: {
        music: true,
        sfx: true,
        vibration: true,
        shake: true,
        autoAim: true,
        lang: 'ar'
      }
    };
  }

  function load() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
      if (!raw) return defaultData();
      const parsed = JSON.parse(raw);
      const base = defaultData();
      return Object.assign({}, base, parsed, {
        stats: Object.assign({}, base.stats, parsed.stats || {}),
        settings: Object.assign({}, base.settings, parsed.settings || {}),
        permanentUpgrades: Object.assign({}, base.permanentUpgrades, parsed.permanentUpgrades || {})
      });
    } catch (e) {
      return defaultData();
    }
  }

  const SKSave = {
    data: load(),
    save: function () {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(KEY, JSON.stringify(this.data));
        }
      } catch (e) {}
    },
    addCoins: function (n) {
      const v = Math.max(0, Math.floor(Number(n) || 0));
      this.data.totalCoins += v;
      if (root.DL && root.DL.Save && typeof root.DL.Save.addCoins === 'function') {
        try { root.DL.Save.addCoins(v); } catch (e) {}
      }
      this.save();
    },
    spendCoins: function (n) {
      const v = Math.max(0, Math.floor(Number(n) || 0));
      if (this.data.totalCoins < v) return false;
      this.data.totalCoins -= v;
      this.save();
      return true;
    },
    unlockHero: function (id, cost) {
      if (this.data.characterUnlocks.indexOf(id) >= 0) return true;
      if (!this.spendCoins(cost)) return false;
      this.data.characterUnlocks.push(id);
      this.save();
      return true;
    },
    unlockPet: function (id, cost) {
      if (this.data.pets.indexOf(id) >= 0) return true;
      if (!this.spendCoins(cost)) return false;
      this.data.pets.push(id);
      this.save();
      return true;
    },
    recordRun: function (res) {
      this.data.stats.totalRuns++;
      this.data.stats.totalKills += res.kills || 0;
      if (res.coins) this.data.totalCoins += Math.floor(res.coins);
      if (res.bossKills && res.bossKills.length) {
        res.bossKills.forEach(function (b) {
          if (this.data.stats.bossKills.indexOf(b) < 0) this.data.stats.bossKills.push(b);
        }, this);
      }
      if (res.won) {
        this.data.stats.wins++;
        this.data.totalGems += 15;
        if (!this.data.stats.bestTime || res.time < this.data.stats.bestTime) {
          this.data.stats.bestTime = Math.floor(res.time);
        }
      }
      this.save();
    },
    setSetting: function (k, v) {
      this.data.settings[k] = v;
      this.save();
    },
    reset: function () {
      this.data = defaultData();
      this.save();
    }
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = { SKSave };
  } else {
    root.DL = root.DL || {};
    root.DL.SKSave = SKSave;
  }
})(typeof window !== 'undefined' ? window : globalThis);
