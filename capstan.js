import { GameObject } from './physics.js';

/**
 * Beacon-Prism Capstan entity module for G1167: Fresnel Capstan.
 * Extends reusable GameObject with rotary winch kinematics and Fresnel prism rendering.
 */
export class Capstan extends GameObject {
  /**
   * @param {object} config
   */
  constructor({
    id = 'capstan',
    x = 0,
    y = 0,
    radius = 28,
    angle = 0,
    spinSpeed = 0.3,
    beamSpread = 0.16,
    beamRange = 300,
    prismColor = '#5eead4'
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
    this.spinSpeed = spinSpeed;
    this.beamSpread = beamSpread;
    this.beamRange = beamRange;
    this.prismColor = prismColor;
    this.hovered = false;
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
   * Advance capstan rotation and prism pulse via delta time.
   * @param {number} dt
   */
  update(dt) {
    super.update(dt);
  }

  /**
   * Render the sea caisson, mechanical capstan drum, bars, and Fresnel prism core.
   * @param {CanvasRenderingContext2D} ctx
   */
  render(ctx) {
    const r = this.radius;
    const pulse = 0.85 + 0.15 * Math.sin(this.elapsed * 2.6);

    ctx.save();
    ctx.translate(this.x, this.y);

    // Interactive hover ring when pointer is over the capstan
    if (this.hovered) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.75, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(246, 201, 93, 0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Submerged piling surf ring
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.62 + Math.sin(this.elapsed * 2) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Stone & concrete marine caisson plinth
    ctx.save();
    ctx.shadowColor = 'rgba(2, 8, 16, 0.55)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    this._drawPolygon(ctx, 8, r * 1.42, Math.PI / 8);
    ctx.fillStyle = '#334857';
    ctx.fill();
    ctx.restore();

    this._drawPolygon(ctx, 8, r * 1.42, Math.PI / 8);
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.colliding ? '#f87171' : '#607d91';
    ctx.stroke();

    // Inner cast-iron mounting ring + rivets
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
    ctx.fillStyle = '#142636';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#47657a';
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.25, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = '#8fa9ba';
      ctx.fill();
    }

    // Rotating winch assembly
    ctx.save();
    ctx.rotate(this.angle);

    // Coiled chain wrap around winch drum
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.strokeStyle = '#3d4c59';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = '#889aa8';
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
    ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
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

    ctx.restore();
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
