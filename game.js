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
  }

  // ---------------------------------------------------------------------------
  // Level Definitions
  // ---------------------------------------------------------------------------
  function createLevelData(levelNum) {
    if (levelNum === 1) {
      return {
        num: 1,
        name: 'Chamber 1 – Tutorial Atrium',
        timerLimit: null,
        hasWindCycles: false,
        playerStart: { x: 85, y: 540 },
        platforms: [
          { x: 0, y: 590, w: 1200, h: 70, solid: true }, // Ground
          { x: 95, y: 495, w: 195, h: 18, solid: false }, // Step 1
          { x: 250, y: 405, w: 230, h: 18, solid: false }, // Crank deck
          { x: 555, y: 380, w: 265, h: 18, solid: false }, // Ring bridge
          { x: 830, y: 495, w: 155, h: 18, solid: false }, // Right step
          { x: 900, y: 295, w: 235, h: 18, solid: false }  // Thermal balcony
        ],
        cranks: [
          { id: 'c1', x: 355, y: 405, radius: 28, handleAngle: 0, label: 'MAIN CRANK' }
        ],
        gears: [
          { id: 'g0', x: 355, y: 368, radius: 28, teeth: 10, dir: 1, ratio: 1.0, angle: 0, color: '#c89238', linkedTo: 'g1' },
          { id: 'g1', x: 472, y: 326, radius: 46, teeth: 16, dir: -1, ratio: 0.62, angle: 0.2, color: '#b87439', linkedTo: 'g2' },
          { id: 'g2', x: 590, y: 278, radius: 34, teeth: 12, dir: 1, ratio: 0.84, angle: 0.1, color: '#d4a44a', linkedTo: 'r1' }
        ],
        rings: [
          {
            id: 'r1',
            x: 695,
            y: 235,
            radius: 46,
            gearId: 'g2',
            speedMult: 1.15,
            angle: 1.2,
            targetAngle: -Math.PI / 2,
            tolerance: 0.42,
            locked: false,
            inSweetSpot: false,
            targetHeatId: 'h1',
            label: 'PRISM RING'
          }
        ],
        heatSources: [
          {
            id: 'h1',
            x: 1030,
            y: 195,
            radius: 30,
            ringId: 'r1',
            scanProgress: 0,
            discovered: false,
            label: 'THERMAL SOURCE'
          }
        ],
        vents: [
          { x: 690, y: 590, w: 36, h: 86, cycle: 4.2, phase: 0.5 }
        ],
        sculptures: [
          { x: 185, y: 225, scale: 1.0 },
          { x: 875, y: 155, scale: 0.85 }
        ]
      };
    }

    // Level 2 – Dual Target Challenge
    return {
      num: 2,
      name: 'Chamber 2 – Twin Bolometer Vault',
      timerLimit: 95,
      hasWindCycles: true,
      playerStart: { x: 585, y: 545 },
      platforms: [
        { x: 0, y: 595, w: 1200, h: 65, solid: true }, // Ground
        { x: 255, y: 505, w: 150, h: 18, solid: false }, // Left step
        { x: 795, y: 505, w: 150, h: 18, solid: false }, // Right step
        { x: 465, y: 450, w: 270, h: 18, solid: false }, // Center Crank Hub
        { x: 70, y: 370, w: 280, h: 18, solid: false },  // West Lane 1
        { x: 145, y: 275, w: 245, h: 18, solid: false }, // West Lane 2
        { x: 850, y: 370, w: 280, h: 18, solid: false }, // East Lane 1
        { x: 810, y: 275, w: 245, h: 18, solid: false }, // East Lane 2
        // Solid thermal baffles blocking direct floor sniping
        { x: 210, y: 95, w: 22, h: 110, solid: true },
        { x: 968, y: 95, w: 22, h: 110, solid: true }
      ],
      cranks: [
        { id: 'c1', x: 600, y: 450, radius: 30, handleAngle: 0, label: 'CENTRAL CRANK' }
      ],
      gears: [
        // Central Drive Gear
        { id: 'g0', x: 600, y: 410, radius: 34, teeth: 12, dir: 1, ratio: 1.0, angle: 0, color: '#d4a44a', linkedTo: ['gL1', 'gR1'] },
        // West Gear Train
        { id: 'gL1', x: 485, y: 365, radius: 42, teeth: 14, dir: -1, ratio: 0.78, angle: 0.3, color: '#b97538', linkedTo: 'gL2' },
        { id: 'gL2', x: 375, y: 315, radius: 32, teeth: 11, dir: 1, ratio: 1.02, angle: 0.1, color: '#c89238', linkedTo: 'r1' },
        // East Gear Train
        { id: 'gR1', x: 715, y: 365, radius: 42, teeth: 14, dir: -1, ratio: 0.78, angle: 0.5, color: '#b97538', linkedTo: 'gR2' },
        { id: 'gR2', x: 825, y: 315, radius: 32, teeth: 11, dir: 1, ratio: 1.02, angle: 0.2, color: '#c89238', linkedTo: 'r2' }
      ],
      rings: [
        {
          id: 'r1',
          x: 265,
          y: 205,
          radius: 44,
          gearId: 'gL2',
          speedMult: 1.2,
          angle: 0.9,
          targetAngle: -Math.PI / 2,
          tolerance: 0.40,
          locked: false,
          inSweetSpot: false,
          targetHeatId: 'h1',
          label: 'WEST RING'
        },
        {
          id: 'r2',
          x: 935,
          y: 205,
          radius: 44,
          gearId: 'gR2',
          speedMult: -1.2,
          angle: -2.1,
          targetAngle: -Math.PI / 2,
          tolerance: 0.40,
          locked: false,
          inSweetSpot: false,
          targetHeatId: 'h2',
          label: 'EAST RING'
        }
      ],
      heatSources: [
        {
          id: 'h1',
          x: 105,
          y: 145,
          radius: 29,
          ringId: 'r1',
          scanProgress: 0,
          discovered: false,
          label: 'WEST HEAT SOURCE'
        },
        {
          id: 'h2',
          x: 1095,
          y: 145,
          radius: 29,
          ringId: 'r2',
          scanProgress: 0,
          discovered: false,
          label: 'EAST HEAT SOURCE'
        }
      ],
      vents: [
        { x: 430, y: 595, w: 34, h: 86, cycle: 3.8, phase: 0.0 },
        { x: 736, y: 595, w: 34, h: 86, cycle: 3.8, phase: 1.9 }
      ],
      sculptures: [
        { x: 600, y: 155, scale: 1.15 },
        { x: 430, y: 175, scale: 0.72 },
        { x: 770, y: 175, scale: 0.72 }
      ]
    };
  }
})();
