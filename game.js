import { PhysicsWorld } from './physics.js';
import { getLevel } from './levels.js';
import { Controls } from './controls.js';
import { GameUI } from './ui.js';
import { Capstan } from './capstan.js';
import { Barge } from './barge.js';
import { EffectsLayer } from './effects.js';

class Game {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    this.ui = new GameUI();
    this.controls = new Controls(canvas);
    this.physics = new PhysicsWorld();
    this.effects = new EffectsLayer();
    this.level = getLevel(0);

    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.lastTimestamp = 0;
    this.rafId = null;

    // Preview entities to verify canvas rendering and module integration.
    this.previewCapstan = new Capstan({ x: 0, y: 0, radius: 24 });
    this.previewBarge = new Barge({ x: 0, y: 0 });
  }

  init() {
    this.controls.attach();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());

    this.ui.setStatus({
      level: `Sector: ${this.level.name}`,
      status: 'Canvas Active',
      hint: 'HTML5 Canvas initialized — modular engine loop running'
    });

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  handleResize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.previewCapstan.x = this.width * 0.5;
    this.previewCapstan.y = this.height * 0.5;
    this.previewBarge.x = this.width * 0.5 + Math.min(180, this.width * 0.22);
    this.previewBarge.y = this.height * 0.5 + 48;
  }

  /**
   * @param {number} timestamp
   */
  loop(timestamp) {
    const dt = Math.min((timestamp - this.lastTimestamp) / 1000, 0.05);
    this.lastTimestamp = timestamp;

    this.update(dt);
    this.render();

    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  /**
   * @param {number} dt
   */
  update(dt) {
    this.physics.step(dt, { level: this.level });
    this.effects.update(dt);
    this.previewCapstan.update(dt);
    this.previewBarge.update(dt);
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    this.renderGrid(ctx);
    this.effects.renderFresnelSweep(
      ctx,
      this.previewCapstan.x,
      this.previewCapstan.y,
      Math.max(this.width, this.height) * 0.45,
      this.previewCapstan.angle
    );

    this.previewBarge.render(ctx);
    this.previewCapstan.render(ctx);
    this.renderPointerMarker(ctx);
    this.renderStatusBadge(ctx);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   */
  renderGrid(ctx) {
    const step = 48;
    ctx.save();
    ctx.strokeStyle = 'rgba(124, 198, 226, 0.08)';
    ctx.lineWidth = 1;

    ctx.beginPath();
    for (let x = step; x < this.width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = step; y < this.height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   */
  renderPointerMarker(ctx) {
    if (!this.controls.pointer.active) return;
    const { x, y, down } = this.controls.pointer;

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, down ? 10 : 6, 0, Math.PI * 2);
    ctx.strokeStyle = down ? '#f6c95d' : 'rgba(124, 198, 226, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   */
  renderStatusBadge(ctx) {
    ctx.save();
    ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = 'rgba(230, 242, 248, 0.72)';
    ctx.fillText(
      `G1167: FRESNEL CAPSTAN // CANVAS ${this.width}x${this.height} @${this.dpr}x`,
      16,
      26
    );
    ctx.restore();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  const game = new Game(canvas);
  game.init();
});
