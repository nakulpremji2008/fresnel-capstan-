import {
  PhysicsWorld,
  RockObstacle,
  AnchorBuoy,
  FloatingObstacle,
  AnchorChain,
  resolveChainEndpoint,
  computeTargetVisibility,
  pointInRect,
  normalizeAngle,
  getAllBerths,
  getAssignedBerth,
  areAllBargesDocked,
  isBargeOutOfBounds,
  sampleOceanCurrentAt,
  sampleStormWind
} from './physics.js';
import { LEVELS, getLevel } from './levels.js';
import { Controls } from './controls.js';
import { GameUI, calculateLevelScore } from './ui.js';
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
  COMPLETED: 'complete',
  FAILED: 'failed'
});

const VALID_STATES = new Set(Object.values(GAME_STATES));

export class Game {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    if (!this.ctx) {
      throw new Error('HTML5 Canvas 2D context could not be initialized.');
    }
    if (typeof this.ctx.roundRect !== 'function') {
      this.ctx.roundRect = function (x, y, w, h, radii = 0) {
        const r = Math.min(Array.isArray(radii) ? radii[0] : radii, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
        this.moveTo(x + r, y);
        this.arcTo(x + w, y, x + w, y + h, r);
        this.arcTo(x + w, y + h, x, y + h, r);
        this.arcTo(x, y + h, x, y, r);
        this.arcTo(x, y, x + w, y, r);
        this.closePath();
      };
    }

    this.state = GAME_STATES.MENU;
    this.currentLevelIndex = 0;
    this.levelElapsed = 0;

    this.sound = new SoundManager();
    this.controls = new Controls(canvas, {
      onKeyAction: (key, event) => this._handleKeyAction(key, event),
      isGameplayActive: () => this.state === GAME_STATES.PLAYING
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
    this.floatingObstacles = [];
    this.chains = [];
    this.entities = [];
    this.entityMap = new Map();
    this.collisions = [];
    this._collisionAudioCooldown = 0;
    this._wakeSplashCooldown = 0;
    this._dockedBerthIds = new Set();

    // Capstan selection, chain-link mode & drag interaction state
    this.selectedCapstan = null;
    this.connectMode = false;
    this.berthHoldTimer = 0;
    this.berthHoldDuration = 1.5;
    this.levelCompleted = false;
    this.levelFailed = false;
    this.fogTimeRemaining = null;
    this.energyLimit = null;
    this.energyRemaining = null;
    this.collisionsCount = 0;
    this.wrongDockTimer = 0;
    this.overloadSeconds = 0;
    this.liveScore = 0;
    this.tutorial = {
      active: false,
      dismissed: false,
      step: 1,
      rotatedAmount: 0
    };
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

    this._resizeObserver = null;
    this._onResize = () => this.handleResize();
    this._onOrientationChange = () => setTimeout(() => this.handleResize(), 120);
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
    window.addEventListener('orientationchange', this._onOrientationChange);
    document.addEventListener('visibilitychange', this._onVisibilityChange);

    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this._resizeObserver = new ResizeObserver(() => this.handleResize());
      this._resizeObserver.observe(this.canvas.parentElement);
    }

    this.update(0);
    this.render();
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
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    this.controls.detach();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onOrientationChange);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }

