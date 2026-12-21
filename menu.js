/* Dungeon Legends — واجهة القائمة الرئيسية (وحدة مستقلة فوق client.js)
 * ============================================================
 * تدير كل جديد في شاشة القائمة دون أي تعديل في client.js:
 *  - شريط أعلى: عدّاد العملات ◈ والجواهر ◆ (مع زر + لمتجر الجواهر لاحقاً)
 *    والمستوى مع شريط الخبرة.
 *  - منصة البطل المختار: رسم بكسلي 12×16 بلون البطل مع حركة تنفس وغمضة.
 *  - الأزرار الجانبية (المتجر/الأبطال/الأسلحة/الورشة/المهام/الصندوق اليومي/
 *    الإنجازات) — تفتح شاشة «قريباً» لما لم يُبنَ بعد، مع نقطة حمراء عند
 *    وجود جديد (مكافأة يومية غير مسحوبة أو عنصر قابل للفتح الآن).
 *  - أصوات نقر وانتقال ناعمة بين كل الشاشات (تراقب تنشيط الشاشات).
 *
 * تعمل عبر مراقبة DOM (MutationObserver) فلا تحتاج أي خطاف داخل client.js.
 */
(function () {
  'use strict';

  const DL = window.DL;
  const Save = DL.Save;
  const $ = (id) => document.getElementById(id);

  const state = {
    screen: 'menu',        /* آخر شاشة رأتها الوحدة */
    raf: null,
    audioCtx: null
  };

  /* ============================================================
     الصوت الخاص بواجهة القائمة (يحترم إعداد الصوت في الحفظ)
     ============================================================ */

  function audio() {
    if (!Save.data.settings.sound) return null;
    if (!state.audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { state.audioCtx = new AC(); } catch (e) { return null; }
    }
    if (state.audioCtx.state === 'suspended') state.audioCtx.resume();
    return state.audioCtx;
  }

  function tone(freq, dur, type, gain, slideTo) {
    const ac = audio();
    if (!ac) return;
    try {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, ac.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
      g.gain.setValueAtTime(gain || 0.04, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      o.connect(g);
      g.connect(ac.destination);
      o.start();
      o.stop(ac.currentTime + dur);
    } catch (e) { /* تجاهل */ }
  }

  function sfx(name) {
    if (!Save.data.settings.sound) return;
    if (name === 'click') tone(520, 0.05, 'sine', 0.02);
    else if (name === 'move') tone(260, 0.16, 'sine', 0.028, 520);
  }

  /* ============================================================
     شريط الأعلى: الأرصدة والمستوى والخبرة
     ============================================================ */

  function refreshMenuUI() {
    const d = Save.data;

    $('menu-coins').textContent = d.coins;
    $('menu-gems').textContent = d.gems;
    $('menu-level').textContent = d.playerLevel;
    const need = Save.xpToNext(d.playerLevel);
    $('menu-xp').style.width = Math.min(100, Math.round((d.xp / need) * 100)) + '%';
    $('menu-xp-num').textContent = d.xp + '/' + need;

    refreshHeroMeta();
    refreshBadges();
  }

  /* اسم البطل بلون الندرة + السلاح المختار (عربي ثم إنجليزي) */
  function refreshHeroMeta() {
    const hero = DL.HEROES[Save.data.hero] || DL.HEROES.knight;
    const w = DL.WEAPONS[Save.data.weapon] || DL.WEAPONS[0];
    const nameEl = $('menu-hero-name');
    nameEl.textContent = hero.name;
    nameEl.className = 'hero-meta-name rarity-' + (hero.rarity || 'common');
    $('menu-weapon-name').textContent = (w.nameAr || w.name) + ' · ' + w.name;
  }

  /* ============================================================
     النقطة الحمراء عند وجود جديد
     ============================================================ */

  function todayStr() {
    const n = new Date();
    const p = (x) => (x < 10 ? '0' + x : '' + x);
    return n.getFullYear() + '-' + p(n.getMonth() + 1) + '-' + p(n.getDate());
  }

  function refreshBadges() {
    const d = Save.data;

    /* الصندوق اليومي: مكافأة اليوم غير مستلمة أو صندوق مجاني جاهز */
    let dailyNew = d.daily.lastClaim !== todayStr();
    if (DL.Daily) {
      dailyNew = !DL.Daily.claimedToday() || DL.Daily.boxAvailable();
    }
    setNavDot('daily', dailyNew);

    /* أبطال غير مفتوحة يملك اللاعب رصيد فتحها الآن */
    let heroNew = false;
    DL.HERO_LIST.forEach((h) => {
      if (d.ownedHeroes.indexOf(h.id) >= 0) return;
      if (h.unlock === 'coins' && d.coins >= h.priceCoins) heroNew = true;
      if (h.unlock === 'gems' && d.gems >= h.priceGems) heroNew = true;
    });
    setNavDot('heroes', heroNew);

    /* أسلحة غير مفتوحة يملك اللاعب رصيد فتحها الآن */
    let weaponNew = false;
    DL.WEAPONS.forEach((w) => {
      if (d.ownedWeapons.indexOf(w.id) >= 0) return;
      if (w.unlock === 'coins' && d.coins >= w.priceCoins) weaponNew = true;
      if (w.unlock === 'gems' && d.gems >= w.priceGems) weaponNew = true;
    });
    setNavDot('weapons', weaponNew);

    setNavDot('store', heroNew || weaponNew);

    /* الورشة: ترقية دائمة يستطيع شراءها برصيده الآن */
    let wkNew = false;
    if (DL.Economy && DL.Economy.UPGRADES) {
      DL.Economy.UPGRADES.forEach((u) => {
        const lv = Save.getUpgradeLevel(u.key);
        if (lv >= DL.Economy.MAX_UPGRADE_LEVEL) return;
        const cost = DL.Economy.upgradeCost(u.key, lv);
        if (cost && d.coins >= cost) wkNew = true;
      });
    }
    setNavDot('workshop', wkNew);
  }

  function setNavDot(key, on) {
    const el = document.querySelector('.nav-btn[data-nav="' + key + '"]');
    if (el) el.classList.toggle('has-new', !!on);
  }

  /* ============================================================
     شاشة «قريباً» والتنقل بين الشاشات
     ============================================================ */

  const SOON_TITLES = {
    store: 'المتجر',
    heroes: 'الأبطال',
    weapons: 'الأسلحة',
    workshop: 'الورشة',
    quests: 'المهام',
    daily: 'الصندوق اليومي',
    achievements: 'الإنجازات',
    gemstore: 'متجر الجواهر'
  };

  function switchScreen(name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    const el = $('screen-' + name);
    if (el) el.classList.add('active');
  }

  function openSoon(key) {
    $('soon-title').textContent = SOON_TITLES[key] || 'قريباً';
    switchScreen('soon');
  }

  /* ============================================================
     منصة البطل: رسم بكسلي مع حركة تنفس
     ============================================================ */

  const heroCanvas = $('menu-hero');
  const heroCtx = heroCanvas ? heroCanvas.getContext('2d') : null;

  /* شبكة 12×16 — C: لون البطل، c: ظله الداكن، F: الوجه، E: العينان/الحذاء */
  const HERO_PIX = [
    '............',
    '...CCCCCC...',
    '..CCCCCCCC..',
    '..CCFFFFCC..',
    '..CFEFFEFC..',
    '..CCFFFFCC..',
    '...CCCCCC...',
    '....CCCC....',
    '..cCCCCCCc..',
    '.ccCCCCCCcc.',
    '.cCCccccCCc.',
    '..cCCCCCCc..',
    '..cCCCCCCc..',
    '...cCCCCc...',
    '...EE..EE...',
    '...EE..EE...'
  ];
  const HERO_PIX_FACE = '#f2c9a0';
  const HERO_PIX_DARK = '#232b3a';

  /* تظليل لون البطل لدرجة أغمق (نسخة محلية صغيرة) */
  function darken(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.max(0, (n >> 16) + amount);
    const g = Math.max(0, ((n >> 8) & 0xff) + amount);
    const b = Math.max(0, (n & 0xff) + amount);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function drawMenuHero(tSec) {
    if (!heroCtx) return;
    const c = heroCtx;
    const hero = DL.HEROES[Save.data.hero] || DL.HEROES.knight;
    c.clearRect(0, 0, heroCanvas.width, heroCanvas.height);

    const s = 7;                                  /* حجم البكسل: 12×7 = 84 عرضاً */
    const w = HERO_PIX[0].length * s;
    const hpx = HERO_PIX.length * s;               /* 16×7 = 112 ارتفاعاً */
    const cx = heroCanvas.width / 2;
    const y0 = (heroCanvas.height - hpx) / 2 + 4;

    /* تنفس: طفو ناعم + انضغاط طفيف، وغمضة عينين كل ~3.6 ثانية */
    const breath = Math.sin(tSec * 2.1);
    const bob = breath * 3;
    const squash = 1 + breath * 0.02;
    const blink = (tSec % 3.6) > 3.48;

    /* ظل الأرض يتقلص كلما طفا البطل */
    c.fillStyle = 'rgba(0, 0, 0, 0.35)';
    c.beginPath();
    c.ellipse(cx, y0 + hpx + 5, (46 - bob * 2) / 2, 7, 0, 0, Math.PI * 2);
    c.fill();

    const dark = darken(hero.color, -70);
    c.save();
    c.translate(cx, y0 + hpx / 2 + bob);
    c.scale(1, squash);
    for (let r = 0; r < HERO_PIX.length; r++) {
      const row = HERO_PIX[r];
      for (let col = 0; col < row.length; col++) {
        const ch = row[col];
        if (ch === '.') continue;
        let color;
        if (ch === 'C') color = hero.color;
        else if (ch === 'c') color = dark;
        else if (ch === 'E') color = blink ? HERO_PIX_FACE : HERO_PIX_DARK;
        else color = HERO_PIX_FACE;               /* F */
        c.fillStyle = color;
        c.fillRect(-w / 2 + col * s, -hpx / 2 + r * s, s, s);
      }
    }
    c.restore();
  }

  /* حلقة رسم واحدة دائمة — ترسم فقط أثناء ظهور القائمة (بلا سباقات إلغاء) */
  function menuHeroLoop(ts) {
    if (state.screen === 'menu') drawMenuHero(ts / 1000);
    requestAnimationFrame(menuHeroLoop);
  }

  /* ============================================================
     مراقبة تنشيط الشاشات: تحديث القيم + صوت انتقال + تشغيل الحلقة
     ============================================================ */

  const screenObserver = new MutationObserver(() => {
    const active = document.querySelector('.screen.active');
    const name = active ? active.id.slice(7) : '';
    if (name === state.screen) return;

    state.screen = name;
    if (name === 'menu') {
      refreshMenuUI();      /* يُعاد الرسم بعد كل عودة (كتابة client.js ثم تصحيحها) */
    }
    sfx('move');             /* صوت انتقال ناعم مع كل تبديل شاشة */
  });

  /* ============================================================
     زر رجوع أندرويد: شاشة «قريباً» تعود للقائمة قبل منطق client.js
     ============================================================ */

  const originalDLBack = window.DLBack;
  window.DLBack = function () {
    const soon = document.getElementById('screen-soon');
    if (soon && soon.classList.contains('active')) {
      switchScreen('menu');
      return true;
    }
    return originalDLBack ? originalDLBack() : false;
  };

  /* ============================================================
     التهيئة
     ============================================================ */

  function init() {
    /* أزرار الشاشات الجانبية — كل واحدة تفتح شاشتها (قريباً) */
    document.querySelectorAll('.nav-btn[data-nav]').forEach((b) => {
      b.onclick = () => { sfx('click'); openSoon(b.dataset.nav); };
    });

    /* زر + بجانب الجواهر: متجر الجواهر (قريباً) */
    $('btn-gem-plus').onclick = () => { sfx('click'); openSoon('gemstore'); };

    /* زر تحديث اللعبة: نفس سلوك client.js + صوت نقرة */
    $('btn-update').onclick = () => {
      sfx('click');
      if (window.AndroidUpdate) window.AndroidUpdate.check();
    };

    /* مراقبة الشاشات (القائمة هي الشاشة الأولى) + حلقة الرسم */
    document.querySelectorAll('.screen').forEach((s) => {
      screenObserver.observe(s, { attributes: true, attributeFilter: ['class'] });
    });
    refreshMenuUI();
    if (heroCtx) requestAnimationFrame(menuHeroLoop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
