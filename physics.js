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

/**
 * Resolve world coordinates for a chain endpoint reference.
 * Supports capstan attachment lugs, barge bow/stern cleats, buoys, and fixed points.
 * @param {object} ref
 * @param {Map<string, GameObject>} entityMap
 * @returns {{ x: number, y: number } | null}
 */
export function resolveChainEndpoint(ref, entityMap) {
  if (!ref) return null;
  if (ref.type === 'point') return { x: ref.x, y: ref.y };
  const entity = entityMap.get(ref.id);
  if (!entity) return null;

  if (ref.type === 'capstan') {
    return typeof entity.getAttachmentPoint === 'function'
      ? entity.getAttachmentPoint(ref.slot ?? 0)
      : { x: entity.x, y: entity.y };
  }
  if (ref.type === 'buoy') return { x: entity.x, y: entity.y };
  if (ref.type === 'bargeBow') return entity.getBowPoint();
  if (ref.type === 'bargeStern') return entity.getSternPoint();
  return null;
}

/**
 * Pure chain tension and pulling force calculation.
 * @param {number} currentLength
 * @param {number} restLength
 * @param {number} [stiffness=3.6]
 * @param {number} [elasticSpan=110]
 * @returns {{ extension: number, tension: number, force: number }}
 */
export function computeChainTension(currentLength, restLength, stiffness = 3.6, elasticSpan = 110) {
  const extension = Math.max(0, currentLength - restLength);
  const tension = Math.min(1, extension / Math.max(1, elasticSpan));
  const force = Math.min(260, extension * stiffness);
  return { extension, tension, force };
}

export class PhysicsWorld {
  constructor() {
    this.linearDamping = 2.6;
    this.angularDamping = 3.4;
    this.lastCollisions = [];
  }

  /**
   * Initialize rest lengths and telemetry on level chains.
   * @param {Array<object>} chains
   * @param {Map<string, GameObject>} entityMap
   */
  initializeChains(chains = [], entityMap) {
    for (const chain of chains) {
      const p1 = resolveChainEndpoint(chain.from, entityMap);
      const p2 = resolveChainEndpoint(chain.to, entityMap);
      const dist = p1 && p2 ? Math.hypot(p2.x - p1.x, p2.y - p1.y) : 160;
      if (typeof chain.restLength !== 'number') {
        chain.restLength = dist * 1.03;
      }
      chain.minLength = chain.minLength ?? 52;
      chain.maxLength = chain.maxLength ?? Math.max(480, dist * 2.1);
      chain.stiffness = chain.stiffness ?? 3.6;
      chain.tension = chain.tension ?? 0;
      chain.forceMagnitude = 0;
    }
  }

  /**
   * Validate whether a capstan node can be repositioned to (x, y).
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {object} state
   * @param {string} [ignoreId]
   * @returns {boolean}
   */
  canPlaceCapstan(x, y, radius, state, ignoreId = '') {
    const { level, capstans = [], barges = [], rocks = [] } = state;
    const worldW = level.worldSize?.width ?? 1200;
    const worldH = level.worldSize?.height ?? 720;
    const margin = radius * 1.4;

    if (x < margin || x > worldW - margin || y < margin || y > worldH - margin) {
      return false;
    }

    const probe = { x, y, radius: radius * 1.38 };

    // Avoid overlapping headland or harbor shore
    if (level.landmasses) {
      for (const name of ['headland', 'harborShore']) {
        const poly = level.landmasses[name];
        if (poly && circleVsPolygon(probe, poly)) return false;
      }
    }

    // Avoid overlapping coastal rocks
    for (const rock of rocks) {
      if (circleVsCircle(probe, rock.getCollider())) return false;
    }

    // Avoid overlapping other capstans
    for (const other of capstans) {
      if (other.id === ignoreId) continue;
      if (circleVsCircle(probe, other.getCollider())) return false;
    }

    // Avoid placing directly inside a barge hull
    for (const barge of barges) {
      if (obbVsCircle(barge.getCollider(), probe)) return false;
    }

    return true;
  }

  /**
   * Advance chain tension, pulling forces, kinematics, and collision detection.
   * @param {number} dt
   * @param {object} state
   * @returns {Array<object>} Detected collision events
   */
  step(dt, state) {
    if (!state || !state.level || dt <= 0) return [];

    const {
      level,
      capstans = [],
      barges = [],
      rocks = [],
      buoys = [],
      entityMap = null
    } = state;

    // Reset per-frame capstan force/tension telemetry
    for (const capstan of capstans) {
      capstan.colliding = false;
      capstan.currentTension = 0;
      capstan.pullingForce = 0;
      capstan.update(dt);
    }

    // 1. Compute chain tension & apply pulling forces to attached barges
    if (entityMap && Array.isArray(level.chains)) {
      this._applyChainPullForces(dt, level.chains, entityMap);
    }

    // 2. Apply delta-time water damping and integrate barge kinematics
    const linearDecay = Math.exp(-this.linearDamping * dt);
    const angularDecay = Math.exp(-this.angularDamping * dt);

    for (const barge of barges) {
      barge.vx *= linearDecay;
      barge.vy *= linearDecay;
      barge.angularVelocity *= angularDecay;
      barge.colliding = false;
      barge.update(dt);
    }

    for (const buoy of buoys) {
      buoy.update(dt);
    }

    // 3. Detect & resolve collisions cleanly
    this.lastCollisions = this.detectCollisions({ level, capstans, barges, rocks, buoys });
    this._resolveCollisions(this.lastCollisions);
    return this.lastCollisions;
  }

