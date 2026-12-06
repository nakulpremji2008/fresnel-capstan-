import {
  evaluateCurrentState,
  getFogBandPosition,
  computeTargetVisibility,
  getAllBerths,
  sampleStormWind
} from './physics.js';

/**
 * Visual environment & atmospheric effects module for G1167: Fresnel Capstan.
 * Renders the animated coastal ocean, currents, rocks, harbor & docks,
 * coastal lighthouse, anchor chains, and volumetric Fresnel lighting.
 */

export class SoundManager {
  constructor() {
    this.enabled = true;
    this.oceanEnabled = true;
    this.volume = 0.85;
    this.ctx = null;
    this._oceanNode = null;
    this._oceanGain = null;
    this._lastRotateAt = 0;
    this._lastChainAt = 0;
    this._lastWakeAt = 0;
  }

  /**
   * Enable or disable synthesized UI & nautical audio.
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      if (this._oceanGain && this.ctx) {
        this._oceanGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      }
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } else if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /**
   * Set master sound volume ('low'|'medium'|'high' or numeric 0..1).
   * @param {'low'|'medium'|'high'|number} level
   */
  setVolume(level) {
    if (typeof level === 'number') {
      this.volume = Math.max(0, Math.min(1, level));
    } else {
      this.volume = level === 'low' ? 0.35 : level === 'medium' ? 0.65 : 0.95;
    }
  }

  /**
   * Enable or disable continuous ocean wave ambience.
   * @param {boolean} enabled
   */
  setOceanEnabled(enabled) {
    this.oceanEnabled = Boolean(enabled);
    if (!this.oceanEnabled && this._oceanGain && this.ctx) {
      this._oceanGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
    }
  }

  /**
   * Modulate subtle continuous filtered ocean surf noise smoothly with sea state.
   * @param {boolean} active
   * @param {number} [waveAmp=1]
   */
  updateOceanAmbience(active, waveAmp = 1) {
    if (!this.enabled || !this.oceanEnabled || !active) {
      if (this._oceanGain && this.ctx) {
        this._oceanGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
      }
      return;
    }

    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    if (!this._oceanNode && typeof ctx.createBuffer === 'function' && typeof ctx.createBiquadFilter === 'function') {
      try {
        const sampleRate = ctx.sampleRate || 22050;
        const length = sampleRate * 2;
        const buffer = ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.025 * white) / 1.025;
          data[i] = lastOut * 2.4;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 340;

        const gain = ctx.createGain();
        gain.gain.value = 0.0001;

        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start();

        this._oceanNode = src;
        this._oceanGain = gain;
      } catch {
        this._oceanNode = null;
      }
    }

