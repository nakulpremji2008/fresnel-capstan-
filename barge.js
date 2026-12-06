import { GameObject, normalizeAngle } from './physics.js';

/**
 * Heavy Cargo Barge entity module for G1167: Fresnel Capstan.
 * Reusable GameObject supporting mass, momentum, hydrodynamic drag,
 * skin friction, anisotropic ocean resistance, chain pulling forces,
 * ocean current forces, and smooth anti-teleportation integration.
 */
export class Barge extends GameObject {
  /**
   * @param {object} config
   */
  constructor({
    id = 'barge',
    name = 'BARGE',
    x = 0,
    y = 0,
    angle = 0,
    length = 118,
    width = 50,
    mass = null,
    dragCoeff = 1.15,
    frictionCoeff = 14,
    oceanResistance = 2.1,
    lateralResistance = 3.8,
    angularDrag = 3.6,
    maxSpeed = 145,
    hullColor = '#254a63',
    trimColor = '#d97706',
    cargoStyle = 'crates'
  } = {}) {
    super({
      id,
      x,
      y,
      angle,
      radius: Math.max(length, width) * 0.5,
      kind: 'barge'
    });

    this.name = name;
    this.length = length;
    this.width = width;
    this.hullColor = hullColor;
    this.trimColor = trimColor;
    this.cargoStyle = cargoStyle;

    // Physical properties scaled naturally by vessel displacement if mass is omitted
    const areaFactor = (length * width) / (118 * 50);
    this.mass = Math.max(0.5, mass ?? (cargoStyle === 'containers' ? 2.4 : 2.0) * areaFactor);
    this.invMass = 1 / this.mass;
    // Rotational moment of inertia for a rectangular hull: (1/12) * m * (L^2 + W^2)
    this.inertia = (this.mass * (length * length + width * width)) / 12;
    this.invInertia = 1 / this.inertia;

    // Hydrodynamic drag, friction, and ocean resistance parameters
    this.dragCoeff = dragCoeff;
    this.frictionCoeff = frictionCoeff;
    this.oceanResistance = oceanResistance;
    this.lateralResistance = lateralResistance;
    this.angularDrag = angularDrag;
    this.maxSpeed = maxSpeed;
    this.maxAngularSpeed = 1.6;

    // Force & torque accumulators (reset every physics step)
    this.fx = 0;
    this.fy = 0;
    this.torque = 0;

    // Telemetry Breakdown (for debugging, HUD, and verification)
    this.chainForceX = 0;
    this.chainForceY = 0;
    this.currentForceX = 0;
    this.currentForceY = 0;
    this.windForceX = 0;
    this.windForceY = 0;
    this.momentumX = 0;
    this.momentumY = 0;
    this.angularMomentum = 0;

    // Visual heave & state flags
    this.phaseOffset = (x * 0.017 + y * 0.023) % (Math.PI * 2);
    this.heaveY = 0;
    this.rollAngle = 0;
    this.hovered = false;
  }

  /**
   * Return oriented bounding box collider matching the barge hull.
   * @returns {{ type: 'obb', x: number, y: number, halfW: number, halfH: number, angle: number }}
   */
  getCollider() {
    return {
      type: 'obb',
      x: this.x,
      y: this.y,
      halfW: this.length * 0.47,
      halfH: this.width * 0.46,
      angle: this.angle
    };
  }

  /**
   * Clear force and torque accumulators at the start of a physics step.
   */
  clearForces() {
    this.fx = 0;
    this.fy = 0;
    this.torque = 0;
    this.chainForceX = 0;
    this.chainForceY = 0;
    this.currentForceX = 0;
    this.currentForceY = 0;
    this.windForceX = 0;
    this.windForceY = 0;
  }

