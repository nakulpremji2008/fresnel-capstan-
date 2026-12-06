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
 * Dynamic drifting floating hazard (timber raft, loose storm buoy, wreck debris)
 * that bobs and patrols through channels with ocean swells and changing storm winds.
 */
export class FloatingObstacle extends GameObject {
  /**
   * @param {object} config
   */
  constructor({
    id = '',
    subtype = 'debris-hulk',
    label = '',
    x = 0,
    y = 0,
    radius = 20,
    patrolAmpX = 28,
    patrolAmpY = 30,
    patrolFreq = 0.55,
    phase = 0
  } = {}) {
    super({ id, x, y, radius, kind: 'floating' });
    this.subtype = subtype;
    this.label = label;
    this.anchorX = x;
    this.anchorY = y;
    this.patrolAmpX = patrolAmpX;
    this.patrolAmpY = patrolAmpY;
    this.patrolFreq = patrolFreq;
    this.phase = phase;
    this.bumpVx = 0;
    this.bumpVy = 0;
  }

  /**
   * Advance drifting wave-patrol motion while keeping the hazard inside open harbor water.
   * @param {number} dt
   * @param {Array<object>} [currents]
   * @param {{ vx?: number, vy?: number }} [wind]
   * @param {number} [elapsed=0]
   * @param {object | null} [level]
   */
  stepFloating(dt, currents = [], wind = null, elapsed = 0, level = null) {
    this.colliding = false;
    const flow = sampleOceanCurrentAt(this.x, this.y, currents, elapsed);
    const waveX = Math.sin(elapsed * this.patrolFreq + this.phase) * this.patrolAmpX;
    const waveY = Math.cos(elapsed * this.patrolFreq * 0.83 + this.phase) * this.patrolAmpY;
    const targetX = this.anchorX + waveX + (wind?.vx ?? 0) * 0.35 + flow.vx * 0.25;
    const targetY = this.anchorY + waveY + (wind?.vy ?? 0) * 0.35 + flow.vy * 0.25;

    const spring = 2.1;
    const nextVx = (targetX - this.x) * spring + this.bumpVx;
    const nextVy = (targetY - this.y) * spring + this.bumpVy;
    this.bumpVx *= Math.exp(-3.2 * dt);
    this.bumpVy *= Math.exp(-3.2 * dt);

    const worldW = level?.worldSize?.width ?? 1200;
    const worldH = level?.worldSize?.height ?? 720;
    const margin = this.radius + 14;
    this.vx = nextVx;
    this.vy = nextVy;
    this.x = Math.max(margin, Math.min(worldW - margin, this.x + nextVx * dt));
    this.y = Math.max(margin, Math.min(worldH - margin, this.y + nextVy * dt));
    this.angularVelocity = 0.28 * Math.sin(elapsed * 1.1 + this.phase);
    this.update(dt);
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

/**
 * Check if two line segments AB and CD intersect.
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 * @param {{ x: number, y: number }} c
 * @param {{ x: number, y: number }} d
 * @returns {boolean}
 */
export function segmentsIntersect(a, b, c, d) {
  const ccw = (p1, p2, p3) => (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

/**
 * Check if segment AB crosses any edge of a polygon.
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 * @param {Array<{ x: number, y: number }>} polygon
 * @returns {boolean}
 */
export function segmentIntersectsPolygon(a, b, polygon) {
  if (!polygon || polygon.length < 3) return false;
  for (let i = 0; i < polygon.length; i++) {
    const p1 = polygon[i];
    const p2 = polygon[(i + 1) % polygon.length];
    if (segmentsIntersect(a, b, p1, p2)) return true;
  }
  return false;
}

/**
 * Dynamic multi-segment anchor chain with Verlet relaxation, slack/taut states,
 * chain length limits, and pulling-force computation.
 */
export class AnchorChain {
  /**
   * @param {object} config
   * @param {Map<string, GameObject>} [entityMap]
   */
  constructor(config, entityMap = null) {
    this.id = config.id ?? `chain-${Math.random().toString(36).slice(2, 7)}`;
    this.from = structuredClone(config.from);
    this.to = structuredClone(config.to);
    this.sag = config.sag ?? 18;
    this.segmentCount = Math.max(6, config.segmentCount ?? 12);
    this.minLength = config.minLength ?? 52;
    this.stiffness = config.stiffness ?? 3.6;
    this.elasticSpan = config.elasticSpan ?? 110;

    const p1 = entityMap ? resolveChainEndpoint(this.from, entityMap) : null;
    const p2 = entityMap ? resolveChainEndpoint(this.to, entityMap) : null;
    const initialDist = p1 && p2 ? Math.hypot(p2.x - p1.x, p2.y - p1.y) : 160;

    this.currentLength = initialDist;
    this.restLength =
      typeof config.restLength === 'number' ? config.restLength : initialDist * 1.04;
    this.maxLength = config.maxLength ?? Math.max(580, initialDist * 2.2);

    this.tension = 0;
    this.forceMagnitude = 0;
    this.state = 'slack'; // 'slack' | 'taut' | 'high-tension'
    this.phaseOffset = 0;

    this.nodes = [];
    this.resetSegments(p1 ?? { x: 0, y: 0 }, p2 ?? { x: initialDist, y: 0 });
  }

  /**
   * Initialize or reset segment particle positions evenly between p1 and p2.
   * @param {{ x: number, y: number }} p1
   * @param {{ x: number, y: number }} p2
   */
  resetSegments(p1, p2) {
    this.nodes = [];
    const n = this.segmentCount;
    const slackSag = Math.max(0, this.restLength - Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const belly = Math.min(28, slackSag * 0.45 + this.sag * 0.4);

    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const sagOffset = Math.sin(t * Math.PI) * belly;
      const x = p1.x + (p2.x - p1.x) * t;
      const y = p1.y + (p2.y - p1.y) * t + sagOffset;
      this.nodes.push({ x, y, oldX: x, oldY: y });
    }
  }

  /**
   * Adjust chain rest length and advance visual link scroll offset when capstan rotates.
   * @param {number} deltaLength
   * @param {string} [capstanId]
   */
  adjustLength(deltaLength, capstanId = '') {
    const prev = this.restLength;
    this.restLength = Math.max(this.minLength, Math.min(this.maxLength, prev + deltaLength));
    const applied = this.restLength - prev;
    if (Math.abs(applied) > 1e-5) {
      // Scroll links toward the hauling capstan or out toward the barge
      const sign = this.from?.type === 'capstan' && this.from.id === capstanId ? 1 : -1;
      this.phaseOffset += applied * sign;
    }
  }

  /**
   * Step Verlet segment constraints, calculate tension, and classify slack/taut state.
   * @param {number} dt
   * @param {{ x: number, y: number }} p1
   * @param {{ x: number, y: number }} p2
   */
  stepSegments(dt, p1, p2) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const endpointDist = Math.hypot(dx, dy) || 0.0001;
    this.currentLength = endpointDist;

    const slack = Math.max(0, this.restLength - endpointDist);
    if (endpointDist <= this.restLength) {
      this.tension = 0;
      this.forceMagnitude = 0;
      this.state = 'slack';
    } else {
      const { tension, force } = computeChainTension(
        endpointDist,
        this.restLength,
        this.stiffness,
        this.elasticSpan
      );
      this.tension = tension;
      this.forceMagnitude = force;
      this.state = tension > 0.72 ? 'high-tension' : 'taut';
    }

    if (this.nodes.length !== this.segmentCount + 1) {
      this.resetSegments(p1, p2);
    }

    // High water damping prevents oscillation or unwanted whipping
    const velDamping = Math.exp(-10 * dt);
    const maxStep = 12;
    const sagGravity = this.state === 'slack' ? Math.min(240, slack * 4.2 + this.sag * 2.2) : 0;

    for (let i = 1; i < this.nodes.length - 1; i++) {
      const node = this.nodes[i];
      let vx = (node.x - node.oldX) * velDamping;
      let vy = (node.y - node.oldY) * velDamping + sagGravity * dt * dt;

      const speed = Math.hypot(vx, vy);
      if (speed > maxStep) {
        const s = maxStep / speed;
        vx *= s;
        vy *= s;
      }

      node.oldX = node.x;
      node.oldY = node.y;
      node.x += vx;
      node.y += vy;
    }

    // Pin endpoints and relax segment distance constraints
    const effectiveTotal = Math.max(endpointDist, this.restLength);
    const segLen = Math.max(2, effectiveTotal / this.segmentCount);
    const iterations = 8;

    for (let iter = 0; iter < iterations; iter++) {
      this.nodes[0].x = p1.x;
      this.nodes[0].y = p1.y;
      this.nodes[this.nodes.length - 1].x = p2.x;
      this.nodes[this.nodes.length - 1].y = p2.y;

      for (let i = 0; i < this.nodes.length - 1; i++) {
        const a = this.nodes[i];
        const b = this.nodes[i + 1];
        const sx = b.x - a.x;
        const sy = b.y - a.y;
        const d = Math.hypot(sx, sy) || 0.0001;
        const diff = (d - segLen) / d;

        if (i === 0) {
          b.x -= sx * diff;
          b.y -= sy * diff;
        } else if (i + 1 === this.nodes.length - 1) {
          a.x += sx * diff;
          a.y += sy * diff;
        } else {
          a.x += sx * diff * 0.5;
          a.y += sy * diff * 0.5;
          b.x -= sx * diff * 0.5;
          b.y -= sy * diff * 0.5;
        }
      }
    }

    this.nodes[0].x = p1.x;
    this.nodes[0].y = p1.y;
    this.nodes[this.nodes.length - 1].x = p2.x;
    this.nodes[this.nodes.length - 1].y = p2.y;
  }
}

/**
 * Evaluate instantaneous signed flow speed, intensity, and reversal state
 * for a dynamic ocean current pattern at elapsed simulation time.
 * @param {object} current
 * @param {number} [elapsed=0]
 * @returns {{ signedSpeed: number, absSpeed: number, directionSign: number, intensity: number, reversing: boolean, pattern: string }}
 */
export function evaluateCurrentState(current, elapsed = 0) {
  const baseSpeed = current.speed ?? 45;
  const pattern = current.pattern ?? 'steady';
  const freq = current.frequency ?? 0.65;
  const phase = current.phase ?? 0;

  let factor = 1;
  let reversing = false;
  let lateralShift = 0;

  if (pattern === 'pulsing') {
    factor = 0.82 + 0.34 * Math.sin(elapsed * freq + phase);
  } else if (pattern === 'shifting') {
    factor = 0.8 + 0.25 * Math.sin(elapsed * freq + phase);
    lateralShift = (current.shiftAmp ?? 12) * Math.sin(elapsed * (freq * 0.75) + phase);
  } else if (pattern === 'alternating') {
    const wave = Math.cos(elapsed * freq + phase);
    // Smooth cosine reversal with soft plateau
    factor = Math.sign(wave) * Math.pow(Math.abs(wave), 0.75);
    reversing = Math.abs(wave) < 0.28;
  } else if (pattern === 'surge') {
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * freq + phase);
    factor = 0.45 + 0.95 * Math.pow(pulse, 1.5);
  }

  const signedSpeed = baseSpeed * factor;
  const absSpeed = Math.abs(signedSpeed);
  const directionSign = signedSpeed >= 0 ? 1 : -1;
  const intensity = Math.min(1.4, absSpeed / Math.max(1, Math.abs(baseSpeed)));

  return { signedSpeed, absSpeed, directionSign, lateralShift, intensity, reversing, pattern };
}

/**
 * Sample the 2D ocean current velocity vector at world position (x, y)
 * from level current channels with smooth cross-channel falloff.
 * @param {number} x
 * @param {number} y
 * @param {Array<object>} currents
 * @param {number} [elapsed=0]
 * @returns {{ vx: number, vy: number, strength: number }}
 */
export function sampleOceanCurrentAt(x, y, currents = [], elapsed = 0) {
  let vx = 0;
  let vy = 0;
  let maxStrength = 0;

  for (const current of currents) {
    const pts = current.points;
    if (!pts || pts.length < 2) continue;

    const halfWidth = (current.width ?? 75) * 0.75;
    let bestDistSq = Infinity;
    let bestDirX = 0;
    let bestDirY = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const closest = closestPointOnSegment(x, y, a, b);
      const dx = x - closest.x;
      const dy = y - closest.y;
      const dSq = dx * dx + dy * dy;

      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        const segX = b.x - a.x;
        const segY = b.y - a.y;
        const segLen = Math.hypot(segX, segY) || 1;
        bestDirX = segX / segLen;
        bestDirY = segY / segLen;
      }
    }

    const dist = Math.sqrt(bestDistSq);
    if (dist < halfWidth) {
      const ratio = 1 - dist / halfWidth;
      const falloff = ratio * ratio;
      const evalState = evaluateCurrentState(current, elapsed);
      const flowSpeed = evalState.signedSpeed * falloff;
      const shiftSpeed = evalState.lateralShift * falloff;
      const perpX = -bestDirY;
      const perpY = bestDirX;
      vx += bestDirX * flowSpeed + perpX * shiftSpeed;
      vy += bestDirY * flowSpeed + perpY * shiftSpeed;
      maxStrength = Math.max(maxStrength, falloff * evalState.intensity);
    }
  }

