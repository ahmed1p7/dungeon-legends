/* Dungeon Legends — واجهة المتجر والورشة (وحدة مستقلة فوق client.js)
 * ============================================================
 * تدير كل اقتصاد الواجهة:
 *  - شاشة المتجر بخمس تبويبات: عروض اليوم (خصم 30–50% + عدّاد تنازلي
 *    حتى منتصف الليل)، الأبطال، الأسلحة، الصناديق، الجواهر (قريباً).
 *  - شاشة الورشة: خمس ترقيات دائمة × 10 مستويات مع شريط المستوى
 *    وزر «ارفع» وسعر المستوى التالي.
 *  - بطاقات شاشة الإعداد: الاسم والندرة بلون وشريط الإحصائيات والمهارة،
 *    والعنصر المقفل بقفل وسعره، مع نافذة تأكيد الشراء (قبل/بعد).
 *  - نافذة فتح الصندوق: أنيميشن اهتزاز ثم كشف النتيجة مع صوت ورسالة.
 *
 * المنطق الحتمي كله في game/economy.js (بذرة من التاريخ للعروض —
 * لا تتجدد بإعادة فتح اللعبة). الأرصدة تُحدَّث في كل الشاشات بعد أي عملية.
 */
(function () {
  'use strict';

  const DL = window.DL;
  const Save = DL.Save;
  const Eco = DL.Economy;
  const $ = (id) => document.getElementById(id);

  const state = {
    tab: 'deals',
    setupHeroFilter: 'all',
    setupWeaponFilter: 'all',
    storeHeroFilter: 'all',
    storeWeaponFilter: 'all',
    justGot: null,        /* 'hero:mage' — وميض البطاقة بعد الشراء */
    wkJustGot: null,      /* مفتاح الترقية بعد الرفع */
    boxBusy: false,
    audioCtx: null,
    buySpec: null,
    buyDone: null
  };

  /* ============================================================
     الصوت (يحترم إعداد الصوت في الحفظ)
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
    switch (name) {
      case 'click': tone(520, 0.05, 'sine', 0.02); break;
      case 'error': tone(150, 0.2, 'sawtooth', 0.05, 80); break;
      case 'buy':
        tone(620, 0.12, 'sine', 0.05, 930);
        setTimeout(() => tone(930, 0.18, 'sine', 0.04, 1240), 90);
        break;
      case 'coin': tone(880, 0.09, 'sine', 0.04, 1320); break;
      case 'shake': tone(210, 0.08, 'square', 0.035, 160); break;
      case 'reveal':
        tone(520, 0.1, 'sine', 0.05, 1040);
        setTimeout(() => tone(1040, 0.22, 'sine', 0.045, 1560), 100);
        break;
      default: break;
    }
  }

  function toast(msg, ms) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), ms || 2600);
  }

  /* ============================================================
     أدوات مشتركة
     ============================================================ */

  const RARITY_AR = Eco.RARITY_AR;
  const LOCK_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
    'stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>';
  const CHEST_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
    'stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="10" rx="1.6"/><path d="M4 13.5h16"/><path d="M12 13.5V20"/><path d="M12 10c-2.5-4.5-7.5-4-7.5-1.5S9.5 10 12 10zm0 0c2.5-4.5 7.5-4 7.5-1.5S14.5 10 12 10z"/></svg>';

  const FILTERS = [
    { key: 'all', label: 'الكل' },
    { key: 'common', label: RARITY_AR.common },
    { key: 'rare', label: RARITY_AR.rare },
    { key: 'epic', label: RARITY_AR.epic },
    { key: 'legendary', label: RARITY_AR.legendary }
  ];

  function fmtPrice(currency, n) {
    return n + (currency === 'gems' ? ' ◆' : ' ◈');
  }

  /* تحديث كل عناصر الأرصدة في كل الشاشات + شريط القائمة */
  function refreshBalances() {
    const d = Save.data;
    document.querySelectorAll('.bal-coins').forEach((el) => { el.textContent = d.coins; });
    document.querySelectorAll('.bal-gems').forEach((el) => { el.textContent = d.gems; });
    const mc = $('menu-coins');
    if (mc) mc.textContent = d.coins;
    const mg = $('menu-gems');
    if (mg) mg.textContent = d.gems;
  }

  function switchScreen(name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    const el = $('screen-' + name);
    if (el) el.classList.add('active');
  }

  /* ---------- بانيات البطاقات ---------- */

  function statBar(label, val, max, text) {
    const pct = Math.max(5, Math.min(100, (val / max) * 100));
    return '<div class="sbar"><span class="sbar-l">' + label + '</span>' +
      '<span class="sbar-t"><i style="width:' + pct + '%"></i></span>' +
      '<span class="sbar-v">' + text + '</span></div>';
  }

  function heroStatsHTML(h) {
    return statBar('الصحة', h.hp, 8, h.hp) +
      statBar('السرعة', h.speed, 3.8, h.speed) +
      statBar('الضرر', h.damage, 1.5, '×' + h.damage);
  }

  function weaponStatsHTML(w) {
    const rate = 1000 / w.cooldown;
    return statBar('الضرر', w.damage, 6, w.damage) +
      statBar('الإطلاق', rate, 10, rate.toFixed(1) + '/ث') +
      statBar('المقذوفات', w.pellets, 7, w.pellets);
  }

  function cardHeadHTML(name, rarity, color) {
    return '<span class="card-head"><i class="card-dot" style="background:' + color + '"></i>' +
      '<b class="item-name">' + name + '</b>' +
      '<span class="rarity-tag rarity-' + rarity + '">' + RARITY_AR[rarity] + '</span></span>';
  }

  /* بطاقة بطل — o: { selected, locked, owned, flash } */
  function heroCardHTML(h, o) {
    const skillSecs = (h.skill.cooldown / 30).toFixed(1);
    let html = '<button type="button" class="item-card rarity-' + h.rarity +
      (o.selected ? ' selected' : '') +
      (o.locked ? ' locked' : '') +
      (o.flash ? ' just-got' : '') +
      '" data-item="hero:' + h.id + '">' +
      cardHeadHTML(h.name, h.rarity, h.color) +
      '<div class="card-stats">' + heroStatsHTML(h) + '</div>' +
      '<span class="card-skill"><b>المهارة:</b> ' + h.skill.name +
      ' <span class="cd">(' + skillSecs + ' ث)</span></span>';
    if (o.locked) {
      html += '<span class="lock-line">' + LOCK_SVG +
        '<b class="' + (h.unlock === 'gems' ? 'price-gems' : 'price-coins') + '">' +
        fmtPrice(h.unlock, h.unlock === 'gems' ? h.priceGems : h.priceCoins) + '</b></span>';
    } else if (o.owned) {
      html += '<span class="owned-line">مملوك ✓</span>';
    }
    return html + '</button>';
  }

  /* بطاقة سلاح — o: { selected, locked, owned, flash } */
  function weaponCardHTML(w, o) {
    let html = '<button type="button" class="item-card rarity-' + w.rarity +
      (o.selected ? ' selected' : '') +
      (o.locked ? ' locked' : '') +
      (o.flash ? ' just-got' : '') +
      '" data-item="weapon:' + w.id + '">' +
      cardHeadHTML(w.nameAr || w.name, w.rarity, w.color) +
      '<div class="card-stats">' + weaponStatsHTML(w) + '</div>';
    if (o.locked) {
      html += '<span class="lock-line">' + LOCK_SVG +
        '<b class="' + (w.unlock === 'gems' ? 'price-gems' : 'price-coins') + '">' +
        fmtPrice(w.unlock, w.unlock === 'gems' ? w.priceGems : w.priceCoins) + '</b></span>';
    } else if (o.owned) {
      html += '<span class="owned-line">مملوك ✓</span>';
    }
    return html + '</button>';
  }

  /* ---------- فلتر الندرة ---------- */

  function buildFilterRow(el, current, onPick) {
    if (!el) return;
    el.innerHTML = '';
    FILTERS.forEach((f) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (f.key !== 'all' ? ' chip-' + f.key : '') +
        (f.key === current ? ' active' : '');
      b.textContent = f.label;
      b.onclick = () => { sfx('click'); onPick(f.key); };
      el.appendChild(b);
    });
  }

  /* ============================================================
     شاشة الإعداد (تستدعيها client.js — بطاقات + شراء + فلترة)
     ============================================================ */

  function renderSetup(opts) {
    opts = opts || {};
    const online = !!opts.online;

    buildFilterRow($('hero-filter'), state.setupHeroFilter, (k) => {
      state.setupHeroFilter = k;
      renderSetup(opts);
    });

    const heroGrid = $('hero-list');
    let html = '';
    DL.HERO_LIST.forEach((h) => {
      if (state.setupHeroFilter !== 'all' && h.rarity !== state.setupHeroFilter) return;
      const owned = Save.ownsHero(h.id);
      if (online && !owned) return;           /* الجماعي: المملوك فقط */
      html += heroCardHTML(h, {
        selected: h.id === opts.heroId,
        owned: owned,
        locked: !owned,
        flash: state.justGot === 'hero:' + h.id
      });
    });
    heroGrid.innerHTML = html;
    state.justGot = null;

    heroGrid.querySelectorAll('[data-item]').forEach((el) => {
      el.onclick = () => {
        const id = el.getAttribute('data-item').slice(5);
        if (Save.ownsHero(id)) {
          if (opts.onSelectHero) opts.onSelectHero(id);
        } else if (!online) {
          const h = DL.HEROES[id];
          sfx('click');
          confirmBuy({
            kind: 'hero', id: id, name: h.name, rarity: h.rarity,
            price: h.unlock === 'gems' ? h.priceGems : h.priceCoins,
            currency: h.unlock, source: 'setup'
          }, (spec) => {
            state.justGot = 'hero:' + spec.id;
            if (opts.onPurchase) opts.onPurchase(spec.kind, spec.id);
          });
        }
      };
    });

    buildFilterRow($('weapon-filter'), state.setupWeaponFilter, (k) => {
      state.setupWeaponFilter = k;
      renderSetup(opts);
    });

    const weaponGrid = $('weapon-list');
    html = '';
    DL.WEAPONS.forEach((w) => {
      if (state.setupWeaponFilter !== 'all' && w.rarity !== state.setupWeaponFilter) return;
      const owned = Save.ownsWeapon(w.id);
      if (online && !owned) return;
      html += weaponCardHTML(w, {
        selected: w.id === opts.weaponId,
        owned: owned,
        locked: !owned,
        flash: state.justGot === 'weapon:' + w.id
      });
    });
    weaponGrid.innerHTML = html;

    weaponGrid.querySelectorAll('[data-item]').forEach((el) => {
      el.onclick = () => {
        const id = Number(el.getAttribute('data-item').slice(7));
        if (Save.ownsWeapon(id)) {
          if (opts.onSelectWeapon) opts.onSelectWeapon(id);
        } else if (!online) {
          const w = DL.WEAPONS[id];
          sfx('click');
          confirmBuy({
            kind: 'weapon', id: id, name: w.nameAr || w.name, rarity: w.rarity,
            price: w.unlock === 'gems' ? w.priceGems : w.priceCoins,
            currency: w.unlock, source: 'setup'
          }, (spec) => {
            state.justGot = 'weapon:' + spec.id;
            if (opts.onPurchase) opts.onPurchase(spec.kind, spec.id);
          });
        }
      };
    });

    renderSetupHints(opts);
    refreshBalances();
  }

  /* سطر معلومات البطل/السلاح المختار تحت القائمة */
  function renderSetupHints(opts) {
    const h = DL.HEROES[opts.heroId] || DL.HEROES.knight;
    const w = DL.WEAPONS[opts.weaponId] || DL.WEAPONS[0];
    const cdLv = Save.getUpgradeLevel('skillCooldown');
    const cdMul = Math.max(0.6, 1 - 0.04 * cdLv);
    let heroTxt = h.skill.name + ': ' + h.skill.desc + ' — تهدئة ' +
      (h.skill.cooldown / 30).toFixed(1) + ' ث';
    if (cdLv > 0) {
      heroTxt += ' (بترقية الورشة: ' + (h.skill.cooldown * cdMul / 30).toFixed(1) + ' ث)';
    }
    $('hero-skill').textContent = heroTxt;

    const dmgLv = Save.getUpgradeLevel('damage');
    let weaponTxt = 'الضرر ' + w.damage + ' · المقذوفات ' + w.pellets +
      ' · معدل الإطلاق ' + (1000 / w.cooldown).toFixed(1) + '/ث';
    if (dmgLv > 0) weaponTxt += ' — ضررك الفعلي ×' + (1 + 0.05 * dmgLv).toFixed(2) + ' بترقية الورشة';
    $('weapon-info').textContent = weaponTxt;
  }

  /* ============================================================
     الشراء: التنفيذ + نافذة التأكيد
     ============================================================ */

  /* تنفيذ شراء عنصر (بلا واجهة): تحقق الرصيد ثم الخصم ثم الفتح ثم الحفظ */
  function buyItem(spec) {
    const spent = spec.currency === 'gems'
      ? Save.spendGems(spec.price)
      : Save.spendCoins(spec.price);
    if (!spent) return { ok: false, why: 'balance' };

    if (spec.kind === 'hero') Save.unlockHero(spec.id);
    else if (spec.kind === 'weapon') Save.unlockWeapon(spec.id);

    Save.recordPurchase({
      id: String(spec.id),
      type: spec.source || spec.kind,
      cost: spec.price,
      currency: spec.currency
    });
    refreshBalances();
    return { ok: true };
  }

  /* نافذة تأكيد الشراء: الاسم والسعر والرصيد قبل وبعد + اشترِ/إلغاء */
  function confirmBuy(spec, onDone) {
    const d = Save.data;
    const bal = spec.currency === 'gems' ? d.gems : d.coins;

    $('buy-name').textContent = spec.name;
    $('buy-name').className = 'rarity-' + spec.rarity;
    $('buy-price').textContent = fmtPrice(spec.currency, spec.price);
    $('buy-before').textContent = fmtPrice(spec.currency, bal);
    if (bal >= spec.price) {
      $('buy-after').textContent = fmtPrice(spec.currency, bal - spec.price);
      $('buy-after').className = '';
      $('buy-note').textContent = '';
      $('btn-buy-ok').disabled = false;
    } else {
      $('buy-after').textContent = 'رصيد غير كافٍ';
      $('buy-after').className = 'not-enough';
      $('buy-note').textContent = 'اجمع المزيد ثم عد — أو افتح صندوقاً من المتجر!';
      $('btn-buy-ok').disabled = true;
    }

    state.buySpec = spec;
    state.buyDone = onDone || null;
    $('overlay-buy').classList.remove('hidden');
  }

  function bindBuyModal() {
    $('btn-buy-ok').onclick = () => {
      const spec = state.buySpec;
      if (!spec) return;
      const res = buyItem(spec);
      if (!res.ok) { sfx('error'); return; }
      sfx('buy');
      $('overlay-buy').classList.add('hidden');
      const done = state.buyDone;
      state.buySpec = null;
      state.buyDone = null;
      toast('تم فتح «' + spec.name + '» وأصبح ملكك!');
      if (done) done(spec);
    };
    $('btn-buy-cancel').onclick = () => {
      sfx('click');
      $('overlay-buy').classList.add('hidden');
      state.buySpec = null;
      state.buyDone = null;
    };
  }

  /* ============================================================
     المتجر
     ============================================================ */

  function openStore(tab) {
    refreshBalances();
    setTab(tab || state.tab || 'deals');
    switchScreen('store');
  }

  function setTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.shop-tab').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('.shop-pane').forEach((p) => {
      p.classList.toggle('active', p.id === 'tab-' + tab);
    });
    if (tab === 'deals') renderDeals();
    else if (tab === 'heroes') renderStoreHeroes();
    else if (tab === 'weapons') renderStoreWeapons();
    else if (tab === 'boxes') renderBoxes();
  }

  /* ---------- عروض اليوم ---------- */

  function renderDeals() {
    const grid = $('deals-grid');
    const deals = Eco.getDeals();
    const bought = Save.data.daily.deals.bought || [];

    if (!deals.length) {
      grid.innerHTML = '';
      $('deals-empty').classList.remove('hidden');
      return;
    }
    $('deals-empty').classList.add('hidden');

    let html = '';
    deals.forEach((it, i) => {
      const owned = it.kind === 'hero' ? Save.ownsHero(it.id) : Save.ownsWeapon(it.id);
      const done = owned || bought.indexOf(i) >= 0;
      const color = it.kind === 'hero'
        ? (DL.HEROES[it.id] || { color: '#fff' }).color
        : (DL.WEAPONS[it.id] || { color: '#fff' }).color;
      const stats = it.kind === 'hero'
        ? heroStatsHTML(DL.HEROES[it.id])
        : weaponStatsHTML(DL.WEAPONS[it.id]);

      html += '<button type="button" class="item-card deal-card rarity-' + it.rarity +
        (done ? ' done' : '') + '" data-deal="' + i + '">' +
        '<span class="deal-badge">خصم ' + it.discount + '%</span>' +
        cardHeadHTML(it.name, it.rarity, color) +
        '<div class="card-stats">' + stats + '</div>' +
        '<span class="deal-prices"><s>' + fmtPrice(it.currency, it.base) + '</s>' +
        '<b class="' + (it.currency === 'gems' ? 'price-gems' : 'price-coins') + '">' +
        fmtPrice(it.currency, it.price) + '</b></span>' +
        (done ? '<span class="owned-line">تم الشراء ✓</span>' : '') +
        '</button>';
    });
    grid.innerHTML = html;

    grid.querySelectorAll('[data-deal]').forEach((el) => {
      el.onclick = () => {
        const i = Number(el.getAttribute('data-deal'));
        const it = deals[i];
        if (!it) return;
        if (bought.indexOf(i) >= 0 ||
            (it.kind === 'hero' ? Save.ownsHero(it.id) : Save.ownsWeapon(it.id))) {
          toast('عرض اليوم هذا اُشتري من قبل');
          return;
        }
        sfx('click');
        confirmBuy({
          kind: it.kind, id: it.id, name: it.name, rarity: it.rarity,
          price: it.price, currency: it.currency, source: 'deal'
        }, (spec) => {
          Eco.markDealBought(i);
          renderDeals();
        });
      };
    });
  }

  /* عدّاد تنازلي حتى منتصف الليل (تجدد العروض) */
  function tickCountdown() {
    const store = $('screen-store');
    if (!store || !store.classList.contains('active') || state.tab !== 'deals') return;
    const el = $('deals-countdown');
    if (!el) return;
    const ms = Eco.msUntilNextDay();
    const s = Math.max(0, Math.floor(ms / 1000));
    const p = (n) => (n < 10 ? '0' + n : '' + n);
    el.textContent = p(Math.floor(s / 3600)) + ':' + p(Math.floor((s % 3600) / 60)) + ':' + p(s % 60);
  }

  /* ---------- تبويبتا الأبطال والأسلحة ---------- */

  function renderStoreHeroes() {
    buildFilterRow($('store-hero-filter'), state.storeHeroFilter, (k) => {
      state.storeHeroFilter = k;
      renderStoreHeroes();
    });
    const grid = $('store-hero-grid');
    let html = '';
    DL.HERO_LIST.forEach((h) => {
      if (state.storeHeroFilter !== 'all' && h.rarity !== state.storeHeroFilter) return;
      const owned = Save.ownsHero(h.id);
      html += heroCardHTML(h, {
        owned: owned,
        locked: !owned,
        flash: state.justGot === 'hero:' + h.id
      });
    });
    grid.innerHTML = html;
    state.justGot = null;

    grid.querySelectorAll('[data-item]').forEach((el) => {
      el.onclick = () => {
        const id = el.getAttribute('data-item').slice(5);
        if (Save.ownsHero(id)) { toast('تملك هذا البطل بالفعل'); return; }
        const h = DL.HEROES[id];
        sfx('click');
        confirmBuy({
          kind: 'hero', id: id, name: h.name, rarity: h.rarity,
          price: h.unlock === 'gems' ? h.priceGems : h.priceCoins,
          currency: h.unlock, source: 'store'
        }, () => { state.justGot = 'hero:' + id; renderStoreHeroes(); });
      };
    });
  }

  function renderStoreWeapons() {
    buildFilterRow($('store-weapon-filter'), state.storeWeaponFilter, (k) => {
      state.storeWeaponFilter = k;
      renderStoreWeapons();
    });
    const grid = $('store-weapon-grid');
    let html = '';
    DL.WEAPONS.forEach((w) => {
      if (state.storeWeaponFilter !== 'all' && w.rarity !== state.storeWeaponFilter) return;
      const owned = Save.ownsWeapon(w.id);
      html += weaponCardHTML(w, {
        owned: owned,
        locked: !owned,
        flash: state.justGot === 'weapon:' + w.id
      });
    });
    grid.innerHTML = html;
    state.justGot = null;

    grid.querySelectorAll('[data-item]').forEach((el) => {
      el.onclick = () => {
        const id = Number(el.getAttribute('data-item').slice(7));
        if (Save.ownsWeapon(id)) { toast('تملك هذا السلاح بالفعل'); return; }
        const w = DL.WEAPONS[id];
        sfx('click');
        confirmBuy({
          kind: 'weapon', id: id, name: w.nameAr || w.name, rarity: w.rarity,
          price: w.unlock === 'gems' ? w.priceGems : w.priceCoins,
          currency: w.unlock, source: 'store'
        }, () => { state.justGot = 'weapon:' + id; renderStoreWeapons(); });
      };
    });
  }

  /* ---------- تبويب الصناديق ---------- */

  function renderBoxes() {
    const grid = $('boxes-grid');
    let html = '';
    Eco.BOXES.forEach((box) => {
      const odds = [
        ['rare', box.odds.rare], ['epic', box.odds.epic], ['legendary', box.odds.legendary]
      ].map(function (pair) {
        return '<li class="t-' + pair[0] + '"><span>' + RARITY_AR[pair[0]] + '</span><b>' + pair[1] + '%</b></li>';
      }).join('');
      html +=
        '<div class="box-card">' +
        '<div class="box-visual">' + CHEST_SVG + '</div>' +
        '<h4>' + box.nameAr + '</h4>' +
        '<p class="box-desc">' + box.descAr + '</p>' +
        '<ul class="box-odds">' + odds + '</ul>' +
        '<p class="box-note">ندرة مملوكة بالكامل تعطي عملات تعويضية: ' +
        Eco.COMPENSATION_COINS.rare + ' / ' + Eco.COMPENSATION_COINS.epic +
        ' / ' + Eco.COMPENSATION_COINS.legendary + ' ◈ حسب الندرة.</p>' +
        '<button type="button" class="primary-btn box-buy" data-box="' + box.id + '">' +
        'افتح — ' + fmtPrice(box.currency, box.price) + '</button>' +
        '</div>';
    });
    grid.innerHTML = html;

    grid.querySelectorAll('[data-box]').forEach((el) => {
      el.onclick = () => {
        const box = Eco.BOXES.filter((b) => b.id === el.getAttribute('data-box'))[0];
        if (box) openBox(box);
      };
    });
  }

  /* فتح صندوق: خصم السعر ثم أنيميشن ثم الكشف */
  function openBox(box) {
    if (state.boxBusy) return;
    const spent = box.currency === 'gems'
      ? Save.spendGems(box.price)
      : Save.spendCoins(box.price);
    if (!spent) {
      sfx('error');
      toast(box.currency === 'gems' ? 'جواهرك لا تكفي لهذا الصندوق' : 'عملاتك لا تكفي لهذا الصندوق');
      return;
    }
    Save.recordPurchase({ id: box.id, type: 'box', cost: box.price, currency: box.currency });
    refreshBalances();

    state.boxBusy = true;
    $('box-title').textContent = box.nameAr;
    $('box-reveal').classList.add('hidden');
    $('box-reveal').innerHTML = '';
    $('box-msg').textContent = 'جارٍ فتح الصندوق…';
    $('btn-box-close').classList.add('hidden');
    $('overlay-box').classList.remove('hidden');

    const art = $('box-art');
    art.classList.remove('shaking');
    void art.offsetWidth;                 /* إعادة تشغيل الأنيميشن */
    art.classList.add('shaking');
    sfx('shake');
    setTimeout(() => sfx('shake'), 260);
    setTimeout(() => sfx('shake'), 520);

    setTimeout(() => {
      const roll = Eco.rollBox(box.id);
      applyBoxRoll(roll);
    }, 1250);
  }

  function applyBoxRoll(roll) {
    const reveal = $('box-reveal');
    if (roll.type === 'compensation') {
      Save.addCoins(roll.coins);
      reveal.innerHTML = '<b class="comp">+' + roll.coins + ' ◈</b>';
      $('box-msg').textContent = 'كل عناصر ندرة «' + RARITY_AR[roll.tier] +
        '» مملوكة لديك — حصلت على عملات تعويضية بدلاً منها.';
      sfx('coin');
    } else {
      if (roll.type === 'hero') Save.unlockHero(roll.id);
      else Save.unlockWeapon(roll.id);
      reveal.innerHTML = '<span class="rv-name rarity-' + roll.rarity + '">' + roll.name + '</span>' +
        '<span class="rv-sub">' + (roll.type === 'hero' ? 'بطل جديد انضم إليك!' : 'سلاح جديد أُضيف لترسانتك!') +
        ' — ندرة ' + RARITY_AR[roll.rarity] + '</span>';
      $('box-msg').textContent = 'مبروك! أصبح «' + roll.name + '» ملكك ويظهر في قوائم الاختيار.';
      sfx('reveal');
    }
    $('box-art').classList.remove('shaking');
    reveal.classList.remove('hidden');
    $('btn-box-close').classList.remove('hidden');
    state.boxBusy = false;
    refreshBalances();
  }

  /* ============================================================
     الورشة
     ============================================================ */

  function openWorkshop() {
    refreshBalances();
    renderWorkshop();
    switchScreen('workshop');
  }

  function renderWorkshop() {
    const list = $('wk-list');
    let html = '';
    Eco.UPGRADES.forEach((u) => {
      const lv = Save.getUpgradeLevel(u.key);
      const cost = Eco.upgradeCost(u.key, lv);
      const maxed = lv >= Eco.MAX_UPGRADE_LEVEL;
      const afford = cost !== null && Save.data.coins >= cost;

      let seg = '<div class="wk-level">';
      for (let i = 0; i < Eco.MAX_UPGRADE_LEVEL; i++) {
        seg += '<i class="' + (i < lv ? 'done' : (i === lv ? 'next' : '')) + '"></i>';
      }
      seg += '</div>';

      html +=
        '<div class="wk-row' + (state.wkJustGot === u.key ? ' just-got' : '') + '" data-wk="' + u.key + '">' +
        '<div class="wk-info"><b class="wk-name">' + u.nameAr + '</b>' +
        '<span class="wk-desc">' + u.descAr + '</span>' +
        '<span class="wk-cur">المفعول الحالي: ' + Eco.upgradeEffectText(u.key, lv) + '</span></div>' +
        '<div class="wk-mid">' + seg +
        '<span class="wk-level-num">المستوى ' + lv + '/' + Eco.MAX_UPGRADE_LEVEL + '</span></div>' +
        (maxed
          ? '<button type="button" class="wk-buy maxed" disabled><span class="wk-label">أقصى مستوى</span></button>'
          : '<button type="button" class="wk-buy' + (afford ? '' : ' too-expensive') + '" data-upgrade="' + u.key + '">' +
            '<span class="wk-label">ارفع</span><span class="wk-price">' + fmtPrice('coins', cost) + '</span></button>') +
        '</div>';
    });
    list.innerHTML = html;
    state.wkJustGot = null;

    list.querySelectorAll('[data-upgrade]').forEach((btn) => {
      btn.onclick = () => buyUpgrade(btn.getAttribute('data-upgrade'));
    });
  }

  function buyUpgrade(key) {
    const lv = Save.getUpgradeLevel(key);
    if (lv >= Eco.MAX_UPGRADE_LEVEL) return;
    const cost = Eco.upgradeCost(key, lv);
    if (!cost) return;
    const u = Eco.UPGRADES.filter((x) => x.key === key)[0];

    if (!Save.spendCoins(cost)) {
      sfx('error');
      toast('عملاتك لا تكفي — تحتاج ' + cost + ' ◈');
      return;
    }
    const nl = Save.upgradeLevel(key);
    Save.recordPurchase({ id: key + ':' + nl, type: 'workshop', cost: cost, currency: 'coins' });
    sfx('buy');
    toast('ارتقت «' + u.nameAr + '» إلى المستوى ' + nl + '!');
    state.wkJustGot = key;
    renderWorkshop();
    refreshBalances();
  }

  /* ============================================================
     ربط الأزرار وزر الرجوع
     ============================================================ */

  const prevBack = window.DLBack;

  window.DLBack = function () {
    /* النوافذ أولاً */
    const buy = $('overlay-buy');
    if (buy && !buy.classList.contains('hidden')) {
      buy.classList.add('hidden');
      state.buySpec = null;
      state.buyDone = null;
      return true;
    }
    const boxOv = $('overlay-box');
    if (boxOv && !boxOv.classList.contains('hidden')) {
      if (!state.boxBusy) boxOv.classList.add('hidden');
      return true;
    }
    /* شاشات هذه الوحدة */
    const store = $('screen-store');
    const wk = $('screen-workshop');
    if (store && store.classList.contains('active')) { switchScreen('menu'); return true; }
    if (wk && wk.classList.contains('active')) { switchScreen('menu'); return true; }
    return prevBack ? prevBack() : false;
  };

  function init() {
    /* تبويبات المتجر */
    document.querySelectorAll('.shop-tab').forEach((b) => {
      b.onclick = () => { sfx('click'); setTab(b.getAttribute('data-tab')); };
    });

    /* أزرار القائمة الجانبية — تفتح الشاشات الحقيقية الآن */
    const nav = (key, fn) => {
      const el = document.querySelector('.nav-btn[data-nav="' + key + '"]');
      if (el) el.onclick = () => { sfx('click'); fn(); };
    };
    nav('store', () => openStore('deals'));
    nav('heroes', () => openStore('heroes'));
    nav('weapons', () => openStore('weapons'));
    nav('workshop', openWorkshop);

    /* زر + بجانب الجواهر: تبويب الجواهر (قريباً) */
    const plus = $('btn-gem-plus');
    if (plus) plus.onclick = () => { sfx('click'); openStore('gems'); };

    bindBuyModal();

    /* زر إغلاق نافذة الصندوق */
    const closeBox = $('btn-box-close');
    if (closeBox) {
      closeBox.onclick = () => {
        sfx('click');
        if (!state.boxBusy) $('overlay-box').classList.add('hidden');
      };
    }

    /* العدّاد التنازلي للعروض — نبضة كل ثانية */
    setInterval(tickCountdown, 1000);
    tickCountdown();

    refreshBalances();
  }

  /* واجهة الوحدة (يستخدمها client.js لعرض شاشة الإعداد) */
  window.DL.Shop = {
    renderSetup: renderSetup,
    refreshBalances: refreshBalances,
    confirmBuy: confirmBuy,
    buyItem: buyItem,
    openStore: openStore,
    openWorkshop: openWorkshop
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