  /**
   * Apply a 2D force vector, optionally at a world-space point (generating yaw torque).
   * @param {number} fx
   * @param {number} fy
   * @param {{ x: number, y: number } | null} [worldPoint=null]
   * @param {'chain'|'current'|'other'} [source='other']
   */
  applyForce(fx, fy, worldPoint = null, source = 'other') {
    this.fx += fx;
    this.fy += fy;

    if (source === 'chain') {
      this.chainForceX += fx;
      this.chainForceY += fy;
    } else if (source === 'current') {
      this.currentForceX += fx;
      this.currentForceY += fy;
    } else if (source === 'wind') {
      this.windForceX += fx;
      this.windForceY += fy;
    }

    if (worldPoint) {
      const rx = worldPoint.x - this.x;
      const ry = worldPoint.y - this.y;
      this.torque += rx * fy - ry * fx;
    }
  }

  /**
   * Apply an instantaneous linear impulse (e.g. collision response).
   * @param {number} ix
   * @param {number} iy
   */
  applyImpulse(ix, iy) {
    this.vx += ix * this.invMass;
    this.vy += iy * this.invMass;
    this._updateMomentum();
  }

  /**
   * Current linear speed in world units/sec.
   * @returns {number}
   */
  getSpeed() {
    return Math.hypot(this.vx, this.vy);
  }

  /**
   * Current linear and angular momentum.
   * @returns {{ px: number, py: number, magnitude: number, angular: number }}
   */
  getMomentum() {
    this._updateMomentum();
    return {
      px: this.momentumX,
      py: this.momentumY,
      magnitude: Math.hypot(this.momentumX, this.momentumY),
      angular: this.angularMomentum
    };
  }

  /**
   * Integrate forces, hydrodynamic drag, skin friction, ocean resistance,
   * momentum, velocity, and position smoothly with anti-teleportation clamping.
   * @param {number} dt
   */
  integrate(dt) {
    if (dt <= 0) return;

    // 1. Apply external forces (chain pull + ocean currents) via F = m*a
    this.vx += this.fx * this.invMass * dt;
    this.vy += this.fy * this.invMass * dt;
    this.angularVelocity += this.torque * this.invInertia * dt;

    // 2. Anisotropic ocean resistance (hull keel resists lateral drift more than forward glide)
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const forwardSpeed = this.vx * cos + this.vy * sin;
    const lateralSpeed = -this.vx * sin + this.vy * cos;

    // Quadratic hydrodynamic drag + linear ocean resistance along hull axes
    const forwardDrag =
      this.oceanResistance * forwardSpeed +
      this.dragCoeff * 0.012 * forwardSpeed * Math.abs(forwardSpeed);
    const lateralDrag =
      this.lateralResistance * lateralSpeed +
      this.dragCoeff * 0.032 * lateralSpeed * Math.abs(lateralSpeed);

    const nextForward = forwardSpeed * Math.exp(-this.oceanResistance * dt) - (forwardDrag - this.oceanResistance * forwardSpeed) * this.invMass * dt;
    const nextLateral = lateralSpeed * Math.exp(-this.lateralResistance * dt) - (lateralDrag - this.lateralResistance * lateralSpeed) * this.invMass * dt;

    this.vx = nextForward * cos - nextLateral * sin;
    this.vy = nextForward * sin + nextLateral * cos;

    // 3. Water skin friction (smooth deceleration to rest when driving forces subside)
    const speed = Math.hypot(this.vx, this.vy);
    const externalForceMag = Math.hypot(this.fx, this.fy);
    if (speed > 0) {
      const frictionDrop = this.frictionCoeff * this.invMass * dt;
      if (speed <= frictionDrop && externalForceMag < this.frictionCoeff * 0.6) {
        this.vx = 0;
        this.vy = 0;
      } else {
        const scale = Math.max(0, speed - frictionDrop * 0.35) / speed;
        this.vx *= scale;
        this.vy *= scale;
      }
    }

    // 4. Angular ocean resistance & damping
    this.angularVelocity *= Math.exp(-this.angularDrag * dt);
    if (Math.abs(this.angularVelocity) < 0.0012 && Math.abs(this.torque) < 5) {
      this.angularVelocity = 0;
    }

    // 5. Anti-teleportation guard: clamp maximum speed & per-step displacement
    const clampedSpeed = Math.hypot(this.vx, this.vy);
    if (clampedSpeed > this.maxSpeed) {
      const s = this.maxSpeed / clampedSpeed;
      this.vx *= s;
      this.vy *= s;
    }
    this.angularVelocity = Math.max(
      -this.maxAngularSpeed,
      Math.min(this.maxAngularSpeed, this.angularVelocity)
    );

    const dx = Math.max(-18, Math.min(18, this.vx * dt));
    const dy = Math.max(-18, Math.min(18, this.vy * dt));
    this.x += dx;
    this.y += dy;
    this.angle = normalizeAngle(this.angle + this.angularVelocity * dt);

    this._updateMomentum();
  }