  return { vx, vy, strength: maxStrength };
}

const WIND_COMPASS_8 = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];

/**
 * Evaluate time-varying storm wind vector, compass heading, and squall gusts.
 * @param {object | null | undefined} windConfig
 * @param {number} [elapsed=0]
 * @returns {{ enabled: boolean, angle: number, speed: number, vx: number, vy: number, compass: string, gusting: boolean }}
 */
export function sampleStormWind(windConfig, elapsed = 0) {
  if (!windConfig || !windConfig.enabled) {
    return { enabled: false, angle: 0, speed: 0, vx: 0, vy: 0, compass: 'CALM', gusting: false };
  }

  const baseAngle = windConfig.baseAngle ?? 0.5;
  const turnRate = windConfig.turnRate ?? 0.22;
  const angle = normalizeAngle(baseAngle + elapsed * turnRate + Math.sin(elapsed * 0.43) * 0.42);

  const gustWave =
    Math.sin(elapsed * (windConfig.gustFreq ?? 0.52)) * 0.65 +
    Math.cos(elapsed * 1.15) * 0.35;
  const speed = Math.max(8, (windConfig.baseSpeed ?? 34) + gustWave * (windConfig.gustAmp ?? 16));
  const norm = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const octant = Math.round(norm / (Math.PI / 4)) % 8;

  return {
    enabled: true,
    angle,
    speed,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    compass: WIND_COMPASS_8[octant],
    gusting: gustWave > 0.35
  };
}

