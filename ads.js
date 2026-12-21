/* Dungeon Legends — خدمة إعلانات المكافأة (AdService) — واجهة واحدة showRewarded()
 * ============================================================
 * فوق client.js مثل menu.js/shop.js. الفصل ثلاثي:
 *
 *  1) game/ads.js (AdsCore): الحصة اليومية (10 إعلانات/يوم) في الحفظ.
 *  2) هذه الوحدة (DL.Ads): الواجهة العامة:
 *       DL.Ads.showRewarded()  -> Promise<boolean>   (نجاح = استحقاق المكافأة)
 *       DL.Ads.setProvider(p)  -> تسجيل مزوّد حقيقي (AdMob لاحقاً)
 *       DL.Ads.leftToday()     -> المتبقي من حصة اليوم
 *  3) المزوّد الحالي Mock: شاشة إعلان وهمية 5 ثوانٍ ثم يُسمح بالإغلاق
 *     (زر الإغلاق يظهر بعد 5 ثوانٍ فقط)، وعند الإغلاق تُمنح المكافأة.
 *
 * ربط AdMob لاحقاً: في أندرويد تُعرَّف جسر JSBridge مثل:
 *   window.AndroidAds.showRewarded = function () {
 *     AndroidAdsBridge.showRewarded();   // يستدعي AdMob
 *   }
 * ثم عند الإقلاع:
 *   DL.Ads.setProvider({ name: 'admob', showRewarded: function () {
 *     return new Promise(function (resolve) {
 *       window.AndroidAds.onResult = function (ok) { resolve(!!ok); };
 *       window.AndroidAds.showRewarded();
 *     });
 *   }});
 * والباقي (الحد اليومي، أزرار الإحياء/المضاعفة) يعمل بلا أي تعديل.
 */
(function () {
  'use strict';

  const DL = window.DL;
  const Save = DL.Save;
  const AdsCore = DL.AdsCore;
  const $ = (id) => document.getElementById(id);

  const AD_SECONDS = 5;      /* مدة الإعلان الوهمي قبل السماح بالإغلاق */

  /* ============================================================
     المزوّد Mock — شاشة 5 ثوانٍ ثم إغلاق يمنح المكافأة
     ============================================================ */

  const mockProvider = {
    name: 'mock',
    showRewarded: function () {
      return new Promise(function (resolve) {
        const ov = $('overlay-ad');
        const closeBtn = $('btn-ad-close');
        const countdown = $('ad-countdown');
        const bar = $('ad-progress');
        if (!ov || !closeBtn || !countdown) { resolve(false); return; }

        let left = AD_SECONDS;
        let timer = null;
        let done = false;

        function cleanup() {
          clearInterval(timer);
          timer = null;
          ov.classList.add('hidden');
          closeBtn.disabled = true;
          closeBtn.classList.remove('ready');
          closeBtn.onclick = null;
          if (bar) bar.style.width = '0%';
        }

        countdown.textContent = String(left);
        closeBtn.textContent = 'يمكنك الإغلاق بعد ' + AD_SECONDS + ' ثوانٍ';
        if (bar) bar.style.width = '0%';
        ov.classList.remove('hidden');

        timer = setInterval(function () {
          left--;
          if (bar) bar.style.width = ((AD_SECONDS - Math.max(0, left)) / AD_SECONDS * 100) + '%';
          if (left > 0) {
            countdown.textContent = String(left);
          } else {
            countdown.textContent = '0';
            clearInterval(timer);
            closeBtn.disabled = false;
            closeBtn.classList.add('ready');
            closeBtn.textContent = 'إغلاق والحصول على المكافأة ✓';
            closeBtn.onclick = function () {
              if (done) return;
              done = true;
              cleanup();
              resolve(true);
            };
          }
        }, 1000);
      });
    }
  };

  /* ============================================================
     الخدمة العامة
     ============================================================ */

  let provider = mockProvider;

  /* الواجهة الواحدة: ترجع نجاحاً أو فشلاً، وتحترم الحصة اليومية */
  function showRewarded() {
    if (!AdsCore.canShow()) {
      toast('بلغت الحد اليومي للإعلانات (' + AdsCore.MAX_PER_DAY + '/يوم) — عداً غداً');
      return Promise.resolve(false);
    }
    return Promise.resolve().then(function () {
      return provider.showRewarded();
    }).then(
      function (ok) {
        if (ok) AdsCore.registerShown();
        return !!ok;
      },
      function () { return false; }      /* أي خطأ من المزوّد = فشل بلا خصم */
    );
  }

  function setProvider(p) {
    if (p && typeof p.showRewarded === 'function') {
      provider = p;
      return true;
    }
    return false;
  }

  function leftToday() {
    return AdsCore.leftToday();
  }

  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  /* زر الرجوع أثناء الإعلان: لا شيء — الإعلان غير قابل للإلغاء قبل وقته */
  const prevBack = window.DLBack;
  window.DLBack = function () {
    const ov = $('overlay-ad');
    if (ov && !ov.classList.contains('hidden')) return true;
    return prevBack ? prevBack() : false;
  };

  /* ---------------- الواجهة العامة ---------------- */

  window.DL.Ads = {
    showRewarded: showRewarded,
    setProvider: setProvider,
    leftToday: leftToday,
    providerName: function () { return provider.name; },
    MAX_PER_DAY: AdsCore.MAX_PER_DAY,
    AD_SECONDS: AD_SECONDS
  };
})();
