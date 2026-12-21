/* Dungeon Legends — شاشة المكافأة اليومية والصندوق المجاني (وحدة مستقلة فوق client.js)
 * ============================================================
 * تُبنى على المنطق الحتمي في game/daily.js (DL.Daily):
 *  - مسار 7 أيام لمكافأة الدخول اليومية (اليوم 7 جواهر) مع إبراز اليوم
 *    الحالي، ووسم الأيام المسحوبة، وملاحظة انقطاع السلسلة.
 *  - صندوق مجاني كل 4 ساعات بعدّاد تنازلي حي، يُفتح بأنيميشن نافذة
 *    الصندوق نفسها المستعملة في المتجر (اهتزاز ثم كشف).
 *
 * تعيد ربط زر «الصندوق اليومي» في القائمة الجانبية بهذه الشاشة بدل
 * «قريباً»، وتحدّث النقطة الحمراء عبر menu.js (الحالة من DL.Daily).
 */
(function () {
  'use strict';

  const DL = window.DL;
  const Save = DL.Save;
  const Daily = DL.Daily;
  const $ = (id) => document.getElementById(id);

  const state = {
    boxBusy: false,
    lastDay: '',
    audioCtx: null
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

  function fmtBal() {
    document.querySelectorAll('.bal-coins').forEach((el) => { el.textContent = Save.data.coins; });
    document.querySelectorAll('.bal-gems').forEach((el) => { el.textContent = Save.data.gems; });
    const mc = $('menu-coins');
    if (mc) mc.textContent = Save.data.coins;
    const mg = $('menu-gems');
    if (mg) mg.textContent = Save.data.gems;
  }

  function switchScreen(name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    const el = $('screen-' + name);
    if (el) el.classList.add('active');
  }

  /* ============================================================
     مسار الأيام السبعة
     ============================================================ */

  function rewardHTML(r) {
    return '<b class="' + (r.currency === 'gems' ? 'price-gems' : 'price-coins') + '">' +
      r.amount + (r.currency === 'gems' ? ' ◆' : ' ◈') + '</b>';
  }

  function renderTrack() {
    const info = Daily.streakInfo();
    const grid = $('daily-track');
    let html = '';

    Daily.REWARDS.forEach(function (r) {
      const isToday = !info.claimedToday && info.day === r.day;
      const wasClaimed = info.claimedToday
        ? (r.day <= info.day)
        : (r.day < info.day);
      html +=
        '<div class="day-card' +
        (isToday ? ' today' : '') +
        (wasClaimed ? ' claimed' : '') +
        (r.currency === 'gems' ? ' gem-day' : '') + '">' +
        '<span class="day-num">' + (r.day === 7 ? 'اليوم 7' : 'يوم ' + r.day) + '</span>' +
        rewardHTML(r) +
        (wasClaimed ? '<span class="day-check">✓</span>' : '') +
        '</div>';
    });
    grid.innerHTML = html;

    /* ملاحظة السلسلة */
    const note = $('daily-streak-note');
    if (info.claimedToday) {
      note.textContent = 'استلمت مكافأة اليوم (' + info.day + '/7) — السلسلة: ' +
        info.streak + ' يوماً. عد غداً لليوم التالي.';
    } else if (info.broken && info.streak === 0 && Save.data.daily.lastClaim) {
      note.textContent = 'انقطعت السلسلة — تبدأ من جديد من اليوم 1 (إن فاتك يوم تعود من البداية).';
    } else if (!Save.data.daily.lastClaim) {
      note.textContent = 'سلسلتك تبدأ اليوم — 7 أيام متتالية تنتهي بجائزة جواهر!';
    } else {
      note.textContent = 'السلسلة: ' + info.streak + ' يوماً — استلم اليوم ' + info.day + ' لتستمر.';
    }

    /* زر الاستلام */
    const btn = $('btn-claim-daily');
    btn.disabled = info.claimedToday;
    btn.textContent = info.claimedToday
      ? 'استلمت مكافأة اليوم ✓ — عداً غداً'
      : 'استلم مكافأة اليوم (' + info.day + '/7)';
    $('daily-claim-note').textContent = info.claimedToday
      ? 'إن فاتك يوم تعود السلسلة من اليوم 1.'
      : 'العملات تُضاف لرصيدك فوراً، واليوم 7 يمنح جواهر.';
  }

  function claimDaily() {
    const res = Daily.claim();
    if (!res.ok) {
      sfx('click');
      toast(res.why === 'already' ? 'استلمت مكافأة اليوم بالفعل' : 'تعذر استلام المكافأة الآن');
      return;
    }
    sfx('buy');
    const r = res.reward;
    toast('+' + r.amount + (r.currency === 'gems' ? ' ◆ جواهر!' : ' ◈ عملات!') +
      ' — اليوم ' + res.day + '/7');
    renderTrack();
    renderFreeBox();
    fmtBal();
  }

  /* ============================================================
     الصندوق المجاني (كل 4 ساعات)
     ============================================================ */

  function fmtCountdown(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const p = (n) => (n < 10 ? '0' + n : '' + n);
    return p(Math.floor(s / 3600)) + ':' + p(Math.floor((s % 3600) / 60)) + ':' + p(s % 60);
  }

  function renderFreeBox() {
    const info = Daily.boxInfo();
    const btn = $('btn-open-freebox');
    const cd = $('freebox-countdown');
    const note = $('freebox-note');

    if (info.available) {
      cd.textContent = 'متاح الآن!';
      cd.classList.add('ready');
      btn.disabled = false;
      btn.textContent = 'افتح الصندوق المجاني';
      note.textContent = 'عملات 40–120 ◈ وأحياناً 1–2 ◆ — ثم كل 4 ساعات.';
    } else {
      cd.textContent = fmtCountdown(info.msLeft);
      cd.classList.remove('ready');
      btn.disabled = true;
      btn.textContent = 'افتح الصندوق المجاني';
      note.textContent = 'يُفتح كل 4 ساعات — العدّاد فوق الزر يعمل حتى لو أغلقت اللعبة.';
    }
  }

  function openFreeBox() {
    if (state.boxBusy) return;
    const check = Daily.boxInfo();
    if (!check.available) {
      toast('الصندوق غير جاهز بعد — انتظر انتهاء العدّاد');
      return;
    }

    const res = Daily.openBox();
    if (!res.ok) {
      renderFreeBox();
      return;
    }

    state.boxBusy = true;
    $('box-title').textContent = 'الصندوق المجاني';
    $('box-reveal').classList.add('hidden');
    $('box-reveal').innerHTML = '';
    $('box-msg').textContent = 'جارٍ فتح الصندوق المجاني…';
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
      /* لو أغلق المستخدم النافذة مبكراً: تُلخَّص النتيجة كتوست */
      if ($('overlay-box').classList.contains('hidden')) {
        state.boxBusy = false;
        toast('الصندوق المجاني: +' + res.coins + ' ◈' +
          (res.gems ? ' و +' + res.gems + ' ◆' : ''));
        renderFreeBox();
        fmtBal();
        return;
      }
      const reveal = $('box-reveal');
      reveal.innerHTML =
        '<b class="comp">+' + res.coins + ' ◈</b>' +
        (res.gems ? '<b class="comp gem">+' + res.gems + ' ◆</b>' : '');
      $('box-msg').textContent = res.gems
        ? 'حظ سعيد! الصندوق المجاني ضمّ عملات وجواهر معاً.'
        : 'الصندوق المجاني ضمّ عملات — والجواهر تأتي أحياناً (فرصة 10%).';
      $('box-art').classList.remove('shaking');
      reveal.classList.remove('hidden');
      $('btn-box-close').classList.remove('hidden');
      state.boxBusy = false;
      sfx('reveal');
      renderFreeBox();
      fmtBal();
    }, 1250);
  }

  /* نبضة كل ثانية: تحدّث العدّاد وترسم الشاشة عند تغير اليوم */
  function tickDaily() {
    const screen = $('screen-daily');
    if (!screen || !screen.classList.contains('active')) return;
    const day = Daily.dayKey();
    if (day !== state.lastDay) {
      state.lastDay = day;
      renderDaily();
      return;
    }
    renderFreeBox();
  }

  /* ============================================================
     فتح الشاشة وزر الرجوع
     ============================================================ */

  function openDaily() {
    fmtBal();
    state.lastDay = Daily.dayKey();
    renderTrack();
    renderFreeBox();
    switchScreen('daily');
  }

  function renderDaily() {
    renderTrack();
    renderFreeBox();
    fmtBal();
  }

  const prevBack = window.DLBack;
  window.DLBack = function () {
    const screen = $('screen-daily');
    if (screen && screen.classList.contains('active')) {
      switchScreen('menu');
      return true;
    }
    return prevBack ? prevBack() : false;
  };

  /* ============================================================
     التهيئة
     ============================================================ */

  function init() {
    /* زر «الصندوق اليومي» في القائمة الجانبية يفتح هذه الشاشة (بدل «قريباً») */
    const navBtn = document.querySelector('.nav-btn[data-nav="daily"]');
    if (navBtn) navBtn.onclick = () => { sfx('click'); openDaily(); };

    const claim = $('btn-claim-daily');
    if (claim) claim.onclick = () => { sfx('click'); claimDaily(); };

    const open = $('btn-open-freebox');
    if (open) open.onclick = () => { sfx('click'); openFreeBox(); };

    setInterval(tickDaily, 1000);
    tickDaily();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