export class PhysicsWorld {
  constructor() {
    this.linearDamping = 2.6;
    this.angularDamping = 3.4;
    this.maxChainConnectDistance = 580;
    this.currentCoupling = 1.85;
    this.windCoupling = 0.72;
    this.lastCollisions = [];
    this.windState = {
      enabled: false,
      angle: 0,
      speed: 0,
      vx: 0,
      vy: 0,
      compass: 'CALM',
      gusting: false
    };
    this.sharedCapacityState = {
      enabled: false,
      usedRatio: 0,
      availableRatio: 1,
      capacityScale: 1,
      activeBarges: 0,
      overloaded: false
    };
  }

  /**
   * Construct dynamic AnchorChain instances from level chain configs.
   * @param {Array<object>} chains
   * @param {Map<string, GameObject>} entityMap
   * @returns {Array<AnchorChain>}
   */
  initializeChains(chains = [], entityMap) {
    return chains.map((cfg, idx) =>
      cfg instanceof AnchorChain
        ? cfg
        : new AnchorChain({ id: cfg.id ?? `chain-${idx}`, ...cfg }, entityMap)
    );
  }

  /**
   * Validate a proposed anchor-chain connection between two endpoints.
   * @param {object} fromRef
   * @param {object} toRef
   * @param {Array<AnchorChain>} chains
   * @param {Map<string, GameObject>} entityMap
   * @param {object} level
   * @returns {{ valid: boolean, reason: string, distance: number }}
   */
  validateChainConnection(fromRef, toRef, chains = [], entityMap, level = null) {
    const p1 = resolveChainEndpoint(fromRef, entityMap);
    const p2 = resolveChainEndpoint(toRef, entityMap);

    if (!p1 || !p2) {
      return { valid: false, reason: 'INVALID TARGET', distance: 0 };
    }

    if (fromRef.id && toRef.id && fromRef.id === toRef.id) {
      return { valid: false, reason: 'SAME NODE', distance: 0 };
    }

    if (fromRef.type !== 'capstan' && toRef.type !== 'capstan') {
      return { valid: false, reason: 'NEEDS CAPSTAN', distance: 0 };
    }

    // Prevent duplicate connection between the same two entity IDs
    const duplicate = chains.some((c) => {
      const a = c.from?.id;
      const b = c.to?.id;
      return (
        (a === fromRef.id && b === toRef.id) ||
        (a === toRef.id && b === fromRef.id)
      );
    });
    if (duplicate) {
      return { valid: false, reason: 'ALREADY LINKED', distance: 0 };
    }

    const distance = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (distance < 36) {
      return { valid: false, reason: 'TOO CLOSE', distance };
    }
    if (distance > this.maxChainConnectDistance) {
      return { valid: false, reason: 'TOO FAR', distance };
    }

    if (level?.landmasses) {
      for (const name of ['headland', 'harborShore']) {
        const poly = level.landmasses[name];
        if (poly && segmentIntersectsPolygon(p1, p2, poly)) {
          return { valid: false, reason: 'LAND BLOCKED', distance };
        }
      }
    }

    return { valid: true, reason: 'VALID LINK', distance };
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
    const { level, capstans = [], barges = [], rocks = [], floatingObstacles = [] } = state;
    const worldW = level.worldSize?.width ?? 1200;
    const worldH = level.worldSize?.height ?? 720;
    const margin = radius * 1.4;

    if (x < margin || x > worldW - margin || y < margin || y > worldH - margin) {
      return false;
    }

    const probe = { x, y, radius: radius * 1.38 };

    if (level.landmasses) {
      for (const name of ['headland', 'harborShore']) {
        const poly = level.landmasses[name];
        if (poly && circleVsPolygon(probe, poly)) return false;
      }
    }

    for (const rock of rocks) {
      if (circleVsCircle(probe, rock.getCollider())) return false;
    }

    for (const obs of floatingObstacles) {
      if (circleVsCircle(probe, obs.getCollider())) return false;
    }

    for (const other of capstans) {
      if (other.id === ignoreId) continue;
      if (circleVsCircle(probe, other.getCollider())) return false;
    }

    for (const barge of barges) {
      if (obbVsCircle(barge.getCollider(), probe)) return false;
    }

    return true;
  }

