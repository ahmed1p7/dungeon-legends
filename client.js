'use strict';

/* ============================================================
   Dungeon Legends — عميل اللعبة
   يدير الشاشات، الإدخال، الرسم، الصوت، الحفظ، ووضعي الأوفلاين/الجماعي.
   ============================================================ */

(function () {
  const $ = (id) => document.getElementById(id);
  const DL = window.DL;

  const Save = DL.Save;
  const Pixel = DL.Pixel;               /* طبقة الرسم البكسلي (fallback هندسي إن غابت) */
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const stickEl = $('stick');
  const nubEl = $('nub');

  const TICK_MS = DL.TICK_MS || 33;
  const isTouchDevice = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    ('ontouchstart' in window);

  const state = {
    screen: 'menu',
    mode: null,              /* 'offline' | 'online' */
    session: null,           /* OfflineSession */
    online: null,            /* OnlineClient */
    gameState: null,
    paused: false,
    running: false,
    raf: null,
    lastFrame: 0,
    acc: 0,
    input: { x: 0, y: 0, aim: 0, fire: false, skill: false },
    keys: {},
    mouseDown: false,
    mouseX: 0,
    mouseY: 0,
    mouseSeen: false,
    touch: { stickActive: false, fire: false, skill: false, aimActive: false, aimX: 0, aimY: 0 },
    stickX: 0,
    stickY: 0,
    heroId: Save.data.hero || 'knight',
    weaponId: Save.data.weapon || 0,
    lastCoins: 0,
    runRecorded: false,
    lastWave: 0,
    lastHp: 0,
    gameOverShown: false,
    connecting: false,
    settingsOpenFrom: null,
    waveBannerTimer: null,
    lastShotSfx: 0,
    lastHurtSfx: 0,
    audioCtx: null
  };

  /* ============================================================
     أدوات عامة
     ============================================================ */

  function showScreen(name) {
    console.log('[TRACE] showScreen(' + name + ')\n' + new Error().stack);
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    const el = $('screen-' + name);
    if (el) el.classList.add('active');
    state.screen = name;
    updateBackBridge();
  }

  function toast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), ms || 2400);
  }

  function showOverlay(id) {
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }

  function hideOverlay(id) {
    const el = $(id);
    if (el) el.classList.add('hidden');
  }

  function refreshMenu() {
    $('menu-coins').textContent = '◈ ' + Save.data.coins;
    $('menu-best').textContent = 'أفضل موجة: ' + Save.data.bestWave;
    $('btn-update').classList.toggle('hidden', !window.AndroidUpdate);
  }

  /* ============================================================
     الصوت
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
      case 'shot': tone(320, 0.06, 'square', 0.025, 150); break;
      case 'hit': tone(120, 0.07, 'sawtooth', 0.03, 70); break;
      case 'coin': tone(880, 0.09, 'sine', 0.04, 1320); break;
      case 'skill': tone(300, 0.25, 'sine', 0.05, 900); break;
      case 'hurt': tone(160, 0.14, 'sawtooth', 0.05, 80); break;
      case 'wave': tone(440, 0.15, 'triangle', 0.04, 660); break;
      case 'death': tone(220, 0.5, 'sawtooth', 0.05, 50); break;
      case 'click': tone(520, 0.05, 'sine', 0.02); break;
      default: break;
    }
  }

  function vibrate(ms) {
    if (!Save.data.settings.vibration) return;
    if (navigator.vibrate) {
      try { navigator.vibrate(ms); } catch (e) { /* تجاهل */ }
    }
  }

  /* ============================================================
     الإعدادات
     ============================================================ */

  function syncSettingsUI() {
    $('set-sound').checked = !!Save.data.settings.sound;
    $('set-autoaim').checked = !!Save.data.settings.autoAim;
    $('set-vibration').checked = !!Save.data.settings.vibration;
  }

  function openSettings(from) {
    state.settingsOpenFrom = from || null;
    syncSettingsUI();
    showOverlay('overlay-settings');
  }

  function closeSettings() {
    hideOverlay('overlay-settings');
    state.settingsOpenFrom = null;
  }

  function bindSettings() {
    $('btn-settings').onclick = () => { sfx('click'); openSettings('menu'); };
    $('btn-pause-settings').onclick = () => { sfx('click'); openSettings('pause'); };
    $('btn-close-settings').onclick = () => { sfx('click'); closeSettings(); };

    $('set-sound').onchange = (e) => Save.setSetting('sound', e.target.checked);
    $('set-autoaim').onchange = (e) => Save.setSetting('autoAim', e.target.checked);
    $('set-vibration').onchange = (e) => Save.setSetting('vibration', e.target.checked);
  }

  /* ============================================================
     شاشة الإعداد: الأبطال والأسلحة
     ============================================================ */

  function buildSetup() {
    const heroList = $('hero-list');
    heroList.innerHTML = '';
    DL.HERO_LIST.forEach((h) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hero-card' + (h.id === state.heroId ? ' selected' : '');
      b.innerHTML =
        '<span class="hero-dot" style="background:' + h.color + '"></span>' +
        '<span class="hero-name">' + h.name + '</span>' +
        '<span class="hero-title">' + h.title + '</span>' +
        '<span class="hero-hp">' + '♥'.repeat(h.hp) + '</span>' +
        '<span class="hero-skill">' + h.skill.name + '</span>';
      b.onclick = () => {
        state.heroId = h.id;
        Save.data.hero = h.id;
        Save.save();
        sfx('click');
        buildSetup();
      };
      heroList.appendChild(b);
    });

    const hero = DL.HEROES[state.heroId];
    $('hero-skill').textContent = hero.skill.name + ': ' + hero.skill.desc;

    const weaponList = $('weapon-list');
    weaponList.innerHTML = '';
    DL.WEAPONS.forEach((w) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'weapon-chip' + (w.id === state.weaponId ? ' selected' : '');
      b.textContent = w.name;
      b.title = w.name;
      b.onclick = () => {
        state.weaponId = w.id;
        Save.data.weapon = w.id;
        Save.save();
        sfx('click');
        buildSetup();
      };
      weaponList.appendChild(b);
    });

    const w = DL.WEAPONS[state.weaponId] || DL.WEAPONS[0];
    $('weapon-info').textContent =
      'الضرر ' + w.damage + ' · المقذوفات ' + w.pellets + ' · معدل الإطلاق ' + w.cooldown + ' مللي ثانية';
  }

  function openSetup(mode) {
    state.mode = mode;
    const online = mode === 'online';
    $('setup-title').textContent = online ? 'اللعب الجماعي — اختر بطلك' : 'اللعب الفردي — اختر بطلك';
    $('online-fields').classList.toggle('hidden', !online);
    $('btn-start').classList.toggle('hidden', online);
    $('setup-hint').textContent = online
      ? 'أدخل اسمك وعنوان الخادم، ثم أنشئ غرفة أو انضم إليها'
      : 'اختر بطلك وسلاحك ثم اضغط دخول الدنجن';
    $('online-status').textContent = '';
    $('online-status').className = 'status-line';

    if (online) {
      $('player-name').value = Save.data.lastName || '';
      if (!$('server-host').value) {
        $('server-host').value = location.host && location.host.indexOf(':') > 0
          ? location.host
          : '192.168.1.10:8080';
      }
    }

    buildSetup();
    showScreen('setup');
  }

  /* ============================================================
     شاشة التحميل
     ============================================================ */

  const TIPS = [
    'العملات التي تجمعها تُحفظ في رصيدك الدائم.',
    'المهارة لها فترة تهدئة — استخدمها في اللحظات الحرجة.',
    'كل خمس موجات يظهر زعيم جديد.',
    'التقط القلوب لاستعادة الصحة.',
    'المارق سريع، والحارس صبور — اختر ما يناسب أسلوبك.'
  ];

  function showLoading(title, cb) {
    const overlay = $('overlay-loading');
    const fill = $('load-fill');
    $('loading-world').textContent = title || DL.WORLDS[0].name;
    $('loading-tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
    fill.style.width = '0%';
    overlay.classList.remove('hidden');

    let p = 0;
    const timer = setInterval(() => {
      p += 8 + Math.random() * 14;
      if (p >= 100) {
        p = 100;
        clearInterval(timer);
        setTimeout(() => {
          overlay.classList.add('hidden');
          if (cb) cb();
        }, 180);
      }
      fill.style.width = Math.min(100, p) + '%';
    }, 90);
  }

  /* ============================================================
     بدء اللعب الفردي
     ============================================================ */

  function startOffline() {
    if (state.connecting) return;
    sfx('click');
    showLoading(DL.WORLDS[0].name, () => {
      disposeSessions();
      state.mode = 'offline';
      state.session = new DL.OfflineSession({ classId: state.heroId, weaponId: state.weaponId });
      state.gameState = state.session.getState();
      state.lastCoins = 0;
      state.runRecorded = false;
      state.gameOverShown = false;
      state.paused = false;
      state.lastWave = 0;
      state.lastHp = 0;
      resetInput();
      showScreen('game');
      startLoop();
    });
  }

  function disposeSessions() {
    if (state.online) { state.online.dispose(); state.online = null; }
    if (state.session) { state.session.dispose(); state.session = null; }
  }

  /* ============================================================
     اللوب الرئيسي
     ============================================================ */

  function startLoop() {
    stopLoop();
    state.running = true;
    state.lastFrame = performance.now();
    state.acc = 0;

    const frame = (ts) => {
      if (!state.running) return;

      const dt = Math.min(120, ts - state.lastFrame);
      state.lastFrame = ts;

      computeInput();

      if (!state.paused) {
        if (state.mode === 'offline' && state.session) {
          state.acc += dt;
          let steps = 0;
          while (state.acc >= TICK_MS && steps < 5) {
            state.session.step();
            state.acc -= TICK_MS;
            steps++;
          }
          state.session.setInput(state.input);
          state.gameState = state.session.getState();
          syncOfflineProgress();
        } else if (state.mode === 'online' && state.online) {
          state.online.setInput(state.input);
        }
      }

      render(state.gameState);
      updateHud(state.gameState);
      state.raf = requestAnimationFrame(frame);
    };

    state.raf = requestAnimationFrame(frame);
  }

  function stopLoop() {
    state.running = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = null;
  }

  function syncOfflineProgress() {
    const g = state.gameState;
    if (!g || !g.players.length) return;
    const me = g.players[0];

    if (me.coins > state.lastCoins) {
      Save.addCoins(me.coins - state.lastCoins);
      sfx('coin');
      state.lastCoins = me.coins;
      refreshMenu();
    }

    if (g.wave !== state.lastWave) {
      state.lastWave = g.wave;
      showWaveBanner(g.wave, g.world.name);
      sfx('wave');
    }

    if (me.hp < state.lastHp) {
      sfx('hurt');
      vibrate(40);
    }
    state.lastHp = me.hp;

    if (g.status === 'defeat' && !state.gameOverShown) {
      state.gameOverShown = true;
      showGameOver();
    }
  }

  function showWaveBanner(wave, worldName) {
    const el = $('wave-banner');
    el.textContent = 'الموجة ' + wave + ' — ' + worldName;
    el.classList.add('show');
    clearTimeout(state.waveBannerTimer);
    state.waveBannerTimer = setTimeout(() => el.classList.remove('show'), 1600);
  }

  /* ============================================================
     الإدخال
     ============================================================ */

  function resetInput() {
    state.keys = {};
    state.mouseDown = false;
    state.touch.fire = false;
    state.touch.skill = false;
    state.touch.stickActive = false;
    state.touch.aimActive = false;
    state.stickX = 0;
    state.stickY = 0;
    nubEl.style.transform = '';
    state.input = { x: 0, y: 0, aim: 0, fire: false, skill: false };
  }

  function localPlayer() {
    const g = state.gameState;
    if (!g) return null;
    if (state.mode === 'online' && state.online) {
      return g.players.find((p) => p.id === state.online.playerId) || null;
    }
    return g.players[0] || null;
  }

  function nearestEnemyAngle(p) {
    const g = state.gameState;
    if (!g || !p) return state.input.aim;
    let best = null;
    let bestD = Infinity;
    for (const e of g.enemies) {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (!best) return state.input.aim;
    return Math.atan2(best.y - p.y, best.x - p.x);
  }

  function computeInput() {
    if (state.screen !== 'game') return;

    let x = 0;
    let y = 0;
    if (state.keys.w || state.keys.arrowup) y -= 1;
    if (state.keys.s || state.keys.arrowdown) y += 1;
    if (state.keys.a || state.keys.arrowleft) x -= 1;
    if (state.keys.d || state.keys.arrowright) x += 1;

    if (state.touch.stickActive) {
      x = state.stickX;
      y = state.stickY;
    }

    const d = Math.hypot(x, y);
    if (d > 1) { x /= d; y /= d; }

    let aim = state.input.aim;
    const me = localPlayer();
    if (state.touch.aimActive) {
      if (me) aim = Math.atan2(state.touch.aimY - me.y, state.touch.aimX - me.x);
    } else if (Save.data.settings.autoAim && (isTouchDevice || !state.mouseSeen)) {
      aim = nearestEnemyAngle(me);
    } else if (state.mouseSeen && me) {
      aim = Math.atan2(state.mouseY - me.y, state.mouseX - me.x);
    }

    const fire = !!(state.keys[' '] || state.mouseDown || state.touch.fire);
    const skill = !!(state.keys.e || state.touch.skill);

    state.input.x = x;
    state.input.y = y;
    state.input.aim = aim;
    state.input.fire = fire;
    state.input.skill = skill;

    if (fire && performance.now() - state.lastShotSfx > 110) {
      state.lastShotSfx = performance.now();
      sfx('shot');
    }
    if (skill && me && me.skillCd === 0) sfx('skill');
  }

  function canvasPos(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width * 800,
      y: (e.clientY - r.top) / r.height * 600
    };
  }

  function bindInput() {
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      state.keys[k] = true;
      if (k === 'p' || k === 'escape') {
        if (state.screen === 'game') {
          e.preventDefault();
          if (state.paused) resumeGame(); else pauseGame();
        }
      }
      if (k === ' ' && state.screen === 'game') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      state.keys[e.key.toLowerCase()] = false;
    });

    canvas.addEventListener('mousemove', (e) => {
      const p = canvasPos(e);
      state.mouseX = p.x;
      state.mouseY = p.y;
      state.mouseSeen = true;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (state.screen !== 'game') return;
      state.mouseDown = true;
      const p = canvasPos(e);
      state.mouseX = p.x;
      state.mouseY = p.y;
      state.mouseSeen = true;
      e.preventDefault();
    });
    window.addEventListener('mouseup', () => { state.mouseDown = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    /* التصويب بالسحب على الساحة (للمس) */
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      const p = canvasPos(e);
      state.touch.aimActive = true;
      state.touch.aimX = p.x;
      state.touch.aimY = p.y;
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* تجاهل */ }
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || !state.touch.aimActive) return;
      const p = canvasPos(e);
      state.touch.aimX = p.x;
      state.touch.aimY = p.y;
    });
    const endAim = () => { state.touch.aimActive = false; };
    canvas.addEventListener('pointerup', endAim);
    canvas.addEventListener('pointercancel', endAim);

    /* عصا الحركة */
    function stickAt(e) {
      const r = stickEl.getBoundingClientRect();
      let dx = e.clientX - r.left - r.width / 2;
      let dy = e.clientY - r.top - r.height / 2;
      const max = r.width / 2 - 10;
      const d = Math.hypot(dx, dy);
      if (d > max) { dx = dx / d * max; dy = dy / d * max; }
      state.stickX = dx / max;
      state.stickY = dy / max;
      nubEl.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    }

    stickEl.addEventListener('pointerdown', (e) => {
      state.touch.stickActive = true;
      if (stickEl.setPointerCapture) {
        try { stickEl.setPointerCapture(e.pointerId); } catch (err) { /* تجاهل */ }
      }
      stickAt(e);
      e.preventDefault();
    });
    stickEl.addEventListener('pointermove', (e) => {
      if (state.touch.stickActive) stickAt(e);
    });
    const stickEnd = () => {
      state.touch.stickActive = false;
      state.stickX = 0;
      state.stickY = 0;
      nubEl.style.transform = '';
    };
    stickEl.addEventListener('pointerup', stickEnd);
    stickEl.addEventListener('pointercancel', stickEnd);
    stickEl.addEventListener('pointerleave', () => { if (state.touch.stickActive) stickEnd(); });

    const fireBtn = $('fire');
    const skillBtn = $('skill');
    fireBtn.addEventListener('pointerdown', (e) => {
      state.touch.fire = true;
      if (fireBtn.setPointerCapture) {
        try { fireBtn.setPointerCapture(e.pointerId); } catch (err) { /* تجاهل */ }
      }
      e.preventDefault();
    });
    const fireEnd = () => { state.touch.fire = false; };
    fireBtn.addEventListener('pointerup', fireEnd);
    fireBtn.addEventListener('pointercancel', fireEnd);
    fireBtn.addEventListener('pointerleave', fireEnd);

    skillBtn.addEventListener('pointerdown', (e) => {
      state.touch.skill = true;
      e.preventDefault();
    });
    const skillEnd = () => { state.touch.skill = false; };
    skillBtn.addEventListener('pointerup', skillEnd);
    skillBtn.addEventListener('pointercancel', skillEnd);
    skillBtn.addEventListener('pointerleave', skillEnd);
  }

  /* ============================================================
     الإيقاف المؤقت والخروج
     ============================================================ */

  function pauseGame() {
    if (state.screen !== 'game' || state.paused) return;
    state.paused = true;
    const g = state.gameState;
    const me = localPlayer();
    $('pause-stats').innerHTML =
      '<div class="stat-item"><b>' + (g ? g.wave : 1) + '</b><span>الموجة</span></div>' +
      '<div class="stat-item"><b>' + (me ? me.coins : 0) + '</b><span>عملات الجولة</span></div>' +
      '<div class="stat-item"><b>' + (g ? g.kills : 0) + '</b><span>قتلى</span></div>' +
      '<div class="stat-item"><b>' + (me ? me.hp + '/' + me.maxHp : '0') + '</b><span>الصحة</span></div>';
    $('pause-note').textContent = state.mode === 'online'
      ? 'المباراة مستمرة على الخادم أثناء الإيقاف المؤقت.'
      : 'تقدمك محفوظ تلقائياً.';
    showOverlay('overlay-pause');
    Save.save();
  }

  function resumeGame() {
    state.paused = false;
    hideOverlay('overlay-pause');
    hideOverlay('overlay-settings');
    state.lastFrame = performance.now();
    state.acc = 0;
  }

  function exitRun() {
    hideOverlay('overlay-pause');
    hideOverlay('overlay-settings');
    stopLoop();
    recordRunIfNeeded();
    disposeSessions();
    state.mode = null;
    state.gameState = null;
    state.paused = false;
    refreshMenu();
    showScreen('menu');
  }

  function recordRunIfNeeded() {
    if (state.runRecorded) return;
    const g = state.gameState;
    if (!g || !g.players.length) return;
    const me = localPlayer();
    if (!me) return;
    if (state.mode === 'offline') {
      Save.recordRun(g.wave, me.kills || 0, 0);
      state.runRecorded = true;
    }
  }

  function showGameOver() {
    stopLoop();
    const g = state.gameState;
    const me = localPlayer();
    const wave = g ? g.wave : 1;
    const kills = me ? me.kills || 0 : 0;
    const coins = me ? me.coins || 0 : 0;

    if (state.mode === 'offline') {
      Save.recordRun(wave, kills, 0);
      state.runRecorded = true;
    }

    $('go-title').textContent = 'انتهت المغامرة';
    $('go-sub').textContent = 'وصلت إلى الموجة ' + wave + ' — تقدمك وعملاتك محفوظة.';
    $('go-stats').innerHTML =
      '<div class="stat-item"><b>' + wave + '</b><span>الموجة</span></div>' +
      '<div class="stat-item"><b>' + kills + '</b><span>القتلى</span></div>' +
      '<div class="stat-item"><b>' + coins + '</b><span>عملات الجولة</span></div>' +
      '<div class="stat-item"><b>' + Save.data.bestWave + '</b><span>أفضل موجة</span></div>';
    sfx('death');
    vibrate([80, 50, 80]);
    showOverlay('overlay-gameover');
  }

  function retryRun() {
    hideOverlay('overlay-gameover');
    state.paused = false;
    startOffline();
  }

  /* ============================================================
     اللعب الجماعي
     ============================================================ */

  function connectOnline(createNew) {
    if (state.connecting) return;

    const name = $('player-name').value.trim();
    if (!name) {
      setOnlineStatus('أدخل اسم اللاعب أولاً', 'error');
      return;
    }
    Save.data.lastName = name;
    Save.save();

    let host = $('server-host').value.trim();
    if (!host) {
      setOnlineStatus('أدخل عنوان الخادم', 'error');
      return;
    }
    if (host.indexOf('://') >= 0) {
      host = host.replace(/^https?:\/\//, '');
    }
    if (!host.includes(':')) host += ':8080';

    const code = createNew ? null : ($('room-code').value || '').trim().toUpperCase();
    if (!createNew && !code) {
      setOnlineStatus('أدخل رمز الغرفة', 'error');
      return;
    }

    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const url = proto + '://' + host;

    setOnlineStatus('جارٍ الاتصال بالخادم…', '');
    state.connecting = true;

    if (state.online) state.online.dispose();

    state.online = new DL.OnlineClient({
      serverUrl: url,
      name: name,
      classId: state.heroId,
      weaponId: state.weaponId,
      roomCode: code,
      handlers: {
        onWelcome: (msg) => {
          state.connecting = false;
          setOnlineStatus('تم الاتصال — الغرفة ' + msg.code, 'ok');
        },
        onRoom: (room) => {
          state.connecting = false;
          state.room = room;
          renderLobby(room);
          if (state.screen !== 'lobby' && state.screen !== 'game') {
            showScreen('lobby');
          }
          if (room.status === 'playing' && state.screen === 'lobby') {
            enterOnlineGame();
          }
        },
        onState: (g) => {
          state.gameState = g;
          if (state.screen === 'game') {
            syncOnlineProgress(g);
          }
        },
        onError: (message) => {
          state.connecting = false;
          setOnlineStatus(message, 'error');
          toast(message);
        },
        onStatus: (status, extra) => {
          if (status === 'reconnecting') {
            $('reconnect-msg').textContent =
              'جارٍ محاولة إعادة الاتصال… (' + (extra ? extra.attempt : 1) + '/' +
              (extra ? extra.max : 10) + ')';
            showOverlay('overlay-reconnect');
          } else if (status === 'failed') {
            $('reconnect-msg').textContent = 'تعذر إعادة الاتصال بالخادم.';
            showOverlay('overlay-reconnect');
          } else if (status === 'online') {
            hideOverlay('overlay-reconnect');
          }
        },
        onLeft: () => {
          toast('تمت مغادرة الغرفة');
          backToMenu();
        }
      }
    });

    state.online.connect();
  }

  function setOnlineStatus(msg, cls) {
    const el = $('online-status');
    el.textContent = msg;
    el.className = 'status-line' + (cls ? ' ' + cls : '');
  }

  function renderLobby(room) {
    $('lobby-code').textContent = room.code;

    const list = $('lobby-players');
    list.innerHTML = '';
    room.players.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'lobby-player' + (p.connected ? '' : ' disconnected');
      row.innerHTML =
        '<span><span class="dot"></span> ' + p.name + '</span>' +
        '<span class="host-tag">' + (p.isHost ? 'مضيف' : 'لاعب') + '</span>';
      list.appendChild(row);
    });

    const isHost = room.hostId === (state.online && state.online.playerId);
    $('btn-start-match').classList.toggle('hidden', !isHost);
    $('lobby-hint').textContent = isHost
      ? 'يمكنك البدء الآن أو انتظار انضمام لاعبين آخرين'
      : 'بانتظار المضيف لبدء المباراة…';

    $('lobby-status').textContent = room.status === 'playing'
      ? 'المباراة جارية'
      : room.players.length + ' من ' + 4 + ' لاعبين في الغرفة';
  }

  function enterOnlineGame() {
    if (state.screen === 'game') return;
    state.gameOverShown = false;
    state.lastWave = 0;
    state.lastHp = 0;
    state.paused = false;
    resetInput();
    showScreen('game');
    startLoop();
  }

  function syncOnlineProgress(g) {
    const me = localPlayer();
    if (!me) return;

    if (g.wave !== state.lastWave) {
      state.lastWave = g.wave;
      showWaveBanner(g.wave, g.world.name);
      sfx('wave');
    }
    if (me.hp < state.lastHp) {
      sfx('hurt');
      vibrate(40);
    }
    state.lastHp = me.hp;

    /* عملات الجولة الجماعية تُضاف للرصيد عند انتهاء المباراة فقط */
  }

  function leaveRoom() {
    if (state.online) {
      state.online.leave();
      state.online = null;
    }
    stopLoop();
    state.gameState = null;
    state.mode = null;
    refreshMenu();
    showScreen('menu');
  }

  function backToMenu() {
    stopLoop();
    hideOverlay('overlay-reconnect');
    if (state.online) { state.online.dispose(); state.online = null; }
    if (state.session) { state.session.dispose(); state.session = null; }
    state.mode = null;
    state.gameState = null;
    state.paused = false;
    refreshMenu();
    showScreen('menu');
  }

  /* ============================================================
     الرسم
     ============================================================ */

  function shade(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) + amount;
    let g = ((n >> 8) & 0xff) + amount;
    let b = (n & 0xff) + amount;
    r = Math.max(0, Math.min(255, r));
    g = Math.max(0, Math.min(255, g));
    b = Math.max(0, Math.min(255, b));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function drawWorld(world) {
    ctx.fillStyle = world.floor;
    ctx.fillRect(0, 0, 800, 600);

    /* شبكة أرضية */
    ctx.strokeStyle = world.accent + '22';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 800; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 600); ctx.stroke();
    }
    for (let y = 0; y <= 600; y += 40) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(800, y); ctx.stroke();
    }

    /* جدران */
    ctx.fillStyle = world.wall;
    ctx.fillRect(0, 0, 800, 18);
    ctx.fillRect(0, 582, 800, 18);
    ctx.fillRect(0, 0, 18, 600);
    ctx.fillRect(782, 0, 18, 600);

    ctx.strokeStyle = world.accent + '55';
    ctx.lineWidth = 2;
    ctx.strokeRect(9, 9, 782, 582);

    /* أعمدة */
    const pillars = [[270, 130], [530, 130], [270, 470], [530, 470]];
    for (const [x, y] of pillars) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(x + 4, y + 6, 24, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shade(world.wall, 18);
      ctx.fillRect(x - 17, y - 17, 34, 34);
      ctx.fillStyle = world.accent;
      ctx.fillRect(x - 9, y - 9, 18, 18);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(x - 9, y - 9, 18, 5);
    }

    /* بقع ضوء */
    ctx.fillStyle = world.accent + '14';
    ctx.beginPath();
    ctx.ellipse(400, 300, 240, 170, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPickups(g) {
    for (const item of g.pickups) {
      if (item.type === 'coin') {
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#ffda67';
        ctx.fillRect(-6, -6, 12, 12);
        ctx.fillStyle = '#fff3c4';
        ctx.fillRect(-3, -3, 6, 6);
        ctx.restore();
      } else {
        ctx.fillStyle = '#ff8d9a';
        ctx.font = '16px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('♥', item.x, item.y + 5);
      }
    }
  }

  function drawEnemies(g, world) {
    for (const e of g.enemies) {
      const r = e.radius;
      const isBoss = e.isBoss;

      /* ظل */
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(e.x + 3, e.y + r * 0.85, r * 0.9, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();

      /* الجسم حسب النوع */
      ctx.fillStyle = e.color;
      if (e.type === 'runner') {
        ctx.beginPath();
        ctx.moveTo(e.x, e.y - r);
        ctx.lineTo(e.x + r, e.y + r * 0.8);
        ctx.lineTo(e.x - r, e.y + r * 0.8);
        ctx.closePath();
        ctx.fill();
      } else if (e.type === 'tank') {
        ctx.fillRect(e.x - r, e.y - r, r * 2, r * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(e.x - r, e.y - r, r * 2, 6);
      } else if (e.type === 'spitter') {
        ctx.beginPath();
        ctx.moveTo(e.x, e.y - r);
        ctx.lineTo(e.x + r, e.y);
        ctx.lineTo(e.x, e.y + r);
        ctx.lineTo(e.x - r, e.y);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      /* عيون */
      ctx.fillStyle = '#fff0d6';
      const eyeY = e.y - r * 0.25;
      ctx.beginPath();
      ctx.arc(e.x - r * 0.32, eyeY, Math.max(2, r * 0.14), 0, Math.PI * 2);
      ctx.arc(e.x + r * 0.32, eyeY, Math.max(2, r * 0.14), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#281b25';
      ctx.beginPath();
      ctx.arc(e.x - r * 0.32, eyeY, Math.max(1, r * 0.07), 0, Math.PI * 2);
      ctx.arc(e.x + r * 0.32, eyeY, Math.max(1, r * 0.07), 0, Math.PI * 2);
      ctx.fill();

      /* شريط الصحة */
      const barW = isBoss ? 60 : Math.max(30, r * 2.4);
      const barY = e.y - r - (isBoss ? 14 : 10);
      ctx.fillStyle = '#281b25';
      ctx.fillRect(e.x - barW / 2, barY, barW, 5);
      ctx.fillStyle = isBoss ? '#ff5d7a' : '#ed5d64';
      ctx.fillRect(e.x - barW / 2, barY, barW * Math.max(0, e.hp / e.maxHp), 5);

      if (isBoss) {
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 13px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(e.name, e.x, barY - 6);
      }

      if (e.slow) {
        ctx.strokeStyle = 'rgba(139, 227, 239, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r + 5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawPlayers(g) {
    for (const p of g.players) {
      if (p.dead) {
        if (p.respawnIn > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.font = 'bold 13px system-ui';
          ctx.textAlign = 'center';
          ctx.fillText('عودة خلال ' + p.respawnIn + ' ث', p.x, p.y);
        }
        continue;
      }

      /* ظل */
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(p.x + 3, p.y + 14, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      /* درع */
      if (p.shield) {
        ctx.strokeStyle = 'rgba(99, 201, 244, 0.9)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 22, 0, Math.PI * 2);
        ctx.stroke();
      }

      /* الجسم */
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
      ctx.fill();

      /* اتجاه التصويب */
      ctx.strokeStyle = '#fff0c8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(p.aim) * 26, p.y + Math.sin(p.aim) * 26);
      ctx.stroke();

      /* عيون */
      ctx.fillStyle = '#18202a';
      ctx.beginPath();
      ctx.arc(p.x + 5, p.y - 4, 4, 0, Math.PI * 2);
      ctx.fill();

      /* شريط الصحة */
      ctx.fillStyle = '#111';
      ctx.fillRect(p.x - 18, p.y - 29, 36, 5);
      ctx.fillStyle = '#63d58a';
      ctx.fillRect(p.x - 18, p.y - 29, 36 * Math.max(0, p.hp / p.maxHp), 5);

      /* الاسم */
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(p.name, p.x, p.y + 34);

      /* مؤشر اللاعب المحلي */
      const isLocal = state.mode === 'online'
        ? state.online && p.id === state.online.playerId
        : p === g.players[0];
      if (isLocal) {
        ctx.fillStyle = 'rgba(255, 209, 107, 0.9)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 42);
        ctx.lineTo(p.x - 5, p.y - 50);
        ctx.lineTo(p.x + 5, p.y - 50);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawBullets(g) {
    for (const b of g.bullets) {
      ctx.fillStyle = b.color || '#ffe58a';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r || 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, Math.max(1.5, (b.r || 5) * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawEffects(g) {
    for (const fx of g.effects) {
      const t = fx.life / fx.maxLife;
      if (fx.type === 'skill') {
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = t;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, 40 + (1 - t) * 70, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (fx.text) {
        ctx.globalAlpha = Math.min(1, t * 1.5);
        ctx.fillStyle = fx.color;
        ctx.font = 'bold 14px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(fx.text, fx.x, fx.y);
        ctx.globalAlpha = 1;
      } else if (fx.type === 'death') {
        ctx.globalAlpha = t * 0.8;
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, 20 * (1 - t) + 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  function render(g) {
    if (!g) return;
    const world = g.world || DL.WORLDS[0];

    if (Pixel && Pixel.ready()) {
      const t = performance.now() / 1000;
      Pixel.drawBackground(ctx, g.worldIndex, t);
      Pixel.drawPickups(ctx, g, t);
      Pixel.drawEnemies(ctx, g, t);
      Pixel.drawBullets(ctx, g);
      Pixel.drawPlayers(ctx, g, t, {
        firing: state.input.fire,
        isLocal: (p) => state.mode === 'online'
          ? !!(state.online && p.id === state.online.playerId)
          : p === g.players[0]
      });
      Pixel.drawEffects(ctx, g, t);
      Pixel.drawLighting(ctx, g, t);
    } else {
      drawWorld(world);
      drawPickups(g);
      drawEnemies(g, world);
      drawBullets(g);
      drawPlayers(g);
      drawEffects(g);
    }

    /* تعتيم الأطراف */
    const grad = ctx.createRadialGradient(400, 300, 220, 400, 300, 520);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.30)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 800, 600);
  }

  /* ============================================================
     HUD
     ============================================================ */

  function updateHud(g) {
    if (!g) return;

    const me = localPlayer();
    const worldName = g.world ? g.world.name : '';

    $('hud-world').textContent = worldName;
    $('hud-wave').textContent = 'الموجة ' + g.wave;

    if (me) {
      const hp = Math.max(0, Math.round(me.hp));
      const maxHp = me.maxHp;
      $('hud-hp').textContent = '♥'.repeat(hp) + '♡'.repeat(Math.max(0, maxHp - hp));
      $('hud-coins').textContent = me.coins + ' ◈';
    }

    if (state.mode === 'online') {
      const alive = g.players.filter((p) => !p.dead).length;
      $('hud-party').textContent = alive + '/' + g.players.length + ' لاعب';
    } else {
      $('hud-party').textContent = '';
    }

    const skillBtn = $('skill');
    const cd = me ? me.skillCd : 0;
    if (cd > 0) {
      skillBtn.classList.add('cooling');
      $('skill-cd').textContent = Math.ceil(cd / 30);
    } else {
      skillBtn.classList.remove('cooling');
    }
  }

  /* ============================================================
     زر الرجوع (أندرويد)
     ============================================================ */

  function updateBackBridge() {
    /* يعرّف window.DLBack أدناه */
  }

  window.DLBack = function () {
    if (state.screen === 'game') {
      if (!state.paused) pauseGame();
      else resumeGame();
      return true;
    }
    if (state.screen === 'setup' || state.screen === 'lobby') {
      if (state.online) state.online.dispose();
      state.online = null;
      backToMenu();
      return true;
    }
    if (!document.getElementById('overlay-settings').classList.contains('hidden')) {
      closeSettings();
      return true;
    }
    if (!document.getElementById('overlay-pause').classList.contains('hidden')) {
      resumeGame();
      return true;
    }
    if (!document.getElementById('overlay-gameover').classList.contains('hidden')) {
      return true;
    }
    return false;
  };

  /* ============================================================
     التهيئة
     ============================================================ */

  function bindMenu() {
    $('btn-offline').onclick = () => { sfx('click'); openSetup('offline'); };
    $('btn-online').onclick = () => { sfx('click'); openSetup('online'); };
    $('btn-start').onclick = startOffline;
    $('btn-pause').onclick = () => { sfx('click'); pauseGame(); };
    $('btn-resume').onclick = () => { sfx('click'); resumeGame(); };
    $('btn-exit-run').onclick = () => { sfx('click'); exitRun(); };
    $('btn-retry').onclick = () => { sfx('click'); retryRun(); };
    $('btn-go-menu').onclick = () => { sfx('click'); hideOverlay('overlay-gameover'); backToMenu(); };
    $('btn-cancel-reconnect').onclick = () => { sfx('click'); backToMenu(); };
    $('btn-update').onclick = () => { if (window.AndroidUpdate) window.AndroidUpdate.check(); };

    document.querySelectorAll('[data-back]').forEach((b) => {
      b.onclick = () => { sfx('click'); backToMenu(); };
    });

    /* اللوبي */
    $('btn-create-room').onclick = () => connectOnline(true);
    $('btn-join-room').onclick = () => connectOnline(false);
    $('btn-start-match').onclick = () => {
      if (state.online) state.online.startMatch();
    };
    $('btn-leave-room').onclick = () => { sfx('click'); leaveRoom(); };
    $('btn-copy-code').onclick = () => {
      const code = $('lobby-code').textContent.trim();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(() => toast('تم نسخ الرمز: ' + code));
      } else {
        toast('رمز الغرفة: ' + code);
      }
    };
    $('room-code').addEventListener('input', (e) => {
      e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    });
  }

  function bindLifecycle() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (state.screen === 'game' && state.mode === 'offline' && !state.paused) pauseGame();
        Save.save();
      }
    });
    window.addEventListener('beforeunload', () => {
      Save.save();
    });
    window.addEventListener('resize', () => { /* الرسم يتكيف تلقائياً */ });
  }

  function init() {
    if (Pixel) Pixel.init();          /* تحميل أوراق الرسومات البكسلية بالخلفية */
    refreshMenu();
    bindMenu();
    bindSettings();
    bindInput();
    bindLifecycle();
    buildSetup();
    /* شاشة إطلاق Soul Knight هي الافتراضية — لا نستبدلها إن كانت نشطة */
    const skMenu = document.getElementById('screen-sk-menu');
    if (!skMenu || !skMenu.classList.contains('active')) {
      showScreen('menu');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
