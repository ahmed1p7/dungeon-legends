/* Dungeon Legends — منطق اقتصاد المتجر (يعمل في المتصفح وعلى Node)
 * ============================================================
 * كل الحسابات هنا حتمية وقابلة للاختبار (بلا أي DOM):
 *  - عروض اليوم: اختيار 3 عناصر غير مملوكة بخصم 30–50%، البذرة من
 *    تاريخ اليوم، وتُخزَّن في الحفظ (daily.deals) فلا تتجدد بإعادة فتح اللعبة.
 *  - الصناديق: صندوق عادي بالعملات وصندوق نادر بالجواهر، يعطي بطلاً أو
 *    سلاحاً غير مملوك بنسب ندرة معروضة، وتعويض بالعملات عند نفاد الندرة.
 *  - الورشة: خمس ترقيات دائمة × 10 مستويات بصيغة تكلفة تصاعدية واضحة.
 *
 * صيغ التكلفة كلها موثقة في PROJECT_NOTES.md §6.
 */
(function (root) {
  'use strict';

  const isNode = typeof module === 'object' && module.exports;
  const HEROES = isNode ? require('./heroes.js').HEROES : root.DL.HEROES;
  const WEAPONS = isNode ? require('./weapons.js').WEAPONS : root.DL.WEAPONS;
  if (isNode) require('./save.js');       /* save.js يصدّر عبر globalThis.DL.Save */
  const Save = isNode ? globalThis.DL.Save : root.DL.Save;

  /* ---------------- ثوابت عامة ---------------- */

  const RARITY_AR = { common: 'عادي', rare: 'نادر', epic: 'ملحمي', legendary: 'أسطوري' };

  const MAX_DEALS = 3;
  const DEAL_DISCOUNT_MIN = 30;    /* 30% */
  const DEAL_DISCOUNT_MAX = 50;    /* 50% */

  /* نمو النورشة: التكلفة = round25(BASE × GROWTH^المستوى) */
  const UPGRADE_GROWTH = 1.55;
  const MAX_LEVEL = 10;

  /* ---------------- مولّد عشوائي بذرة (mulberry32) ---------------- */

  /* تجزئة FNV-1a للنص → 32 بت */
  function seedHash(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < String(str).length; i++) {
      h ^= String(str).charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  /* مولّد [0,1) حتمي — نفس البذرة تعطي نفس المتتالية على أي جهاز */
  function makeRng(seedStr) {
    let a = seedHash(seedStr);
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- التاريخ المحلي ---------------- */

  function pad2(n) { return (n < 10 ? '0' + n : '' + n); }

  /* مفتاح اليوم المحلي YYYY-MM-DD — العروض تتجدد عند تغيره */
  function todayKey(now) {
    const n = now ? new Date(now) : new Date();
    return n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate());
  }

  /* المتبقي حتى منتصف الليل المحلي (بالمللي) — عدّاد العد التنازلي */
  function msUntilNextDay(now) {
    const n = now ? new Date(now) : new Date();
    const next = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 0, 0);
    return Math.max(0, next.getTime() - n.getTime());
  }

  /* ---------------- العناصر القابلة للشراء ---------------- */

  function purchasables() {
    const list = [];
    Object.keys(HEROES).forEach(function (id) {
      const h = HEROES[id];
      if (h.unlock === 'free') return;
      list.push({
        kind: 'hero', id: h.id, rarity: h.rarity, name: h.name,
        currency: h.unlock, price: h.unlock === 'coins' ? h.priceCoins : h.priceGems
      });
    });
    WEAPONS.forEach(function (w) {
      if (w.unlock === 'free') return;
      list.push({
        kind: 'weapon', id: w.id, rarity: w.rarity, name: w.nameAr || w.name,
        currency: w.unlock, price: w.unlock === 'coins' ? w.priceCoins : w.priceGems
      });
    });
    return list;
  }

  /* ---------------- عروض اليوم ---------------- */

  function roundTo(v, step) {
    return Math.max(step, Math.round(v / step) * step);
  }

  /* السعر بعد الخصم: بالعملات يقرّب لـ 25 وبالجواهر لـ 5 */
  function dealPrice(base, discount, currency) {
    const factor = (100 - Math.max(0, Math.min(90, discount))) / 100;
    return roundTo(base * factor, currency === 'gems' ? 5 : 25);
  }

  function isOwned(it) {
    return it.kind === 'hero' ? Save.ownsHero(it.id) : Save.ownsWeapon(it.id);
  }

  /* يرجع عروض اليوم: المخزنة إن كان تاريخها اليوم، وإلا يولّد ويخزن
   * (البذرة من التاريخ نفسه => إعادة فتح اللعبة لا تجدد الاختيار) */
  function getDeals(dateKey) {
    const key = dateKey || todayKey();
    const daily = Save.data.daily;

    if (daily.deals && daily.deals.date === key && Array.isArray(daily.deals.items)) {
      return daily.deals.items;
    }

    const rng = makeRng('DL#daily-deals#' + key);
    const pool = purchasables();

    /* خلط فيشر–ياتس حتمي بذرة التاريخ */
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }

    const items = [];
    for (let i = 0; i < pool.length && items.length < MAX_DEALS; i++) {
      const it = pool[i];
      if (isOwned(it)) continue;
      const discount = DEAL_DISCOUNT_MIN +
        Math.floor(rng() * (DEAL_DISCOUNT_MAX - DEAL_DISCOUNT_MIN + 1));
      items.push({
        kind: it.kind, id: it.id, name: it.name, rarity: it.rarity,
        currency: it.currency, base: it.price,
        discount: discount, price: dealPrice(it.price, discount, it.currency)
      });
    }

    Save.data.daily.deals = { date: key, items: items, bought: [] };
    Save.save();
    return items;
  }

  /* وسْم عرض اليوم كمشترى (يبقى العرض في مكانه حتى نهاية اليوم) */
  function markDealBought(index) {
    const deals = Save.data.daily.deals;
    if (!deals || !Number.isInteger(index) || index < 0 || index >= MAX_DEALS) return false;
    if (deals.bought.indexOf(index) < 0) deals.bought.push(index);
    Save.save();
    return true;
  }

  /* ---------------- الصناديق ---------------- */

  /* النسب معروضة للاعب قبل الشراء — مجموع كل صندوق = 100% */
  const BOXES = [
    {
      id: 'normal', nameAr: 'الصندوق العادي',
      currency: 'coins', price: 500,
      descAr: 'بطاقة بطل أو سلاح غير مملوك مع كل فتح',
      odds: { rare: 62, epic: 31, legendary: 7 }
    },
    {
      id: 'rare', nameAr: 'الصندوق النادر',
      currency: 'gems', price: 60,
      descAr: 'فرص أعلى بكثير للندرات العالية',
      odds: { rare: 20, epic: 60, legendary: 20 }
    }
  ];

  /* عملات تعويضية إن خرجت ندرة مملوكة بالكامل (حسب الندرة) */
  const COMPENSATION_COINS = { rare: 250, epic: 550, legendary: 1100 };

  /* فتح صندوق: roll للندرة ثم اختيار عنصر غير مملوك منها؛
   * إن كانت الندرة كلها مملوكة => عملات تعويضية.
   * rng اختياري (الافتراضي Math.random) للاختبار الحتمي. */
  function rollBox(boxId, rng, ownedHeroes, ownedWeapons) {
    const box = BOXES.filter(function (b) { return b.id === boxId; })[0];
    if (!box) return null;
    rng = rng || Math.random;
    ownedHeroes = ownedHeroes || Save.data.ownedHeroes;
    ownedWeapons = ownedWeapons || Save.data.ownedWeapons;

    const roll = rng() * 100;
    let tier = 'legendary';
    let acc = 0;
    const tiers = ['rare', 'epic', 'legendary'];
    for (let i = 0; i < tiers.length; i++) {
      acc += box.odds[tiers[i]];
      if (roll < acc) { tier = tiers[i]; break; }
    }

    const cands = purchasables().filter(function (it) {
      if (it.rarity !== tier) return false;
      return it.kind === 'hero'
        ? ownedHeroes.indexOf(it.id) < 0
        : ownedWeapons.indexOf(it.id) < 0;
    });

    if (!cands.length) {
      return { type: 'compensation', tier: tier, coins: COMPENSATION_COINS[tier] };
    }

    const it = cands[Math.floor(rng() * cands.length)];
    return { type: it.kind, id: it.id, name: it.name, rarity: tier, tier: tier };
  }

  /* ---------------- الورشة: الترقيات الدائمة ---------------- */

  /* BASE = تكلفة المستوى الأول؛ التكلفة(next) = round25(BASE × 1.55^المستوى)
   * المفعول لكل مستوى موثق في PROJECT_NOTES §6 وينفذه engine.js */
  const UPGRADES = [
    { key: 'maxHp',          base: 150, nameAr: 'الصحة القصوى',   descAr: '+1 نقطة صحة لكل مستوى' },
    { key: 'damage',         base: 200, nameAr: 'قوة الضرر',      descAr: '+5% ضرر لكل مستوى' },
    { key: 'coinBonus',      base: 250, nameAr: 'مكافأة العملات', descAr: '+10% عملات لكل مستوى' },
    { key: 'skillCooldown',  base: 175, nameAr: 'تبريد المهارة', descAr: '−4% من فترة التبريد لكل مستوى' },
    { key: 'startShield',    base: 200, nameAr: 'درع البداية',    descAr: '+1 ثانية درع في بداية كل جولة' }
  ];

  function findUpgrade(key) {
    return UPGRADES.filter(function (u) { return u.key === key; })[0] || null;
  }

  /* تكلفة الانتقال من level إلى level+1 — null عند الحد الأقصى */
  function upgradeCost(key, level) {
    const u = findUpgrade(key);
    if (!u) return null;
    const lv = Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(level) || 0)));
    if (lv >= MAX_LEVEL) return null;
    return roundTo(u.base * Math.pow(UPGRADE_GROWTH, lv), 25);
  }

  /* نص مفعول المستوى الحالي (للعرض في الواجهة) */
  function upgradeEffectText(key, level) {
    const lv = Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(level) || 0)));
    switch (key) {
      case 'maxHp': return '+' + lv + ' صحة';
      case 'damage': return '+' + (lv * 5) + '% ضرر';
      case 'coinBonus': return '+' + (lv * 10) + '% عملات';
      case 'skillCooldown': return '−' + (lv * 4) + '% تبريد';
      case 'startShield': return lv + ' ثوانٍ درع في البداية';
      default: return '';
    }
  }

  /* ---------------- الواجهة العامة ---------------- */

  const api = {
    RARITY_AR: RARITY_AR,
    MAX_DEALS: MAX_DEALS,
    DEAL_DISCOUNT_MIN: DEAL_DISCOUNT_MIN,
    DEAL_DISCOUNT_MAX: DEAL_DISCOUNT_MAX,
    UPGRADE_GROWTH: UPGRADE_GROWTH,
    MAX_UPGRADE_LEVEL: MAX_LEVEL,

    makeRng: makeRng,
    todayKey: todayKey,
    msUntilNextDay: msUntilNextDay,

    purchasables: purchasables,
    dealPrice: dealPrice,
    getDeals: getDeals,
    markDealBought: markDealBought,

    BOXES: BOXES,
    COMPENSATION_COINS: COMPENSATION_COINS,
    rollBox: rollBox,

    UPGRADES: UPGRADES,
    upgradeCost: upgradeCost,
    upgradeEffectText: upgradeEffectText
  };

  if (isNode) {
    module.exports = api;
  } else {
    root.DL = root.DL || {};
    root.DL.Economy = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
