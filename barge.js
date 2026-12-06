/**
 * Barge entity module for G1167: Fresnel Capstan.
 * Represents navigable vessels moored or pulled by capstan cables.
 */

export class Barge {
  /**
   * @param {object} config
   * @param {number} config.x
   * @param {number} config.y
   */
  constructor({ x = 0, y = 0 } = {}) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = 0;
  }

  /**
   * Update barge state.
   * @param {number} dt
   */
  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }

  /**
   * Render barge silhouette on canvas.
   * @param {CanvasRenderingContext2D} ctx
   */
  render(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);

    ctx.beginPath();
    ctx.roundRect(-28, -14, 56, 28, 8);
    ctx.fillStyle = '#1e425e';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#7cc6e2';
    ctx.stroke();

    ctx.restore();
  }
}
