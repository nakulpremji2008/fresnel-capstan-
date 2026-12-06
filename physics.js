/**
 * Core GameObject base class, 2D collision detection framework, and delta-time
 * physics simulation for G1167: Fresnel Capstan.
 */

/**
 * Reusable base class for all world-space game entities.
 */
export class GameObject {
  /**
   * @param {object} [config]
   * @param {string} [config.id]
   * @param {number} [config.x=0]
   * @param {number} [config.y=0]
   * @param {number} [config.vx=0]
   * @param {number} [config.vy=0]
   * @param {number} [config.angle=0]
   * @param {number} [config.angularVelocity=0]
   * @param {number} [config.radius=16]
   * @param {string} [config.kind='entity']
   */
  constructor({
    id = '',
    x = 0,
    y = 0,
    vx = 0,
    vy = 0,
    angle = 0,
    angularVelocity = 0,
    radius = 16,
    kind = 'entity'
  } = {}) {
    this.id = id;
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.angle = angle;
    this.angularVelocity = angularVelocity;
    this.radius = radius;
    this.active = true;
    this.colliding = false;
    this.elapsed = 0;
  }

  /**
   * Advance entity state by delta time (seconds).
   * @param {number} dt
   */
  update(dt) {
    this.elapsed += dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle = normalizeAngle(this.angle + this.angularVelocity * dt);
  }

  /**
   * Render entity to the 2D canvas context.
   * @param {CanvasRenderingContext2D} ctx
   */
  render(ctx) {
    void ctx;
  }

  /**
   * Return collision shape descriptor for the collision framework.
   * @returns {{ type: 'circle', x: number, y: number, radius: number } | { type: 'obb', x: number, y: number, halfW: number, halfH: number, angle: number }}
   */
  getCollider() {
    return {
      type: 'circle',
      x: this.x,
      y: this.y,
      radius: this.radius
    };
  }

  /**
   * Hit-test a world-space point against this entity.
   * @param {number} px
   * @param {number} py
   * @returns {boolean}
   */
  containsPoint(px, py) {
    const c = this.getCollider();
    if (c.type === 'obb') {
      return pointInOBB(px, py, c);
    }
    return pointInCircle(px, py, c);
  }
}

/**
 * Reusable environmental obstacle object (coastal rocks, shoals).
 */
export class RockObstacle extends GameObject {
  /**
   * @param {object} config
   */
  constructor({ id = '', x = 0, y = 0, radius = 24, seed = 1 } = {}) {
    super({ id: id || `rock-${seed}`, x, y, radius, kind: 'rock' });
    this.seed = seed;
  }
}

/**
 * Reusable seabed anchor buoy object.
 */
export class AnchorBuoy extends GameObject {
  /**
   * @param {object} config
   */
  constructor({ id = '', x = 0, y = 0, radius = 13 } = {}) {
    super({ id, x, y, radius, kind: 'buoy' });
  }
}

/**
 * Normalize an angle to [-PI, PI].
 * @param {number} angle
 * @returns {number}
 */
export function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Check if a point lies inside a circle.
 * @param {number} px
 * @param {number} py
 * @param {{ x: number, y: number, radius: number }} circle
 * @returns {boolean}
 */
export function pointInCircle(px, py, circle) {
  const dx = px - circle.x;
  const dy = py - circle.y;
  return dx * dx + dy * dy <= circle.radius * circle.radius;
}

/**
 * Check if a point lies inside an oriented bounding box (OBB).
 * @param {number} px
 * @param {number} py
 * @param {{ x: number, y: number, halfW: number, halfH: number, angle: number }} obb
 * @returns {boolean}
 */
export function pointInOBB(px, py, obb) {
  const dx = px - obb.x;
  const dy = py - obb.y;
  const cos = Math.cos(-obb.angle);
  const sin = Math.sin(-obb.angle);
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;
  return Math.abs(localX) <= obb.halfW && Math.abs(localY) <= obb.halfH;
}

/**
 * Ray-casting point-in-polygon check.
 * @param {number} px
 * @param {number} py
 * @param {Array<{ x: number, y: number }>} polygon
 * @returns {boolean}
 */
