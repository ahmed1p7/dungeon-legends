/* Dungeon Legends — نواة حصة إعلانات المكافأة (منطق مشترك Node/متصفح، بلا DOM)
 * ============================================================
 * يدير الحد الأقصى اليومي لعدد إعلانات المكافأة (حد افتراضي 10/يوم)
 * مخزَّناً في الحفظ (ads: { day, count })، واليوم يُحسب من «الوقت الموثوق»
 * (عبر game/daily.js) فتقديم الساعة لا يجدد الحصة مبكراً.
 *
 * الواجهة الفعلية للإعلانات (showRewarded + المزوّد Mock/AdMob) في ads.js
 * فوق client.js — هذه النواة فقط منطق قابل للاختبار في Node.
 */
(function (root) {
  'use strict';

  const isNode = typeof module === 'object' && module.exports;
  if (isNode) {
    require('./daily.js');
    globalThis.DL = globalThis.DL || {};
  }
  const Save = isNode ? globalThis.DL.Save : root.DL.Save;
  const Daily = isNode ? globalThis.DL.Daily : root.DL.Daily;

  const MAX_PER_DAY = 10;      /* حد أقصى لإعلانات المكافأة في اليوم */

  /* اليوم الحالي من الحصة (من الوقت الموثوق) */
  function todayKey(nowMs) {
    return Daily.dayKey(nowMs);
  }

  /* المتبقي من حصة اليوم */
  function leftToday(nowMs) {
    const today = todayKey(nowMs);
    const ads = Save.data.ads;
    if (ads.day !== today) return MAX_PER_DAY;   /* يوم جديد: حصة كاملة */
    return Math.max(0, MAX_PER_DAY - (ads.count || 0));
  }

  function canShow(nowMs) {
    return leftToday(nowMs) > 0;
  }

  /* تسجيل إعلان مكتمل واحد (يُستدعى عند نجاح showRewarded فقط) */
  function registerShown(nowMs) {
    const today = todayKey(nowMs);
    const ads = Save.data.ads;
    if (ads.day !== today) {
      ads.day = today;
      ads.count = 0;
    }
    ads.count++;
    Save.save();
    return Math.max(0, MAX_PER_DAY - ads.count);
  }

  /* ---------------- الواجهة العامة ---------------- */

  const api = {
    MAX_PER_DAY: MAX_PER_DAY,
    todayKey: todayKey,
    leftToday: leftToday,
    canShow: canShow,
    registerShown: registerShown
  };

  if (isNode) {
    module.exports = api;
  } else {
    root.DL = root.DL || {};
    root.DL.AdsCore = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