  /**
   * @param {number} dt
   * @param {Array<object>} chains
   * @param {Map<string, GameObject>} entityMap
   */
  _applyChainPullForces(dt, chains, entityMap) {
    for (const chain of chains) {
      const p1 = resolveChainEndpoint(chain.from, entityMap);
      const p2 = resolveChainEndpoint(chain.to, entityMap);
      if (!p1 || !p2) continue;

      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const restLength = typeof chain.restLength === 'number' ? chain.restLength : dist;

      const { tension, force } = computeChainTension(dist, restLength, chain.stiffness ?? 3.6);
      chain.tension = tension;
      chain.forceMagnitude = force;

      // Update capstan tension/force telemetry
      for (const ref of [chain.from, chain.to]) {
        if (ref?.type === 'capstan') {
          const cap = entityMap.get(ref.id);
          if (cap) {
            cap.currentTension = Math.max(cap.currentTension, tension);
            cap.pullingForce += force;
          }
        }
      }

      if (force <= 0.01) continue;

      // Apply pulling force to any attached barge endpoint
      const applyToRef = (bargeRef, bargePt, anchorPt) => {
        if (bargeRef?.type !== 'bargeBow' && bargeRef?.type !== 'bargeStern') return;
        const barge = entityMap.get(bargeRef.id);
        if (!barge) return;

        const pullDx = anchorPt.x - bargePt.x;
        const pullDy = anchorPt.y - bargePt.y;
        const pullLen = Math.hypot(pullDx, pullDy) || 0.0001;
        const ux = pullDx / pullLen;
        const uy = pullDy / pullLen;

        barge.vx += ux * force * dt;
        barge.vy += uy * force * dt;

        // Yaw torque around barge center
        const rx = bargePt.x - barge.x;
        const ry = bargePt.y - barge.y;
        const torque = (rx * uy - ry * ux) * force * 0.0022;
        barge.angularVelocity += torque * dt;
      };

      applyToRef(chain.from, p1, p2);
      applyToRef(chain.to, p2, p1);
    }
  }

  /**
   * Soft physical separation for colliding barges so hulls do not tunnel through rocks/land/capstans.
   * @param {Array<object>} collisions
   */
  _resolveCollisions(collisions) {
    for (const c of collisions) {
      if (c.type === 'barge-rock' || c.type === 'barge-capstan') {
        c.a.x -= c.nx * c.penetration * 0.7;
        c.a.y -= c.ny * c.penetration * 0.7;
        const vn = c.a.vx * c.nx + c.a.vy * c.ny;
        if (vn > 0) {
          c.a.vx -= c.nx * vn * 1.15;
          c.a.vy -= c.ny * vn * 1.15;
        }
      } else if (c.type === 'barge-land') {
        c.a.x += c.nx * c.penetration * 0.7;
        c.a.y += c.ny * c.penetration * 0.7;
        const vn = c.a.vx * c.nx + c.a.vy * c.ny;
        if (vn < 0) {
          c.a.vx -= c.nx * vn * 1.15;
          c.a.vy -= c.ny * vn * 1.15;
        }
      } else if (c.type === 'barge-barge') {
        c.a.x -= c.nx * c.penetration * 0.45;
        c.a.y -= c.ny * c.penetration * 0.45;
        c.b.x += c.nx * c.penetration * 0.45;
        c.b.y += c.ny * c.penetration * 0.45;
      }
    }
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

      for (const capstan of capstans) {
        const hit = obbVsCircle(bargeOBB, capstan.getCollider());
        if (hit) {
          barge.colliding = true;
          capstan.colliding = true;
          events.push({ type: 'barge-capstan', a: barge, b: capstan, ...hit });
        }
      }

      for (const rock of rocks) {
        const hit = obbVsCircle(bargeOBB, rock.getCollider());
        if (hit) {
          barge.colliding = true;
          events.push({ type: 'barge-rock', a: barge, b: rock, ...hit });
        }
      }

      for (const buoy of buoys) {
        const hit = obbVsCircle(bargeOBB, buoy.getCollider());
        if (hit) {
          events.push({ type: 'barge-buoy', a: barge, b: buoy, ...hit });
        }
      }

      const hullCircle = { x: barge.x, y: barge.y, radius: Math.min(barge.width, barge.length) * 0.45 };
      const polygons = level.landmasses ? Object.entries(level.landmasses) : [];
      for (const [landName, poly] of polygons) {
        const hit = circleVsPolygon(hullCircle, poly);
        if (hit) {
          barge.colliding = true;
          events.push({ type: 'barge-land', a: barge, landName, ...hit });
        }
      }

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

      if (level.harbor?.berthZone && pointInRect(barge, level.harbor.berthZone)) {
        events.push({ type: 'barge-in-berth', a: barge, berth: level.harbor.berthZone });
      }
    }

    return events;
  }
}
