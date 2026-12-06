/**
 * Visual effects module for G1167: Fresnel Capstan.
 * Handles Fresnel beam sweep, water ripples, and atmospheric lighting.
 */

export class EffectsLayer {
  constructor() {
    this.elapsed = 0;
  }

  /**
   * Advance effect timers.
   * @param {number} dt
   */
  update(dt) {
    this.elapsed += dt;
  }

  /**
   * Render a subtle Fresnel beam sweep from a focal origin.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} originX
   * @param {number} originY
   * @param {number} radius
   * @param {number} angle
   */
  renderFresnelSweep(ctx, originX, originY, radius, angle) {
    ctx.save();
    ctx.translate(originX, originY);
    ctx.rotate(angle);

    const spread = 0.24;
    const gradient = ctx.createRadialGradient(0, 0, 8, 0, 0, radius);
    gradient.addColorStop(0, 'rgba(246, 201, 93, 0.34)');
    gradient.addColorStop(0.5, 'rgba(246, 201, 93, 0.10)');
    gradient.addColorStop(1, 'rgba(246, 201, 93, 0)');

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, -spread, spread);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.restore();
  }
}
