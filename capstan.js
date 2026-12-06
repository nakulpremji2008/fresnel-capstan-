import { GameObject, normalizeAngle } from './physics.js';

/**
 * Beacon-Prism Capstan mechanism for G1167: Fresnel Capstan.
 * Supports two-node and multi-node configurations, ratchet-driven rotation,
 * anchor-chain attachment lugs, chain direction control (haul / payout),
 * tension telemetry, and interactive selection/repositioning/rotation.
 */
export class Capstan extends GameObject {
  /**
   * @param {object} config
   */
  constructor({
    id = 'capstan',
    label = '',
    x = 0,
    y = 0,
    radius = 28,
    angle = 0,
    spinSpeed = 0,
    beamSpread = 0.16,
    beamRange = 300,
    prismColor = '#5eead4',
    nodeMode = 'two-node',
    attachmentCount = null,
    ratchetDirection = 1,
    ratchetEngaged = true,
    pullPower = 1.0,
    chainMode = 'haul',
    spoolRadius = 18,
    repositionable = true
  } = {}) {
    super({
      id,
      x,
      y,
      angle,
      angularVelocity: spinSpeed,
      radius,
      kind: 'capstan'
    });

    this.label = label || id.toUpperCase();
    this.spinSpeed = spinSpeed;
    this.beamSpread = beamSpread;
    this.beamRange = beamRange;
    this.prismColor = prismColor;

    // Configuration: 'two-node' (2 attachment lugs) or 'multi-node' (3-4 attachment lugs)
    this.nodeMode = nodeMode === 'multi-node' ? 'multi-node' : 'two-node';
    this.attachmentCount =
      attachmentCount ?? (this.nodeMode === 'multi-node' ? 4 : 2);

    // Ratchet, pulling power & chain controls
    this.ratchetDirection = ratchetDirection >= 0 ? 1 : -1; // 1 = CW valid, -1 = CCW valid
    this.ratchetEngaged = Boolean(ratchetEngaged);
    this.pullPower = Math.max(0.25, Math.min(2.0, pullPower));
    this.chainMode = chainMode === 'payout' ? 'payout' : 'haul';
    this.spoolRadius = spoolRadius;
    this.repositionable = repositionable;

    // Ratchet mechanical telemetry
    this.ratchetTeeth = 12;
    this.toothStep = (Math.PI * 2) / this.ratchetTeeth;
    this.ratchetAccumulator = 0;
    this.pawlLift = 0; // 0..1 visual lift of ratchet pawl over tooth
    this.pawlBlockedFlash = 0; // >0 when player tries invalid reverse rotation
    this.backlashOffset = 0; // small spring recoil on blocked rotation
    this.statusNotice = '';
    this.statusNoticeTimer = 0;

    // Live interaction & telemetry state
    this.selected = false;
    this.hovered = false;
    this.draggingMode = null; // 'rotate' | 'move' | null
    this.moveInvalid = false;
    this.activeSlot = 0;
    this.currentTension = 0; // 0..1 max tension across attached chains
    this.pullingForce = 0; // magnitude in world force units
  }

  /**
   * Return caisson collision circle.
   * @returns {{ type: 'circle', x: number, y: number, radius: number }}
   */
  getCollider() {
    return {
      type: 'circle',
      x: this.x,
      y: this.y,
      radius: this.radius * 1.38
    };
  }

  /**
   * Outer rotation ring radius used for direct canvas ratchet dragging.
   * @returns {number}
   */
  getRotationRingRadius() {
    return this.radius * 2.05;
  }

  /**
   * Check whether a world point falls on the outer ratchet rotation handle ring.
   * @param {number} px
   * @param {number} py
   * @param {boolean} [isTouch=false]
   * @returns {boolean}
   */
  isPointOnRotationRing(px, py, isTouch = false) {
    const d = Math.hypot(px - this.x, py - this.y);
    const ringR = this.getRotationRingRadius();
    const innerPad = isTouch ? 18 : 18;
    const outerPad = isTouch ? 30 : 22;
    return d >= ringR - innerPad && d <= ringR + outerPad;
  }

