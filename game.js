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

  // ---------------------------------------------------------------------------
  // Main Game Engine
  // ---------------------------------------------------------------------------
  class KineticBolometerGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.ctx = this.canvas.getContext('2d');
      this.sfx = new SoundFX();

      // DOM References
      this.hud = {
        level: document.getElementById('hud-level'),
        healthText: document.getElementById('hud-health-text'),
        healthBar: document.getElementById('hud-health-bar'),
        score: document.getElementById('hud-score'),
        heat: document.getElementById('hud-heat'),
        momentumText: document.getElementById('hud-momentum-text'),
        momentumBar: document.getElementById('hud-momentum-bar'),
        windText: document.getElementById('hud-wind-text'),
        windBar: document.getElementById('hud-wind-bar'),
        rings: document.getElementById('hud-rings'),
        timerBox: document.getElementById('hud-timer-box'),
        timer: document.getElementById('hud-timer'),
        banner: document.getElementById('feedback-banner')
      };

      this.overlays = {
        start: document.getElementById('overlay-start'),
        pause: document.getElementById('overlay-pause'),
        levelComplete: document.getElementById('overlay-level-complete'),
        gameover: document.getElementById('overlay-gameover'),
        victory: document.getElementById('overlay-victory')
      };

      // Game State
      this.state = 'start'; // start | playing | paused | levelComplete | gameover | victory
      this.currentLevelNum = 1;
      this.score = 0;
      this.levelStartScore = 0;
      this.level = null;
      this.timeElapsed = 0;
      this.stageTimer = 0;

      // Kinetic & Wind Systems
      this.crankMomentum = 0;
      this.windStrength = 0.72;
      this.windPhase = 'STEADY'; // STEADY | GUST | LULL
      this.windCycleTime = 0;

      // Input State
      this.keys = {};
      this.mouse = { x: CANVAS_WIDTH * 0.6, y: CANVAS_HEIGHT * 0.4, down: false };
      this.jumpBuffer = 0;
      this.bannerTimer = 0;
      this.crankHoldCooldown = 0;

      // Visual FX Arrays
      this.particles = [];
      this.windStreaks = [];
      this.floatingTexts = [];
      this.rayResult = null;

      this.initWindStreaks();
      this.bindEvents();
      this.loadLevel(1, true);

      this.lastFrame = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }

    initWindStreaks() {
      this.windStreaks = [];
      for (let i = 0; i < 34; i++) {
        this.windStreaks.push({
          x: Math.random() * CANVAS_WIDTH,
          y: 45 + Math.random() * (CANVAS_HEIGHT - 130),
          len: 35 + Math.random() * 75,
          speed: 90 + Math.random() * 140,
          alpha: 0.08 + Math.random() * 0.2
        });
      }
    }

    bindEvents() {
      window.addEventListener('keydown', (e) => {
        const code = e.code;
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
          if (this.state === 'playing' || this.state === 'paused') e.preventDefault();
        }
        const wasDown = this.keys[code];
        this.keys[code] = true;

        if (!wasDown) {
          if (code === 'KeyP') this.togglePause();
          if (code === 'KeyR' && (this.state === 'playing' || this.state === 'paused' || this.state === 'gameover')) {
            this.restartLevel();
          }
          if (this.state === 'playing') {
            if (code === 'KeyW' || code === 'Space' || code === 'ArrowUp') {
              this.jumpBuffer = 0.12;
            }
            if (code === 'KeyE') {
              this.handleInteractPress();
            }
          }
        }
      });

      window.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });

      this.canvas.addEventListener('mousemove', (e) => {
        const rect = this.canvas.getBoundingClientRect();
        this.mouse.x = clamp(((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH, 0, CANVAS_WIDTH);
        this.mouse.y = clamp(((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT, 0, CANVAS_HEIGHT);
      });

      this.canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        this.sfx.ensure();
        const rect = this.canvas.getBoundingClientRect();
        this.mouse.x = clamp(((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH, 0, CANVAS_WIDTH);
        this.mouse.y = clamp(((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT, 0, CANVAS_HEIGHT);
        this.mouse.down = true;
        if (this.state === 'playing') {
          this.handleCanvasClick();
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.mouse.down = false;
      });

      // UI Buttons
      document.getElementById('btn-start').addEventListener('click', () => {
        this.sfx.ensure();
        this.score = 0;
        this.levelStartScore = 0;
        this.loadLevel(1, true);
        this.setState('playing');
        this.showBanner('CHAMBER 1: ACTIVATE CRANK [E], LOCK RING & SCAN THERMAL SOURCE!', 4.2);
      });

      document.getElementById('btn-pause').addEventListener('click', () => this.togglePause());
      document.getElementById('btn-resume').addEventListener('click', () => this.togglePause());
      document.getElementById('btn-restart').addEventListener('click', () => this.restartLevel());
      document.getElementById('btn-pause-restart').addEventListener('click', () => this.restartLevel());
      document.getElementById('btn-gameover-restart').addEventListener('click', () => this.restartLevel());

      document.getElementById('btn-next-level').addEventListener('click', () => {
        this.levelStartScore = this.score;
        this.loadLevel(2, true);
        this.setState('playing');
        this.showBanner('CHAMBER 2: MAP BOTH HEAT SOURCES BEFORE LULLS STALL THE RINGS!', 4.5);
      });

      document.getElementById('btn-play-again').addEventListener('click', () => {
        this.score = 0;
        this.levelStartScore = 0;
        this.loadLevel(1, true);
        this.setState('playing');
      });

      const muteBtn = document.getElementById('btn-mute');
      muteBtn.addEventListener('click', () => {
        this.sfx.muted = !this.sfx.muted;
        muteBtn.textContent = this.sfx.muted ? 'SFX: OFF' : 'SFX: ON';
      });
    }

    setState(newState) {
      this.state = newState;
      Object.values(this.overlays).forEach((el) => el.classList.remove('active'));
      if (newState === 'start') this.overlays.start.classList.add('active');
      if (newState === 'paused') this.overlays.pause.classList.add('active');
      if (newState === 'levelComplete') this.overlays.levelComplete.classList.add('active');
      if (newState === 'gameover') this.overlays.gameover.classList.add('active');
      if (newState === 'victory') this.overlays.victory.classList.add('active');
    }

    togglePause() {
      if (this.state === 'playing') {
        this.setState('paused');
      } else if (this.state === 'paused') {
        this.setState('playing');
      }
    }

    restartLevel() {
      this.score = this.levelStartScore;
      this.loadLevel(this.currentLevelNum, true);
      this.setState('playing');
      this.showBanner(`CHAMBER ${this.currentLevelNum} RESET`, 2.0);
    }

    loadLevel(num, resetScoreAnchor = false) {
      this.currentLevelNum = num;
      if (resetScoreAnchor) this.score = this.levelStartScore;
      this.level = createLevelData(num);
      this.timeElapsed = 0;
      this.stageTimer = this.level.timerLimit || 0;
      this.crankMomentum = 0;
      this.windCycleTime = 0;
      this.windStrength = num === 1 ? 0.74 : 0.9;
      this.windPhase = num === 1 ? 'STEADY' : 'GUST';
      this.particles = [];
      this.floatingTexts = [];
      this.rayResult = null;
      this.jumpBuffer = 0;

      this.player = {
        x: this.level.playerStart.x,
        y: this.level.playerStart.y,
        w: 30,
        h: 48,
        vx: 0,
        vy: 0,
        onGround: false,
        coyoteTimer: 0,
        facing: 1,
        aimAngle: -0.35,
        health: 100,
        maxHealth: 100,
        invulnTimer: 0,
        walkPhase: 0
      };

      this.updateHUD();
    }

    showBanner(text, duration = 2.6) {
      this.hud.banner.textContent = text;
      this.hud.banner.classList.remove('hidden');
      this.bannerTimer = duration;
    }

    spawnFloatingText(x, y, text, color = '#f2ca74') {
      this.floatingTexts.push({ x, y, text, color, life: 1.25, maxLife: 1.25 });
    }

    spawnParticles(x, y, count, color, speed = 120, life = 0.7, upward = 0) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = speed * (0.35 + Math.random() * 0.75);
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - upward,
          size: 2 + Math.random() * 3.5,
          color,
          life: life * (0.6 + Math.random() * 0.6),
          maxLife: life
        });
      }
    }

    // -------------------------------------------------------------------------
    // Player Interactions (Cranks & Puzzle Rings)
    // -------------------------------------------------------------------------
    pumpCrank(crank, amount) {
      const windMult = this.level.hasWindCycles
        ? (this.windPhase === 'GUST' ? 1.32 : 0.62)
        : 1.0;
      const before = this.crankMomentum;
      this.crankMomentum = clamp(this.crankMomentum + amount * windMult, 0, 100);
      crank.handleAngle += 0.65;
      this.sfx.crank();
      this.spawnParticles(crank.x, crank.y - 36, 7, '#ffd166', 95, 0.45, 20);
      if (before < 10 && this.crankMomentum >= 10) {
        this.spawnFloatingText(crank.x, crank.y - 68, 'GEARS ENGAGED!', '#4de2f7');
      }
    }

    tryLockRing(ring) {
      if (ring.locked) return true;
      if (this.crankMomentum < 5) {
        this.spawnFloatingText(ring.x, ring.y - 58, 'NEED MOMENTUM!', '#ff7d2c');
        return false;
      }
      if (ring.inSweetSpot) {
        ring.locked = true;
        ring.angle = ring.targetAngle;
        this.score += 150;
        this.sfx.lock();
        this.spawnParticles(ring.x, ring.y, 18, '#44e396', 145, 0.75);
        this.spawnFloatingText(ring.x, ring.y - 62, 'RING ALIGNED! +150', '#44e396');
        this.showBanner('RING ALIGNED! AIM RADIANT SENSOR AT THE HEAT SOURCE & HOLD CLICK!', 3.2);
        return true;
      }
      this.spawnFloatingText(ring.x, ring.y - 58, 'WAIT FOR GOLD ARC!', '#ffd166');
      return false;
    }

    handleInteractPress() {
      const px = this.player.x + this.player.w / 2;
      const py = this.player.y + this.player.h / 2;

      // Priority 1: Nearby unlocked Puzzle Ring in sweet spot
      for (const ring of this.level.rings) {
        const dist = Math.hypot(px - ring.x, py - ring.y);
        if (!ring.locked && dist < 130) {
          this.tryLockRing(ring);
          return;
        }
      }

      // Priority 2: Nearby Momentum Crank
      for (const crank of this.level.cranks) {
        const dist = Math.hypot(px - crank.x, py - (crank.y - 30));
        if (dist < 105) {
          this.pumpCrank(crank, 26);
          return;
        }
      }
    }

    handleCanvasClick() {
      const px = this.player.x + this.player.w / 2;
      const py = this.player.y + this.player.h / 2;

      // Check if clicking directly on an unlocked Puzzle Ring's optical core
      for (const ring of this.level.rings) {
        const mouseDist = Math.hypot(this.mouse.x - ring.x, this.mouse.y - ring.y);
        if (!ring.locked && mouseDist <= ring.radius + 20) {
          this.tryLockRing(ring);
          return;
        }
      }

      // Check if clicking on a Momentum Crank when reasonably close
      for (const crank of this.level.cranks) {
        const mouseDist = Math.hypot(this.mouse.x - crank.x, this.mouse.y - (crank.y - 32));
        const playerDist = Math.hypot(px - crank.x, py - (crank.y - 30));
        if (mouseDist <= 55 && playerDist <= 145) {
          this.pumpCrank(crank, 26);
          return;
        }
      }
    }

    // -------------------------------------------------------------------------
    // Update Loop
    // -------------------------------------------------------------------------
    loop(now) {
      const dt = Math.min((now - this.lastFrame) / 1000, 0.05);
      this.lastFrame = now;

      if (this.state === 'playing') {
        this.update(dt, now);
      } else {
        // Gentle idle wind particles even on menus
        this.updateWindParticles(dt);
      }

      this.render();
      requestAnimationFrame((t) => this.loop(t));
    }

    update(dt, nowMs) {
      this.timeElapsed += dt;

      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) this.hud.banner.classList.add('hidden');
      }

      this.updateWind(dt);
      this.updatePlayer(dt);
      this.updateCranksAndGears(dt);
      this.updateRings(dt);
      this.updateRadiantSensor(dt, nowMs);
      this.updateVents(dt);
      this.updateParticles(dt);
      this.updateWindParticles(dt);

      // Level 2 Countdown Timer
      if (this.level.timerLimit !== null) {
        this.stageTimer = Math.max(0, this.stageTimer - dt);
        if (this.stageTimer <= 0) {
          this.triggerGameOver('Chamber 2 timer expired before both heat sources were mapped.');
          return;
        }
      }

      this.updateHUD();
    }

    updateWind(dt) {
      if (!this.level.hasWindCycles) {
        this.windPhase = 'STEADY';
        this.windStrength = 0.72 + Math.sin(this.timeElapsed * 0.9) * 0.06;
        return;
      }

      // Level 2: 8.5s GUST followed by 5.5s LULL (14s cycle)
      this.windCycleTime = (this.windCycleTime + dt) % 14;
      const prevPhase = this.windPhase;
      if (this.windCycleTime < 8.5) {
        this.windPhase = 'GUST';
        const t = this.windCycleTime / 8.5;
        this.windStrength = 0.82 + Math.sin(t * Math.PI) * 0.18;
      } else {
        this.windPhase = 'LULL';
        const t = (this.windCycleTime - 8.5) / 5.5;
        this.windStrength = 0.24 - Math.sin(t * Math.PI) * 0.14;
      }

      if (prevPhase !== this.windPhase) {
        if (this.windPhase === 'LULL') {
          this.showBanner('WIND LULL! MOMENTUM DRAINING FAST – RE-CRANK SOON!', 2.8);
        } else {
          this.showBanner('WIND GUST SURGING! CRANK FOR RAPID MOMENTUM!', 2.4);
        }
      }
    }

    updatePlayer(dt) {
      const p = this.player;
      if (p.invulnTimer > 0) p.invulnTimer -= dt;
      if (this.jumpBuffer > 0) this.jumpBuffer -= dt;

      const left = this.keys['KeyA'] || this.keys['ArrowLeft'];
      const right = this.keys['KeyD'] || this.keys['ArrowRight'];
      const dir = (right ? 1 : 0) - (left ? 1 : 0);

      if (dir !== 0) {
        p.vx = clamp(p.vx + dir * MOVE_ACCEL * dt, -MAX_SPEED, MAX_SPEED);
        p.facing = dir;
        if (p.onGround) p.walkPhase += dt * 13;
      } else {
        const drop = MOVE_DECEL * dt;
        if (Math.abs(p.vx) <= drop) p.vx = 0;
        else p.vx -= Math.sign(p.vx) * drop;
      }

      if (p.onGround) p.coyoteTimer = 0.11;
      else p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);

      if (this.jumpBuffer > 0 && p.coyoteTimer > 0) {
        p.vy = JUMP_VEL;
        p.onGround = false;
        p.coyoteTimer = 0;
        this.jumpBuffer = 0;
        this.sfx.jump();
        this.spawnParticles(p.x + p.w / 2, p.y + p.h, 5, '#9aa7b8', 60, 0.35);
      }

      p.vy = Math.min(p.vy + GRAVITY * dt, 920);

      // Horizontal Move + Solid Wall Collision
      p.x += p.vx * dt;
      p.x = clamp(p.x, 8, CANVAS_WIDTH - p.w - 8);
      for (const plat of this.level.platforms) {
        if (!plat.solid) continue;
        if (p.x + p.w > plat.x && p.x < plat.x + plat.w && p.y + p.h > plat.y + 4 && p.y < plat.y + plat.h - 4) {
          if (p.vx > 0) p.x = plat.x - p.w;
          else if (p.vx < 0) p.x = plat.x + plat.w;
          p.vx = 0;
        }
      }

      // Vertical Move + Platform Landing
      const prevBottom = p.y + p.h;
      p.y += p.vy * dt;
      p.onGround = false;

      const dropThrough = this.keys['KeyS'] || this.keys['ArrowDown'];

      for (const plat of this.level.platforms) {
        const overlapX = p.x + p.w > plat.x + 2 && p.x < plat.x + plat.w - 2;
        if (!overlapX) continue;

        if (plat.solid) {
          if (p.vy >= 0 && prevBottom <= plat.y + 10 && p.y + p.h >= plat.y) {
            p.y = plat.y - p.h;
            p.vy = 0;
            p.onGround = true;
          } else if (p.vy < 0 && p.y <= plat.y + plat.h && prevBottom > plat.y + plat.h) {
            p.y = plat.y + plat.h;
            p.vy = 0;
          }
        } else if (!dropThrough) {
          if (p.vy >= 0 && prevBottom <= plat.y + 9 && p.y + p.h >= plat.y) {
            p.y = plat.y - p.h;
            p.vy = 0;
            p.onGround = true;
          }
        }
      }

      if (p.y < 8) {
        p.y = 8;
        p.vy = 0;
      }

      // Smoothly update Bolometer Aim Angle toward Mouse
      const originX = p.x + p.w / 2;
      const originY = p.y + 18;
      p.aimAngle = Math.atan2(this.mouse.y - originY, this.mouse.x - originX);

      // Allow holding E near a crank for continuous cranking
      this.crankHoldCooldown = Math.max(0, this.crankHoldCooldown - dt);
      if (this.keys['KeyE'] && this.crankHoldCooldown <= 0) {
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        for (const crank of this.level.cranks) {
          if (Math.hypot(cx - crank.x, cy - (crank.y - 30)) < 105) {
            this.pumpCrank(crank, 14);
            this.crankHoldCooldown = 0.2;
            break;
          }
        }
      }
    }

    updateCranksAndGears(dt) {
      const prevMom = this.crankMomentum;

      // Momentum decay based on wind phase
      let decay = 2.0;
      if (this.level.hasWindCycles) {
        decay = this.windPhase === 'LULL' ? 11.5 : 2.8;
      }
      if (this.crankMomentum > 0) {
        this.crankMomentum = Math.max(0, this.crankMomentum - decay * dt);
      }

      // Rotate cranks smoothly with momentum
      const baseOmega = (this.crankMomentum / 100) * 4.4;
      for (const crank of this.level.cranks) {
        crank.handleAngle += baseOmega * dt;
      }

      // Coupled gear rotation transfer
      for (const gear of this.level.gears) {
        gear.angularVel = baseOmega * gear.dir * gear.ratio;
        gear.angle += gear.angularVel * dt;
      }

      // Check stall condition
      if (prevMom > 0 && this.crankMomentum <= 0) {
        let stalledAny = false;
        for (const ring of this.level.rings) {
          const heat = this.level.heatSources.find((h) => h.id === ring.targetHeatId);
          if (ring.locked && heat && !heat.discovered) {
            ring.locked = false;
            stalledAny = true;
          }
        }
        if (stalledAny) {
          this.sfx.stall();
          this.showBanner('MECHANISM STALLED! RE-CRANK & REALIGN PUZZLE RING!', 2.8);
        }
      }
    }

    updateRings(dt) {
      for (const ring of this.level.rings) {
        const gear = this.level.gears.find((g) => g.id === ring.gearId);
        const omega = gear ? gear.angularVel * ring.speedMult : 0;

        if (!ring.locked) {
          const diff = angleDiff(ring.angle, ring.targetAngle);
          ring.inSweetSpot = this.crankMomentum >= 5 && diff <= ring.tolerance;
          // Gentle detent inside sweet spot so alignment is crisp and fair
          const detent = ring.inSweetSpot ? 0.55 : 1.0;
          ring.angle = normalizeAngle(ring.angle + omega * detent * dt);
        } else {
          ring.inSweetSpot = true;
        }
      }
    }

    updateRadiantSensor(dt, nowMs) {
      const p = this.player;
      const ox = p.x + p.w / 2 + Math.cos(p.aimAngle) * 14;
      const oy = p.y + 18 + Math.sin(p.aimAngle) * 14;
      const dx = Math.cos(p.aimAngle);
      const dy = Math.sin(p.aimAngle);
      let maxT = 1400;

      // Intersect solid baffles & ground/walls
      for (const plat of this.level.platforms) {
        if (!plat.solid) continue;
        const t = rayRectIntersect(ox, oy, dx, dy, plat);
        if (t !== null && t < maxT) maxT = t;
      }

      // Check chamber outer boundary
      const wallRects = [
        { x: -10, y: 0, w: 10, h: CANVAS_HEIGHT },
        { x: CANVAS_WIDTH, y: 0, w: 10, h: CANVAS_HEIGHT },
        { x: 0, y: -10, w: CANVAS_WIDTH, h: 10 }
      ];
      for (const wr of wallRects) {
        const t = rayRectIntersect(ox, oy, dx, dy, wr);
        if (t !== null && t < maxT) maxT = t;
      }

      // Check Heat Sources along ray before obstacle hit
      let hitHeat = null;
      let hitHeatT = maxT;
      for (const heat of this.level.heatSources) {
        const t = rayCircleIntersect(ox, oy, dx, dy, heat.x, heat.y, heat.radius + 8);
        if (t !== null && t < hitHeatT) {
          hitHeatT = t;
          hitHeat = heat;
        }
      }

      const endT = hitHeat ? hitHeatT : maxT;
      this.rayResult = {
        ox,
        oy,
        ex: ox + dx * endT,
        ey: oy + dy * endT,
        hitHeat,
        active: this.mouse.down
      };

      // Decay uncompleted heat scans gently when not scanning them
      for (const heat of this.level.heatSources) {
        if (heat.discovered) continue;
        const beingScanned = this.mouse.down && hitHeat === heat;
        if (!beingScanned) {
          heat.scanProgress = Math.max(0, heat.scanProgress - dt * 0.9);
        }
      }

      if (this.mouse.down) {
        this.sfx.beamHum(nowMs);
        if (Math.random() < 0.45) {
          this.spawnParticles(this.rayResult.ex, this.rayResult.ey, 1, '#4de2f7', 55, 0.25);
        }

        if (hitHeat && !hitHeat.discovered) {
          const ring = this.level.rings.find((r) => r.id === hitHeat.ringId);
          const ringReady = ring && ring.locked && this.crankMomentum > 0;

          if (ringReady) {
            hitHeat.scanProgress = Math.min(1, hitHeat.scanProgress + dt * 1.4);
            this.spawnParticles(hitHeat.x, hitHeat.y, 2, '#ff9f43', 85, 0.35);

            if (hitHeat.scanProgress >= 1) {
              hitHeat.discovered = true;
              this.score += 500;
              this.sfx.discover();
              this.spawnParticles(hitHeat.x, hitHeat.y, 34, '#ff7d2c', 210, 0.95);
              this.spawnParticles(hitHeat.x, hitHeat.y, 18, '#ffd166', 140, 0.8);
              this.spawnFloatingText(hitHeat.x, hitHeat.y - 46, 'HEAT SOURCE MAPPED! +500', '#ff9f43');
              this.checkLevelWin();
            }
          } else {
            hitHeat.scanProgress = 0;
            if (Math.random() < 0.08) {
              const msg = !ring || !ring.locked ? 'ALIGN RING FIRST!' : 'NEED CRANK MOMENTUM!';
              this.spawnFloatingText(hitHeat.x, hitHeat.y - 42, msg, '#4de2f7');
            }
          }
        }
      }
    }

    updateVents(dt) {
      const p = this.player;
      for (const vent of this.level.vents) {
        const t = (this.timeElapsed + vent.phase) % vent.cycle;
        const warnStart = vent.cycle * 0.45;
        const activeStart = vent.cycle * 0.72;

        if (t >= activeStart) {
          vent.state = 'ACTIVE';
          if (Math.random() < 0.6) {
            this.particles.push({
              x: vent.x - 10 + Math.random() * 20,
              y: vent.y - 8,
              vx: (Math.random() - 0.5) * 35,
              vy: -170 - Math.random() * 90,
              size: 4 + Math.random() * 4,
              color: 'rgba(215, 244, 255, 0.8)',
              life: 0.42,
              maxLife: 0.42
            });
          }

          // Damage check
          const vx1 = vent.x - vent.w / 2;
          const vy1 = vent.y - vent.h;
          const overlap =
            p.x + p.w > vx1 &&
            p.x < vx1 + vent.w &&
            p.y + p.h > vy1 &&
            p.y < vent.y;

          if (overlap && p.invulnTimer <= 0) {
            p.health = Math.max(0, p.health - 25);
            p.invulnTimer = 1.25;
            p.vy = -340;
            p.vx = (p.x + p.w / 2 < vent.x ? -1 : 1) * 210;
            this.sfx.damage();
            this.spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 14, '#ff4d5e', 140, 0.55);
            this.spawnFloatingText(p.x + p.w / 2, p.y - 14, '-25 INTEGRITY', '#ff4d5e');

            if (p.health <= 0) {
              this.triggerGameOver('Bolometer integrity reached zero from scalding steam.');
              return;
            }
          }
        } else if (t >= warnStart) {
          vent.state = 'WARNING';
        } else {
          vent.state = 'IDLE';
        }
      }
    }

    updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y -= 34 * dt;
        ft.life -= dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
    }

    updateWindParticles(dt) {
      const speedFactor = 0.35 + this.windStrength * 1.45;
      for (const s of this.windStreaks) {
        s.x += s.speed * speedFactor * dt;
        if (s.x > CANVAS_WIDTH + 60) {
          s.x = -s.len - 20;
          s.y = 45 + Math.random() * (CANVAS_HEIGHT - 130);
        }
      }
    }

    checkLevelWin() {
      const allMapped = this.level.heatSources.every((h) => h.discovered);
      if (!allMapped) return;

      const healthBonus = this.player.health * 3;
      const timeBonus = this.level.timerLimit ? Math.round(this.stageTimer * 8) : 0;
      this.score += healthBonus + timeBonus;
      this.updateHUD();
      this.sfx.victory();

      if (this.currentLevelNum === 1) {
        document.getElementById('level-complete-stats').textContent =
          `Chamber 1 thermal source mapped! Integrity Bonus: +${healthBonus} • Total Score: ${this.score}`;
        this.setState('levelComplete');
      } else {
        document.getElementById('victory-stats').textContent =
          `Both hidden heat sources mapped with ${Math.ceil(this.stageTimer)}s remaining! Time Bonus: +${timeBonus} • Final Score: ${this.score}`;
        this.setState('victory');
      }
    }

    triggerGameOver(reason) {
      this.updateHUD();
      this.sfx.stall();
      document.getElementById('gameover-reason').textContent = reason;
      this.setState('gameover');
    }

    updateHUD() {
      const mappedCount = this.level.heatSources.filter((h) => h.discovered).length;
      const totalHeat = this.level.heatSources.length;
      const lockedCount = this.level.rings.filter((r) => r.locked).length;
      const totalRings = this.level.rings.length;

      this.hud.level.textContent = `${this.currentLevelNum} / 2`;
      this.hud.healthText.textContent = `${this.player.health}%`;
      this.hud.healthBar.style.width = `${this.player.health}%`;
      this.hud.healthBar.style.background =
        this.player.health > 50
          ? 'linear-gradient(90deg, #32c97a, #65f2a8)'
          : this.player.health > 25
          ? 'linear-gradient(90deg, #e0a030, #ffd166)'
          : 'linear-gradient(90deg, #d9384a, #ff6b7a)';

      this.hud.score.textContent = this.score;
      this.hud.heat.textContent = `${mappedCount} / ${totalHeat}`;
      this.hud.momentumText.textContent = `${Math.round(this.crankMomentum)}%`;
      this.hud.momentumBar.style.width = `${this.crankMomentum}%`;

      this.hud.windText.textContent = `${this.windPhase} ${Math.round(this.windStrength * 100)}%`;
      this.hud.windBar.style.width = `${Math.round(this.windStrength * 100)}%`;
      this.hud.windBar.style.background =
        this.windPhase === 'LULL'
          ? 'linear-gradient(90deg, #64748b, #94a3b8)'
          : 'linear-gradient(90deg, #27a7d8, #5ef0ff)';

      this.hud.rings.textContent = `${lockedCount} / ${totalRings}`;

      if (this.level.timerLimit !== null) {
        this.hud.timerBox.classList.remove('hidden');
        const secs = Math.ceil(this.stageTimer);
        this.hud.timer.textContent = `${secs}s`;
        this.hud.timer.classList.toggle('urgent', secs <= 20);
      } else {
        this.hud.timerBox.classList.add('hidden');
      }
    }

    // -------------------------------------------------------------------------
    // Rendering
    // -------------------------------------------------------------------------
    render() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      this.drawBackground(ctx);
      this.drawWindStreaks(ctx);
      this.drawWindSculptures(ctx);
      this.drawMechanicalLinkages(ctx);
      this.drawGears(ctx);
      this.drawPlatforms(ctx);
      this.drawVents(ctx);
      this.drawCranks(ctx);
      this.drawPuzzleRings(ctx);
      this.drawHeatSources(ctx);
      this.drawRadiantBeamAndAim(ctx);
      this.drawPlayer(ctx);
      this.drawParticlesAndText(ctx);
      this.drawChamberGuidance(ctx);
    }

    drawBackground(ctx) {
      // Dark metallic chamber gradient
      const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
      bg.addColorStop(0, '#0c1018');
      bg.addColorStop(0.6, '#131a26');
      bg.addColorStop(1, '#0b0e14');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      // Architectural arches & girders
      ctx.strokeStyle = 'rgba(212, 164, 74, 0.08)';
      ctx.lineWidth = 2;
      for (let x = 150; x < CANVAS_WIDTH; x += 300) {
        ctx.beginPath();
        ctx.arc(x, 260, 120, Math.PI, 0);
        ctx.lineTo(x + 120, 600);
        ctx.moveTo(x - 120, 260);
        ctx.lineTo(x - 120, 600);
        ctx.stroke();
      }

      // Vertical steam pipes in background
      ctx.fillStyle = '#18202e';
      [60, 390, 810, 1140].forEach((px) => {
        ctx.fillRect(px, 0, 16, CANVAS_HEIGHT);
        ctx.fillStyle = 'rgba(242, 202, 116, 0.12)';
        ctx.fillRect(px + 2, 0, 3, CANVAS_HEIGHT);
        ctx.fillStyle = '#18202e';
      });

      // Subtle blueprint grid
      ctx.strokeStyle = 'rgba(77, 226, 247, 0.03)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < CANVAS_WIDTH; gx += 60) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, CANVAS_HEIGHT);
        ctx.stroke();
      }
      for (let gy = 0; gy < CANVAS_HEIGHT; gy += 60) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(CANVAS_WIDTH, gy);
        ctx.stroke();
      }
    }

    drawWindStreaks(ctx) {
      ctx.save();
      const tint = this.windPhase === 'LULL' ? '148, 163, 184' : '94, 240, 255';
      for (const s of this.windStreaks) {
        const a = s.alpha * (0.4 + this.windStrength * 0.9);
        ctx.strokeStyle = `rgba(${tint}, ${a.toFixed(3)})`;
        ctx.lineWidth = this.windPhase === 'GUST' ? 2.2 : 1.4;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.quadraticCurveTo(s.x + s.len * 0.5, s.y - 5, s.x + s.len, s.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawWindSculptures(ctx) {
      for (const sc of this.level.sculptures) {
        ctx.save();
        ctx.translate(sc.x, sc.y);
        ctx.scale(sc.scale, sc.scale);

        // Brass pedestal ring
        ctx.strokeStyle = 'rgba(212, 164, 74, 0.25)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 56, 0, Math.PI * 2);
        ctx.stroke();

        // Spinning anemometer turbine blades driven by wind strength
        const rot = this.timeElapsed * (1.2 + this.windStrength * 4.5);
        ctx.rotate(rot);
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.strokeStyle = 'rgba(212, 164, 74, 0.35)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(52, 0);
          ctx.stroke();

          ctx.fillStyle = this.windPhase === 'LULL' ? 'rgba(148, 163, 184, 0.3)' : 'rgba(77, 226, 247, 0.35)';
          ctx.beginPath();
          ctx.arc(52, 0, 9, -Math.PI / 2, Math.PI / 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    drawMechanicalLinkages(ctx) {
      ctx.save();
      const energized = this.crankMomentum > 2;
      const pulseOffset = (this.timeElapsed * (this.crankMomentum * 1.1)) % 24;

      const drawLink = (ax, ay, bx, by) => {
        ctx.strokeStyle = '#2b3444';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.strokeStyle = energized ? 'rgba(242, 202, 116, 0.85)' : 'rgba(123, 93, 39, 0.45)';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 14]);
        ctx.lineDashOffset = -pulseOffset;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.setLineDash([]);
      };

      for (const gear of this.level.gears) {
        if (!gear.linkedTo) continue;
        const targets = Array.isArray(gear.linkedTo) ? gear.linkedTo : [gear.linkedTo];
        for (const tid of targets) {
          const targetObj =
            this.level.gears.find((g) => g.id === tid) ||
            this.level.rings.find((r) => r.id === tid);
          if (targetObj) drawLink(gear.x, gear.y, targetObj.x, targetObj.y);
        }
      }

      // Draw optical fiber conduit from each Puzzle Ring to its Heat Source
      for (const ring of this.level.rings) {
        const heat = this.level.heatSources.find((h) => h.id === ring.targetHeatId);
        if (!heat) continue;
        const active = ring.locked && this.crankMomentum > 0;
        ctx.strokeStyle = heat.discovered
          ? 'rgba(255, 125, 44, 0.7)'
          : active
          ? 'rgba(68, 227, 150, 0.75)'
          : 'rgba(120, 140, 165, 0.25)';
        ctx.lineWidth = active || heat.discovered ? 3 : 1.5;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.moveTo(ring.x, ring.y);
        ctx.lineTo(heat.x, heat.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    drawGearShape(ctx, x, y, r, teeth, angle, color, activeGlow) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);

      if (activeGlow > 0.08) {
        ctx.shadowColor = '#f2ca74';
        ctx.shadowBlur = 14 * activeGlow;
      }

      const outerR = r + 7;
      const innerR = r - 3;
      ctx.fillStyle = color;
      ctx.strokeStyle = '#3d2c10';
      ctx.lineWidth = 2;

      ctx.beginPath();
      for (let i = 0; i < teeth; i++) {
        const a0 = (i / teeth) * Math.PI * 2;
        const step = (Math.PI * 2) / teeth;
        ctx.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
        ctx.lineTo(Math.cos(a0 + step * 0.18) * outerR, Math.sin(a0 + step * 0.18) * outerR);
        ctx.lineTo(Math.cos(a0 + step * 0.48) * outerR, Math.sin(a0 + step * 0.48) * outerR);
        ctx.lineTo(Math.cos(a0 + step * 0.66) * innerR, Math.sin(a0 + step * 0.66) * innerR);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner cutout spokes
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#121722';
      for (let s = 0; s < 5; s++) {
        const sa = (s / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(sa) * (r * 0.52), Math.sin(sa) * (r * 0.52), r * 0.19, 0, Math.PI * 2);
        ctx.fill();
      }

      // Center axle hub
      ctx.fillStyle = '#f2ca74';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawGears(ctx) {
      const glow = this.crankMomentum / 100;
      for (const g of this.level.gears) {
        this.drawGearShape(ctx, g.x, g.y, g.radius, g.teeth, g.angle, g.color, glow);
      }
    }

    drawPlatforms(ctx) {
      for (const plat of this.level.platforms) {
        ctx.save();
        if (plat.solid) {
          const grad = ctx.createLinearGradient(plat.x, plat.y, plat.x, plat.y + plat.h);
          grad.addColorStop(0, '#2a3342');
          grad.addColorStop(1, '#141923');
          ctx.fillStyle = grad;
          ctx.fillRect(plat.x, plat.y, plat.w, plat.h);

          ctx.fillStyle = '#b98938';
          ctx.fillRect(plat.x, plat.y, plat.w, 4);
        } else {
          // One-way brass catwalk platform
          ctx.fillStyle = '#242d3d';
          ctx.fillRect(plat.x, plat.y, plat.w, plat.h);

          ctx.fillStyle = '#d4a44a';
          ctx.fillRect(plat.x, plat.y, plat.w, 4);

          // Rivets
          ctx.fillStyle = '#f2ca74';
          for (let rx = plat.x + 14; rx < plat.x + plat.w - 10; rx += 32) {
            ctx.beginPath();
            ctx.arc(rx, plat.y + 11, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.strokeStyle = '#473619';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
        ctx.restore();
      }
    }

    drawVents(ctx) {
      for (const v of this.level.vents) {
        ctx.save();
        // Brass grate base
        ctx.fillStyle = v.state === 'ACTIVE' ? '#ff5d6c' : v.state === 'WARNING' ? '#f59e0b' : '#3a4659';
        ctx.fillRect(v.x - v.w / 2, v.y - 8, v.w, 10);
        ctx.strokeStyle = '#d4a44a';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(v.x - v.w / 2, v.y - 8, v.w, 10);

        if (v.state === 'WARNING') {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
          ctx.fillRect(v.x - v.w / 2 + 4, v.y - v.h * 0.55, v.w - 8, v.h * 0.55);
          ctx.font = 'bold 10px sans-serif';
          ctx.fillStyle = '#ffd166';
          ctx.textAlign = 'center';
          ctx.fillText('STEAM!', v.x, v.y - 16);
        } else if (v.state === 'ACTIVE') {
          const plume = ctx.createLinearGradient(v.x, v.y, v.x, v.y - v.h);
          plume.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
          plume.addColorStop(0.5, 'rgba(140, 235, 255, 0.55)');
          plume.addColorStop(1, 'rgba(140, 235, 255, 0.0)');
          ctx.fillStyle = plume;
          ctx.fillRect(v.x - v.w / 2 + 2, v.y - v.h, v.w - 4, v.h);
        }
        ctx.restore();
      }
    }

    drawCranks(ctx) {
      const px = this.player.x + this.player.w / 2;
      const py = this.player.y + this.player.h / 2;

      for (const c of this.level.cranks) {
        const cx = c.x;
        const cy = c.y - 36;
        const near = Math.hypot(px - cx, py - cy) < 105;

        ctx.save();
        // Pedestal
        ctx.fillStyle = '#2d3748';
        ctx.fillRect(cx - 14, cy, 28, 36);
        ctx.strokeStyle = '#d4a44a';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 14, cy, 28, 36);

        // Momentum arc gauge around crank
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(cx, cy, 38, Math.PI * 0.8, Math.PI * 2.2);
        ctx.stroke();

        if (this.crankMomentum > 0) {
          ctx.strokeStyle = this.crankMomentum > 25 ? '#ffd166' : '#ff7d2c';
          ctx.beginPath();
          ctx.arc(cx, cy, 38, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * (this.crankMomentum / 100)));
          ctx.stroke();
        }

        // Rotating Crank Arm & Handle
        const hx = cx + Math.cos(c.handleAngle) * 26;
        const hy = cy + Math.sin(c.handleAngle) * 26;
        ctx.strokeStyle = '#f2ca74';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        ctx.fillStyle = '#c86d3b';
        ctx.beginPath();
        ctx.arc(hx, hy, 7, 0, Math.PI * 2);
        ctx.fill();

        // Prompt Label
        ctx.textAlign = 'center';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillStyle = near ? '#44e396' : '#f2ca74';
        ctx.fillText(near ? '[E] / CLICK TO CRANK' : `${c.label} (${Math.round(this.crankMomentum)}%)`, cx, cy - 48);
        ctx.restore();
      }
    }

    drawPuzzleRings(ctx) {
      const px = this.player.x + this.player.w / 2;
      const py = this.player.y + this.player.h / 2;

      for (const r of this.level.rings) {
        const near = Math.hypot(px - r.x, py - r.y) < 130;
        ctx.save();
        ctx.translate(r.x, r.y);

        // Outer fixed brass ring
        ctx.strokeStyle = r.locked ? '#44e396' : '#7b5d27';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
        ctx.stroke();

        // Target alignment golden arc
        ctx.strokeStyle = r.locked ? '#44e396' : r.inSweetSpot ? '#44e396' : '#ffd166';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(0, 0, r.radius + 7, r.targetAngle - r.tolerance, r.targetAngle + r.tolerance);
        ctx.stroke();

        // Fixed Target Triangle Marker
        const tx = Math.cos(r.targetAngle) * (r.radius + 17);
        const ty = Math.sin(r.targetAngle) * (r.radius + 17);
        ctx.fillStyle = r.inSweetSpot || r.locked ? '#44e396' : '#ffd166';
        ctx.beginPath();
        ctx.arc(tx, ty, 5.5, 0, Math.PI * 2);
        ctx.fill();

        // Inner rotating ring
        ctx.rotate(r.angle);
        ctx.strokeStyle = this.crankMomentum > 5 || r.locked ? '#d4a44a' : '#4a5568';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, r.radius - 11, 0.25, Math.PI * 2 - 0.25);
        ctx.stroke();

        // Rotating Optical Prism Aperture Pointer
        ctx.fillStyle = r.locked ? '#44e396' : r.inSweetSpot ? '#65f2a8' : '#4de2f7';
        ctx.beginPath();
        ctx.moveTo(r.radius - 18, -7);
        ctx.lineTo(r.radius + 5, 0);
        ctx.lineTo(r.radius - 18, 7);
        ctx.closePath();
        ctx.fill();

        // Center Prism Core
        ctx.fillStyle = r.locked ? 'rgba(68, 227, 150, 0.25)' : 'rgba(77, 226, 247, 0.16)';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = r.locked ? '#44e396' : '#4de2f7';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.restore();

        // Status label
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = 'bold 11px sans-serif';
        if (r.locked) {
          ctx.fillStyle = '#44e396';
          ctx.fillText(`${r.label}: LOCKED`, r.x, r.y + r.radius + 20);
        } else if (r.inSweetSpot) {
          ctx.fillStyle = '#65f2a8';
          ctx.fillText(near ? 'PRESS [E] OR CLICK RING!' : 'CLICK RING TO LOCK!', r.x, r.y + r.radius + 20);
        } else {
          ctx.fillStyle = this.crankMomentum >= 5 ? '#f2ca74' : '#94a3b8';
          ctx.fillText(this.crankMomentum >= 5 ? `${r.label} (ROTATING)` : `${r.label} (STALLED)`, r.x, r.y + r.radius + 20);
        }
        ctx.restore();
      }
    }

    drawHeatSources(ctx) {
      for (const h of this.level.heatSources) {
        const ring = this.level.rings.find((r) => r.id === h.ringId);
        const ready = ring && ring.locked && this.crankMomentum > 0;

        ctx.save();
        ctx.translate(h.x, h.y);

        if (h.discovered) {
          // Blazing revealed orange heat source
          const pulse = 1 + Math.sin(this.timeElapsed * 5) * 0.08;
          const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, h.radius * 2.1 * pulse);
          glow.addColorStop(0, '#fff4d2');
          glow.addColorStop(0.35, '#ff9f43');
          glow.addColorStop(0.7, 'rgba(255, 107, 43, 0.45)');
          glow.addColorStop(1, 'rgba(255, 107, 43, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, h.radius * 2.1 * pulse, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ff7d2c';
          ctx.beginPath();
          ctx.arc(0, 0, h.radius * 0.72, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffeaa7';
          ctx.beginPath();
          ctx.arc(0, 0, h.radius * 0.36, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffd166';
          ctx.fillText('MAPPED ✓', 0, h.radius + 18);
        } else {
          // Hidden thermal pocket
          const shimmer = 0.12 + Math.sin(this.timeElapsed * 4) * 0.06;
          ctx.fillStyle = `rgba(255, 125, 44, ${ready ? shimmer + 0.1 : shimmer * 0.6})`;
          ctx.beginPath();
          ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = ready ? 'rgba(255, 170, 80, 0.75)' : 'rgba(130, 150, 175, 0.32)';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Scan progress ring
          if (h.scanProgress > 0) {
            ctx.strokeStyle = '#ff9f43';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(0, 0, h.radius + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * h.scanProgress);
            ctx.stroke();
          }

          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = ready ? '#ffb366' : '#7f8fa6';
          ctx.fillText(ready ? 'AIM & HOLD CLICK' : 'HIDDEN HEAT SOURCE', 0, h.radius + 18);
        }

        ctx.restore();
      }
    }

    drawRadiantBeamAndAim(ctx) {
      if (!this.rayResult) return;
      const { ox, oy, ex, ey, active } = this.rayResult;

      ctx.save();
      if (active) {
        // Outer glow beam
        ctx.strokeStyle = 'rgba(77, 226, 247, 0.35)';
        ctx.lineWidth = 12;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Inner radiant core
        ctx.strokeStyle = '#e6fcff';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Impact flare
        ctx.fillStyle = '#4de2f7';
        ctx.beginPath();
        ctx.arc(ex, ey, 6 + Math.sin(this.timeElapsed * 30) * 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Aiming direction indicator (dotted line)
        ctx.strokeStyle = 'rgba(77, 226, 247, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 7]);
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Steampunk Aiming Reticle at Cursor
      ctx.strokeStyle = active ? '#ffd166' : '#4de2f7';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(this.mouse.x, this.mouse.y, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(this.mouse.x - 16, this.mouse.y);
      ctx.lineTo(this.mouse.x - 6, this.mouse.y);
      ctx.moveTo(this.mouse.x + 6, this.mouse.y);
      ctx.lineTo(this.mouse.x + 16, this.mouse.y);
      ctx.moveTo(this.mouse.x, this.mouse.y - 16);
      ctx.lineTo(this.mouse.x, this.mouse.y - 6);
      ctx.moveTo(this.mouse.x, this.mouse.y + 6);
      ctx.lineTo(this.mouse.x, this.mouse.y + 16);
      ctx.stroke();
      ctx.restore();
    }

    drawPlayer(ctx) {
      const p = this.player;
      if (p.invulnTimer > 0 && Math.floor(this.timeElapsed * 16) % 2 === 0) return;

      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;

      ctx.save();
      ctx.translate(cx, cy);

      // Animated Legs
      const stride = p.onGround ? Math.sin(p.walkPhase) * 6 : 4;
      ctx.strokeStyle = '#3b2d22';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-5, 12);
      ctx.lineTo(-5 - stride, 23);
      ctx.moveTo(5, 12);
      ctx.lineTo(5 + stride, 23);
      ctx.stroke();

      // Steampunk Coat Torso
      ctx.fillStyle = '#7c4a2d';
      ctx.strokeStyle = '#d4a44a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-11, -7, 22, 22, 5);
      ctx.fill();
      ctx.stroke();

      // Head + Brass Helmet/Goggles
      ctx.fillStyle = '#e6c3a5';
      ctx.beginPath();
      ctx.arc(0, -14, 9, 0, Math.PI * 2);
      ctx.fill();

      // Brass Goggle Band
      ctx.fillStyle = '#b98938';
      ctx.fillRect(-9, -20, 18, 7);
      ctx.fillStyle = '#4de2f7';
      ctx.beginPath();
      ctx.arc(p.facing * 4, -16, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Aiming Bolometer Emitter Gauntlet
      ctx.save();
      ctx.translate(0, -6);
      ctx.rotate(p.aimAngle);
      ctx.fillStyle = '#d4a44a';
      ctx.fillRect(4, -3.5, 16, 7);
      ctx.fillStyle = this.mouse.down ? '#ffd166' : '#4de2f7';
      ctx.beginPath();
      ctx.arc(20, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    drawParticlesAndText(ctx) {
      for (const pt of this.particles) {
        const alpha = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const ft of this.floatingTexts) {
        const alpha = clamp(ft.life / ft.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }
    }

    drawChamberGuidance(ctx) {
      // Dynamic objective line at bottom-left of canvas
      let objective = '';
      if (this.currentLevelNum === 1) {
        const r1 = this.level.rings[0];
        const h1 = this.level.heatSources[0];
        if (this.crankMomentum < 10 && !r1.locked) {
          objective = 'STEP 1: Jump up to the Momentum Crank & press [E] (or Click) to generate gear momentum.';
        } else if (!r1.locked) {
          objective = 'STEP 2: Watch the coupled gear spin the Prism Ring — press [E] or Click Ring inside the Gold Arc!';
        } else if (!h1.discovered) {
          objective = 'STEP 3: Aim mouse at the Dark Thermal Alcove (top-right) & hold Left Click to reveal Heat Source!';
        }
      } else {
        const mapped = this.level.heatSources.filter((h) => h.discovered).length;
        const locked = this.level.rings.filter((r) => r.locked).length;
        if (this.crankMomentum < 10 && mapped < 2) {
          objective = 'Pump Central Crank [E] during WIND GUSTS to power both West & East gear trains!';
        } else if (locked < 2) {
          objective = `Lock both Puzzle Rings in Gold Arc (${locked}/2 locked) before Wind Lulls stall the gears!`;
        } else {
          objective = `Climb split lanes & scan both Thermal Vaults with Radiant Beam (${mapped}/2 mapped)!`;
        }
      }

      if (!objective) return;
      ctx.save();
      ctx.fillStyle = 'rgba(11, 15, 22, 0.9)';
      ctx.strokeStyle = 'rgba(212, 164, 74, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(18, 616, 740, 30, 6);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 12px sans-serif';
      ctx.fillStyle = '#f2ca74';
      ctx.textAlign = 'left';
      ctx.fillText(objective, 30, 635);
      ctx.restore();
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.game = new KineticBolometerGame();
  });
})();