    if (this._oceanGain) {
      const target = Math.min(0.08, (0.016 + (waveAmp - 1) * 0.022) * this.volume);
      this._oceanGain.gain.setTargetAtTime(Math.max(0.0001, target), ctx.currentTime, 0.2);
    }
  }

  /**
   * Play a soft brass-switch UI click.
   */
  playClick() {
    if (!this.enabled) return;
    this._tone({ freq: 520, endFreq: 380, duration: 0.06, gain: 0.045, type: 'triangle' });
  }

  /**
   * Play a warm Fresnel prism harmonic chime when entering a screen or sector.
   */
  playSelect() {
    if (!this.enabled) return;
    this._tone({ freq: 440, endFreq: 660, duration: 0.14, gain: 0.055, type: 'sine' });
    setTimeout(() => {
      if (this.enabled) {
        this._tone({ freq: 660, endFreq: 880, duration: 0.16, gain: 0.04, type: 'sine' });
      }
    }, 55);
  }

  /**
   * Play confirmation chime when sound is toggled on.
   * @param {boolean} enabled
   */
  playToggle(enabled) {
    this.setEnabled(enabled);
    if (enabled) {
      this._tone({ freq: 587.33, endFreq: 783.99, duration: 0.12, gain: 0.05, type: 'sine' });
    }
  }

  /**
   * Play a rising triad chime when completing a level.
   */
  playComplete() {
    if (!this.enabled) return;
    this._tone({ freq: 440, endFreq: 554.37, duration: 0.14, gain: 0.055, type: 'sine' });
    setTimeout(() => {
      if (this.enabled) this._tone({ freq: 554.37, endFreq: 659.25, duration: 0.15, gain: 0.05, type: 'sine' });
    }, 80);
    setTimeout(() => {
      if (this.enabled) this._tone({ freq: 659.25, endFreq: 880, duration: 0.22, gain: 0.05, type: 'sine' });
    }, 160);
  }

  /**
   * Play a muted low tone when clicking a locked level.
   */
  playLocked() {
    if (!this.enabled) return;
    this._tone({ freq: 185, endFreq: 130, duration: 0.11, gain: 0.045, type: 'sawtooth' });
  }

  /**
   * Play a crisp brass ratchet tooth click during valid rotation.
   */
  playRatchetClick() {
    if (!this.enabled) return;
    this._tone({ freq: 920, endFreq: 540, duration: 0.032, gain: 0.038, type: 'triangle' });
  }

  /**
   * Play a metallic pawl-lock clink when attempting reverse rotation.
   */
  playRatchetBlocked() {
    if (!this.enabled) return;
    this._tone({ freq: 210, endFreq: 145, duration: 0.075, gain: 0.042, type: 'square' });
  }

  /**
   * Play a subtle caisson placement thud when repositioning a capstan node.
   */
  playNodeMove() {
    if (!this.enabled) return;
    this._tone({ freq: 240, endFreq: 120, duration: 0.09, gain: 0.045, type: 'sine' });
  }

  /**
   * Play a low harbor foghorn tone when the fog deadline expires.
   */
  playFailed() {
    if (!this.enabled) return;
    this._tone({ freq: 146.83, endFreq: 98.0, duration: 0.38, gain: 0.06, type: 'sawtooth' });
  }

  /**
   * Play a low rolling thunder boom during storm lightning strikes.
   */
  playThunder() {
    if (!this.enabled) return;
    this._tone({ freq: 92, endFreq: 42, duration: 0.52, gain: 0.05, type: 'sawtooth' });
  }

  /**
   * Play an ascending 5-note grand maritime fanfare when mastering the final level.
   */
  playFinalVictory() {
    if (!this.enabled) return;
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        if (this.enabled) {
          this._tone({ freq, endFreq: freq * 1.02, duration: 0.24 + idx * 0.04, gain: 0.055, type: 'sine' });
        }
      }, idx * 95);
    });
  }

  /**
   * Play subtle capstan drum rotation creak (throttled for smooth dragging).
   */
  playCapstanRotate() {
    if (!this.enabled) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this._lastRotateAt < 95) return;
    this._lastRotateAt = now;
    this._tone({ freq: 270, endFreq: 215, duration: 0.045, gain: 0.024, type: 'triangle' });
  }

  /**
   * Play metallic chain-link movement rattle (throttled).
   * @param {number} [tension=0.3]
   */
  playChainMove(tension = 0.3) {
    if (!this.enabled) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this._lastChainAt < 120) return;
    this._lastChainAt = now;
    const baseFreq = 640 + tension * 320;
    this._tone({ freq: baseFreq, endFreq: baseFreq * 0.72, duration: 0.04, gain: 0.022, type: 'square' });
  }

  /**
   * Play gentle hull wake surge while a heavy barge cuts through ocean swells.
   * @param {number} [speed=20]
   */
  playBargeWake(speed = 20) {
    if (!this.enabled || speed < 14) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this._lastWakeAt < 480) return;
    this._lastWakeAt = now;
    const g = Math.min(0.032, 0.01 + speed * 0.0004);
    this._tone({ freq: 135, endFreq: 95, duration: 0.16, gain: g, type: 'sine' });
  }

  /**
   * Play heavy hull impact thud + water splash on collisions.
   * @param {number} [intensity=1]
   */
  playCollision(intensity = 1) {
    if (!this.enabled) return;
    const scale = Math.max(0.5, Math.min(1.5, intensity));
    this._tone({ freq: 148, endFreq: 64, duration: 0.16, gain: 0.055 * scale, type: 'sawtooth' });
    setTimeout(() => {
      if (this.enabled) {
        this._tone({ freq: 420, endFreq: 190, duration: 0.11, gain: 0.028 * scale, type: 'triangle' });
      }
    }, 28);
  }

  /**
   * Play a warm harbor berth bell chime when a barge docks in its assigned zone.
   */
  playDockingSuccess() {
    if (!this.enabled) return;
    this._tone({ freq: 523.25, endFreq: 523.25, duration: 0.14, gain: 0.05, type: 'sine' });
    setTimeout(() => {
      if (this.enabled) {
        this._tone({ freq: 783.99, endFreq: 783.99, duration: 0.22, gain: 0.048, type: 'sine' });
      }
    }, 65);
  }

  _ensureContext() {
    if (this.ctx || typeof window === 'undefined') return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  _tone({ freq, endFreq, duration, gain, type }) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

    const scaledGain = Math.max(0.0001, gain * this.volume);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(scaledGain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}

export class EffectsLayer {
  constructor() {
    this.elapsed = 0;
    this.settings = {
      showCurrents: true,
      showMist: true,
      beamIntensity: 'high'
    };
    this._rockCache = new Map();
    this._currentOffsets = new Map();
    this._mistParticles = this._createMistParticles(34);
    this._stormClouds = this._createStormClouds(7);
    this._rainDrops = this._createRainDrops(55);
    this._lightning = {
      timer: 4.5,
      flashAlpha: 0,
      boltAlpha: 0,
      boltPts: [],
      branchPts: [],
      strikeTriggered: false
    };
    this._victory = {
      active: false,
      fullShow: false,
      elapsed: 0,
      burstTimer: 0,
      particles: []
    };
    this._splashes = [];
  }

  /**
   * Apply visual preference settings.
   * @param {Partial<{ showCurrents: boolean, showMist: boolean, beamIntensity: string }>} next
   */
  applySettings(next) {
    Object.assign(this.settings, next);
  }

  /**
   * Advance animation timers, current flow offsets, storm weather, and mist drift.
   * @param {number} dt
   * @param {Array<object>} [currents]
   * @param {object | null} [level=null]
   */
  update(dt, currents = [], level = null) {
    this.elapsed += dt;
    for (const p of this._mistParticles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x > 1280) p.x = -80;
      if (p.y > 780) p.y = -60;
      if (p.y < -60) p.y = 780;
    }

    for (const current of currents) {
      const state = evaluateCurrentState(current, this.elapsed);
      const prev = this._currentOffsets.get(current.id) ?? 0;
      this._currentOffsets.set(current.id, prev + state.signedSpeed * dt);
    }

    this._updateStorm(dt, level);
    this._updateSplashes(dt);
    this._updateFinalVictory(dt, level);
  }

  /**
   * Spawn animated ocean foam rings and water splash spray droplets at (x, y).
   * @param {number} x
   * @param {number} y
   * @param {number} [intensity=1]
   */
  spawnSplash(x, y, intensity = 1) {
    if (this._splashes.length > 90) {
      this._splashes.splice(0, this._splashes.length - 75);
    }
    const ringCount = intensity > 0.8 ? 1 : 0;
    if (ringCount) {
      this._splashes.push({
        type: 'ring',
        x,
        y,
        r: 8,
        vr: 32 * intensity,
        life: 0,
        maxLife: 0.65
      });
    }
    const dropCount = Math.max(2, Math.min(8, Math.round(5 * intensity)));
    for (let i = 0; i < dropCount; i++) {
      const a = (i / dropCount) * Math.PI * 2 + (this.elapsed * 3.1 + i) * 0.4;
      const spd = (24 + (i % 4) * 14) * intensity;
      this._splashes.push({
        type: 'drop',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 1.8 + (i % 3) * 0.7,
        life: 0,
        maxLife: 0.45 + (i % 3) * 0.1
      });
    }
  }

  _updateSplashes(dt) {
    if (this._splashes.length === 0) return;
    const alive = [];
    for (const s of this._splashes) {
      s.life += dt;
      if (s.life >= s.maxLife) continue;
      if (s.type === 'ring') {
        s.r += s.vr * dt;
      } else {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= Math.exp(-3.4 * dt);
        s.vy *= Math.exp(-3.4 * dt);
      }
      alive.push(s);
    }
    this._splashes = alive;
  }

  /**
   * Render water splash foam rings & spray droplets.
   * @param {CanvasRenderingContext2D} ctx
   */
  renderWaterSplashes(ctx) {
    if (this._splashes.length === 0) return;
    ctx.save();
    for (const s of this._splashes) {
      const alpha = Math.max(0, 1 - s.life / s.maxLife);
      if (s.type === 'ring') {
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(224, 247, 255, ${(alpha * 0.55).toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(224, 247, 255, ${(alpha * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Start celebratory victory particles upon completing any level (or full lightshow on Level 5).
   * @param {object} level
   * @param {Array<object>} [barges]
   * @param {boolean} [fullShow=true]
   */
  startFinalVictoryAnimation(level, barges = [], fullShow = true) {
    this._victory.active = true;
    this._victory.fullShow = fullShow;
    this._victory.elapsed = 0;
    this._victory.burstTimer = 0.4;
    this._victory.particles = [];

    const anchors = fullShow
      ? [
          { x: level?.lighthouse?.x ?? 160, y: level?.lighthouse?.y ?? 160, color: '#fde047' },
          ...barges.map((b, i) => ({
            x: b.x,
            y: b.y,
            color: i === 0 ? '#f6c95d' : i === 1 ? '#5eead4' : '#38bdf8'
          }))
        ]
      : barges.map((b, i) => ({
          x: b.x,
          y: b.y,
          color: i === 0 ? '#5eead4' : '#f6c95d'
        }));
    for (const pt of anchors) {
      this._spawnVictoryBurst(pt.x, pt.y, pt.color, fullShow ? 18 : 14);
    }
  }

  /**
   * Stop the final victory canvas animation cleanly when leaving or restarting.
   */
  stopFinalVictoryAnimation() {
    this._victory.active = false;
    this._victory.fullShow = false;
    this._victory.elapsed = 0;
    this._victory.particles = [];
  }

  _spawnVictoryBurst(cx, cy, color = '#f6c95d', count = 16) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (i % 3) * 0.08;
      const spd = 48 + (i % 5) * 26;
      this._victory.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 16,
        life: 0,
        maxLife: 1.4 + (i % 4) * 0.25,
        size: 2.2 + (i % 3) * 0.9,
        color
      });
    }
  }

  _updateFinalVictory(dt, level) {
    if (!this._victory.active) return;
    this._victory.elapsed += dt;
    this._victory.burstTimer -= dt;

    if (this._victory.burstTimer <= 0) {
      this._victory.burstTimer = 0.85;
      const berths = getAllBerths(level?.harbor);
      const idx = Math.floor(this._victory.elapsed * 2) % Math.max(1, berths.length + 1);
      if (idx < berths.length) {
        const b = berths[idx];
        this._spawnVictoryBurst(
          b.x + b.width * 0.5,
          b.y + b.height * 0.5,
          b.color ?? '#5eead4',
          16
        );
      } else {
        this._spawnVictoryBurst(
          level?.lighthouse?.x ?? 160,
          level?.lighthouse?.y ?? 160,
          '#fde047',
          20
        );
      }
    }

    const alive = [];
    for (const p of this._victory.particles) {
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-1.1 * dt);
      p.vy += 22 * dt;
      alive.push(p);
    }
    this._victory.particles = alive;
  }

  /**
   * Consume one-shot thunder audio trigger emitted on a new lightning strike.
   * @returns {boolean}
   */
  consumeThunderTrigger() {
    if (!this._lightning.strikeTriggered) return false;
    this._lightning.strikeTriggered = false;
    return true;
  }

  _updateStorm(dt, level) {
    const storm = level?.storm;
    if (!storm || !storm.enabled) {
      this._lightning.flashAlpha = 0;
      this._lightning.boltAlpha = 0;
      this._lightning.strikeTriggered = false;
      return;
    }

    const wind = sampleStormWind(level.wind, this.elapsed);
    const windVx = wind.enabled ? wind.vx : 28;
    const windVy = wind.enabled ? wind.vy : 10;

    for (const cloud of this._stormClouds) {
      cloud.x += (windVx * cloud.speedScale + 12) * dt;
      cloud.y += windVy * 0.38 * cloud.speedScale * dt;
      if (cloud.x > 1420) cloud.x = -220;
      if (cloud.x < -240) cloud.x = 1400;
      if (cloud.y > 820) cloud.y = -120;
      if (cloud.y < -140) cloud.y = 800;
    }

    const rainDirX = wind.enabled ? windVx * 4.5 + 45 : 75;
    const rainDirY = 390;
    for (const drop of this._rainDrops) {
      drop.x += rainDirX * drop.speed * dt;
      drop.y += rainDirY * drop.speed * dt;
      if (drop.x > 1280) drop.x -= 1360;
      if (drop.x < -80) drop.x += 1360;
      if (drop.y > 760) drop.y -= 800;
    }

    this._lightning.flashAlpha = Math.max(0, this._lightning.flashAlpha - dt * 2.2);
    this._lightning.boltAlpha = Math.max(0, this._lightning.boltAlpha - dt * 2.8);
    this._lightning.timer -= dt;

    if (this._lightning.timer <= 0) {
      const baseInt = storm.lightningInterval ?? 8.5;
      const jitter = ((Math.sin(this.elapsed * 3.7) + 1) * 0.5) * 4.0;
      this._lightning.timer = Math.max(4.0, baseInt - 1.5 + jitter);
      this._lightning.flashAlpha = 0.52;
      this._lightning.boltAlpha = 0.95;
      this._lightning.strikeTriggered = true;
      const strikeX = 180 + ((Math.abs(Math.sin(this.elapsed * 7.3)) * 840) | 0);
      this._generateLightningBolt(strikeX, -20, strikeX + (Math.cos(this.elapsed * 5.1) * 90), 210);
    }
  }

  _generateLightningBolt(startX, startY, endX, endY) {
    const pts = [{ x: startX, y: startY }];
    const branch = [];
    const steps = 6;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const jitter = Math.sin(this.elapsed * 13 + i * 4.1) * 28;
      const px = startX + (endX - startX) * t + jitter;
      const py = startY + (endY - startY) * t;
      pts.push({ x: px, y: py });
      if (i === 2 || i === 4) {
        branch.push([
          { x: px, y: py },
          { x: px + (i === 2 ? -32 : 36), y: py + 34 },
          { x: px + (i === 2 ? -54 : 58), y: py + 66 }
        ]);
      }
    }
    pts.push({ x: endX, y: endY });
    this._lightning.boltPts = pts;
    this._lightning.branchPts = branch;
  }

  /**
   * Render large animated ocean background covering the full visible viewport bounds.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ left: number, top: number, right: number, bottom: number }} bounds
   * @param {object} level
   */
  renderOcean(ctx, bounds, level) {
    const { left, top, right, bottom } = bounds;
    const width = right - left;
    const height = bottom - top;

    // Deep coastal ocean base gradient (storm-darkened when level.storm.enabled)
    const isStorm = Boolean(level.storm?.enabled);
    const seaGrad = ctx.createRadialGradient(
      level.worldSize.width * 0.56,
      level.worldSize.height * 0.48,
      60,
      level.worldSize.width * 0.5,
      level.worldSize.height * 0.5,
      Math.max(width, height) * 0.8
    );
    seaGrad.addColorStop(0, isStorm ? '#0d2b40' : '#0f364f');
    seaGrad.addColorStop(0.5, isStorm ? '#081c2c' : '#0a2438');
    seaGrad.addColorStop(1, isStorm ? '#030d17' : '#051320');

    ctx.fillStyle = seaGrad;
    ctx.fillRect(left, top, width, height);

    // Subtle nautical bathymetry shelf contours around headland & harbor
    ctx.save();
    ctx.strokeStyle = 'rgba(103, 212, 232, 0.08)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.ellipse(175, 195, 175 + i * 68, 150 + i * 56, 0.25, -0.4, Math.PI * 0.9);
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(1010, 385, 120 + i * 58, 220 + i * 48, 0, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();
    }

    // Animated sinusoidal ocean swells & storm whitecaps spanning visible bounds
    const waveAmp = level.weather?.waveAmp ?? 1;
    const waveStep = isStorm ? 36 : 44;
    const startY = Math.floor(top / waveStep) * waveStep - waveStep;
    const endY = bottom + waveStep;
    const driftX = (this.elapsed * 18 * waveAmp) % 160;

    for (let row = startY, idx = 0; row <= endY; row += waveStep, idx++) {
      const phase = this.elapsed * (1.15 * waveAmp) + idx * 0.7;
      const alpha = (isStorm ? 0.065 : 0.045) + 0.025 * Math.sin(phase);
      ctx.strokeStyle = `rgba(148, 222, 247, ${alpha.toFixed(3)})`;
      ctx.lineWidth = isStorm ? 1.85 : 1.4;

      ctx.beginPath();
      const waveXStep = isStorm ? 40 : 48;
      for (let x = left - 80; x <= right + 80; x += waveXStep) {
        const y =
          row +
          Math.sin((x + driftX) * 0.022 + phase) * (6 * waveAmp) +
          Math.cos((x - driftX * 0.6) * 0.012 + idx) * (3 * waveAmp);
        if (x === left - 80) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Storm whitecap wave crests
      if (isStorm && idx % 2 === 0) {
        for (let wx = left + ((idx * 137 + driftX * 1.8) % 240); wx < right; wx += 240) {
          const crestY = row + Math.sin((wx + driftX) * 0.022 + phase) * (6 * waveAmp);
          const foamAlpha = 0.14 + 0.1 * Math.max(0, Math.sin(this.elapsed * 2.4 + wx * 0.01));
          ctx.strokeStyle = `rgba(224, 247, 255, ${foamAlpha.toFixed(3)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(wx - 16, crestY + 1);
          ctx.quadraticCurveTo(wx, crestY - 4, wx + 18, crestY + 2);
          ctx.stroke();
        }
      }
    }

    // Subtle water surface shimmer glints
    for (let i = 0; i < 18; i++) {
      const gx = ((i * 193 + this.elapsed * (10 + (i % 4) * 3)) % (level.worldSize.width + 160)) - 80;
      const gy = ((i * 97 + Math.sin(this.elapsed + i) * 14) % (level.worldSize.height + 80)) - 40;
      const glintAlpha = 0.06 + 0.07 * Math.max(0, Math.sin(this.elapsed * 2.2 + i * 1.7));
      ctx.strokeStyle = `rgba(224, 247, 255, ${glintAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(gx - 10, gy);
      ctx.lineTo(gx + 10, gy);
      ctx.stroke();
    }

    // Subtle etched nautical compass rose in open water (plus live wind vector needle)
    this._renderCompassRose(ctx, 130, 645, 42, level.wind);
    ctx.restore();
  }

  /**
   * Render animated directional ocean current channels with pattern-reactive strength,
   * directional arrows, water foam movement, and tidal reversal cues.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<object>} currents
   */
  renderCurrents(ctx, currents = []) {
    if (!this.settings.showCurrents) return;
    for (const current of currents) {
      const pts = current.points;
      if (!pts || pts.length < 2) continue;

      const state = evaluateCurrentState(current, this.elapsed);
      const flowDist = this._currentOffsets.get(current.id) ?? this.elapsed * (current.speed ?? 45);
      const intensity = Math.max(0.2, state.intensity);

      const ribbonColor = state.reversing
        ? `rgba(246, 201, 93, ${(0.08 + 0.04 * intensity).toFixed(3)})`
        : state.pattern === 'surge'
          ? `rgba(94, 234, 212, ${(0.07 + 0.05 * intensity).toFixed(3)})`
          : `rgba(56, 189, 248, ${(0.07 + 0.04 * intensity).toFixed(3)})`;

      const arrowColorBase = state.reversing
        ? '253, 224, 71'
        : state.pattern === 'surge'
          ? '153, 246, 228'
          : '186, 230, 253';

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 1. Soft translucent current channel ribbon
      this._traceSmoothSpline(ctx, pts);
      ctx.strokeStyle = ribbonColor;
      ctx.lineWidth = current.width * (0.95 + 0.08 * intensity);
      ctx.stroke();

      // 2. Inner brighter streamline core
      this._traceSmoothSpline(ctx, pts);
      ctx.strokeStyle = `rgba(${arrowColorBase}, ${(0.08 + 0.09 * intensity).toFixed(3)})`;
      ctx.lineWidth = current.width * 0.34;
      ctx.stroke();

      // 3. Animated flowing dashed streamlines synced with instantaneous flow velocity
      for (const offset of [-current.width * 0.24, 0, current.width * 0.24]) {
        ctx.save();
        ctx.translate(0, offset);
        this._traceSmoothSpline(ctx, pts);
        ctx.setLineDash([18, 24]);
        ctx.lineDashOffset = -flowDist + offset;
        ctx.strokeStyle =
          offset === 0
            ? `rgba(${arrowColorBase}, ${(0.2 + 0.18 * intensity).toFixed(3)})`
            : `rgba(${arrowColorBase}, ${(0.1 + 0.1 * intensity).toFixed(3)})`;
        ctx.lineWidth = offset === 0 ? 2.1 : 1.25;
        ctx.stroke();
        ctx.restore();
      }
      ctx.setLineDash([]);

      // 4. Water movement foam streaks drifting through the current lane
      for (let f = 0; f < 8; f++) {
        const rawT = (f / 8 + flowDist / 560) % 1;
        const t = rawT < 0 ? rawT + 1 : rawT;
        const sample = this._samplePolyline(pts, t);
        const lateral = Math.sin(f * 2.3 + this.elapsed * 1.4) * (current.width * 0.28);
        const nx = -Math.sin(sample.angle);
        const ny = Math.cos(sample.angle);
        const fx = sample.x + nx * lateral;
        const fy = sample.y + ny * lateral;
        const fade = Math.sin(t * Math.PI);

        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(sample.angle + (state.directionSign < 0 ? Math.PI : 0));
        ctx.strokeStyle = `rgba(224, 247, 255, ${(0.28 * fade * intensity).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-8, 0);
        ctx.lineTo(6, 0);
        ctx.stroke();
        ctx.restore();
      }

      // 5. Crisp animated current arrows clearly indicating flow direction & strength
      const arrowCount = 5;
      for (let i = 0; i < arrowCount; i++) {
        const rawT = (i / arrowCount + flowDist / 680) % 1;
        const t = rawT < 0 ? rawT + 1 : rawT;
        const sample = this._samplePolyline(pts, t);
        const fade = Math.sin(t * Math.PI);
        const arrowAngle = sample.angle + (state.directionSign < 0 ? Math.PI : 0);
        const scale = 0.85 + 0.25 * intensity;

        ctx.save();
        ctx.translate(sample.x, sample.y);
        ctx.rotate(arrowAngle);
        ctx.scale(scale, scale);

        ctx.strokeStyle = `rgba(${arrowColorBase}, ${(0.72 * fade).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        // Shaft + arrowhead
        ctx.moveTo(-11, 0);
        ctx.lineTo(5, 0);
        ctx.moveTo(-1, -5.5);
        ctx.lineTo(6, 0);
        ctx.lineTo(-1, 5.5);
        ctx.stroke();
        ctx.restore();
      }

      // 6. Readable current pattern & strength indicator label on channel midpoint
      if (current.label) {
        const mid = this._samplePolyline(pts, 0.5);
        const nx = -Math.sin(mid.angle);
        const ny = Math.cos(mid.angle);
        const labelX = mid.x + nx * (current.width * 0.42);
        const labelY = mid.y + ny * (current.width * 0.42);
        const dirGlyph = state.directionSign >= 0 ? '\u2192' : '\u2190';
        const text = state.reversing
          ? `${current.label} \u2022 REVERSING`
          : `${current.label} ${dirGlyph}`;

        ctx.save();
        ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const metrics = ctx.measureText(text);
        const boxW = metrics.width + 12;

        ctx.fillStyle = 'rgba(6, 17, 27, 0.72)';
        ctx.strokeStyle = `rgba(${arrowColorBase}, 0.35)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(labelX - boxW * 0.5, labelY - 9, boxW, 18, 9);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = `rgba(${arrowColorBase}, 0.88)`;
        ctx.fillText(text, labelX, labelY);
        ctx.restore();
      }

      ctx.restore();
    }
  }

  /**
   * Render pulsing world-space highlight ring around a tutorial target entity or berth.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ x: number, y: number, radius: number, label?: string } | null} target
   */
  renderTutorialHighlight(ctx, target) {
    if (!target) return;
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 4.2);
    const r = (target.radius ?? 36) + 8 + pulse * 8;

    ctx.save();
    ctx.beginPath();
    ctx.arc(target.x, target.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(253, 224, 71, ${(0.55 + 0.35 * pulse).toFixed(3)})`;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 5]);
    ctx.lineDashOffset = -this.elapsed * 24;
    ctx.stroke();
    ctx.setLineDash([]);

    if (target.label) {
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.fillText(target.label, target.x, target.y - r - 8);
    }
    ctx.restore();
  }

  /**
   * Render a crisp circular hold-progress arc over the berth when securing a barge.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ x: number, y: number, width: number, height: number }} berth
   * @param {number} ratio 0..1
   */
  renderBerthHoldProgress(ctx, berthsOrBerth, ratio, dockedBerthIds = null) {
    if (!berthsOrBerth) return;
    const list = Array.isArray(berthsOrBerth) ? berthsOrBerth : [berthsOrBerth];
    for (const berth of list) {
      const isDocked = dockedBerthIds?.has(berth.id) ?? false;
      if (!isDocked && ratio <= 0.01) continue;

      const cx = berth.x + berth.width * 0.5;
      const cy = berth.y + berth.height * 0.5;
      const r = 30;
      const glowPulse = 0.55 + 0.45 * Math.sin(this.elapsed * 4.2);
      const glowColor = berth.color ?? '#5eead4';

      ctx.save();

      // Luminous water & dock halo (docking glow)
      const glowR = Math.max(berth.width, berth.height) * 0.65;
      const glowGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, glowR);
      glowGrad.addColorStop(0, `rgba(94, 234, 212, ${(0.24 * glowPulse).toFixed(3)})`);
      glowGrad.addColorStop(0.65, `rgba(56, 189, 248, ${(0.1 * glowPulse).toFixed(3)})`);
      glowGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.roundRect(berth.x - 8, berth.y - 8, berth.width + 16, berth.height + 16, 14);
      ctx.fill();

      ctx.strokeStyle = glowColor;
      ctx.globalAlpha = 0.35 + 0.35 * glowPulse;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(berth.x - 2, berth.y - 2, berth.width + 4, berth.height + 4, 12);
      ctx.stroke();
      ctx.globalAlpha = 1;

      if (ratio > 0.01) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * Math.min(1, ratio));
        ctx.strokeStyle = glowColor;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`SECURING ${Math.round(ratio * 100)}%`, cx, cy + r + 14);
      }
      ctx.restore();
    }
  }

  /**
   * Render coastal rocks, shallow reefs, and animated seafoam rings.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<object>} rocks
   */
  renderRocks(ctx, rocks = []) {
    for (const rock of rocks) {
      const shape = this._getRockShape(rock.seed, rock.radius);
      const foamPulse = Math.sin(this.elapsed * 2.1 + rock.seed) * 2.4;

      ctx.save();
      ctx.translate(rock.x, rock.y);

      // Submerged turquoise reef shelf
      ctx.beginPath();
      ctx.arc(0, 0, rock.radius * 1.65, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(45, 212, 191, 0.09)';
      ctx.fill();

      // Animated surf foam halo
      this._tracePolygonPoints(ctx, shape.outer, 1.22 + foamPulse / rock.radius);
      ctx.strokeStyle = 'rgba(224, 247, 255, 0.34)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Rock water shadow
      ctx.save();
      ctx.translate(4, 6);
      this._tracePolygonPoints(ctx, shape.outer, 1);
      ctx.fillStyle = 'rgba(2, 10, 18, 0.5)';
      ctx.fill();
      ctx.restore();

      // Outer granite base
      this._tracePolygonPoints(ctx, shape.outer, 1);
      ctx.fillStyle = '#2d3f4d';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#536c7e';
      ctx.stroke();

      // Upper crag facet with lighthouse-side highlight
      this._tracePolygonPoints(ctx, shape.inner, 1);
      ctx.fillStyle = '#475e6e';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(203, 225, 238, 0.32)';
      ctx.stroke();

      ctx.restore();
    }
  }

  /**
   * Render coastal headland, breakwater jetty, harbor shoreline, docks, bollards, and berth.
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} level
   */
  renderHarborAndLand(ctx, level) {
    const { landmasses, harbor } = level;

    // 1. Coastal surf foam along land edges
    ctx.save();
    const surfShift = 5 + Math.sin(this.elapsed * 1.9) * 2.5;
    for (const poly of [landmasses.headland, landmasses.breakwater, landmasses.harborShore]) {
      this._tracePolygonPoints(ctx, poly, 1);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
      ctx.lineWidth = surfShift + 6;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();

    // 2. Breakwater stone jetty
    this._renderLandPolygon(ctx, landmasses.breakwater, '#2b3d4a', '#576f80', true);

    // 3. Rocky headland & harbor shoreline
    this._renderLandPolygon(ctx, landmasses.headland, '#243844', '#4d6b7c', false);
    this._renderLandPolygon(ctx, landmasses.harborShore, '#233642', '#4c6a7a', false);

    // Subtle cliff contour shelf on headland
    ctx.save();
    ctx.beginPath();
    ctx.arc(130, 145, 130, -0.5, Math.PI * 0.72);
    ctx.strokeStyle = 'rgba(148, 184, 204, 0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // 4. Marked Cargo Berth water zones
    for (const berth of getAllBerths(harbor)) {
      this._renderBerthZone(ctx, berth);
    }

    // 5. Harbor stone quay wall
    const q = harbor.quayWall;
    ctx.save();
    ctx.shadowColor = 'rgba(2, 10, 18, 0.55)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = -4;
    ctx.fillStyle = '#3b4e5c';
    ctx.strokeStyle = '#738c9e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(q.x, q.y, q.width, q.height, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Quay expansion joints
    ctx.save();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1.5;
    for (let y = q.y + 34; y < q.y + q.height; y += 34) {
      ctx.beginPath();
      ctx.moveTo(q.x + 2, y);
      ctx.lineTo(q.x + q.width - 2, y);
      ctx.stroke();
    }
    ctx.restore();

    // 6. Timber Harbor Docks / Piers
    for (const dock of harbor.docks) {
      this._renderWoodenDock(ctx, dock);
    }

    // 7. Iron Mooring Bollards
    for (const b of harbor.bollards) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(b.x, b.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#cbd5e1';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = '#f6c95d';
      ctx.fill();
      ctx.restore();
    }

    // 8. Dockside warm lanterns
    for (const l of harbor.lanterns) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(l.x, l.y, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = '#fde68a';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#92400e';
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Render seabed anchor buoys.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<object>} buoys
   */
  renderAnchorBuoys(ctx, buoys = []) {
    for (const buoy of buoys) {
      const bobY = Math.sin(this.elapsed * 2.2 + buoy.x) * 1.5;
      ctx.save();
      ctx.translate(buoy.x, buoy.y + bobY);

      // Water ring
      ctx.beginPath();
      ctx.arc(0, 0, buoy.radius * 1.7 + Math.sin(this.elapsed * 2.5) * 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.24)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Buoy hull
      ctx.beginPath();
      ctx.arc(0, 0, buoy.radius, 0, Math.PI * 2);
      ctx.fillStyle = '#b91c1c';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fca5a5';
      ctx.stroke();

      // Beacon cap
      const blink = 0.55 + 0.45 * Math.sin(this.elapsed * 3.5);
      ctx.beginPath();
      ctx.arc(0, 0, buoy.radius * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(253, 224, 71, ${blink.toFixed(3)})`;
      ctx.fill();

      ctx.restore();
    }
  }

  /**
   * Render drifting floating hazards (timber rafts, loose storm buoys, wreck debris).
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<object>} floatingObstacles
   */
  renderFloatingObstacles(ctx, floatingObstacles = []) {
    for (const obs of floatingObstacles) {
      const bobY = Math.sin(this.elapsed * 2.8 + (obs.phase ?? 0)) * 2.2;
      const r = obs.radius ?? 20;

      ctx.save();
      ctx.translate(obs.x, obs.y + bobY);

      // Animated storm wake ring around hazard
      const rippleR = r * 1.48 + Math.sin(this.elapsed * 3.2 + (obs.phase ?? 0)) * 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, rippleR, 0, Math.PI * 2);
      ctx.strokeStyle = obs.colliding
        ? 'rgba(248, 113, 113, 0.72)'
        : 'rgba(245, 158, 11, 0.28)';
      ctx.lineWidth = obs.colliding ? 2.4 : 1.5;
      ctx.stroke();

      ctx.save();
      ctx.rotate(obs.angle ?? 0);

      if (obs.subtype === 'timber-raft') {
        ctx.fillStyle = '#5c3c22';
        ctx.strokeStyle = '#9a6b42';
        ctx.lineWidth = 1.6;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.roundRect(-r * 0.9, i * 8 - 3.5, r * 1.8, 6.5, 3);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = '#d97706';
        ctx.fillRect(-r * 0.45, -r * 0.6, 3, r * 1.2);
        ctx.fillRect(r * 0.35, -r * 0.6, 3, r * 1.2);
      } else if (obs.subtype === 'storm-buoy') {
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
        ctx.fillStyle = '#991b1b';
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = '#fbbf24';
        ctx.stroke();

        const strobe = Math.sin(this.elapsed * 6 + (obs.phase ?? 0)) > 0 ? 0.95 : 0.28;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.35, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(253, 224, 71, ${strobe.toFixed(2)})`;
        ctx.fill();
      } else {
        // Irregular battered wreck debris silhouette
        ctx.beginPath();
        ctx.moveTo(-r * 0.9, -r * 0.35);
        ctx.lineTo(0, -r * 0.85);
        ctx.lineTo(r * 0.95, -r * 0.2);
        ctx.lineTo(r * 0.65, r * 0.72);
        ctx.lineTo(-r * 0.55, r * 0.68);
        ctx.closePath();
        ctx.fillStyle = '#263442';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#94a3b8';
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(-r * 0.4, -r * 0.1);
        ctx.lineTo(r * 0.5, r * 0.2);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      ctx.restore();

      if (obs.label) {
        ctx.font = '700 8.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = obs.colliding ? '#fca5a5' : 'rgba(253, 224, 140, 0.82)';
        ctx.fillText(obs.label, 0, -r - 8);
      }

      ctx.restore();
    }
  }

  /**
   * Render simulated multi-segment anchor chains with scrolling link phase,
   * slack/taut visual states, and directional capstan haul/payout chevrons.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<object>} chainSegments
   */
  renderAnchorChains(ctx, chainSegments = []) {
    for (let idx = 0; idx < chainSegments.length; idx++) {
      const seg = chainSegments[idx];
      const { p1, p2, sag = 20, nodes = null, phaseOffset = 0, state = 'slack' } = seg;
      const tension = Math.max(0, Math.min(1, seg.tension ?? 0));

      // Use simulated Verlet chain nodes when present; fallback to 3-point curve
      const pathPts =
        Array.isArray(nodes) && nodes.length >= 2
          ? nodes
          : [
              p1,
              {
                x: (p1.x + p2.x) * 0.5,
                y: (p1.y + p2.y) * 0.5 + sag * (1 - tension * 0.75)
              },
              p2
            ];

      // 1. Underwater chain shadow along simulated segments
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pathPts[0].x + 3, pathPts[0].y + 6);
      for (let i = 1; i < pathPts.length; i++) {
        ctx.lineTo(pathPts[i].x + 3, pathPts[i].y + 6);
      }
      ctx.strokeStyle = 'rgba(2, 10, 18, 0.42)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // 2. Subtle glow spine when chain is taut or under high tension
      if (state === 'taut' || state === 'high-tension') {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pathPts[0].x, pathPts[0].y);
        for (let i = 1; i < pathPts.length; i++) {
          ctx.lineTo(pathPts[i].x, pathPts[i].y);
        }
        ctx.strokeStyle =
          state === 'high-tension'
            ? 'rgba(251, 113, 133, 0.28)'
            : 'rgba(246, 201, 93, 0.22)';
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      }

      // 3. Walk cumulative arc length along segments and draw scrolling interlocking links
      const linkStep = 10.5;
      const cumulative = [0];
      let totalLen = 0;
      for (let i = 1; i < pathPts.length; i++) {
        totalLen += Math.hypot(
          pathPts[i].x - pathPts[i - 1].x,
          pathPts[i].y - pathPts[i - 1].y
        );
        cumulative.push(totalLen);
      }

      if (totalLen < 2) continue;

      const linkStroke =
        state === 'high-tension' || tension > 0.72
          ? '#fb7185'
          : state === 'taut' || tension > 0.12
            ? '#f6c95d'
            : '#94a3b8';
      const linkFill =
        state === 'high-tension' || tension > 0.72
          ? '#fecdd3'
          : state === 'taut' || tension > 0.12
            ? '#fde68a'
            : '#cbd5e1';

      // Scroll links along the chain path when capstan rotates
      const period = linkStep * 2;
      const phaseShift = ((phaseOffset % period) + period) % period;

      ctx.save();
      let linkIndex = 0;
      for (let s = phaseShift * 0.5; s <= totalLen; s += linkStep, linkIndex++) {
        const sample = this._sampleChainArc(pathPts, cumulative, s);
        ctx.save();
        ctx.translate(sample.x, sample.y);
        ctx.rotate(sample.angle);

        if (linkIndex % 2 === 0) {
          ctx.beginPath();
          ctx.ellipse(0, 0, 5.2, 2.9, 0, 0, Math.PI * 2);
          ctx.strokeStyle = linkStroke;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.roundRect(-4.2, -1.3, 8.4, 2.6, 1.2);
          ctx.fillStyle = linkFill;
          ctx.fill();
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
        ctx.restore();
      }

      // 4. Midpoint direction & slack/taut badge chevron when attached to a capstan
      if (seg.chainMode) {
        const mid = this._sampleChainArc(pathPts, cumulative, totalLen * 0.5);
        const dirAngle = mid.angle + (seg.chainMode === 'haul' ? Math.PI : 0);

        ctx.save();
        ctx.translate(mid.x, mid.y);
        ctx.rotate(dirAngle);
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(7, 17, 26, 0.86)';
        ctx.fill();
        ctx.strokeStyle =
          state === 'high-tension'
            ? '#fb7185'
            : seg.chainMode === 'haul'
              ? '#5eead4'
              : '#f6c95d';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(-3, -3.5);
        ctx.lineTo(3, 0);
        ctx.lineTo(-3, 3.5);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }
  }

  /**
   * Render interactive chain-connection preview line with validation status.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ p1: {x:number,y:number}, p2: {x:number,y:number}, valid: boolean, reason: string } | null} preview
   */
  renderChainConnectionPreview(ctx, preview) {
    if (!preview) return;
    const { p1, p2, valid, reason } = preview;

    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -this.elapsed * 28;
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = valid ? '#5eead4' : '#fb7185';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(p2.x, p2.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = valid ? 'rgba(94, 234, 212, 0.3)' : 'rgba(251, 113, 133, 0.3)';
    ctx.fill();
    ctx.strokeStyle = valid ? '#5eead4' : '#fb7185';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (reason) {
      const mx = (p1.x + p2.x) * 0.5;
      const my = (p1.y + p2.y) * 0.5 - 12;
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = valid ? '#99f6e4' : '#fecdd3';
      ctx.fillText(reason, mx, my);
    }

    ctx.restore();
  }

  /**
   * Sample position and tangent angle along a segmented chain polyline.
   * @param {Array<{ x: number, y: number }>} pts
   * @param {Array<number>} cumulative
   * @param {number} distance
   * @returns {{ x: number, y: number, angle: number }}
   */
  _sampleChainArc(pts, cumulative, distance) {
    const total = cumulative[cumulative.length - 1] || 1;
    const target = Math.max(0, Math.min(total, distance));

    let segIdx = 0;
    while (segIdx < cumulative.length - 2 && cumulative[segIdx + 1] < target) {
      segIdx++;
    }

    const a = pts[segIdx];
    const b = pts[segIdx + 1];
    const startD = cumulative[segIdx];
    const endD = cumulative[segIdx + 1];
    const span = Math.max(0.0001, endD - startD);
    const t = (target - startD) / span;

    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      angle: Math.atan2(b.y - a.y, b.x - a.x)
    };
  }

  /**
   * Render the coastal lighthouse on the headland.
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} lighthouse
   */
  renderLighthouse(ctx, lighthouse) {
    const { x, y, baseRadius, towerRadius, beamAngle } = lighthouse;

    ctx.save();
    ctx.translate(x, y);

    // Long coastal tower shadow cast toward SE
    ctx.save();
    ctx.fillStyle = 'rgba(2, 8, 16, 0.42)';
    ctx.beginPath();
    ctx.moveTo(-towerRadius * 0.6, towerRadius * 0.7);
    ctx.lineTo(towerRadius * 0.7, -towerRadius * 0.6);
    ctx.lineTo(towerRadius * 3.4, towerRadius * 2.2);
    ctx.lineTo(towerRadius * 1.9, towerRadius * 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Stone masonry terrace foundation
    ctx.beginPath();
    ctx.arc(0, 0, baseRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#475a69';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#8fa6b8';
    ctx.stroke();

    // Radial terrace joints
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * towerRadius, Math.sin(a) * towerRadius);
      ctx.lineTo(Math.cos(a) * baseRadius, Math.sin(a) * baseRadius);
      ctx.stroke();
    }

    // Lighthouse tower body (classic cream & crimson maritime rings)
    ctx.beginPath();
    ctx.arc(0, 0, towerRadius + 5, 0, Math.PI * 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, towerRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#b91c1c';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f8fafc';
    ctx.stroke();

    // Observation gallery railing
    ctx.beginPath();
    ctx.arc(0, 0, towerRadius * 0.76, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    // Brass lantern room & glass mullions
    ctx.beginPath();
    ctx.arc(0, 0, towerRadius * 0.56, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(254, 243, 199, 0.25)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#d4a345';
    ctx.stroke();

    // Rotating Fresnel lens optic inside lantern room
    ctx.save();
    ctx.rotate(beamAngle);
    const coreGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, towerRadius * 0.6);
    coreGlow.addColorStop(0, '#ffffff');
    coreGlow.addColorStop(0.55, '#fde047');
    coreGlow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(0, 0, towerRadius * 0.6, 0, Math.PI * 2);
    ctx.fill();

    // Bullseye lens bar
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.roundRect(-3, -towerRadius * 0.36, 10, towerRadius * 0.72, 3);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  /**
   * Render dynamic target indicators (berth docking reticle, corner brackets,
   * approach chevrons) that dynamically dim when obscured by sea fog and brighten
   * when pierced by lighthouse or capstan beacon rays.
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} level
   * @param {Array<object>} [capstans]
   * @returns {{ fogDensity: number, beaconLight: number, visibility: number, obscured: boolean }}
   */
  renderTargetIndicators(ctx, level, capstans = []) {
    const berths = getAllBerths(level?.harbor);
    if (berths.length === 0) {
      return { fogDensity: 0, beaconLight: 0, visibility: 1, obscured: false };
    }

    let primaryVis = { fogDensity: 0, beaconLight: 0, visibility: 1, obscured: false };

    for (let idx = 0; idx < berths.length; idx++) {
      const berth = berths[idx];
      const cx = berth.x + berth.width * 0.5;
      const cy = berth.y + berth.height * 0.5;
      const vis = computeTargetVisibility(cx, cy, level, capstans, this.elapsed);
      if (idx === 0) primaryVis = vis;

      const pulse = 0.78 + 0.22 * Math.sin(this.elapsed * 2.8 + idx);
      const alpha = Math.max(0.14, vis.visibility * pulse);
      const baseRgb = berth.color === '#f6c95d'
        ? '246, 201, 93'
        : berth.color === '#38bdf8'
          ? '56, 189, 248'
          : '94, 234, 212';
      const bracketColor = vis.beaconLight > 0.25
        ? `rgba(253, 224, 71, ${Math.min(1, alpha + 0.15).toFixed(3)})`
        : `rgba(${baseRgb}, ${alpha.toFixed(3)})`;

      ctx.save();

      // 1. Target docking corner brackets
      const pad = 8;
      const arm = 18;
      const x0 = berth.x + pad;
      const y0 = berth.y + pad;
      const x1 = berth.x + berth.width - pad;
      const y1 = berth.y + berth.height - pad;

      ctx.strokeStyle = bracketColor;
      ctx.lineWidth = vis.beaconLight > 0.25 ? 2.6 : 2;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + arm);
      ctx.lineTo(x0, y0);
      ctx.lineTo(x0 + arm, y0);
      ctx.moveTo(x1 - arm, y0);
      ctx.lineTo(x1, y0);
      ctx.lineTo(x1, y0 + arm);
      ctx.moveTo(x1, y1 - arm);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 - arm, y1);
      ctx.moveTo(x0 + arm, y1);
      ctx.lineTo(x0, y1);
      ctx.lineTo(x0, y1 - arm);
      ctx.stroke();

      // 2. Concentric target beacon ring at berth center
      const ringR = 20 + Math.sin(this.elapsed * 2.4 + idx) * 3;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = bracketColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = bracketColor;
      ctx.fill();

      // 3. Approach alignment chevrons just outside berth mouth
      const entryX = berth.x - 14;
      for (let i = 0; i < 2; i++) {
        const shift = ((this.elapsed * 18 + i * 14) % 28) - 14;
        ctx.beginPath();
        ctx.moveTo(entryX + shift - 5, cy - 8);
        ctx.lineTo(entryX + shift + 3, cy);
        ctx.lineTo(entryX + shift - 5, cy + 8);
        ctx.strokeStyle = `rgba(${baseRgb}, ${(alpha * 0.75).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 4. Target label & assigned vessel name
      ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const assignedBarge = berth.assignedBargeId
        ? level.barges?.find((b) => b.id === berth.assignedBargeId)?.name
        : null;
      const labelText = vis.obscured
        ? 'TARGET OBSCURED'
        : assignedBarge
          ? `${berth.label} (${assignedBarge})`
          : `TARGET: ${berth.label}`;
      ctx.fillStyle = vis.obscured
        ? `rgba(186, 214, 230, ${(alpha * 0.85).toFixed(3)})`
        : bracketColor;
      ctx.fillText(labelText, cx, cy - ringR - 11);

      ctx.restore();
    }

    return primaryVis;
  }

  /**
   * Render animated sea fog, moving refraction fog bands, and visibility reduction.
   * Inactive on Level 1 (fog.enabled === false).
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ left: number, top: number, right: number, bottom: number }} bounds
   * @param {object} level
   * @param {Array<object>} [capstans]
   */
  renderSeaFog(ctx, bounds, level, capstans = []) {
    const fog = level?.fog;
    if (!fog || !fog.enabled || (fog.intensity ?? 0) <= 0) return;

    const { left, top, right, bottom } = bounds;
    const width = right - left;
    const height = bottom - top;
    const intensity = fog.intensity ?? 0.5;

    ctx.save();

    // 1. Ambient visibility-reduction veil across the sea
    const ambient = (fog.ambientHaze ?? 0) * Math.min(1, 0.55 + intensity * 0.55);
    if (ambient > 0.005) {
      ctx.fillStyle = `rgba(155, 190, 212, ${ambient.toFixed(3)})`;
      ctx.fillRect(left, top, width, height);
    }

    // 2. Moving multi-layered sea-fog bands
    for (const band of fog.bands ?? []) {
      const center = getFogBandPosition(band, this.elapsed, level.worldSize);
      const halfW = (band.width ?? 260) * 0.5;
      const halfH = (band.height ?? 420) * 0.5;
      const bandAlpha = Math.min(0.76, (band.density ?? 1) * intensity * 0.68);

      ctx.save();
      ctx.translate(center.x, center.y);
      ctx.rotate(band.angle ?? 0);

      // Outer feathered mist plume
      ctx.save();
      ctx.scale(1, halfH / halfW);
      const outerGrad = ctx.createRadialGradient(0, 0, halfW * 0.14, 0, 0, halfW);
      outerGrad.addColorStop(0, `rgba(198, 224, 240, ${bandAlpha.toFixed(3)})`);
      outerGrad.addColorStop(0.55, `rgba(176, 208, 228, ${(bandAlpha * 0.58).toFixed(3)})`);
      outerGrad.addColorStop(1, 'rgba(176, 208, 228, 0)');
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.arc(0, 0, halfW, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Inner swirling refraction wisps inside the fog band
      for (let w = -1; w <= 1; w++) {
        const wy = w * halfH * 0.36 + Math.sin(this.elapsed * 0.9 + w) * 14;
        const wx = Math.cos(this.elapsed * 0.7 + w * 2) * halfW * 0.14;
        const wispR = halfW * 0.62;
        const wispGrad = ctx.createRadialGradient(wx, wy, wispR * 0.1, wx, wy, wispR);
        wispGrad.addColorStop(0, `rgba(220, 238, 248, ${(bandAlpha * 0.42).toFixed(3)})`);
        wispGrad.addColorStop(1, 'rgba(220, 238, 248, 0)');
        ctx.fillStyle = wispGrad;
        ctx.beginPath();
        ctx.arc(wx, wy, wispR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // 3. Prismatic refraction scatter where lighthouse beacon ray enters fog bands
    const lh = level.lighthouse;
    if (lh && (fog.bands?.length ?? 0) > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (const band of fog.bands) {
        const center = getFogBandPosition(band, this.elapsed, level.worldSize);
        const dx = center.x - lh.x;
        const dy = center.y - lh.y;
        const dist = Math.hypot(dx, dy);
        const diff = Math.abs(this._normalizeAngle(Math.atan2(dy, dx) - lh.beamAngle));
        if (dist < lh.beamRange && diff < lh.beamSpread * 1.6) {
          const strength = (1 - diff / (lh.beamSpread * 1.6)) * intensity;
          const refractR = Math.min(band.width, band.height) * 0.48;
          const refractGrad = ctx.createRadialGradient(
            center.x,
            center.y,
            12,
            center.x,
            center.y,
            refractR
          );
          refractGrad.addColorStop(0, `rgba(254, 240, 138, ${(0.22 * strength).toFixed(3)})`);
          refractGrad.addColorStop(0.5, `rgba(94, 234, 212, ${(0.12 * strength).toFixed(3)})`);
          refractGrad.addColorStop(1, 'rgba(94, 234, 212, 0)');
          ctx.fillStyle = refractGrad;
          ctx.beginPath();
          ctx.arc(center.x, center.y, refractR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    void capstans;
    ctx.restore();
  }

  /**
   * Render volumetric Fresnel lighthouse beam rays, capstan prism beams, dock lantern pools,
   * and atmospheric mist particles.
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} level
   * @param {Array<object>} capstans
   */
  renderAtmosphericLighting(ctx, level, capstans = []) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Primary Lighthouse Fresnel sweeping beam & refracted rays
    const lh = level.lighthouse;
    const fogIntensity = level.fog?.enabled ? level.fog.intensity ?? 0 : 0;
    const beamScale =
      this.settings.beamIntensity === 'low'
        ? 0.45
        : this.settings.beamIntensity === 'medium'
          ? 0.72
          : 1;

    this._renderBeamCone(
      ctx,
      lh.x,
      lh.y,
      lh.beamRange,
      lh.beamAngle,
      lh.beamSpread,
      `rgba(253, 224, 71, ${(0.24 * beamScale).toFixed(3)})`,
      `rgba(246, 201, 93, ${(0.08 * beamScale).toFixed(3)})`
    );

    // Individual refracted Fresnel beacon rays fanning slightly when cutting through fog
    const rayOffsets = [-0.075, 0, 0.075];
    for (const offset of rayOffsets) {
      const rayAlpha = (0.09 + fogIntensity * 0.14) * beamScale;
      const raySpread = offset === 0 ? 0.025 : 0.018;
      const innerColor =
        offset === 0
          ? `rgba(255, 251, 235, ${rayAlpha.toFixed(3)})`
          : `rgba(153, 246, 228, ${(rayAlpha * 0.75).toFixed(3)})`;
      this._renderBeamCone(
        ctx,
        lh.x,
        lh.y,
        lh.beamRange * (0.94 + fogIntensity * 0.12),
        lh.beamAngle + offset,
        raySpread,
        innerColor,
        'rgba(246, 201, 93, 0.02)'
      );
    }

    this._renderBeamCone(
      ctx,
      lh.x,
      lh.y,
      lh.beamRange * 0.52,
      lh.beamAngle + Math.PI,
      lh.beamSpread * 0.85,
      `rgba(253, 224, 71, ${(0.10 * beamScale).toFixed(3)})`,
      `rgba(246, 201, 93, ${(0.03 * beamScale).toFixed(3)})`
    );

    // 2. Beacon-Prism Capstan beams
    for (const c of capstans) {
      const innerAlpha = ((0.20 + fogIntensity * 0.08) * beamScale).toFixed(3);
      const midAlpha = (0.06 * beamScale).toFixed(3);
      const innerColor = c.prismColor === '#5eead4'
        ? `rgba(94, 234, 212, ${innerAlpha})`
        : `rgba(246, 201, 93, ${innerAlpha})`;
      const midColor = c.prismColor === '#5eead4'
        ? `rgba(94, 234, 212, ${midAlpha})`
        : `rgba(246, 201, 93, ${midAlpha})`;
      this._renderBeamCone(ctx, c.x, c.y, c.beamRange, c.angle, c.beamSpread, innerColor, midColor);
    }

    // 3. Warm dock lantern pools reflecting on harbor water (fair navigation clue in fog)
    for (const lantern of level.harbor.lanterns) {
      const flicker = 0.92 + 0.08 * Math.sin(this.elapsed * 4.5 + lantern.x);
      const radius = (46 + fogIntensity * 14) * flicker;
      const pool = ctx.createRadialGradient(lantern.x, lantern.y, 2, lantern.x, lantern.y, radius);
      pool.addColorStop(0, 'rgba(253, 224, 120, 0.34)');
      pool.addColorStop(0.5, 'rgba(245, 158, 11, 0.12)');
      pool.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.arc(lantern.x, lantern.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Drifting sea-mist motes (brighter when illuminated by lighthouse beam)
    if (this.settings.showMist) {
      for (const p of this._mistParticles) {
        const dx = p.x - lh.x;
        const dy = p.y - lh.y;
        const dist = Math.hypot(dx, dy);
        const angleDiff = Math.abs(this._normalizeAngle(Math.atan2(dy, dx) - lh.beamAngle));
        const inBeam = dist < lh.beamRange && angleDiff < lh.beamSpread * 1.15;
        const alpha = inBeam ? p.alpha * 2.4 : p.alpha;

        ctx.fillStyle = inBeam
          ? `rgba(254, 240, 138, ${Math.min(0.6, alpha).toFixed(3)})`
          : `rgba(186, 230, 253, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  /**
   * Render animated storm clouds, wind-driven rain squalls, and lightning flash/bolts.
   * Active when level.storm.enabled is true.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ left: number, top: number, right: number, bottom: number }} bounds
   * @param {object} level
   */
  renderStormEffects(ctx, bounds, level) {
    const storm = level?.storm;
    if (!storm || !storm.enabled) return;

    const { left, top, right, bottom } = bounds;
    const wind = sampleStormWind(level.wind, this.elapsed);
    const rainAngle = Math.atan2(390, wind.enabled ? wind.vx * 4.5 + 45 : 75);
    const flashBoost = this._lightning.flashAlpha;

    ctx.save();

    // 1. Drifting storm cloud shadows & towering cloud banks
    for (const cloud of this._stormClouds) {
      ctx.save();
      ctx.translate(cloud.x, cloud.y);
      const r = cloud.radius;
      const baseAlpha = (0.24 + (storm.intensity ?? 0.8) * 0.14) * (1 - flashBoost * 0.45);

      const cGrad = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
      cGrad.addColorStop(0, `rgba(11, 20, 32, ${baseAlpha.toFixed(3)})`);
      cGrad.addColorStop(0.6, `rgba(16, 28, 44, ${(baseAlpha * 0.62).toFixed(3)})`);
      cGrad.addColorStop(1, 'rgba(16, 28, 44, 0)');
      ctx.fillStyle = cGrad;

      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.25, r * 0.62, cloud.tilt, 0, Math.PI * 2);
      ctx.fill();

      if (flashBoost > 0.08) {
        ctx.fillStyle = `rgba(191, 219, 254, ${(flashBoost * 0.25).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(-r * 0.2, -r * 0.08, r * 0.72, r * 0.34, cloud.tilt, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Wind-driven rain streaks matching current storm wind heading
    const dx = Math.cos(rainAngle) * 20;
    const dy = Math.sin(rainAngle) * 20;
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const drop of this._rainDrops) {
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x + dx * drop.len, drop.y + dy * drop.len);
    }
    ctx.stroke();

    // 3. Lightning ambient flash & branching sky bolts
    if (flashBoost > 0.01) {
      ctx.fillStyle = `rgba(219, 234, 254, ${(flashBoost * 0.36).toFixed(3)})`;
      ctx.fillRect(left, top, right - left, bottom - top);
    }

    if (this._lightning.boltAlpha > 0.03 && this._lightning.boltPts.length >= 2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const drawPolyline = (pts, width, color) => {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      };

      const alpha = this._lightning.boltAlpha;
      drawPolyline(this._lightning.boltPts, 6.5, `rgba(125, 211, 252, ${(alpha * 0.38).toFixed(3)})`);
      drawPolyline(this._lightning.boltPts, 2.4, `rgba(240, 249, 255, ${alpha.toFixed(3)})`);
      for (const br of this._lightning.branchPts) {
        drawPolyline(br, 1.5, `rgba(224, 242, 254, ${(alpha * 0.72).toFixed(3)})`);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Render synchronized celebratory lighthouse/capstan prism beams, glowing berth rings,
   * and golden/turquoise firework particles for the final Level 5 victory animation.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ left: number, top: number, right: number, bottom: number }} bounds
   * @param {object} level
   * @param {Array<object>} [capstans]
   * @param {Array<object>} [barges]
   */
  renderFinalVictoryAnimation(ctx, bounds, level, capstans = [], barges = []) {
    if (!this._victory.active) return;

    const t = this._victory.elapsed;
    const { left, top, right, bottom } = bounds;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Radiant golden-turquoise victory aura wash across harbor waters (Level 5 full finale)
    if (this._victory.fullShow) {
      const cx = (left + right) * 0.5;
      const cy = (top + bottom) * 0.5;
      const pulse = 0.12 + 0.05 * Math.sin(t * 2.8);
      const aura = ctx.createRadialGradient(cx, cy, 40, cx, cy, Math.hypot(right - left, bottom - top) * 0.55);
      aura.addColorStop(0, `rgba(253, 224, 71, ${(pulse * 0.85).toFixed(3)})`);
      aura.addColorStop(0.55, `rgba(94, 234, 212, ${(pulse * 0.55).toFixed(3)})`);
      aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(left, top, right - left, bottom - top);

      // 2. Synchronized fanfare sweep beams radiating from lighthouse & every capstan node
      const lh = level?.lighthouse;
      if (lh) {
        for (let i = 0; i < 4; i++) {
          const angle = t * 0.85 + (i * Math.PI) / 2;
          const color = i % 2 === 0 ? 'rgba(253, 224, 71, 0.24)' : 'rgba(94, 234, 212, 0.2)';
          this._renderBeamCone(ctx, lh.x, lh.y, lh.beamRange * 1.15, angle, 0.14, color, 'rgba(253, 224, 71, 0.04)');
        }
      }
      for (const c of capstans) {
        const sweep = t * 1.3 + c.x * 0.01;
        this._renderBeamCone(ctx, c.x, c.y, (c.beamRange ?? 320) * 1.25, sweep, 0.22, 'rgba(253, 224, 71, 0.22)', 'rgba(94, 234, 212, 0.06)');
      }
    }

    // 3. Ascending celebration halo rings around moored barges & berths
    for (const barge of barges) {
      for (let rIdx = 0; rIdx < 2; rIdx++) {
        const phase = (t * 0.8 + rIdx * 0.5) % 1;
        const ringR = 36 + phase * 58;
        const alpha = (1 - phase) * 0.65;
        ctx.beginPath();
        ctx.arc(barge.x, barge.y, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(94, 234, 212, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }

    // 4. Shimmering starburst flare particles
    for (const p of this._victory.particles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Render subtle screen-space atmospheric twilight vignette.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} width
   * @param {number} height
   */
  renderVignette(ctx, width, height) {
    ctx.save();
    const r = Math.hypot(width, height) * 0.56;
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      r * 0.45,
      width * 0.5,
      height * 0.5,
      r
    );
    grad.addColorStop(0, 'rgba(4, 12, 20, 0)');
    grad.addColorStop(1, 'rgba(2, 8, 15, 0.48)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} originX
   * @param {number} originY
   * @param {number} radius
   * @param {number} angle
   * @param {number} spread
   * @param {string} innerColor
   * @param {string} midColor
   */
  _renderBeamCone(ctx, originX, originY, radius, angle, spread, innerColor, midColor) {
    ctx.save();
    ctx.translate(originX, originY);
    ctx.rotate(angle);

    const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, radius);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.45, midColor);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, -spread, spread);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Soft outer scatter cone
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius * 0.85, -spread * 1.45, spread * 1.45);
    ctx.closePath();
    ctx.fillStyle = midColor;
    ctx.fill();

    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<{x:number,y:number}>} points
   * @param {string} fill
   * @param {string} stroke
   * @param {boolean} isJetty
   */
  _renderLandPolygon(ctx, points, fill, stroke, isJetty) {
    ctx.save();
    ctx.shadowColor = 'rgba(2, 8, 16, 0.5)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    this._tracePolygonPoints(ctx, points, 1);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();

    ctx.save();
    this._tracePolygonPoints(ctx, points, 1);
    ctx.lineWidth = isJetty ? 2.2 : 2.6;
    ctx.strokeStyle = stroke;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ x:number, y:number, width:number, height:number }} dock
   */
  _renderWoodenDock(ctx, dock) {
    ctx.save();

    // Dock shadow on harbor water
    ctx.fillStyle = 'rgba(2, 10, 18, 0.45)';
    ctx.beginPath();
    ctx.roundRect(dock.x + 3, dock.y + 6, dock.width, dock.height, 4);
    ctx.fill();

    // Timber pilings beneath corners/edges
    ctx.fillStyle = '#332215';
    for (let px = dock.x + 14; px < dock.x + dock.width; px += 38) {
      for (const py of [dock.y - 2, dock.y + dock.height + 2]) {
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Weathered timber deck
    ctx.fillStyle = '#755336';
    ctx.strokeStyle = '#a47952';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(dock.x, dock.y, dock.width, dock.height, 3);
    ctx.fill();
    ctx.stroke();

    // Individual plank lines
    ctx.strokeStyle = 'rgba(42, 24, 12, 0.55)';
    ctx.lineWidth = 1.1;
    for (let x = dock.x + 12; x < dock.x + dock.width - 4; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, dock.y + 2);
      ctx.lineTo(x, dock.y + dock.height - 2);
      ctx.stroke();
    }

    // Stringer runners
    ctx.strokeStyle = 'rgba(214, 179, 138, 0.25)';
    ctx.lineWidth = 1.5;
    for (const sy of [dock.y + 5, dock.y + dock.height - 5]) {
      ctx.beginPath();
      ctx.moveTo(dock.x + 4, sy);
      ctx.lineTo(dock.x + dock.width - 4, sy);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ x:number, y:number, width:number, height:number, label:string }} berth
   */
  _renderBerthZone(ctx, berth) {
    ctx.save();

    ctx.fillStyle = 'rgba(56, 189, 248, 0.05)';
    ctx.beginPath();
    ctx.roundRect(berth.x, berth.y, berth.width, berth.height, 10);
    ctx.fill();

    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -this.elapsed * 12;
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.25)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} cx
   * @param {number} cy
   * @param {number} r
   * @param {object | null} [windConfig=null]
   */
  _renderCompassRose(ctx, cx, cy, r, windConfig = null) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(124, 198, 226, 0.14)';
    ctx.fillStyle = 'rgba(124, 198, 226, 0.14)';
    ctx.lineWidth = 1.2;

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
      ctx.lineTo(Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12);
      ctx.stroke();
    }

    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 0, -r * 1.28);

    // Live storm wind direction vane & speed readout when wind is active
    const wind = sampleStormWind(windConfig, this.elapsed);
    if (wind.enabled) {
      ctx.save();
      ctx.rotate(wind.angle);
      ctx.strokeStyle = wind.gusting ? 'rgba(251, 191, 36, 0.85)' : 'rgba(94, 234, 212, 0.78)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, 0);
      ctx.lineTo(r * 0.78, 0);
      ctx.moveTo(r * 0.48, -6);
      ctx.lineTo(r * 0.82, 0);
      ctx.lineTo(r * 0.48, 6);
      ctx.stroke();
      ctx.restore();

      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = wind.gusting ? 'rgba(253, 224, 71, 0.9)' : 'rgba(153, 246, 228, 0.85)';
      ctx.fillText(`WIND ${wind.compass} ${Math.round(wind.speed)}KT`, 0, r * 1.32);
    }

    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<{x:number,y:number}>} pts
   */
  _traceSmoothSpline(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5;
      const my = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  /**
   * @param {Array<{x:number,y:number}>} pts
   * @param {number} t
   * @returns {{ x:number, y:number, angle:number }}
   */
  _samplePolyline(pts, t) {
    const segCount = pts.length - 1;
    const scaled = Math.min(segCount - 0.0001, Math.max(0, t * segCount));
    const idx = Math.floor(scaled);
    const localT = scaled - idx;
    const a = pts[idx];
    const b = pts[idx + 1];
    return {
      x: a.x + (b.x - a.x) * localT,
      y: a.y + (b.y - a.y) * localT,
      angle: Math.atan2(b.y - a.y, b.x - a.x)
    };
  }

  /**
   * @param {number} seed
   * @param {number} radius
   */
  _getRockShape(seed, radius) {
    const key = `${seed}:${radius}`;
    if (this._rockCache.has(key)) return this._rockCache.get(key);

    const outer = [];
    const inner = [];
    const vertices = 8;
    for (let i = 0; i < vertices; i++) {
      const angle = (i / vertices) * Math.PI * 2;
      const jitter = 0.78 + 0.36 * Math.abs(Math.sin(seed * 12.9898 + i * 78.233));
      const rOuter = radius * jitter;
      const rInner = rOuter * 0.56;
      outer.push({ x: Math.cos(angle) * rOuter, y: Math.sin(angle) * rOuter });
      inner.push({
        x: Math.cos(angle) * rInner - radius * 0.1,
        y: Math.sin(angle) * rInner - radius * 0.1
      });
    }

    const shape = { outer, inner };
    this._rockCache.set(key, shape);
    return shape;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<{x:number,y:number}>} points
   * @param {number} scale
   */
  _tracePolygonPoints(ctx, points, scale = 1) {
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const px = points[i].x * scale;
      const py = points[i].y * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  /**
   * @param {number} count
   */
  _createMistParticles(count) {
    const particles = [];
    for (let i = 0; i < count; i++) {
      particles.push({
        x: (i * 137) % 1240,
        y: (i * 89) % 720,
        vx: 8 + (i % 5) * 3.5,
        vy: -2 + (i % 3) * 2,
        size: 1.4 + (i % 3) * 0.9,
        alpha: 0.08 + (i % 4) * 0.03
      });
    }
    return particles;
  }

  _createStormClouds(count) {
    const clouds = [];
    for (let i = 0; i < count; i++) {
      clouds.push({
        x: (i * 225) % 1360 - 80,
        y: 65 + ((i * 115) % 580),
        radius: 135 + (i % 3) * 42,
        tilt: ((i % 4) - 1.5) * 0.14,
        speedScale: 0.7 + (i % 3) * 0.25
      });
    }
    return clouds;
  }

  _createRainDrops(count) {
    const drops = [];
    for (let i = 0; i < count; i++) {
      drops.push({
        x: (i * 97) % 1280 - 40,
        y: (i * 67) % 760,
        len: 0.8 + (i % 4) * 0.25,
        speed: 0.85 + (i % 3) * 0.2
      });
    }
    return drops;
  }

  /**
   * @param {number} a
   * @returns {number}
   */
  _normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
}
