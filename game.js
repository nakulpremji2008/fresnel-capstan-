import { PhysicsWorld, RockObstacle, AnchorBuoy } from './physics.js';
import { LEVELS, getLevel } from './levels.js';
import { Controls } from './controls.js';
import { GameUI } from './ui.js';
import { Capstan } from './capstan.js';
import { Barge } from './barge.js';
import { EffectsLayer, SoundManager } from './effects.js';

/**
 * Finite state machine constants for G1167: Fresnel Capstan.
 */
export const GAME_STATES = Object.freeze({
  MENU: 'menu',
  LEVEL_SELECT: 'levels',
  INSTRUCTIONS: 'instructions',
  SETTINGS: 'settings',
  PLAYING: 'playing',
  PAUSED: 'paused',
  COMPLETED: 'complete'
});

const VALID_STATES = new Set(Object.values(GAME_STATES));

export class Game {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    this.state = GAME_STATES.MENU;
    this.currentLevelIndex = 0;
    this.levelElapsed = 0;

    this.sound = new SoundManager();
    this.controls = new Controls(canvas, {
      onKeyAction: (key) => this._handleKeyAction(key)
    });
    this.physics = new PhysicsWorld();
    this.effects = new EffectsLayer();
    this.ui = new GameUI({
      sound: this.sound,
      levels: LEVELS,
      onSelectLevel: (index) => {
        this.loadLevel(index);
        this.setState(GAME_STATES.PLAYING, { syncUI: false });
        this.ui.setStatus({
          status: `Level ${this.level.number} Active`,
          hint: `${this.level.name} — P to Pause, R to Restart, Esc for Menu`
        });
      },
      onPause: () => this.pause(),
      onResume: () => this.resume(),
      onRestart: () => this.restart(),
      onNavigate: (target) => {
        if (VALID_STATES.has(target)) {
          this.setState(target, { syncUI: false });
        }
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
    this.rocks = [];
    this.buoys = [];
    this.entities = [];
    this.entityMap = new Map();
    this.collisions = [];

    this._onResize = () => this.handleResize();
    this._onVisibilityChange = () => {
      if (!document.hidden) {
        this.lastTimestamp = performance.now();
      }
    };
  }

  /**
   * Initialize engine, UI, input listeners, and start the requestAnimationFrame loop.
   */
  init() {
    this.loadLevel(0);
    this.ui.init();
    this.controls.attach();
    this.handleResize();

    window.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  /**
   * Tear down animation loop and listeners cleanly.
   */
  destroy() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.controls.detach();
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }

  /**
   * Transition engine state without reloading the browser.
   * @param {string} nextState
   * @param {{ syncUI?: boolean, silent?: boolean }} [options]
   */
  setState(nextState, { syncUI = true, silent = false } = {}) {
    if (!VALID_STATES.has(nextState)) return;
    this.state = nextState;
    if (syncUI) {
      this.ui.showScreen(nextState, { silent });
    }
  }

  /**
   * Pause active gameplay simulation while keeping the current frame visible.
   */
  pause() {
    if (this.state !== GAME_STATES.PLAYING) return;
    this.setState(GAME_STATES.PAUSED);
  }

  /**
   * Resume gameplay simulation from a paused state.
   */
  resume() {
    if (this.state !== GAME_STATES.PAUSED) return;
    this.lastTimestamp = performance.now();
    this.setState(GAME_STATES.PLAYING);
    this.ui.setStatus({
      status: `Level ${this.level.number} Active`,
      hint: `${this.level.name} — P to Pause, R to Restart, Esc for Menu`
    });
  }

  /**
   * Toggle between Playing and Paused states.
   */
  togglePause() {
    if (this.state === GAME_STATES.PLAYING) this.pause();
    else if (this.state === GAME_STATES.PAUSED) this.resume();
  }

  /**
   * Restart the current level in-place without reloading the browser.
   */
  restart() {
    this.loadLevel(this.currentLevelIndex);
    this.lastTimestamp = performance.now();
    this.sound.playSelect();
    this.setState(GAME_STATES.PLAYING);
    this.ui.setStatus({
      status: `Level ${this.level.number} Restarted`,
      hint: `${this.level.name} — restarted cleanly`
    });
  }

  /**
   * Load level geometry and instantiate reusable GameObject entities.
   * @param {number} index
   */
  loadLevel(index = 0) {
    this.currentLevelIndex = index;
    const template = getLevel(index);
    this.level = structuredClone(template);
    this.levelElapsed = 0;
    this.collisions = [];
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

    this.rocks = (this.level.rocks ?? []).map((cfg, i) => {
      const rock = new RockObstacle({ id: `rock-${i}`, ...cfg });
      this.entityMap.set(rock.id, rock);
      return rock;
    });

    this.buoys = (this.level.buoys ?? []).map((cfg) => {
      const buoy = new AnchorBuoy(cfg);
      this.entityMap.set(buoy.id, buoy);
      return buoy;
    });

    this.entities = [...this.rocks, ...this.buoys, ...this.barges, ...this.capstans];

    this.ui.setStatus({
      level: `Level ${this.level.number ?? '1'}: ${this.level.name}`
    });

    if (this.width > 0 && this.height > 0) {
      this.handleResize();
    }
  }

  handleResize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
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
   * Main requestAnimationFrame loop with clamped delta-time step.
   * @param {number} timestamp
   */
  loop(timestamp) {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    const dt = Math.max(0, Math.min(rawDt, 0.05));
    this.lastTimestamp = timestamp;

    this.update(dt);
    this.render();

    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  /**
   * Delta-time update phase. Frozen when state is PAUSED.
   * @param {number} dt
   */
  update(dt) {
    this.controls.updateWorldPointer(this.camera);

    if (this.state === GAME_STATES.PAUSED) {
      this.controls.consumeFrameEvents();
      return;
    }

    if (this.state === GAME_STATES.PLAYING) {
      this.levelElapsed += dt;
      this._updatePointerHover();
    } else {
      for (const entity of this.entities) {
        entity.hovered = false;
      }
    }

    this.effects.update(dt);

    // Rotate coastal lighthouse Fresnel optic via delta time
    const lh = this.level.lighthouse;
    lh.beamAngle = (lh.beamAngle + lh.beamSpeed * dt) % (Math.PI * 2);

    // Step physics kinematics, reusable GameObjects, and collision framework
    this.collisions = this.physics.step(dt, {
      level: this.level,
      capstans: this.capstans,
      barges: this.barges,
      rocks: this.rocks,
      buoys: this.buoys
    });

    this.controls.consumeFrameEvents();
  }

  /**
   * Render all coastal environment layers, reusable game objects, and effects.
   */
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
    this.effects.renderRocks(ctx, this.rocks);

    // 4. Headland, breakwater, harbor & docks
    this.effects.renderHarborAndLand(ctx, this.level);

    // 5. Anchor buoys & heavy iron anchor chains
    this.effects.renderAnchorBuoys(ctx, this.buoys);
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

  _updatePointerHover() {
    const { active, worldX, worldY } = this.controls.pointer;
    for (const capstan of this.capstans) {
      capstan.hovered = active && capstan.containsPoint(worldX, worldY);
    }
    for (const barge of this.barges) {
      barge.hovered = active && barge.containsPoint(worldX, worldY);
    }
  }

  _handleKeyAction(key) {
    if (key === 'p') {
      if (this.state === GAME_STATES.PLAYING || this.state === GAME_STATES.PAUSED) {
        this.togglePause();
      }
      return;
    }

    if (key === 'r') {
      if (this.state === GAME_STATES.PLAYING || this.state === GAME_STATES.PAUSED) {
        this.restart();
      }
      return;
    }

    if (key === 'escape') {
      if (this.state === GAME_STATES.PLAYING) {
        this.pause();
      } else if (this.state !== GAME_STATES.MENU) {
        this.setState(GAME_STATES.MENU);
      }
    }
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
    const entity = this.entityMap.get(ref.id);
    if (!entity) return null;

    if (ref.type === 'buoy' || ref.type === 'capstan') {
      return { x: entity.x, y: entity.y };
    }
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

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('game-canvas');
    if (!canvas) return;
    const game = new Game(canvas);
    game.init();
  });
}