  /**
   * Transition engine state without reloading the browser.
   * @param {string} nextState
   * @param {{ syncUI?: boolean, silent?: boolean }} [options]
   */
  setState(nextState, { syncUI = true, silent = false } = {}) {
    if (!VALID_STATES.has(nextState)) return;
    if (nextState !== GAME_STATES.PLAYING) {
      this.connectMode = false;
    }
    this.state = nextState;
    if (syncUI) {
      this.ui.showScreen(nextState, { silent });
    }
    if (nextState === GAME_STATES.COMPLETED) {
      this.effects.startFinalVictoryAnimation(
        this.level,
        this.barges,
        Boolean(this.level?.isFinal)
      );
    } else {
      this.effects.stopFinalVictoryAnimation();
    }
    this.sound.updateOceanAmbience(nextState === GAME_STATES.PLAYING, this.level?.weather?.waveAmp ?? 1);
    if (nextState === GAME_STATES.PLAYING) {
      this._syncCapstanDock();
      this._syncTutorialUI();
      this.ui.updateEnergy(this.energyRemaining, this.energyLimit);
    } else {
      this.ui.updateTutorialBanner(null);
      if (nextState !== GAME_STATES.PAUSED) {
        this.ui.updateEnergy(null, null);
      }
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
    this.connectMode = false;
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
   * Load level geometry and instantiate reusable GameObject & AnchorChain instances.
   * @param {number} index
   */
  loadLevel(index = 0) {
    this.currentLevelIndex = index;
    const template = getLevel(index);
    this.level = structuredClone(template);
    this.levelElapsed = 0;
    this.berthHoldTimer = 0;
    this.levelCompleted = false;
    this.levelFailed = false;
    const rawLimit =
      typeof this.level.timeLimit === 'number'
        ? this.level.timeLimit
        : typeof this.level.fogDeadline === 'number'
          ? this.level.fogDeadline
          : null;
    this.fogTimeRemaining = rawLimit;
    this.energyLimit = typeof this.level.energyLimit === 'number' ? this.level.energyLimit : null;
    this.energyRemaining = this.energyLimit;
    this.collisionsCount = 0;
    this.wrongDockTimer = 0;
    this.overloadSeconds = 0;
    this.liveScore = 0;
    this._collisionAudioCooldown = 0;
    this._wakeSplashCooldown = 0;
    this._dockedBerthIds = new Set();
    this.effects.stopFinalVictoryAnimation();
    this.effects._splashes = [];
    this.collisions = [];
    this.connectMode = false;
    this.entityMap.clear();
    this._clearDragState();

    this.capstans = this.level.capstans.map((cfg) => {
      const capstan = new Capstan(cfg);
      this.entityMap.set(capstan.id, capstan);
      return capstan;
    });

    this.barges = this.level.barges.map((cfg) => {
      const barge = new Barge(cfg);
      barge.targetBerthId = cfg.targetBerthId ?? null;
      barge.startX = barge.x;
      barge.startY = barge.y;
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

    this.floatingObstacles = (this.level.floatingObstacles ?? []).map((cfg, i) => {
      const obs = new FloatingObstacle({ id: cfg.id ?? `float-${i}`, ...cfg });
      this.entityMap.set(obs.id, obs);
      return obs;
    });

    this.entities = [
      ...this.rocks,
      ...this.buoys,
      ...this.floatingObstacles,
      ...this.barges,
      ...this.capstans
    ];
    this.chains = this.physics.initializeChains(this.level.chains, this.entityMap);
    this.effects._currentOffsets?.clear();

    // Configure interactive tutorial when enabled (Level 1)
    const hasTutorial = Boolean(this.level.tutorialEnabled);
    this.tutorial = {
      active: hasTutorial,
      dismissed: false,
      step: 1,
      rotatedAmount: 0
    };

    // Start Level 1 tutorial with Node A2 selected so Step 1 teaches selecting Node A1
    const initialCapstan =
      hasTutorial && this.capstans.length > 1
        ? this.capstans[1]
        : this.capstans[0] ?? null;
    this.selectCapstan(initialCapstan);
    this._syncTutorialUI();

    this.ui.applyHudConfig(this.level);
    this.ui.updateEnergy(this.energyRemaining, this.energyLimit);
    this._syncRealTimeHud();
    this._syncBargeProgress();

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
    this._syncCapstanDock();
  }

  /**
   * Validate and create a dynamic anchor-chain connection between two endpoints.
   * @param {object} fromRef
   * @param {object} toRef
   * @returns {{ valid: boolean, reason: string, chain: AnchorChain | null }}
   */
  connectChain(fromRef, toRef) {
    const check = this.physics.validateChainConnection(
      fromRef,
      toRef,
      this.chains,
      this.entityMap,
      this.level
    );

    if (!check.valid) {
      this.sound.playRatchetBlocked();
      this.selectedCapstan?.showNotice(check.reason);
      return { valid: false, reason: check.reason, chain: null };
    }

    const chain = new AnchorChain(
      {
        id: `chain-${Date.now()}-${this.chains.length}`,
        from: fromRef,
        to: toRef,
        sag: 18
      },
      this.entityMap
    );
    this.chains.push(chain);
    this.sound.playNodeMove();
    this.selectedCapstan?.showNotice('CHAIN LINKED');
    this._syncCapstanDock();
    return { valid: true, reason: check.reason, chain };
  }

  /**
   * Detach the most recently added chain attached to a capstan node.
   * @param {Capstan} capstan
   * @returns {boolean}
   */
  disconnectCapstanChain(capstan) {
    if (!capstan) return false;
    for (let i = this.chains.length - 1; i >= 0; i--) {
      const chain = this.chains[i];
      if (
        (chain.from?.type === 'capstan' && chain.from.id === capstan.id) ||
        (chain.to?.type === 'capstan' && chain.to.id === capstan.id)
      ) {
        this.chains.splice(i, 1);
        capstan.showNotice('CHAIN UNLINKED');
        this.sound.playClick();
        this._syncCapstanDock();
        return true;
      }
    }
    capstan.showNotice('NO CHAIN');
    this.sound.playRatchetBlocked();
    return false;
  }

  /**
   * Execute a capstan control action from the HUD dock or keyboard.
   * @param {'rotate-cw'|'rotate-ccw'|'toggle-ratchet'|'toggle-chain'|'cycle-lug'|'toggle-connect'|'detach-chain'|'next-node'} action
   */
  handleCapstanAction(action) {
    if (this.state !== GAME_STATES.PLAYING) return;
    const capstan = this.selectedCapstan ?? this.capstans[0] ?? null;
    if (!capstan) return;

    if (action === 'dismiss-tutorial') {
      this.tutorial.dismissed = true;
      this.tutorial.active = false;
      this._syncTutorialUI();
      this.sound.playClick();
      return;
    }

    if (action === 'next-node' && this.capstans.length > 0) {
      const idx = this.capstans.indexOf(capstan);
      const next = this.capstans[(idx + 1) % this.capstans.length];
      this.connectMode = false;
      this.selectCapstan(next);
      this.sound.playClick();
      return;
    }

    if (action === 'toggle-connect') {
      this.connectMode = !this.connectMode;
      this.sound.playClick();
      this.ui.setStatus({
        hint: this.connectMode
          ? 'Link Mode: Click a barge or another capstan node to attach chain'
          : `${this.level.name} — Drag capstan ring to rotate, center to move, P to Pause`
      });
      this._syncCapstanDock();
      return;
    }

    if (action === 'detach-chain') {
      this.connectMode = false;
      this.disconnectCapstanChain(capstan);
      return;
    }

    if (action === 'rotate-cw') {
      this._rotateCapstan(capstan, capstan.toothStep);
    } else if (action === 'rotate-ccw') {
      this._rotateCapstan(capstan, -capstan.toothStep);
    } else if (action === 'toggle-ratchet-engage') {
      capstan.toggleRatchetEngaged();
      this.sound.playClick();
    } else if (action === 'toggle-ratchet') {
      capstan.toggleRatchetDirection();
      this.sound.playClick();
    } else if (action === 'force-up') {
      capstan.adjustPullPower(0.15);
      this.sound.playClick();
    } else if (action === 'force-down') {
      capstan.adjustPullPower(-0.15);
      this.sound.playClick();
    } else if (action === 'toggle-chain') {
      capstan.toggleChainMode();
      this.sound.playClick();
    } else if (action === 'cycle-lug') {
      const slot = capstan.cycleAttachmentSlot();
      this._assignCapstanChainSlot(capstan, slot);
      this.sound.playClick();
    }

    this._syncCapstanDock();
  }

  handleResize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const rawW = rect.width > 16 ? rect.width : window.innerWidth || 1200;
    const rawH = rect.height > 16 ? rect.height : Math.max(320, (window.innerHeight || 720) - 110);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, Math.floor(rawW));
    this.height = Math.max(1, Math.floor(rawH));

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
   * Main requestAnimationFrame loop with clamped delta-time step and error guard.
   * @param {number} timestamp
   */
  loop(timestamp) {
    try {
      if (this.width <= 16 || this.height <= 16) {
        this.handleResize();
      }
      const rawDt = (timestamp - this.lastTimestamp) / 1000;
      const dt = Math.max(0, Math.min(rawDt, 0.05));
      this.lastTimestamp = timestamp;

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame((ts) => this.loop(ts));
    } catch (err) {
      this._reportFatalError(err);
    }
  }

  _reportFatalError(err) {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    const msg = err?.message || String(err);
    if (typeof window !== 'undefined' && typeof window.__showFresnelError === 'function') {
      window.__showFresnelError(
        'Runtime Rendering Error',
        msg,
        'Reload the page or inspect browser console for details.'
      );
    }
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

    this.effects.update(dt, this.level.currents, this.level);
    if (this.state === GAME_STATES.PLAYING && this.effects.consumeThunderTrigger()) {
      this.sound.playThunder();
    }

    // Rotate coastal lighthouse Fresnel optic via delta time
    const lh = this.level.lighthouse;
    lh.beamAngle = (lh.beamAngle + lh.beamSpeed * dt) % (Math.PI * 2);

    // Step ocean currents, wind, chains, floating obstacles, barge momentum/drag/friction, and collisions
    this.collisions = this.physics.step(dt, {
      level: this.level,
      capstans: this.capstans,
      barges: this.barges,
      rocks: this.rocks,
      buoys: this.buoys,
      floatingObstacles: this.floatingObstacles,
      chains: this.chains,
      entityMap: this.entityMap,
      elapsed: this.effects.elapsed
    });

    if (this._collisionAudioCooldown > 0) {
      this._collisionAudioCooldown = Math.max(0, this._collisionAudioCooldown - dt);
    }
    if (this._wakeSplashCooldown > 0) {
      this._wakeSplashCooldown = Math.max(0, this._wakeSplashCooldown - dt);
    }

    if (this.state === GAME_STATES.PLAYING) {
      this.sound.updateOceanAmbience(true, this.level.weather?.waveAmp ?? 1);

      const impact = this.collisions.find(
        (c) =>
          c.type === 'barge-floating' ||
          c.type === 'barge-rock' ||
          c.type === 'barge-land' ||
          c.type === 'barge-capstan' ||
          c.type === 'barge-barge'
      );
      if (impact) {
        if (this._collisionAudioCooldown <= 0) {
          if (impact.type === 'barge-floating' || impact.type === 'barge-rock' || impact.type === 'barge-land') {
            this.collisionsCount += 1;
          }
          this.sound.playCollision(1.0);
          const sx = impact.point?.x ?? impact.a?.x ?? 0;
          const sy = impact.point?.y ?? impact.a?.y ?? 0;
          this.effects.spawnSplash(sx, sy, 1.15);
          this._collisionAudioCooldown = 0.55;
        }
      }

      // Bow spray splashes & barge movement audio when moving briskly
      if (this._wakeSplashCooldown <= 0) {
        let fastest = 0;
        for (const barge of this.barges) {
          const spd = barge.getSpeed?.() ?? 0;
          if (spd > fastest) fastest = spd;
          if (spd > 18) {
            const bow = barge.getBowPoint();
            this.effects.spawnSplash(bow.x, bow.y, 0.52);
          }
        }
        if (fastest > 14) {
          this.sound.playBargeWake(fastest);
          this._wakeSplashCooldown = 0.34;
        }
      }

      if (this.physics.sharedCapacityState?.overloaded) {
        this.overloadSeconds += dt;
      }

      this._syncCapstanDock();
      const progressMetrics = this._syncBargeProgress();

      // Detect newly docked barges for berth bell audio & water splash ring
      const nextDocked = new Set();
      for (const b of this.barges) {
        const berth = getAssignedBerth(b, this.level.harbor);
        if (berth && pointInRect(b, berth)) {
          nextDocked.add(berth.id);
          if (!this._dockedBerthIds.has(berth.id)) {
            this.sound.playDockingSuccess();
            this.effects.spawnSplash(b.x, b.y, 1.05);
          }
        }
      }
      this._dockedBerthIds = nextDocked;
      this._updateTutorial();
      this._checkBerthWinCondition(dt);
      this._checkLoseConditions(dt, progressMetrics);
      this._syncRealTimeHud(progressMetrics);
    }

    this.controls.consumeFrameEvents();
  }

  /**
   * Render all coastal environment layers, reusable game objects, dynamic chains, and effects.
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

    // 5. Dynamic target indicators, docking glow & berth docking progress
    this.effects.renderTargetIndicators(ctx, this.level, this.capstans);
    if (this.berthHoldTimer > 0 || this._dockedBerthIds.size > 0) {
      this.effects.renderBerthHoldProgress(
        ctx,
        getAllBerths(this.level.harbor),
        this.berthHoldTimer / this.berthHoldDuration,
        this._dockedBerthIds
      );
    }

    // 6. Anchor buoys, drifting floating hazards & simulated multi-segment anchor chains
    this.effects.renderAnchorBuoys(ctx, this.buoys);
    this.effects.renderFloatingObstacles(ctx, this.floatingObstacles);
    this.effects.renderAnchorChains(ctx, this._resolveChainSegments());
    if (this.state === GAME_STATES.PLAYING && this.connectMode) {
      this.effects.renderChainConnectionPreview(ctx, this._getChainConnectionPreview());
    }

    // 7. Heavy cargo barges & ocean water splashes
    for (const barge of this.barges) {
      barge.render(ctx);
    }
    this.effects.renderWaterSplashes(ctx);

    // 8. Beacon-prism capstans
    for (const capstan of this.capstans) {
      capstan.render(ctx);
    }

    // 8b. Interactive tutorial spotlight ring
    if (this.state === GAME_STATES.PLAYING && this.tutorial.active && !this.tutorial.dismissed) {
      this.effects.renderTutorialHighlight(ctx, this._getTutorialHighlight());
    }

    // 9. Animated sea-fog bands & visibility reduction (inactive on Level 1)
    this.effects.renderSeaFog(ctx, viewBounds, this.level, this.capstans);

    // 10. Coastal lighthouse (visible landmark above sea fog)
    this.effects.renderLighthouse(ctx, this.level.lighthouse);

    // 11. Atmospheric lighting, lighthouse beacon rays & dock lantern navigation clues
    this.effects.renderAtmosphericLighting(ctx, this.level, this.capstans);

    // 12. Animated storm clouds, wind rain squalls & lightning bolts (Level 4+)
    this.effects.renderStormEffects(ctx, viewBounds, this.level);

    // 13. Final Level 5 Victory Celebration Lightshow
    this.effects.renderFinalVictoryAnimation(ctx, viewBounds, this.level, this.capstans, this.barges);

    ctx.restore();

    // 10. Screen-space twilight vignette & subtle pointer reticle
    this.effects.renderVignette(ctx, this.width, this.height);
    this._renderPointerMarker(ctx);
  }

  /**
   * Apply ratchet-checked rotation to a capstan and dynamically move attached chains.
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
    } else if (Math.abs(res.appliedDelta) > 0.005) {
      this.sound.playCapstanRotate();
    }

    if (this.energyRemaining !== null && !this.levelCompleted && !this.levelFailed) {
      const overloadPenalty = this.physics.sharedCapacityState?.overloaded ? 1.55 : 1.0;
      const energyCost =
        Math.abs(res.appliedDelta) * (0.28 + capstan.currentTension * 0.52) * overloadPenalty;
      this.energyRemaining = Math.max(0, this.energyRemaining - energyCost);
      this.ui.updateEnergy(this.energyRemaining, this.energyLimit);
    }

    if (this.tutorial.active && capstan.id === (this.capstans[0]?.id ?? '')) {
      this.tutorial.rotatedAmount += Math.abs(res.appliedDelta);
    }

    if (res.chainDelta !== 0) {
      let adjusted = false;
      let peakTension = 0;
      for (const chain of this.chains) {
        const attached =
          (chain.from?.type === 'capstan' && chain.from.id === capstan.id) ||
          (chain.to?.type === 'capstan' && chain.to.id === capstan.id);
        if (!attached) continue;

        chain.adjustLength(res.chainDelta, capstan.id);
        adjusted = true;
        peakTension = Math.max(peakTension, chain.tension ?? 0);
      }
      if (adjusted) {
        this.sound.playChainMove(peakTension);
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
    for (const chain of this.chains) {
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

  /**
   * Build live preview info for connectMode.
   * @returns {{ p1: {x:number,y:number}, p2: {x:number,y:number}, valid: boolean, reason: string, targetRef: object | null } | null}
   */
  _getChainConnectionPreview() {
    const cap = this.selectedCapstan;
    if (!cap || !this.controls.pointer.active) return null;

    const fromRef = { type: 'capstan', id: cap.id, slot: cap.activeSlot };
    const p1 = resolveChainEndpoint(fromRef, this.entityMap);
    if (!p1) return null;

    const { worldX, worldY } = this.controls.pointer;
    const targetRef = this._pickConnectionTarget(worldX, worldY);
    if (targetRef) {
      const p2 = resolveChainEndpoint(targetRef, this.entityMap);
      const check = this.physics.validateChainConnection(
        fromRef,
        targetRef,
        this.chains,
        this.entityMap,
        this.level
      );
      return { p1, p2: p2 ?? { x: worldX, y: worldY }, valid: check.valid, reason: check.reason, targetRef };
    }

    return {
      p1,
      p2: { x: worldX, y: worldY },
      valid: false,
      reason: 'SELECT BARGE OR NODE',
      targetRef: null
    };
  }

  /**
   * Pick a barge cleat, capstan lug, or buoy under world coordinates.
   * @param {number} worldX
   * @param {number} worldY
   * @returns {object | null}
   */
  _pickConnectionTarget(worldX, worldY) {
    for (const barge of this.barges) {
      if (!barge.containsPoint(worldX, worldY)) continue;
      const bow = barge.getBowPoint();
      const stern = barge.getSternPoint();
      const dBow = Math.hypot(worldX - bow.x, worldY - bow.y);
      const dStern = Math.hypot(worldX - stern.x, worldY - stern.y);
      return { type: dBow <= dStern ? 'bargeBow' : 'bargeStern', id: barge.id };
    }

    for (const cap of this.capstans) {
      if (cap.containsPoint(worldX, worldY)) {
        return { type: 'capstan', id: cap.id, slot: cap.activeSlot };
      }
    }

    for (const buoy of this.buoys) {
      if (buoy.containsPoint(worldX, worldY)) {
        return { type: 'buoy', id: buoy.id };
      }
    }

    return null;
  }

  _handleCapstanPointer() {
    const { worldX, worldY, justPressed, down, justReleased, isTouch } = this.controls.pointer;
    const lugHitRadius = isTouch ? 24 : 16;

    if (justPressed && this.connectMode && this.selectedCapstan) {
      const targetRef = this._pickConnectionTarget(worldX, worldY);
      if (targetRef) {
        const fromRef = {
          type: 'capstan',
          id: this.selectedCapstan.id,
          slot: this.selectedCapstan.activeSlot
        };
        const result = this.connectChain(fromRef, targetRef);
        if (result.valid) {
          this.connectMode = false;
          this._syncCapstanDock();
        }
      } else {
        this.connectMode = false;
        this._syncCapstanDock();
      }
      return;
    }

    if (justPressed) {
      if (this.selectedCapstan) {
        const distFromSelected = Math.hypot(
          worldX - this.selectedCapstan.x,
          worldY - this.selectedCapstan.y
        );
        // Reserve inner drum core for center-drag repositioning; perimeter lugs switch attachment slot
        if (distFromSelected >= this.selectedCapstan.radius * 0.9) {
          const lugSlot = this.selectedCapstan.findAttachmentSlotAt(worldX, worldY, lugHitRadius);
          if (lugSlot !== null) {
            this.selectedCapstan.activeSlot = lugSlot;
            this.selectedCapstan.showNotice(`LUG #${lugSlot + 1}`);
            this._assignCapstanChainSlot(this.selectedCapstan, lugSlot);
            this.sound.playClick();
            this._syncCapstanDock();
            return;
          }
        }

        if (this.selectedCapstan.isPointOnRotationRing(worldX, worldY, isTouch)) {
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

      const hitCapstan = this.capstans.find((c) => {
        if (c.containsPoint(worldX, worldY)) return true;
        return isTouch && Math.hypot(worldX - c.x, worldY - c.y) <= c.radius * 1.75;
      });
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
            rocks: this.rocks,
            floatingObstacles: this.floatingObstacles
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

  _triggerGameOver(title, reason, kicker = 'GAME OVER') {
    if (this.levelCompleted || this.levelFailed) return;
    this.levelFailed = true;
    this._clearDragState();
    this.sound.playFailed();
    this.setState(GAME_STATES.FAILED, { syncUI: false });
    this.ui.failCurrentLevel(reason, title, kicker);
  }

  _checkLoseConditions(dt, progressMetrics = {}) {
    if (this.levelCompleted || this.levelFailed) return;

    const rules = this.level.loseConditions ?? {};

    // 1. Operating energy depletion (Level 5)
    if (this.energyRemaining !== null) {
      let activeLoad = 0;
      for (const ch of this.chains) {
        if ((ch.from?.type === 'capstan' || ch.to?.type === 'capstan') && (ch.tension ?? 0) > 0.08) {
          activeLoad += ch.tension;
        }
      }
      const overloadMult = this.physics.sharedCapacityState?.overloaded ? 1.45 : 0.45;
      this.energyRemaining = Math.max(0, this.energyRemaining - activeLoad * overloadMult * dt);
      this.ui.updateEnergy(this.energyRemaining, this.energyLimit);

      if (this.energyRemaining <= 0) {
        this._triggerGameOver(
          'Operating Energy Exhausted',
          'Operating energy was exhausted before all three barges moored in their assigned slips.',
          'ENERGY DEPLETED'
        );
        return;
      }
    }

    // 2. Countdown timer / fog deadline expiry (Levels 2, 4, 5)
    if (this.fogTimeRemaining !== null) {
      this.fogTimeRemaining = Math.max(0, this.fogTimeRemaining - dt);
      if (this.fogTimeRemaining <= 0) {
        const title = this.level.deadlineLabel
          ? `${this.level.deadlineLabel} Expired`
          : 'Fog Deadline Expired';
        const reason = this.level.storm?.enabled
          ? 'The storm overwhelmed the harbor channel before the barge reached BERTH 04.'
          : this.level.isFinal
            ? 'The master harbor timer expired before all three barges moored.'
            : 'Sea fog closed over the harbor channel before docking completed.';
        this._triggerGameOver(title, reason, 'TIME EXPIRED');
        return;
      }
    }

    // 3. Critical barge exits playable sector boundary
    if (rules.boundaryExit !== false) {
      const escaped = this.barges.find((b) => isBargeOutOfBounds(b, this.level.worldSize));
      if (escaped) {
        this._triggerGameOver(
          'Vessel Beyond Boundary',
          `${escaped.name} drifted outside the playable harbor sector.`,
          'BOUNDARY LOST'
        );
        return;
      }
    }

    // 4. Level-specific hull breach / collision limit
    if (typeof rules.maxCollisions === 'number' && this.collisionsCount >= rules.maxCollisions) {
      this._triggerGameOver(
        rules.specificLabel ?? 'Hull Breached',
        rules.specificReason ?? 'Excessive reef and debris impacts disabled the vessel.',
        'HULL BREACHED'
      );
      return;
    }

    // 5. Level-specific wrong-berth dwell failure (multi-berth levels)
    if (typeof rules.maxWrongDockHold === 'number') {
      if (progressMetrics.anyWrongDock) {
        this.wrongDockTimer += dt;
        if (this.wrongDockTimer >= rules.maxWrongDockHold) {
          this._triggerGameOver(
            rules.specificLabel ?? 'Berth Misassignment Lockout',
            rules.specificReason ?? 'A barge remained stranded in the wrong assigned dock.',
            'WRONG BERTH'
          );
          return;
        }
      } else {
        this.wrongDockTimer = 0;
      }
    }
  }

  /**
   * Check whether all barges remain steadily inside their assigned target berth zones to win the level.
   * @param {number} dt
   */
  _checkBerthWinCondition(dt) {
    if (this.levelCompleted || this.levelFailed || this.barges.length === 0) return;
    if (getAllBerths(this.level.harbor).length === 0) return;

    const allInside = areAllBargesDocked(this.barges, this.level.harbor);
    if (allInside) {
      this.berthHoldTimer += dt;
      if (this.berthHoldTimer >= this.berthHoldDuration) {
        this.levelCompleted = true;
        this.berthHoldTimer = this.berthHoldDuration;
        this.ui.completeCurrentLevel({
          timeRemaining: this.fogTimeRemaining,
          energyRemaining: this.energyRemaining,
          elapsed: this.levelElapsed,
          dockedCount: this.barges.length,
          totalBarges: this.barges.length,
          collisionsCount: this.collisionsCount,
          overloadSeconds: this.overloadSeconds
        });
      }
    } else if (this.berthHoldTimer > 0) {
      this.berthHoldTimer = Math.max(0, this.berthHoldTimer - dt * 0.6);
    }
  }

  /**
   * Advance the 7-step interactive Level 1 tutorial as the player completes each action.
   */
  _updateTutorial() {
    if (!this.tutorial.active || this.tutorial.dismissed) return;

    const primary = this.capstans[0];
    const barge = this.barges[0];
    if (!primary || !barge) return;

    const bargeChain = this.chains.find(
      (c) =>
        (c.from?.id === barge.id || c.to?.id === barge.id) &&
        (c.from?.type === 'capstan' || c.to?.type === 'capstan')
    );

    const prevStep = this.tutorial.step;
    let guard = 0;
    while (guard++ < 7) {
      const s = this.tutorial.step;
      if (s === 1 && this.selectedCapstan?.id === primary.id) {
        this.tutorial.step = 2;
      } else if (s === 2 && primary.ratchetEngaged) {
        this.tutorial.step = 3;
      } else if (s === 3 && this.tutorial.rotatedAmount >= 0.25) {
        this.tutorial.step = 4;
      } else if (s === 4 && Boolean(bargeChain)) {
        this.tutorial.step = 5;
      } else if (s === 5 && bargeChain && bargeChain.tension >= 0.12) {
        this.tutorial.step = 6;
      } else if (s === 6 && barge.x >= 725) {
        this.tutorial.step = 7;
      } else {
        break;
      }
    }

    if (this.tutorial.step !== prevStep) {
      this._syncTutorialUI();
    }
  }

  _syncTutorialUI() {
    if (!this.tutorial.active || this.tutorial.dismissed) {
      this.ui.updateTutorialBanner(null);
      return;
    }

    const steps = {
      1: {
        title: 'Inspect the Capstan',
        text: 'Click or tap Node A1 at the harbor dock (or press Next Node) to select the main winch.'
      },
      2: {
        title: 'Engage the Ratchet',
        text: 'Press Spacebar (or tap Ratchet: ON) to lock the ratchet pawl against back-slip.'
      },
      3: {
        title: 'Rotate the Capstan',
        text: 'Turn Node A1 clockwise with Right Arrow, dragging its outer ring, or holding ↻ CW.'
      },
      4: {
        title: 'Connect the Anchor Chain',
        text: 'Tap "Link Chain" then click MV HARBORLIGHT to attach Node A1 to the cargo barge.'
      },
      5: {
        title: 'Generate Chain Tension',
        text: 'Rotate Node A1 clockwise (Haul) until the slack anchor chain pulls taut.'
      },
      6: {
        title: 'Haul Against the Current',
        text: 'Keep hauling (use W/S or +/- Force if needed) to pull MV HARBORLIGHT East into BERTH 01!'
      },
      7: {
        title: 'Secure the Target Dock',
        text: 'Bring MV HARBORLIGHT inside BERTH 01 and hold steady for 1.5s to complete Level 1.'
      }
    };

    const meta = steps[this.tutorial.step] ?? steps[7];
    this.ui.updateTutorialBanner({
      active: true,
      stepNumber: this.tutorial.step,
      totalSteps: 7,
      title: meta.title,
      text: meta.text
    });
  }

  _getTutorialHighlight() {
    const s = this.tutorial.step;
    const primary = this.capstans[0];
    const barge = this.barges[0];
    const berth = this.level.harbor?.berthZone;

    if (s <= 3 || s === 5) {
      if (!primary) return null;
      const labels = {
        1: 'CLICK NODE A1',
        2: 'PRESS SPACE / RATCHET',
        3: 'ROTATE CW',
        5: 'HAUL TAUT'
      };
      return { x: primary.x, y: primary.y, radius: primary.radius * 1.6, label: labels[s] };
    }
    if (s === 4 && barge) {
      return {
        x: barge.x,
        y: barge.y,
        radius: barge.length * 0.55,
        label: this.connectMode ? 'CLICK BARGE TO LINK' : 'TAP LINK CHAIN → BARGE'
      };
    }
    if ((s === 6 || s === 7) && berth) {
      return {
        x: berth.x + berth.width * 0.5,
        y: berth.y + berth.height * 0.5,
        radius: 56,
        label: 'TARGET: BERTH 01'
      };
    }
    return null;
  }

  _syncCapstanDock() {
    const cap = this.selectedCapstan;
    let chainState = 'slack';
    if (cap) {
      for (const ch of this.chains) {
        const linked =
          (ch.from?.type === 'capstan' && ch.from.id === cap.id) ||
          (ch.to?.type === 'capstan' && ch.to.id === cap.id);
        if (!linked) continue;
        if (ch.state === 'high-tension') {
          chainState = 'high-tension';
          break;
        }
        if (ch.state === 'taut') {
          chainState = 'taut';
        }
      }
    }
    this.ui.updateCapstanDock(cap, {
      chainState,
      connecting: this.connectMode,
      capacityState: this.physics.sharedCapacityState
    });
  }

  _syncBargeProgress() {
    const berths = getAllBerths(this.level.harbor);
    const items = this.barges
      .map((barge) => {
        const berth = getAssignedBerth(barge, this.level.harbor);
        if (!berth) return null;
        const bx = berth.x + berth.width * 0.5;
        const by = berth.y + berth.height * 0.5;
        const startDist = Math.max(
          1,
          Math.hypot(bx - (barge.startX ?? barge.x), by - (barge.startY ?? barge.y))
        );
        const curDist = Math.hypot(bx - barge.x, by - barge.y);
        const docked = pointInRect(barge, berth);
        const wrongDock = !docked && berths.some((b) => b.id !== berth.id && pointInRect(barge, b));
        return {
          id: barge.id,
          name: barge.name,
          color: berth.color ?? (barge.id === 'barge-alpha' ? '#f6c95d' : '#38bdf8'),
          berthLabel: berth.label ?? 'BERTH',
          progress: docked ? 1 : Math.max(0, Math.min(1, 1 - curDist / startDist)),
          docked,
          wrongDock,
          speedKt: Math.round(barge.getSpeed?.() ?? 0),
          colliding: Boolean(barge.colliding)
        };
      })
      .filter(Boolean);

    const dockedCount = items.filter((i) => i.docked).length;
    const anyWrongDock = items.some((i) => i.wrongDock);
    const avgProgress =
      items.length > 0 ? items.reduce((sum, i) => sum + i.progress, 0) / items.length : 0;

    this.ui.updateBargeProgress(items, {
      label: this.level.hudConfig?.objectiveLabel ?? '',
      dockedCount,
      totalCount: items.length
    });

    return { dockedCount, totalBarges: items.length, avgProgress, anyWrongDock };
  }

  _syncRealTimeHud(progressMetrics = { dockedCount: 0, totalBarges: 1, avgProgress: 0 }) {
    const cfg = this.level.hudConfig ?? {};
    const timerLabel = cfg.timerLabel ?? this.level.deadlineLabel ?? 'Timer';

    if (this.fogTimeRemaining !== null) {
      const severity =
        this.fogTimeRemaining <= 15 ? 'danger' : this.fogTimeRemaining <= 30 ? 'warn' : 'normal';
      this.ui.setTimerSeverity(severity);
      this.ui.setStatus({
        timer: `${timerLabel}: ${this._formatCountdown(this.fogTimeRemaining)}`
      });
    } else {
      this.ui.setTimerSeverity('normal');
      this.ui.setStatus({
        timer: `${timerLabel}: ${this._formatCountdown(this.levelElapsed)}`
      });
    }

    // Live ocean current direction + optional storm wind readout
    const refBarge = this.barges[0];
    const flow = refBarge
      ? sampleOceanCurrentAt(refBarge.x, refBarge.y, this.level.currents, this.effects.elapsed)
      : { vx: 0, vy: 0 };
    const flowSpd = Math.hypot(flow.vx, flow.vy);
    let currentDir = 'CALM';
    if (flowSpd >= 1.5) {
      const norm = ((Math.atan2(flow.vy, flow.vx) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const oct = Math.round(norm / (Math.PI / 4)) % 8;
      currentDir = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][oct];
    }
    const windState = this.physics.windState;
    const baseCurText = `Current: ${currentDir} ${Math.round(flowSpd)}kt`;
    this.ui.setStatus({
      current:
        cfg.showWind && windState?.enabled
          ? `${baseCurText} · Wind ${windState.compass} ${Math.round(windState.speed)}kt`
          : baseCurText
    });

    // Live fog visibility %
    const berths = getAllBerths(this.level.harbor);
    const primaryBerth = berths[0] ?? null;
    const vis =
      primaryBerth && this.level.fog?.enabled
        ? computeTargetVisibility(
            primaryBerth.x + primaryBerth.width * 0.5,
            primaryBerth.y + primaryBerth.height * 0.5,
            this.level,
            this.capstans,
            this.effects.elapsed
          )
        : null;

    if (vis) {
      const visPct = Math.round(vis.visibility * 100);
      this.ui.setFogSeverity(vis.obscured ? 'warn' : 'normal');
      this.ui.setStatus({
        fog: vis.obscured ? `Visibility: ${visPct}% (OBSCURED)` : `Visibility: ${visPct}%`
      });
    } else {
      this.ui.setFogSeverity('normal');
      this.ui.setStatus({ fog: 'Visibility: 100% Clear' });
    }

    // Real-time player score estimate
    const scoring = calculateLevelScore({
      level: this.level,
      elapsed: this.levelElapsed,
      timeRemaining: this.fogTimeRemaining,
      energyRemaining: this.energyRemaining,
      energyLimit: this.energyLimit,
      dockedCount: progressMetrics.dockedCount,
      totalBarges: progressMetrics.totalBarges,
      avgProgress: progressMetrics.avgProgress,
      collisionsCount: this.collisionsCount,
      overloadSeconds: this.overloadSeconds,
      completed: this.levelCompleted
    });
    this.liveScore = scoring.liveScore;
    this.ui.setStatus({ score: `Score: ${this.liveScore}` });
  }

  _formatCountdown(seconds) {
    const clamped = Math.max(0, Math.ceil(seconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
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
      if (
        this.state === GAME_STATES.PLAYING ||
        this.state === GAME_STATES.PAUSED ||
        this.state === GAME_STATES.FAILED
      ) {
        this.restart();
      }
      return;
    }

    if (key === 'space' && this.state === GAME_STATES.PLAYING) {
      this.handleCapstanAction('toggle-ratchet-engage');
      return;
    }

    if (key === 'w' && this.state === GAME_STATES.PLAYING) {
      this.handleCapstanAction('force-up');
      return;
    }

    if (key === 's' && this.state === GAME_STATES.PLAYING) {
      this.handleCapstanAction('force-down');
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
      if (this.connectMode) {
        this.connectMode = false;
        this._syncCapstanDock();
      } else if (this.state === GAME_STATES.PLAYING) {
        this.pause();
      } else if (this.state !== GAME_STATES.MENU) {
        this.setState(GAME_STATES.MENU);
      }
    }
  }

  /**
   * Resolve simulated multi-segment chains, tension, state, and capstan chain mode for rendering.
   * @returns {Array<object>}
   */
  _resolveChainSegments() {
    return this.chains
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
          sag: chain.sag ?? 18,
          tension: chain.tension ?? 0,
          state: chain.state ?? 'slack',
          nodes: chain.nodes ?? null,
          phaseOffset: chain.phaseOffset ?? 0,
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
  const bootFresnelCapstan = () => {
    if (window.__fresnelGameBooted) return;
    try {
      const canvas = document.getElementById('game-canvas');
      if (!canvas) {
        throw new Error('Required <canvas id="game-canvas"> element was not found.');
      }
      const game = new Game(canvas);
      game.init();
      window.__fresnelGameBooted = true;
      window.__fresnelGame = game;
    } catch (err) {
      if (typeof window.__showFresnelError === 'function') {
        window.__showFresnelError(
          'Game Initialization Failed',
          err?.message || String(err),
          'Verify all script files are served over HTTP and open DevTools console for details.'
        );
      }
    }
  };

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', bootFresnelCapstan, { once: true });
  } else {
    bootFresnelCapstan();
  }
}
