(() => {
  'use strict';

  const CANVAS_WIDTH = 1200;
  const CANVAS_HEIGHT = 660;
  const GRAVITY = 1450;
  const JUMP_VEL = -610;
  const MOVE_ACCEL = 2500;
  const MOVE_DECEL = 2800;
  const MAX_SPEED = 295;

  // ---------------------------------------------------------------------------
  // Procedural Steampunk Web Audio SFX (Zero external audio dependencies)
  // ---------------------------------------------------------------------------
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastBeamTick = 0;
    }

    ensure() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTone(freq, duration, type = 'triangle', gainVal = 0.08, slideTo = null) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    jump() { this.playTone(230, 0.14, 'triangle', 0.07, 420); }
    crank() { this.playTone(130, 0.07, 'sawtooth', 0.05, 195); }
    lock() {
      this.playTone(523.25, 0.14, 'sine', 0.09);
      setTimeout(() => this.playTone(783.99, 0.22, 'triangle', 0.09), 65);
    }
    stall() { this.playTone(240, 0.28, 'sawtooth', 0.07, 90); }
    damage() { this.playTone(150, 0.24, 'sawtooth', 0.1, 70); }
    beamHum(nowMs) {
      if (nowMs - this.lastBeamTick < 130) return;
      this.lastBeamTick = nowMs;
      this.playTone(410, 0.09, 'sine', 0.022, 430);
    }
    discover() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        setTimeout(() => this.playTone(f, 0.26, 'triangle', 0.085), i * 70);
      });
    }
    victory() {
      [440, 554.37, 659.25, 880].forEach((f, i) => {
        setTimeout(() => this.playTone(f, 0.35, 'triangle', 0.1), i * 95);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Helper Math & Raycasting
  // ---------------------------------------------------------------------------
  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function normalizeAngle(a) {
    while (a <= -Math.PI) a += Math.PI * 2;
    while (a > Math.PI) a -= Math.PI * 2;
    return a;
  }

  function angleDiff(a, b) {
    return Math.abs(normalizeAngle(a - b));
  }

  function rayRectIntersect(ox, oy, dx, dy, rect) {
    const invX = dx !== 0 ? 1 / dx : 1e9;
    const invY = dy !== 0 ? 1 / dy : 1e9;
    const t1 = (rect.x - ox) * invX;
    const t2 = (rect.x + rect.w - ox) * invX;
    const t3 = (rect.y - oy) * invY;
    const t4 = (rect.y + rect.h - oy) * invY;

    const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
    const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));
    if (tmax < 0 || tmin > tmax) return null;
    const t = tmin >= 0 ? tmin : tmax;
    return t >= 0 ? t : null;
  }

  function rayCircleIntersect(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * c;
    if (disc < 0) return null;
    const sqrtD = Math.sqrt(disc);
    const t1 = (-b - sqrtD) / 2;
    const t2 = (-b + sqrtD) / 2;
    if (t1 >= 0) return t1;
    if (t2 >= 0) return t2;
    return null;
})();
