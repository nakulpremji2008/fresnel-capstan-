(function (global) {
  'use strict';

  const FC = (global.FC = global.FC || {});

  function createEngine(canvas) {
    const ctx = canvas.getContext('2d');
    const W = FC.Physics.WORLD_W;
    const H = FC.Physics.WORLD_H;

    let view = { scale: 1, offsetX: 0, offsetY: 0, width: 1000, height: 600 };
    let ui = null;
    let rafId = 0;
    let lastTime = 0;
    let winTimer = 0;
    let particles = [];
    let lastTrace = { segments: [], sparkPoints: [] };

    const STORAGE_KEY = 'fc_progress_v1';
    function loadProgress() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            unlockedLevel: typeof parsed.unlockedLevel === 'number' ? parsed.unlockedLevel : 0,
            bestStars: parsed.bestStars && typeof parsed.bestStars === 'object' ? parsed.bestStars : {},
            bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : {},
            settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}
          };
        }
      } catch (_) { }
      return { unlockedLevel: 0, bestStars: {}, bestTimes: {}, settings: {} };
    }
    function saveProgress() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          unlockedLevel: state.unlockedLevel,
          bestStars: state.bestStars,
          bestTimes: state.bestTimes,
          settings: {
            ratchetEngaged: state.ratchetEngaged,
            pullForceScale: state.pullForceScale
          }
        }));
      } catch (_) { }
    }

    const saved = loadProgress();
    const state = {
      phase: 'menu', // 'menu' | 'playing' | 'paused' | 'won'
      levelIndex: 0,
      unlockedLevel: saved.unlockedLevel,
      moves: 0,
      won: false,
      paused: false,
      ratchetEngaged: saved.settings.ratchetEngaged !== undefined ? Boolean(saved.settings.ratchetEngaged) : true,
      pullForceScale: typeof saved.settings.pullForceScale === 'number' ? saved.settings.pullForceScale : 1.0,
      selectedId: null,
      hoveredId: null,
      emitters: [],
      receivers: [],
      capstans: [],
      walls: [],
      shutters: [],
      undoStack: [],
      bestStars: saved.bestStars,
      bestTimes: saved.bestTimes,
      elapsedTime: 0,
      barges: [
        { homeX: 890, homeY: 72, x: 890, y: 72, vx: 0, vy: 0, mass: 120, angle: -0.08, seed: 0.5 },
        { homeX: 170, homeY: 540, x: 170, y: 540, vx: 0, vy: 0, mass: 145, angle: 0.06, seed: 2.1 },
        { homeX: 890, homeY: 525, x: 890, y: 525, vx: 0, vy: 0, mass: 135, angle: -0.05, seed: 3.7 }
      ]
    };

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const scale = Math.min(rect.width / W, rect.height / H);
      view = {
        width: rect.width,
        height: rect.height,
        scale,
        offsetX: (rect.width - W * scale) / 2,
        offsetY: (rect.height - H * scale) / 2
      };
    }

    function screenToWorld(px, py) {
      return {
        x: (px - view.offsetX) / view.scale,
        y: (py - view.offsetY) / view.scale
      };
    }

    function getCapstanById(id) {
      for (let i = 0; i < state.capstans.length; i++) {
        if (state.capstans[i].id === id) return state.capstans[i];
      }
      return null;
    }

    function loadLevel(index) {
      const safeIdx = ((index % FC.LEVELS.length) + FC.LEVELS.length) % FC.LEVELS.length;
      const lvl = FC.LEVELS[safeIdx];

      state.levelIndex = safeIdx;
      state.moves = 0;
      state.elapsedTime = 0;
      state.won = false;
      state.lost = false;
      state.phase = 'playing';
      state.undoStack = [];
      state.emitters = lvl.emitters.map((e) => new FC.Emitter(e));
      state.receivers = lvl.receivers.map((r) => new FC.Receiver(r));
      state.capstans = lvl.capstans.map((c) => new FC.Capstan(c));
      state.walls = lvl.walls.map((w) => new FC.Wall(w));
      state.shutters = lvl.shutters.map((s) => new FC.Shutter(s));
      state.selectedId = state.capstans[0] ? state.capstans[0].id : null;
      state.fogTimer = typeof lvl.fogDeadline === 'number' ? lvl.fogDeadline : null;
      const mass = typeof lvl.bargeMass === 'number' ? lvl.bargeMass : 130;
      for (let i = 0; i < state.barges.length; i++) {
        const b = state.barges[i];
        b.mass = mass + i * 8;
        b.x = b.homeX;
        b.y = b.homeY;
        b.vx = 0;
        b.vy = 0;
      }
      winTimer = 0;
      particles = [];

      lastTrace = FC.Physics.traceOpticalSystem(state);
      if (ui) {
        ui.hideWin();
        if (ui.hideLose) ui.hideLose();
        ui.updateHUD(state);
      }
    }

    function resetLevel() {
      loadLevel(state.levelIndex);
    }

    function nextLevel() {
      loadLevel(state.levelIndex + 1);
    }

    function prevLevel() {
      loadLevel(state.levelIndex - 1);
    }

    function pushUndo() {
      const snapshot = state.capstans.map((c) => c.cloneState());
      state.undoStack.push({ capstans: snapshot, moves: state.moves });
      if (state.undoStack.length > 50) state.undoStack.shift();
    }

    function undo() {
      if (state.undoStack.length === 0 || state.won) return;
      const snap = state.undoStack.pop();
      snap.capstans.forEach((sc) => {
        const cap = getCapstanById(sc.id);
        if (cap) cap.targetAngle = sc.angle;
      });
      state.moves = snap.moves;
      if (ui) {
        ui.sound.playClick();
        ui.updateHUD(state);
      }
    }

    function applyRotation(capId, deltaDeg, countMove) {
      const changed = FC.Physics.rotateCapstan(state.capstans, capId, deltaDeg);
      if (!changed) return;
      if (ui) ui.sound.playClick();
      if (countMove) registerMove();
    }

    function registerMove() {
      state.moves += 1;
      if (ui) ui.updateHUD(state);
    }

    function setSelected(id) {
      state.selectedId = id;
    }

    function setHovered(id) {
      state.hoveredId = id;
    }

    function spawnSparks(dt) {
      for (let i = 0; i < lastTrace.sparkPoints.length; i++) {
        if (Math.random() < dt * 10) {
          const sp = lastTrace.sparkPoints[i];
          const a = Math.random() * Math.PI * 2;
          const spd = 25 + Math.random() * 55;
          particles.push(new FC.Particle(sp.x, sp.y, Math.cos(a) * spd, Math.sin(a) * spd, sp.color, 0.35 + Math.random() * 0.25));
        }
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        particles[i].update(dt);
        if (particles[i].life <= 0) particles.splice(i, 1);
      }
    }

    function pause() {
      if (state.won) return;
      state.paused = true;
      state.phase = 'paused';
      if (ui && ui.showPause) ui.showPause();
    }

    function resume() {
      state.paused = false;
      state.phase = state.won ? 'won' : 'playing';
      if (ui && ui.hidePause) ui.hidePause();
    }

    function togglePause() {
      if (state.paused) resume();
      else pause();
    }

    function update(dt) {
      if (state.paused) return;
      if (!state.won && !state.lost) {
        state.elapsedTime += dt;
      }
      // Fog deadline countdown for timed harbor levels
      if (!state.won && !state.lost && typeof state.fogTimer === 'number') {
        state.fogTimer = Math.max(0, state.fogTimer - dt);
        if (state.fogTimer <= 0) {
          state.lost = true;
          state.phase = 'lost';
          if (ui && ui.showLose) ui.showLose(state);
          return;
        }
      }
      // Smoothly ease capstan angles toward target
      const lerp = 1 - Math.exp(-16 * dt);
      for (let i = 0; i < state.capstans.length; i++) {
        const c = state.capstans[i];
        c.angle += (c.targetAngle - c.angle) * lerp;
        if (Math.abs(c.targetAngle - c.angle) < 0.05) c.angle = c.targetAngle;
      }

      lastTrace = FC.Physics.traceOpticalSystem(state);

      // Smoothly animate receivers & shutters
      let allLit = state.receivers.length > 0;
      for (let i = 0; i < state.receivers.length; i++) {
        const r = state.receivers[i];
        const target = r.lit ? 1 : 0;
        r.charge += (target - r.charge) * (1 - Math.exp(-9 * dt));
        if (!r.lit) allLit = false;
      }
      for (let i = 0; i < state.shutters.length; i++) {
        const s = state.shutters[i];
        const target = s.open ? 1 : 0;
        s.openProgress += (target - s.openProgress) * (1 - Math.exp(-8 * dt));
      }

      // Live level-specific ocean current vector with oscillating strength
      const nowSec = performance.now() * 0.001;
      const curCfg = (FC.LEVELS[state.levelIndex] && FC.LEVELS[state.levelIndex].current) || { angleDeg: 0, strength: 18, pulseFreq: 0.7, pulseAmp: 6 };
      const curRad = (curCfg.angleDeg * Math.PI) / 180;
      const curMag = Math.max(4, curCfg.strength + Math.sin(nowSec * curCfg.pulseFreq) * curCfg.pulseAmp);
      const curFx = Math.cos(curRad) * curMag;
      const curFy = Math.sin(curRad) * curMag;

      // Realistic 2D barge physics: mass, velocity, momentum, ocean current, capstan pull & smooth docking
      for (let i = 0; i < state.barges.length; i++) {
        const b = state.barges[i];
        let fx = curFx; // level-specific ocean current X
        let fy = curFy; // level-specific ocean current Y

        // Smooth mooring spring keeps barge safely docked near its berth
        fx += (b.homeX - b.x) * 4.2;
        fy += (b.homeY - b.y) * 4.2;

        // Capstan pulling force when nearest capstan is rotating
        let nearest = null;
        let bestDist = Infinity;
        for (let j = 0; j < state.capstans.length; j++) {
          const c = state.capstans[j];
          const d = Math.hypot(c.x - b.x, c.y - b.y);
          if (d < bestDist) {
            bestDist = d;
            nearest = c;
          }
        }
        if (nearest && bestDist > 1) {
          const pull = Math.min(1, Math.abs(nearest.targetAngle - nearest.angle) / 10);
          if (pull > 0.02) {
            const chainScale = (FC.LEVELS[state.levelIndex] && FC.LEVELS[state.levelIndex].chainTensionScale) || 1.0;
            const pullForce = pull * 210 * state.pullForceScale * chainScale;
            fx += ((nearest.x - b.x) / bestDist) * pullForce;
            fy += ((nearest.y - b.y) / bestDist) * pullForce;
          }
        }

        // Integrate acceleration -> velocity -> position (with heavy water drag)
        const ax = fx / b.mass;
        const ay = fy / b.mass;
        b.vx = (b.vx + ax * dt) * Math.exp(-2.6 * dt);
        b.vy = (b.vy + ay * dt) * Math.exp(-2.6 * dt);
        b.x += b.vx * dt * 18;
        b.y += b.vy * dt * 18;

        // Clamp max offset from dock berth to prevent unnatural drifting
        const dx = b.x - b.homeX;
        const dy = b.y - b.homeY;
        const dist = Math.hypot(dx, dy);
        if (dist > 34) {
          b.x = b.homeX + (dx / dist) * 34;
          b.y = b.homeY + (dy / dist) * 34;
          b.vx *= 0.5;
          b.vy *= 0.5;
        }

        // Solid collision: playable area & harbor docks
        const bRad = 36;
        const minX = 44;
        const maxX = state.levelIndex > 0 ? W - 56 : W - 44;
        const minY = state.levelIndex > 0 ? 52 : 40;
        const maxY = H - 56;
        if (b.x < minX) { b.x = minX; b.vx = Math.abs(b.vx) * 0.4; particles.push(new FC.Particle(b.x - bRad * 0.5, b.y, 28, (Math.random() - 0.5) * 20, 'cyan', 0.25)); }
        if (b.x > maxX) { b.x = maxX; b.vx = -Math.abs(b.vx) * 0.4; particles.push(new FC.Particle(b.x + bRad * 0.5, b.y, -28, (Math.random() - 0.5) * 20, 'cyan', 0.25)); }
        if (b.y < minY) { b.y = minY; b.vy = Math.abs(b.vy) * 0.4; particles.push(new FC.Particle(b.x, b.y - 16, (Math.random() - 0.5) * 20, 28, 'cyan', 0.25)); }
        if (b.y > maxY) { b.y = maxY; b.vy = -Math.abs(b.vy) * 0.4; particles.push(new FC.Particle(b.x, b.y + 16, (Math.random() - 0.5) * 20, -28, 'cyan', 0.25)); }

        // Solid collision: stationary reef walls / obstacles (circle vs segment)
        for (let wIdx = 0; wIdx < state.walls.length; wIdx++) {
          const w = state.walls[wIdx];
          const wx = w.x2 - w.x1;
          const wy = w.y2 - w.y1;
          const wLen2 = wx * wx + wy * wy || 1;
          const proj = Math.max(0, Math.min(1, ((b.x - w.x1) * wx + (b.y - w.y1) * wy) / wLen2));
          const cx = w.x1 + wx * proj;
          const cy = w.y1 + wy * proj;
          const cdx = b.x - cx;
          const cdy = b.y - cy;
          const cDist = Math.hypot(cdx, cdy);
          const minSep = bRad + (w.thickness || 10) * 0.5;
          if (cDist > 0.001 && cDist < minSep) {
            const nx = cdx / cDist;
            const ny = cdy / cDist;
            b.x = cx + nx * minSep;
            b.y = cy + ny * minSep;
            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
              b.vx -= 1.35 * vn * nx;
              b.vy -= 1.35 * vn * ny;
              particles.push(new FC.Particle(cx, cy, nx * 35, ny * 35, 'amber', 0.3));
            }
          }
        }
      }

      // Solid collision: barge-to-barge separation
      for (let i = 0; i < state.barges.length; i++) {
        for (let j = i + 1; j < state.barges.length; j++) {
          const a = state.barges[i];
          const b = state.barges[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          const minSep = 82;
          if (d > 0.001 && d < minSep) {
            const nx = dx / d;
            const ny = dy / d;
            const overlap = (minSep - d) * 0.5;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;
            a.vx -= nx * 0.4;
            a.vy -= ny * 0.4;
            b.vx += nx * 0.4;
            b.vy += ny * 0.4;
          }
        }
      }

      spawnSparks(dt);

      if (ui) ui.updateHUD(state);

      // Win condition (slight charge delay so player sees final beam lock in)
      if (!state.won && allLit) {
        winTimer += dt;
        if (winTimer > 0.45) {
          state.won = true;
          if (ui) {
            const lvl = FC.LEVELS[state.levelIndex];
            const stars = ui.computeStars(state.moves, lvl.par);
            state.bestStars[state.levelIndex] = Math.max(state.bestStars[state.levelIndex] || 0, stars);
            const tSec = Math.max(1, Math.round(state.elapsedTime));
            const prevBest = state.bestTimes[state.levelIndex];
            if (!prevBest || tSec < prevBest) {
              state.bestTimes[state.levelIndex] = tSec;
            }
            if (state.levelIndex + 1 > state.unlockedLevel && state.levelIndex + 1 < FC.LEVELS.length) {
              state.unlockedLevel = state.levelIndex + 1;
            }
            saveProgress();
            ui.showWin(state);
          }
        }
      } else {
        winTimer = 0;
      }
    }

    function drawOceanWaves(t) {
      // Rich deep-sea gradient
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0a2538');
      bg.addColorStop(0.5, '#0c3048');
      bg.addColorStop(1, '#071b2b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Soft sunlit / moonlit shimmer corridor
      const shimmer = ctx.createRadialGradient(130, 80, 20, 480, 300, 640);
      shimmer.addColorStop(0, 'rgba(255, 212, 130, 0.14)');
      shimmer.addColorStop(0.45, 'rgba(87, 190, 225, 0.06)');
      shimmer.addColorStop(1, 'rgba(7, 27, 43, 0)');
      ctx.fillStyle = shimmer;
      ctx.fillRect(0, 0, W, H);

      // Animated sinusoidal wave crests
      for (let row = 0; row < 13; row++) {
        const baseY = 38 + row * 46;
        const amp = 3.5 + (row % 3) * 1.6;
        const speed = 0.7 + (row % 4) * 0.18;
        const freq = 0.011 + (row % 2) * 0.004;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 24) {
          const y = baseY + Math.sin(x * freq + t * speed + row * 1.3) * amp
            + Math.cos(x * 0.022 - t * 0.45 + row) * 1.4;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = row % 3 === 0 ? 'rgba(135, 215, 240, 0.16)' : 'rgba(90, 175, 210, 0.09)';
        ctx.lineWidth = row % 3 === 0 ? 2 : 1.3;
        ctx.stroke();
      }
    }

    function drawDockPier(x, y, w, h, horizontal) {
      ctx.save();
      // Drop shadow on water
      ctx.fillStyle = 'rgba(2, 10, 18, 0.45)';
      ctx.fillRect(x + 6, y + 8, w, h);

      // Timber base
      const wood = ctx.createLinearGradient(x, y, x + (horizontal ? 0 : w), y + (horizontal ? h : 0));
      wood.addColorStop(0, '#6e4c2e');
      wood.addColorStop(0.5, '#593b21');
      wood.addColorStop(1, '#3f2815');
      ctx.fillStyle = wood;
      ctx.fillRect(x, y, w, h);

      // Planks
      ctx.strokeStyle = 'rgba(25, 14, 6, 0.5)';
      ctx.lineWidth = 1.5;
      if (horizontal) {
        for (let px = x + 14; px < x + w; px += 14) {
          ctx.beginPath();
          ctx.moveTo(px, y);
          ctx.lineTo(px, y + h);
          ctx.stroke();
        }
      } else {
        for (let py = y + 14; py < y + h; py += 14) {
          ctx.beginPath();
          ctx.moveTo(x, py);
          ctx.lineTo(x + w, py);
          ctx.stroke();
        }
      }

      // Edge trim & brass bollards
      ctx.strokeStyle = '#8b623c';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);

      const postPositions = horizontal
        ? [[x + 14, y + 8], [x + w - 14, y + 8], [x + 14, y + h - 8], [x + w - 14, y + h - 8]]
        : [[x + 8, y + 14], [x + w - 8, y + 14], [x + 8, y + h - 14], [x + w - 8, y + h - 14]];
      for (let i = 0; i < postPositions.length; i++) {
        const [bx, by] = postPositions[i];
        ctx.fillStyle = '#2b1b0e';
        ctx.beginPath();
        ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#d4a654';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawCargoBarge(cx, cy, angle, t, seed) {
      const bobY = Math.sin(t * 1.4 + seed) * 2.5;
      const sway = Math.sin(t * 0.9 + seed) * 0.025;
      ctx.save();
      ctx.translate(cx, cy + bobY);
      ctx.rotate(angle + sway);

      // Gentle wake foam around hull
      ctx.strokeStyle = 'rgba(180, 232, 248, ' + (0.16 + 0.06 * Math.sin(t * 2 + seed)) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 56, 23, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Hull shadow
      ctx.fillStyle = 'rgba(2, 10, 18, 0.42)';
      ctx.beginPath();
      ctx.moveTo(-44, -14 + 6);
      ctx.lineTo(36, -14 + 6);
      ctx.lineTo(50, 0 + 6);
      ctx.lineTo(36, 14 + 6);
      ctx.lineTo(-44, 14 + 6);
      ctx.closePath();
      ctx.fill();

      // Iron/wood hull
      ctx.fillStyle = '#334654';
      ctx.strokeStyle = '#1b2730';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-44, -14);
      ctx.lineTo(36, -14);
      ctx.lineTo(50, 0);
      ctx.lineTo(36, 14);
      ctx.lineTo(-44, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Deck
      ctx.fillStyle = '#5c4128';
      ctx.fillRect(-38, -10, 68, 20);

      // Cargo crates
      ctx.fillStyle = '#9c6f3e';
      ctx.fillRect(-30, -8, 18, 16);
      ctx.strokeStyle = '#4a3118';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-30, -8, 18, 16);

      ctx.fillStyle = '#3b6d7c';
      ctx.fillRect(-8, -7, 16, 14);
      ctx.strokeRect(-8, -7, 16, 14);

      ctx.fillStyle = '#b45a46';
      ctx.fillRect(12, -7, 14, 14);
      ctx.strokeRect(12, -7, 14, 14);

      ctx.restore();
    }

    function drawLighthouse(x, y, t) {
      ctx.save();
      ctx.translate(x, y);

      // Rocky headland foam
      const foamR = 52 + Math.sin(t * 1.8) * 3;
      ctx.strokeStyle = 'rgba(200, 240, 255, 0.2)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, foamR, 0, Math.PI * 2);
      ctx.stroke();

      // Rocky base
      ctx.fillStyle = '#2d3b45';
      ctx.strokeStyle = '#192229';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-42, 6);
      ctx.lineTo(-28, -32);
      ctx.lineTo(8, -40);
      ctx.lineTo(36, -18);
      ctx.lineTo(40, 14);
      ctx.lineTo(10, 34);
      ctx.lineTo(-30, 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Soft rotating lighthouse sweep
      ctx.save();
      ctx.rotate(t * 0.45);
      const beam = ctx.createRadialGradient(0, 0, 8, 0, 0, 140);
      beam.addColorStop(0, 'rgba(255, 224, 150, 0.28)');
      beam.addColorStop(1, 'rgba(255, 224, 150, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 140, -0.28, 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Tower shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.arc(4, 6, 22, 0, Math.PI * 2);
      ctx.fill();

      // Red/white striped Fresnel tower top-down
      ctx.fillStyle = '#e8e4dc';
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#c84b3b';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.stroke();

      // Brass lantern gallery & warm glowing glass
      ctx.fillStyle = '#d4a654';
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffe18c';
      ctx.shadowColor = '#ffbd59';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawBackground() {
      const t = performance.now() * 0.001;
      drawOceanWaves(t);

      // Subtle compass rose etched into the harbor water
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.strokeStyle = 'rgba(212, 166, 84, 0.09)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 190, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 205, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 40, Math.sin(a) * 40);
        ctx.lineTo(Math.cos(a) * 205, Math.sin(a) * 205);
        ctx.stroke();
      }
      ctx.restore();

      // Animated directional ocean current arrows scaled by current strength
      const curCfg = (FC.LEVELS[state.levelIndex] && FC.LEVELS[state.levelIndex].current) || { angleDeg: 0, strength: 18, pulseFreq: 0.7, pulseAmp: 6 };
      const curRad = (curCfg.angleDeg * Math.PI) / 180;
      const curMag = Math.max(4, curCfg.strength + Math.sin(t * curCfg.pulseFreq) * curCfg.pulseAmp);
      const arrowLen = 14 + curMag * 0.4;
      const alpha = Math.min(0.45, 0.14 + curMag * 0.0045);
      const drift = (t * (18 + curMag * 0.8)) % 90;

      ctx.save();
      ctx.strokeStyle = 'rgba(110, 224, 255, ' + alpha.toFixed(3) + ')';
      ctx.fillStyle = 'rgba(110, 224, 255, ' + alpha.toFixed(3) + ')';
      ctx.lineWidth = 1.6;
      for (let gy = 80; gy <= H - 80; gy += 110) {
        for (let gx = 100; gx <= W - 100; gx += 160) {
          const ax = gx + Math.cos(curRad) * drift;
          const ay = gy + Math.sin(curRad) * drift;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(curRad);
          ctx.beginPath();
          ctx.moveTo(-arrowLen * 0.5, 0);
          ctx.lineTo(arrowLen * 0.5, 0);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(arrowLen * 0.5 + 4, 0);
          ctx.lineTo(arrowLen * 0.5 - 4, -4);
          ctx.lineTo(arrowLen * 0.5 - 4, 4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();

      // Harbor wooden docks (Level 1 tutorial features 1 main dock; later levels add side piers)
      drawDockPier(0, H - 30, W, 30, true);
      if (state.levelIndex > 0) {
        drawDockPier(0, 0, 210, 26, true);
        drawDockPier(W - 26, 120, 26, 360, false);
      }

      // Moored cargo barges (respect per-level bargeCount or Level 1 tutorial = 1 barge)
      const lvlCfg = FC.LEVELS[state.levelIndex];
      const bargeCount = (lvlCfg && typeof lvlCfg.bargeCount === 'number')
        ? lvlCfg.bargeCount
        : (state.levelIndex === 0 ? 1 : state.barges.length);
      for (let i = 0; i < bargeCount; i++) {
        const b = state.barges[i];
        drawCargoBarge(b.x, b.y, b.angle + b.vx * 0.015, t, b.seed);
      }

      // Iconic coastal lighthouse headland
      drawLighthouse(58, 68, t);

      // Brass chart border
      ctx.strokeStyle = 'rgba(212, 166, 84, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(1, 1, W - 2, H - 2);
    }

    function drawLinks() {
      const t = performance.now() * 0.001;
      // Dynamic catenary anchor chains connecting moored cargo barges to nearest capstans
      const lvlCfg = FC.LEVELS[state.levelIndex];
      const bargeCount = (lvlCfg && typeof lvlCfg.bargeCount === 'number')
        ? lvlCfg.bargeCount
        : (state.levelIndex === 0 ? 1 : state.barges.length);
      const barges = state.barges.slice(0, bargeCount);
      for (let bIdx = 0; bIdx < barges.length; bIdx++) {
        const barge = barges[bIdx];
        let nearest = null;
        let bestDist = Infinity;
        for (let i = 0; i < state.capstans.length; i++) {
          const c = state.capstans[i];
          const d = Math.hypot(c.x - barge.x, c.y - barge.y);
          if (d < bestDist) {
            bestDist = d;
            nearest = c;
          }
        }
        if (!nearest) continue;

        const turning = Math.min(1, Math.abs(nearest.targetAngle - nearest.angle) / 10);
        const tension = 0.25 + turning * 0.75; // 0.25 slack -> 1.0 taut
        const slackSag = (1 - tension) * 44 + Math.sin(t * 1.6 + bIdx) * (3.5 * (1 - tension));
        const mx = (nearest.x + barge.x) / 2;
        const my = (nearest.y + barge.y) / 2 + slackSag;
        const chainSteps = Math.max(10, Math.floor(bestDist / 16));
        const scroll = ((nearest.angle * 0.12) % 1 + 1) % 1;

        ctx.save();
        // Water shadow beneath catenary
        ctx.strokeStyle = 'rgba(2, 10, 18, 0.32)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(nearest.x, nearest.y + 4);
        ctx.quadraticCurveTo(mx, my + 8, barge.x, barge.y + 4);
        ctx.stroke();

        // Individual moving chain links along quadratic Bezier curve
        for (let k = 0; k <= chainSteps; k++) {
          const u = Math.min(1, Math.max(0, (k + scroll) / (chainSteps + 1)));
          const inv = 1 - u;
          const lx = inv * inv * nearest.x + 2 * inv * u * mx + u * u * barge.x;
          const ly = inv * inv * nearest.y + 2 * inv * u * my + u * u * barge.y;
          const tx = 2 * inv * (mx - nearest.x) + 2 * u * (barge.x - mx);
          const ty = 2 * inv * (my - nearest.y) + 2 * u * (barge.y - my);
          const ang = Math.atan2(ty, tx);

          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(ang);
          ctx.strokeStyle = k % 2 === 0 ? (turning > 0.1 ? '#ffd88a' : '#8fa1b0') : '#b88d42';
          ctx.lineWidth = turning > 0.1 ? 2.4 : 1.9;
          ctx.beginPath();
          ctx.ellipse(0, 0, 5.2, 2.5, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }

      const drawn = Object.create(null);
      for (let i = 0; i < state.capstans.length; i++) {
        const a = state.capstans[i];
        for (let j = 0; j < a.links.length; j++) {
          const b = getCapstanById(a.links[j].id);
          if (!b) continue;
          const key = a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id;
          if (drawn[key]) continue;
          drawn[key] = true;

          // Draw heavy iron-link anchor chain between coupled capstans
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const angle = Math.atan2(dy, dx);
          const linkStep = 14;
          const count = Math.max(1, Math.floor(dist / linkStep));

          ctx.save();
          // Shadow under chain
          ctx.strokeStyle = 'rgba(2, 10, 18, 0.45)';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(a.x + 2, a.y + 4);
          ctx.lineTo(b.x + 2, b.y + 4);
          ctx.stroke();

          for (let k = 1; k < count; k++) {
            const frac = k / count;
            const lx = a.x + dx * frac;
            const ly = a.y + dy * frac;
            ctx.save();
            ctx.translate(lx, ly);
            ctx.rotate(angle);
            ctx.strokeStyle = k % 2 === 0 ? '#a9b6c2' : '#d4a654';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.ellipse(0, 0, 5.5, 2.8, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          ctx.restore();
        }
      }
    }

    function drawWallsAndShutters() {
      // Walls
      for (let i = 0; i < state.walls.length; i++) {
        const w = state.walls[i];
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#1b3142';
        ctx.lineWidth = w.thickness + 6;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
        ctx.stroke();

        ctx.strokeStyle = '#3f5f75';
        ctx.lineWidth = w.thickness;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
        ctx.stroke();
        ctx.restore();
      }

      // Shutters
      for (let i = 0; i < state.shutters.length; i++) {
        const s = state.shutters[i];
        const col = FC.COLORS[s.color] || FC.COLORS.amber;
        const t = 1 - s.openProgress;
        if (t > 0.03) {
          const mx = (s.x1 + s.x2) / 2;
          const my = (s.y1 + s.y2) / 2;
          const ax1 = mx + (s.x1 - mx) * t;
          const ay1 = my + (s.y1 - my) * t;
          const ax2 = mx + (s.x2 - mx) * t;
          const ay2 = my + (s.y2 - my) * t;
          ctx.save();
          ctx.strokeStyle = col.hex;
          ctx.lineWidth = 7;
          ctx.setLineDash([8, 5]);
          ctx.beginPath();
          ctx.moveTo(ax1, ay1);
          ctx.lineTo(ax2, ay2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    function drawBeams() {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 0; i < lastTrace.segments.length; i++) {
        const seg = lastTrace.segments[i];
        const col = FC.COLORS[seg.color] || FC.COLORS.amber;

        // Outer glow
        ctx.strokeStyle = col.glow;
        ctx.lineWidth = 10;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // Mid beam
        ctx.strokeStyle = col.hex;
        ctx.lineWidth = 4.5;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // Hot core
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.92;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawEmitters() {
      for (let i = 0; i < state.emitters.length; i++) {
        const em = state.emitters[i];
        const col = FC.COLORS[em.color] || FC.COLORS.amber;
        const rad = (em.angle * Math.PI) / 180;
        ctx.save();
        ctx.translate(em.x, em.y);
        ctx.rotate(rad);

        // Housing
        ctx.fillStyle = '#193145';
        ctx.strokeStyle = '#d4a654';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, em.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Nozzle
        ctx.fillStyle = '#d4a654';
        ctx.fillRect(em.radius - 6, -7, 10, 14);

        // Glowing lens
        ctx.fillStyle = col.hex;
        ctx.shadowColor = col.hex;
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(0, 0, em.radius * 0.48, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    function drawReceivers() {
      for (let i = 0; i < state.receivers.length; i++) {
        const rec = state.receivers[i];
        const col = FC.COLORS[rec.color] || FC.COLORS.amber;
        ctx.save();
        ctx.translate(rec.x, rec.y);

        // Outer ring
        ctx.strokeStyle = rec.lit ? col.hex : 'rgba(142, 165, 184, 0.5)';
        ctx.lineWidth = rec.isRelay ? 3 : 4;
        if (rec.isRelay) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, rec.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Charge glow
        if (rec.charge > 0.02) {
          ctx.fillStyle = col.hex;
          ctx.shadowColor = col.hex;
          ctx.shadowBlur = 24 * rec.charge;
          ctx.globalAlpha = 0.25 + 0.75 * rec.charge;
          ctx.beginPath();
          ctx.arc(0, 0, rec.radius * (0.35 + 0.35 * rec.charge), 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = col.hex;
          ctx.globalAlpha = 0.22;
          ctx.beginPath();
          ctx.arc(0, 0, rec.radius * 0.42, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    function drawCapstans() {
      for (let i = 0; i < state.capstans.length; i++) {
        const c = state.capstans[i];
        const isSel = c.id === state.selectedId;
        const isHover = c.id === state.hoveredId;

        ctx.save();
        ctx.translate(c.x, c.y);

        // Outer selection halo
        if (isSel || isHover) {
          ctx.strokeStyle = isSel ? 'rgba(240, 207, 133, 0.65)' : 'rgba(240, 207, 133, 0.32)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, c.wheelRadius + 9, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Brass capstan wheel spokes
        ctx.save();
        ctx.rotate((c.angle * Math.PI) / 180);
        ctx.strokeStyle = isSel ? '#f0cf85' : '#9c7838';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, c.wheelRadius, 0, Math.PI * 2);
        ctx.stroke();

        // 8 capstan pegs
        for (let p = 0; p < 8; p++) {
          const pa = (p * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(pa) * (c.wheelRadius - 6), Math.sin(pa) * (c.wheelRadius - 6));
          ctx.lineTo(Math.cos(pa) * (c.wheelRadius + 6), Math.sin(pa) * (c.wheelRadius + 6));
          ctx.stroke();
        }

        // Ratchet teeth ring
        const teeth = 24;
        for (let tIdx = 0; tIdx < teeth; tIdx++) {
          const ta = (tIdx * Math.PI * 2) / teeth;
          const tr = c.wheelRadius - 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ta) * tr, Math.sin(ta) * tr);
          ctx.lineTo(Math.cos(ta + 0.08) * (tr - 4), Math.sin(ta + 0.08) * (tr - 4));
          ctx.strokeStyle = isSel ? 'rgba(240, 207, 133, 0.72)' : 'rgba(156, 120, 56, 0.55)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        // Mirror or Prism core
        if (c.kind === 'prism') {
          ctx.fillStyle = 'rgba(215, 240, 255, 0.22)';
          ctx.strokeStyle = '#d7f0ff';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(26, 0);
          ctx.lineTo(-18, -22);
          ctx.lineTo(-18, 22);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          // Fresnel mirror bar
          ctx.strokeStyle = '#0d2233';
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-c.halfLen, 0);
          ctx.lineTo(c.halfLen, 0);
          ctx.stroke();

          ctx.strokeStyle = '#d8f4ff';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(-c.halfLen, 0);
          ctx.lineTo(c.halfLen, 0);
          ctx.stroke();

          // Brass end caps
          ctx.fillStyle = '#d4a654';
          ctx.beginPath();
          ctx.arc(-c.halfLen, 0, 5, 0, Math.PI * 2);
          ctx.arc(c.halfLen, 0, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Fixed brass ratchet pawl at top of wheel (kicks slightly during rotation)
        const stepPhase = Math.abs(c.angle % (c.stepDeg || 15)) / (c.stepDeg || 15);
        const pawlKick = Math.sin(stepPhase * Math.PI) * 0.24;
        ctx.save();
        ctx.translate(0, -c.wheelRadius - 10);
        ctx.rotate(-pawlKick);
        ctx.fillStyle = '#d4a654';
        ctx.strokeStyle = '#3b280e';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-6, -3);
        ctx.lineTo(6, -3);
        ctx.lineTo(0, 9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Center hub
        ctx.fillStyle = c.links.length > 0 ? '#d4a654' : '#1b354a';
        ctx.strokeStyle = '#f0cf85';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.restore();
      }
    }

    function drawParticles() {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const col = FC.COLORS[p.color] || FC.COLORS.amber;
        const a = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = a * 0.85;
        ctx.fillStyle = col.hex;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.5 + a * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawSeaFog() {
      const lvlCfg = FC.LEVELS[state.levelIndex];
      const density = (lvlCfg && typeof lvlCfg.fogDensity === 'number')
        ? lvlCfg.fogDensity
        : Math.min(0.68, state.levelIndex * 0.16);
      if (density <= 0.005) return;
      const t = performance.now() * 0.001;

      // Moving translucent sea fog bands drifting over the harbor and targets
      ctx.save();
      const bandCount = 3 + state.levelIndex;
      for (let i = 0; i < bandCount; i++) {
        const y = 70 + ((i * 115) % (H - 120));
        const speed = 16 + (i % 3) * 9;
        const w = 360 + (i % 2) * 140;
        const x = ((t * speed + i * 270) % (W + w)) - w;
        const bandAlpha = density * (0.34 + 0.16 * Math.sin(t * 0.55 + i * 1.7));

        const grad = ctx.createRadialGradient(x + w * 0.5, y, 20, x + w * 0.5, y, w * 0.52);
        grad.addColorStop(0, 'rgba(182, 208, 224, ' + bandAlpha.toFixed(3) + ')');
        grad.addColorStop(0.6, 'rgba(130, 162, 184, ' + (bandAlpha * 0.55).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(110, 145, 170, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y - 95, w, 190);
      }
      ctx.restore();

      // Volumetric rotating lighthouse beacon ray cutting through the sea fog
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(58, 68);
      ctx.rotate(t * 0.38);
      const rayGrad = ctx.createRadialGradient(0, 0, 12, 0, 0, 680);
      rayGrad.addColorStop(0, 'rgba(255, 228, 155, ' + (0.22 + density * 0.2).toFixed(3) + ')');
      rayGrad.addColorStop(0.55, 'rgba(255, 205, 115, ' + (0.08 + density * 0.08).toFixed(3) + ')');
      rayGrad.addColorStop(1, 'rgba(255, 195, 100, 0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 680, -0.14, 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Fog deadline badge drawn inside the canvas when active
      if (typeof state.fogTimer === 'number') {
        const secs = Math.ceil(state.fogTimer);
        const urgent = secs <= 15;
        ctx.save();
        ctx.fillStyle = 'rgba(7, 19, 30, 0.82)';
        ctx.strokeStyle = urgent ? '#ff6b7a' : 'rgba(212, 166, 84, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(W / 2 - 92, 14, 184, 30, 15);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = urgent ? '#ff6b7a' : '#f0cf85';
        ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FOG DEADLINE: ' + secs + 's', W / 2, 29);
        ctx.restore();
      }
    }

    function render() {
      ctx.clearRect(0, 0, view.width, view.height);
      ctx.save();
      ctx.translate(view.offsetX, view.offsetY);
      ctx.scale(view.scale, view.scale);

      drawBackground();
      drawLinks();
      drawWallsAndShutters();
      drawBeams();
      drawEmitters();
      drawReceivers();
      drawCapstans();
      drawParticles();
      drawSeaFog();

      ctx.restore();
    }

    function loop(ts) {
      if (!lastTime) lastTime = ts;
      const dt = Math.min((ts - lastTime) / 1000, 0.05);
      lastTime = ts;

      update(dt);
      render();
      rafId = requestAnimationFrame(loop);
    }

    function start() {
      resize();
      window.addEventListener('resize', resize);
      loadLevel(0);
      rafId = requestAnimationFrame(loop);
    }

    return {
      state,
      setUI: (u) => { ui = u; },
      screenToWorld,
      getCapstanById,
      loadLevel,
      resetLevel,
      nextLevel,
      prevLevel,
      pause,
      resume,
      togglePause,
      saveProgress,
      resetProgress: () => {
        state.unlockedLevel = 0;
        state.bestStars = {};
        saveProgress();
        loadLevel(0);
      },
      pushUndo,
      undo,
      applyRotation,
      registerMove,
      setSelected,
      setHovered,
      start
    };
  }

  FC.createEngine = createEngine;
})(window);