  /**
   * Advance ambient harbor wave heave/roll timers.
   * @param {number} dt
   */
  update(dt) {
    this.elapsed += dt;
    const t = this.elapsed + this.phaseOffset;
    this.heaveY = Math.sin(t * 1.4) * 1.8;
    this.rollAngle = Math.sin(t * 0.95) * 0.018;
  }

  /**
   * World-space bow mooring cleat position.
   * @returns {{ x: number, y: number }}
   */
  getBowPoint() {
    const offset = this.length * 0.44;
    const renderAngle = this.angle + this.rollAngle;
    return {
      x: this.x + Math.cos(renderAngle) * offset,
      y: this.y + this.heaveY + Math.sin(renderAngle) * offset
    };
  }

  /**
   * World-space stern mooring cleat position.
   * @returns {{ x: number, y: number }}
   */
  getSternPoint() {
    const offset = -this.length * 0.44;
    const renderAngle = this.angle + this.rollAngle;
    return {
      x: this.x + Math.cos(renderAngle) * offset,
      y: this.y + this.heaveY + Math.sin(renderAngle) * offset
    };
  }

  /**
   * Render heavy cargo barge hull, hydrodynamic wake, cargo, wheelhouse, and nav lights.
   * @param {CanvasRenderingContext2D} ctx
   */
  render(ctx) {
    const halfL = this.length * 0.5;
    const halfW = this.width * 0.5;
    const speed = this.getSpeed();

    ctx.save();
    ctx.translate(this.x, this.y + this.heaveY);
    ctx.rotate(this.angle + this.rollAngle);

    // Hydrodynamic wake V-lines when moving through ocean water
    if (speed > 4) {
      const wakeLen = Math.min(72, speed * 0.75);
      const wakeAlpha = Math.min(0.42, speed / 110);
      ctx.save();
      ctx.strokeStyle = `rgba(186, 230, 253, ${wakeAlpha.toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-halfL + 4, -halfW * 0.7);
      ctx.lineTo(-halfL - wakeLen, -halfW * 1.35);
      ctx.moveTo(-halfL + 4, halfW * 0.7);
      ctx.lineTo(-halfL - wakeLen, halfW * 1.35);
      ctx.stroke();
      ctx.restore();
    }

    // Animated waterline ripple halo around hull
    const rippleExpand = 5 + Math.sin((this.elapsed + this.phaseOffset) * 2.1) * 1.5;
    this._traceHullPath(ctx, halfL + rippleExpand, halfW + rippleExpand);
    ctx.strokeStyle = this.hovered
      ? 'rgba(246, 201, 93, 0.5)'
      : 'rgba(186, 230, 253, 0.16)';
    ctx.lineWidth = this.hovered ? 2.5 : 2;
    ctx.stroke();

    // Underwater hull shadow
    ctx.save();
    ctx.translate(4, 7);
    this._traceHullPath(ctx, halfL, halfW);
    ctx.fillStyle = 'rgba(2, 10, 18, 0.52)';
    ctx.fill();
    ctx.restore();

    // Main armored steel hull
    this._traceHullPath(ctx, halfL, halfW);
    ctx.fillStyle = this.hullColor;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = this.colliding ? '#f87171' : '#9ecae0';
    ctx.stroke();

    // Gunwale inner deck recess
    this._traceHullPath(ctx, halfL - 5, halfW - 5);
    ctx.fillStyle = '#183244';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(158, 202, 224, 0.35)';
    ctx.stroke();

    // Bow rubber bumper fenders
    ctx.fillStyle = '#101820';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    for (const fy of [-halfW * 0.42, halfW * 0.42]) {
      ctx.beginPath();
      ctx.roundRect(halfL - 6, fy - 4, 8, 8, 3);
      ctx.fill();
      ctx.stroke();
    }

    // Cargo bay details
    this._renderCargo(ctx, halfL, halfW);

    // Stern wheelhouse / bridge cabin
    const cabinX = -halfL + 10;
    const cabinW = 22;
    const cabinH = halfW * 1.15;
    ctx.fillStyle = '#d6e3eb';
    ctx.strokeStyle = '#476275';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cabinX, -cabinH * 0.5, cabinW, cabinH, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#334e61';
    ctx.beginPath();
    ctx.roundRect(cabinX + 4, -cabinH * 0.36, cabinW - 8, cabinH * 0.72, 2);
    ctx.fill();

    ctx.fillStyle = '#fde68a';
    ctx.fillRect(cabinX + cabinW - 5, -cabinH * 0.3, 3, cabinH * 0.6);

    // Port (red) and Starboard (green) navigation lights
    this._renderNavLight(ctx, 2, -halfW + 3, '#ef4444');
    this._renderNavLight(ctx, 2, halfW - 3, '#22c55e');

    // Bow & stern mooring bollards
    for (const bx of [-halfL * 0.88, halfL * 0.88]) {
      ctx.beginPath();
      ctx.arc(bx, 0, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.restore();
  }

  _updateMomentum() {
    this.momentumX = this.mass * this.vx;
    this.momentumY = this.mass * this.vy;
    this.angularMomentum = this.inertia * this.angularVelocity;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} halfL
   * @param {number} halfW
   */
  _traceHullPath(ctx, halfL, halfW) {
    const bowTip = halfL;
    const bowShoulder = halfL * 0.62;
    const stern = -halfL;

    ctx.beginPath();
    ctx.moveTo(stern + 8, -halfW);
    ctx.lineTo(bowShoulder, -halfW);
    ctx.quadraticCurveTo(bowTip, -halfW * 0.75, bowTip, 0);
    ctx.quadraticCurveTo(bowTip, halfW * 0.75, bowShoulder, halfW);
    ctx.lineTo(stern + 8, halfW);
    ctx.quadraticCurveTo(stern, halfW, stern, halfW - 8);
    ctx.lineTo(stern, -halfW + 8);
    ctx.quadraticCurveTo(stern, -halfW, stern + 8, -halfW);
    ctx.closePath();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} halfL
   * @param {number} halfW
   */
  _renderCargo(ctx, halfL, halfW) {
    if (this.cargoStyle === 'containers') {
      const boxes = [
        { x: -16, y: -halfW * 0.62, w: 38, h: halfW * 0.56, color: this.trimColor },
        { x: -16, y: halfW * 0.06, w: 38, h: halfW * 0.56, color: '#475569' },
        { x: 25, y: -halfW * 0.45, w: 22, h: halfW * 0.9, color: '#b45309' }
      ];
      for (const b of boxes) {
        ctx.fillStyle = b.color;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.lineWidth = 1;
        for (let rx = b.x + 6; rx < b.x + b.w - 3; rx += 6) {
          ctx.beginPath();
          ctx.moveTo(rx, b.y + 2);
          ctx.lineTo(rx, b.y + b.h - 2);
          ctx.stroke();
        }
      }
      return;
    }

    const crates = [
      { x: -16, y: -15, w: 28, h: 14, color: '#9a6b3e' },
      { x: -16, y: 2, w: 28, h: 13, color: '#7c532e' },
      { x: 15, y: -14, w: 24, h: 28, color: this.trimColor }
    ];
    for (const c of crates) {
      ctx.fillStyle = c.color;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(c.x, c.y, c.w, c.h, 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 245, 220, 0.22)';
      ctx.beginPath();
      ctx.moveTo(c.x + 2, c.y + 2);
      ctx.lineTo(c.x + c.w - 2, c.y + c.h - 2);
      ctx.stroke();
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {string} color
   */
  _renderNavLight(ctx, x, y, color) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = color === '#ef4444' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(34, 197, 94, 0.25)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }
}