  /**
   * Compute world coordinates of a specific anchor-chain attachment lug.
   * @param {number} [slotIndex=0]
   * @returns {{ x: number, y: number, angle: number }}
   */
  getAttachmentPoint(slotIndex = 0) {
    const count = Math.max(2, this.attachmentCount);
    const safeSlot = ((slotIndex % count) + count) % count;
    const lugAngle = this.angle + (safeSlot * Math.PI * 2) / count;
    const lugRadius = this.radius * 1.18;
    return {
      x: this.x + Math.cos(lugAngle) * lugRadius,
      y: this.y + Math.sin(lugAngle) * lugRadius,
      angle: lugAngle
    };
  }

  /**
   * Find the attachment slot closest to a world-space point (for clicking lugs).
   * @param {number} px
   * @param {number} py
   * @param {number} [maxDist=16]
   * @returns {number | null}
   */
  findAttachmentSlotAt(px, py, maxDist = 16) {
    for (let i = 0; i < this.attachmentCount; i++) {
      const pt = this.getAttachmentPoint(i);
      if (Math.hypot(px - pt.x, py - pt.y) <= maxDist) {
        return i;
      }
    }
    return null;
  }

  /**
   * Engage or release the mechanical ratchet pawl (Spacebar / Ratchet button).
   * @returns {boolean} New engaged state
   */
  toggleRatchetEngaged() {
    this.ratchetEngaged = !this.ratchetEngaged;
    this.pawlLift = this.ratchetEngaged ? 0 : 1;
    this.showNotice(this.ratchetEngaged ? 'RATCHET ENGAGED' : 'RATCHET RELEASED');
    return this.ratchetEngaged;
  }

  /**
   * Adjust winch pulling force multiplier (W / S keys or +/- Force buttons).
   * @param {number} delta
   * @returns {number}
   */
  adjustPullPower(delta) {
    this.pullPower = Math.max(
      0.25,
      Math.min(2.0, Math.round((this.pullPower + delta) * 100) / 100)
    );
    this.showNotice(`FORCE: ${Math.round(this.pullPower * 100)}%`);
    return this.pullPower;
  }

  /**
   * Toggle valid ratchet rotation direction (+1 CW <-> -1 CCW).
   * @returns {number}
   */
  toggleRatchetDirection() {
    this.ratchetDirection *= -1;
    this.showNotice(this.ratchetDirection > 0 ? 'PAWL: CW' : 'PAWL: CCW');
    return this.ratchetDirection;
  }

  /**
   * Toggle chain movement direction ('haul' <-> 'payout').
   * @returns {'haul'|'payout'}
   */
  toggleChainMode() {
    this.chainMode = this.chainMode === 'haul' ? 'payout' : 'haul';
    this.showNotice(this.chainMode === 'haul' ? 'CHAIN: HAUL IN' : 'CHAIN: PAY OUT');
    return this.chainMode;
  }

  /**
   * Cycle active attachment lug index.
   * @returns {number}
   */
  cycleAttachmentSlot() {
    this.activeSlot = (this.activeSlot + 1) % this.attachmentCount;
    this.showNotice(`LUG #${this.activeSlot + 1}`);
    return this.activeSlot;
  }

