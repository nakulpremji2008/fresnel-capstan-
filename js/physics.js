(function (global) {
  'use strict';

  const FC = (global.FC = global.FC || {});

  const MAX_BOUNCES = 14;
  const RAY_EPS = 0.75;
  const WORLD_W = 1000;
  const WORLD_H = 600;

  function normDeg(angle) {
    let a = angle % 360;
    if (a < 0) a += 360;
    return a;
  }

  function raySegmentHit(ox, oy, dx, dy, x1, y1, x2, y2) {
    const rx = x2 - x1;
    const ry = y2 - y1;
    const denom = dx * ry - dy * rx;
    if (Math.abs(denom) < 1e-8) return null;

    const qx = x1 - ox;
    const qy = y1 - oy;
    const t = (qx * ry - qy * rx) / denom;
    const u = (qx * dy - qy * dx) / denom;

    if (t > RAY_EPS && u >= 0 && u <= 1) {
      return { t, x: ox + dx * t, y: oy + dy * t, u };
    }
    return null;
  }

  function rayCircleHit(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    let disc = b * b - 4 * c;
    if (disc < 0) return null;
    disc = Math.sqrt(disc);
    const t1 = (-b - disc) / 2;
    const t2 = (-b + disc) / 2;
    if (t1 > RAY_EPS) return { t: t1, x: ox + dx * t1, y: oy + dy * t1 };
    if (t2 > RAY_EPS) return { t: t2, x: ox + dx * t2, y: oy + dy * t2 };
    return null;
  }

  function reflect(dx, dy, nx, ny) {
    const dot = dx * nx + dy * ny;
    return {
      x: dx - 2 * dot * nx,
      y: dy - 2 * dot * ny
    };
  }

  function rotateVec(dx, dy, deg) {
    const rad = (deg * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return {
      x: dx * c - dy * s,
      y: dx * s + dy * c
    };
  }

  function colorMatches(beamColor, receiverColor) {
    if (receiverColor === 'any') return true;
    if (beamColor === 'white') return true;
    return beamColor === receiverColor;
  }

  /**
   * Traces all emitters through walls, shutters, capstans (mirrors & prisms),
   * and receivers. Evaluates relay shutters in a quick second pass if triggered.
   */
  function traceOpticalSystem(state) {
    const segments = [];
    const sparkPoints = [];
    const receivers = state.receivers;
    const shutters = state.shutters;

    // Reset receivers and shutters for pass 1
    for (let i = 0; i < receivers.length; i++) receivers[i].lit = false;
    for (let i = 0; i < shutters.length; i++) shutters[i].open = false;

    const runPass = (collectVisuals) => {
      if (collectVisuals) {
        segments.length = 0;
        sparkPoints.length = 0;
      }

      const queue = [];
      for (let i = 0; i < state.emitters.length; i++) {
        const em = state.emitters[i];
        const dir = em.getDirection();
        queue.push({
          ox: em.x + dir.x * (em.radius + 1),
          oy: em.y + dir.y * (em.radius + 1),
          dx: dir.x,
          dy: dir.y,
          color: em.color,
          depth: 0
        });
      }

      let safety = 0;
      while (queue.length > 0 && safety++ < 96) {
        const ray = queue.shift();
        if (ray.depth > MAX_BOUNCES) continue;

        let closest = null;

        // World bounds
        const bounds = [
          { x1: 0, y1: 0, x2: WORLD_W, y2: 0 },
          { x1: WORLD_W, y1: 0, x2: WORLD_W, y2: WORLD_H },
          { x1: WORLD_W, y1: WORLD_H, x2: 0, y2: WORLD_H },
          { x1: 0, y1: WORLD_H, x2: 0, y2: 0 }
        ];
        for (let i = 0; i < bounds.length; i++) {
          const b = bounds[i];
          const hit = raySegmentHit(ray.ox, ray.oy, ray.dx, ray.dy, b.x1, b.y1, b.x2, b.y2);
          if (hit && (!closest || hit.t < closest.t)) {
            closest = { t: hit.t, x: hit.x, y: hit.y, type: 'wall' };
          }
        }

        // Walls
        for (let i = 0; i < state.walls.length; i++) {
          const w = state.walls[i];
          const hit = raySegmentHit(ray.ox, ray.oy, ray.dx, ray.dy, w.x1, w.y1, w.x2, w.y2);
          if (hit && (!closest || hit.t < closest.t)) {
            closest = { t: hit.t, x: hit.x, y: hit.y, type: 'wall' };
          }
        }

        // Closed Shutters
        for (let i = 0; i < shutters.length; i++) {
          const s = shutters[i];
          if (s.open) continue;
          const hit = raySegmentHit(ray.ox, ray.oy, ray.dx, ray.dy, s.x1, s.y1, s.x2, s.y2);
          if (hit && (!closest || hit.t < closest.t)) {
            closest = { t: hit.t, x: hit.x, y: hit.y, type: 'wall' };
          }
        }

        // Capstans (mirrors and prisms)
        for (let i = 0; i < state.capstans.length; i++) {
          const cap = state.capstans[i];
          if (cap.kind === 'prism') {
            const hit = rayCircleHit(ray.ox, ray.oy, ray.dx, ray.dy, cap.x, cap.y, 26);
            if (hit && (!closest || hit.t < closest.t)) {
              closest = { t: hit.t, x: hit.x, y: hit.y, type: 'prism', obj: cap };
            }
          } else {
            const seg = cap.getMirrorSegment();
            const hit = raySegmentHit(ray.ox, ray.oy, ray.dx, ray.dy, seg.x1, seg.y1, seg.x2, seg.y2);
            if (hit && (!closest || hit.t < closest.t)) {
              closest = { t: hit.t, x: hit.x, y: hit.y, type: 'mirror', obj: cap, nx: seg.nx, ny: seg.ny };
            }
          }
        }

        // Receivers
        for (let i = 0; i < receivers.length; i++) {
          const rec = receivers[i];
          const hit = rayCircleHit(ray.ox, ray.oy, ray.dx, ray.dy, rec.x, rec.y, rec.radius);
          if (hit && (!closest || hit.t < closest.t)) {
            closest = { t: hit.t, x: hit.x, y: hit.y, type: 'receiver', obj: rec };
          }
        }

        if (!closest) continue;

        if (collectVisuals) {
          segments.push(new FC.BeamSegment(ray.ox, ray.oy, closest.x, closest.y, ray.color, 1));
        }

        if (closest.type === 'mirror') {
          const r = reflect(ray.dx, ray.dy, closest.nx, closest.ny);
          const outColor = closest.obj.tint || ray.color;
          queue.push({
            ox: closest.x + r.x * 1.2,
            oy: closest.y + r.y * 1.2,
            dx: r.x,
            dy: r.y,
            color: outColor,
            depth: ray.depth + 1
          });
          if (collectVisuals) sparkPoints.push({ x: closest.x, y: closest.y, color: outColor });
        } else if (closest.type === 'prism') {
          const cap = closest.obj;
          const baseRad = (cap.angle * Math.PI) / 180;
          const bx = Math.cos(baseRad);
          const by = Math.sin(baseRad);
          const colors = cap.prismColors;
          for (let c = 0; c < colors.length; c++) {
            const sign = c === 0 ? -1 : 1;
            const d = rotateVec(bx, by, sign * cap.prismSpread);
            queue.push({
              ox: cap.x + d.x * 28,
              oy: cap.y + d.y * 28,
              dx: d.x,
              dy: d.y,
              color: colors[c],
              depth: ray.depth + 1
            });
          }
          if (collectVisuals) sparkPoints.push({ x: cap.x, y: cap.y, color: 'white' });
        } else if (closest.type === 'receiver') {
          const rec = closest.obj;
          if (colorMatches(ray.color, rec.color)) {
            rec.lit = true;
            if (rec.triggersShutter) {
              for (let s = 0; s < shutters.length; s++) {
                if (shutters[s].id === rec.triggersShutter) {
                  shutters[s].open = true;
                }
              }
            }
            if (collectVisuals) sparkPoints.push({ x: rec.x, y: rec.y, color: ray.color });
          }
        }
      }
    };

    // Pass 1 detects relay hits that open shutters
    runPass(false);
    // Pass 2 traces final beams with opened shutters
    runPass(true);

    return { segments, sparkPoints };
  }

  /**
   * Rotates a capstan and propagates gear-ratio rotation to any linked capstans.
   */
  function rotateCapstan(capstans, primaryId, deltaDeg) {
    const byId = Object.create(null);
    for (let i = 0; i < capstans.length; i++) byId[capstans[i].id] = capstans[i];
    const primary = byId[primaryId];
    if (!primary || primary.locked) return false;

    primary.targetAngle = primary.targetAngle + deltaDeg;
    for (let i = 0; i < primary.links.length; i++) {
      const link = primary.links[i];
      const other = byId[link.id];
      if (other && !other.locked) {
        other.targetAngle = other.targetAngle + deltaDeg * (link.ratio || 1);
      }
    }
    return true;
  }

  FC.Physics = {
    WORLD_W,
    WORLD_H,
    normDeg,
    traceOpticalSystem,
    rotateCapstan
  };
})(window);