export function pointInPolygon(px, py, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersects =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Circle vs Circle collision test with contact normal and penetration depth.
 * @param {{ x: number, y: number, radius: number }} a
 * @param {{ x: number, y: number, radius: number }} b
 * @returns {{ hit: boolean, nx: number, ny: number, penetration: number, point: { x: number, y: number } } | null}
 */
export function circleVsCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = a.radius + b.radius;
  const distSq = dx * dx + dy * dy;

  if (distSq >= minDist * minDist) return null;

  const dist = Math.sqrt(distSq) || 0.0001;
  const nx = dx / dist;
  const ny = dy / dist;
  const penetration = minDist - dist;

  return {
    hit: true,
    nx,
    ny,
    penetration,
    point: {
      x: a.x + nx * a.radius,
      y: a.y + ny * a.radius
    }
  };
}

/**
 * Oriented Bounding Box (OBB) vs Circle collision test.
 * @param {{ x: number, y: number, halfW: number, halfH: number, angle: number }} obb
 * @param {{ x: number, y: number, radius: number }} circle
 * @returns {{ hit: boolean, nx: number, ny: number, penetration: number, point: { x: number, y: number } } | null}
 */
export function obbVsCircle(obb, circle) {
  const dx = circle.x - obb.x;
  const dy = circle.y - obb.y;
  const cos = Math.cos(-obb.angle);
  const sin = Math.sin(-obb.angle);

  // Transform circle center into OBB local space
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;

  const clampedX = Math.max(-obb.halfW, Math.min(obb.halfW, localX));
  const clampedY = Math.max(-obb.halfH, Math.min(obb.halfH, localY));

  const diffX = localX - clampedX;
  const diffY = localY - clampedY;
  const distSq = diffX * diffX + diffY * diffY;

  if (distSq > circle.radius * circle.radius) return null;

  const dist = Math.sqrt(distSq);
  let localNx = 0;
  let localNy = 0;
  let penetration = 0;

  if (dist > 0.0001) {
    localNx = diffX / dist;
    localNy = diffY / dist;
    penetration = circle.radius - dist;
  } else {
    // Circle center is inside OBB: push out along nearest face
    const penX = obb.halfW - Math.abs(localX);
    const penY = obb.halfH - Math.abs(localY);
    if (penX < penY) {
      localNx = localX >= 0 ? 1 : -1;
      penetration = penX + circle.radius;
    } else {
      localNy = localY >= 0 ? 1 : -1;
      penetration = penY + circle.radius;
    }
  }

  // Rotate normal & contact point back to world space
  const wCos = Math.cos(obb.angle);
  const wSin = Math.sin(obb.angle);
  return {
    hit: true,
    nx: localNx * wCos - localNy * wSin,
    ny: localNx * wSin + localNy * wCos,
    penetration,
    point: {
      x: obb.x + (clampedX * wCos - clampedY * wSin),
      y: obb.y + (clampedX * wSin + clampedY * wCos)
    }
  };
}

/**
 * Closest point on segment AB to point P.
 * @param {number} px
 * @param {number} py
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 * @returns {{ x: number, y: number }}
 */
function closestPointOnSegment(px, py, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby) / lenSq));
  return { x: a.x + abx * t, y: a.y + aby * t };
}

/**
 * Circle vs Polygon collision test (checks interior and boundary edges).
 * @param {{ x: number, y: number, radius: number }} circle
 * @param {Array<{ x: number, y: number }>} polygon
 * @returns {{ hit: boolean, nx: number, ny: number, penetration: number, point: { x: number, y: number } } | null}
 */
export function circleVsPolygon(circle, polygon) {
  if (!polygon || polygon.length < 3) return null;

  let closest = null;
  let minDistSq = Infinity;

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const pt = closestPointOnSegment(circle.x, circle.y, a, b);
    const dx = circle.x - pt.x;
    const dy = circle.y - pt.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < minDistSq) {
      minDistSq = dSq;
      closest = pt;
    }
  }

  const inside = pointInPolygon(circle.x, circle.y, polygon);
  const dist = Math.sqrt(minDistSq) || 0.0001;

  if (!inside && dist > circle.radius) return null;

  let nx = (circle.x - closest.x) / dist;
  let ny = (circle.y - closest.y) / dist;
  if (inside) {
    nx = -nx;
    ny = -ny;
  }

  return {
    hit: true,
    nx,
    ny,
    penetration: inside ? circle.radius + dist : circle.radius - dist,
    point: closest
  };
}