  /**
   * Attempt to rotate the capstan by deltaAngle, enforced by the ratchet pawl when engaged.
   * Valid rotation advances the drum, emits ratchet ticks, and returns chain delta length.
   * Blocked reverse rotation triggers pawl-lock recoil & visual feedback.
   *
   * @param {number} deltaAngle Radians requested
   * @returns {{ accepted: boolean, appliedDelta: number, chainDelta: number, ticked: boolean }}
   */
  applyRatchetRotation(deltaAngle) {
    if (Math.abs(deltaAngle) < 1e-5) {
      return { accepted: false, appliedDelta: 0, chainDelta: 0, ticked: false };
    }

    const dir = Math.sign(deltaAngle);
    if (this.ratchetEngaged && dir !== this.ratchetDirection) {
      // Blocked by engaged ratchet pawl! Trigger subtle spring backlash & flash.
      this.pawlBlockedFlash = 0.45;
      this.backlashOffset = dir * 0.065;
      this.showNotice('PAWL LOCKED');
      return { accepted: false, appliedDelta: 0, chainDelta: 0, ticked: false };
    }

    this.angle = normalizeAngle(this.angle + deltaAngle);
    this.ratchetAccumulator += Math.abs(deltaAngle);

    let ticked = false;
    if (this.ratchetAccumulator >= this.toothStep) {
      this.ratchetAccumulator %= this.toothStep;
      if (this.ratchetEngaged) {
        this.pawlLift = 1;
        ticked = true;
      }
    }

    // Chain movement driven by rotation & chain direction control:
    // When ratchet is released, reverse rotation pays out / winds oppositely.
    const chainSign = this.chainMode === 'haul' ? -1 : 1;
    const effectiveDir = dir === this.ratchetDirection ? 1 : -1;
    const chainDelta = Math.abs(deltaAngle) * this.spoolRadius * chainSign * effectiveDir;

    return {
      accepted: true,
      appliedDelta: deltaAngle,
      chainDelta,
      ticked
    };
  }

  /**
   * Display a brief status callout above the capstan.
   * @param {string} text
   */
  showNotice(text) {
    this.statusNotice = text;
    this.statusNoticeTimer = 1.2;
  }

  /**
   * Advance capstan animations, pawl spring recovery, and optional ambient spin.
   * @param {number} dt
   */
  update(dt) {
    this.elapsed += dt;

    if (this.angularVelocity !== 0 && this.draggingMode !== 'rotate') {
      // Optional idle spin only when configured and aligned with ratchet
      const step = this.angularVelocity * dt;
      if (Math.sign(step) === this.ratchetDirection) {
        this.angle = normalizeAngle(this.angle + step);
      }
    }

    this.pawlLift = Math.max(0, this.pawlLift - dt * 5.5);
    this.pawlBlockedFlash = Math.max(0, this.pawlBlockedFlash - dt);
    this.backlashOffset *= Math.exp(-18 * dt);
    if (Math.abs(this.backlashOffset) < 0.001) this.backlashOffset = 0;

    if (this.statusNoticeTimer > 0) {
      this.statusNoticeTimer = Math.max(0, this.statusNoticeTimer - dt);
      if (this.statusNoticeTimer === 0) this.statusNotice = '';
    }
  }

