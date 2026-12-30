/* Dungeon Legends — Soul Knight Core: Unified Input Manager (Desktop + Touch) */
(function (root) {
  'use strict';

  function InputManager() {
    this.keys = {};
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.mouseSeen = false;

    this.touchMove = { active: false, x: 0, y: 0 };
    this.touchAim = { active: false, x: 0, y: 0, fire: false };
    this.touchButtons = { fire: false, skill: false, dash: false, swap: false, interact: false };

    this._edges = { skill: false, dash: false, swap: false, interact: false, pause: false, tap: false };
    this.tapX = 0;
    this.tapY = 0;
    this._attached = false;
    this._handlers = {};
  }

  InputManager.prototype.attach = function (target, canvasEl) {
    if (this._attached || typeof window === 'undefined') return;
    this._attached = true;
    const self = this;

    this._handlers.keydown = function (e) {
      const k = e.code || e.key;
      const wasDown = !!self.keys[k];
      self.keys[k] = true;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(k) >= 0) {
        if (document.activeElement && document.activeElement.tagName !== 'INPUT') {
          e.preventDefault();
        }
      }
      if (!wasDown) {
        if (k === 'Space') self._edges.skill = true;
        if (k === 'ShiftLeft' || k === 'ShiftRight') self._edges.dash = true;
        if (k === 'KeyQ') self._edges.swap = true;
        if (k === 'Digit1') self._edges.slot0 = true;
        if (k === 'Digit2') self._edges.slot1 = true;
        if (k === 'KeyE') self._edges.interact = true;
        if (k === 'Escape' || k === 'KeyP') self._edges.pause = true;
      }
    };

    this._handlers.keyup = function (e) {
      self.keys[e.code || e.key] = false;
    };

    this._handlers.blur = function () {
      self.keys = {};
      self.mouseDown = false;
    };

    this._handlers.mousemove = function (e) {
      self.mouseX = e.clientX;
      self.mouseY = e.clientY;
      self.mouseSeen = true;
    };

    this._handlers.mousedown = function (e) {
      if (canvasEl && e.target !== canvasEl) return;
      if (e.button === 0) self.mouseDown = true;
      if (e.button === 2) self._edges.skill = true;
    };

    this._handlers.mouseup = function (e) {
      if (e.button === 0) self.mouseDown = false;
    };

    this._handlers.contextmenu = function (e) {
      if (canvasEl && e.target === canvasEl) e.preventDefault();
    };

    /* Tap on the canvas = target lock under the finger (auto-aim assist) */
    this._handlers.canvasTap = function (e) {
      if (!canvasEl || e.target !== canvasEl) return;
      const t = (e.changedTouches && e.changedTouches[0]) || e;
      self.tapX = t.clientX;
      self.tapY = t.clientY;
      self._edges.tap = true;
    };

    window.addEventListener('keydown', this._handlers.keydown, { passive: false });
    window.addEventListener('keyup', this._handlers.keyup);
    window.addEventListener('blur', this._handlers.blur);
    window.addEventListener('mousemove', this._handlers.mousemove);
    window.addEventListener('mousedown', this._handlers.mousedown);
    window.addEventListener('mouseup', this._handlers.mouseup);
    window.addEventListener('contextmenu', this._handlers.contextmenu);
    window.addEventListener('touchstart', this._handlers.canvasTap, { passive: true });
  };

  InputManager.prototype.detach = function () {
    if (!this._attached || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this._handlers.keydown);
    window.removeEventListener('keyup', this._handlers.keyup);
    window.removeEventListener('blur', this._handlers.blur);
    window.removeEventListener('mousemove', this._handlers.mousemove);
    window.removeEventListener('mousedown', this._handlers.mousedown);
    window.removeEventListener('mouseup', this._handlers.mouseup);
    window.removeEventListener('contextmenu', this._handlers.contextmenu);
    window.removeEventListener('touchstart', this._handlers.canvasTap);
    this._attached = false;
  };

  InputManager.prototype.triggerEdge = function (name) {
    this._edges[name] = true;
  };

  InputManager.prototype.consumeState = function () {
    let mx = 0;
    let my = 0;
    if (this.keys.KeyW || this.keys.ArrowUp) my -= 1;
    if (this.keys.KeyS || this.keys.ArrowDown) my += 1;
    if (this.keys.KeyA || this.keys.ArrowLeft) mx -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) mx += 1;
    if (this.touchMove.active) {
      mx = this.touchMove.x;
      my = this.touchMove.y;
    }
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }

    const out = {
      moveX: mx,
      moveY: my,
      fire: this.mouseDown || this.touchButtons.fire || this.touchAim.fire,
      skill: !!this._edges.skill || this.touchButtons.skill,
      dash: !!this._edges.dash || this.touchButtons.dash,
      swap: !!this._edges.swap || this.touchButtons.swap,
      slot0: !!this._edges.slot0,
      slot1: !!this._edges.slot1,
      interact: !!this._edges.interact || this.touchButtons.interact,
      pause: !!this._edges.pause,
      tap: !!this._edges.tap,
      tapX: this.tapX,
      tapY: this.tapY,
      mouseX: this.mouseX,
      mouseY: this.mouseY,
      mouseSeen: this.mouseSeen,
      touchAimActive: this.touchAim.active,
      touchAimX: this.touchAim.x,
      touchAimY: this.touchAim.y
    };

    this._edges.skill = false;
    this._edges.dash = false;
    this._edges.swap = false;
    this._edges.slot0 = false;
    this._edges.slot1 = false;
    this._edges.interact = false;
    this._edges.pause = false;
    this._edges.tap = false;
    this.touchButtons.skill = false;
    this.touchButtons.dash = false;
    this.touchButtons.swap = false;
    this.touchButtons.interact = false;

    return out;
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = { InputManager };
  } else {
    root.DL = root.DL || {};
    root.DL.InputManager = InputManager;
  }
})(typeof window !== 'undefined' ? window : globalThis);
