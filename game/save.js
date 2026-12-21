/* Dungeon Legends — حفظ التقدم محلياً (المتصفح / WebView)
 * ============================================================
 * الإصدار 2 من نظام الحفظ:
 *  - عملات (coins) وجواهر (gems) ومستوى لاعب وخبرة (playerLevel/xp)
 *  - أبطال وأسلحة مملوكة (ownedHeroes/ownedWeapons)
 *  - ترقيات دائمة (upgrades) وإحصائيات (stats)
 *  - مكافأة يومية (daily) ومهام (missions) وسجل مشتريات (purchases)
 *  - ترحيل تلقائي من حفظ v1 القديم (نفس المفتاح) دون فقدان العملات أو أفضل موجة
 *  - بصمة تحقق (checksum) لاكتشاف التعديل اليدوي على الحفظ
 *  - نسخة احتياطية بمفتاح آخر تُستعاد تلقائياً إن تلف الحفظ الرئيسي
 *
 * الواجهة DL.Save متوافقة مع client.js الحالي:
 * data, load, save, addCoins, recordRun, setSetting, reset
 * وأضيقت دوال الاقتصاد الجديدة أدناه.
 */
(function (root) {
  'use strict';

  /* المفتاح الرئيسي كما كان في v1 — لا نغيّره حتى لا يفقد اللاعبون تقدمهم */
  const KEY = 'dungeonLegends.save.v1';
  /* النسخة الاحتياطية بمفتاح آخر */
  const BACKUP_KEY = 'dungeonLegends.save.v1.backup';

  const SCHEMA_VERSION = 2;
  const CHECKSUM_SALT = 'DL#save-integrity$v2#7f3a9c61';
  const MAX_UPGRADE_LEVEL = 10;
  const MAX_PURCHASES = 60;
  const MAX_PLAYER_LEVEL = 99;
  const MAX_ADS_PER_DAY = 10;    /* حد أقصى لإعلانات المكافأة في اليوم */

  const FREE_HEROES = ['knight', 'rogue'];
  const FREE_WEAPONS = [0, 1, 2, 3, 4, 5];
  const UPGRADE_KEYS = ['maxHp', 'damage', 'coinBonus', 'skillCooldown', 'startShield'];

  /* ---------------- أدوات مساعدة ---------------- */

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function intOr(v, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.floor(n);
  }

  function clampInt(v, min, max, fallback) {
    const n = intOr(v, fallback);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function mergeIdList(value, base, type) {
    const out = base.slice();
    if (Array.isArray(value)) {
      value.forEach(function (item) {
        if (type === 'number') {
          if (Number.isInteger(item) && item >= 0 && out.indexOf(item) < 0) out.push(item);
        } else if (typeof item === 'string' && item && out.indexOf(item) < 0) {
          out.push(item);
        }
      });
    }
    return out;
  }

  /* ---------------- البصمة (checksum) ---------------- */

  /* تمثيل JSON بمفاتيح مرتبة حتى لا يتغير الحساب بترتيب الحقول */
  function stableStringify(value) {
    if (value === null || typeof value !== 'object') {
      return JSON.stringify(value === undefined ? null : value);
    }
    if (Array.isArray(value)) {
      return '[' + value.map(stableStringify).join(',') + ']';
    }
    const keys = Object.keys(value).filter(function (k) { return value[k] !== undefined; });
    keys.sort();
    return '{' + keys.map(function (k) {
      return JSON.stringify(k) + ':' + stableStringify(value[k]);
    }).join(',') + '}';
  }

  /* FNV-1a 32 بت مع بذرتين مختلفتين */
  function hash32(str, seed) {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8);
  }

  function computeChecksum(obj) {
    const copy = {};
    Object.keys(obj).forEach(function (k) {
      if (k !== 'checksum') copy[k] = obj[k];
    });
    const s = stableStringify(copy) + '|' + CHECKSUM_SALT;
    return hash32(s, 0x811c9dc5) + hash32(s, 0x9e3779b9);
  }

  function withChecksum(d) {
    const copy = clone(d);
    copy.schemaVersion = SCHEMA_VERSION;
    copy.checksum = computeChecksum(copy);
    return copy;
  }

  /* ---------------- القيم الافتراضية ---------------- */

  function defaults() {
    return {
      schemaVersion: SCHEMA_VERSION,
      coins: 0,
      gems: 0,
      playerLevel: 1,
      xp: 0,
      bestWave: 0,
      bestKills: 0,
      runs: 0,
      hero: 'knight',
      weapon: 0,
      settings: {
        sound: true,
        autoAim: true,
        vibration: true
      },
      ownedHeroes: FREE_HEROES.slice(),
      ownedWeapons: FREE_WEAPONS.slice(),
      upgrades: {
        maxHp: 0,
        damage: 0,
        coinBonus: 0,
        skillCooldown: 0,
        startShield: 0
      },
      stats: {
        totalKills: 0,
        totalRuns: 0,
        totalCoins: 0
      },
      daily: {
        lastClaim: '',
        streak: 0,
        deals: { date: '', items: [], bought: [] },
        freeBox: { lastOpen: 0 }
      },
      /* حارس الوقت: آخر وقت معروف (مللي ثانية) — يرفض رجوع الساعة للخلف */
      time: {
        lastSeen: 0
      },
      /* حصة الإعلانات اليومية: اليوم وعدد الإعلانات المكتملة */
      ads: {
        day: '',
        count: 0
      },
      missions: {
        progress: {},
        claimed: []
      },
      purchases: [],
      lastName: ''
    };
  }

  /* ---------------- الترحيل من v1 ---------------- */

  /* يحوّل حفظ v1 القديم (بدون schemaVersion) إلى البنية الحالية دون فقدان التقدم */
  function migrateLegacy(old) {
    const d = defaults();
    if (!old || typeof old !== 'object') return d;

    d.coins = Math.max(0, intOr(old.coins, 0));
    d.bestWave = Math.max(0, intOr(old.bestWave, 0));
    d.bestKills = Math.max(0, intOr(old.bestKills, 0));
    d.runs = Math.max(0, intOr(old.runs, 0));

    if (typeof old.hero === 'string' && old.hero) d.hero = old.hero;
    if (Number.isInteger(old.weapon) && old.weapon >= 0) d.weapon = old.weapon;

    if (old.settings && typeof old.settings === 'object') {
      if (typeof old.settings.sound === 'boolean') d.settings.sound = old.settings.sound;
      if (typeof old.settings.autoAim === 'boolean') d.settings.autoAim = old.settings.autoAim;
      if (typeof old.settings.vibration === 'boolean') d.settings.vibration = old.settings.vibration;
    }

    /* لا يفقد اللاعب البطل أو السلاح الذين اختارهما سابقاً */
    if (d.ownedHeroes.indexOf(d.hero) < 0) d.ownedHeroes.push(d.hero);
    if (d.ownedWeapons.indexOf(d.weapon) < 0) d.ownedWeapons.push(d.weapon);

    /* الإحصائيات تبدأ من القيم القديمة */
    d.stats.totalKills = d.bestKills;
    d.stats.totalRuns = d.runs;
    d.stats.totalCoins = d.coins;

    if (typeof old.lastName === 'string') d.lastName = old.lastName;

    d.schemaVersion = SCHEMA_VERSION;
    return d;
  }

  /* ---------------- عروض اليوم (داخل daily) ---------------- */

  /* يطهر سجل عروض اليوم المخزن في الحفظ: التاريخ + 3 عناصر بحد أقصى */
  function normalizeDeals(obj) {
    const out = { date: '', items: [], bought: [] };
    if (!obj || typeof obj !== 'object') return out;
    if (typeof obj.date === 'string') out.date = obj.date;

    if (Array.isArray(obj.items)) {
      obj.items.forEach(function (it) {
        if (!it || typeof it !== 'object') return;
        const kind = it.kind === 'weapon' ? 'weapon' : 'hero';
        let id;
        if (kind === 'hero') {
          if (typeof it.id !== 'string' || !it.id) return;
          id = it.id;
        } else {
          if (!Number.isInteger(it.id) || it.id < 0) return;
          id = it.id;
        }
        const currency = it.currency === 'gems' ? 'gems' : 'coins';
        const price = Math.max(1, intOr(it.price, 0));
        const base = Math.max(price, intOr(it.base, price));
        const discount = clampInt(it.discount, 30, 50, 30);
        const rarity = ['common', 'rare', 'epic', 'legendary'].indexOf(it.rarity) >= 0
          ? it.rarity : 'rare';
        out.items.push({
          kind: kind, id: id, rarity: rarity, currency: currency,
          base: base, discount: discount, price: price
        });
      });
      out.items = out.items.slice(0, 3);
    }

    if (Array.isArray(obj.bought)) {
      obj.bought.forEach(function (n) {
        if (Number.isInteger(n) && n >= 0 && n < 3 && out.bought.indexOf(n) < 0) {
          out.bought.push(n);
        }
      });
    }
    return out;
  }

  /* ---------------- التطبيع (normalize) ---------------- */

  /* يملأ أي حقل ناقص ويحمي من القيم غير الصحيحة (حفظ قديم أو معدّل يدوياً) */
  function normalize(obj) {
    const d = defaults();
    if (!obj || typeof obj !== 'object') return d;

    d.coins = Math.max(0, intOr(obj.coins, 0));
    d.gems = Math.max(0, intOr(obj.gems, 0));
    d.playerLevel = clampInt(obj.playerLevel, 1, MAX_PLAYER_LEVEL, 1);
    d.xp = Math.max(0, intOr(obj.xp, 0));
    d.bestWave = Math.max(0, intOr(obj.bestWave, 0));
    d.bestKills = Math.max(0, intOr(obj.bestKills, 0));
    d.runs = Math.max(0, intOr(obj.runs, 0));

    if (typeof obj.hero === 'string' && obj.hero) d.hero = obj.hero;
    if (Number.isInteger(obj.weapon) && obj.weapon >= 0) d.weapon = obj.weapon;

    if (obj.settings && typeof obj.settings === 'object') {
      if (typeof obj.settings.sound === 'boolean') d.settings.sound = obj.settings.sound;
      if (typeof obj.settings.autoAim === 'boolean') d.settings.autoAim = obj.settings.autoAim;
      if (typeof obj.settings.vibration === 'boolean') d.settings.vibration = obj.settings.vibration;
    }

    d.ownedHeroes = mergeIdList(obj.ownedHeroes, FREE_HEROES, 'string');
    d.ownedWeapons = mergeIdList(obj.ownedWeapons, FREE_WEAPONS, 'number');
    /* الاختيار الحالي يجب أن يبقى مملوكاً */
    if (d.ownedHeroes.indexOf(d.hero) < 0) d.ownedHeroes.push(d.hero);
    if (d.ownedWeapons.indexOf(d.weapon) < 0) d.ownedWeapons.push(d.weapon);

    if (obj.upgrades && typeof obj.upgrades === 'object') {
      UPGRADE_KEYS.forEach(function (k) {
        d.upgrades[k] = clampInt(obj.upgrades[k], 0, MAX_UPGRADE_LEVEL, 0);
      });
    }

    if (obj.stats && typeof obj.stats === 'object') {
      d.stats.totalKills = Math.max(0, intOr(obj.stats.totalKills, d.stats.totalKills));
      d.stats.totalRuns = Math.max(0, intOr(obj.stats.totalRuns, d.stats.totalRuns));
      d.stats.totalCoins = Math.max(0, intOr(obj.stats.totalCoins, d.stats.totalCoins));
    }

    if (obj.daily && typeof obj.daily === 'object') {
      if (typeof obj.daily.lastClaim === 'string') d.daily.lastClaim = obj.daily.lastClaim;
      d.daily.streak = clampInt(obj.daily.streak, 0, 3660, 0);
      d.daily.deals = normalizeDeals(obj.daily.deals);
      if (obj.daily.freeBox && typeof obj.daily.freeBox === 'object') {
        d.daily.freeBox.lastOpen = Math.max(0, intOr(obj.daily.freeBox.lastOpen, 0));
      }
    }

    /* حارس الوقت: آخر وقت معروف (رفض رجوع الساعة) */
    if (obj.time && typeof obj.time === 'object') {
      d.time.lastSeen = Math.max(0, intOr(obj.time.lastSeen, 0));
    }

    /* حصة الإعلانات اليومية */
    if (obj.ads && typeof obj.ads === 'object') {
      if (typeof obj.ads.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.ads.day)) {
        d.ads.day = obj.ads.day;
      }
      d.ads.count = clampInt(obj.ads.count, 0, 9999, 0);
    }

    if (obj.missions && typeof obj.missions === 'object') {
      if (obj.missions.progress && typeof obj.missions.progress === 'object' && !Array.isArray(obj.missions.progress)) {
        Object.keys(obj.missions.progress).forEach(function (k) {
          const v = num(obj.missions.progress[k], 0);
          d.missions.progress[k] = Number.isFinite(v) ? v : 0;
        });
      }
      if (Array.isArray(obj.missions.claimed)) {
        d.missions.claimed = obj.missions.claimed.filter(function (x) {
          return typeof x === 'string';
        });
      }
    }

    if (Array.isArray(obj.purchases)) {
      obj.purchases.forEach(function (p) {
        if (!p || typeof p !== 'object') return;
        d.purchases.push({
          id: String(p.id || ''),
          type: String(p.type || ''),
          cost: Math.max(0, intOr(p.cost, 0)),
          currency: p.currency === 'gems' ? 'gems' : 'coins',
          at: typeof p.at === 'string' ? p.at : ''
        });
      });
      if (d.purchases.length > MAX_PURCHASES) {
        d.purchases = d.purchases.slice(-MAX_PURCHASES);
      }
    }

    if (typeof obj.lastName === 'string') d.lastName = obj.lastName;

    d.schemaVersion = SCHEMA_VERSION;
    return d;
  }

  /* ---------------- التخزين ---------------- */

  function store() {
    try {
      return root.localStorage || null;
    } catch (e) {
      return null;
    }
  }

  /* يقرأ مفتاحاً ويعيد { data } أو { invalid: true } أو null إن لم يوجد */
  function readSlot(key) {
    const st = store();
    if (!st) return null;
    let raw;
    try { raw = st.getItem(key); } catch (e) { return null; }
    if (!raw) return null;

    let obj;
    try { obj = JSON.parse(raw); } catch (e) { return { invalid: true }; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { invalid: true };

    if (obj.schemaVersion === SCHEMA_VERSION) {
      if (typeof obj.checksum !== 'string' || obj.checksum !== computeChecksum(obj)) {
        return { invalid: true };
      }
      return { data: obj };
    }

    /* حفظ v1 القديم: بدون schemaVersion — يُرحَّل ولا يحتاج بصمة */
    if (obj.schemaVersion === undefined) {
      return { data: migrateLegacy(obj), legacy: true };
    }

    /* نسخة أحدث من الحالية: لا نستخدمها بنيّة */
    return { invalid: true };
  }

  let data = null;
  let integrity = 'new';   /* new | ok | migrated | restored | reset */

  /* كتابة الحفظ مع تحديث النسخة الاحتياطية من آخر حالة صالحة */
  function commit(opts) {
    opts = opts || {};
    const st = store();
    if (!st) return false;

    try {
      if (!opts.noBackup) {
        const prevRaw = st.getItem(KEY);
        if (prevRaw) {
          let prev = null;
          try { prev = JSON.parse(prevRaw); } catch (e) { prev = null; }
          if (prev && prev.schemaVersion === SCHEMA_VERSION &&
              typeof prev.checksum === 'string' &&
              prev.checksum === computeChecksum(prev)) {
            st.setItem(BACKUP_KEY, prevRaw);
          }
        }
      }
      st.setItem(KEY, JSON.stringify(withChecksum(data)));
      return true;
    } catch (e) {
      return false;
    }
  }

  function save() {
    return commit();
  }

  function load() {
    const main = readSlot(KEY);
    if (main && main.data) {
      data = normalize(main.data);
      integrity = main.legacy ? 'migrated' : 'ok';
      if (main.legacy) commit({ noBackup: true });   /* كتابة الصيغة الجديدة فوراً */
      return data;
    }

    /* الحفظ الرئيسي تالف أو غير موجود — جرّب النسخة الاحتياطية */
    const backup = readSlot(BACKUP_KEY);
    if (backup && backup.data) {
      data = normalize(backup.data);
      integrity = 'restored';
      commit({ noBackup: true });
      return data;
    }

    data = defaults();
    integrity = main && main.invalid ? 'reset' : 'new';
    commit({ noBackup: true });   /* إصلاح الحفظ التالف فوراً */
    return data;
  }

  data = load();

  /* ---------------- العمليات ---------------- */

  function addCoins(n) {
    n = intOr(n, 0);
    data.coins = Math.max(0, data.coins + n);
    if (n > 0) data.stats.totalCoins = Math.max(0, data.stats.totalCoins + n);
    save();
    return data.coins;
  }

  function addGems(n) {
    n = intOr(n, 0);
    data.gems = Math.max(0, data.gems + n);
    save();
    return data.gems;
  }

  /* خصم عملات — ترجع false إن لم يكفِ الرصيد (ولا تغيّر شيئاً) */
  function spendCoins(amount) {
    amount = intOr(amount, 0);
    if (amount <= 0 || data.coins < amount) return false;
    data.coins -= amount;
    save();
    return true;
  }

  /* خصم جواهر — ترجع false إن لم يكفِ الرصيد (ولا تغيّر شيئاً) */
  function spendGems(amount) {
    amount = intOr(amount, 0);
    if (amount <= 0 || data.gems < amount) return false;
    data.gems -= amount;
    save();
    return true;
  }

  function ownsHero(id) {
    return typeof id === 'string' && data.ownedHeroes.indexOf(id) >= 0;
  }

  function ownsWeapon(id) {
    return Number.isInteger(id) && data.ownedWeapons.indexOf(id) >= 0;
  }

  function unlockHero(id) {
    if (typeof id !== 'string' || !id) return false;
    if (data.ownedHeroes.indexOf(id) >= 0) return true;
    data.ownedHeroes.push(id);
    save();
    return true;
  }

  function unlockWeapon(id) {
    if (!Number.isInteger(id) || id < 0) return false;
    if (data.ownedWeapons.indexOf(id) >= 0) return true;
    data.ownedWeapons.push(id);
    save();
    return true;
  }

  function getUpgradeLevel(key) {
    if (UPGRADE_KEYS.indexOf(key) < 0) return 0;
    return data.upgrades[key] || 0;
  }

  /* ترفع مستوى ترقية دائمة بمستوى واحد — ترجع المستوى الجديد أو false */
  function upgradeLevel(key) {
    if (UPGRADE_KEYS.indexOf(key) < 0) return false;
    if (data.upgrades[key] >= MAX_UPGRADE_LEVEL) return false;
    data.upgrades[key]++;
    save();
    return data.upgrades[key];
  }

  /* الخبرة المطلوبة للانتقال من مستوى إلى الذي يليه */
  function xpToNext(level) {
    return Math.round(100 * Math.pow(Math.max(1, level), 1.35));
  }

  function addXp(n) {
    n = intOr(n, 0);
    if (n <= 0) return data.playerLevel;
    data.xp += n;
    let guard = 0;
    while (data.playerLevel < MAX_PLAYER_LEVEL &&
           data.xp >= xpToNext(data.playerLevel) &&
           guard++ < 200) {
      data.xp -= xpToNext(data.playerLevel);
      data.playerLevel++;
    }
    if (data.playerLevel >= MAX_PLAYER_LEVEL) {
      data.xp = Math.min(data.xp, Math.max(0, xpToNext(MAX_PLAYER_LEVEL) - 1));
    }
    save();
    return data.playerLevel;
  }

  function recordRun(wave, kills, coinsEarned) {
    wave = Math.max(0, intOr(wave, 0));
    kills = Math.max(0, intOr(kills, 0));
    coinsEarned = intOr(coinsEarned, 0);

    data.runs++;
    data.stats.totalRuns = data.runs;
    if (wave > data.bestWave) data.bestWave = wave;
    if (kills > data.bestKills) data.bestKills = kills;
    data.stats.totalKills = Math.max(0, data.stats.totalKills + kills);
    if (coinsEarned > 0) {
      data.coins += coinsEarned;
      data.stats.totalCoins = Math.max(0, data.stats.totalCoins + coinsEarned);
    }
    save();
  }

  /* يضيف عملية شراء إلى السجل — entry: { id, type, cost, currency, at } */
  function recordPurchase(entry) {
    if (!entry || typeof entry !== 'object') return false;
    data.purchases.push({
      id: String(entry.id || ''),
      type: String(entry.type || ''),
      cost: Math.max(0, intOr(entry.cost, 0)),
      currency: entry.currency === 'gems' ? 'gems' : 'coins',
      at: typeof entry.at === 'string' ? entry.at : new Date().toISOString()
    });
    if (data.purchases.length > MAX_PURCHASES) {
      data.purchases = data.purchases.slice(-MAX_PURCHASES);
    }
    save();
    return true;
  }

  function setSetting(key, value) {
    data.settings[key] = value;
    save();
  }

  /* إعادة تعيين كاملة: تمسح الحفظ والنسخة الاحتياطية ثم تكتب حفظاً جديداً */
  function reset() {
    data = defaults();
    const st = store();
    if (st) {
      try {
        st.removeItem(BACKUP_KEY);
        st.removeItem(KEY);
      } catch (e) { /* تجاهل */ }
    }
    commit({ noBackup: true });
  }

  /* ---------------- الواجهة العامة ---------------- */

  root.DL = root.DL || {};
  root.DL.Save = {
    KEY: KEY,
    BACKUP_KEY: BACKUP_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    MAX_UPGRADE_LEVEL: MAX_UPGRADE_LEVEL,
    UPGRADE_KEYS: UPGRADE_KEYS.slice(),
    FREE_HEROES: FREE_HEROES.slice(),
    FREE_WEAPONS: FREE_WEAPONS.slice(),
    MAX_ADS_PER_DAY: MAX_ADS_PER_DAY,
    get data() { return data; },
    get integrity() { return integrity; },
    load: load,
    save: save,
    defaults: defaults,
    normalize: normalize,
    addCoins: addCoins,
    addGems: addGems,
    spendCoins: spendCoins,
    spendGems: spendGems,
    ownsHero: ownsHero,
    ownsWeapon: ownsWeapon,
    unlockHero: unlockHero,
    unlockWeapon: unlockWeapon,
    getUpgradeLevel: getUpgradeLevel,
    upgradeLevel: upgradeLevel,
    xpToNext: xpToNext,
    addXp: addXp,
    recordRun: recordRun,
    recordPurchase: recordPurchase,
    setSetting: setSetting,
    reset: reset,
    migrate: migrateLegacy
  };
})(typeof window !== 'undefined' ? window : globalThis);