  /**
   * Render sea caisson, 12-tooth ratchet gear, pawl, attachment lugs, drum, and Fresnel prism.
   * @param {CanvasRenderingContext2D} ctx
   */
  render(ctx) {
    const r = this.radius;
    const pulse = 0.85 + 0.15 * Math.sin(this.elapsed * 2.6);
    const displayAngle = this.angle + this.backlashOffset;

    ctx.save();
    ctx.translate(this.x, this.y);

    // 1. Selection / Hover / Reposition validity rings
    if (this.selected) {
      this._renderSelectionGizmo(ctx);
    } else if (this.hovered) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.72, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(246, 201, 93, 0.72)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Submerged piling surf ring
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.62 + Math.sin(this.elapsed * 2) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 2. Stone & concrete marine caisson plinth
    ctx.save();
    ctx.shadowColor = 'rgba(2, 8, 16, 0.55)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    this._drawPolygon(ctx, 8, r * 1.42, Math.PI / 8);
    ctx.fillStyle = this.moveInvalid ? '#4c1d24' : '#334857';
    ctx.fill();
    ctx.restore();

    this._drawPolygon(ctx, 8, r * 1.42, Math.PI / 8);
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.moveInvalid
      ? '#f87171'
      : this.colliding
        ? '#fb7185'
        : this.selected
          ? '#5eead4'
          : '#607d91';
    ctx.stroke();

    // 3. Inner cast-iron mounting base
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
    ctx.fillStyle = '#142636';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#47657a';
    ctx.stroke();

    // 4. Rotating Ratchet Wheel & Fairlead Assembly
    ctx.save();
    ctx.rotate(displayAngle);

    // 12-tooth mechanical ratchet gear ring
    this._renderRatchetGear(ctx, r * 1.02, r * 1.15, this.ratchetTeeth);

    // Anchor-chain attachment lugs (2 in two-node, 3-4 in multi-node)
    for (let i = 0; i < this.attachmentCount; i++) {
      const lugA = (i * Math.PI * 2) / this.attachmentCount;
      const lx = Math.cos(lugA) * r * 1.18;
      const ly = Math.sin(lugA) * r * 1.18;
      const isActiveLug = i === this.activeSlot;

      ctx.beginPath();
      ctx.arc(lx, ly, isActiveLug ? 5.2 : 4.2, 0, Math.PI * 2);
      ctx.fillStyle = isActiveLug ? '#f6c95d' : '#94a3b8';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    }

    // Coiled chain wrap around winch drum
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
    ctx.strokeStyle = '#3d4c59';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = this.currentTension > 0.65 ? '#f6c95d' : '#889aa8';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Four timber & brass capstan handspikes
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(r * 0.55, -2.5, r * 0.78, 7);

      ctx.fillStyle = '#8f5f39';
      ctx.strokeStyle = '#4a2e19';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(r * 0.52, -3.5, r * 0.76, 7, 2.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f6c95d';
      ctx.beginPath();
      ctx.roundRect(r * 1.16, -3.5, r * 0.16, 7, 2);
      ctx.fill();
      ctx.restore();
    }

    // Brass drum gear rim
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = '#1c3547';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#d4a345';
    ctx.stroke();

    // Emitter aperture hood pointing along +X
    ctx.beginPath();
    ctx.moveTo(r * 0.42, -r * 0.36);
    ctx.lineTo(r * 0.88, -r * 0.24);
    ctx.lineTo(r * 0.88, r * 0.24);
    ctx.lineTo(r * 0.42, r * 0.36);
    ctx.closePath();
    ctx.fillStyle = '#f6c95d';
    ctx.fill();
    ctx.strokeStyle = '#6c4d14';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Faceted Fresnel prism core
    const prismRadius = r * 0.48;
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, prismRadius * 1.5);
    glow.addColorStop(0, '#ffffff');
    glow.addColorStop(0.45, this.prismColor);
    glow.addColorStop(1, 'rgba(94, 234, 212, 0)');

