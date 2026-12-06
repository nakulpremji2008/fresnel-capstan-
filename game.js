import { PhysicsWorld } from './physics.js';
import { LEVELS, getLevel } from './levels.js';
import { Controls } from './controls.js';
import { GameUI } from './ui.js';
import { Capstan } from './capstan.js';
import { Barge } from './barge.js';
import { EffectsLayer, SoundManager } from './effects.js';

class Game {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    this.sound = new SoundManager();
    this.controls = new Controls(canvas);
    this.physics = new PhysicsWorld();
    this.effects = new EffectsLayer();
    this.ui = new GameUI({
      sound: this.sound,
      levels: LEVELS,
      onSelectLevel: (index) => {
        this.loadLevel(index);
        this.ui.setStatus({
          status: `Level ${this.level.number} Active`,
          hint: `${this.level.name} — click Complete Level when finished, or Esc for Menu`
        });
      },
      onSettingsChange: (settings) => {
        this.effects.applySettings(settings);
      }
    });

    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.camera = { scale: 1, offsetX: 0, offsetY: 0 };

    this.lastTimestamp = 0;
    this.rafId = null;

    this.level = null;
    this.capstans = [];
    this.barges = [];
    this.entityMap = new Map();
  }

  init() {
    this.loadLevel(0);
    this.ui.init();
    this.controls.attach();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  /**
   * Load sector data and construct visual entities.
   * @param {number} index
   */
  loadLevel(index = 0) {
    const template = getLevel(index);
    this.level = structuredClone(template);
    this.entityMap.clear();

    this.capstans = this.level.capstans.map((cfg) => {
      const capstan = new Capstan(cfg);
      this.entityMap.set(capstan.id, capstan);
      return capstan;
    });

    this.barges = this.level.barges.map((cfg) => {
      const barge = new Barge(cfg);
      this.entityMap.set(barge.id, barge);
      return barge;
    });

    this.ui.setStatus({
      level: `Level ${this.level.number ?? '1'}: ${this.level.name}`
    });

    if (this.width > 0 && this.height > 0) {
      this.handleResize();
    }
  }

  handleResize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const worldW = this.level.worldSize.width;
    const worldH = this.level.worldSize.height;
    const padding = this.width < 640 ? 6 : 16;

    const scale = Math.min(
      (this.width - padding * 2) / worldW,
      (this.height - padding * 2) / worldH
    );

    this.camera.scale = Math.max(0.1, scale);
    this.camera.offsetX = (this.width - worldW * this.camera.scale) * 0.5;
    this.camera.offsetY = (this.height - worldH * this.camera.scale) * 0.5;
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
    this.physics.step(dt, { level: this.level, capstans: this.capstans, barges: this.barges });
    this.effects.update(dt);

    // Rotate coastal lighthouse Fresnel optic
    const lh = this.level.lighthouse;
    lh.beamAngle = (lh.beamAngle + lh.beamSpeed * dt) % (Math.PI * 2);

    for (const capstan of this.capstans) {
      capstan.update(dt);
    }
    for (const barge of this.barges) {
      barge.update(dt);
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    const { scale, offsetX, offsetY } = this.camera;
    const viewBounds = {
      left: -offsetX / scale - 40,
      top: -offsetY / scale - 40,
      right: (this.width - offsetX) / scale + 40,
      bottom: (this.height - offsetY) / scale + 40
    };

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // 1. Large animated ocean background
    this.effects.renderOcean(ctx, viewBounds, this.level);

    // 2. Animated ocean currents
    this.effects.renderCurrents(ctx, this.level.currents);

    // 3. Coastal rocks & reefs
    this.effects.renderRocks(ctx, this.level.rocks);

    // 4. Headland, breakwater, harbor & docks
    this.effects.renderHarborAndLand(ctx, this.level);

    // 5. Anchor buoys & heavy iron anchor chains
    this.effects.renderAnchorBuoys(ctx, this.level.buoys);
    this.effects.renderAnchorChains(ctx, this._resolveChainSegments());

    // 6. Heavy cargo barges
    for (const barge of this.barges) {
      barge.render(ctx);
    }

    // 7. Beacon-prism capstans
    for (const capstan of this.capstans) {
      capstan.render(ctx);
    }

    // 8. Coastal lighthouse
    this.effects.renderLighthouse(ctx, this.level.lighthouse);

    // 9. Atmospheric lighting & volumetric Fresnel beams
    this.effects.renderAtmosphericLighting(ctx, this.level, this.capstans);

    ctx.restore();

    // 10. Screen-space twilight vignette & subtle pointer reticle
    this.effects.renderVignette(ctx, this.width, this.height);
    this._renderPointerMarker(ctx);
  }

  /**
   * Resolve chain endpoint coordinates from live entities and buoys.
   * @returns {Array<{ p1: {x:number,y:number}, p2: {x:number,y:number}, sag: number, tension: number }>}
   */
  _resolveChainSegments() {
    return this.level.chains
      .map((chain) => {
        const p1 = this._resolveEndpoint(chain.from);
        const p2 = this._resolveEndpoint(chain.to);
        if (!p1 || !p2) return null;
        return { p1, p2, sag: chain.sag, tension: chain.tension };
      })
      .filter(Boolean);
  }

  /**
   * @param {object} ref
   * @returns {{ x: number, y: number } | null}
   */
  _resolveEndpoint(ref) {
    if (!ref) return null;
    if (ref.type === 'point') return { x: ref.x, y: ref.y };
    if (ref.type === 'buoy') {
      const buoy = this.level.buoys.find((b) => b.id === ref.id);
      return buoy ? { x: buoy.x, y: buoy.y } : null;
    }

    const entity = this.entityMap.get(ref.id);
    if (!entity) return null;

    if (ref.type === 'capstan') return { x: entity.x, y: entity.y };
    if (ref.type === 'bargeBow') return entity.getBowPoint();
    if (ref.type === 'bargeStern') return entity.getSternPoint();
    return null;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   */
  _renderPointerMarker(ctx) {
    if (!this.controls.pointer.active) return;
    const { x, y, down } = this.controls.pointer;

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, down ? 11 : 7, 0, Math.PI * 2);
    ctx.strokeStyle = down ? '#f6c95d' : 'rgba(124, 198, 226, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  const game = new Game(canvas);
  game.init();
});
