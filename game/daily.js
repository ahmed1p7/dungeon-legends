/* Dungeon Legends — المكافأة اليومية وسلسلة الأيام والصندوق المجاني (منطق حتمي)
 * ============================================================
 * يعمل في المتصفح وعلى Node (بلا أي DOM) — نفس نمط economy.js:
 *
 *  1) حارس الوقت (حماية بسيطة من تقديم الساعة):
 *     يُخزَّن «آخر وقت معروف» (time.lastSeen بالمللي) في الحفظ، وكل قراءة
 *     زمنية تمر عبر now() = max(الوقت الحقيقي, آخر وقت معروف) — أي أن
 *     رجوع الساعة للخلف يُرفض: اللاعب الذي يقدّم ساعته يوماً كاملاً يستلم
 *     مكافأته، ثم لا يمكنه استلام جديدة إلا بعد أن يصل الوقت الحقيقي
 *     فعلياً لليوم التالي.
 *
 *  2) سلسلة المكافأة اليومية (7 أيام متصاعدة):
 *     اليوم 1..6 عملات متصاعدة، واليوم 7 جواهر. إن فات يوم واحد
 *     تعود السلسلة من اليوم 1. بعد اليوم 7 تبدأ دورة جديدة (يوم 1).
 *     متتاليات الأيام المتواصلة تُحسب بفارق تواريخ محلية (YYYY-MM-DD).
 *
 *  3) الصندوق المجاني كل 4 ساعات:
 *     صندوق بلا سعر يعطي عملات (40–120) مع فرصة 10% لـ 1–2 جوهرة،
 *     وبتبريد 4 ساعات يُحسب من «الوقت الموثوق» نفسه — فتقديم الساعة
 *     لا يفتح الصندوق مبكراً.
 *
 * كل الدوال تقبل nowMs اختيارياً (وقت محقن) للاختبار الحتمي.
 * الصيغ موثقة في PROJECT_NOTES.md §7.
 */