  /**
   * Advance ocean currents, chain segments, pulling forces, barge momentum/drag/friction,
   * and collision detection/resolution.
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
      floatingObstacles = [],
      chains = null,
      entityMap = null,
      elapsed = 0
    } = state;

    for (const capstan of capstans) {
      capstan.colliding = false;
      capstan.currentTension = 0;
      capstan.pullingForce = 0;
      capstan.update(dt);
    }

    for (const barge of barges) {
      barge.colliding = false;
      if (typeof barge.clearForces === 'function') {
        barge.clearForces();
      }
    }

    // 1. Apply dynamic ocean current forces & changing storm wind continuously to barges
    if (Array.isArray(level.currents)) {
      this._applyCurrentForces(barges, level.currents, elapsed);
    }
    this.windState = sampleStormWind(level.wind, elapsed);
    if (this.windState.enabled) {
      this._applyWindForces(barges, this.windState);
    }

    // 2. Step dynamic anchor chains, shared operating capacity & pulling forces
    const activeChains = chains ?? level.chains ?? [];
    if (entityMap && Array.isArray(activeChains)) {
      this._stepChainsAndPullForces(dt, activeChains, entityMap, level.sharedCapacity ?? null);
    }

    // 3. Integrate barge mass, momentum, drag, friction, and ocean resistance
    for (const barge of barges) {
      if (typeof barge.integrate === 'function') {
        barge.integrate(dt);
      }
      barge.update(dt);
    }

    for (const buoy of buoys) {
      buoy.update(dt);
    }

    for (const obs of floatingObstacles) {
      if (typeof obs.stepFloating === 'function') {
        obs.stepFloating(dt, level.currents, this.windState, elapsed, level);
      } else {
        obs.update(dt);
      }
    }

    // 4. Detect & resolve collisions cleanly
    this.lastCollisions = this.detectCollisions({ level, capstans, barges, rocks, buoys, floatingObstacles });
    this._resolveCollisions(this.lastCollisions);
    return this.lastCollisions;
  }

  /**
   * Apply hydrodynamic ocean current forces to barges based on local channel velocity
   * and slight bow/stern current shear for realistic weathervaning.
   * @param {Array<GameObject>} barges
   * @param {Array<object>} currents
   * @param {number} [elapsed=0]
   */
  _applyCurrentForces(barges, currents, elapsed = 0) {
    for (const barge of barges) {
      const centerFlow = sampleOceanCurrentAt(barge.x, barge.y, currents, elapsed);
      const bowPt = typeof barge.getBowPoint === 'function' ? barge.getBowPoint() : null;
      const sternPt = typeof barge.getSternPoint === 'function' ? barge.getSternPoint() : null;
      const bowFlow = bowPt ? sampleOceanCurrentAt(bowPt.x, bowPt.y, currents, elapsed) : centerFlow;
      const sternFlow = sternPt ? sampleOceanCurrentAt(sternPt.x, sternPt.y, currents, elapsed) : centerFlow;

      const avgVx = (centerFlow.vx * 2 + bowFlow.vx + sternFlow.vx) * 0.25;
      const avgVy = (centerFlow.vy * 2 + bowFlow.vy + sternFlow.vy) * 0.25;
      const maxStr = Math.max(centerFlow.strength, bowFlow.strength, sternFlow.strength);

      if (maxStr <= 0.001 && Math.hypot(avgVx, avgVy) < 0.05) continue;

      const relVx = avgVx - barge.vx;
      const relVy = avgVy - barge.vy;
      const mass = barge.mass ?? 1;
      const fx = relVx * this.currentCoupling * mass;
      const fy = relVy * this.currentCoupling * mass;

      if (typeof barge.applyForce === 'function') {
        barge.applyForce(fx, fy, null, 'current');

        // Differential shear torque between bow and stern currents
        if (bowPt && sternPt) {
          const shearFx = (bowFlow.vx - sternFlow.vx) * 0.28 * mass;
          const shearFy = (bowFlow.vy - sternFlow.vy) * 0.28 * mass;
          if (Math.hypot(shearFx, shearFy) > 0.01) {
            barge.applyForce(shearFx, shearFy, bowPt, 'current');
          }
        }
      }
    }
  }

