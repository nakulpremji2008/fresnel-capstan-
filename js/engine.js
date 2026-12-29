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

    const state = {
      levelIndex: 0,
      moves: 0,
      won: false,
      selectedId: null,
      hoveredId: null,
      emitters: [],
      receivers: [],
      capstans: [],
      walls: [],
      shutters: [],
      undoStack: [],
      bestStars: {}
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
      state.won = false;
      state.undoStack = [];
      state.emitters = lvl.emitters.map((e) => new FC.Emitter(e));
      state.receivers = lvl.receivers.map((r) => new FC.Receiver(r));
      state.capstans = lvl.capstans.map((c) => new FC.Capstan(c));
      state.walls = lvl.walls.map((w) => new FC.Wall(w));
      state.shutters = lvl.shutters.map((s) => new FC.Shutter(s));
      state.selectedId = state.capstans[0] ? state.capstans[0].id : null;
      winTimer = 0;
      particles = [];

      lastTrace = FC.Physics.traceOpticalSystem(state);
      if (ui) {
        ui.hideWin();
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

    function update(dt) {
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
            ui.showWin(state);
          }
        }
      } else {
        winTimer = 0;
      }
    }

    function drawBackground() {
      ctx.save();
      // Chart frame
      ctx.fillStyle = '#081826';
      ctx.fillRect(0, 0, W, H);

      // Subtle nautical grid
      ctx.strokeStyle = 'rgba(130, 175, 205, 0.07)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 50) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y <= H; y += 50) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Faint compass rose in background
      ctx.translate(W / 2, H / 2);
      ctx.strokeStyle = 'rgba(212, 166, 84, 0.08)';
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

      // Brass chart border
      ctx.strokeStyle = 'rgba(212, 166, 84, 0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, W - 2, H - 2);
    }

    function drawLinks() {
      const drawn = Object.create(null);
      ctx.save();
      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(212, 166, 84, 0.35)';
      for (let i = 0; i < state.capstans.length; i++) {
        const a = state.capstans[i];
        for (let j = 0; j < a.links.length; j++) {
          const b = getCapstanById(a.links[j].id);
          if (!b) continue;
          const key = a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id;
          if (drawn[key]) continue;
          drawn[key] = true;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      ctx.restore();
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
