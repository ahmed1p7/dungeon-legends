/*
 * Dungeon Legends — Soul Knight Full Game Controller
 * Connects Main Menu, 2D Hub, Seeded Dungeon Engine, Pixel Renderer,
 * Procedural Web Audio, AR/EN Localization, Buff Picker, NPC Modals,
 * Touch + Keyboard/Mouse Input, Victory Confetti, and Minecraft-style LAN Co-op.
 */
(function () {
  'use strict';

  const DL = window.DL;
  if (!DL || !DL.SKData || !DL.createSKEngine) return;

  const Data = DL.SKData;
  const Save = DL.SKSave;
  const Audio = DL.Audio;
  const Input = new DL.InputManager();
  const Art = DL.SKArt;
  const SKUI = DL.SKUI;
  const SKPeer = DL.SKPeer;
  const RendererMod = DL;
  // Bridge used by SKUI (hero change inside the shop refreshes hub/menu art)
  DL.SKGameAPI = {
    engine: null, // set by ensureEngine
    startMode: startMode,
    refreshHub: function () {
      if (engine && engine.state.scene === 'hub') {
        engine.enterHub(Save.data.selectedHero, Save.data.permanentUpgrades, Save.data.selectedPet, Save.data.selectedSkin[Save.data.selectedHero] || null);
      }
    },
    onHeroChanged: function () {
      applyI18n();
      if (engine && engine.state.scene === 'hub') {
        engine.enterHub(Save.data.selectedHero, Save.data.permanentUpgrades, Save.data.selectedPet, Save.data.selectedSkin[Save.data.selectedHero] || null);
      }
    }
  };

  const $ = (id) => document.getElementById(id);

  const I18N = {
    en: {
      play: 'ENTER HUB', quick: 'QUICK RUN', lan: 'LAN CO-OP (Wi-Fi)',
      settings: 'SETTINGS', shop: 'SHOP / DAILY', credits: 'CREDITS',
      resume: 'RESUME', hub: 'RETURN TO HUB', menu: 'MAIN MENU',
      retry: 'RETRY', ngplus: 'NEW GAME+', paused: 'PAUSED',
      victory: 'VICTORY!', gameover: 'GAME OVER', pickBuff: 'CHOOSE 1 BUFF',
      lanTitle: 'Wi-Fi LAN Worlds', lanSub: 'Players on the same Wi-Fi appear automatically below.',
      lanEmpty: 'Scanning local Wi-Fi for open rooms…', createRoom: 'Host Room', joinCode: 'Join Code',
      music: 'Music', sfx: 'Sound Effects', vibration: 'Vibration', shake: 'Screen Shake',
      autoAim: 'Auto-Aim', langLabel: 'Language / اللغة', close: 'CLOSE',
      kills: 'Kills', coins: 'Coins', time: 'Time', bosses: 'Bosses',
      enterDungeon: 'ENTER DUNGEON', locked: 'Unlock', owned: 'Owned', equip: 'Equip', equipped: 'Equipped',
      buy: 'Upgrade', maxLv: 'MAX', fortuneRoll: 'Roll Random Buff (30 ◈)',
      heroSelect: 'Select Hero (8)', noEnergy: 'No Energy',
      lanNeedsServer: 'LAN requires running the local server',
      shopTitle: 'SHOP / DAILY', tabWeapons: 'Weapons', tabSkins: 'Skins', tabHeroes: 'Heroes', tabDaily: 'Daily',
      dailyStreak: 'Daily Streak — 7 days', freeBox: 'Free Chest — every 4 hours',
      claimDaily: 'Claim daily reward', openBox: 'Open free chest',
      quests: 'Daily Quests', achievements: 'Achievements', workshop: 'Workshop — Permanent Upgrades',
      skipTraining: 'Skip Training ⏭',
      aimMode: 'Aiming', aimAuto: 'Auto', aimSemi: 'Semi (stick)', aimManual: 'Manual',
      trialActive: 'Free trial — one stage only!', trialEnded: 'Trial over — unlock the hero to keep playing!',
      duelReady: 'Duel server available!', modesTitle: 'Game Modes', waveLbl: 'Wave', leaderboardTile: 'RANKING', playerName: 'Hero',
      skillTree: 'Skill Tree', heroLv: 'Level', buyNode: 'Upgrade', skillSecond: 'Passive skill',
      navWeapons: 'Weapons', navSkins: 'Skins', navHeroes: 'Heroes', navQuests: 'Quests',
      navAch: 'Achievements', navWorkshop: 'Workshop', navDaily: 'Daily',
      battery: 'Battery Saver (30fps)', colorblind: 'Colorblind Assist', resumeRun: 'RESUME RUN', layoutEdit: 'Button Layout', layoutDone: 'Save & Close', layoutHint: 'Drag buttons to move them. The scale slider resizes them live.',
      delAcc: 'Delete Account', account: 'Account',
      delAccNote: 'Wipes ALL player data from this device (and the server if connected) after double confirmation.',
      delAcc1: 'This permanently deletes ALL player data. Are you sure?',
      delAcc2: 'Final confirm: press OK to wipe. No undo!', resumed: 'Run resumed!',
      comboLbl: 'COMBO',
      nameTitle: 'What is your hero name?', profileTitle: 'Profile', friendsTitle: 'Play with Friends', mapTitle: 'Dungeon Map',
      navProfile: 'Profile', navFriends: 'Friends', peerRun: 'Co-op run — good luck everyone!',
      navModes: 'Modes', navEnc: 'Encyclopedia', navStats: 'Stats',
      more: 'More', heroHint: 'Tap to pick your hero', portalSign: 'PORTAL',
      updates: 'Updates', updatesTitle: 'Updates',
      hostLost: '\u26a0 Host disconnected \u2014 your coins are saved!', peerLost: 'Disconnected: ',
      theHost: 'the host', aPlayer: 'a player', revivedByFriend: 'Your friend revived you!'
    },
    ar: {
      play: 'دخول اللوبي / ENTER HUB', quick: 'جولة سريعة', lan: 'لعب جماعي Wi-Fi',
      settings: 'الإعدادات', shop: 'المتجر / اليومي', credits: 'الحقوق',
      resume: 'استكمال', hub: 'العودة للوبي', menu: 'القائمة الرئيسية',
      retry: 'إعادة المحاولة', ngplus: 'لعبة جديدة+', paused: 'إيقاف مؤقت',
      victory: 'انتصار!', gameover: 'انتهت اللعبة', pickBuff: 'اختر قدرة واحدة',
      lanTitle: 'غرف الشبكة المحلية (Wi-Fi)', lanSub: 'تظهر غرف اللاعبين المتصلين على نفس الواي فاي تلقائياً.',
      lanEmpty: 'جارٍ البحث عن غرف مفتوحة على الشبكة المحلية…', createRoom: 'استضافة غرفة', joinCode: 'انضمام برمز',
      music: 'الموسيقى', sfx: 'المؤثرات الصوتية', vibration: 'الاهتزاز', shake: 'اهتزاز الشاشة',
      autoAim: 'تصويب تلقائي', langLabel: 'اللغة / Language', close: 'إغلاق',
      kills: 'القتلى', coins: 'العملات', time: 'الوقت', bosses: 'الزعماء',
      enterDungeon: 'دخول الدنجن', locked: 'فتح', owned: 'مملوك', equip: 'تجهيز', equipped: 'مجهّز',
      buy: 'ترقية', maxLv: 'أقصى مستوى', fortuneRoll: 'سحب قدرة عشوائية (30 ◈)',
      heroSelect: 'اختر بطلك (8 أبطال)', noEnergy: 'لا توجد طاقة',
      lanNeedsServer: 'اللعب الجماعي يتطلب تشغيل الخادم المحلي',
      shopTitle: 'المتجر / اليومي', tabWeapons: 'الأسلحة', tabSkins: 'السكنات', tabHeroes: 'الأبطال', tabDaily: 'اليومي',
      dailyStreak: 'التسجيل اليومي — سلسلة 7 أيام', freeBox: 'الصندوق المجاني — كل 4 ساعات',
      claimDaily: 'استلم مكافأة اليوم', openBox: 'افتح الصندوق المجاني',
      quests: 'المهام اليومية', achievements: 'الإنجازات', workshop: 'الورشة — ترقيات دائمة',
      skipTraining: 'تخطي التدريب ⏭',
      aimMode: 'التصويب', aimAuto: 'تلقائي', aimSemi: 'نصف تلقائي', aimManual: 'يدوي',
      trialActive: 'تجربة مجانية — مرحلة واحدة فقط!', trialEnded: 'انتهت التجربة — أزلق البطل للاستمرار!',
      duelReady: 'خادم المبارزة متاح!', modesTitle: 'الأوضاع', waveLbl: 'الموجة', leaderboardTile: 'الترتيب', playerName: 'البطل',
      skillTree: 'شجرة المهارات', heroLv: 'المستوى', buyNode: 'ترقية', skillSecond: 'مهارة سلبية',
      navWeapons: 'الأسلحة', navSkins: 'السكنات', navHeroes: 'الأبطال', navQuests: 'المهام',
      navAch: 'الإنجازات', navWorkshop: 'الورشة', navDaily: 'اليومي',
      battery: 'توفير البطارية (30fps)', colorblind: 'وضع عمى الألوان', resumeRun: 'استئناف الجولة', layoutEdit: 'تخصيص الأزرار', layoutDone: 'تم — حفظ', layoutHint: 'اسحب الأزرار لتحريكها. شريط الحجم يغيّر مقاسها فوراً.',
      delAcc: 'حذف الحساب', account: 'الحساب',
      delAccNote: 'يمسح كل بيانات اللاعب من هذا الجهاز (ومن السيرفر إن وُجد) بعد تأكيد مزدوج.',
      delAcc1: 'سيؤدي هذا إلى مسح كل بيانات اللاعب نهائياً. هل أنت متأكد؟',
      delAcc2: 'تأكيد أخير: اضغط موافقاً للمسح النهائي. لا يمكن التراجع!', resumed: 'تم استئناف الجولة!',
      comboLbl: 'متتالية',
      nameTitle: 'ما اسم بطلك؟', profileTitle: 'البروفيل', friendsTitle: 'اللعب مع الأصدقاء', mapTitle: 'خريطة الدانجن',
      navProfile: 'البروفيل', navFriends: 'الأصدقاء',
      navModes: 'الأوضاع', navEnc: 'الموسوعة', navStats: 'الإحصائيات',
      more: 'المزيد', heroHint: 'اضغط لاختيار البطل', portalSign: 'البوابة',
      updates: 'التحديثات', updatesTitle: 'التحديثات', peerRun: 'جولة تعاونية — حظاً موفقاً للجميع!',
      hostLost: '⚠ انقطع المضيف — تم حفظ عملاتك!', peerLost: 'انقطع اتصال: ',
      theHost: 'المضيف', aPlayer: 'لاعب', revivedByFriend: 'أعادك صديقك إلى المعركة!'
    }
  };

  function tr(key) {
    const lang = Save.data.settings.lang || 'ar';
    return (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
  }

  let engine = null;
  let canvas = null;
  let ctx = null;
  let miniCanvas = null;
  let miniCtx = null;
  let menuBgCanvas = null;
  let menuHeroCanvas = null;
  let rafId = null;
  let lastTs = 0;
  let acc = 0;
  let layout = { ox: 0, oy: 0, scale: 1, boss: null };
  let activeBonusBuff = null;
  let lanTimer = null;
  let confettiParticles = [];

  function syncAudioSettings() {
    if (!Audio) return;
    Audio.setMusicEnabled(!!Save.data.settings.music);
    Audio.setSfxEnabled(!!Save.data.settings.sfx);
  }

  function applyI18n() {
    const lang = Save.data.settings.lang || 'ar';
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = tr(el.getAttribute('data-i18n'));
    });
    const mc = $('sk-menu-coins');
    const mg = $('sk-menu-gems');
    if (mc) mc.textContent = Save.data.totalCoins;
    if (mg) mg.textContent = Save.data.totalGems;
    const h = Data.getHero(Save.data.selectedHero);
    const hn = $('sk-menu-hero-name');
    if (hn) hn.textContent = lang === 'ar' ? h.nameAr : h.name;
    const ht = $('sk-menu-hero-skill');
    if (ht) {
      let titleText = (lang === 'ar' ? h.skillNameAr : h.skillName);
      if (Save.data.selectedTitle && SKUI && SKUI.ACHIEVEMENTS) {
        const ach = SKUI.ACHIEVEMENTS.find(function (a) { return a.id === Save.data.selectedTitle; });
        if (ach) titleText = '🏅 ' + (lang === 'ar' ? ach.nameAr : ach.nameEn);
      }
      ht.textContent = titleText;
      const stats = $('sk-menu-hero-stats');
      if (stats) {
        const lv = Save.heroLevel ? Save.heroLevel(h.id) : 1;
        const bars = [['❤', h.hp, 9], ['🛡', h.armor, 8], ['⚡', h.speed, 4.2], ['✦', h.crit, 0.3]];
        stats.innerHTML = bars.map(function (b) {
          const k = Math.max(0.08, Math.min(1, b[1] / b[2]));
          return '<span class="sk-stat" title="' + b[0] + '"><i>' + b[0] + '</i><em><b style="width:' + Math.round(k * 100) + '%"></b></em></span>';
        }).join('') + '<span class="sk-lv">Lv.' + lv + '</span>';
      }
      const card = $('sk-btn-heroes');
      if (card) {
        const owned = (Save.data.characterUnlocks || []);
        const list = Data.HEROES.filter(function (x) { return x.unlockCost === 0 || owned.indexOf(x.id) >= 0; });
        const idx = list.findIndex(function (x) { return x.id === h.id; });
        const prev = $('sk-hero-prev'), next = $('sk-hero-next');
        if (prev) prev.style.visibility = list.length > 1 ? 'visible' : 'hidden';
        if (next) next.style.visibility = list.length > 1 ? 'visible' : 'hidden';
        card.classList.toggle('locked-card', idx < 0);
      }
    }
  }

  function showSKScreen(id) {
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.remove('active'); });
    const el = $(id);
    if (el) el.classList.add('active');
  }

  function openModal(id) {
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    const el = $(id);
    if (el) el.classList.add('hidden');
  }

  function formatTime(sec) {
    const s = Math.floor(sec || 0);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  /* ---------------- Main Menu: live 2.5D pixel-art lobby (Soul Knight style) ----------------
     Canvas-painted room (stone floor + rug, thick back wall, animated fireplace, weapon rack,
     bookshelf, retro TV, torches, foggy void outside) with the enlarged hero + pet on the left
     and a glowing neon portal on the right. Static parts are cached (lobbyStatic). */
  let menuTick = 0;
  let lobbyStatic = null;
  let lobbyHeroId = null;
  function lobbyLayout(w, h) {
    const landscape = w > h * 1.15;
    const wallBase = Math.round(h * (landscape ? 0.44 : 0.46));
    // landscape (the Android orientation): the hero stands in front of the back wall with its feet
    // well above the character card; portrait keeps the hero lower on the rug
    const heroSize = landscape ? Math.round(Math.min(200, Math.max(130, h * 0.46)))
                               : Math.round(Math.min(170, Math.max(120, Math.min(w, h) * 0.26)));
    return {
      w, h, wallBase, landscape, heroSize,
      heroX: Math.round(w * (landscape ? 0.27 : 0.30)),
      heroY: landscape ? Math.round(h * 0.62) : Math.round(w < 520 ? h * 0.70 : h * 0.72),
      portalX: Math.round(w * 0.76), portalY: Math.round(w < 520 ? h * 0.40 : h * 0.44),
      portalR: Math.round(Math.min(w, h) * (landscape ? 0.14 : 0.12))
    };
  }
  function buildLobbyStatic(w, h) {
    const L = lobbyLayout(w, h);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d');
    c.imageSmoothingEnabled = false;
    const tiles = Art && Art.images.sk_tiles;
    const ts = Math.max(26, Math.round(Math.min(w, h) / 13));
    // dark foggy void outside the room
    c.fillStyle = '#07080f';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 7; i++) {
      const fx = ((i * 0.37 + 0.1) % 1) * w, fy = ((i * 0.53 + 0.2) % 1) * h;
      const g = c.createRadialGradient(fx, fy, 4, fx, fy, Math.max(w, h) * 0.35);
      g.addColorStop(0, 'rgba(34, 40, 66, 0.32)');
      g.addColorStop(1, 'rgba(34, 40, 66, 0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    // thick 2.5D back wall (stone bricks, moody)
    if (tiles) {
      for (let y = -ts; y < L.wallBase; y += ts) {
        for (let x = -ts; x < w + ts; x += ts) {
          const hash = ((x / ts) * 7 + (y / ts) * 13) % 5;
          c.globalAlpha = 0.62;
          c.drawImage(tiles, (hash === 0 ? 4 : 5) * 16, 3 * 16, 16, 16, x, y, ts, ts);
        }
      }
      c.globalAlpha = 1;
      // stone floor in 3 perspective bands (bigger tiles toward the viewer)
      const bands = [[0, 1], [0.34, 1.3], [0.68, 1.7]];
      bands.forEach(function (b) {
        const y0 = L.wallBase + (h - L.wallBase) * b[0];
        const y1 = L.wallBase + (h - L.wallBase) * (b[0] + 0.34);
        const size = Math.round(ts * b[1]);
        for (let y = y0; y < y1; y += size) {
          for (let x = -size; x < w + size; x += size) {
            const col = ((x / size) * 3 + (y / size) * 5) % 4;
            c.globalAlpha = 0.78;
            c.drawImage(tiles, Math.abs(col) * 16, 3 * 16, 16, 16, x, y, size, size);
          }
        }
      });
      c.globalAlpha = 1;
    }
    // wall base trim (2.5D thickness) + soft wall shadow on the floor
    c.fillStyle = '#0b0d16';
    c.fillRect(0, L.wallBase - 8, w, 12);
    c.fillStyle = 'rgba(255,255,255,0.10)';
    c.fillRect(0, L.wallBase - 8, w, 2);
    const sh = c.createLinearGradient(0, L.wallBase + 4, 0, L.wallBase + 60);
    sh.addColorStop(0, 'rgba(0,0,0,0.55)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sh;
    c.fillRect(0, L.wallBase + 4, w, 60);
    // rug under the hero
    const rugW = Math.round(w < 520 ? w * 0.62 : w * 0.34), rugH = Math.round(rugW * 0.34);
    const rx = L.heroX - rugW / 2 + Math.round(rugW * 0.12), ry = L.heroY - rugH * 0.42;
    c.fillStyle = '#7a1f2b';
    c.beginPath(); c.ellipse(rx + rugW / 2, ry + rugH / 2, rugW / 2, rugH / 2, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#a8323f';
    c.beginPath(); c.ellipse(rx + rugW / 2, ry + rugH / 2, rugW / 2 - 8, rugH / 2 - 5, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#ffd54f'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(rx + rugW / 2, ry + rugH / 2, rugW / 2 - 16, rugH / 2 - 10, 0, 0, Math.PI * 2); c.stroke();
    // fireplace on the back wall (center-right of the hero)
    const fx = Math.round(w * 0.52), fw = Math.round(ts * 2.6), fh = Math.round(ts * 2.2);
    const fy = L.wallBase - fh;
    c.fillStyle = '#3b3f4c'; c.fillRect(fx - fw / 2 - 10, fy - 10, fw + 20, fh + 10);
    c.fillStyle = '#525866'; c.fillRect(fx - fw / 2 - 10, fy - 10, fw + 20, 8);
    c.fillStyle = '#141520';
    c.beginPath(); c.moveTo(fx - fw / 2 + 10, L.wallBase); c.lineTo(fx - fw / 2 + 10, fy + fh * 0.35);
    c.arc(fx, fy + fh * 0.35, fw / 2 - 10, Math.PI, 0); c.lineTo(fx + fw / 2 - 10, L.wallBase); c.closePath(); c.fill();
    c.fillStyle = '#6b4226'; c.fillRect(fx - 10, L.wallBase - 16, 20, 8); c.fillRect(fx - 6, L.wallBase - 24, 20, 8);
    // weapon rack (left on the wall)
    const wx = Math.round(w * 0.10);
    c.fillStyle = '#5b3a1e'; c.fillRect(wx - ts * 1.2, fy + 10, ts * 2.4, 6); c.fillRect(wx - ts * 1.2, fy + ts * 1.2, ts * 2.4, 6);
    c.fillRect(wx - ts * 1.2, fy + 10, 6, ts * 1.2); c.fillRect(wx + ts * 1.2 - 6, fy + 10, 6, ts * 1.2);
    ['#cfd8e0', '#b0bec5', '#e0e8ee'].forEach(function (col, i) {
      const sx = wx - ts * 0.7 + i * ts * 0.7;
      c.fillStyle = col; c.fillRect(sx, fy + 2, 5, ts * 1.6);
      c.fillStyle = '#5b3a1e'; c.fillRect(sx - 5, fy + ts * 1.5, 15, 4);
    });
    // bookshelf (right of the fireplace)
    const bx = Math.round(w * 0.64), bw = Math.round(ts * 1.6), bh = Math.round(ts * 1.8);
    c.fillStyle = '#4a2d16'; c.fillRect(bx, fy + 6, bw, bh);
    c.fillStyle = '#2a1a0c'; c.fillRect(bx + 4, fy + 10, bw - 8, bh - 8);
    const bookCols = ['#8a2b3c', '#2f6b4a', '#3a4e8c', '#a8702a', '#5a3a7a', '#8a6a2a'];
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 6; i++) {
        c.fillStyle = bookCols[(i + row) % bookCols.length];
        c.fillRect(bx + 8 + i * ((bw - 16) / 6), fy + 16 + row * (bh / 3), ((bw - 16) / 6) - 3, bh / 3 - 12);
      }
    }
    // retro TV near the portal
    const tvx = Math.round(w * 0.88), tvy = L.wallBase - Math.round(ts * 1.1);
    c.fillStyle = '#2a2230'; c.fillRect(tvx - ts * 0.7, tvy, ts * 1.4, ts * 1.0);
    c.fillStyle = '#0e1a24'; c.fillRect(tvx - ts * 0.55, tvy + 6, ts * 0.9, ts * 0.7);
    c.fillStyle = '#5ce1ff'; c.fillRect(tvx + ts * 0.42, tvy + 10, 6, 6); c.fillRect(tvx + ts * 0.42, tvy + 24, 6, 6);
    c.fillStyle = '#444a58'; c.fillRect(tvx - ts * 0.3, tvy - 8, 3, 8); c.fillRect(tvx - ts * 0.05, tvy - 12, 3, 12);
    // torches at both ends of the wall
    [Math.round(w * 0.03), Math.round(w * 0.97)].forEach(function (tx) {
      c.fillStyle = '#5b3a1e'; c.fillRect(tx - 3, L.wallBase - ts * 1.4, 6, ts * 0.9);
    });
    // vignette
    const vg = c.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.3, w / 2, h * 0.55, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(5,6,12,0)');
    vg.addColorStop(1, 'rgba(5,6,12,0.85)');
    c.fillStyle = vg;
    c.fillRect(0, 0, w, h);
    return cv;
  }

  function drawMenuArt() {
    menuTick++;
    const menuEl = $('screen-sk-menu');
    if (!menuBgCanvas || !menuEl || !menuEl.classList.contains('active')) return;
    const mctx = menuBgCanvas.getContext('2d');
    const w = menuBgCanvas.width;
    const h = menuBgCanvas.height;
    mctx.imageSmoothingEnabled = false;
    const artReady = !!(Art && Art.loaded);
    if (!lobbyStatic || lobbyStatic.width !== w || lobbyStatic.height !== h || lobbyStatic.artReady !== artReady) {
      lobbyStatic = buildLobbyStatic(w, h);
      lobbyStatic.artReady = artReady;
    }
    mctx.drawImage(lobbyStatic, 0, 0);
    const L = lobbyLayout(w, h);

    // fireplace: animated flames + warm glow
    const fx = Math.round(w * 0.52);
    const ts = Math.max(26, Math.round(Math.min(w, h) / 13));
    const glow = 0.18 + 0.06 * Math.sin(menuTick * 0.11) + 0.03 * Math.sin(menuTick * 0.37);
    const fg = mctx.createRadialGradient(fx, L.wallBase - 10, 4, fx, L.wallBase - 10, ts * 4.2);
    fg.addColorStop(0, 'rgba(255, 150, 50, ' + glow + ')');
    fg.addColorStop(1, 'rgba(255, 120, 30, 0)');
    mctx.fillStyle = fg;
    mctx.fillRect(fx - ts * 4.2, L.wallBase - ts * 4.2 - 10, ts * 8.4, ts * 4.2 + 10 + ts * 2);
    for (let i = 0; i < 7; i++) {
      const fl = 0.5 + 0.5 * Math.sin(menuTick * 0.3 + i * 1.9);
      const fw = 4 + fl * 6;
      const fh = ts * (0.5 + fl * 0.7);
      mctx.fillStyle = i % 2 ? '#ff9100' : '#ffd54f';
      mctx.fillRect(fx - ts * 0.6 + i * (ts * 0.2), L.wallBase - fh, fw, fh);
    }
    // torches flames
    [Math.round(w * 0.03), Math.round(w * 0.97)].forEach(function (tx, i) {
      const fl = 0.5 + 0.5 * Math.sin(menuTick * 0.35 + i * 2);
      mctx.fillStyle = 'rgba(255,145,0,0.35)';
      mctx.beginPath(); mctx.arc(tx, L.wallBase - ts * 1.45, 10 + fl * 4, 0, Math.PI * 2); mctx.fill();
      mctx.fillStyle = fl > 0.5 ? '#ffd54f' : '#ff9100';
      mctx.fillRect(tx - 3, L.wallBase - ts * 1.5 - fl * 4, 6, 9 + fl * 4);
    });
    // retro TV static
    const tvx = Math.round(w * 0.88), tvy = L.wallBase - Math.round(ts * 1.1);
    for (let i = 0; i < 14; i++) {
      mctx.fillStyle = i % 2 ? 'rgba(92,225,255,0.35)' : 'rgba(255,255,255,0.18)';
      mctx.fillRect(tvx - ts * 0.55 + ((i * 37 + menuTick * 3) % (ts * 0.9)), tvy + 6 + ((i * 23 + menuTick) % (ts * 0.7)), 4, 2);
    }

    // glowing neon portal (upright vortex) on the right
    const px = L.portalX, py = L.portalY, pr = L.portalR;
    mctx.save();
    mctx.translate(px, py);
    mctx.scale(0.72, 1);
    const pulse = 1 + Math.sin(menuTick * 0.12) * 0.06;
    const pg = mctx.createRadialGradient(0, 0, 2, 0, 0, pr * 1.5);
    pg.addColorStop(0, 'rgba(255,255,255,0.95)');
    pg.addColorStop(0.3, 'rgba(156,110,255,0.85)');
    pg.addColorStop(0.7, 'rgba(0,247,255,0.32)');
    pg.addColorStop(1, 'rgba(0,247,255,0)');
    mctx.fillStyle = pg;
    mctx.beginPath(); mctx.arc(0, 0, pr * 1.5, 0, Math.PI * 2); mctx.fill();
    [{ r: 0.95, w: 3, c: '#c06eff', sp: 0.03, gap: 1.0 }, { r: 1.25, w: 2, c: '#00f7ff', sp: -0.05, gap: 0.6 }, { r: 1.5, w: 2, c: '#ffffff', sp: 0.08, gap: 2.2 }].forEach(function (rg, i) {
      mctx.strokeStyle = rg.c; mctx.lineWidth = rg.w; mctx.globalAlpha = 0.9;
      mctx.beginPath(); mctx.arc(0, 0, pr * rg.r * pulse, menuTick * rg.sp + i, menuTick * rg.sp + i + Math.PI * 2 - rg.gap); mctx.stroke();
    });
    for (let i = 0; i < 14; i++) {
      const a = menuTick * 0.05 + i * (Math.PI * 2 / 14);
      const r = pr * (1.3 + 0.15 * Math.sin(menuTick * 0.2 + i));
      mctx.fillStyle = i % 2 ? '#00f7ff' : '#e0c3ff';
      mctx.globalAlpha = 0.6 + 0.4 * Math.sin(menuTick * 0.3 + i);
      mctx.fillRect(Math.cos(a) * r - 2, Math.sin(a) * r - 2, 4, 4);
    }
    mctx.restore();
    mctx.globalAlpha = 1;

    // hero (enlarged, idle breathing, ground shadow) + pet
    const hid = Save.data.selectedHero || 'knight';
    if (Art && Art.images.sk_heroes) {
      const hm = Art.sprite('hero_' + hid + (Save.data.selectedSkin[hid] ? '_' + Save.data.selectedSkin[hid] : ''));
      if (hm) {
        const size = L.heroSize;
        const breathe = 1 + 0.012 * Math.sin(menuTick * 0.08);
        const bob = Math.round(Math.sin(menuTick * 0.08) * 2);
        mctx.fillStyle = 'rgba(0,0,0,0.45)';
        mctx.beginPath(); mctx.ellipse(L.heroX, L.heroY + 2, size * 0.32, size * 0.09, 0, 0, Math.PI * 2); mctx.fill();
        mctx.save();
        mctx.translate(L.heroX, L.heroY - bob);
        mctx.scale(1, breathe);
        mctx.shadowColor = '#5ce1ff'; mctx.shadowBlur = 10;
        const fr = hm.frames[Math.floor(menuTick / 16) % 2];
        mctx.drawImage(Art.images.sk_heroes, fr[0], fr[1], fr[2], fr[3], -size / 2, -size * 0.92, size, size);
        mctx.shadowBlur = 0;
        // weapon in hand
        const heroDef = Data.getHero(hid);
        const wm = Art.sprite('wpn_' + Data.getWeapon(heroDef.startWeapon).sprite);
        if (wm && Art.images.sk_weapons) {
          mctx.save();
          mctx.translate(size * 0.30, -size * 0.30);
          mctx.rotate(-0.35);
          mctx.drawImage(Art.images.sk_weapons, wm.frame[0], wm.frame[1], wm.frame[2], wm.frame[3], 0, -14, size * 0.55, size * 0.36);
          mctx.restore();
        }
        mctx.restore();
        // pet (cat) next to the hero
        const petDef = Save.data.selectedPet || 'cat';
        const pm = Art.sprite('pet_' + petDef);
        if (pm) {
          const ps = Math.round(size * 0.42);
          const pbob = Math.round(Math.sin(menuTick * 0.12 + 1) * 3);
          mctx.fillStyle = 'rgba(0,0,0,0.4)';
          const petX = L.heroX - size * 0.58; // the cat sits beside the hero (left), away from the portal buttons
          mctx.beginPath(); mctx.ellipse(petX, L.heroY + 2, ps * 0.35, ps * 0.1, 0, 0, Math.PI * 2); mctx.fill();
          const pfr = pm.frames[Math.floor(menuTick / 14) % 2];
          mctx.shadowColor = '#ffe082'; mctx.shadowBlur = 6;
          mctx.drawImage(Art.images.sk_heroes, pfr[0], pfr[1], pfr[2], pfr[3], petX - ps / 2, L.heroY - ps * 0.8 - pbob, ps, ps);
          mctx.shadowBlur = 0;
        }
      }
    }

    // floating ember pixels
    for (let i = 0; i < 22; i++) {
      const ex = ((i * 97 + menuTick * (0.15 + (i % 3) * 0.1)) % (w + 20)) - 10;
      const ey = h - ((i * 73 + menuTick * (0.3 + (i % 4) * 0.12)) % h);
      mctx.globalAlpha = 0.35 + 0.3 * Math.sin(menuTick * 0.1 + i);
      mctx.fillStyle = i % 3 === 0 ? '#ffd54f' : i % 2 === 0 ? '#ff7043' : '#5ce1ff';
      mctx.fillRect(ex, ey, 3, 3);
    }
    mctx.globalAlpha = 1;

    // keep the legacy hero canvas in sync (API compatibility; visually hidden)
    if (menuHeroCanvas && Art && Art.images.sk_heroes) {
      const hctx = menuHeroCanvas.getContext('2d');
      hctx.clearRect(0, 0, menuHeroCanvas.width, menuHeroCanvas.height);
    }
  }

  /* ---------------- Engine Boot & Events ---------------- */
  function ensureEngine() {
    if (engine) return engine;
    engine = DL.createSKEngine({
      autoAim: Save.data.settings.autoAim,
      shakeEnabled: Save.data.settings.shake
    });

    engine.bus.on('sfx', function (name) {
      if (Audio) Audio.playSfx(name);
    });
    engine.bus.on('vibrate', function (ms) {
      if (Save.data.settings.vibration && navigator.vibrate) {
        try { navigator.vibrate(ms); } catch (e) {}
      }
    });
    engine.bus.on('scene', function (ev) {
      if (ev.scene === 'hub') Audio.playMusic('hub');
      else if (ev.scene === 'dungeon' && ev.biome) Audio.playMusic(ev.biome.music);
    });
    engine.bus.on('bossEnter', function () { Audio.playMusic('boss'); });
    // واجهة الشبكة: سقوط/إحياء/حالة الغرفة (تسجيل بعد إنشاء المحرك)
    engine.bus.on('peerDowned', function () {
      SKPeer.sendGame({ t: 'downed', id: myPeerId() });
    });
    engine.bus.on('peerRevivedMe', function () {
      SKUI.toast(tr('revivedByFriend', 'أعادك صديقك إلى المعركة!'));
    });
    engine.bus.on('roomState', function (rs) {
      if (SKPeer && SKPeer.started && SKPeer.isHost) {
        SKPeer.sendGame({ t: 'roomstate', locked: rs.locked, cleared: rs.cleared, portalActive: rs.portalActive });
      }
    });
    engine.bus.on('bossPhase2', function () { Audio.playMusic('boss_p2'); });
    engine.bus.on('bossDefeated', function () {
      const b = Data.getBiome(engine.state.biomeIdx);
      Audio.playMusic(b.music);
      SKUI.progress('boss', 1);
    });
    engine.bus.on('enemyKilled', function (e) {
      SKUI.progress('kills', 1);
      if (e && e.isElite) SKUI.progress('elites', 1);
      if (SKPeer && SKPeer.started && SKPeer.isHost) {
        SKPeer.sendGame({ t: 'edeath', x: Math.round(e.x), y: Math.round(e.y), sprite: e.sprite || e.type });
      }
    });
    engine.bus.on('roomCleared', function () {
      SKUI.progress('rooms', 1);
    });
    engine.bus.on('roomEnter', function () {
      SKUI.tutorialBusEvent('roomEnter');
    });
    engine.bus.on('stageCompleted', function () {
      SKUI.progress('stages', 1);
    });
    engine.bus.on('coinsGained', function (v) {
      SKUI.progress('coins', v || 0);
    });
    engine.bus.on('hubEnterDungeon', function () {
      startDungeonRun(0);
    });
    engine.bus.on('hubNpc', function (npcId) {
      if (npcId === 'blacksmith' || npcId === 'skill_trainer') SKUI.openWorkshop();
      else if (npcId === 'merchant') SKUI.openShop('weapons');
      else if (npcId === 'wardrobe') SKUI.openShop('skins');
      else openNpcModal(npcId);
    });
    engine.bus.on('buffOffer', function (choices) {
      showBuffPicker(choices);
    });
    function submitScore(won) {
      if (!DL.SKServerInfo || !DL.SKServerInfo.leaderboard) return;
      const p = engine.state.player;
      fetch('/api/cloud/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: tr('playerName', 'البطل') + ' · ' + (p ? Data.getHero(p.heroId).name : 'Hero'),
          kills: engine.state.kills,
          coins: engine.state.runCoins,
          time: Math.floor(engine.state.runTime),
          mode: engine.state.mode,
          won: !!won
        })
      }).catch(function () {});
    }

    engine.bus.on('gameover', function (stats) {
      Save.recordRun({ kills: stats.kills, coins: stats.coins, gems: stats.gems, time: stats.time, bossKills: stats.bossKills, won: false, roomsCleared: stats.roomsCleared, stagesCleared: stats.stagesCleared });
      Save.addHeroXp(engine.state.player.heroId, stats.kills * 2 + stats.stagesCleared * 25);
      Audio.stopMusic();
      SKUI.refreshCurrencies();
      submitScore(false);
      showEndOverlay('gameover', stats);
      if (SKPeer && SKPeer.started) { SKPeer.leave(); }
    });
    engine.bus.on('victory', function (stats) {
      Save.recordRun({ kills: stats.kills, coins: stats.coins, gems: stats.gems, time: stats.time, bossKills: stats.bossKills, won: true, roomsCleared: stats.roomsCleared, stagesCleared: stats.stagesCleared });
      Save.addHeroXp(engine.state.player.heroId, stats.kills * 2 + stats.stagesCleared * 25);
      if (engine.state.mode === 'daily' && engine.state.challengeKey) Save.data.dailyChallengeDone = engine.state.challengeKey;
      if (engine.state.mode === 'weekly' && engine.state.challengeKey) Save.data.weeklyChallengeDone = engine.state.challengeKey;
      if (engine.state.challengeKey) Save.save();
      submitScore(true);
      startConfetti();
      SKUI.refreshCurrencies();
      showEndOverlay('victory', stats);
    });
    // Hero trial: one stage only
    engine.bus.on('stageCompleted', function (sc) {
      Save.setHighestStage(sc.worldIdx * 5 + sc.stageNum);
      if (SKPeer && SKPeer.started && SKPeer.isHost) {
        SKPeer.sendGame({ t: 'stage', worldIdx: engine.state.worldIdx, stageNum: engine.state.stageNum });
      }
      if (engine.state.trialHero) {
        const heroId = engine.state.trialHero;
        engine.state.trialHero = null;
        Audio.stopMusic();
        showSKScreen('screen-sk-menu');
        applyI18n();
        SKUI.toast(tr('trialEnded', 'انتهت التجربة — أزلق البطل للاستمرار!'));
        if (Audio) Audio.playMusic('menu');
      }
    });
    return engine;
  }

  function saveRunSnapshot() {
    if (!engine || engine.state.scene !== 'dungeon' || engine.state.mode === 'endless' || engine.state.mode === 'towerdef') return;
    const st = engine.state;
    const p = st.player;
    try {
      Save.data.runSnapshot = {
        worldIdx: st.worldIdx,
        stageNum: st.stageNum,
        mode: st.mode,
        seed: st.seed,
        heroId: p.heroId,
        hp: p.hp, maxHp: p.maxHp,
        armor: p.armor, maxArmor: p.maxArmor,
        energy: p.energy, maxEnergy: p.maxEnergy,
        runCoins: st.runCoins, runGems: st.runGems,
        kills: st.kills, buffs: st.buffs.slice(),
        weapons: p.weapons.slice(), activeSlot: p.activeSlot,
        dmgMul: p.dmgMul,
        savedAt: Date.now()
      };
      Save.save();
    } catch (e) {}
  }

  function resumeRunSnapshot() {
    const snap = Save.data.runSnapshot;
    if (!snap) return;
    const eng = ensureEngine();
    showSKScreen('screen-sk-play');
    resizeCanvas();
    eng.state.autoAim = Save.data.settings.autoAim;
    eng.state.shakeEnabled = Save.data.settings.shake;
    eng.state.aimMode = Save.data.settings.aimMode || 'auto';
    eng.startRun(snap.heroId, Save.data.permanentUpgrades, Save.data.selectedPet, snap.worldIdx, eng.state.newGamePlus || 0, null, snap.seed, Save.data.loadout, Save.data.selectedSkin[snap.heroId] || null, buildCosmetics(), buildMeta(snap.heroId));
    eng.enterStage(snap.worldIdx, snap.stageNum);
    const p = eng.state.player;
    p.hp = snap.hp; p.maxHp = snap.maxHp;
    p.armor = snap.armor; p.maxArmor = snap.maxArmor;
    p.energy = snap.energy; p.maxEnergy = snap.maxEnergy;
    p.weapons = snap.weapons.slice();
    p.activeSlot = snap.activeSlot || 0;
    p.dmgMul = snap.dmgMul || p.dmgMul;
    eng.state.runCoins = snap.runCoins;
    eng.state.runGems = snap.runGems;
    eng.state.kills = snap.kills;
    eng.state.buffs = snap.buffs.slice();
    Save.data.runSnapshot = null;
    Save.save();
    closeModal('sk-modal-end');
    startLoop();
    SKUI.toast(tr('resumed', 'Run resumed!'));
  }

  /* Button layout editor: drag action buttons + size scale, persisted.
     الإزاحات مقيدة دائماً بمجال آمن حول العنقود السفلي الأيمن — لا زر يطير إلى
     منتصف الشاشة أو يتراكب مع الخريطة المصغرة مهما كانت القيم المحفوظة قديماً. */
  let layoutEditing = false;

  /* مجال الإزاحة الآمن (px) نسبةً إلى موضع الزر الطبيعي داخل حاوية .sk-hud-br */
  const LAYOUT_LIMIT = { minX: -150, maxX: 40, minY: -80, maxY: 40 };

  function clampLayoutOffset(dx, dy) {
    return [
      Math.max(LAYOUT_LIMIT.minX, Math.min(LAYOUT_LIMIT.maxX, Math.round(dx || 0))),
      Math.max(LAYOUT_LIMIT.minY, Math.min(LAYOUT_LIMIT.maxY, Math.round(dy || 0)))
    ];
  }

  function applyButtonLayout() {
    const L = Save.data.uiLayout || { scale: 1, buttons: {} };
    ['fire', 'skill', 'dash', 'swap', 'interact'].forEach(function (id) {
      const el = $('sk-btn-' + id);
      if (!el) return;
      let b = (L.buttons && L.buttons[id]) || [0, 0];
      const c = clampLayoutOffset(b[0], b[1]);
      if (b[0] !== c[0] || b[1] !== c[1]) {
        // قيمة محفوظة خارج المجال (لمس عرضي في وضع التخصيص أو بقايا إصدار قديم) — تُصحَّح فوراً
        if (!Save.data.uiLayout.buttons) Save.data.uiLayout.buttons = {};
        Save.data.uiLayout.buttons[id] = c;
        Save.save();
        b = c;
      }
      el.style.transform = 'translate(' + b[0] + 'px,' + b[1] + 'px) scale(' + (L.scale || 1) + ')';
    });
  }

  function setLayoutEditing(on) {
    layoutEditing = on;
    const ids = ['fire', 'skill', 'dash', 'swap', 'interact'];
    ids.forEach(function (id) {
      const el = $('sk-btn-' + id);
      if (!el) return;
      el.classList.toggle('layout-edit', on);
      if (!on) { el.onpointerdown = null; el.onpointermove = null; el.onpointerup = null; return; }
      let sx = 0, sy = 0, bx = 0, by = 0;
      el.onpointerdown = function (e) {
        e.preventDefault();
        sx = e.clientX; sy = e.clientY;
        const L = Save.data.uiLayout;
        const b = (L.buttons && L.buttons[id]) || [0, 0];
        bx = b[0]; by = b[1];
        el.setPointerCapture(e.pointerId);
      };
      el.onpointermove = function (e) {
        if (!layoutEditing || !el.hasPointerCapture || !el.hasPointerCapture(e.pointerId)) return;
        const c = clampLayoutOffset(bx + (e.clientX - sx), by + (e.clientY - sy));
        el.style.transform = 'translate(' + c[0] + 'px,' + c[1] + 'px) scale(' + (Save.data.uiLayout.scale || 1) + ')';
        el._dx = c[0]; el._dy = c[1];
      };
      el.onpointerup = function () {
        if (!layoutEditing) return;
        if (!Save.data.uiLayout.buttons) Save.data.uiLayout.buttons = {};
        const c = clampLayoutOffset(el._dx !== undefined ? el._dx : bx, el._dy !== undefined ? el._dy : by);
        Save.data.uiLayout.buttons[id] = c;
        Save.save();
      };
    });
  }

  function refreshResumeButton() {
    const btn = $('sk-btn-resume-run');
    if (btn) btn.classList.toggle('hidden', !Save.data.runSnapshot);
  }

  function deleteAllData() {
    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf('dungeonLegends') >= 0) keys.push(k);
      }
      keys.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    if (DL.SKServerInfo && DL.SKServerInfo.leaderboard && location.protocol.startsWith('http')) {
      fetch('/api/cloud/wipe', { method: 'POST' }).catch(function () {});
    }
    location.reload();
  }

  function startMode(modeId) {
    Audio.unlock();
    Audio.playSfx('click');
    const eng = ensureEngine();
    showSKScreen('screen-sk-play');
    resizeCanvas();
    eng.state.autoAim = Save.data.settings.autoAim;
    eng.state.shakeEnabled = Save.data.settings.shake;
    eng.state.aimMode = Save.data.settings.aimMode || 'auto';
    const meta = buildMeta(Save.data.selectedHero);
    meta.mode = modeId;
    let bonusBuff = null;
    let customSeed;
    if (modeId === 'daily') {
      const key = Daily.dayKey();
      meta.challengeKey = key;
      meta.challengeDone = Save.data.dailyChallengeDone === key;
      customSeed = SKUI.hashSeed('daily-' + key);
      bonusBuff = Data.BUFFS[SKUI.hashSeed('buff-' + key) % Data.BUFFS.length].id;
      meta.startWorld = SKUI.hashSeed('world-' + key) % Data.BIOMES.length;
    } else if (modeId === 'weekly') {
      const key = Daily.weekKey();
      meta.challengeKey = key;
      meta.challengeDone = Save.data.weeklyChallengeDone === key;
      customSeed = SKUI.hashSeed('weekly-' + key);
      bonusBuff = Data.BUFFS[SKUI.hashSeed('wbuff-' + key) % Data.BUFFS.length].id;
      meta.startWorld = SKUI.hashSeed('wworld-' + key) % Data.BIOMES.length;
    }
    eng.startRun(Save.data.selectedHero, Save.data.permanentUpgrades, Save.data.selectedPet, 0, 0, bonusBuff, customSeed, Save.data.loadout, Save.data.selectedSkin[Save.data.selectedHero] || null, buildCosmetics(), meta);
    activeBonusBuff = null;
    closeModal('sk-modal-pause');
    closeModal('sk-modal-end');
    closeModal('sk-modal-buffs');
    startLoop();
    SKUI.ensureQuests();
  }

  function buildMeta(heroId) {
    const su = Save.data.skillUpgrades[heroId] || {};
    return {
      heroLevel: Save.heroLevel(heroId),
      skillMods: {
        skillDmgMul: 1 + 0.3 * (su.dmg || 0),
        skillCdMul: Math.max(0.5, 1 - 0.1 * (su.cd || 0))
      },
      secondSkill: su.second || null
    };
  }

  function startTrialRun(heroId) {
    Audio.unlock();
    Audio.playSfx('click');
    const eng = ensureEngine();
    showSKScreen('screen-sk-play');
    resizeCanvas();
    eng.state.autoAim = Save.data.settings.autoAim;
    eng.state.shakeEnabled = Save.data.settings.shake;
    eng.state.aimMode = Save.data.settings.aimMode || 'auto';
    eng.startRun(heroId, Save.data.permanentUpgrades, Save.data.selectedPet, 0, 0, null, undefined, Save.data.loadout, Save.data.selectedSkin[heroId] || null, buildCosmetics(), buildMeta(heroId));
    eng.state.trialHero = heroId;
    eng.state.pendingAdvance = false;
    eng.state.buffChoices = null;
    closeModal('sk-modal-pause');
    closeModal('sk-modal-end');
    closeModal('sk-modal-shop');
    startLoop();
    showBannerPlaceholder();
    if (Audio) Audio.playMusic(Data.getBiome(0).music);
  }

  function showBannerPlaceholder() {
    // trial banner drawn via toast
    SKUI.toast(tr('trialActive', 'تجربة مجانية — مرحلة واحدة فقط!'));
  }

  function buildCosmetics() {
    const sel = Save.data.selectedCosmetics || {};
    const Data2 = DL.SKData;
    const wSkin = sel.weaponSkin ? Data2.WEAPON_SKINS.find((x) => x.id === sel.weaponSkin) : null;
    const trail = sel.trail ? Data2.TRAILS.find((x) => x.id === sel.trail) : null;
    const petSkinDef = sel.petSkin ? Data2.PET_SKINS.find((x) => x.id === sel.petSkin) : null;
    return {
      weaponColor: wSkin ? wSkin.color : null,
      trailColor: trail ? trail.color : null,
      accessory: sel.accessory || null,
      petSkin: (petSkinDef && Save.data.pets.indexOf(petSkinDef.basePet) >= 0) ? sel.petSkin : null
    };
  }

  function enterHubScreen() {
    Audio.unlock();
    Audio.playSfx('click');
    const eng = ensureEngine();
    DL.SKGameAPI.engine = eng;
    showSKScreen('screen-sk-play');
    resizeCanvas();
    eng.enterHub(Save.data.selectedHero, Save.data.permanentUpgrades, Save.data.selectedPet, Save.data.selectedSkin[Save.data.selectedHero] || null);
    closeModal('sk-modal-pause');
    closeModal('sk-modal-end');
    closeModal('sk-modal-buffs');
    startLoop();
  }

  function startDungeonRun(ngPlus) {
    Audio.unlock();
    Audio.playSfx('click');
    const eng = ensureEngine();
    DL.SKGameAPI.engine = eng;
    showSKScreen('screen-sk-play');
    resizeCanvas();
    eng.state.autoAim = Save.data.settings.autoAim;
    eng.state.shakeEnabled = Save.data.settings.shake;
    eng.state.aimMode = Save.data.settings.aimMode || 'auto';
    eng.startRun(Save.data.selectedHero, Save.data.permanentUpgrades, Save.data.selectedPet, 0, ngPlus || 0, activeBonusBuff, undefined, Save.data.loadout, Save.data.selectedSkin[Save.data.selectedHero] || null, buildCosmetics(), buildMeta(Save.data.selectedHero));
    activeBonusBuff = null;
    Save.addHeroRun(Save.data.selectedHero);
    closeModal('sk-modal-pause');
    closeModal('sk-modal-end');
    closeModal('sk-modal-buffs');
    startLoop();
    SKUI.ensureQuests();
    SKUI.startTutorial();
  }

  function showBuffPicker(choices) {
    const lang = Save.data.settings.lang || 'ar';
    const box = $('sk-buff-list');
    box.innerHTML = '';
    choices.forEach(function (b) {
      const btn = document.createElement('button');
      btn.className = 'sk-buff-card';
      btn.innerHTML = '<div class="sk-buff-ico">' + b.icon + '</div><b>' + (lang === 'ar' ? b.nameAr : b.name) + '</b>';
      btn.onclick = function () {
        engine.pickBuff(b.id);
        closeModal('sk-modal-buffs');
      };
      box.appendChild(btn);
    });
    openModal('sk-modal-buffs');
  }

  function showEndOverlay(kind, stats) {
    $('sk-end-title').textContent = kind === 'victory' ? tr('victory') : tr('gameover');
    $('sk-end-title').className = kind === 'victory' ? 'sk-title-gold' : 'sk-title-red';
    $('sk-end-kills').textContent = stats.kills;
    $('sk-end-coins').textContent = stats.coins;
    $('sk-end-time').textContent = formatTime(stats.time);
    $('sk-end-bosses').textContent = (stats.bossKills || []).length;
    $('sk-btn-ngplus').classList.toggle('hidden', kind !== 'victory');
    openModal('sk-modal-end');
  }

  function startConfetti() {
    confettiParticles = [];
    for (let i = 0; i < 80; i++) {
      confettiParticles.push({
        x: Math.random() * window.innerWidth,
        y: -20 - Math.random() * 200,
        vx: (Math.random() - 0.5) * 3,
        vy: 2 + Math.random() * 3,
        color: ['#ffd54f', '#ff425e', '#4da6ff', '#7ef08a', '#c06eff'][i % 5],
        sz: 6 + Math.random() * 5
      });
    }
  }

  /* ---------------- Hub NPC Modals (8 Heroes, Blacksmith, Pets, Fortune, Merchant) ---------------- */
  function openNpcModal(npcId) {
    const lang = Save.data.settings.lang || 'ar';
    const titleEl = $('sk-npc-title');
    const bodyEl = $('sk-npc-body');
    bodyEl.innerHTML = '';

    if (npcId === 'blacksmith') {
      titleEl.textContent = lang === 'ar' ? 'الحدّاد — ترقيات دائمة' : 'Blacksmith — Permanent Upgrades';
      const keys = [
        { k: 'maxHp', n: lang === 'ar' ? 'أقصى صحة (+1)' : 'Max HP (+1)' },
        { k: 'armor', n: lang === 'ar' ? 'الدرع (+1)' : 'Armor (+1)' },
        { k: 'damage', n: lang === 'ar' ? 'الضرر (+8%)' : 'Damage (+8%)' },
        { k: 'energy', n: lang === 'ar' ? 'الطاقة (+20)' : 'Energy (+20)' },
        { k: 'crit', n: lang === 'ar' ? 'الحرجة (+3%)' : 'Crit Chance (+3%)' }
      ];
      keys.forEach(function (u) {
        const lv = Save.data.permanentUpgrades[u.k] || 0;
        const cost = 50 + lv * 60;
        const row = document.createElement('div');
        row.className = 'sk-npc-row';
        row.innerHTML = '<span>' + u.n + ' <small>Lv.' + lv + '/10</small></span>';
        const btn = document.createElement('button');
        btn.className = 'sk-btn-sm';
        btn.textContent = lv >= 10 ? tr('maxLv') : (tr('buy') + ' ' + cost + '◈');
        btn.disabled = lv >= 10 || Save.data.totalCoins < cost;
        btn.onclick = function () {
          if (Save.spendCoins(cost)) {
            Save.data.permanentUpgrades[u.k] = lv + 1;
            Save.save();
            Audio.playSfx('buff');
            openNpcModal('blacksmith');
            applyI18n();
          }
        };
        row.appendChild(btn);
        bodyEl.appendChild(row);
      });
    } else if (npcId === 'pet_keeper') {
      titleEl.textContent = lang === 'ar' ? 'مربي المرافقين' : 'Pet Keeper';
      Data.PETS.forEach(function (pet) {
        const owned = Save.data.pets.indexOf(pet.id) >= 0;
        const eq = Save.data.selectedPet === pet.id;
        const row = document.createElement('div');
        row.className = 'sk-npc-row';
        row.innerHTML = '<span>' + (lang === 'ar' ? pet.nameAr : pet.name) + ' <small>DMG ' + pet.dmg + '</small></span>';
        const btn = document.createElement('button');
        btn.className = 'sk-btn-sm';
        btn.textContent = eq ? tr('equipped') : owned ? tr('equip') : (tr('locked') + ' ' + pet.price + '◈');
        btn.disabled = eq || (!owned && Save.data.totalCoins < pet.price);
        btn.onclick = function () {
          if (!owned && !Save.unlockPet(pet.id, pet.price)) return;
          Save.data.selectedPet = pet.id;
          Save.save();
          if (engine) engine.enterHub(Save.data.selectedHero, Save.data.permanentUpgrades, pet.id, Save.data.selectedSkin[Save.data.selectedHero] || null);
          Audio.playSfx('buff');
          openNpcModal('pet_keeper');
        };
        row.appendChild(btn);
        bodyEl.appendChild(row);
      });
    } else if (npcId === 'fortune_teller') {
      titleEl.textContent = lang === 'ar' ? 'العرّافة' : 'Fortune Teller';
      const info = document.createElement('p');
      info.className = 'sk-hint';
      info.textContent = activeBonusBuff
        ? (lang === 'ar' ? 'القدرة النشطة للجولة القادمة: ' : 'Active next-run buff: ') + activeBonusBuff
        : (lang === 'ar' ? 'احصل على قدرة عشوائية قوية تبدأ بها جولتك القادمة!' : 'Roll a random buff to start your next dungeon run!');
      bodyEl.appendChild(info);
      const btn = document.createElement('button');
      btn.className = 'sk-btn-gold';
      btn.textContent = tr('fortuneRoll');
      btn.disabled = Save.data.totalCoins < 30;
      btn.onclick = function () {
        if (!Save.spendCoins(30)) return;
        const b = Data.BUFFS[Math.floor(Math.random() * Data.BUFFS.length)];
        activeBonusBuff = b.id;
        Audio.playSfx('buff');
        info.textContent = b.icon + ' ' + (lang === 'ar' ? b.nameAr : b.name);
        applyI18n();
      };
      bodyEl.appendChild(btn);
    } else {
      // Any other NPC routes into the new shop (heroes tab)
      SKUI.openShop('heroes');
      return;
    }

    openModal('sk-modal-npc');
  }

  function openHeroSelect() {
    const lang = Save.data.settings.lang || 'ar';
    $('sk-npc-title').textContent = tr('heroSelect');
    const bodyEl = $('sk-npc-body');
    bodyEl.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'sk-hero-grid';
    Data.HEROES.forEach(function (h) {
      const owned = Save.data.characterUnlocks.indexOf(h.id) >= 0;
      const sel = Save.data.selectedHero === h.id;
      const card = document.createElement('div');
      card.className = 'sk-hero-card' + (sel ? ' selected' : '');
      card.innerHTML =
        '<canvas width="48" height="48" data-hid="' + h.id + '"></canvas>' +
        '<b>' + (lang === 'ar' ? h.nameAr : h.name) + '</b>' +
        '<div class="sk-mini-stats">❤' + h.hp + ' 🛡' + h.armor + ' ★' + h.energy + '</div>' +
        '<small>' + (lang === 'ar' ? h.skillNameAr : h.skillName) + '</small>';
      const btn = document.createElement('button');
      btn.className = 'sk-btn-sm';
      btn.textContent = sel ? tr('equipped') : owned ? tr('equip') : (h.unlockCost + '◈');
      btn.disabled = sel || (!owned && Save.data.totalCoins < h.unlockCost);
      btn.onclick = function () {
        if (!owned && !Save.unlockHero(h.id, h.unlockCost)) return;
        Save.data.selectedHero = h.id;
        Save.save();
        Audio.playSfx('buff');
        if (engine && engine.state.scene === 'hub') {
          engine.enterHub(h.id, Save.data.permanentUpgrades, Save.data.selectedPet, Save.data.selectedSkin[h.id] || null);
        }
        applyI18n();
        openHeroSelect();
      };
      card.appendChild(btn);
      grid.appendChild(card);
    });
    bodyEl.appendChild(grid);

    // Draw hero portraits on mini canvases
    grid.querySelectorAll('canvas[data-hid]').forEach(function (c) {
      const cctx = c.getContext('2d');
      cctx.imageSmoothingEnabled = false;
      const hm = Art && Art.sprite('hero_' + c.getAttribute('data-hid'));
      if (hm && Art.images.sk_heroes) {
        const fr = hm.frames[0];
        cctx.drawImage(Art.images.sk_heroes, fr[0], fr[1], fr[2], fr[3], 0, 0, 48, 48);
      }
    });
    openModal('sk-modal-npc');
  }

  /* ---------------- Minecraft-Style Wi-Fi LAN Discovery ---------------- */
  const coop = DL.SKCoop ? new DL.SKCoop() : null;

  function startCoopRun(seed) {
    Audio.unlock();
    const eng = ensureEngine();
    showSKScreen('screen-sk-play');
    resizeCanvas();
    eng.state.autoAim = Save.data.settings.autoAim;
    eng.state.shakeEnabled = Save.data.settings.shake;
    eng.state.aimMode = Save.data.settings.aimMode || 'auto';
    eng.startRun(Save.data.selectedHero, Save.data.permanentUpgrades, Save.data.selectedPet, 0, 0, activeBonusBuff, seed, Save.data.loadout, Save.data.selectedSkin[Save.data.selectedHero] || null, buildCosmetics(), buildMeta(Save.data.selectedHero));
    activeBonusBuff = null;
    closeModal('sk-modal-pause');
    closeModal('sk-modal-end');
    closeModal('sk-modal-buffs');
    startLoop();
    if (coop) coop.startSync(eng, (DL.Save && DL.Save.data && DL.Save.data.name) || Save.data.selectedHero.toUpperCase());
  }

  function fetchLanRooms() {
    const listEl = $('sk-lan-list');
    if (!listEl) return;
    fetch('/api/lan/rooms', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        const rooms = (data.rooms || []).filter(function (rm) { return rm.mode === 'sk'; });
        if (rooms.length === 0) {
          listEl.innerHTML = '<div class="sk-hint">' + tr('lanEmpty') + '</div>';
          return;
        }
        listEl.innerHTML = '';
        rooms.forEach(function (rm) {
          const isSK = rm.mode === 'sk';
          const row = document.createElement('div');
          row.className = 'sk-npc-row';
          row.innerHTML = '<span>' + (isSK ? '⚔' : '🌐') + ' <b>' + rm.hostName + '</b> · ' + rm.code + ' <small>(' + (isSK ? 'Soul Knight' : 'Classic') + ' · ' + rm.players + '/' + rm.maxPlayers + ')</small></span>';
          const btn = document.createElement('button');
          btn.className = 'sk-btn-sm';
          btn.textContent = 'JOIN';
          btn.onclick = function () {
            clearInterval(lanTimer);
            closeModal('sk-modal-lan');
            if (isSK && coop) {
              const pname = (DL.Save && DL.Save.data && DL.Save.data.name) || 'Player';
              coop.join(rm.code, pname, Save.data.selectedHero, function (info) {
                startCoopRun(info.seed);
              });
            } else {
              // Classic mode retired — only Soul Knight rooms are joinable
              SKUI.toast('الغرف الكلاسيكية لم تعد مدعومة');
            }
          };
          row.appendChild(btn);
          listEl.appendChild(row);
        });
      })
      .catch(() => {
        listEl.innerHTML = '<div class="sk-hint">' + tr('lanEmpty') + '</div>';
      });
  }

  function openLanModal() {
    openModal('sk-modal-lan');
    fetchLanRooms();
    clearInterval(lanTimer);
    lanTimer = setInterval(fetchLanRooms, 2000);
  }

  /* ---------------- Main Loop & HUD Sync ---------------- */
  function resizeCanvas() {
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  function updateHUD() {
    if (!engine || !engine.state.player) return;
    const p = engine.state.player;
    const lang = Save.data.settings.lang || 'ar';

    $('sk-hud-hp').style.width = (Math.max(0, p.hp / p.maxHp) * 100) + '%';
    $('sk-hud-hp-txt').textContent = p.hp + '/' + p.maxHp;
    $('sk-hud-armor').style.width = (Math.max(0, p.armor / p.maxArmor) * 100) + '%';
    $('sk-hud-armor-txt').textContent = p.armor + '/' + p.maxArmor;
    $('sk-hud-energy').style.width = (Math.max(0, p.energy / p.maxEnergy) * 100) + '%';
    $('sk-hud-energy-txt').textContent = p.energy + '/' + p.maxEnergy;
    $('sk-hud-coins').textContent = engine.state.scene === 'hub' ? Save.data.totalCoins : engine.state.runCoins;
    const gemsEl = $('sk-hud-gems');
    if (gemsEl) gemsEl.textContent = engine.state.scene === 'hub' ? Save.data.totalGems : engine.state.runGems;

    const biome = Data.getBiome(engine.state.biomeIdx);
    $('sk-hud-biome').textContent = engine.state.scene === 'hub'
      ? (lang === 'ar' ? 'اللوبي (Hub)' : 'HUB LOBBY')
      : ((engine.state.worldIdx + 1) + '-' + engine.state.stageNum + ' ' + (lang === 'ar' ? biome.nameAr : biome.name));
    $('sk-hud-timer').textContent = formatTime(engine.state.runTime);
    if (engine.state.mode === 'endless' || engine.state.mode === 'towerdef') {
      $('sk-hud-biome').textContent = (engine.state.mode === 'towerdef' ? '🏰 ' : '♾ ') + tr('waveLbl', 'الموجة') + ' ' + engine.state.endlessWave;
    }

    // Weapon slots (color-coded by rarity)
    for (let i = 0; i < 2; i++) {
      const w = Data.getWeapon(p.weapons[i]);
      const rar = Data.RARITIES[w.rarity] || Data.RARITIES.common;
      const el = $('sk-slot-' + i);
      if (el) {
        el.textContent = (lang === 'ar' ? w.nameAr : w.name);
        el.style.borderColor = p.activeSlot === i ? '#ffd54f' : rar.color;
        el.classList.toggle('active', p.activeSlot === i);
      }
    }

    // Skill cooldown ring
    const ring = $('sk-skill-ring');
    if (ring) {
      const ratio = p.skillMaxCd > 0 ? (p.skillCd / p.skillMaxCd) : 0;
      const circ = 2 * Math.PI * 24;
      ring.style.strokeDasharray = circ;
      ring.style.strokeDashoffset = circ * (1 - ratio);
    }

    // Boss HP Bar
    const bossBar = $('sk-boss-bar');
    if (layout.boss && layout.boss.hp > 0) {
      bossBar.classList.remove('hidden');
      $('sk-boss-name').textContent = (lang === 'ar' ? layout.boss.nameAr : layout.boss.name) + (layout.boss.phase >= 2 ? '  ★ P' + layout.boss.phase : '');
      $('sk-boss-fill').style.width = (Math.max(0, layout.boss.hp / layout.boss.maxHp) * 100) + '%';
      // segmented bar: 5 equal segments + phase markers (65%/30%, 60%/25%, or 50%)
      const segs = $('sk-boss-segs');
      if (segs) {
        const bd = Data.BOSSES[layout.boss.type] || {};
        const marks = (bd.phaseAt || [0.5]).map(function (th) { return th * 100; });
        const layers = ['repeating-linear-gradient(90deg, transparent 0 calc(20% - 1px), rgba(0,0,0,0.55) calc(20% - 1px) 20%)'];
        marks.forEach(function (m) { layers.push('linear-gradient(90deg, transparent ' + (m - 0.6) + '%, rgba(255,255,255,0.85) ' + (m - 0.6) + '% ' + (m + 0.6) + '%, transparent ' + (m + 0.6) + '%)'); });
        segs.style.background = layers.join(','); 
      }
    } else {
      bossBar.classList.add('hidden');
    }

    // Interact button highlight
    const ib = $('sk-btn-interact');
    if (ib) ib.classList.toggle('glow', !!engine.state.interactTarget);

    // Minimap
    if (miniCtx && miniCanvas) {
      miniCtx.clearRect(0, 0, miniCanvas.width, miniCanvas.height);
      if (engine.state.scene === 'dungeon') {
        DL.renderMinimap(miniCtx, engine, 0, 0, miniCanvas.width, miniCanvas.height);
      }
    }
  }

  /* ---------------- Peer co-op relay (المضيف موثوق) ---------------- */
  let peerFrame = 0;

  function myPeerId() {
    return (SKPeer.isHost || SKPeer.peer === null) ? 'HOST' : (SKPeer.myId || 'GUEST');
  }

  function setupPeerRelay() {
    if (!SKPeer) return;

    SKPeer.onStartCb = function (payload) {
      startPeerRun(payload);
    };
    SKPeer.onCloseCb = function (peerId) {
      const pl = SKPeer.players[peerId];
      const name = pl ? pl.name : (peerId === 'HOST' ? tr('theHost', 'المضيف') : tr('aPlayer', 'لاعب'));
      delete SKPeer.players[peerId];
      if (engine) engine.state.remotePlayers = engine.state.remotePlayers.filter(function (rp) { return rp.id !== peerId; });
      if (peerId === 'HOST' && !SKPeer.isHost) {
        SKPeer.leave();
        if (engine && engine.state.scene === 'dungeon') {
          Save.addCoins(engine.state.runCoins);
          Save.addPlayerXp(engine.state.kills * 2 + engine.state.stagesCleared * 25);
        }
        Audio.stopMusic();
        showSKScreen('screen-sk-menu');
        applyI18n();
        SKUI.toast(tr('hostLost', '⚠ انقطع المضيف — تم حفظ عملاتك!'));
        if (Audio) Audio.playMusic('menu');
        return;
      }
      SKUI.toast('⚠ ' + tr('peerLost', 'انقطع اتصال: ') + name);
      SKUI.refreshCurrencies();
    };
    SKPeer.onGoodbyeCb = function (peerId) {
      const pl = SKPeer.players[peerId];
      SKUI.toast('👋 ' + (pl ? pl.name : tr('aPlayer', 'لاعب')) + ' ' + tr('غادر الغرفة', 'left the room'));
    };
    SKPeer.onDownedCb = function (peerId) {
      const rp = engine && engine.state.remotePlayers.find(function (r) { return r.id === peerId; });
      if (rp) rp.downed = true;
      const pl = SKPeer.players[peerId];
      SKUI.toast('💀 ' + (pl ? pl.name : tr('aPlayer', 'لاعب')) + ' ' + tr('سقط — اقترب لإحيائه!', 'is down — get close to revive!'));
    };
    SKPeer.onReviveCb = function (targetId) {
      if (myPeerId() === targetId && engine) {
        engine.reviveMe();
        SKUI.toast(tr('أحياك صديقك!', 'Your friend revived you!'));
      }
      const rp = engine && engine.state.remotePlayers.find(function (r) { return r.id === targetId; });
      if (rp) rp.downed = false;
    };

    SKPeer.onMessage('pstates', function (fromId, msg) {
      if (!engine || !msg.players) return;
      const me = myPeerId();
      engine.state.remotePlayers = msg.players
        .filter(function (pl) { return pl.id !== me; })
        .map(function (pl) { return pl; });
    });
    SKPeer.onMessage('pstate', function (fromId, msg) {
      if (SKPeer.isHost) {
        SKPeer.sendGame({ t: 'pstates', players: collectPlayerStates() });
      }
    });
    SKPeer.onMessage('dmg', function (fromId, msg) {
      if (!SKPeer.isHost || !engine || !msg.id) return;
      const room = engine.currentRoom();
      if (!room) return;
      const e = room.enemies.find(function (x) { return x.netId === msg.id; });
      if (e) engine.damageEnemy(e, msg.dmg, !!msg.crit, 0, 0, { fromNet: true });
    });
    SKPeer.onMessage('esnap', function (fromId, msg) {
      if (!SKPeer.isHost && engine) engine.applyNetSnapshot(msg.enemies || []);
    });
    SKPeer.onMessage('edeath', function (fromId, msg) {
      if (SKPeer.isHost || !engine) return;
      const room = engine.currentRoom();
      if (room) {
        eng_dropLootFor(room, msg.x, msg.y);
        eng.state.dying.push({ type: msg.sprite, x: msg.x, y: msg.y, timer: 14, dur: 14 });
        eng.state.kills++;
      }
    });
    SKPeer.onMessage('stage', function (fromId, msg) {
      if (SKPeer.isHost || !engine) return;
      if (engine.state.buffChoices && engine.state.buffChoices.length) {
        engine.pickBuff(engine.state.buffChoices[Math.floor(Math.random() * engine.state.buffChoices.length)].id);
      }
      engine.state.pendingAdvance = false;
      if (typeof msg.worldIdx === 'number' && typeof msg.stageNum === 'number') {
        engine.enterStage(msg.worldIdx, msg.stageNum);
      }
    });
    SKPeer.onMessage('roomstate', function (fromId, msg) {
      if (SKPeer.isHost || !engine) return;
      const room = engine.currentRoom();
      if (room && typeof msg.locked === 'boolean') {
        room.locked = msg.locked;
        room.cleared = !!msg.cleared;
        room.portalActive = !!msg.portalActive;
      }
    });
  }

  function collectPlayerStates() {
    const st = engine.state;
    const me = myPeerId();
    const list = [{
      id: me,
      name: Save.data.playerName || tr('playerName', 'البطل'),
      level: Save.playerLevel(),
      heroId: st.player.heroId,
      skinId: st.player.skinId,
      x: st.player.x, y: st.player.y, aim: st.player.aim,
      hp: st.player.hp, maxHp: st.player.maxHp,
      downed: !!(st.downed)
    }];
    st.remotePlayers.forEach(function (rp) { list.push(rp); });
    return list;
  }

  function eng_dropLootFor(room, x, y) {
    const nCoins = 4 + Math.floor(Math.random() * 4);
    for (let i = 0; i < nCoins; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dd = 20 + Math.random() * 50;
      engine.state.orbs.push({ kind: 'coin', x: x + Math.cos(ang) * dd, y: y + Math.sin(ang) * dd, val: 2, life: 700 });
    }
    if (Math.random() < 0.4) {
      engine.state.orbs.push({ kind: 'energy', x: x + 20, y: y, val: 10, life: 700 });
    }
  }

  function peerTick() {
    if (!SKPeer || !SKPeer.started || !engine || engine.state.scene !== 'dungeon') return;
    peerFrame++;
    const room = engine.currentRoom();
    if (SKPeer.isHost) {
      room.enemies.forEach(function (e) { if (!e.netId) e.netId = 'E' + (++peerNetSeq); });
      if (peerFrame % 4 === 0 && room) {
        const enemies = room.enemies.map(function (e) {
          return { id: e.netId, type: e.type, x: Math.round(e.x), y: Math.round(e.y), hp: e.hp, elite: !!e.isElite, mini: !!e.isMini };
        });
        SKPeer.sendGame({ t: 'esnap', enemies: enemies });
      }
      if (peerFrame % 6 === 0) {
        SKPeer.sendGame({ t: 'pstates', players: collectPlayerStates() });
      }
      if (room && peerFrame % 30 === 0) {
        SKPeer.sendGame({ t: 'roomstate', locked: !!room.locked, cleared: !!room.cleared, portalActive: !!room.portalActive });
      }
    } else {
      if (peerFrame % 6 === 0 && engine.state.player) {
        const st = engine.state;
        SKPeer.sendGame({
          t: 'pstate',
          id: myPeerId(),
          name: Save.data.playerName,
          level: Save.playerLevel(),
          heroId: st.player.heroId,
          skinId: st.player.skinId,
          x: Math.round(st.player.x), y: Math.round(st.player.y),
          aim: Math.round(st.player.aim * 100) / 100,
          hp: st.player.hp, maxHp: st.player.maxHp,
          downed: !!st.downed
        });
      }
    }
  }

  function startPeerRun(payload) {
    Audio.unlock();
    Audio.playSfx('click');
    const eng = ensureEngine();
    showSKScreen('screen-sk-play');
    resizeCanvas();
    eng.state.autoAim = Save.data.settings.autoAim;
    eng.state.shakeEnabled = Save.data.settings.shake;
    eng.state.aimMode = Save.data.settings.aimMode || 'auto';
    eng.state.peerRole = SKPeer.isHost ? 'host' : 'guest';
    const meta = buildMeta(Save.data.selectedHero);
    meta.mode = 'stages';
    eng.startRun(Save.data.selectedHero, Save.data.permanentUpgrades, Save.data.selectedPet, 0, 0, null, (payload && payload.seed), Save.data.loadout, Save.data.selectedSkin[Save.data.selectedHero] || null, buildCosmetics(), meta);
    Save.addHeroRun(Save.data.selectedHero);
    activeBonusBuff = null;
    closeModal('sk-modal-friends');
    closeModal('sk-modal-pause');
    closeModal('sk-modal-end');
    startLoop();
    SKUI.ensureQuests();
    SKUI.toast(tr('peerRun', 'جولة تعاونية — حظاً موفقاً للجميع!'));
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && engine && engine.state.scene === 'dungeon' && !engine.state.paused && !engine.state.buffChoices) {
      engine.state.paused = true;
      openModal('sk-modal-pause');
    }
  });

  let batterySaverFrame = 0;
  let playAcc = 0;
  let playSaveCounter = 0;
  let peerNetSeq = 0;

  function loop(ts) {
    rafId = requestAnimationFrame(loop);
    if (Save.data.settings.batterySaver) {
      batterySaverFrame = (batterySaverFrame + 1) % 2;
      if (batterySaverFrame === 0) return;
    }
    drawMenuArt();

    if (!$('screen-sk-play') || !$('screen-sk-play').classList.contains('active') || !engine) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(80, ts - lastTs);
    lastTs = ts;
    acc += dt;

    // Gamepad support (standard mapping)
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads();
      const pad = pads && pads[0];
      if (pad) {
        const dz = 0.25;
        Input.touchMove.active = Math.abs(pad.axes[0]) > dz || Math.abs(pad.axes[1]) > dz;
        Input.touchMove.x = Math.abs(pad.axes[0]) > dz ? pad.axes[0] : 0;
        Input.touchMove.y = Math.abs(pad.axes[1]) > dz ? pad.axes[1] : 0;
        Input.touchButtons.fire = !!(pad.buttons[0] && pad.buttons[0].pressed);
        if (pad.buttons[1] && pad.buttons[1].pressed) Input.triggerEdge('dash');
        if (pad.buttons[2] && pad.buttons[2].pressed) Input.triggerEdge('skill');
        if (pad.buttons[3] && pad.buttons[3].pressed) Input.triggerEdge('swap');
        if (pad.buttons[5] && pad.buttons[5].pressed) Input.triggerEdge('interact');
        if (pad.buttons[9] && pad.buttons[9].pressed) Input.triggerEdge('pause');
      }
    }

    // وقت اللعب — ثانية كل 30 إطاراً تقريباً، يُحفظ كل 30 ثانية
    if (engine && (engine.state.scene === 'dungeon' || engine.state.scene === 'hub')) {
      playAcc++;
      if (playAcc >= 30) {
        playAcc = 0;
        Save.addPlaytime(1);
        playSaveCounter++;
        if (playSaveCounter >= 30) { playSaveCounter = 0; Save.save(); }
      }
    }

    peerTick();

    while (acc >= 33) {
      acc -= 33;
      const inp = Input.consumeState();
      SKUI.tick(inp);
      if (inp.pause && engine.state.scene !== 'gameover' && engine.state.scene !== 'victory') {
        engine.state.paused = !engine.state.paused;
        if (engine.state.paused) openModal('sk-modal-pause');
        else closeModal('sk-modal-pause');
      }
      const wmx = (inp.mouseX - layout.ox) / Math.max(0.01, layout.scale);
      const wmy = (inp.mouseY - layout.oy) / Math.max(0.01, layout.scale);
      engine.step(inp, wmx, wmy);
    }

    engine.state.lowFx = !!Save.data.settings.batterySaver; // fewer particles/decor in battery-saver mode
    layout = DL.renderSK(ctx, engine, canvas.width, canvas.height, Save.data.settings.lang || 'ar');
    engine.state._view = layout;

    // Victory confetti
    if (engine.state.scene === 'victory' && confettiParticles.length > 0) {
      confettiParticles.forEach(function (c) {
        c.x += c.vx; c.y += c.vy;
        if (c.y > canvas.height) { c.y = -10; c.x = Math.random() * canvas.width; }
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x, c.y, c.sz, c.sz);
      });
    }

    updateHUD();
  }

  function startLoop() {
    if (!rafId) rafId = requestAnimationFrame(loop);
  }

  /* ---------------- Touch Joysticks ---------------- */
  function bindTouchStick(el, nubEl, onMove, onEnd) {
    if (!el) return;
    let activeId = null;
    const maxR = 34;
    function update(t) {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let dx = t.clientX - cx;
      let dy = t.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
      nubEl.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      onMove(dx / maxR, dy / maxR);
    }
    el.addEventListener('touchstart', function (e) {
      if (activeId !== null) return;
      if (!e.changedTouches || !e.changedTouches[0]) return;
      const t = e.changedTouches[0];
      activeId = t.identifier;
      update(t);
    }, { passive: true });
    el.addEventListener('touchmove', function (e) {
      for (const t of e.changedTouches) {
        if (t.identifier === activeId) update(t);
      }
    }, { passive: true });
    function end(e) {
      for (const t of e.changedTouches) {
        if (t.identifier === activeId) {
          activeId = null;
          nubEl.style.transform = '';
          onEnd();
        }
      }
    }
    el.addEventListener('touchend', end, { passive: true });
    el.addEventListener('touchcancel', end, { passive: true });
  }

  /* ---------------- Boot ---------------- */
  function init() {
    canvas = $('sk-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    miniCanvas = $('sk-minimap');
    miniCtx = miniCanvas ? miniCanvas.getContext('2d') : null;
    menuBgCanvas = $('sk-menu-bg');
    menuHeroCanvas = $('sk-menu-hero');

    function sizeBg() {
      if (menuBgCanvas) {
        const dpr = Math.min(1.5, window.devicePixelRatio || 1);
        menuBgCanvas.width = Math.round(window.innerWidth * dpr);
        menuBgCanvas.height = Math.round(window.innerHeight * dpr);
        lobbyStatic = null;
      }
      resizeCanvas();
    }
    window.addEventListener('resize', sizeBg);
    sizeBg();

    Input.attach(window, canvas);
    if (Art) Art.load();
    syncAudioSettings();
    applyI18n();
    if (SKUI) SKUI.bind();
    refreshResumeButton();
    setupPeerRelay();

    // أول تشغيل: إدخال الاسم قبل أي شيء
    if (!Save.data.playerName) {
      setTimeout(function () { SKUI.openNameModal(true); }, 600);
    }

    // الخريطة المصغرة: النقر يكبرها مع مفتاح الرموز
    const mini = $('sk-minimap');
    if (mini) {
      mini.style.cursor = 'pointer';
      mini.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        if (engine && engine.state.dungeon) SKUI.openBigMap();
      });
    }

    // زر الرجوع في أندرويد: إيقاف مؤقت داخل الجولة قبل الخروج
    window.DLBack = function () {
      if (!engine) return false;
      if (engine.state.scene === 'dungeon' && !engine.state.paused && !engine.state.buffChoices && !engine.state.downed) {
        engine.state.paused = true;
        openModal('sk-modal-pause');
        return true;
      }
      return false;
    };

    // استعادة حساب جوجل المحفوظ داخل التطبيق (إن وُجد جسر أندرويد)
    if (typeof window.AndroidAuth !== 'undefined' && window.AndroidAuth.getSavedAccount) {
      try {
        const saved = window.AndroidAuth.getSavedAccount();
        if (saved) {
          const acc = JSON.parse(saved);
          if (acc && acc.sub) Save.setAccount('google', acc);
        }
      } catch (e) {}
    }

    // نتيجة تسجيل الدخول بجوجل (تستدعيها نافذة الأندرويد الأصلية)
    window.onGoogleSignedIn = function (res) {
      if (!res) return;
      if (res.error) {
        if (res.error === 'not_configured') {
          SKUI.toast(tr('googleNotConfigured', 'أضف معرف عميل جوجل أولاً — راجع SETUP.md'));
        } else {
          SKUI.toast('⚠ ' + res.error);
        }
        return;
      }
      Save.setAccount('google', { sub: res.sub, name: res.name, picture: res.picture });
      SKUI.toast(tr('googleWelcome', 'أهلاً ') + (res.name || '') + ' — ' + tr('progressSafe', 'تقدمك محفوظ ✓'));
      if (SKUI.openProfile) SKUI.openProfile();
    };

    // تسجيل الدخول عبر جوجل متاح فقط داخل تطبيق أندرويد (Credential bridge)
    const authBtnWrap = $('sk-google-login-wrap');
    if (authBtnWrap) {
      authBtnWrap.classList.toggle('hidden', typeof window.AndroidAuth === 'undefined');
    }
    // Probe for server features — duel & leaderboard stay hidden until a real server answers
    if (location.protocol.startsWith('http')) {
      fetch('/api/cloud/ping', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (info) {
          DL.SKServerInfo = info || {};
          if (info && info.duelCapable) SKUI.toast(tr('duelReady', 'Duel server available!'));
          if (info && info.leaderboard) {
            const encTile = document.createElement('button');
            encTile.id = 'sk-nav-community';
            encTile.className = 'sk-nav-tile gold';
            encTile.type = 'button';
            encTile.innerHTML = '🌍 <span>' + tr('leaderboardTile', 'الترتيب') + '</span>';
            encTile.addEventListener('click', function () { SKUI.openCommunity(); });
            const grid = document.querySelector('.sk-nav-grid');
            if (grid) grid.appendChild(encTile);
          }
        })
        .catch(function () { /* no server — community features stay hidden */ });
    }

    // Start menu background animation immediately
    startLoop();

    // Debug/QA hook (read-only accessor to the live engine instance)
    try {
      window.SK_DEBUG = {
        get engine() { return engine; },
        get input() { return Input; }
      };
    } catch (e) {}

    // Wire Menu Buttons
    const on = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', fn); };
    on('sk-btn-play', enterHubScreen);
    on('sk-btn-quick', () => startDungeonRun(0));
    on('sk-btn-lan', () => { Audio.playSfx('click'); openLanModal(); });
    on('sk-btn-heroes', () => { Audio.playSfx('click'); SKUI.openShop('heroes'); });
    on('sk-btn-settings', () => { Audio.playSfx('click'); openSettings(); });
    on('sk-btn-shop', () => { Audio.playSfx('click'); SKUI.openShop('weapons'); });
    on('sk-btn-credits', () => { Audio.playSfx('click'); openModal('sk-modal-credits'); });
    // New-UI navigation grid (classic screens are retired)
    const shopNav = [
      ['sk-nav-weapons', 'weapons', null],
      ['sk-nav-skins', 'skins', null],
      ['sk-nav-daily', 'daily', null],
      ['sk-nav-quests', null, () => SKUI.openQuests()],
      ['sk-nav-achievements', null, () => SKUI.openAchievements()],
      ['sk-nav-workshop', null, () => SKUI.openWorkshop()],
      ['sk-nav-modes', null, () => SKUI.openModes()],
      ['sk-nav-profile', null, () => SKUI.openProfile()],
      ['sk-nav-friends', null, () => SKUI.openFriends()],
      ['sk-nav-encyclopedia', null, () => SKUI.openEncyclopedia('enemies')],
      ['sk-nav-stats', null, () => SKUI.openStats()]
    ];
    shopNav.forEach(function (item) {
      on(item[0], () => {
        Audio.playSfx('click');
        const dr = $('sk-drawer');
        if (dr && dr.contains($(item[0]))) dr.classList.add('hidden');
        if (item[2]) item[2]();
        else SKUI.openShop(item[1]);
      });
    });
    // Hero cycle arrows (character card) — only cycles through unlocked heroes
    const unlockedHeroes = () => Data.HEROES.filter((h) => h.unlockCost === 0 || (Save.data.characterUnlocks || []).indexOf(h.id) >= 0);
    const cycleHero = (dirn) => {
      const list = unlockedHeroes();
      if (list.length < 2) return;
      let idx = list.findIndex((h) => h.id === Save.data.selectedHero);
      idx = (idx + dirn + list.length) % list.length;
      Save.data.selectedHero = list[idx].id;
      Save.save();
      if (DL.SKGameAPI && DL.SKGameAPI.onHeroChanged) DL.SKGameAPI.onHeroChanged();
      applyI18n();
      Audio.playSfx('swap');
    };
    on('sk-hero-prev', (ev) => { ev.stopPropagation(); cycleHero(1); });
    on('sk-hero-next', (ev) => { ev.stopPropagation(); cycleHero(-1); });
    // Drawer with the secondary tabs
    const drawer = $('sk-drawer');
    const moreBtn = $('sk-btn-more');
    const toggleDrawer = (force) => {
      if (!drawer) return;
      const show = force !== undefined ? force : drawer.classList.contains('hidden');
      drawer.classList.toggle('hidden', !show);
      if (moreBtn) moreBtn.setAttribute('aria-expanded', show ? 'true' : 'false');
      if (show) Audio.playSfx('click');
    };
    on('sk-btn-more', () => toggleDrawer());
    on('sk-nav-settings', () => { Audio.playSfx('click'); openSettings(); });
    // close the drawer when a drawer tab is used or when tapping outside it
    document.addEventListener('pointerdown', (ev) => {
      if (!drawer || drawer.classList.contains('hidden')) return;
      if (drawer.contains(ev.target) || (moreBtn && moreBtn.contains(ev.target))) return;
      toggleDrawer(false);
    });
    on('sk-btn-lang', () => {
      Save.setSetting('lang', Save.data.settings.lang === 'ar' ? 'en' : 'ar');
      applyI18n();
      Audio.playSfx('click');
    });
    // Updates button + patch-notes modal (نظام التحديثات)
    on('sk-btn-updates', () => { Audio.playSfx('click'); if (SKUI.openUpdates) SKUI.openUpdates(); });
    if (SKUI.bindUpdatesModal) SKUI.bindUpdatesModal();
    if (DL.Updates && DL.Updates.init) DL.Updates.init();

    // Pause & End Buttons
    on('sk-btn-pause', () => {
      if (!engine) return;
      engine.state.paused = true;
      openModal('sk-modal-pause');
    });
    on('sk-btn-resume', () => { if (engine) engine.state.paused = false; closeModal('sk-modal-pause'); });
    on('sk-btn-pause-settings', openSettings);
    on('sk-btn-pause-hub', enterHubScreen);
    on('sk-btn-pause-menu', () => { saveRunSnapshot(); Audio.playMusic('menu'); closeModal('sk-modal-pause'); showSKScreen('screen-sk-menu'); applyI18n(); refreshResumeButton(); });
    on('sk-btn-resume-run', () => { closeModal('sk-modal-end'); resumeRunSnapshot(); });
    on('sk-btn-delete-account', () => {
      const step1 = confirm(tr('delAcc1', 'This permanently deletes ALL player data. Are you sure?'));
      if (!step1) return;
      const step2 = confirm(tr('delAcc2', 'Final confirm: press OK to wipe. No undo!'));
      if (!step2) return;
      deleteAllData();
    });
    on('sk-btn-retry', () => startDungeonRun(0));
    on('sk-btn-ngplus', () => startDungeonRun((engine ? engine.state.newGamePlus : 0) + 1));
    on('sk-btn-end-hub', enterHubScreen);
    on('sk-btn-end-menu', () => {
      Audio.stopMusic();
      closeModal('sk-modal-end');
      showSKScreen('screen-sk-menu');
      applyI18n();
      if (Audio) Audio.playMusic('menu');
    });
    on('sk-btn-close-npc', () => closeModal('sk-modal-npc'));
    on('sk-btn-close-credits', () => closeModal('sk-modal-credits'));
    on('sk-btn-close-lan', () => { clearInterval(lanTimer); closeModal('sk-modal-lan'); });
    on('sk-btn-lan-host', () => {
      clearInterval(lanTimer);
      closeModal('sk-modal-lan');
      if (coop && location.protocol.startsWith('http')) {
        const pname = (DL.Save && DL.Save.data && DL.Save.data.name) || 'Host';
        const seed = Math.floor(Math.random() * 999999);
        coop.host(pname, Save.data.selectedHero, seed, function (info) {
          startCoopRun(info.seed);
        });
      } else {
        SKUI.toast(tr('lanNeedsServer', 'LAN requires the local server'));
      }
    });

    // Dual weapon slot tap
    on('sk-slot-0', () => Input.triggerEdge('slot0'));
    on('sk-slot-1', () => Input.triggerEdge('slot1'));

    // Touch controls
    bindTouchStick($('sk-stick'), $('sk-nub'),
      (x, y) => { Input.touchMove.active = true; Input.touchMove.x = x; Input.touchMove.y = y; },
      () => { Input.touchMove.active = false; Input.touchMove.x = 0; Input.touchMove.y = 0; }
    );
    const fireBtn = $('sk-btn-fire');
    if (fireBtn) {
      fireBtn.addEventListener('touchstart', (e) => { e.preventDefault(); Input.touchButtons.fire = true; });
      fireBtn.addEventListener('touchend', () => { Input.touchButtons.fire = false; });
      fireBtn.addEventListener('mousedown', () => { Input.touchButtons.fire = true; });
      fireBtn.addEventListener('mouseup', () => { Input.touchButtons.fire = false; });
    }
    on('sk-btn-skill', () => Input.triggerEdge('skill'));
    on('sk-btn-dash', () => Input.triggerEdge('dash'));
    on('sk-btn-swap', () => Input.triggerEdge('swap'));
    on('sk-btn-interact', () => Input.triggerEdge('interact'));

    // Settings toggles
    function openSettings() {
      $('sk-set-music').checked = !!Save.data.settings.music;
      $('sk-set-sfx').checked = !!Save.data.settings.sfx;
      $('sk-set-vib').checked = !!Save.data.settings.vibration;
      $('sk-set-shake').checked = !!Save.data.settings.shake;
      $('sk-set-autoaim').checked = !!Save.data.settings.autoAim;
      $('sk-set-battery').checked = !!Save.data.settings.batterySaver;
      $('sk-set-colorblind').checked = !!Save.data.settings.colorblind;
      if ($('sk-set-btn-scale')) $('sk-set-btn-scale').value = Math.round((Save.data.uiLayout.scale || 1) * 100);
      const mode = Save.data.settings.aimMode || 'auto';
      document.querySelectorAll('#sk-aim-mode .sk-seg-btn').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-mode') === mode);
      });
      openModal('sk-modal-settings');
    }
    on('sk-btn-close-settings', () => closeModal('sk-modal-settings'));
    const close2 = $('sk-btn-settings-close-2');
    if (close2) close2.addEventListener('click', function () { closeModal('sk-modal-settings'); });
    const bindSet = (id, key, cb) => {
      const el = $(id);
      if (el) el.addEventListener('change', () => { Save.setSetting(key, el.checked); if (cb) cb(el.checked); });
    };
    bindSet('sk-set-music', 'music', () => syncAudioSettings());
    bindSet('sk-set-sfx', 'sfx', () => syncAudioSettings());
    bindSet('sk-set-vib', 'vibration');
    bindSet('sk-set-shake', 'shake', (v) => { if (engine) engine.state.shakeEnabled = v; });
    bindSet('sk-set-autoaim', 'autoAim', (v) => { if (engine) engine.state.autoAim = v; });
    bindSet('sk-set-battery', 'batterySaver');
    bindSet('sk-set-colorblind', 'colorblind', function (v) {
      document.getElementById('sk-canvas').style.filter = v ? 'saturate(0.85) contrast(1.12) brightness(1.06)' : '';
    });
    // Button layout editor
    const editBtn = $('sk-btn-layout-edit');
    if (editBtn) {
      editBtn.addEventListener('click', function () {
        setLayoutEditing(!layoutEditing);
        editBtn.textContent = layoutEditing ? tr('layoutDone', 'تم — حفظ') : tr('layoutEdit', 'تخصيص الأزرار');
        if (!layoutEditing) applyButtonLayout();
        else SKUI.toast(tr('layoutHint', 'Drag buttons, then close. Scale applies live.'));
      });
    }
    const scaleSlider = $('sk-set-btn-scale');
    if (scaleSlider) {
      scaleSlider.addEventListener('input', function () {
        Save.data.uiLayout.scale = Number(scaleSlider.value) / 100;
        Save.save();
        applyButtonLayout();
      });
    }
    applyButtonLayout();
    document.querySelectorAll('#sk-aim-mode .sk-seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        const mode = b.getAttribute('data-mode');
        Save.setSetting('aimMode', mode);
        if (engine) engine.state.aimMode = mode;
        document.querySelectorAll('#sk-aim-mode .sk-seg-btn').forEach(function (o) {
          o.classList.toggle('active', o === b);
        });
        Audio.playSfx('click');
      });
    });

    // Start menu music gently on first interaction
    window.addEventListener('pointerdown', function onceUnlock() {
      Audio.unlock();
      if ($('screen-sk-menu').classList.contains('active')) Audio.playMusic('menu');
      window.removeEventListener('pointerdown', onceUnlock);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