  /**
   * Apply changing storm wind pressure to barges (stronger broadside beam-wind push).
   * @param {Array<GameObject>} barges
   * @param {{ vx: number, vy: number, speed: number, angle: number }} wind
   */
  _applyWindForces(barges, wind) {
    if (!wind || wind.speed <= 0.1) return;
    const wUx = Math.cos(wind.angle);
    const wUy = Math.sin(wind.angle);

    for (const barge of barges) {
      if (typeof barge.applyForce !== 'function') continue;
      const cos = Math.cos(barge.angle);
      const sin = Math.sin(barge.angle);
      const beamExposure = Math.abs(-wUx * sin + wUy * cos);
      const scale = (0.72 + beamExposure * 0.65) * this.windCoupling * (barge.mass ?? 1);
      const relVx = wind.vx - barge.vx * 0.25;
      const relVy = wind.vy - barge.vy * 0.25;
      barge.applyForce(relVx * scale, relVy * scale, null, 'wind');
    }
  }

  /**
   * @param {number} dt
   * @param {Array<AnchorChain>} chains
   * @param {Map<string, GameObject>} entityMap
   * @param {{ maxLoad?: number, minScale?: number } | null} [sharedCapacity=null]
   */
  _stepChainsAndPullForces(dt, chains, entityMap, sharedCapacity = null) {
    const chainSpecs = [];
    const bargeDemands = new Map();

    // Pass 1: Step segments, compute capstan power, and measure per-barge capacity load
    for (const chain of chains) {
      const p1 = resolveChainEndpoint(chain.from, entityMap);
      const p2 = resolveChainEndpoint(chain.to, entityMap);
      if (!p1 || !p2) continue;

      if (typeof chain.stepSegments === 'function') {
        chain.stepSegments(dt, p1, p2);
      } else {
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 0.0001;
        const restLength = typeof chain.restLength === 'number' ? chain.restLength : dist;
        const { tension, force } = computeChainTension(dist, restLength, chain.stiffness ?? 3.6);
        chain.tension = tension;
        chain.forceMagnitude = force;
      }

      const tension = chain.tension ?? 0;
      const force = chain.forceMagnitude ?? 0;

      let capstanPowerSum = 0;
      let capstanCount = 0;
      for (const ref of [chain.from, chain.to]) {
        if (ref?.type === 'capstan') {
          const cap = entityMap.get(ref.id);
          if (cap) {
            const pwr = cap.pullPower ?? 1.0;
            capstanPowerSum += pwr;
            capstanCount++;
            cap.currentTension = Math.max(cap.currentTension, tension);
            cap.pullingForce += force * pwr;
          }
        }
      }
      const capstanPower = capstanCount > 0 ? capstanPowerSum / capstanCount : 1.0;

      if (force > 0.01) {
        for (const ref of [chain.from, chain.to]) {
          if (ref?.type === 'bargeBow' || ref?.type === 'bargeStern') {
            const load = (tension * 52 + 16) * capstanPower;
            bargeDemands.set(ref.id, Math.max(bargeDemands.get(ref.id) ?? 0, load));
          }
        }
      }

      chainSpecs.push({ chain, p1, p2, force, capstanPower });
    }

    // Pass 2: Evaluate shared capstan operating capacity
    let capacityScale = 1.0;
    if (sharedCapacity) {
      const maxLoad = sharedCapacity.maxLoad ?? 100;
      const minScale = sharedCapacity.minScale ?? 0.25;
      const activeBarges = bargeDemands.size;
      let rawLoad = 0;
      for (const val of bargeDemands.values()) rawLoad += val;

      const effectiveDemand = activeBarges >= 2 ? rawLoad * 1.45 : rawLoad * 0.78;
      capacityScale =
        activeBarges >= 2 && effectiveDemand > maxLoad
          ? Math.max(minScale, Math.min(1, maxLoad / effectiveDemand))
          : 1.0;

      this.sharedCapacityState = {
        enabled: true,
        usedRatio: Math.max(0, Math.min(1.5, effectiveDemand / maxLoad)),
        availableRatio: Math.max(0, Math.min(1, 1 - effectiveDemand / maxLoad)),
        capacityScale,
        activeBarges,
        overloaded: activeBarges >= 2 && effectiveDemand > maxLoad
      };
    } else {
      this.sharedCapacityState = {
        enabled: false,
        usedRatio: 0,
        availableRatio: 1,
        capacityScale: 1,
        activeBarges: bargeDemands.size,
        overloaded: false
      };
    }

    // Pass 3: Apply scaled pulling force to barges
    for (const { chain, p1, p2, force, capstanPower } of chainSpecs) {
      if (force <= 0.01) continue;

      const applyToRef = (bargeRef, bargePt, anchorPt) => {
        if (bargeRef?.type !== 'bargeBow' && bargeRef?.type !== 'bargeStern') return;
        const barge = entityMap.get(bargeRef.id);
        if (!barge) return;

        const pullDx = anchorPt.x - bargePt.x;
        const pullDy = anchorPt.y - bargePt.y;
        const pullLen = Math.hypot(pullDx, pullDy) || 0.0001;
        const ux = pullDx / pullLen;
        const uy = pullDy / pullLen;

        // Scale pulling force by barge mass, capstan winch power, and shared capacity
        const pullForce = force * (barge.mass ?? 1) * 1.15 * capstanPower * capacityScale;
        if (typeof barge.applyForce === 'function') {
          barge.applyForce(ux * pullForce, uy * pullForce, bargePt, 'chain');
        } else {
          barge.vx += ux * force * dt;
          barge.vy += uy * force * dt;
        }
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
      } else if (c.type === 'barge-floating') {
        c.a.x -= c.nx * c.penetration * 0.45;
        c.a.y -= c.ny * c.penetration * 0.45;
        c.b.x += c.nx * c.penetration * 0.55;
        c.b.y += c.ny * c.penetration * 0.55;
        const vn = c.a.vx * c.nx + c.a.vy * c.ny;
        if (vn > 0) {
          c.a.vx -= c.nx * vn * 0.92;
          c.a.vy -= c.ny * vn * 0.92;
        }
        c.b.bumpVx = (c.b.bumpVx ?? 0) + c.nx * Math.max(26, vn * 1.1);
        c.b.bumpVy = (c.b.bumpVy ?? 0) + c.ny * Math.max(26, vn * 1.1);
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
  detectCollisions({ level, capstans = [], barges = [], rocks = [], buoys = [], floatingObstacles = [] }) {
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

      for (const obs of floatingObstacles) {
        const hit = obbVsCircle(bargeOBB, obs.getCollider());
        if (hit) {
          barge.colliding = true;
          obs.colliding = true;
          events.push({ type: 'barge-floating', a: barge, b: obs, ...hit });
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

      for (const berth of getAllBerths(level.harbor)) {
        if (pointInRect(barge, berth)) {
          events.push({ type: 'barge-in-berth', a: barge, berth });
        }
      }
    }

    return events;
  }
}

/**
 * Return all berth definitions for a harbor (supports single or dual/multi-berth levels).
 * @param {object} harbor
 * @returns {Array<object>}
 */
export function getAllBerths(harbor) {
  if (!harbor) return [];
  if (Array.isArray(harbor.berths) && harbor.berths.length > 0) {
    return harbor.berths;
  }
  return harbor.berthZone ? [harbor.berthZone] : [];
}

/**
 * Resolve the assigned target dock for a given barge.
 * @param {object} barge
 * @param {object} harbor
 * @returns {object | null}
 */
export function getAssignedBerth(barge, harbor) {
  const berths = getAllBerths(harbor);
  if (berths.length === 0) return null;
  if (barge.targetBerthId) {
    const match = berths.find((b) => b.id === barge.targetBerthId || b.assignedBargeId === barge.id);
    if (match) return match;
  }
  return berths[0];
}

/**
 * Check whether every barge is inside its assigned target dock.
 * @param {Array<object>} barges
 * @param {object} harbor
 * @returns {boolean}
 */
export function areAllBargesDocked(barges, harbor) {
  if (!barges || barges.length === 0) return false;
  return barges.every((barge) => {
    const berth = getAssignedBerth(barge, harbor);
    return berth ? pointInRect(barge, berth) : false;
  });
}

/**
 * Return true if a barge exits the playable ocean sector boundary beyond tolerance.
 * @param {{ x: number, y: number }} barge
 * @param {{ width: number, height: number }} [worldSize]
 * @param {number} [margin=24]
 * @returns {boolean}
 */
export function isBargeOutOfBounds(
  barge,
  worldSize = { width: 1200, height: 720 },
  margin = 24
) {
  if (!barge) return false;
  const w = worldSize?.width ?? 1200;
  const h = worldSize?.height ?? 720;
  return (
    barge.x < -margin ||
    barge.x > w + margin ||
    barge.y < -margin ||
    barge.y > h + margin
  );
}

/**
 * Compute wrapped world-space center of an animated sea-fog band at elapsed time.
 * @param {object} band
 * @param {number} [elapsed=0]
 * @param {{ width: number, height: number }} [worldSize]
 * @returns {{ x: number, y: number }}
 */
export function getFogBandPosition(band, elapsed = 0, worldSize = { width: 1200, height: 720 }) {
  const w = band.width ?? 260;
  const h = band.height ?? 420;
  const spanX = worldSize.width + w * 2;
  const spanY = worldSize.height + h * 2;

  const rawX = (band.x0 ?? 0) + (band.vx ?? 0) * elapsed + w;
  const rawY = (band.y0 ?? 0) + (band.vy ?? 0) * elapsed + h;

  const wrappedX = ((rawX % spanX) + spanX) % spanX - w;
  const wrappedY = ((rawY % spanY) + spanY) % spanY - h;

  const sway = Math.sin(elapsed * (band.waveFreq ?? 0.55) + (band.phase ?? 0)) * (band.waveAmp ?? 14);
  return {
    x: wrappedX,
    y: wrappedY + sway
  };
}

/**
 * Sample total sea-fog density [0..1] at world position (x, y).
 * Returns 0 when fog is disabled (e.g. Level 1).
 * @param {number} x
 * @param {number} y
 * @param {object | null | undefined} fogConfig
 * @param {number} [elapsed=0]
 * @param {{ width: number, height: number }} [worldSize]
 * @returns {number}
 */
export function sampleFogAt(x, y, fogConfig, elapsed = 0, worldSize = { width: 1200, height: 720 }) {
  if (!fogConfig || !fogConfig.enabled || (fogConfig.intensity ?? 0) <= 0) {
    return 0;
  }

  let bandPeak = 0;
  const bands = fogConfig.bands ?? [];

  for (const band of bands) {
    const center = getFogBandPosition(band, elapsed, worldSize);
    const dx = x - center.x;
    const dy = y - center.y;
    const angle = -(band.angle ?? 0);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;

    const halfW = (band.width ?? 240) * 0.5;
    const halfH = (band.height ?? 380) * 0.5;
    const r2 = (lx * lx) / (halfW * halfW) + (ly * ly) / (halfH * halfH);

    if (r2 < 1) {
      const contrib = Math.pow(1 - r2, 1.45) * (band.density ?? 1);
      bandPeak = Math.min(1, bandPeak + contrib * 0.88);
    }
  }

  const total = (fogConfig.ambientHaze ?? 0) + bandPeak * (fogConfig.intensity ?? 0);
  return Math.max(0, Math.min(1, total));
}

/**
 * Compute normalized Fresnel beacon illumination [0..1] at (x, y)
 * from the coastal lighthouse and capstan prism beams.
 * @param {number} x
 * @param {number} y
 * @param {object} lighthouse
 * @param {Array<object>} [capstans]
 * @returns {number}
 */
export function computeBeaconIlluminationAt(x, y, lighthouse, capstans = []) {
  let maxLight = 0;

  if (lighthouse) {
    const dx = x - lighthouse.x;
    const dy = y - lighthouse.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= lighthouse.beamRange) {
      const diff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - lighthouse.beamAngle));
      const cone = lighthouse.beamSpread * 1.25;
      if (diff <= cone) {
        const angularFalloff = 1 - diff / cone;
        const rangeFalloff = 1 - (dist / lighthouse.beamRange) * 0.45;
        maxLight = Math.max(maxLight, angularFalloff * rangeFalloff);
      }
    }
  }

  for (const cap of capstans) {
    const dx = x - cap.x;
    const dy = y - cap.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= (cap.beamRange ?? 300)) {
      const diff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - cap.angle));
      const cone = (cap.beamSpread ?? 0.16) * 1.3;
      if (diff <= cone) {
        const angularFalloff = 1 - diff / cone;
        const rangeFalloff = 1 - (dist / (cap.beamRange ?? 300)) * 0.5;
        maxLight = Math.max(maxLight, angularFalloff * rangeFalloff * 0.85);
      }
    }
  }

  return Math.max(0, Math.min(1, maxLight));
}

/**
 * Evaluate dynamic target visibility at (x, y), combining sea-fog obscuration
 * with temporary penetration by lighthouse and capstan beacon rays.
 * @param {number} x
 * @param {number} y
 * @param {object} level
 * @param {Array<object>} [capstans]
 * @param {number} [elapsed=0]
 * @returns {{ fogDensity: number, beaconLight: number, effectiveFog: number, visibility: number, obscured: boolean }}
 */
export function computeTargetVisibility(x, y, level, capstans = [], elapsed = 0) {
  const fogDensity = sampleFogAt(x, y, level?.fog, elapsed, level?.worldSize);
  const beaconLight = computeBeaconIlluminationAt(x, y, level?.lighthouse, capstans);
  const effectiveFog = Math.max(0, fogDensity * (1 - beaconLight * 0.72));
  const visibility = Math.max(0.14, Math.min(1, 1 - effectiveFog * 1.05));
  const obscured = fogDensity >= 0.28 && visibility < 0.72;

  return { fogDensity, beaconLight, effectiveFog, visibility, obscured };
}
