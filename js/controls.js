(function (global) {
  'use strict';

  const FC = (global.FC = global.FC || {});

  function createControls(canvas, engine) {
    let dragging = null;
    let dragMoved = false;

    function getPointerWorld(evt) {
      const rect = canvas.getBoundingClientRect();
      const px = evt.clientX - rect.left;
      const py = evt.clientY - rect.top;
      return engine.screenToWorld(px, py);
    }

    function findCapstanAt(wx, wy) {
      const caps = engine.state.capstans;
      let best = null;
      let bestDist = Infinity;
      for (let i = 0; i < caps.length; i++) {
        const c = caps[i];
        const d = Math.hypot(wx - c.x, wy - c.y);
        if (d <= c.wheelRadius + 14 && d < bestDist) {
          best = c;
          bestDist = d;
        }
      }
      return best;
    }

    function onPointerDown(evt) {
      if (engine.state.won) return;
      const p = getPointerWorld(evt);
      const cap = findCapstanAt(p.x, p.y);
      if (!cap || cap.locked) {
        engine.setSelected(null);
        return;
      }

      engine.setSelected(cap.id);
      dragging = {
        capId: cap.id,
        startAngle: Math.atan2(p.y - cap.y, p.x - cap.x) * (180 / Math.PI),
        lastStepDelta: 0,
        stepDeg: cap.stepDeg || 15,
        snapshotTaken: false
      };
      dragMoved = false;
      canvas.classList.add('dragging');
      canvas.setPointerCapture(evt.pointerId);
    }

    function onPointerMove(evt) {
      const p = getPointerWorld(evt);
      if (!dragging) {
        const hover = findCapstanAt(p.x, p.y);
        engine.setHovered(hover ? hover.id : null);
        return;
      }

      const cap = engine.getCapstanById(dragging.capId);
      if (!cap) return;

      const curAngle = Math.atan2(p.y - cap.y, p.x - cap.x) * (180 / Math.PI);
      let rawDelta = curAngle - dragging.startAngle;
      while (rawDelta > 180) rawDelta -= 360;
      while (rawDelta < -180) rawDelta += 360;

      const snapped = Math.round(rawDelta / dragging.stepDeg) * dragging.stepDeg;
      const diff = snapped - dragging.lastStepDelta;
      if (diff !== 0) {
        if (!dragging.snapshotTaken) {
          engine.pushUndo();
          dragging.snapshotTaken = true;
        }
        engine.applyRotation(cap.id, diff, false);
        dragging.lastStepDelta = snapped;
        dragMoved = true;
      }
    }

    function onPointerUp(evt) {
      if (!dragging) return;
      const capId = dragging.capId;
      const stepDeg = dragging.stepDeg;
      const snapshotTaken = dragging.snapshotTaken;
      dragging = null;
      canvas.classList.remove('dragging');
      try {
        canvas.releasePointerCapture(evt.pointerId);
      } catch (_) {}

      if (dragMoved && snapshotTaken) {
        engine.registerMove();
      } else {
        // Simple click rotates one step clockwise
        engine.pushUndo();
        engine.applyRotation(capId, stepDeg, true);
      }
    }

    function onWheel(evt) {
      evt.preventDefault();
      if (engine.state.won) return;
      const p = getPointerWorld(evt);
      const cap = findCapstanAt(p.x, p.y) || engine.getCapstanById(engine.state.selectedId);
      if (!cap || cap.locked) return;
      engine.setSelected(cap.id);
      const dir = evt.deltaY > 0 ? 1 : -1;
      engine.pushUndo();
      engine.applyRotation(cap.id, dir * (cap.stepDeg || 15), true);
    }

    function onKeyDown(evt) {
      if (evt.target && (evt.target.tagName === 'INPUT' || evt.target.tagName === 'TEXTAREA')) return;
      const key = evt.key.toLowerCase();

      if (key === 'r') {
        engine.resetLevel();
        return;
      }
      if (key === 'z') {
        engine.undo();
        return;
      }
      if (key === 'n') {
        engine.nextLevel();
        return;
      }
      if (key === 'p') {
        engine.prevLevel();
        return;
      }
      if (engine.state.won) return;

      const selected = engine.getCapstanById(engine.state.selectedId) || engine.state.capstans[0];
      if (!selected) return;

      if (key === 'arrowleft' || key === 'q') {
        engine.setSelected(selected.id);
        engine.pushUndo();
        engine.applyRotation(selected.id, -(selected.stepDeg || 15), true);
      } else if (key === 'arrowright' || key === 'e') {
        engine.setSelected(selected.id);
        engine.pushUndo();
        engine.applyRotation(selected.id, selected.stepDeg || 15, true);
      }
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);

    return {
      destroy() {
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
        canvas.removeEventListener('wheel', onWheel);
        window.removeEventListener('keydown', onKeyDown);
      }
    };
  }

  FC.createControls = createControls;
})(window);
