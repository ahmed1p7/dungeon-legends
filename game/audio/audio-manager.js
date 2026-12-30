/* Dungeon Legends — Procedural Web Audio Engine (100% Original Chiptune + SFX) */
(function (root) {
  'use strict';

  function noteFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /* Original chiptune themes (MIDI notes, tempo in ms per 8th note) */
  const THEMES = {
    menu: {
      stepMs: 175,
      lead: [62, 65, 69, 74, 72, 69, 65, 69, 60, 64, 67, 72, 70, 67, 64, 67, 62, 65, 69, 74, 77, 76, 74, 72, 69, 72, 74, 0, 74, 0, 76, 0],
      bass: [38, 0, 38, 0, 41, 0, 38, 0, 36, 0, 36, 0, 40, 0, 36, 0, 38, 0, 41, 0, 43, 0, 41, 0, 45, 0, 38, 0, 38, 0, 45, 0],
      wave: 'square',
      gain: 0.04
    },
    hub: {
      stepMs: 260,
      lead: [67, 0, 71, 74, 0, 71, 69, 0, 64, 0, 67, 71, 0, 69, 67, 0, 65, 0, 69, 72, 0, 69, 67, 0, 64, 0, 62, 0, 67, 0, 0, 0],
      bass: [43, 0, 0, 43, 0, 0, 45, 0, 40, 0, 0, 40, 0, 0, 43, 0, 41, 0, 0, 41, 0, 0, 43, 0, 38, 0, 0, 43, 0, 0, 0, 0],
      wave: 'triangle',
      gain: 0.045
    },
    forest: {
      stepMs: 165,
      lead: [64, 67, 71, 67, 64, 72, 71, 67, 62, 65, 69, 65, 62, 69, 67, 65, 64, 67, 71, 74, 76, 74, 71, 67, 69, 67, 64, 62, 64, 0, 64, 0],
      bass: [40, 0, 40, 43, 40, 0, 40, 43, 38, 0, 38, 41, 38, 0, 38, 41, 40, 0, 40, 43, 45, 0, 43, 0, 38, 0, 40, 0, 40, 0, 40, 0],
      wave: 'square',
      gain: 0.032
    },
    ice: {
      stepMs: 195,
      lead: [72, 76, 79, 84, 79, 76, 74, 79, 71, 74, 79, 83, 79, 74, 72, 76, 69, 72, 76, 81, 76, 72, 71, 74, 67, 71, 74, 79, 74, 0, 72, 0],
      bass: [48, 0, 0, 48, 43, 0, 0, 43, 47, 0, 0, 47, 43, 0, 0, 43, 45, 0, 0, 45, 41, 0, 0, 41, 43, 0, 0, 43, 48, 0, 0, 0],
      wave: 'triangle',
      gain: 0.04
    },
    inferno: {
      stepMs: 140,
      lead: [57, 57, 60, 57, 64, 63, 62, 60, 57, 57, 65, 64, 62, 60, 59, 0, 57, 57, 60, 64, 67, 65, 64, 62, 60, 59, 57, 55, 57, 0, 57, 0],
      bass: [33, 33, 0, 33, 36, 0, 38, 0, 33, 33, 0, 33, 41, 0, 40, 0, 33, 33, 0, 33, 38, 0, 41, 0, 40, 0, 38, 0, 33, 0, 33, 0],
      wave: 'sawtooth',
      gain: 0.025
    },
    castle: {
      stepMs: 155,
      lead: [62, 0, 62, 65, 69, 0, 69, 72, 70, 69, 67, 65, 64, 0, 64, 0, 62, 0, 65, 69, 74, 0, 72, 70, 69, 65, 64, 62, 62, 0, 0, 0],
      bass: [38, 0, 38, 0, 41, 0, 45, 0, 46, 0, 43, 0, 40, 0, 45, 0, 38, 0, 41, 0, 46, 0, 43, 0, 45, 0, 40, 0, 38, 0, 38, 0],
      wave: 'square',
      gain: 0.03
    },
    boss: {
      stepMs: 120,
      lead: [50, 50, 62, 50, 53, 50, 65, 50, 55, 54, 53, 52, 50, 57, 56, 55, 50, 50, 62, 65, 68, 67, 65, 62, 60, 62, 65, 69, 67, 65, 62, 0],
      bass: [38, 38, 38, 38, 41, 41, 41, 41, 43, 43, 42, 42, 41, 41, 40, 40, 38, 38, 38, 38, 44, 44, 41, 41, 40, 40, 43, 43, 45, 45, 38, 38],
      wave: 'sawtooth',
      gain: 0.028
    },
    boss_p2: {
      stepMs: 96,
      lead: [62, 62, 74, 62, 65, 62, 77, 62, 68, 67, 65, 64, 62, 69, 68, 67, 62, 65, 69, 74, 77, 76, 74, 70, 69, 72, 74, 77, 81, 77, 74, 0],
      bass: [38, 38, 50, 38, 41, 41, 53, 41, 43, 43, 55, 43, 40, 40, 52, 40, 38, 38, 50, 38, 44, 44, 56, 44, 45, 45, 57, 45, 38, 45, 38, 38],
      wave: 'sawtooth',
      gain: 0.032
    }
  };

  function AudioManager() {
    this.ctx = null;
    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.currentTheme = null;
    this._timer = null;
    this._step = 0;
    this._lastSfx = {};
  }

  AudioManager.prototype.unlock = function () {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { this.ctx = new AC(); } catch (e) { return null; }
    }
    if (this.ctx.state === 'suspended') {
      try { this.ctx.resume(); } catch (e) {}
    }
    return this.ctx;
  };

  AudioManager.prototype.setSfxEnabled = function (on) {
    this.sfxEnabled = !!on;
  };

  AudioManager.prototype.setMusicEnabled = function (on) {
    this.musicEnabled = !!on;
    if (!on) this._stopTimer();
    else if (this.currentTheme) this._startTimer(this.currentTheme);
  };

  AudioManager.prototype._tone = function (freq, dur, type, gain, slideTo, delay) {
    const ac = this.ctx;
    if (!ac || ac.state !== 'running') return;
    const t0 = ac.currentTime + (delay || 0);
    try {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(Math.max(40, freq), t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
      g.gain.setValueAtTime(gain || 0.04, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(ac.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.01);
    } catch (e) {}
  };

  AudioManager.prototype._noise = function (dur, gain, freq) {
    const ac = this.ctx;
    if (!ac || ac.state !== 'running') return;
    try {
      const len = Math.max(1, Math.floor(ac.sampleRate * dur));
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ac.createBufferSource();
      src.buffer = buf;
      const filt = ac.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = freq || 1200;
      const g = ac.createGain();
      g.gain.setValueAtTime(gain || 0.06, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(ac.destination);
      src.start();
    } catch (e) {}
  };

  AudioManager.prototype._stopTimer = function () {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  };

  AudioManager.prototype._startTimer = function (name) {
    this._stopTimer();
    const theme = THEMES[name];
    if (!theme || !this.musicEnabled) return;
    const self = this;
    this._step = 0;
    this._timer = setInterval(function () {
      if (!self.musicEnabled || !self.ctx || self.ctx.state !== 'running') return;
      const i = self._step % theme.lead.length;
      const ln = theme.lead[i];
      const bn = theme.bass[i];
      const dur = theme.stepMs / 1000;
      if (ln > 0) self._tone(noteFreq(ln), dur * 0.85, theme.wave, theme.gain);
      if (bn > 0) self._tone(noteFreq(bn), dur * 0.9, 'triangle', theme.gain * 1.15);
      self._step++;
    }, theme.stepMs);
  };

  AudioManager.prototype.playMusic = function (name) {
    if (this.currentTheme === name && this._timer) return;
    this.currentTheme = name;
    if (this.musicEnabled) {
      this.unlock();
      this._startTimer(name);
    }
  };

  AudioManager.prototype.stopMusic = function () {
    this.currentTheme = null;
    this._stopTimer();
  };

  AudioManager.prototype._throttle = function (key, ms) {
    const now = Date.now();
    if (this._lastSfx[key] && now - this._lastSfx[key] < ms) return false;
    this._lastSfx[key] = now;
    return true;
  };

  AudioManager.prototype.playSfx = function (name) {
    if (!this.sfxEnabled) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    switch (name) {
      case 'click':
        this._tone(640, 0.045, 'square', 0.035, 860);
        break;
      case 'step':
        if (!this._throttle('step', 190)) return;
        this._noise(0.035, 0.02, 500);
        break;
      case 'shoot':
        if (!this._throttle('shoot', 45)) return;
        this._tone(520, 0.065, 'square', 0.035, 190);
        this._noise(0.04, 0.03, 1800);
        break;
      case 'shotgun':
        if (!this._throttle('shotgun', 90)) return;
        this._noise(0.14, 0.08, 900);
        this._tone(210, 0.1, 'sawtooth', 0.045, 70);
        break;
      case 'laser':
        if (!this._throttle('laser', 60)) return;
        this._tone(980, 0.08, 'sawtooth', 0.03, 420);
        break;
      case 'magic':
        if (!this._throttle('magic', 70)) return;
        this._tone(420, 0.12, 'triangle', 0.04, 880);
        break;
      case 'swing':
        if (!this._throttle('swing', 80)) return;
        this._noise(0.09, 0.055, 2200);
        this._tone(340, 0.08, 'triangle', 0.03, 120);
        break;
      case 'hit':
        if (!this._throttle('hit', 40)) return;
        this._tone(260, 0.05, 'square', 0.03, 110);
        break;
      case 'crit':
        if (!this._throttle('crit', 45)) return;
        this._tone(880, 0.07, 'square', 0.04, 1320);
        this._tone(1320, 0.08, 'triangle', 0.035, 1760, 0.04);
        break;
      case 'hurt':
        if (!this._throttle('hurt', 110)) return;
        this._tone(190, 0.14, 'sawtooth', 0.06, 65);
        this._noise(0.09, 0.05, 700);
        break;
      case 'death':
        if (!this._throttle('death', 45)) return;
        this._noise(0.16, 0.06, 650);
        this._tone(300, 0.14, 'square', 0.04, 70);
        break;
      case 'dash':
        this._noise(0.1, 0.045, 2600);
        this._tone(360, 0.09, 'triangle', 0.035, 620);
        break;
      case 'skill':
        this._tone(480, 0.12, 'sawtooth', 0.045, 960);
        this._tone(720, 0.16, 'square', 0.04, 1180, 0.07);
        break;
      case 'swap':
        this._tone(520, 0.05, 'triangle', 0.035, 700);
        break;
      case 'coin':
        if (!this._throttle('coin', 45)) return;
        this._tone(988, 0.055, 'sine', 0.04, 1319);
        break;
      case 'energy':
        if (!this._throttle('energy', 55)) return;
        this._tone(740, 0.06, 'triangle', 0.035, 1040);
        break;
      case 'heal':
        this._tone(523, 0.09, 'sine', 0.04, 659);
        this._tone(659, 0.12, 'sine', 0.04, 784, 0.07);
        break;
      case 'chest':
        this._tone(523, 0.09, 'square', 0.04);
        this._tone(659, 0.09, 'square', 0.04, 0, 0.08);
        this._tone(784, 0.14, 'square', 0.045, 0, 0.16);
        this._tone(1046, 0.24, 'triangle', 0.05, 0, 0.24);
        break;
      case 'buff':
        this._tone(587, 0.1, 'triangle', 0.045);
        this._tone(740, 0.1, 'triangle', 0.045, 0, 0.09);
        this._tone(880, 0.1, 'triangle', 0.045, 0, 0.18);
        this._tone(1174, 0.28, 'square', 0.04, 0, 0.27);
        break;
      case 'door_lock':
        this._tone(150, 0.15, 'square', 0.05, 80);
        this._noise(0.1, 0.05, 450);
        break;
      case 'door_open':
        this._tone(320, 0.1, 'triangle', 0.04, 520);
        this._tone(520, 0.14, 'triangle', 0.04, 660, 0.08);
        break;
      case 'boss_roar':
        this._tone(140, 0.45, 'sawtooth', 0.07, 52);
        this._noise(0.38, 0.08, 420);
        break;
      case 'phase2':
        this._tone(200, 0.35, 'sawtooth', 0.07, 65);
        this._tone(400, 0.3, 'square', 0.05, 160, 0.15);
        this._noise(0.35, 0.08, 600);
        break;
      case 'victory':
        this._tone(523, 0.14, 'square', 0.045);
        this._tone(659, 0.14, 'square', 0.045, 0, 0.14);
        this._tone(784, 0.14, 'square', 0.045, 0, 0.28);
        this._tone(1046, 0.4, 'triangle', 0.055, 0, 0.42);
        break;
      case 'defeat':
        this._tone(330, 0.2, 'sawtooth', 0.045, 294);
        this._tone(262, 0.24, 'sawtooth', 0.045, 220, 0.18);
        this._tone(196, 0.42, 'sawtooth', 0.05, 110, 0.38);
        break;
      /* --- Dungeon run additions --- */
      case 'wave':
        // Two-note alarm before a combat wave
        this._tone(392, 0.09, 'square', 0.05, 523);
        this._tone(523, 0.12, 'square', 0.05, 392, 0.14);
        break;
      case 'fuse':
        // Burning-bomb hiss
        this._noise(0.28, 0.045, 3200);
        break;
      case 'summon':
        // Dark swirl: rising minor arpeggio
        this._tone(220, 0.1, 'triangle', 0.045, 262);
        this._tone(262, 0.1, 'triangle', 0.045, 330, 0.09);
        this._tone(330, 0.16, 'triangle', 0.05, 440, 0.18);
        break;
      case 'explosion':
        // Deep boom with debris noise
        this._tone(110, 0.3, 'sawtooth', 0.07, 45);
        this._noise(0.24, 0.075, 420);
        break;
      case 'break':
        // Crate/wood crack
        this._noise(0.09, 0.06, 1500);
        this._tone(180, 0.05, 'square', 0.03, 90, 0.02);
        break;
      default:
        break;
    }
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = { AudioManager, THEMES };
  } else {
    root.DL = root.DL || {};
    root.DL.AudioManager = AudioManager;
    root.DL.Audio = new AudioManager();
  }
})(typeof window !== 'undefined' ? window : globalThis);
