/*
 * Dungeon Legends — Soul Knight New-UI Module (v2.1)
 * Owns everything the classic UI used to provide, rebuilt in the SK design language:
 *   • New Shop (SHOP / DAILY button): Weapons / Skins / Heroes / Daily tabs
 *   • Daily check-in (7-day streak + free box) powered by DL.Daily
 *   • Daily quests (المهام) with claimable rewards
 *   • Achievements (الإنجازات) with claimable gem/coin rewards
 *   • Workshop (الورشة) — permanent upgrades
 *   • First-run training tutorial with a skip button
 * All currencies are earned purely from gameplay (coins ◈ from kills, gems ◆
 * from elites, bosses, quests, achievements, daily streak and victories).
 */
(function (root) {
  'use strict';

  const DL = root.DL || {};
  const Data = DL.SKData;
  const Save = DL.SKSave;
  const Daily = DL.Daily;
  const Art = DL.SKArt;

  /* ---------------- helpers ---------------- */

  function $(id) { return (typeof document !== 'undefined') ? document.getElementById(id) : null; }
  function lang() { return (Save && Save.data && Save.data.settings.lang) || 'ar'; }
  function isAr() { return lang() === 'ar'; }
  function tr(ar, en) { return isAr() ? ar : en; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function openModal(id) { const el = $(id); if (el) el.classList.remove('hidden'); }
  function closeModal(id) { const el = $(id); if (el) el.classList.add('hidden'); }

  let toastTimer = null;
  function toast(msg) {
    const el = $('sk-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2200);
  }

  function drawHeroPortrait(canvas, heroId, skinId, petskinId) {
    if (!canvas || !Art) return;
    const cctx = canvas.getContext('2d');
    cctx.imageSmoothingEnabled = false;
    cctx.clearRect(0, 0, canvas.width, canvas.height);
    const meta = petskinId ? Art.sprite('petskin_' + petskinId) : Art.sprite('hero_' + heroId + (skinId ? '_' + skinId : ''));
    const img = Art.images.sk_heroes;
    if (meta && img) {
      const fr = meta.frames[0];
      cctx.drawImage(img, fr[0], fr[1], fr[2], fr[3], 0, 0, canvas.width, canvas.height);
    }
  }

  function drawWeaponIcon(canvas, weaponId) {
    if (!canvas || !Art) return;
    const cctx = canvas.getContext('2d');
    cctx.imageSmoothingEnabled = false;
    cctx.clearRect(0, 0, canvas.width, canvas.height);
    const w = Data.getWeapon(weaponId);
    const meta = Art.sprite('wpn_' + w.sprite);
    const img = Art.images.sk_weapons;
    if (meta && img) {
      const fr = meta.frame;
      const scale = Math.min(canvas.width / fr[2], canvas.height / fr[3]);
      const dw = fr[2] * scale, dh = fr[3] * scale;
      cctx.drawImage(img, fr[0], fr[1], fr[2], fr[3], (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    }
  }

  function refreshCurrencies() {
    if (!Save || typeof document === 'undefined') return;
    document.querySelectorAll('[data-sk-coins]').forEach(function (el) { el.textContent = Save.data.totalCoins; });
    document.querySelectorAll('[data-sk-gems]').forEach(function (el) { el.textContent = Save.data.totalGems; });
  }

  /* ---------------- Quests (المهام اليومية) ---------------- */

  const QUEST_POOL = [
    { id: 'kills',  icon: '⚔', goal: 20, reward: { coins: 80 },  nameAr: 'اسقط 20 عدواً',       nameEn: 'Slay 20 enemies' },
    { id: 'rooms',  icon: '🚪', goal: 4,  reward: { coins: 70 },  nameAr: 'امسح 4 غرف',          nameEn: 'Clear 4 rooms' },
    { id: 'stages', icon: '🗺', goal: 2, reward: { gems: 4 },   nameAr: 'أكمل مرحلتين',        nameEn: 'Finish 2 stages' },
    { id: 'boss',   icon: '👑', goal: 1,  reward: { gems: 6 },    nameAr: 'اقتل زعيماً',          nameEn: 'Defeat a boss' },
    { id: 'coins',  icon: '◈', goal: 250, reward: { gems: 3 },    nameAr: 'اجمع 250 عملة',       nameEn: 'Collect 250 coins' },
    { id: 'elites', icon: '💠', goal: 2,  reward: { coins: 120 }, nameAr: 'اقتل 2 من النخبة',    nameEn: 'Kill 2 elites' }
  ];

  function hashStr(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) { h = (h * 31 + str.charCodeAt(i)) | 0; }
    return Math.abs(h);
  }

  function ensureQuests() {
    if (!Save || !Daily) return Save && Save.data && Save.data.quests;
    const today = Daily.dayKey();
    const q = Save.data.quests;
    if (q.day === today && q.list && q.list.length > 0) return q;
    // Deterministic daily roll: 3 quests seeded by the day key
    const seed = hashStr(today);
    const pool = QUEST_POOL.slice();
    const picked = [];
    for (let i = 0; i < 3 && pool.length > 0; i++) {
      const idx = (seed + i * 7919) % pool.length;
      picked.push(Object.assign({}, pool.splice(idx, 1)[0], { progress: 0, claimed: false }));
    }
    Save.data.quests = { day: today, list: picked };
    ensureWeekly(today);
    Save.save();
    return Save.data.quests;
  }

  /* Weekly quests — deterministic 3 per ISO week, bigger goals & rewards */
  const WEEKLY_POOL = [
    { id: 'kills',  icon: '⚔', goal: 150, reward: { gems: 12 },  nameAr: 'اسقط 150 عدواً هذا الأسبوع',   nameEn: 'Slay 150 enemies this week' },
    { id: 'boss',   icon: '👑', goal: 3,   reward: { gems: 15 },  nameAr: 'اقتل 3 زعماء هذا الأسبوع',     nameEn: 'Defeat 3 bosses this week' },
    { id: 'stages', icon: '🗺', goal: 10,  reward: { gems: 10 },  nameAr: 'أكمل 10 مراحل هذا الأسبوع',    nameEn: 'Finish 10 stages this week' }
  ];

  function ensureWeekly(week) {
    const w = Save.data.quests;
    if (w.weekly && w.weekly.week === week) return;
    w.weekly = {
      week: week,
      list: WEEKLY_POOL.map(function (q) { return Object.assign({}, q, { progress: 0, claimed: false }); })
    };
  }

  function questProgress(type, amount) {
    if (!Save) return;
    if (type === 'kills' && Save.data.seasonTicket) Save.addSeasonPoints(amount);
    const q = ensureQuests();
    if (!q || !q.list) return;
    let changed = false;
    q.list.forEach(function (item) {
      if (item.id === type && !item.claimed && item.progress < item.goal) {
        item.progress = Math.min(item.goal, item.progress + amount);
        changed = true;
      }
    });
    if (q.weekly) {
      q.weekly.list.forEach(function (item) {
        if (item.id === type && !item.claimed && item.progress < item.goal) {
          item.progress = Math.min(item.goal, item.progress + amount);
          changed = true;
        }
      });
    }
    if (changed) Save.save();
  }

  function grantReward(reward) {
    if (!reward) return;
    if (reward.coins) Save.addCoins(reward.coins);
    if (reward.gems) Save.addGems(reward.gems);
    refreshCurrencies();
  }

  function rewardText(reward) {
    if (reward.coins) return '+' + reward.coins + ' ◈';
    return '+' + reward.gems + ' ◆';
  }

  function openQuests() {
    ensureQuests();
    const list = Save.data.quests.list || [];
    const body = $('sk-quests-body');
    body.innerHTML = list.map(function (item, i) {
      const def = QUEST_POOL.find(function (d) { return d.id === item.id; }) || item;
      const done = item.progress >= item.goal;
      const pct = Math.min(100, Math.round((item.progress / item.goal) * 100));
      const btn = item.claimed
        ? '<button class="sk-btn-sm" disabled>' + tr('مُستلم', 'Claimed') + '</button>'
        : done
          ? '<button class="sk-btn-sm" data-quest="' + i + '">' + tr('استلم', 'Claim') + '</button>'
          : '<button class="sk-btn-sm" disabled>' + item.progress + '/' + item.goal + '</button>';
      return '<div class="sk-quest-row' + (done && !item.claimed ? ' ready' : '') + '">' +
        '<span class="sk-quest-ico">' + def.icon + '</span>' +
        '<div class="sk-quest-info"><b>' + esc(isAr() ? def.nameAr : def.nameEn) + '</b>' +
        '<div class="sk-quest-bar"><i style="width:' + pct + '%"></i></div></div>' +
        '<span class="sk-quest-reward">' + rewardText(def.reward) + '</span>' + btn + '</div>';
    }).join('');
    body.querySelectorAll('[data-quest]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        claimQuest(Number(btn.getAttribute('data-quest')));
        openQuests();
      });
    });
    // Weekly quests section
    ensureQuests();
    const weekly = Save.data.quests.weekly;
    if (weekly && weekly.list.length) {
      const wk = document.createElement('div');
      wk.innerHTML = '<h3 class="sk-shop-sub">' + tr('مهام الأسبوع', 'Weekly quests') + '</h3>';
      weekly.list.forEach(function (item, i) {
        const def = WEEKLY_POOL.find(function (d) { return d.id === item.id; }) || item;
        const done = item.progress >= item.goal;
        const pct = Math.min(100, Math.round((item.progress / item.goal) * 100));
        const row = document.createElement('div');
        row.className = 'sk-quest-row' + (done && !item.claimed ? ' ready' : '');
        row.innerHTML = '<span class="sk-quest-ico">' + def.icon + '</span>' +
          '<div class="sk-quest-info"><b>' + esc(isAr() ? def.nameAr : def.nameEn) + '</b>' +
          '<div class="sk-quest-bar"><i style="width:' + pct + '%"></i></div></div>' +
          '<span class="sk-quest-reward">' + rewardText(def.reward) + '</span>';
        const btn = document.createElement('button');
        btn.className = 'sk-btn-sm';
        btn.textContent = item.claimed ? tr('مُستلم', 'Claimed') : done ? tr('استلم', 'Claim') : item.progress + '/' + item.goal;
        btn.disabled = item.claimed || !done;
        if (done && !item.claimed) btn.addEventListener('click', function () {
          item.claimed = true;
          grantReward(item.reward);
          Save.save();
          toast(tr('مهمة أسبوعية!', 'Weekly quest! ') + rewardText(item.reward));
          openQuests();
        });
        row.appendChild(btn);
        wk.appendChild(row);
      });
      body.appendChild(wk);
    }
    openModal('sk-modal-quests');
  }

  function claimQuest(index) {
    const list = Save.data.quests && Save.data.quests.list;
    const item = list && list[index];
    if (!item || item.claimed || item.progress < item.goal) return false;
    item.claimed = true;
    grantReward(item.reward);
    Save.save();
    toast(tr('مهمة مكتملة! ', 'Quest claimed! ') + rewardText(item.reward));
    return true;
  }

  /* ---------------- Economy: deals / wheel / season / chests / ads ---------------- */

  const WHEEL_SEGMENTS = [
    { coins: 50 }, { coins: 100 }, { gems: 5 }, { coins: 200 },
    { gems: 10 }, { coins: 300 }, { gems: 2 }, { coins: 500 }
  ];

  function randomWeaponByTier(tier) {
    const pool = Data.WEAPONS.filter(function (w) {
      if (tier === 'wooden') return w.rarity === 'common' || w.rarity === 'rare';
      if (tier === 'silver') return w.rarity === 'rare' || w.rarity === 'epic';
      return w.rarity === 'epic' || w.rarity === 'legendary';
    });
    return pool[Math.floor(Math.random() * pool.length)] || Data.WEAPONS[0];
  }

  const CHESTS = [
    { id: 'wooden', nameAr: 'صندوق خشبي', nameEn: 'Wooden Chest', priceCoins: 40, odds: [
      { ar: '60% عملات (50–120)', en: '60% coins (50–120)' },
      { ar: '30% سلاح عادي/نادر', en: '30% common/rare weapon' },
      { ar: '10% سلاح ملحمي', en: '10% epic weapon' }
    ]},
    { id: 'silver', nameAr: 'صندوق فضي', nameEn: 'Silver Chest', priceGems: 15, odds: [
      { ar: '40% عملات (150–300)', en: '40% coins (150–300)' },
      { ar: '40% سلاح نادر', en: '40% rare weapon' },
      { ar: '20% سلاح ملحمي', en: '20% epic weapon' }
    ]},
    { id: 'gold', nameAr: 'صندوق ذهبي', nameEn: 'Gold Chest', priceGems: 40, odds: [
      { ar: '45% عملات كثيرة (300–600)', en: '45% big coins (300–600)' },
      { ar: '40% سلاح ملحمي', en: '40% epic weapon' },
      { ar: '15% سلاح أسطوري', en: '15% legendary weapon' }
    ]}
  ];

  const SEASON_TIERS = [
    { at: 100,  reward: { coins: 200 },  nameAr: 'المستوى 1', nameEn: 'Tier 1' },
    { at: 250,  reward: { gems: 20 },    nameAr: 'المستوى 2', nameEn: 'Tier 2' },
    { at: 500,  reward: { coins: 600 },  nameAr: 'المستوى 3', nameEn: 'Tier 3' },
    { at: 800,  reward: { gems: 35 },    nameAr: 'المستوى 4', nameEn: 'Tier 4' },
    { at: 1200, reward: { gems: 60 },    nameAr: 'المستوى 5', nameEn: 'Tier 5' }
  ];

  let lastReward = null;

  function rewardEq(a, b) {
    return (!a && !b) || (a.coins === b.coins && a.gems === b.gems);
  }

  function openChestById(chestId) {
    const chest = CHESTS.find(function (c) { return c.id === chestId; });
    if (!chest) return null;
    const roll = Math.random();
    let result = null;
    if (chest.id === 'wooden') {
      if (roll < 0.60) result = { coins: 50 + Math.floor(Math.random() * 71) };
      else if (roll < 0.90) result = { weapon: randomWeaponByTier('wooden').id };
      else result = { weapon: randomWeaponByTier('silver').id };
    } else if (chest.id === 'silver') {
      if (roll < 0.40) result = { coins: 150 + Math.floor(Math.random() * 151) };
      else if (roll < 0.80) result = { weapon: randomWeaponByTier('silver').id };
      else result = { weapon: randomWeaponByTier('gold').id };
    } else {
      if (roll < 0.45) result = { coins: 300 + Math.floor(Math.random() * 301) };
      else if (roll < 0.85) result = { weapon: randomWeaponByTier('gold').id };
      else result = { weapon: randomWeaponByTier('gold').id };
    }
    // pay & apply
    if (chest.priceCoins) { if (!Save.spendCoins(chest.priceCoins)) return { error: 'coins' }; }
    else { if (!Save.spendGems(chest.priceGems)) return { error: 'gems' }; }
    if (result.coins) Save.addCoins(result.coins);
    if (result.weapon) {
      if (Save.data.unlockedWeapons.indexOf(result.weapon) >= 0) {
        // duplicate → converts to gems automatically
        Save.convertDuplicate(chest.id);
        result.dupeConverted = 10;
      } else {
        Save.unlockWeapon(result.weapon);
      }
    }
    refreshCurrencies();
    return result;
  }

  function watchAd(cb) {
    const modal = $('sk-modal-ad');
    if (!modal) { cb(); return; }
    let left = 5;
    const num = $('sk-ad-countdown');
    const btn = $('sk-btn-ad-close');
    num.textContent = left;
    btn.disabled = true;
    btn.textContent = tr('يمكنك الإغلاق بعد 5 ثوانٍ', 'You can close after 5s');
    openModal('sk-modal-ad');
    const timer = setInterval(function () {
      left--;
      if (left <= 0) {
        clearInterval(timer);
        btn.disabled = false;
        btn.textContent = tr('أغلق واستلم ×2!', 'Close & claim ×2!');
        btn.onclick = function () {
          closeModal('sk-modal-ad');
          cb();
        };
      } else {
        num.textContent = left;
      }
    }, 1000);
  }

  function grantLastDouble() {
    if (!lastReward) return;
    if (lastReward.coins) Save.addCoins(lastReward.coins);
    if (lastReward.gems) Save.addGems(lastReward.gems);
    toast(tr('مضاعفة! ', 'Doubled! ') + rewardText(lastReward));
    lastReward = null;
    refreshCurrencies();
  }

  function renderShopDeals() {
    const pane = $('sk-shop-deals');
    if (!pane) return;
    const now = Date.now();
    const monthKey = (new Date(now).getFullYear()) + '-' + (new Date(now).getMonth() + 1);
    const dayKey = Daily.dayKey();
    const week = Daily.weekKey();

    // --- Monthly bonus ---
    const monthlyReady = Save.canClaimMonthly(monthKey);
    let html = '<h3 class="sk-shop-sub">' + tr('المكافأة الشهرية', 'Monthly bonus') + '</h3>';
    html += '<div class="sk-quest-row' + (monthlyReady ? ' ready' : '') + '">' +
      '<span class="sk-quest-ico">🎁</span>' +
      '<div class="sk-quest-info"><b>' + tr('هدية الشهر: 500◈ + 50◆', 'Monthly gift: 500 coins + 50 gems') + '</b></div>' +
      '<button id="sk-btn-monthly" class="sk-btn-sm"' + (monthlyReady ? '' : ' disabled') + '>' + (monthlyReady ? tr('استلم', 'Claim') : tr('مُستلم', 'Claimed')) + '</button></div>';

    // --- Daily deals (3 rotating discounted items) ---
    html += '<h3 class="sk-shop-sub">' + tr('عروض اليوم — خصم 30%', 'Daily deals — 30% off') + '</h3>';
    const dealPool = Data.WEAPONS.filter(function (w) { return w.rarity !== 'common'; });
    const deals = [];
    for (let i = 0; i < 3; i++) {
      const pick = dealPool[(hashStr(dayKey + '-deal' + i)) % dealPool.length];
      const price = Data.WEAPON_PRICES[pick.rarity];
      const finalPrice = {
        coins: price.coins ? Math.round(price.coins * 0.7) : 0,
        gems: price.gems ? Math.max(1, Math.round(price.gems * 0.7)) : 0
      };
      deals.push({ weapon: pick, price: finalPrice });
    }
    deals.forEach(function (deal, i) {
      const owned = Save.data.unlockedWeapons.indexOf(deal.weapon.id) >= 0;
      html += '<div class="sk-quest-row"><span class="sk-quest-ico">🔥</span>' +
        '<div class="sk-quest-info"><b>' + esc(tr(deal.weapon.nameAr, deal.weapon.name)) + '</b>' +
        '<small>' + tr(Data.RARITIES[deal.weapon.rarity].nameAr, Data.RARITIES[deal.weapon.rarity].name) + '</small></div>' +
        (owned
          ? '<button class="sk-btn-sm" disabled>' + tr('مملوك', 'Owned') + '</button>'
          : '<button class="sk-btn-sm" data-deal="' + i + '">' + (deal.price.coins ? deal.price.coins + ' ◈' : deal.price.gems + ' ◆') + '</button>') +
        '</div>';
    });

    // --- Lucky wheel ---
    html += '<h3 class="sk-shop-sub">' + tr('عجلة الحظ — دورة مجانية يومياً', 'Lucky wheel — free daily spin') + '</h3>';
    html += '<div class="sk-wheel-wrap"><div id="sk-wheel" class="sk-wheel"><div class="sk-wheel-pointer">▼</div></div>' +
      '<button id="sk-btn-spin" class="sk-btn-gold"' + (Save.canSpinWheel(dayKey) ? '' : ' disabled') + '>' + (Save.canSpinWheel(dayKey) ? tr('أدر العجلة!', 'SPIN!') : tr('عد غداً', 'Come tomorrow')) + '</button></div>' +
      '<p id="sk-wheel-result" class="sk-hint"></p>';

    // --- Season pass ---
    html += '<h3 class="sk-shop-sub">' + tr('تذكرة الموسم — اجمع النقاط من القتال', 'Season pass — earn points from combat') + '</h3>';
    html += '<div class="sk-quest-row"><span class="sk-quest-ico">🎟</span>' +
      '<div class="sk-quest-info"><b>' + tr('نقاط الموسم: ', 'Season points: ') + Save.data.seasonPoints + '</b>' +
      '<div class="sk-quest-bar"><i style="width:' + Math.min(100, Math.round(Save.data.seasonPoints / 1200 * 100)) + '%"></i></div></div>' +
      (Save.data.seasonTicket
        ? '<button class="sk-btn-sm equipped" disabled>' + tr('مفعّلة', 'Active') + '</button>'
        : '<button id="sk-btn-ticket" class="sk-btn-sm">100 ◆</button>') +
      '</div>';
    SEASON_TIERS.forEach(function (tier, i) {
      const reached = Save.data.seasonPoints >= tier.at;
      const claimed = (Save.data.seasonClaimed || []).indexOf(tier.at) >= 0;
      html += '<div class="sk-quest-row' + (reached && !claimed ? ' ready' : '') + '">' +
        '<span class="sk-quest-ico">' + (Save.data.seasonTicket ? '🎟' : '🔒') + '</span>' +
        '<div class="sk-quest-info"><b>' + tr(tier.nameAr, tier.nameEn) + ' — ' + tier.at + ' pts</b></div>' +
        '<span class="sk-quest-reward">' + rewardText(tier.reward) + '</span>' +
        '<button class="sk-btn-sm" data-season="' + i + '"' + (reached && Save.data.seasonTicket && !claimed ? '' : ' disabled') + '>' + (claimed ? tr('مُستلم', 'Claimed') : tr('استلم', 'Claim')) + '</button></div>';
    });

    // --- Chests with visible odds ---
    html += '<h3 class="sk-shop-sub">' + tr('الصناديق — بالنِّسب الظاهرة', 'Chests — with visible odds') + '</h3>';
    CHESTS.forEach(function (chest, i) {
      html += '<div class="sk-quest-row"><span class="sk-quest-ico">📦</span>' +
        '<div class="sk-quest-info"><b>' + esc(tr(chest.nameAr, chest.nameEn)) + '</b>' +
        '<small>' + chest.odds.map(function (o) { return esc(tr(o.ar, o.en)); }).join('<br>') + '</small></div>' +
        '<button class="sk-btn-sm" data-chest="' + i + '">' + (chest.priceCoins ? chest.priceCoins + ' ◈' : chest.priceGems + ' ◆') + '</button></div>';
    });

    pane.innerHTML = html;

    // bindings
    const mBtn = $('sk-btn-monthly');
    if (mBtn && monthlyReady) mBtn.addEventListener('click', function () {
      lastReward = { coins: 500, gems: 50 };
      Save.claimMonthly(monthKey, lastReward);
      toast(tr('مكافأة الشهر: ', 'Monthly: ') + rewardText(lastReward));
      refreshCurrencies();
      renderShopDeals();
      // offer optional ad double
      watchAd(grantLastDouble);
    });

    pane.querySelectorAll('[data-deal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const deal = deals[Number(btn.getAttribute('data-deal'))];
        const owned = Save.data.unlockedWeapons.indexOf(deal.weapon.id) >= 0;
        if (owned) return;
        const ok = deal.price.coins ? Save.spendCoins(deal.price.coins) : Save.spendGems(deal.price.gems);
        if (!ok) { toast(tr('الرصيد غير كافٍ', 'Not enough balance')); return; }
        Save.unlockWeapon(deal.weapon.id);
        toast(tr('عرض اليوم: ', 'Deal: ') + tr(deal.weapon.nameAr, deal.weapon.name));
        refreshCurrencies();
        renderShopDeals();
      });
    });

    const spinBtn = $('sk-btn-spin');
    if (spinBtn && Save.canSpinWheel(dayKey)) {
      spinBtn.addEventListener('click', function () {
        const seg = WHEEL_SEGMENTS[Math.floor(Math.random() * WHEEL_SEGMENTS.length)];
        if (!Save.spinWheel(dayKey, seg)) return;
        lastReward = seg;
        const wheel = $('sk-wheel');
        wheel.style.transition = 'transform 1.6s cubic-bezier(0.2, 0.8, 0.2, 1)';
        wheel.style.transform = 'rotate(' + (720 + Math.random() * 360) + 'deg)';
        setTimeout(function () {
          $('sk-wheel-result').textContent = tr('ربحت: ', 'You won: ') + rewardText(seg) + '!';
          toast(tr('العجلة: ', 'Wheel: ') + rewardText(seg));
          refreshCurrencies();
          spinBtn.disabled = true;
          spinBtn.textContent = tr('عد غداً', 'Come tomorrow');
          watchAd(grantLastDouble);
        }, 1700);
      });
    }

    const ticketBtn = $('sk-btn-ticket');
    if (ticketBtn) ticketBtn.addEventListener('click', function () {
      if (!Save.buySeasonTicket(100)) { toast(tr('الجواهر غير كافية', 'Not enough gems')); return; }
      toast(tr('تذكرة الموسم مفعّلة!', 'Season ticket active!'));
      refreshCurrencies();
      renderShopDeals();
    });

    pane.querySelectorAll('[data-season]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const tier = SEASON_TIERS[Number(btn.getAttribute('data-season'))];
        if (!Save.data.seasonClaimed) Save.data.seasonClaimed = [];
        if (Save.data.seasonClaimed.indexOf(tier.at) >= 0) return;
        if (Save.data.seasonPoints < tier.at) return;
        Save.data.seasonClaimed.push(tier.at);
        grantReward(tier.reward);
        Save.save();
        renderShopDeals();
      });
    });

    pane.querySelectorAll('[data-chest]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const result = openChestById(CHESTS[Number(btn.getAttribute('data-chest'))].id);
        if (!result || result.error) {
          toast(result && result.error === 'gems' ? tr('الجواهر غير كافية', 'Not enough gems') : tr('العملات غير كافية', 'Not enough coins'));
          return;
        }
        if (result.weapon) {
          const w = Data.getWeapon(result.weapon);
          toast(result.dupeConverted
            ? tr('سلاح مكرر → تحول إلى ', 'Duplicate → converted to ') + result.dupeConverted + ' ◆'
            : tr('فتحت: ', 'Opened: ') + tr(w.nameAr, w.name) + '!');
        } else {
          toast(tr('فتحت: ', 'Opened: ') + '+' + result.coins + ' ◈!');
        }
        renderShopDeals();
      });
    });
  }

  /* ---------------- Encyclopedia (الموسوعة) ---------------- */

  let encTab = 'enemies';
  function openEncyclopedia(tab) {
    encTab = tab || encTab;
    const body = $('sk-enc-body');
    if (!body) return;
    const tabs = [['enemies', 'الأعداء'], ['weapons', 'الأسلحة'], ['bosses', 'الزعماء']];
    let html = '<div class="sk-shop-tabs">' + tabs.map(function (t) {
      return '<button class="sk-shop-tab' + (encTab === t[0] ? ' active' : '') + '" data-enctab="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>';
    if (encTab === 'enemies') {
      html += '<div class="sk-skin-grid">';
      Object.keys(Data.ENEMIES).forEach(function (id) {
        const e = Data.ENEMIES[id];
        html += '<div class="sk-skin-card"><canvas width="44" height="44" data-enc="' + id + '"></canvas>' +
          '<b>' + esc(tr(e.id, e.id)) + '</b><small>' + e.hp + ' HP · ' + e.dmg + ' DMG · ' + tr(aiNamesAr[e.ai] || e.ai, e.ai) + '</small></div>';
      });
      html += '</div>';
    } else if (encTab === 'weapons') {
      html += '<div class="sk-item-grid">';
      Data.WEAPONS.forEach(function (w) {
        const rar = Data.RARITIES[w.rarity];
        html += '<div class="sk-item-card" style="border-color:' + rar.color + '">' +
          '<canvas width="44" height="30" data-encw="' + w.id + '"></canvas>' +
          '<div class="sk-item-info"><b style="color:' + rar.color + '">' + esc(tr(w.nameAr, w.name)) + '</b>' +
          '<small>' + esc(tr(rar.nameAr, rar.name)) + ' · DMG ' + w.damage + (w.energy ? ' · ' + w.energy + '⚡' : '') + '</small></div></div>';
      });
      html += '</div>';
    } else {
      html += '<div class="sk-skin-grid">';
      Object.keys(Data.BOSSES).forEach(function (id) {
        const b = Data.BOSSES[id];
        html += '<div class="sk-skin-card"><canvas width="56" height="56" data-encb="' + id + '"></canvas>' +
          '<b>' + esc(tr(b.nameAr, b.name)) + '</b><small>' + b.hp + ' HP</small></div>';
      });
      html += '</div>';
    }
    body.innerHTML = html;
    body.querySelectorAll('[data-enctab]').forEach(function (b) {
      b.addEventListener('click', function () { openEncyclopedia(b.getAttribute('data-enctab')); });
    });
    body.querySelectorAll('canvas[data-enc]').forEach(function (c) {
      const e = Data.ENEMIES[c.getAttribute('data-enc')];
      drawSpriteTo(c, 'enemy_' + (e.sprite || e.id));
    });
    body.querySelectorAll('canvas[data-encw]').forEach(function (c) {
      drawWeaponIcon(c, c.getAttribute('data-encw'));
    });
    body.querySelectorAll('canvas[data-encb]').forEach(function (c) {
      drawSpriteTo(c, 'boss_' + c.getAttribute('data-encb'));
    });
    openModal('sk-modal-enc');
  }

  function drawSpriteTo(canvas, key) {
    if (!canvas || !Art) return;
    const cctx = canvas.getContext('2d');
    cctx.imageSmoothingEnabled = false;
    cctx.clearRect(0, 0, canvas.width, canvas.height);
    const meta = Art.sprite(key);
    const img = Art.images[meta && meta.sheet];
    if (meta && img) {
      const fr = meta.frames[0];
      const scale = Math.min(canvas.width / fr[2], canvas.height / fr[3]);
      const dw = fr[2] * scale, dh = fr[3] * scale;
      cctx.drawImage(img, fr[0], fr[1], fr[2], fr[3], (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    }
  }

  const aiNamesAr = { rusher: 'مهاجم', shooter: 'رامي', charger: 'مندفع', bomber: 'مفجّر', summoner: 'مستدعي', healer: 'معالج', shielder: 'حامل درع', thief: 'سارق', boss: 'زعيم' };

  /* ---------------- Stats (الإحصائيات) ---------------- */

  function openStats() {
    const body = $('sk-stats-body');
    if (!body) return;
    const st = Save.data.stats;
    const rows = [
      ['🎮', tr('الجولات', 'Runs'), st.totalRuns || 0],
      ['⚔', tr('إجمالي القتلى', 'Total kills'), st.totalKills || 0],
      ['👑', tr('زعماء أُسقطوا', 'Bosses slain'), st.bossKillsTotal || 0],
      ['🏆', tr('انتصارات', 'Victories'), st.wins || 0],
      ['🗺', tr('مراحل مكتملة', 'Stages cleared'), st.stagesCleared || 0],
      ['🚪', tr('غرف ممسوحة', 'Rooms cleared'), st.roomsCleared || 0],
      ['◈', tr('عملات مكتسبة', 'Coins earned'), st.coinsEarned || 0],
      ['⏱', tr('أفضل زمن فوز', 'Best victory time'), st.bestTime ? Math.floor(st.bestTime / 60) + ':' + String(st.bestTime % 60).padStart(2, '0') : '—']
    ];
    body.innerHTML = rows.map(function (r) {
      return '<div class="sk-quest-row"><span class="sk-quest-ico">' + r[0] + '</span>' +
        '<div class="sk-quest-info"><b>' + r[1] + '</b></div>' +
        '<b class="sk-stat-val">' + r[2] + '</b></div>';
    }).join('');
    openModal('sk-modal-stats');
  }

  /* ---------------- Titles (الألقاب) + Home (البيت) + Community ---------------- */

  const HOME_UPGRADES = [
    { key: 'banner',   icon: '🚩', nameAr: 'راية القاعة',    nameEn: 'Hall Banner',   price: 200 },
    { key: 'trophy',   icon: '🏆', nameAr: 'كأس البطل',      nameEn: 'Champion Trophy', price: 500 },
    { key: 'fountain', icon: '⛲', nameAr: 'نافورة اللوبي',  nameEn: 'Hub Fountain',  price: 800 }
  ];

  function openCommunity() {
    const body = $('sk-community-body');
    if (!body) return;
    const lang = isAr();
    const hasServer = DL.SKServerInfo && DL.SKServerInfo.leaderboard;
    let html = '<h3 class="sk-shop-sub">' + tr('الألقاب — من الإنجازات', 'Titles — from achievements') + '</h3>';
    const owned = Save.data.achievements || [];
    if (owned.length === 0) {
      html += '<p class="sk-hint">' + tr('أكمل إنجازات لتربح ألقاباً', 'Complete achievements to earn titles') + '</p>';
    } else {
      html += '<div class="sk-cos-row">';
      owned.forEach(function (id) {
        const ach = ACHIEVEMENTS.find(function (a) { return a.id === id; });
        if (!ach) return;
        const sel = Save.data.selectedTitle === id;
        html += '<div class="sk-cos-chip' + (sel ? ' selected' : '') + '"><b>' + esc(tr(ach.nameAr, ach.nameEn)) + '</b>' +
          '<button class="sk-btn-sm' + (sel ? ' equipped' : '') + '" data-title="' + id + '">' + (sel ? tr('مُرتدى', 'Worn') : tr('ارتداء', 'Wear')) + '</button></div>';
      });
      html += '</div>';
    }

    html += '<h3 class="sk-shop-sub">' + tr('البيت القابل للتطوير — يظهر في اللوبي', 'Upgradable home — visible in the hub') + '</h3>';
    HOME_UPGRADES.forEach(function (u) {
      const owned = Save.data.homeUpgrades[u.key];
      html += '<div class="sk-quest-row"><span class="sk-quest-ico">' + u.icon + '</span>' +
        '<div class="sk-quest-info"><b>' + esc(tr(u.nameAr, u.nameEn)) + '</b></div>' +
        (owned
          ? '<button class="sk-btn-sm equipped" disabled>' + tr('مملوك', 'Owned') + '</button>'
          : '<button class="sk-btn-sm" data-home="' + u.key + '" data-price="' + u.price + '">' + u.price + ' ◈</button>') +
        '</div>';
    });

    html += '<h3 class="sk-shop-sub">' + tr('المجتمع', 'Community') + '</h3>';
    if (hasServer) {
      html += '<div id="sk-leaderboard"><p class="sk-hint">' + tr('جارٍ تحميل الترتيب العالمي…', 'Loading leaderboard…') + '</p></div>';
    }

    body.innerHTML = html;

    body.querySelectorAll('[data-title]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-title');
        Save.selectTitle(Save.data.selectedTitle === id ? null : id);
        openCommunity();
      });
    });
    body.querySelectorAll('[data-home]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const key = btn.getAttribute('data-home');
        const u = HOME_UPGRADES.find(function (x) { return x.key === key; });
        if (!Save.buyHomeUpgrade(key, u.price)) { toast(tr('العملات غير كافية', 'Not enough coins')); return; }
        toast(tr('تم البناء!', 'Built!'));
        refreshCurrencies();
        if (DL.SKGameAPI && DL.SKGameAPI.refreshHub) DL.SKGameAPI.refreshHub();
        openCommunity();
      });
    });

    if (hasServer) {
      fetch('/api/cloud/leaderboard', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          const el = $('sk-leaderboard');
          if (!el) return;
          const entries = data.entries || [];
          if (entries.length === 0) {
            el.innerHTML = '<p class="sk-hint">' + tr('الترتيب فارغ — أرسل نتيجتك بفوز!', 'Leaderboard empty — win a run to post!') + '</p>';
            return;
          }
          el.innerHTML = '<div class="sk-item-grid">' + entries.slice(0, 10).map(function (e, i) {
            return '<div class="sk-item-card"><b style="color:' + (i === 0 ? '#ffd54f' : '#dfe6f5') + '">' + (i + 1) + '. ' + esc(e.name) + '</b>' +
              '<div class="sk-item-info"><small>' + e.kills + ' ' + tr('قتلى', 'kills') + ' · ' + e.coins + ' ◈ · ' + (e.won ? '🏆' : '') + ' ' + e.mode + '</small></div></div>';
          }).join('') + '</div>';
        })
        .catch(function () {
          const el = $('sk-leaderboard');
          if (el) el.innerHTML = '<p class="sk-hint">⚠ ' + tr('تعذر الوصول للترتيب', 'Leaderboard unreachable') + '</p>';
        });
    }
    openModal('sk-modal-community');
  }

  /* ---------------- Weapon fusion (دمج سلاحين) ---------------- */

  const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];
  function fuseWeapons(idA, idB) {
    if (!Save || !Data) return { ok: false, why: 'no-save' };
    const a = Data.getWeapon(idA);
    const b = Data.getWeapon(idB);
    const owned = Save.data.unlockedWeapons;
    if (!a || !b || a.id === b.id) return { ok: false, why: 'invalid' };
    if (owned.indexOf(a.id) < 0 || owned.indexOf(b.id) < 0) return { ok: false, why: 'not-owned' };
    if (a.rarity !== b.rarity) return { ok: false, why: 'rarity-mismatch' };
    const lo = Save.data.loadout;
    if (lo.slot0 === a.id || lo.slot0 === b.id || lo.slot1 === a.id || lo.slot1 === b.id) {
      return { ok: false, why: 'equipped' };
    }
    const idx = RARITY_ORDER.indexOf(a.rarity);
    const nextRarity = RARITY_ORDER[Math.min(RARITY_ORDER.length - 1, idx + 1)];
    const pool = Data.WEAPONS.filter(function (w) {
      return w.category === a.category && w.rarity === nextRarity;
    });
    if (pool.length === 0) return { ok: false, why: 'no-pool' };
    const result = pool[Math.floor(Math.random() * pool.length)];
    // consume both, add the result
    Save.data.unlockedWeapons = owned.filter(function (id) { return id !== a.id && id !== b.id; });
    Save.unlockWeapon(result.id);
    return { ok: true, result: result.id, resultAr: result.nameAr, rarity: result.rarity };
  }

  /* ---------------- Achievements (الإنجازات) ---------------- */

  const ACHIEVEMENTS = [
    { id: 'kills50',   stat: 'totalKills',     target: 50,   reward: { coins: 100 }, nameAr: 'صائد الوحوش',     nameEn: 'Monster Slayer' },
    { id: 'kills250',  stat: 'totalKills',     target: 250,  reward: { gems: 10 },   nameAr: 'أسطورة القتل',    nameEn: 'Legend of Slaying' },
    { id: 'runs10',    stat: 'totalRuns',      target: 10,   reward: { coins: 150 }, nameAr: 'مغامر مخلص',      nameEn: 'Devoted Adventurer' },
    { id: 'boss1',     stat: 'bossKillsTotal', target: 1,    reward: { gems: 5 },    nameAr: 'قاتل الزعماء',    nameEn: 'Boss Slayer' },
    { id: 'boss5',     stat: 'bossKillsTotal', target: 5,    reward: { gems: 15 },   nameAr: 'ساحق التاجان',    nameEn: 'Crown Crusher' },
    { id: 'boss15',    stat: 'bossKillsTotal', target: 15,   reward: { gems: 30 },   nameAr: 'حاصد التاج',      nameEn: 'Crown Harvester' },
    { id: 'win1',      stat: 'wins',           target: 1,    reward: { gems: 10 },   nameAr: 'بطل الجولة',      nameEn: 'Run Champion' },
    { id: 'stages25',  stat: 'stagesCleared',  target: 25,   reward: { coins: 200 }, nameAr: 'فتّاح المراحل',   nameEn: 'Stage Breaker' },
    { id: 'rooms100',  stat: 'roomsCleared',   target: 100,  reward: { gems: 12 },   nameAr: 'نظّاف الدنجن',     nameEn: 'Dungeon Sweeper' }
  ];

  function achievementValue(stat) {
    const st = Save.data.stats || {};
    if (stat === 'bossKillsTotal') return st.bossKillsTotal || 0;
    return st[stat] || 0;
  }

  function openAchievements() {
    const body = $('sk-ach-body');
    const claimed = Save.data.achievements || [];
    body.innerHTML = ACHIEVEMENTS.map(function (a, i) {
      const val = achievementValue(a.stat);
      const done = val >= a.target;
      const isClaimed = claimed.indexOf(a.id) >= 0;
      const pct = Math.min(100, Math.round((val / a.target) * 100));
      const btn = isClaimed
        ? '<button class="sk-btn-sm" disabled>' + tr('مُستلم', 'Claimed') + '</button>'
        : done
          ? '<button class="sk-btn-sm" data-ach="' + i + '">' + tr('استلم', 'Claim') + '</button>'
          : '<button class="sk-btn-sm" disabled>' + val + '/' + a.target + '</button>';
      return '<div class="sk-quest-row' + (done && !isClaimed ? ' ready' : '') + '">' +
        '<span class="sk-quest-ico">🏆</span>' +
        '<div class="sk-quest-info"><b>' + esc(isAr() ? a.nameAr : a.nameEn) + '</b>' +
        '<div class="sk-quest-bar"><i style="width:' + pct + '%"></i></div></div>' +
        '<span class="sk-quest-reward">' + rewardText(a.reward) + '</span>' + btn + '</div>';
    }).join('');
    body.querySelectorAll('[data-ach]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        claimAchievement(ACHIEVEMENTS[Number(btn.getAttribute('data-ach'))]);
        openAchievements();
      });
    });
    openModal('sk-modal-achievements');
  }

  function claimAchievement(a) {
    if (!a) return false;
    if (Save.data.achievements.indexOf(a.id) >= 0) return false;
    if (achievementValue(a.stat) < a.target) return false;
    Save.data.achievements.push(a.id);
    grantReward(a.reward);
    Save.save();
    toast(tr('إنجاز جديد! ', 'Achievement! ') + rewardText(a.reward));
    return true;
  }

  /* ---------------- Game modes (الأوضاع) ---------------- */

  function hashStr2(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) { h = (h * 31 + str.charCodeAt(i)) | 0; }
    return Math.abs(h);
  }

  const MODES = [
    { id: 'stages',   icon: '🗺', nameAr: 'الجولة الكلاسيكية',   nameEn: 'Classic Run',    descAr: '8 عوالم × 5 مراحل — اللعب الأساسي', descEn: '8 worlds × 5 stages' },
    { id: 'endless',  icon: '♾', nameAr: 'موجات بلا نهاية',     nameEn: 'Endless Waves',  descAr: 'موجات تتصاعد بلا توقف — اصمد أطول فترة', descEn: 'Survive escalating waves' },
    { id: 'bossrush', icon: '👑', nameAr: 'تتابع الزعماء',        nameEn: 'Boss Rush',      descAr: '8 زعماء متتاليين واحد بعد الآخر', descEn: '8 bosses back to back' },
    { id: 'timerace', icon: '⏱', nameAr: 'سباق الوقت',          nameEn: 'Time Race',      descAr: 'أكمل 3 مراحل بأسرع وقت — جواهر حسب سرعتك', descEn: '3 stages vs the clock' },
    { id: 'daily',    icon: '📅', nameAr: 'تحدي اليوم',          nameEn: 'Daily Challenge', descAr: 'بذرة ثابتة تتغير يومياً + قدرة عشوائية — 15◆', descEn: 'New seed daily — 15 gems' },
    { id: 'weekly',   icon: '🗓', nameAr: 'تحدي الأسبوع',        nameEn: 'Weekly Challenge', descAr: 'أصعب وبذرة أسبوعية — 40◆', descEn: 'Harder weekly seed — 40 gems' },
    { id: 'towerdef', icon: '🏰', nameAr: 'دفاع عن البلورة',     nameEn: 'Crystal Defense', descAr: 'احمِ البلورة من موجات لا تتوقف', descEn: 'Protect the crystal' },
    { id: 'nightmare', icon: '😈', nameAr: 'الكابوس',            nameEn: 'Nightmare',      descAr: 'أعداء أقوى بـ60% وضرر +1', descEn: '60% stronger enemies' },
    { id: 'onelife',  icon: '💀', nameAr: 'حياة واحدة',          nameEn: 'One Life',       descAr: 'بلا درع متجدد وبلا قلوب', descEn: 'No regen, no hearts' },
    { id: 'duel',     icon: '⚔', nameAr: 'مبارزة (شبكة)',       nameEn: 'Duel (LAN)',     descAr: 'تتطلب خادم مبارزة فعلي — تظهر تلقائياً عند توفره', descEn: 'Requires a duel-capable server', needsServer: true }
  ];

  function openModes() {
    const body = $('sk-modes-body');
    if (!body) return;
    const today = Daily.dayKey();
    const week = Daily.weekKey();
    const dailyDone = Save.data.dailyChallengeDone === today;
    const weeklyDone = Save.data.weeklyChallengeDone === week;
    body.innerHTML = MODES.filter(function (m) {
      return !m.needsServer || (DL.SKServerInfo && DL.SKServerInfo.duelCapable);
    }).map(function (m) {
      const done = (m.id === 'daily' && dailyDone) || (m.id === 'weekly' && weeklyDone);
      return '<div class="sk-mode-card" data-mode="' + m.id + '">' +
        '<span class="sk-quest-ico">' + m.icon + '</span>' +
        '<div class="sk-quest-info"><b>' + esc(tr(m.nameAr, m.name)) + '</b>' +
        '<small>' + esc(tr(m.descAr, m.descEn)) + '</small></div>' +
        (done
          ? '<span class="sk-quest-reward">✓ ' + tr('أُكمل اليوم', 'Done') + '</span>'
          : '<span class="sk-mode-go">▶</span>') +
        '</div>';
    }).join('');
    body.querySelectorAll('.sk-mode-card').forEach(function (card) {
      card.addEventListener('click', function () {
        closeModal('sk-modal-modes');
        if (DL.SKGameAPI && DL.SKGameAPI.startMode) DL.SKGameAPI.startMode(card.getAttribute('data-mode'));
      });
    });
    openModal('sk-modal-modes');
  }

  /* ---------------- Big map modal (الخريطة المكبرة) ---------------- */

  const MAP_LEGEND = [
    ['#ffe082', 'البداية', 'Start'],
    ['#9db0c4', 'غرفة قتال', 'Combat room'],
    ['#4a7c5c', 'غرفة مُنهية', 'Cleared room'],
    ['#5ce1ff + $', 'صندوق كنز', 'Treasure chest'],
    ['#7ef08a + S', 'متجر', 'Shop'],
    ['#ff3d5a + B', 'زعيم', 'Boss'],
    ['#9c6eff + P', 'بوابة/مخرج', 'Portal / exit'],
    ['#ff9100 + !', 'غرفة تحدي', 'Challenge room'],
    ['#42f5ff + ?', 'غرفة سرية', 'Secret room'],
    ['#c06eff', 'تمثال/نافورة', 'Statue / fountain'],
    ['#ffffff dot', 'موقعك', 'Your position'],
    ['line', 'ممر بين الغرف', 'Corridor passage']
  ];

  function openBigMap() {
    const body = $('sk-map-body');
    if (!body || !DL.SKPeer && !DL.renderMapContent) { openModal('sk-modal-map'); return; }
    body.innerHTML = '<canvas id="sk-bigmap" width="300" height="300" style="image-rendering:pixelated;display:block;margin:0 auto;border:3px solid var(--sk-gold);border-radius:10px;"></canvas>' +
      '<div class="sk-cos-row" style="flex-wrap:wrap;justify-content:center;margin-top:10px;">' +
      MAP_LEGEND.map(function (l) {
        return '<div class="sk-cos-chip" style="min-width:auto;padding:4px 8px;">' +
          '<i class="sk-cos-swatch" style="background:' + (l[0].startsWith('#') && l[0].length <= 7 && !l[0].includes(' ') ? l[0] : '#3c4566') + ';width:12px;height:12px;"></i>' +
          '<b style="font-size:11px;">' + esc(tr(l[1], l[2])) + '</b></div>';
      }).join('') + '</div>';
    openModal('sk-modal-map');
    const cv = $('sk-bigmap');
    if (cv && DL.renderMinimap && DL.SKGameAPI && DL.SKGameAPI.engine) {
      const cctx = cv.getContext('2d');
      cctx.imageSmoothingEnabled = false;
      cctx.fillStyle = 'rgba(10, 14, 24, 1)';
      cctx.fillRect(0, 0, cv.width, cv.height);
      DL.renderMinimap(cctx, DL.SKGameAPI.engine, 0, 0, cv.width, cv.height);
    }
  }

  /* ---------------- Name modal (الاسم لأول مرة أو التعديل) ---------------- */

  function openNameModal(firstTime) {
    const body = $('sk-name-body');
    if (!body) return;
    const cur = Save.data.playerName || '';
    const cancelBtn = $('sk-btn-name-cancel');
    if (cancelBtn) cancelBtn.classList.toggle('hidden', !!firstTime);
    body.innerHTML =
      '<p class="sk-hint">' + tr('اختر اسم بطلك (3–15 حرفاً، عربي أو إنجليزي)', 'Pick your hero name (3–15 chars, Arabic or English)') + '</p>' +
      '<input id="sk-name-input" maxlength="15" value="' + esc(cur) + '" style="width:100%;background:#1d2340;border:2px solid #3c4566;color:#fff;border-radius:8px;padding:10px 12px;font-family:inherit;font-size:16px;text-align:center;" />' +
      '<p id="sk-name-err" class="sk-hint" style="color:#ff8a80;"></p>';
    openModal('sk-modal-name');
    const input = $('sk-name-input');
    input.focus();
    $('sk-btn-name-ok').onclick = function () {
      const v = input.value;
      if (!Save.isNameValid(v)) {
        $('sk-name-err').textContent = tr('الاسم يجب أن يكون 3–15 حرفاً (حروف عربية أو إنجليزية وأرقام فقط)', 'Name must be 3–15 letters (Arabic/English letters & numbers only)');
        return;
      }
      Save.setName(v);
      closeModal('sk-modal-name');
      toast(tr('أهلاً ', 'Welcome, ') + Save.data.playerName + '!');
      refreshCurrencies();
      if (DL.SKGameAPI && DL.SKGameAPI.onProfileChanged) DL.SKGameAPI.onProfileChanged();
    };
  }

  /* ---------------- Profile (البروفيل) ---------------- */

  function openProfile() {
    const body = $('sk-profile-body');
    if (!body) return;
    const st = Save.data.stats;
    const lv = Save.playerLevel();
    const xp = Save.playerXpInto();
    const frame = (Save.data.selectedCosmetics && Save.data.selectedCosmetics.frame) || 'bronze';
    const frameDef = Data.FRAMES.find(function (f) { return f.id === frame; }) || Data.FRAMES[0];
    const account = Save.data.account;
    const accName = account.mode === 'google' ? (account.googleName || '') : tr('ضيف', 'Guest');
    const heroId = Save.data.selectedHero || 'knight';
    const h = Data.getHero(heroId);
    const fav = Save.favoriteHero();
    const favH = fav ? Data.getHero(fav) : null;
    const titleId = Save.data.selectedTitle;
    const titleAch = titleId ? ACHIEVEMENTS.find(function (a) { return a.id === titleId; }) : null;

    const rows = [
      ['🗺', tr('أعلى مرحلة', 'Highest stage'), Save.data.highestStage ? ((Math.floor((Save.data.highestStage - 1) / 5) + 1) + '-' + (((Save.data.highestStage - 1) % 5) + 1)) : '—'],
      ['⚔', tr('الأعداء المقتولون', 'Enemies slain'), st.totalKills || 0],
      ['👑', tr('الزعماء المقتولون', 'Bosses slain'), st.bossKillsTotal || 0],
      ['🏆', tr('مرات الفوز', 'Wins'), st.wins || 0],
      ['💀', tr('مرات الموت', 'Deaths'), st.deaths || 0],
      ['⏱', tr('وقت اللعب', 'Play time'), Math.floor((Save.data.playtime || 0) / 60) + ' ' + tr('دقيقة', 'min')]
    ];

    let html = '<div style="display:flex;gap:14px;align-items:center;margin-bottom:10px;">' +
      '<div style="border:3px solid ' + frameDef.color + ';border-radius:10px;padding:3px;">' +
      '<canvas width="64" height="64" id="sk-profile-face" style="border-radius:8px;"></canvas></div>' +
      '<div style="flex:1;">' +
      '<b style="font-size:17px;">' + esc(Save.data.playerName || tr('بلا اسم', 'No name')) + '</b>' +
      '<button id="sk-btn-edit-name" class="sk-btn-sm" style="margin-inline-start:8px;">✏️</button>' +
      '<small style="display:block;color:#a5b4cf;margin-top:3px;">' + tr('الحساب:', 'Account: ') + esc(accName) + (account.mode === 'google' ? ' ✓' : '') + '</small>' +
      (account.mode === 'google'
        ? '<button id="sk-btn-logout" class="sk-btn-sm" style="margin-top:4px;border-color:#ff8a80;color:#ff8a80;">🚪 ' + tr('تسجيل الخروج', 'Log out') + '</button>'
        : (typeof window !== 'undefined' && window.AndroidAuth
            ? '<button id="sk-btn-google-login" class="sk-btn-sm" style="margin-top:4px;">🔴 ' + tr('الدخول بحساب جوجل', 'Sign in with Google') + '</button>'
            : '<small style="display:block;color:#5a6270;margin-top:3px;">' + tr('دخول جوجل متاح داخل تطبيق الأندرويد', 'Google sign-in is available in the Android app') + '</small>')) +
      '<small style="display:block;color:#5ce1ff;">ID: <span id="sk-profile-id">' + esc(Save.data.profileId) + '</span></small>' +
      '<button id="sk-btn-copy-id" class="sk-btn-sm" style="margin-top:3px;">📋 ' + tr('نسخ المعرف', 'Copy ID') + '</button>' +
      '</div></div>';

    html += '<div class="sk-quest-row"><span class="sk-quest-ico">⭐</span>' +
      '<div class="sk-quest-info"><b>' + tr('المستوى', 'Level') + ' ' + lv + '</b>' +
      '<div class="sk-quest-bar"><i style="width:' + Math.round(xp.into / xp.need * 100) + '%"></i></div>' +
      '<small>' + xp.into + '/' + xp.need + ' XP</small></div>' +
      '<span class="sk-quest-reward">◈ ' + Save.data.totalCoins + ' · ◆ ' + Save.data.totalGems + '</span></div>';

    html += '<div class="sk-skin-grid" style="margin:8px 0;">';
    html += '<div class="sk-cos-chip"><b>' + (favH ? esc(tr(favH.nameAr, favH.name)) : '—') + '</b><small>' + tr('البطل المفضل', 'Favorite hero') + '</small></div>';
    html += '<div class="sk-cos-chip"><b>' + Save.data.characterUnlocks.length + '</b><small>' + tr('أبطال مملوكة', 'Heroes owned') + '</small></div>';
    html += '<div class="sk-cos-chip"><b>' + Save.data.unlockedWeapons.length + '</b><small>' + tr('أسلحة مملوكة', 'Weapons owned') + '</small></div>';
    html += '<div class="sk-cos-chip"><b>' + Save.data.ownedSkins.length + '</b><small>' + tr('سكنات مملوكة', 'Skins owned') + '</small></div>';
    html += '<div class="sk-cos-chip"><b>' + (Save.data.achievements || []).length + '</b><small>' + tr('إنجازات', 'Achievements') + '</small></div>';
    html += '<div class="sk-cos-chip"><b>' + esc(titleAch ? tr(titleAch.nameAr, titleAch.nameEn) : '—') + '</b><small>' + tr('اللقب', 'Title') + '</small></div>';
    html += '</div>';

    rows.forEach(function (r) {
      html += '<div class="sk-quest-row"><span class="sk-quest-ico">' + r[0] + '</span>' +
        '<div class="sk-quest-info"><b>' + r[1] + '</b></div><b class="sk-stat-val">' + r[2] + '</b></div>';
    });

    body.innerHTML = html;
    drawHeroPortrait($('sk-profile-face'), heroId, Save.data.selectedSkin[heroId]);

    $('sk-btn-copy-id').addEventListener('click', function () {
      const id = Save.data.profileId;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(id).then(function () { toast(tr('تم نسخ المعرف!', 'ID copied!')); }, function () { toast(id); });
      } else {
        toast(id);
      }
    });
    $('sk-btn-edit-name').addEventListener('click', function () { openNameModal(false); });
    const gBtn = $('sk-btn-google-login');
    if (gBtn) gBtn.addEventListener('click', function () {
      if (window.AndroidAuth && window.AndroidAuth.signIn) {
        toast(tr('جارٍ فتح نافذة جوجل…', 'Opening Google…'));
        window.AndroidAuth.signIn();
      }
    });
    const lBtn = $('sk-btn-logout');
    if (lBtn) lBtn.addEventListener('click', function () {
      Save.logoutAccount();
      if (window.AndroidAuth && window.AndroidAuth.signOut) { try { window.AndroidAuth.signOut(); } catch (e) {} }
      toast(tr('تم تسجيل الخروج — تقدمك محفوظ', 'Logged out — your progress is safe'));
      openProfile();
      if (DL.SKGameAPI && DL.SKGameAPI.onProfileChanged) DL.SKGameAPI.onProfileChanged();
    });
    openModal('sk-modal-profile');
  }

  /* ---------------- Friends play (اللعب مع الأصدقاء) ---------------- */

  let friendsMode = null; // 'create' | 'join'

  function openFriends() {
    const body = $('sk-friends-body');
    if (!body) return;
    if (typeof root.Peer === 'undefined') {
      body.innerHTML = '<p class="sk-hint">⚠ ' + tr('تعذر تحميل خدمة الاتصال — تحقق من الإنترنت وأعد المحاولة', 'Connection service unavailable — check internet and retry') + '</p>' +
        '<div class="sk-modal-actions"><button id="sk-btn-friends-close2" class="sk-btn-gold">' + tr('إغلاق', 'Close') + '</button></div>';
      const c2 = $('sk-btn-friends-close2');
      if (c2) c2.addEventListener('click', function () { closeModal('sk-modal-friends'); });
      openModal('sk-modal-friends');
      return;
    }
    if (SKPeerIsActive()) {
      renderFriendsLobby();
      return;
    }
    body.innerHTML =
      '<p class="sk-hint">' + tr('العب مع أصدقائك عبر الإنترنت مباشرة (2–4 لاعبين) — بلا سيرفر خاص', 'Play with friends over the internet (2–4 players) — no dedicated server') + '</p>' +
      '<div class="sk-quest-row"><span class="sk-quest-ico">📡</span>' +
      '<div class="sk-quest-info"><b>' + tr('إنشاء غرفة', 'Create room') + '</b>' +
      '<small>' + tr('تحصل على كود تشاركه مع أصدقائك', 'Get a code to share') + '</small></div>' +
      '<button id="sk-btn-friends-create" class="sk-btn-sm">' + tr('إنشاء', 'Create') + '</button></div>' +
      '<div class="sk-quest-row"><span class="sk-quest-ico">🔑</span>' +
      '<div class="sk-quest-info"><b>' + tr('انضمام بغرفة صديق', 'Join a friend') + '</b></div>' +
      '<input id="sk-friends-code" maxlength="6" placeholder="ABC123" style="width:110px;background:#1d2340;border:2px solid #3c4566;color:#fff;border-radius:6px;padding:6px;text-align:center;font-family:inherit;" />' +
      '<button id="sk-btn-friends-join" class="sk-btn-sm">' + tr('انضمام', 'Join') + '</button></div>' +
      '<p id="sk-friends-status" class="sk-hint"></p>';
    $('sk-btn-friends-create').addEventListener('click', function () {
      $('sk-friends-status').textContent = tr('جارٍ إنشاء الغرفة…', 'Creating room…');
      DL.SKGameAPI.peerCreate(function (code, err) {
        if (err) { $('sk-friends-status').textContent = tr('فشل الاتصال — أعد المحاولة', 'Connection failed — retry'); return; }
        renderFriendsLobby();
      });
    });
    $('sk-btn-friends-join').addEventListener('click', function () {
      const code = ($('sk-friends-code').value || '').trim().toUpperCase();
      if (code.length < 4) { $('sk-friends-status').textContent = tr('أدخل كود الغرفة', 'Enter the room code'); return; }
      $('sk-friends-status').textContent = tr('جارٍ الانضمام…', 'Joining…');
      DL.SKGameAPI.peerJoin(code, function (ok, err) {
        if (!ok) { $('sk-friends-status').textContent = tr('الغرفة غير موجودة أو رفض الاتصال', 'Room not found or refused'); return; }
        renderFriendsLobby();
      });
    });
    openModal('sk-modal-friends');
  }

  function SKPeerIsActive() {
    return DL.SKPeer && DL.SKPeer.active;
  }

  function renderFriendsLobby() {
    const body = $('sk-friends-body');
    const isHost = DL.SKPeer.isHost;
    const players = DL.SKPeer.playersSnapshot();
    let html = '<div class="sk-quest-row"><span class="sk-quest-ico">🏠</span>' +
      '<div class="sk-quest-info"><b>' + tr('كود الغرفة:', 'Room code:') + ' <span style="color:var(--sk-gold);letter-spacing:2px;">' + DL.SKPeer.code + '</span></b></div>' +
      '<button id="sk-btn-share-code" class="sk-btn-sm">📤 ' + tr('مشاركة', 'Share') + '</button></div>';
    players.forEach(function (pl) {
      html += '<div class="sk-quest-row"><span class="sk-quest-ico">🦸</span>' +
        '<div class="sk-quest-info"><b>' + esc(pl.name) + (pl.id === DL.SKPeer.myId ? ' ' + tr('(أنت)', '(you)') : '') + '</b>' +
        '<small>' + tr('المستوى', 'Level') + ' ' + (pl.level || 1) + ' · ' + esc(Data.getHero(pl.heroId || 'knight').nameAr) + '</small></div>' +
        '<button class="sk-btn-sm" data-fprof="' + pl.id + '">' + tr('البروفيل', 'Profile') + '</button></div>';
    });
    html += '<p class="sk-hint">' + (isHost
      ? tr('أنت المضيف — ابدأ عندما يكون الجميع جاهزاً (2–4 لاعبين)', 'You are the host — start when everyone is ready (2–4 players)')
      : tr('بانتظار بدء المضيف…', 'Waiting for the host to start…')) + '</p>';
    if (isHost) {
      html += '<div class="sk-modal-actions"><button id="sk-btn-friends-start" class="sk-btn-gold">' + tr('بدء الجولة!', 'START!') + '</button>' +
        '<button id="sk-btn-friends-leave" class="sk-btn-dark">' + tr('مغادرة', 'Leave') + '</button></div>';
    } else {
      html += '<div class="sk-modal-actions"><button id="sk-btn-friends-leave" class="sk-btn-dark">' + tr('مغادرة', 'Leave') + '</button></div>';
    }
    body.innerHTML = html;

    const shareBtn = $('sk-btn-share-code');
    if (shareBtn) shareBtn.addEventListener('click', function () {
      const text = tr('انضم لجولة Dungeon Legends بكود: ', 'Join my Dungeon Legends run with code: ') + DL.SKPeer.code;
      if (navigator.share) {
        navigator.share({ text: text }).catch(function () {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(function () { toast(tr('تم نسخ الدعوة!', 'Invite copied!')); });
      } else toast(text);
    });
    body.querySelectorAll('[data-fprof]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const pl = players.find(function (x) { return x.id === btn.getAttribute('data-fprof'); });
        if (pl) toast(pl.name + ' · ' + tr('المستوى', 'Level') + ' ' + (pl.level || 1) + ' · ' + Data.getHero(pl.heroId || 'knight').nameAr);
      });
    });
    const startBtn = $('sk-btn-friends-start');
    if (startBtn) startBtn.addEventListener('click', function () {
      if (players.length < 2) { toast(tr('انتظر انضمام صديق واحد على الأقل', 'Wait for at least one friend')); return; }
      closeModal('sk-modal-friends');
      if (DL.SKGameAPI && DL.SKGameAPI.peerStart) DL.SKGameAPI.peerStart();
    });
    const leaveBtn = $('sk-btn-friends-leave');
    if (leaveBtn) leaveBtn.addEventListener('click', function () {
      DL.SKPeer.leave();
      closeModal('sk-modal-friends');
    });
  }

  /* ---------------- Skill tree (شجرة المهارات) ---------------- */

  function openSkillTree(heroId) {
    const body = $('sk-skills-body');
    if (!body) return;
    const h = Data.getHero(heroId);
    const su = Save.data.skillUpgrades[heroId] || { dmg: 0, cd: 0, stat: 0, second: null };
    const lv = Save.heroLevel(heroId);
    const xp = Save.heroXpIntoLevel(heroId);
    let html = '<div class="sk-skill-hero">' +
      '<canvas width="56" height="56" id="sk-skills-face"></canvas>' +
      '<div><b>' + esc(tr(h.nameAr, h.name)) + '</b>' +
      '<small>' + tr('المستوى', 'Level') + ' ' + lv + ' — ' + xp.into + '/' + xp.need + ' XP</small>' +
      '<small class="sk-skill-line">' + esc(tr(h.skillNameAr, h.skillName)) + '</small></div></div>';
    html += '<h3 class="sk-shop-sub">' + tr('عقد المهارة', 'Skill nodes') + '</h3>';
    Data.SKILL_TREE_NODES.forEach(function (node) {
      const cur = su[node.id] || 0;
      const maxed = cur >= node.maxLv;
      const cost = node.cost(cur);
      html += '<div class="sk-quest-row' + (maxed ? ' ready' : '') + '">' +
        '<span class="sk-quest-ico">' + node.icon + '</span>' +
        '<div class="sk-quest-info"><b>' + esc(tr(node.nameAr, node.nameEn)) + '</b>' +
        '<small>Lv.' + cur + '/' + node.maxLv + '</small></div>' +
        (maxed
          ? '<button class="sk-btn-sm" disabled>' + tr('الأقصى', 'MAX') + '</button>'
          : '<button class="sk-btn-sm" data-node="' + node.id + '" data-cost="' + cost + '">' + tr('ترقية', 'Upgrade') + ' ' + cost + '◈</button>') +
        '</div>';
    });
    html += '<h3 class="sk-shop-sub">' + tr('مهارة سلبية ثانية', 'Second passive skill') + '</h3>';
    html += '<div id="sk-second-skills" class="sk-cos-row">';
    Data.SECOND_SKILLS.forEach(function (sk) {
      const sel = su.second === sk.id;
      const owned = su.second === sk.id;
      html += '<div class="sk-cos-chip' + (sel ? ' selected' : '') + '">' +
        '<span class="sk-quest-ico">' + sk.icon + '</span>' +
        '<b>' + esc(tr(sk.nameAr, sk.nameEn)) + '</b>' +
        (owned
          ? '<button class="sk-btn-sm equipped" data-second="' + sk.id + '">' + tr('نشطة', 'Active') + '</button>'
          : '<button class="sk-btn-sm" data-secondbuy="' + sk.id + '" data-price="' + sk.cost + '">' + sk.cost + ' ◆</button>') +
        '</div>';
    });
    html += '</div>';
    body.innerHTML = html;
    drawHeroPortrait($('sk-skills-face'), heroId, Save.data.selectedSkin[heroId]);
    body.querySelectorAll('[data-node]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!Save.skillUp(heroId, btn.getAttribute('data-node'), Number(btn.getAttribute('data-cost')))) {
          toast(tr('العملات غير كافية', 'Not enough coins'));
          return;
        }
        toast(tr('تمت الترقية!', 'Upgraded!'));
        refreshCurrencies();
        openSkillTree(heroId);
      });
    });
    body.querySelectorAll('[data-secondbuy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!Save.spendGems(Number(btn.getAttribute('data-price')))) {
          toast(tr('الجواهر غير كافية', 'Not enough gems'));
          return;
        }
        Save.setSecondSkill(heroId, btn.getAttribute('data-secondbuy'));
        toast(tr('المهارة السلبية نشطة!', 'Passive unlocked!'));
        refreshCurrencies();
        openSkillTree(heroId);
      });
    });
    body.querySelectorAll('[data-second]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Save.setSecondSkill(heroId, btn.getAttribute('data-second'));
        toast(tr('تم التفعيل', 'Activated'));
        openSkillTree(heroId);
      });
    });
    openModal('sk-modal-skills');
  }

  /* ---------------- Workshop (الورشة — ترقيات دائمة) ---------------- */

  const WORKSHOP_KEYS = [
    { k: 'maxHp',   icon: '❤', nameAr: 'أقصى صحة (+1)',  nameEn: 'Max HP (+1)' },
    { k: 'armor',   icon: '🛡', nameAr: 'الدرع (+1)',      nameEn: 'Armor (+1)' },
    { k: 'damage',  icon: '⚔', nameAr: 'الضرر (+8%)',     nameEn: 'Damage (+8%)' },
    { k: 'energy',  icon: '★', nameAr: 'الطاقة (+20)',    nameEn: 'Energy (+20)' },
    { k: 'crit',    icon: '✦', nameAr: 'الحرجة (+3%)',    nameEn: 'Crit Chance (+3%)' }
  ];

  function openWorkshop() {
    const body = $('sk-wk-body');
    body.innerHTML = '<p class="sk-hint">' + tr('ترقيات دائمة بعملات — تنطبق على كل الجولات', 'Permanent coin upgrades — apply to every run') + '</p>';
    WORKSHOP_KEYS.forEach(function (u) {
      const lv = Save.data.permanentUpgrades[u.k] || 0;
      const cost = 50 + lv * 60;
      const row = document.createElement('div');
      row.className = 'sk-quest-row';
      row.innerHTML = '<span class="sk-quest-ico">' + u.icon + '</span>' +
        '<div class="sk-quest-info"><b>' + esc(tr(u.nameAr, u.nameEn)) + ' <small>Lv.' + lv + '/10</small></b></div>' +
        '<span class="sk-quest-reward"></span>';
      const btn = document.createElement('button');
      btn.className = 'sk-btn-sm';
      if (lv >= 10) {
        btn.textContent = tr('الأقصى', 'MAX');
        btn.disabled = true;
      } else {
        btn.textContent = tr('ترقية', 'Upgrade') + ' ' + cost + '◈';
        btn.disabled = Save.data.totalCoins < cost;
        btn.addEventListener('click', function () {
          const cur = Save.data.permanentUpgrades[u.k] || 0;
          if (cur >= 10) return;
          if (!Save.spendCoins(50 + cur * 60)) return;
          Save.data.permanentUpgrades[u.k] = cur + 1;
          Save.save();
          refreshCurrencies();
          toast(tr('تم الترقية!', 'Upgraded!'));
          openWorkshop();
        });
      }
      row.appendChild(btn);
      body.appendChild(row);
    });
    openModal('sk-modal-workshop');
  }

  /* ---------------- New Shop (المتجر الجديد) ---------------- */

  let shopTab = 'weapons';

  function setShopTab(tab) {
    shopTab = tab;
    document.querySelectorAll('#sk-modal-shop .sk-shop-tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('#sk-modal-shop .sk-shop-pane').forEach(function (p) {
      p.classList.toggle('active', p.id === 'sk-shop-' + tab);
    });
    if (tab === 'weapons') renderShopWeapons();
    else if (tab === 'skins') renderShopSkins();
    else if (tab === 'heroes') renderShopHeroes();
    else if (tab === 'daily') renderShopDaily();
    else if (tab === 'deals') renderShopDeals();
  }

  function openShop(tab) {
    ensureQuests();
    refreshCurrencies();
    openModal('sk-modal-shop');
    setShopTab(tab || 'weapons');
  }

  /* --- Weapons tab --- */
  function weaponPriceText(w) {
    const p = Data.WEAPON_PRICES[w.rarity];
    if (!p) return '';
    return p.coins ? p.coins + ' ◈' : p.gems + ' ◆';
  }

  function renderShopWeapons() {
    const owned = Save.data.unlockedWeapons;
    const lo = Save.data.loadout;
    const pane = $('sk-shop-weapons');
    if (!pane) return;
    pane.innerHTML = '<p id="sk-shop-loadout" class="sk-hint"></p><div class="sk-item-grid"></div>';
    const grid = pane.querySelector('.sk-item-grid');
    grid.innerHTML = Data.WEAPONS.map(function (w) {
      const rar = Data.RARITIES[w.rarity];
      const has = owned.indexOf(w.id) >= 0;
      const catIcon = w.category === 'melee' ? '🗡' : w.category === 'magic' ? '✨' : '🔫';
      const statLine = 'DMG ' + w.damage + ' · ' + (w.rate ? (Math.round((1 / w.rate) * 10) / 10) + '/s' : '') + (w.energy ? ' · ' + w.energy + '⚡' : '');
      let actions;
      if (!has) {
        actions = '<button class="sk-btn-sm" data-buyw="' + w.id + '">' + weaponPriceText(w) + '</button>';
      } else {
        const eq0 = lo.slot0 === w.id, eq1 = lo.slot1 === w.id;
        actions =
          '<button class="sk-btn-sm' + (eq0 ? ' equipped' : '') + '" data-eqw="0-' + w.id + '">' + tr('سلاح 1', 'Slot 1') + '</button>' +
          '<button class="sk-btn-sm' + (eq1 ? ' equipped' : '') + '" data-eqw="1-' + w.id + '">' + tr('سلاح 2', 'Slot 2') + '</button>';
      }
      return '<div class="sk-item-card" style="border-color:' + rar.color + '">' +
        '<canvas width="44" height="30" data-wicon="' + w.id + '"></canvas>' +
        '<div class="sk-item-info"><b style="color:' + rar.color + '">' + esc(tr(w.nameAr, w.name)) + '</b>' +
        '<small>' + catIcon + ' ' + esc(rar[isAr() ? 'nameAr' : 'name']) + ' · ' + statLine + '</small></div>' +
        '<div class="sk-item-actions">' + actions + '</div></div>';
    }).join('');

    grid.querySelectorAll('canvas[data-wicon]').forEach(function (c) { drawWeaponIcon(c, c.getAttribute('data-wicon')); });
    grid.querySelectorAll('[data-buyw]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const w = Data.getWeapon(btn.getAttribute('data-buyw'));
        const p = Data.WEAPON_PRICES[w.rarity];
        const ok = p.coins ? Save.spendCoins(p.coins) : Save.spendGems(p.gems);
        if (!ok) { toast(tr('الرصيد غير كافٍ', 'Not enough balance')); return; }
        Save.unlockWeapon(w.id);
        toast(tr('تم شراء ', 'Purchased ') + tr(w.nameAr, w.name));
        refreshCurrencies();
        renderShopWeapons();
      });
    });
    grid.querySelectorAll('[data-eqw]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const parts = btn.getAttribute('data-eqw').split('-');
        const slot = Number(parts[0]);
        const wid = parts.slice(1).join('-');
        const lo2 = Save.data.loadout;
        const cur = slot === 0 ? lo2.slot0 : lo2.slot1;
        Save.setLoadoutSlot(slot, cur === wid ? null : wid); // toggle
        renderShopWeapons();
      });
    });
    const note = $('sk-shop-loadout');
    if (note) {
      const w0 = Data.getWeapon(lo.slot0 || Data.getHero(Save.data.selectedHero).startWeapon);
      const w1 = Data.getWeapon(lo.slot1 || Data.getHero(Save.data.selectedHero).secondWeapon);
      note.textContent = tr('التجهيز الحالي: ', 'Current loadout: ') + tr(w0.nameAr, w0.name) + ' + ' + tr(w1.nameAr, w1.name);
    }

    // Fusion block (دمج سلاحين)
    const fusePane = $('sk-shop-fuse');
    if (fusePane) {
      const ownedList = Save.data.unlockedWeapons.map(function (id) { return Data.getWeapon(id); });
      const opts = function (sel) {
        return ownedList.map(function (w) {
          return '<option value="' + w.id + '"' + (sel === w.id ? ' selected' : '') + '>' + esc(tr(w.nameAr, w.name)) + ' · ' + tr(Data.RARITIES[w.rarity].nameAr, Data.RARITIES[w.rarity].name) + '</option>';
        }).join('');
      };
      fusePane.innerHTML =
        '<h3 class="sk-shop-sub">' + tr('دمج سلاحين — نادر + نادر = ملحمي!', 'Fuse two weapons — same rarity → next tier!') + '</h3>' +
        '<div class="sk-fuse-row">' +
        '<select id="sk-fuse-a">' + opts(ownedList[0] && ownedList[0].id) + '</select>' +
        '<span class="sk-fuse-plus">+</span>' +
        '<select id="sk-fuse-b">' + opts(ownedList[1] && ownedList[1].id) + '</select>' +
        '<button id="sk-btn-fuse" class="sk-btn-sm">' + tr('دمج!', 'Fuse!') + '</button>' +
        '</div>';
      $('sk-btn-fuse').addEventListener('click', function () {
        const res = fuseWeapons($('sk-fuse-a').value, $('sk-fuse-b').value);
        if (!res.ok) {
          const why = { invalid: tr('اختر سلاحين مختلفين', 'Pick two different weapons'), 'not-owned': tr('غير مملوك', 'Not owned'), 'rarity-mismatch': tr('يجب أن تكون بنفس الندرة', 'Must be the same rarity'), equipped: tr('سلّح سلاحاً آخر أولاً', 'Unequip it first'), 'no-pool': tr('لا يوجد دمج متاح', 'No fusion available') };
          toast(why[res.why] || tr('فشل الدمج', 'Fusion failed'));
          return;
        }
        toast(tr('النتيجة: ', 'Result: ') + tr(res.resultAr, res.result) + '!');
        renderShopWeapons();
      });
    }
  }

  /* --- Skins tab --- */
  function renderCosmeticChips(container, list, kind, selectedId) {
    const el = $(container);
    if (!el) return;
    el.innerHTML = list.map(function (item) {
      const owned = Save.data.ownedCosmetics[kind] && Save.data.ownedCosmetics[kind].indexOf(item.id) >= 0;
      const sel = selectedId === item.id;
      const btn = !owned
        ? '<button class="sk-btn-sm" data-cos="' + kind + '-' + item.id + '">' + item.price + ' ◆</button>'
        : sel
          ? '<button class="sk-btn-sm equipped" data-cossel="' + kind + '-' + item.id + '">' + tr('مُجهّز', 'On') + '</button>'
          : '<button class="sk-btn-sm" data-cossel="' + kind + '-' + item.id + '">' + tr('تجهيز', 'Equip') + '</button>';
      const swatch = item.color ? '<i class="sk-cos-swatch" style="background:' + item.color + '"></i>' : '';
      const preview = kind === 'pets'
        ? '<canvas width="40" height="40" data-petskin="' + item.id + '"></canvas>'
        : swatch;
      return '<div class="sk-cos-chip' + (sel ? ' selected' : '') + '">' + preview +
        '<b>' + esc(tr(item.nameAr, item.name)) + '</b>' + btn + '</div>';
    }).join('');
    el.querySelectorAll('canvas[data-petskin]').forEach(function (c) {
      drawHeroPortrait(c, '__petskin__', null, c.getAttribute('data-petskin'));
    });
    el.querySelectorAll('[data-cos]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const parts = btn.getAttribute('data-cos').split('-');
        const item = list.find(function (x) { return x.id === parts[1]; });
        if (!item) return;
        if (!Save.unlockCosmetic(parts[0], item.id, item.price)) { toast(tr('الجواهر غير كافية', 'Not enough gems')); return; }
        toast(tr('تم الشراء!', 'Purchased!'));
        refreshCurrencies();
        renderShopSkins();
      });
    });
    el.querySelectorAll('[data-cossel]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const parts = btn.getAttribute('data-cossel').split('-');
        const cur = Save.data.selectedCosmetics[parts[0]];
        Save.selectCosmetic(parts[0], cur === parts[1] ? (parts[0] === 'frames' ? 'bronze' : null) : parts[1]);
        renderShopSkins();
      });
    });
  }

  function renderShopSkins() {
    const pane = $('sk-shop-skins');
    if (!pane) return;
    pane.innerHTML =
      '<h3 class="sk-shop-sub">' + tr('سكنات الأبطال', 'Hero skins') + '</h3>' +
      '<div class="sk-skin-grid"></div>' +
      '<h3 class="sk-shop-sub">' + tr('سكنات الأسلحة — تغيّر لون الرصاص والضربات', 'Weapon skins — recolor bullets & slashes') + '</h3>' +
      '<div id="sk-cos-weapons" class="sk-cos-row"></div>' +
      '<h3 class="sk-shop-sub">' + tr('سكنات المرافقين', 'Pet skins') + '</h3>' +
      '<div id="sk-cos-pets" class="sk-cos-row"></div>' +
      '<h3 class="sk-shop-sub">' + tr('أثر المشي', 'Walk trails') + '</h3>' +
      '<div id="sk-cos-trails" class="sk-cos-row"></div>' +
      '<h3 class="sk-shop-sub">' + tr('الإكسسوارات', 'Accessories') + '</h3>' +
      '<div id="sk-cos-accessories" class="sk-cos-row"></div>' +
      '<h3 class="sk-shop-sub">' + tr('إطارات الحساب', 'Account frames') + '</h3>' +
      '<div id="sk-cos-frames" class="sk-cos-row"></div>';
    const grid = pane.querySelector('.sk-skin-grid');
    grid.innerHTML = Data.SKINS.map(function (sk) {
      const key = sk.heroId + '_' + sk.id;
      const owned = Save.data.ownedSkins.indexOf(key) >= 0;
      const selected = Save.data.selectedSkin[sk.heroId] === sk.id;
      const hero = Data.getHero(sk.heroId);
      const btn = !owned
        ? '<button class="sk-btn-sm" data-buys="' + key + '">' + sk.price + ' ◆</button>'
        : selected
          ? '<button class="sk-btn-sm equipped" data-unsets="' + sk.heroId + '">' + tr('مُجهّز', 'Equipped') + '</button>'
          : '<button class="sk-btn-sm" data-sets="' + key + '">' + tr('تجهيز', 'Equip') + '</button>';
      return '<div class="sk-skin-card' + (selected ? ' selected' : '') + '">' +
        '<canvas width="56" height="56" data-skinicon="' + key + '"></canvas>' +
        '<b>' + esc(tr(sk.nameAr, sk.name)) + '</b>' +
        '<small>' + esc(tr(hero.nameAr, hero.name)) + '</small>' +
        btn + '</div>';
    }).join('');
    grid.querySelectorAll('canvas[data-skinicon]').forEach(function (c) {
      const parts = c.getAttribute('data-skinicon').split('_');
      drawHeroPortrait(c, parts[0], parts[1]);
    });
    grid.querySelectorAll('[data-buys]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const parts = btn.getAttribute('data-buys').split('_');
        const sk = Data.SKINS.find(function (x) { return x.heroId === parts[0] && x.id === parts[1]; });
        if (!sk) return;
        if (!Save.unlockSkin(sk.heroId, sk.id, sk.price)) { toast(tr('الجواهر غير كافية', 'Not enough gems')); return; }
        toast(tr('سكن جديد!', 'New skin!'));
        refreshCurrencies();
        renderShopSkins();
      });
    });
    grid.querySelectorAll('[data-sets]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const parts = btn.getAttribute('data-sets').split('_');
        Save.selectSkin(parts[0], parts[1]);
        renderShopSkins();
      });
    });
    grid.querySelectorAll('[data-unsets]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Save.selectSkin(btn.getAttribute('data-unsets'), null);
        renderShopSkins();
      });
    });
    const selC = Save.data.selectedCosmetics;
    renderCosmeticChips('sk-cos-weapons', Data.WEAPON_SKINS, 'weapons', selC.weaponSkin);
    renderCosmeticChips('sk-cos-pets', Data.PET_SKINS.filter(function (p) { return Save.data.pets.indexOf(p.basePet) >= 0; }), 'pets', selC.petSkin);
    renderCosmeticChips('sk-cos-trails', Data.TRAILS, 'trails', selC.trail);
    renderCosmeticChips('sk-cos-accessories', Data.ACCESSORIES, 'accessories', selC.accessory);
    renderCosmeticChips('sk-cos-frames', Data.FRAMES, 'frames', selC.frame);
  }

  /* --- Heroes tab --- */
  function renderShopHeroes() {
    const pane = $('sk-shop-heroes');
    if (!pane) return;
    pane.innerHTML = '<div class="sk-skin-grid"></div>';
    const grid = pane.querySelector('.sk-skin-grid');
    grid.innerHTML = Data.HEROES.map(function (h) {
      const owned = Save.data.characterUnlocks.indexOf(h.id) >= 0;
      const sel = Save.data.selectedHero === h.id;
      const lv = Save.heroLevel(h.id);
      const btn = sel
        ? '<button class="sk-btn-sm equipped" disabled>' + tr('مُختار', 'Selected') + '</button>'
        : owned
          ? '<button class="sk-btn-sm" data-selh="' + h.id + '">' + tr('اختيار', 'Select') + '</button>'
          : '<button class="sk-btn-sm" data-buyh="' + h.id + '">' + h.unlockCost + ' ◈</button>' +
            '<button class="sk-btn-sm" data-trialh="' + h.id + '">' + tr('تجربة', 'Trial') + '</button>';
      return '<div class="sk-skin-card' + (sel ? ' selected' : '') + '">' +
        '<canvas width="56" height="56" data-heroface="' + h.id + '"></canvas>' +
        '<b>' + esc(tr(h.nameAr, h.name)) + '</b>' +
        '<small>❤' + h.hp + ' 🛡' + h.armor + ' ★' + h.energy + '</small>' +
        '<small class="sk-skill-line">' + esc(tr(h.skillNameAr, h.skillName)) + '</small>' +
        '<small>Lv.' + lv + '</small>' +
        btn +
        (owned ? '<button class="sk-btn-sm" data-skills="' + h.id + '">' + tr('شجرة المهارات', 'Skill Tree') + '</button>' : '') +
        '</div>';
    }).join('');
    grid.querySelectorAll('canvas[data-heroface]').forEach(function (c) { drawHeroPortrait(c, c.getAttribute('data-heroface'), Save.data.selectedSkin[c.getAttribute('data-heroface')]); });
    grid.querySelectorAll('[data-selh]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Save.data.selectedHero = btn.getAttribute('data-selh');
        Save.save();
        if (DL.SKGameAPI && DL.SKGameAPI.onHeroChanged) DL.SKGameAPI.onHeroChanged();
        renderShopHeroes();
      });
    });
    grid.querySelectorAll('[data-buyh]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const h = Data.getHero(btn.getAttribute('data-buyh'));
        if (!Save.unlockHero(h.id, h.unlockCost)) { toast(tr('العملات غير كافية', 'Not enough coins')); return; }
        Save.data.selectedHero = h.id;
        Save.save();
        if (DL.SKGameAPI && DL.SKGameAPI.onHeroChanged) DL.SKGameAPI.onHeroChanged();
        refreshCurrencies();
        renderShopHeroes();
      });
    });
    grid.querySelectorAll('[data-trialh]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const heroId = btn.getAttribute('data-trialh');
        closeModal('sk-modal-shop');
        if (DL.SKGameAPI && DL.SKGameAPI.startTrial) DL.SKGameAPI.startTrial(heroId);
      });
    });
    grid.querySelectorAll('[data-skills]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openSkillTree(btn.getAttribute('data-skills'));
      });
    });
  }

  /* --- Daily tab (التسجيل اليومي + الصندوق المجاني) --- */
  function renderShopDaily() {
    if (!Daily) return;
    const track = $('sk-shop-daily-track');
    const info = Daily.streakInfo();
    const todayIdx = info.claimedToday ? ((info.day - 1 + 7) % 7) : (info.day - 1);
    track.innerHTML = Daily.REWARDS.map(function (r, i) {
      const isToday = i === todayIdx;
      const past = i < todayIdx || info.claimedToday;
      return '<div class="sk-day-cell' + (isToday ? ' today' : '') + (past ? ' past' : '') + '">' +
        '<small>' + tr('يوم', 'Day') + ' ' + r.day + '</small>' +
        '<b>' + (r.currency === 'gems' ? r.amount + ' ◆' : r.amount + ' ◈') + '</b></div>';
    }).join('');

    const claimBtn = $('sk-btn-claim-daily');
    const claimNote = $('sk-shop-daily-note');
    claimBtn.disabled = info.claimedToday;
    claimBtn.textContent = info.claimedToday
      ? tr('استلمت مكافأة اليوم ✓', "Today's reward claimed ✓")
      : tr('استلم مكافأة اليوم', 'Claim daily reward');
    claimNote.textContent = info.broken
      ? tr('انقطعت السلسلة — تبدأ من جديد!', 'Streak broken — starting over!')
      : tr('سلسلة متواصلة: ', 'Current streak: ') + (info.streak || 0);

    const box = Daily.boxInfo();
    const boxBtn = $('sk-btn-open-freebox');
    const boxCd = $('sk-shop-freebox-cd');
    if (box.available) {
      boxBtn.disabled = false;
      boxBtn.textContent = tr('افتح الصندوق المجاني', 'Open free chest');
      boxCd.textContent = tr('الصندوق جاهز!', 'Chest ready!');
    } else {
      boxBtn.disabled = true;
      const left = box.msLeft;
      const h = Math.floor(left / 3600000);
      const m = Math.floor((left % 3600000) / 60000);
      const s = Math.floor((left % 60000) / 1000);
      boxCd.textContent = tr('الصندوق القادم بعد ', 'Next chest in ') + h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
      boxBtn.textContent = tr('الصندوق المجاني', 'Free chest');
    }
  }

  /* ---------------- Training tutorial (التدريب + زر التخطي) ---------------- */

  const TUTORIAL_STEPS = [
    { id: 'move',  event: 'input-move',  icon: '🕹', textAr: 'حرّك البطل بعصا التحكم أو بأزرار WASD', textEn: 'Move with the joystick or WASD' },
    { id: 'fire',  event: 'input-fire',  icon: '●', textAr: 'اضغط زر الهجوم للإطلاق — التصويب تلقائي', textEn: 'Press attack to shoot — auto-aim helps' },
    { id: 'skill', event: 'input-skill', icon: '★', textAr: 'جرّب مهارتك الخاصة', textEn: 'Try your hero skill' },
    { id: 'swap',  event: 'input-swap',  icon: '⇄', textAr: 'بدّل بين سلاحيك بزر Q', textEn: 'Swap weapons with Q' },
    { id: 'door',  event: 'roomEnter',   icon: '🚪', textAr: 'اتجه للباب المفتوح للانتقال للغرفة التالية', textEn: 'Walk to an open door to move on' }
  ];

  let tutorialActive = false;
  let tutorialStep = 0;
  let tutorialPrevInput = null;

  function startTutorial(force) {
    if (!Save) return;
    if (Save.data.tutorialDone && !force) return;
    tutorialActive = true;
    tutorialStep = 0;
    renderTutorial();
    openModal('sk-tutorial');
  }

  function renderTutorial() {
    const body = $('sk-tutorial-body');
    if (!body) return;
    const step = TUTORIAL_STEPS[tutorialStep];
    if (!step) return;
    body.innerHTML =
      '<div class="sk-tut-steps">' + TUTORIAL_STEPS.map(function (s, i) {
        return '<i class="' + (i < tutorialStep ? 'done' : i === tutorialStep ? 'now' : '') + '"></i>';
      }).join('') + '</div>' +
      '<span class="sk-tut-ico">' + step.icon + '</span>' +
      '<b>' + esc(tr(step.textAr, step.textEn)) + '</b>';
  }

  function advanceTutorial() {
    tutorialStep++;
    if (tutorialStep >= TUTORIAL_STEPS.length) {
      endTutorial(true);
      return;
    }
    renderTutorial();
  }

  function endTutorial(completed) {
    if (!tutorialActive) return;
    tutorialActive = false;
    closeModal('sk-tutorial');
    if (Save) Save.markTutorialDone();
    if (completed) toast(tr('اكتمل التدريب — حظاً موفقاً!', 'Training complete — good luck!'));
  }

  function skipTutorial() {
    endTutorial(false);
    toast(tr('تم تخطي التدريب', 'Training skipped'));
  }

  function tickTutorial(input) {
    if (!tutorialActive || !input) return;
    const step = TUTORIAL_STEPS[tutorialStep];
    if (!step) return;
    const prev = tutorialPrevInput || {};
    let done = false;
    if (step.id === 'move') done = Math.abs(input.moveX) + Math.abs(input.moveY) > 0.3;
    else if (step.id === 'fire') done = !!input.fire;
    else if (step.id === 'skill') done = !!input.skill && !prev.skill;
    else if (step.id === 'swap') done = !!input.swap && !prev.swap;
    else if (step.id === 'door') done = false; // advanced via bus event
    if (done) advanceTutorial();
    tutorialPrevInput = { skill: !!input.skill, swap: !!input.swap };
  }

  function tutorialBusEvent(name) {
    if (!tutorialActive) return;
    const step = TUTORIAL_STEPS[tutorialStep];
    if (step && step.event === name) advanceTutorial();
  }

  /* ---------------- boot ---------------- */

  function bindStaticButtons() {
    const on = function (id, fn) { const el = $(id); if (el) el.addEventListener('click', fn); };

    // Shop tabs
    document.querySelectorAll('#sk-modal-shop .sk-shop-tab').forEach(function (b) {
      b.addEventListener('click', function () { setShopTab(b.getAttribute('data-tab')); });
    });
    on('sk-btn-shop-close', function () { closeModal('sk-modal-shop'); });
    on('sk-btn-claim-daily', function () {
      const res = Daily.claim();
      if (res && res.ok) {
        toast(tr('مكافأة اليوم: ', "Today's reward: ") + (res.reward.currency === 'gems' ? res.reward.amount + ' ◆' : res.reward.amount + ' ◈'));
        refreshCurrencies();
        renderShopDaily();
      }
    });
    on('sk-btn-open-freebox', function () {
      if (!Daily.boxAvailable()) return;
      const res = Daily.openBox();
      if (res && res.ok) {
        toast(tr('الصندوق: ', 'Chest: ') + '+' + res.coins + ' ◈' + (res.gems ? ' +' + res.gems + ' ◆' : ''));
        refreshCurrencies();
        renderShopDaily();
      }
    });

    on('sk-btn-quests-close', function () { closeModal('sk-modal-quests'); });
    on('sk-btn-ach-close', function () { closeModal('sk-modal-achievements'); });
    on('sk-btn-wk-close', function () { closeModal('sk-modal-workshop'); });
    on('sk-btn-skills-close', function () { closeModal('sk-modal-skills'); });
    on('sk-btn-modes-close', function () { closeModal('sk-modal-modes'); });
    on('sk-btn-enc-close', function () { closeModal('sk-modal-enc'); });
    on('sk-btn-stats-close', function () { closeModal('sk-modal-stats'); });
    on('sk-btn-community-close', function () { closeModal('sk-modal-community'); });
    on('sk-btn-profile-close', function () { closeModal('sk-modal-profile'); });
    on('sk-btn-name-cancel', function () { closeModal('sk-modal-name'); });
    on('sk-btn-friends-close', function () { closeModal('sk-modal-friends'); });
    on('sk-btn-map-close', function () { closeModal('sk-modal-map'); });
    on('sk-btn-tutorial-skip', skipTutorial);
  }

  /* ---------------- Updates modal (زر التحديثات — ملاحظات + تنزيل بشريط تقدم) ---------------- */
  let updTimer = null;
  function updatesStatusText(U) {
    const st = U.state.status;
    if (st === 'connecting') return tr('جاري الاتصال…', 'Connecting…');
    if (st === 'downloading') {
      if (U.state.statusText === 'paused') return tr('التنزيل متوقف مؤقتاً — بانتظار الشبكة…', 'Download paused — waiting for network…');
      return tr('جاري التنزيل…', 'Downloading…');
    }
    if (st === 'installing') {
      return U.state.downloadProgress >= 100
        ? tr('تم التنزيل — جاري التحضير للتثبيت…', 'Downloaded — preparing install…')
        : tr('جاري التثبيت…', 'Installing…');
    }
    if (st === 'done') return tr('تم التحديث ✓', 'Update complete ✓');
    if (st === 'error') return tr('فشل التنزيل — تحقق من الاتصال ثم أعد المحاولة.', 'Download failed — check your connection and retry.');
    if (st === 'uptodate') return tr('أنت تستخدم أحدث إصدار.', 'You are on the latest version.');
    return '';
  }

  function renderUpdatesModal() {
    const U = root.DL && root.DL.Updates;
    if (!U) return;
    const s = U.state;
    const cur = $('sk-upd-cur'), latest = $('sk-upd-latest');
    if (cur) cur.textContent = 'v' + s.currentVersion;
    if (latest) latest.textContent = s.latestVersion ? 'v' + s.latestVersion : '…';

    const prog = $('sk-upd-progress');
    if (prog) {
      const busy = s.isDownloading || s.status === 'installing';
      prog.classList.toggle('hidden', !busy && s.status !== 'done');
      const fill = $('sk-upd-fill');
      if (fill) fill.style.width = Math.max(0, Math.min(100, s.downloadProgress)) + '%';
      const pct = $('sk-upd-pct');
      if (pct) pct.textContent = Math.round(s.downloadProgress) + '%';
      const mb = $('sk-upd-mb');
      if (mb) mb.textContent = s.totalMb > 0 ? (s.doneMb.toFixed(1) + ' / ' + s.totalMb.toFixed(1) + ' MB') : (s.doneMb.toFixed(1) + ' MB');
    }
    const stEl = $('sk-upd-status');
    if (stEl) stEl.textContent = updatesStatusText(U);

    const notes = $('sk-upd-notes');
    if (notes) {
      if (!s.patchNotes.length) {
        notes.innerHTML = '<li>' + esc(tr('تحسينات عامة وإصلاحات.', 'General improvements and fixes.')) + '</li>';
      } else {
        notes.innerHTML = s.patchNotes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
      }
    }

    const btn = $('sk-btn-upd-action');
    if (btn) {
      btn.classList.remove('sk-upd-ok');
      if (s.isDownloading) {
        btn.disabled = true;
        btn.textContent = tr('جاري التنزيل…', 'Downloading…');
      } else if (s.status === 'installing' && s.downloadProgress >= 100) {
        btn.disabled = false;
        btn.textContent = tr('تثبيت وإعادة تشغيل', 'Apply & Restart');
      } else if (s.status === 'installing') {
        btn.disabled = true;
        btn.textContent = tr('جاري التثبيت…', 'Installing…');
      } else if (s.hasUpdate) {
        btn.disabled = false;
        btn.textContent = tr('تنزيل التحديث', 'Download Update');
      } else {
        btn.disabled = true;
        btn.classList.add('sk-upd-ok');
        btn.textContent = tr('محدّث ✓', 'Up to Date');
      }
    }
  }

  function openUpdates() {
    const U = root.DL && root.DL.Updates;
    if (!U) return;
    openModal('sk-modal-updates');
    U.check(function () { renderUpdatesModal(); });
    renderUpdatesModal();
    if (updTimer) clearInterval(updTimer);
    updTimer = setInterval(renderUpdatesModal, 400);
  }

  function bindUpdatesModal() {
    const on = function (id, fn) { const el = $(id); if (el) el.addEventListener('click', fn); };
    on('sk-btn-upd-close', function () {
      closeModal('sk-modal-updates');
      if (updTimer) { clearInterval(updTimer); updTimer = null; }
    });
    on('sk-btn-upd-action', function () {
      const U = root.DL && root.DL.Updates;
      if (!U) return;
      const s = U.state;
      if (s.status === 'installing' && s.downloadProgress >= 100) U.applyUpdate();
      else U.download();
      renderUpdatesModal();
    });
  }

  /* ---------------- exported API ---------------- */

  const SKUI = {
    openShop: openShop,
    openQuests: openQuests,
    openAchievements: openAchievements,
    openWorkshop: openWorkshop,
    openSkillTree: openSkillTree,
    openModes: openModes,
    renderShopDeals: renderShopDeals,
    openChestById: openChestById,
    openEncyclopedia: openEncyclopedia,
    openStats: openStats,
    openCommunity: openCommunity,
    openProfile: openProfile,
    openNameModal: openNameModal,
    openFriends: openFriends,
    openUpdates: openUpdates,
    bindUpdatesModal: bindUpdatesModal,
    renderUpdatesModal: renderUpdatesModal,
    HOME_UPGRADES: HOME_UPGRADES,
    watchAd: watchAd,
    grantLastDouble: grantLastDouble,
    hashSeed: hashStr2,
    MODES: MODES,
    ensureQuests: ensureQuests,
    progress: questProgress,
    claimQuest: claimQuest,
    claimAchievement: claimAchievement,
    fuseWeapons: fuseWeapons,
    tutorialBusEvent: tutorialBusEvent,
    refreshCurrencies: refreshCurrencies,
    toast: toast,
    startTutorial: startTutorial,
    skipTutorial: skipTutorial,
    tick: tickTutorial,
    bind: bindStaticButtons,
    drawHeroPortrait: drawHeroPortrait,
    QUEST_POOL: QUEST_POOL,
    ACHIEVEMENTS: ACHIEVEMENTS
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = { SKUI };
  } else {
    root.DL = root.DL || {};
    root.DL.SKUI = SKUI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
