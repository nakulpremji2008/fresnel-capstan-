/**
 * Capstan entity module for G1167: Fresnel Capstan.
 * Represents rotatable/winchable maritime capstans and Fresnel optics.
 */

export class Capstan {
  /**
   * @param {object} config
   * @param {number} config.x
   * @param {number} config.y
   * @param {number} [config.radius=22]
   */
  constructor({ x = 0, y = 0, radius = 22 } = {}) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.angle = 0;
  }

  /**
   * Update capstan state.
   * @param {number} dt
   */
  update(dt) {
    this.angle = (this.angle + dt * 0.45) % (Math.PI * 2);
  }

  /**
   * Render placeholder capstan on canvas.
   * @param {CanvasRenderingContext2D} ctx
   */
  render(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);

    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#143046';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f6c95d';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-this.radius * 0.7, 0);
    ctx.lineTo(this.radius * 0.7, 0);
    ctx.moveTo(0, -this.radius * 0.7);
    ctx.lineTo(0, this.radius * 0.7);
    ctx.strokeStyle = 'rgba(246, 201, 93, 0.7)';
    ctx.stroke();

    ctx.restore();
  }
}