(function (root) {
  'use strict';

  const isNode = typeof module === 'object' && module.exports;
  /* يعمل فوق حفظ Soul Knight (SKSave) — نفس الحقول المطلوبة: data.time / data.daily / addCoins / addGems */
  const Save = isNode
    ? ((globalThis.DL && globalThis.DL.SKSave) || require('./sk-save.js').SKSave)
    : (root.DL.SKSave || root.DL.Save);

  /* ---------------- ثوابت عامة ---------------- */

  /* مكافآت الأيام السبعة — متصاعدة، واليوم السابع جواهر */
  const REWARDS = [
    { day: 1, currency: 'coins', amount: 75 },
    { day: 2, currency: 'coins', amount: 100 },
    { day: 3, currency: 'coins', amount: 150 },
    { day: 4, currency: 'coins', amount: 200 },
    { day: 5, currency: 'coins', amount: 250 },
    { day: 6, currency: 'coins', amount: 300 },
    { day: 7, currency: 'gems', amount: 25 }
  ];

  const STREAK_DAYS = 7;              /* طول الدورة */
  const BOX_COOLDOWN_MS = 4 * 60 * 60 * 1000;   /* كل 4 ساعات */

  /* نطاقات محتوى الصندوق المجاني */
  const FREE_BOX_COINS_MIN = 40;
  const FREE_BOX_COINS_MAX = 120;
  const FREE_BOX_GEM_CHANCE = 0.10;   /* 10% فرصة جواهر */
  const FREE_BOX_GEM_MIN = 1;
  const FREE_BOX_GEM_MAX = 2;

  /* ---------------- أدوات التاريخ ---------------- */

  function pad2(n) { return (n < 10 ? '0' + n : '' + n); }

  /* ---------------- حارس الوقت ---------------- */

  /* الوقت الموثوق = max(الوقت الحقيقي, آخر وقت معروف).
   * يحدّث lastSeen للأمام فقط، ولا يكتب الحفظ إلا كل فترة كي لا يحمّل
   * localStorage في كل ثانية (المطالبات والإعلانات تحفظ فوراً عند حدوثها). */
  const PERSIST_EVERY_MS = 10000;
  let lastPersist = 0;

  function now(nowMs) {
    const real = Number.isFinite(nowMs) ? nowMs : Date.now();
    const d = Save.data;
    const last = Number(d.time && d.time.lastSeen) || 0;
    if (real < last) return last;        /* رجوع للخلف: نرفضه ونبقى على آخر وقت معروف */
    d.time.lastSeen = real;
    if (real - lastPersist >= PERSIST_EVERY_MS || last === 0) {
      lastPersist = real;
      Save.save();
    }
    return real;
  }

  /* مفتاح اليوم المحلي YYYY-MM-DD من الوقت الموثوق */
  function dayKey(nowMs) {
    const t = now(nowMs);
    const n = new Date(t);
    return n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate());
  }

  /* مفتاح الأسبوع المحلي YYYY-Www */
  function weekKey(nowMs) {
    const t = now(nowMs);
    const d = new Date(t);
    const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dayNum = (target.getDay() + 6) % 7;
    target.setDate(target.getDate() - dayNum + 3); // Thursday of this ISO week
    const firstThursday = new Date(target.getFullYear(), 0, 4);
    const fDayNum = (firstThursday.getDay() + 6) % 7;
    firstThursday.setDate(firstThursday.getDate() - fDayNum + 3);
    const week = 1 + Math.round((target - firstThursday) / (7 * 86400000));
    return target.getFullYear() + '-W' + (week < 10 ? '0' + week : week);
  }

  /* فارق الأيام بين مفتاحي تاريخ محليين (سالب/موجب/صفر) */
  function dayDiff(a, b) {
    if (!a || !b) return null;
    const pa = a.split('-').map(Number);
    const pb = b.split('-').map(Number);
    const ta = new Date(pa[0], pa[1] - 1, pa[2]).getTime();
    const tb = new Date(pb[0], pb[1] - 1, pb[2]).getTime();
    if (!Number.isFinite(ta) || !Number.isFinite(tb)) return null;
    return Math.round((ta - tb) / 86400000);
  }

  /* ---------------- سلسلة المكافأة اليومية ---------------- */

  /* حالة السلسلة الآن:
   *  day: رقم اليوم الذي سيُستلم (1..7) عند التقدم
   *  claimedToday: هل استُلمت مكافأة اليوم؟
   *  streak: عدد الأيام المتواصلة المسجلة (قد يتجاوز 7 — اليوم = (streak%7)+1)
   *  broken: هل انقطعت السلسلة (فات يوم) وستبدأ من جديد؟ */
  function streakInfo(nowMs) {
    const today = dayKey(nowMs);
    const daily = Save.data.daily;
    const last = daily.lastClaim;

    if (!last) {
      return { day: 1, claimedToday: false, streak: 0, broken: false, today: today };
    }

    const claimedToday = (last === today) || (dayDiff(today, last) < 0);

    if (claimedToday) {
      const s = Math.max(0, daily.streak || 0);
      return {
        day: ((Math.max(1, s) - 1) % STREAK_DAYS) + 1,
        claimedToday: true,
        streak: s,
        broken: false,
        today: today
      };
    }

    const gap = dayDiff(today, last);
    if (gap === 1) {
      /* أمس: السلسلة مستمرة */
      const s = Math.max(0, daily.streak || 0);
      return { day: (s % STREAK_DAYS) + 1, claimedToday: false, streak: s, broken: false, today: today };
    }

    /* فات يوم أو أكثر — السلسلة تعود من اليوم 1 */
    return { day: 1, claimedToday: false, streak: 0, broken: true, today: today };
  }

  function claimedToday(nowMs) {
    return streakInfo(nowMs).claimedToday;
  }

  /* استلام مكافأة اليوم — يرجس { ok, day, reward, streak } أو { ok:false, why } */
  function claim(nowMs) {
    const info = streakInfo(nowMs);
    if (info.claimedToday) return { ok: false, why: 'already' };

    const reward = REWARDS[info.day - 1];
    if (reward.currency === 'gems') Save.addGems(reward.amount);
    else Save.addCoins(reward.amount);

    const newStreak = info.streak + 1;
    Save.data.daily.lastClaim = info.today;
    Save.data.daily.streak = newStreak;
    Save.save();

    return { ok: true, day: info.day, reward: reward, streak: newStreak, today: info.today };
  }

  /* ---------------- الصندوق المجاني (كل 4 ساعات) ---------------- */

  /* حالة الصندوق: available + msLeft (0 متاح) */
  function boxInfo(nowMs) {
    const t = now(nowMs);
    const lastOpen = Number(Save.data.daily.freeBox && Save.data.daily.freeBox.lastOpen) || 0;
    if (lastOpen <= 0) return { available: true, msLeft: 0, lastOpen: 0 };
    const msLeft = Math.max(0, lastOpen + BOX_COOLDOWN_MS - t);
    return { available: msLeft === 0, msLeft: msLeft, lastOpen: lastOpen };
  }

  function boxAvailable(nowMs) {
    return boxInfo(nowMs).available;
  }

  /* سحب محتوى الصندوق (rng اختياري للاختبار) — يرجع
   * { ok:false, why:'cooldown', msLeft } أو { ok:true, coins, gems } */
  function openBox(nowMs, rng) {
    rng = rng || Math.random;
    const info = boxInfo(nowMs);
    if (!info.available) return { ok: false, why: 'cooldown', msLeft: info.msLeft };

    const t = now(nowMs);
    const coins = FREE_BOX_COINS_MIN + Math.floor(rng() * (FREE_BOX_COINS_MAX - FREE_BOX_COINS_MIN + 1));
    let gems = 0;
    if (rng() < FREE_BOX_GEM_CHANCE) {
      gems = FREE_BOX_GEM_MIN + Math.floor(rng() * (FREE_BOX_GEM_MAX - FREE_BOX_GEM_MIN + 1));
    }

    Save.addCoins(coins);
    if (gems > 0) Save.addGems(gems);
    Save.data.daily.freeBox.lastOpen = t;
    Save.save();

    return { ok: true, coins: coins, gems: gems };
  }

  /* ---------------- الواجهة العامة ---------------- */

  const api = {
    REWARDS: REWARDS,
    STREAK_DAYS: STREAK_DAYS,
    BOX_COOLDOWN_MS: BOX_COOLDOWN_MS,
    FREE_BOX_COINS_MIN: FREE_BOX_COINS_MIN,
    FREE_BOX_COINS_MAX: FREE_BOX_COINS_MAX,
    FREE_BOX_GEM_CHANCE: FREE_BOX_GEM_CHANCE,
    FREE_BOX_GEM_MIN: FREE_BOX_GEM_MIN,
    FREE_BOX_GEM_MAX: FREE_BOX_GEM_MAX,

    now: now,
    dayKey: dayKey,
    weekKey: weekKey,
    dayDiff: dayDiff,

    streakInfo: streakInfo,
    claimedToday: claimedToday,
    claim: claim,

    boxInfo: boxInfo,
    boxAvailable: boxAvailable,
    openBox: openBox
  };

  if (isNode) {
    /* في Node: تصدير مباشر + الإظهار على globalThis.DL مثل save.js
     * (تحتاجه وحدات أخرى مثل game/ads.js) */
    root.DL = root.DL || {};
    root.DL.Daily = api;
    module.exports = api;
  } else {
    root.DL = root.DL || {};
    root.DL.Daily = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