/**
 * Check if an AABB (e.g. harbor berth zone) contains a point/entity center.
 * @param {{ x: number, y: number }} point
 * @param {{ x: number, y: number, width: number, height: number }} rect
 * @returns {boolean}
 */
export function pointInRect(point, rect) {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

export class PhysicsWorld {
  constructor() {
    this.linearDamping = 2.4;
    this.angularDamping = 3.2;
    this.lastCollisions = [];
  }

  /**
   * Advance physics kinematics and run collision detection for the active level.
   * @param {number} dt
   * @param {object} state
   * @param {object} state.level
   * @param {Array<GameObject>} state.capstans
   * @param {Array<GameObject>} state.barges
   * @param {Array<RockObstacle>} [state.rocks]
   * @param {Array<AnchorBuoy>} [state.buoys]
   * @returns {Array<object>} Detected collision events
   */
  step(dt, state) {
    if (!state || !state.level || dt <= 0) return [];

    const { level, capstans = [], barges = [], rocks = [], buoys = [] } = state;

    // 1. Apply delta-time water damping to dynamic barges
    const linearDecay = Math.exp(-this.linearDamping * dt);
    const angularDecay = Math.exp(-this.angularDamping * dt);

    for (const barge of barges) {
      barge.vx *= linearDecay;
      barge.vy *= linearDecay;
      barge.angularVelocity *= angularDecay;
      barge.colliding = false;
      barge.update(dt);
    }

    for (const capstan of capstans) {
      capstan.colliding = false;
      capstan.update(dt);
    }

    for (const buoy of buoys) {
      buoy.update(dt);
    }

    // 2. Run collision detection framework
    this.lastCollisions = this.detectCollisions({ level, capstans, barges, rocks, buoys });
    return this.lastCollisions;
  }

  /**
   * Detect collisions between barges, capstans, coastal rocks, landmasses, and berth zones.
   * @param {object} state
   * @returns {Array<object>}
   */
  detectCollisions({ level, capstans = [], barges = [], rocks = [], buoys = [] }) {
    const events = [];

    for (let i = 0; i < barges.length; i++) {
      const barge = barges[i];
      const bargeOBB = barge.getCollider();

      // Barge vs Capstans
      for (const capstan of capstans) {
        const hit = obbVsCircle(bargeOBB, capstan.getCollider());
        if (hit) {
          barge.colliding = true;
          capstan.colliding = true;
          events.push({ type: 'barge-capstan', a: barge, b: capstan, ...hit });
        }
      }

      // Barge vs Coastal Rocks
      for (const rock of rocks) {
        const hit = obbVsCircle(bargeOBB, rock.getCollider());
        if (hit) {
          barge.colliding = true;
          events.push({ type: 'barge-rock', a: barge, b: rock, ...hit });
        }
      }

      // Barge vs Anchor Buoys
      for (const buoy of buoys) {
        const hit = obbVsCircle(bargeOBB, buoy.getCollider());
        if (hit) {
          events.push({ type: 'barge-buoy', a: barge, b: buoy, ...hit });
        }
      }

      // Barge vs Landmasses (headland, breakwater, harbor shore)
      const hullCircle = { x: barge.x, y: barge.y, radius: Math.min(barge.width, barge.length) * 0.45 };
      const polygons = level.landmasses ? Object.entries(level.landmasses) : [];
      for (const [landName, poly] of polygons) {
        const hit = circleVsPolygon(hullCircle, poly);
        if (hit) {
          barge.colliding = true;
          events.push({ type: 'barge-land', a: barge, landName, ...hit });
        }
      }

      // Barge vs Barge
      for (let j = i + 1; j < barges.length; j++) {
        const other = barges[j];
        const hit = circleVsCircle(
          { x: barge.x, y: barge.y, radius: barge.width * 0.65 },
          { x: other.x, y: other.y, radius: other.width * 0.65 }
        );
        if (hit) {
          barge.colliding = true;
          other.colliding = true;
          events.push({ type: 'barge-barge', a: barge, b: other, ...hit });
        }
      }

      // Berth arrival detection
      if (level.harbor?.berthZone && pointInRect(barge, level.harbor.berthZone)) {
        events.push({ type: 'barge-in-berth', a: barge, berth: level.harbor.berthZone });
      }
    }

    return events;
  }
}
