import {
  PhysicsWorld,
  RockObstacle,
  AnchorBuoy,
  resolveChainEndpoint,
  normalizeAngle
} from './physics.js';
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
      onKeyAction: (key, event) => this._handleKeyAction(key, event)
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
          hint: `${this.level.name} — Drag capstan ring to rotate, center to move, P to Pause`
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
      onCapstanAction: (action) => this.handleCapstanAction(action),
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

    // Capstan selection & drag interaction state
    this.selectedCapstan = null;
    this.dragState = {
      capstan: null,
      mode: null, // 'rotate' | 'move'
      lastAngle: 0,
      offsetX: 0,
      offsetY: 0,
      validX: 0,
      validY: 0,
      moved: false
    };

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
    if (nextState === GAME_STATES.PLAYING) {
      this.ui.updateCapstanDock(this.selectedCapstan);
    }
  }

  /**
   * Pause active gameplay simulation while keeping the current frame visible.
   */
  pause() {
    if (this.state !== GAME_STATES.PLAYING) return;
    this._clearDragState();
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
      hint: `${this.level.name} — Drag capstan ring to rotate, center to move, P to Pause`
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
    this._clearDragState();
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
    this._clearDragState();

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
    this.physics.initializeChains(this.level.chains, this.entityMap);

    // Select first capstan node by default
    this.selectCapstan(this.capstans[0] ?? null);

    this.ui.setStatus({
      level: `Level ${this.level.number ?? '1'}: ${this.level.name}`
    });

    if (this.width > 0 && this.height > 0) {
      this.handleResize();
    }
  }

  /**
   * Select a capstan node and update UI telemetry.
   * @param {Capstan | null} capstan
   */
  selectCapstan(capstan) {
    for (const c of this.capstans) {
      c.selected = c === capstan;
    }
    this.selectedCapstan = capstan;
    this.ui.updateCapstanDock(capstan);
  }

  /**
   * Execute a capstan control action from the HUD dock or keyboard.
   * @param {'rotate-cw'|'rotate-ccw'|'toggle-ratchet'|'toggle-chain'|'cycle-lug'|'next-node'} action
   */
  handleCapstanAction(action) {
    if (this.state !== GAME_STATES.PLAYING) return;
    const capstan = this.selectedCapstan ?? this.capstans[0] ?? null;
    if (!capstan) return;

    if (action === 'next-node' && this.capstans.length > 0) {
      const idx = this.capstans.indexOf(capstan);
      const next = this.capstans[(idx + 1) % this.capstans.length];
      this.selectCapstan(next);
      this.sound.playClick();
      return;
    }

    if (action === 'rotate-cw') {
      this._rotateCapstan(capstan, capstan.toothStep);
    } else if (action === 'rotate-ccw') {
      this._rotateCapstan(capstan, -capstan.toothStep);
    } else if (action === 'toggle-ratchet') {
      capstan.toggleRatchetDirection();
      this.sound.playClick();
    } else if (action === 'toggle-chain') {
      capstan.toggleChainMode();
      this.sound.playClick();
    } else if (action === 'cycle-lug') {
      const slot = capstan.cycleAttachmentSlot();
      this._assignCapstanChainSlot(capstan, slot);
      this.sound.playClick();
    }

    this.ui.updateCapstanDock(capstan);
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
      this._handleCapstanPointer();
      this._handleCapstanHoldKeys(dt);
    } else {
      for (const entity of this.entities) {
        entity.hovered = false;
      }
    }

    this.effects.update(dt);

    // Rotate coastal lighthouse Fresnel optic via delta time
    const lh = this.level.lighthouse;
    lh.beamAngle = (lh.beamAngle + lh.beamSpeed * dt) % (Math.PI * 2);

    // Step physics kinematics, chain tension/pulling forces, and collisions
    this.collisions = this.physics.step(dt, {
      level: this.level,
      capstans: this.capstans,
      barges: this.barges,
      rocks: this.rocks,
      buoys: this.buoys,
      entityMap: this.entityMap
    });

    if (this.state === GAME_STATES.PLAYING) {
      this.ui.updateCapstanDock(this.selectedCapstan);
    }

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

    // 5. Anchor buoys & tension-colored iron anchor chains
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

  /**
   * Apply ratchet-checked rotation to a capstan and update attached chain rest lengths.
   * @param {Capstan} capstan
   * @param {number} deltaAngle
   * @returns {boolean}
   */
  _rotateCapstan(capstan, deltaAngle) {
    const prevFlash = capstan.pawlBlockedFlash;
    const res = capstan.applyRatchetRotation(deltaAngle);

    if (!res.accepted) {
      if (prevFlash <= 0.1) {
        this.sound.playRatchetBlocked();
      }
      return false;
    }

    if (res.ticked) {
      this.sound.playRatchetClick();
    }

    if (res.chainDelta !== 0 && Array.isArray(this.level.chains)) {
      for (const chain of this.level.chains) {
        const attached =
          (chain.from?.type === 'capstan' && chain.from.id === capstan.id) ||
          (chain.to?.type === 'capstan' && chain.to.id === capstan.id);
        if (!attached) continue;

        chain.restLength = Math.max(
          chain.minLength ?? 52,
          Math.min(chain.maxLength ?? 680, chain.restLength + res.chainDelta)
        );
      }
    }

    return true;
  }

  /**
   * Reassign attached chains on a capstan to the selected attachment lug slot.
   * @param {Capstan} capstan
   * @param {number} slot
   */
  _assignCapstanChainSlot(capstan, slot) {
    if (!Array.isArray(this.level.chains)) return;
    for (const chain of this.level.chains) {
      if (chain.from?.type === 'capstan' && chain.from.id === capstan.id) {
        chain.from.slot = slot;
        break;
      }
      if (chain.to?.type === 'capstan' && chain.to.id === capstan.id) {
        chain.to.slot = slot;
        break;
      }
    }
  }

  _handleCapstanPointer() {
    const { worldX, worldY, justPressed, down, justReleased } = this.controls.pointer;

    if (justPressed) {
      // 1. Check attachment lug click on currently selected capstan
      if (this.selectedCapstan) {
        const lugSlot = this.selectedCapstan.findAttachmentSlotAt(worldX, worldY);
        if (lugSlot !== null) {
          this.selectedCapstan.activeSlot = lugSlot;
          this.selectedCapstan.showNotice(`LUG #${lugSlot + 1}`);
          this._assignCapstanChainSlot(this.selectedCapstan, lugSlot);
          this.sound.playClick();
          this.ui.updateCapstanDock(this.selectedCapstan);
          return;
        }

        // 2. Check outer rotation ring drag on selected capstan
        if (this.selectedCapstan.isPointOnRotationRing(worldX, worldY)) {
          this.dragState.capstan = this.selectedCapstan;
          this.dragState.mode = 'rotate';
          this.dragState.lastAngle = Math.atan2(
            worldY - this.selectedCapstan.y,
            worldX - this.selectedCapstan.x
          );
          this.selectedCapstan.draggingMode = 'rotate';
          return;
        }
      }

      // 3. Check capstan body hit to select & begin repositioning
      const hitCapstan = this.capstans.find((c) => c.containsPoint(worldX, worldY));
      if (hitCapstan) {
        this.selectCapstan(hitCapstan);
        this.sound.playClick();

        if (hitCapstan.repositionable) {
          this.dragState.capstan = hitCapstan;
          this.dragState.mode = 'move';
          this.dragState.offsetX = hitCapstan.x - worldX;
          this.dragState.offsetY = hitCapstan.y - worldY;
          this.dragState.validX = hitCapstan.x;
          this.dragState.validY = hitCapstan.y;
          this.dragState.moved = false;
          hitCapstan.draggingMode = 'move';
        }
        return;
      }
    }

    // Active drag update
    const activeCap = this.dragState.capstan;
    if (down && activeCap) {
      if (this.dragState.mode === 'rotate') {
        const currentAngle = Math.atan2(worldY - activeCap.y, worldX - activeCap.x);
        const delta = normalizeAngle(currentAngle - this.dragState.lastAngle);
        if (Math.abs(delta) > 0.004) {
          this._rotateCapstan(activeCap, delta);
          this.dragState.lastAngle = currentAngle;
        }
      } else if (this.dragState.mode === 'move') {
        const nextX = worldX + this.dragState.offsetX;
        const nextY = worldY + this.dragState.offsetY;
        const distMoved = Math.hypot(nextX - this.dragState.validX, nextY - this.dragState.validY);
        if (distMoved > 3) this.dragState.moved = true;

        const valid = this.physics.canPlaceCapstan(
          nextX,
          nextY,
          activeCap.radius,
          {
            level: this.level,
            capstans: this.capstans,
            barges: this.barges,
            rocks: this.rocks
          },
          activeCap.id
        );

        activeCap.x = nextX;
        activeCap.y = nextY;
        activeCap.moveInvalid = !valid;
        if (valid) {
          this.dragState.validX = nextX;
          this.dragState.validY = nextY;
        }
      }
    }

    // End drag
    if (justReleased && activeCap) {
      if (this.dragState.mode === 'move') {
        if (activeCap.moveInvalid) {
          activeCap.x = this.dragState.validX;
          activeCap.y = this.dragState.validY;
          activeCap.moveInvalid = false;
          activeCap.showNotice('INVALID POSITION');
          this.sound.playRatchetBlocked();
        } else if (this.dragState.moved) {
          activeCap.showNotice('NODE REPOSITIONED');
          this.sound.playNodeMove();
        }
      }
      this._clearDragState();
    }
  }

  _handleCapstanHoldKeys(dt) {
    const capstan = this.selectedCapstan;
    if (!capstan) return;

    const rate = 2.4;
    if (this.controls.isKeyDown('q') || this.controls.isKeyDown('arrowleft')) {
      this._rotateCapstan(capstan, -rate * dt);
    } else if (this.controls.isKeyDown('e') || this.controls.isKeyDown('arrowright')) {
      this._rotateCapstan(capstan, rate * dt);
    }
  }

  _clearDragState() {
    if (this.dragState.capstan) {
      this.dragState.capstan.draggingMode = null;
      this.dragState.capstan.moveInvalid = false;
    }
    this.dragState.capstan = null;
    this.dragState.mode = null;
    this.dragState.moved = false;
  }

  _updatePointerHover() {
    const { active, worldX, worldY } = this.controls.pointer;
    for (const capstan of this.capstans) {
      capstan.hovered =
        active &&
        (capstan.containsPoint(worldX, worldY) ||
          (capstan.selected && capstan.isPointOnRotationRing(worldX, worldY)));
    }
    for (const barge of this.barges) {
      barge.hovered = active && barge.containsPoint(worldX, worldY);
    }
  }

  _handleKeyAction(key, event) {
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

    if (key === 'f' && this.state === GAME_STATES.PLAYING) {
      this.handleCapstanAction('toggle-chain');
      return;
    }

    if (key === 'g' && this.state === GAME_STATES.PLAYING) {
      this.handleCapstanAction('toggle-ratchet');
      return;
    }

    if (key === 'tab' && this.state === GAME_STATES.PLAYING) {
      event?.preventDefault?.();
      this.handleCapstanAction('next-node');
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
   * Resolve chain endpoint coordinates, tension, and capstan chain mode for rendering.
   * @returns {Array<object>}
   */
  _resolveChainSegments() {
    return this.level.chains
      .map((chain) => {
        const p1 = resolveChainEndpoint(chain.from, this.entityMap);
        const p2 = resolveChainEndpoint(chain.to, this.entityMap);
        if (!p1 || !p2) return null;

        let chainMode = null;
        if (chain.from?.type === 'capstan') {
          chainMode = this.entityMap.get(chain.from.id)?.chainMode ?? null;
        } else if (chain.to?.type === 'capstan') {
          chainMode = this.entityMap.get(chain.to.id)?.chainMode ?? null;
        }

        return {
          p1,
          p2,
          sag: chain.sag ?? 20,
          tension: chain.tension ?? 0,
          chainMode
        };
      })
      .filter(Boolean);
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