    ctx.beginPath();
    ctx.arc(0, 0, prismRadius * 1.45 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = glow;
    ctx.fill();

    this._drawPolygon(ctx, 6, prismRadius, 0);
    ctx.fillStyle = this.prismColor;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#e6fffb';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, prismRadius * 0.56, 0, Math.PI * 2);
    ctx.fillStyle = '#fffbeb';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#f6c95d';
    ctx.stroke();

    ctx.restore(); // end rotating drum

    // 5. Fixed Spring-Loaded Ratchet Pawl mounted at top-right of plinth
    this._renderRatchetPawl(ctx, r);

    // 6. Floating tension / pawl-locked status callout
    if (this.statusNoticeTimer > 0 && this.statusNotice) {
      const alpha = Math.min(1, this.statusNoticeTimer * 1.5);
      ctx.save();
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle =
        this.pawlBlockedFlash > 0
          ? `rgba(251, 113, 133, ${alpha.toFixed(3)})`
          : `rgba(246, 201, 93, ${alpha.toFixed(3)})`;
      ctx.fillText(this.statusNotice, 0, -r * 1.92 - (1.2 - this.statusNoticeTimer) * 8);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Render interactive rotation track, ratchet arc arrow, and tension meter when selected.
   * @param {CanvasRenderingContext2D} ctx
   */
  _renderSelectionGizmo(ctx) {
    const ringR = this.getRotationRingRadius();

    // Outer dashed rotation track
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle =
      this.draggingMode === 'rotate'
        ? 'rgba(246, 201, 93, 0.9)'
        : 'rgba(94, 234, 212, 0.58)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Tension arc gauge along bottom-left rim
    if (this.currentTension > 0.01) {
      const startA = Math.PI * 0.65;
      const span = Math.PI * 0.7 * Math.min(1, this.currentTension);
      ctx.beginPath();
      ctx.arc(0, 0, ringR + 5, startA, startA + span);
      ctx.strokeStyle =
        this.currentTension > 0.78
          ? '#fb7185'
          : this.currentTension > 0.45
            ? '#f6c95d'
            : '#5eead4';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Grab handle on the rotation track aligned with current beam angle
    const hx = Math.cos(this.angle) * ringR;
    const hy = Math.sin(this.angle) * ringR;

    ctx.beginPath();
    ctx.arc(hx, hy, 8, 0, Math.PI * 2);
    ctx.fillStyle = this.draggingMode === 'rotate' ? '#fde047' : '#f6c95d';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Valid ratchet direction chevron arc near grab handle
    const dir = this.ratchetDirection;
    const arcStart = this.angle + dir * 0.22;
    const arcEnd = this.angle + dir * 0.65;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, arcStart, arcEnd, dir < 0);
    ctx.strokeStyle = this.pawlBlockedFlash > 0 ? '#fb7185' : '#fde047';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Arrowhead on ratchet direction arc
    const tipX = Math.cos(arcEnd) * ringR;
    const tipY = Math.sin(arcEnd) * ringR;
    const tangent = arcEnd + (dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(tangent - 0.5) * 7, tipY - Math.sin(tangent - 0.5) * 7);
    ctx.lineTo(tipX - Math.cos(tangent + 0.5) * 7, tipY - Math.sin(tangent + 0.5) * 7);
    ctx.closePath();
    ctx.fillStyle = this.pawlBlockedFlash > 0 ? '#fb7185' : '#fde047';
    ctx.fill();

    ctx.restore();
  }

  /**
   * Render sawtooth ratchet wheel.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} innerR
   * @param {number} outerR
   * @param {number} teeth
   */
  _renderRatchetGear(ctx, innerR, outerR, teeth) {
    const dir = this.ratchetDirection;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = (i * Math.PI * 2) / teeth;
      const a1 = ((i + (dir > 0 ? 0.72 : 0.28)) * Math.PI * 2) / teeth;
      const p0x = Math.cos(a0) * innerR;
      const p0y = Math.sin(a0) * innerR;
      const p1x = Math.cos(a1) * outerR;
      const p1y = Math.sin(a1) * outerR;
      if (i === 0) ctx.moveTo(p0x, p0y);
      else ctx.lineTo(p0x, p0y);
      ctx.lineTo(p1x, p1y);
    }
    ctx.closePath();
    ctx.fillStyle = '#294052';
    ctx.fill();
    ctx.strokeStyle = '#7b99ad';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Render fixed spring-loaded ratchet pawl mounted on the outer plinth.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} r
   */
  _renderRatchetPawl(ctx, r) {
    const mountAngle = -Math.PI * 0.28;
    const mx = Math.cos(mountAngle) * r * 1.32;
    const my = Math.sin(mountAngle) * r * 1.32;
    const blocked = this.pawlBlockedFlash > 0;
    const releaseSwing = this.ratchetEngaged ? this.pawlLift * 0.34 : 0.72;
    const liftAngle = releaseSwing * this.ratchetDirection;

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(mountAngle + Math.PI * 0.75 * this.ratchetDirection + liftAngle);

    // Pawl arm engaging or released from ratchet gear teeth
    ctx.beginPath();
    ctx.roundRect(-2, -3, r * 0.38, 6, 2);
    ctx.fillStyle = !this.ratchetEngaged
      ? '#94a3b8'
      : blocked
        ? '#fb7185'
        : '#f6c95d';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();

    // Pivot pin
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} sides
   * @param {number} radius
   * @param {number} rotation
   */
  _drawPolygon(ctx, sides, radius, rotation = 0) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rotation + (i * Math.PI * 2) / sides;
      const px = Math.cos(a) * radius;
      const py = Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
}
