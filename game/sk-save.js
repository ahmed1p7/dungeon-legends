/* Dungeon Legends — Soul Knight Progression Save (localStorage, key dungeonLegends.sk.v1)
 * Owns: currencies (coins/gems), hero & weapon & skin unlocks, permanent upgrades,
 * loadout, quests, achievements, daily streak state, run stats, settings.
 * A soft one-time migration adopts a larger legacy classic balance so the player
 * never loses coins/gems earned in the old UI. */
(function (root) {
  'use strict';

  const KEY = 'dungeonLegends.sk.v1';
  const CLASSIC_KEY = 'dungeonLegends.save.v1';

  function defaultData() {
    return {
      profileId: 'dl-' + Math.random().toString(36).slice(2, 10),
      version: 2,
      selectedHero: 'knight',
      selectedPet: 'cat',
      selectedSkin: {},            // heroId -> skinId
      ownedSkins: [],              // ['knight_crimson', ...]
      ownedCosmetics: { weapons: [], pets: [], trails: [], accessories: [], frames: ['bronze'] },
      selectedCosmetics: { weaponSkin: null, petSkin: null, trail: null, accessory: null, frame: 'bronze' },
      loadout: { slot0: null, slot1: null }, // equipped weapon overrides (null = hero default)
      characterUnlocks: ['knight', 'rogue'],
      permanentUpgrades: { maxHp: 0, armor: 0, damage: 0, energy: 0, crit: 0 },
      unlockedWeapons: ['pistol', 'sword', 'dagger', 'twin_pistols'],
      pets: ['cat'],
      totalCoins: 150,
      totalGems: 20,
      tutorialDone: false,
      quests: { day: null, list: [] },
      achievements: [],            // claimed achievement ids
      selectedTitle: null,
      uiLayout: { scale: 1, buttons: {} },
      playerName: null,             // 3-15 chars, set on first launch
      account: { mode: 'guest', googleSub: null, googleName: null, googlePicture: null },
      playerXp: 0,
      playtime: 0,                  // seconds of actual play
      heroRuns: {},                 // heroId -> run count (favorite hero)
      highestStage: 0,              // global stage number (world*5 + stage)
      homeUpgrades: { banner: false, trophy: false, fountain: false },
      daily: { lastClaim: null, streak: 0, freeBox: { lastOpen: 0 } },
      monthlyBonus: { lastMonth: null },
      wheel: { lastSpin: null },
      seasonTicket: false,
      seasonPoints: 0,
      dupesConverted: 0,
      time: { lastSeen: 0 },
      skillUpgrades: {},
      heroXp: {},
      stats: { totalKills: 0, totalRuns: 0, wins: 0, bestTime: 0, bossKills: [], stagesCleared: 0, roomsCleared: 0 },
      settings: {
        music: true,
        sfx: true,
        vibration: true,
        shake: true,
        autoAim: true,
        aimMode: 'auto',
        lang: 'ar'
      }
    };
  }

  /* One-time soft migration from the legacy classic save: if it holds a larger
     balance than the SK profile, adopt it so the player never loses progress. */
  function migrateFromClassic(data) {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(CLASSIC_KEY);
      if (!raw) return;
      const classic = JSON.parse(raw);
      if (!classic || typeof classic !== 'object') return;
      const cCoins = Math.floor(Number(classic.coins) || 0);
      const cGems = Math.floor(Number(classic.gems) || 0);
      if (cCoins > data.totalCoins) data.totalCoins = cCoins;
      if (cGems > data.totalGems) data.totalGems = cGems;
    } catch (e) {}
  }

  function load() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
      if (!raw) {
        const fresh = defaultData();
        migrateFromClassic(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw);
      const base = defaultData();
      return Object.assign({}, base, parsed, {
        stats: Object.assign({}, base.stats, parsed.stats || {}),
        settings: Object.assign({}, base.settings, parsed.settings || {}),
        permanentUpgrades: Object.assign({}, base.permanentUpgrades, parsed.permanentUpgrades || {}),
        loadout: Object.assign({}, base.loadout, parsed.loadout || {}),
        time: Object.assign({}, base.time, parsed.time || {}),
        daily: Object.assign({}, base.daily, parsed.daily || {}),
        monthlyBonus: Object.assign({}, base.monthlyBonus, parsed.monthlyBonus || {}),
        wheel: Object.assign({}, base.wheel, parsed.wheel || {}),
        quests: Object.assign({}, base.quests, parsed.quests || {}),
        heroXp: Object.assign({}, base.heroXp, parsed.heroXp || {}),
        homeUpgrades: Object.assign({}, base.homeUpgrades, parsed.homeUpgrades || {}),
        skillUpgrades: Object.assign({}, base.skillUpgrades, parsed.skillUpgrades || {}),
        selectedSkin: Object.assign({}, base.selectedSkin, parsed.selectedSkin || {}),
        ownedCosmetics: (function () {
          const baseC = base.ownedCosmetics, got = parsed.ownedCosmetics || {};
          const out = {};
          Object.keys(baseC).forEach(function (k) { out[k] = (got[k] || []).slice(); });
          return out;
        })(),
        selectedCosmetics: Object.assign({}, base.selectedCosmetics, parsed.selectedCosmetics || {}),
        uiLayout: Object.assign({}, base.uiLayout, parsed.uiLayout || {}),
        account: Object.assign({}, base.account, parsed.account || {}),
        heroRuns: Object.assign({}, base.heroRuns, parsed.heroRuns || {})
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
      this.data.stats.coinsEarned = (this.data.stats.coinsEarned || 0) + v;
      this.save();
    },
    spendCoins: function (n) {
      const v = Math.max(0, Math.floor(Number(n) || 0));
      if (this.data.totalCoins < v) return false;
      this.data.totalCoins -= v;
      this.save();
      return true;
    },
    addGems: function (n) {
      const v = Math.max(0, Math.floor(Number(n) || 0));
      this.data.totalGems += v;
      this.save();
    },
    spendGems: function (n) {
      const v = Math.max(0, Math.floor(Number(n) || 0));
      if (this.data.totalGems < v) return false;
      this.data.totalGems -= v;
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
    unlockWeapon: function (id) {
      if (this.data.unlockedWeapons.indexOf(id) >= 0) return true;
      this.data.unlockedWeapons.push(id);
      this.save();
    },
    unlockSkin: function (heroId, skinId, price) {
      const key = heroId + '_' + skinId;
      if (this.data.ownedSkins.indexOf(key) >= 0) return true;
      if (!this.spendGems(price)) return false;
      this.data.ownedSkins.push(key);
      this.save();
      return true;
    },
    selectSkin: function (heroId, skinId) {
      if (skinId === null) delete this.data.selectedSkin[heroId];
      else this.data.selectedSkin[heroId] = skinId;
      this.save();
    },
    unlockCosmetic: function (kind, id, price) {
      const list = this.data.ownedCosmetics[kind];
      if (!list || list.indexOf(id) >= 0) return true;
      if (!this.spendGems(price)) return false;
      list.push(id);
      this.save();
      return true;
    },
    selectCosmetic: function (kind, id) {
      /* owned lists use plural kinds; selected keys are singular */
      const key = { weapons: 'weaponSkin', pets: 'petSkin', trails: 'trail', accessories: 'accessory', frames: 'frame' }[kind] || kind;
      if (!this.data.selectedCosmetics.hasOwnProperty(key)) return;
      this.data.selectedCosmetics[key] = id;
      this.save();
    },
    setLoadoutSlot: function (slot, weaponId) {
      if (slot !== 0 && slot !== 1) return;
      this.data.loadout[slot === 0 ? 'slot0' : 'slot1'] = weaponId || null;
      this.save();
    },
    recordRun: function (res) {
      this.data.stats.totalRuns++;
      this.data.stats.totalKills += res.kills || 0;
      this.data.stats.roomsCleared += res.roomsCleared || 0;
      this.data.stats.stagesCleared += res.stagesCleared || 0;
      this.data.stats.bossKillsTotal = (this.data.stats.bossKillsTotal || 0) + ((res.bossKills && res.bossKills.length) || 0);
      if (res.coins) this.data.totalCoins += Math.floor(res.coins);
      if (res.gems) this.data.totalGems += Math.floor(res.gems);
      if (res.bossKills && res.bossKills.length) {
        res.bossKills.forEach(function (b) {
          if (this.data.stats.bossKills.indexOf(b) < 0) this.data.stats.bossKills.push(b);
        }, this);
      }
      if (!res.won) this.data.stats.deaths = (this.data.stats.deaths || 0) + 1;
      this.data.playerXp = (this.data.playerXp || 0) + ((res.kills || 0) * 2) + ((res.stagesCleared || 0) * 25) + (res.won ? 100 : 0);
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
    addHeroXp: function (heroId, n) {
      this.data.heroXp[heroId] = (this.data.heroXp[heroId] || 0) + Math.max(0, Math.floor(n));
      this.save();
    },
    heroLevel: function (heroId) {
      return 1 + Math.min(9, Math.floor((this.data.heroXp[heroId] || 0) / 500));
    },
    heroXpIntoLevel: function (heroId) {
      const xp = this.data.heroXp[heroId] || 0;
      return { into: xp % 500, need: 500 };
    },
    skillUp: function (heroId, nodeKey, cost) {
      if (!this.data.skillUpgrades[heroId]) this.data.skillUpgrades[heroId] = { dmg: 0, cd: 0, stat: 0, second: null };
      const su = this.data.skillUpgrades[heroId];
      if (su[nodeKey] === undefined) return false;
      if (su[nodeKey] >= 3) return false;
      if (!this.spendCoins(cost)) return false;
      su[nodeKey]++;
      this.save();
      return true;
    },
    setSecondSkill: function (heroId, id) {
      if (!this.data.skillUpgrades[heroId]) this.data.skillUpgrades[heroId] = { dmg: 0, cd: 0, stat: 0, second: null };
      this.data.skillUpgrades[heroId].second = id;
      this.save();
    },
    canClaimMonthly: function (monthKey) {
      return this.data.monthlyBonus.lastMonth !== monthKey;
    },
    claimMonthly: function (monthKey, reward) {
      if (!this.canClaimMonthly(monthKey)) return false;
      this.data.monthlyBonus.lastMonth = monthKey;
      if (reward.coins) this.addCoins(reward.coins);
      if (reward.gems) this.addGems(reward.gems);
      this.save();
      return true;
    },
    canSpinWheel: function (dayKey) {
      return this.data.wheel.lastSpin !== dayKey;
    },
    spinWheel: function (dayKey, prize) {
      if (!this.canSpinWheel(dayKey)) return false;
      this.data.wheel.lastSpin = dayKey;
      if (prize.coins) this.addCoins(prize.coins);
      if (prize.gems) this.addGems(prize.gems);
      this.save();
      return true;
    },
    buySeasonTicket: function (price) {
      if (this.data.seasonTicket) return true;
      if (!this.spendGems(price)) return false;
      this.data.seasonTicket = true;
      this.save();
      return true;
    },
    addSeasonPoints: function (n) {
      if (n <= 0) return;
      this.data.seasonPoints += n;
      this.save();
    },
    convertDuplicate: function (kind) {
      // Duplicate purchases auto-convert to gems — handled by shop logic
      this.data.dupesConverted++;
      this.addGems(10);
      this.save();
    },
    selectTitle: function (id) {
      this.data.selectedTitle = id;
      this.save();
    },
    buyHomeUpgrade: function (key, price) {
      if (this.data.homeUpgrades[key]) return true;
      if (!this.spendCoins(price)) return false;
      this.data.homeUpgrades[key] = true;
      this.save();
      return true;
    },
    /* ---- Account / profile ---- */
    isNameValid: function (name) {
      if (typeof name !== 'string') return false;
      const t = name.trim();
      if (t.length < 3 || t.length > 15) return false;
      // Arabic or English letters, numbers, space, _ and -
      return /^[\u0600-\u06FFa-zA-Z0-9_\- ]+$/.test(t);
    },
    setName: function (name) {
      if (!this.isNameValid(name)) return false;
      this.data.playerName = name.trim();
      this.save();
      return true;
    },
    setAccount: function (mode, google) {
      this.data.account = {
        mode: mode === 'google' ? 'google' : 'guest',
        googleSub: (google && google.sub) || null,
        googleName: (google && google.name) || null,
        googlePicture: (google && google.picture) || null
      };
      this.save();
    },
    logoutAccount: function () {
      // تقدم اللاعب لا يُمس — يعود فقط لوضع الضيف
      this.data.account = { mode: 'guest', googleSub: null, googleName: null, googlePicture: null };
      this.save();
    },
    addPlayerXp: function (n) {
      this.data.playerXp += Math.max(0, Math.floor(n));
      this.save();
    },
    playerLevel: function () {
      return 1 + Math.floor((this.data.playerXp || 0) / 1000);
    },
    playerXpInto: function () {
      const xp = this.data.playerXp || 0;
      return { into: xp % 1000, need: 1000 };
    },
    addPlaytime: function (sec) {
      this.data.playtime = (this.data.playtime || 0) + Math.max(0, sec);
    },
    addHeroRun: function (heroId) {
      this.data.heroRuns[heroId] = (this.data.heroRuns[heroId] || 0) + 1;
      this.save();
    },
    favoriteHero: function () {
      let best = null, n = 0;
      for (const k in this.data.heroRuns) {
        if (this.data.heroRuns[k] > n) { n = this.data.heroRuns[k]; best = k; }
      }
      return best;
    },
    setHighestStage: function (globalStage) {
      if (globalStage > (this.data.highestStage || 0)) {
        this.data.highestStage = globalStage;
        this.save();
      }
    },
    markTutorialDone: function () {
      this.data.tutorialDone = true;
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
