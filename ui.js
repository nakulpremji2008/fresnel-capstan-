/**
 * HUD, Main Menu, 5-Level Selection & Progression, Pause, Instructions, and Settings
 * UI controller for G1167: Fresnel Capstan.
 */

const SETTINGS_STORAGE_KEY = 'g1167_fresnel_capstan_settings';
const PROGRESS_STORAGE_KEY = 'g1167_fresnel_capstan_progress';

export const DEFAULT_SETTINGS = Object.freeze({
  soundEnabled: true,
  soundVolume: 'high',
  oceanAudio: true,
  showCurrents: true,
  showMist: true,
  beamIntensity: 'high'
});

/**
 * Compute star rating (1-3) and numeric score breakdown from completion time,
 * successful deliveries, and energy/operating efficiency.
 * @param {object} params
 * @returns {{ totalScore: number, liveScore: number, stars: number, deliveryBonus: number, timeBonus: number, efficiencyBonus: number, performanceRatio: number }}
 */
export function calculateLevelScore({
  level = null,
  elapsed = 0,
  timeRemaining = null,
  energyRemaining = null,
  energyLimit = null,
  dockedCount = 0,
  totalBarges = 1,
  avgProgress = 0,
  collisionsCount = 0,
  overloadSeconds = 0,
  completed = false
} = {}) {
  const levelNum = level?.number ?? 1;
  const safeTotal = Math.max(1, totalBarges);
  const deliveryRatio = Math.max(0, Math.min(1, dockedCount / safeTotal));
  const deliveryBonus = dockedCount * 400 + (completed ? 200 * levelNum : 0);

  let timeRatio = 1;
  let timeBonus = 0;
  const limit = level?.timeLimit ?? level?.fogDeadline ?? null;
  if (typeof timeRemaining === 'number' && typeof limit === 'number' && limit > 0) {
    timeRatio = Math.max(0, Math.min(1, timeRemaining / limit));
    timeBonus = Math.round(timeRatio * 600);
  } else {
    const parTime = level?.hudConfig?.parTime ?? 100;
    timeRatio = Math.max(0, Math.min(1, 1 - elapsed / (parTime * 1.8)));
    timeBonus = Math.round(timeRatio * 550);
  }

  let efficiencyRatio = 1;
  let efficiencyBonus = 0;
  if (typeof energyLimit === 'number' && energyLimit > 0 && typeof energyRemaining === 'number') {
    efficiencyRatio = Math.max(0, Math.min(1, energyRemaining / energyLimit));
    efficiencyBonus = Math.round(efficiencyRatio * 500);
  } else {
    efficiencyRatio = Math.max(
      0,
      Math.min(1, 1 - collisionsCount * 0.08 - overloadSeconds * 0.04)
    );
    efficiencyBonus = Math.round(efficiencyRatio * 450);
  }

  const totalScore = deliveryBonus + timeBonus + efficiencyBonus;
  const liveScore = completed
    ? totalScore
    : Math.max(
        0,
        Math.round(avgProgress * 350 * safeTotal + deliveryBonus * 0.5 + timeBonus * 0.35 + efficiencyBonus * 0.35)
      );

  const performanceRatio = deliveryRatio * 0.4 + timeRatio * 0.3 + efficiencyRatio * 0.3;
  const stars = !completed ? 0 : performanceRatio >= 0.7 ? 3 : performanceRatio >= 0.42 ? 2 : 1;

  return {
    totalScore,
    liveScore,
    stars,
    deliveryBonus,
    timeBonus,
    efficiencyBonus,
    performanceRatio
  };
}

/**
 * Pure progression tracker for unlocking, scoring, and replaying levels.
 * Initially unlocks only Level 1 (index 0).
 */
export class LevelProgress {
  /**
   * @param {number} totalLevels
   * @param {{ unlockedCount?: number, completedIds?: string[], records?: Record<string, { score: number, stars: number }> }} [initial]
   */
  constructor(totalLevels = 5, initial = {}) {
    this.totalLevels = Math.max(1, totalLevels);
    const count = Number.isInteger(initial.unlockedCount) ? initial.unlockedCount : 1;
    this.unlockedCount = Math.min(this.totalLevels, Math.max(1, count));
    this.completedIds = new Set(Array.isArray(initial.completedIds) ? initial.completedIds : []);
    this.records = initial.records && typeof initial.records === 'object' ? { ...initial.records } : {};
  }

  /**
   * @param {number} index
   * @returns {boolean}
   */
  isUnlocked(index) {
    return index >= 0 && index < this.unlockedCount;
  }

  /**
   * @param {string} levelId
   * @returns {boolean}
   */
  isCompleted(levelId) {
    return this.completedIds.has(levelId);
  }

  /**
   * Persist best score & star rating for a completed level.
   * @param {string} levelId
   * @param {number} score
   * @param {number} stars
   */
  recordScore(levelId, score = 0, stars = 1) {
    if (!levelId) return;
    const prev = this.records[levelId] ?? { score: 0, stars: 0 };
    this.records[levelId] = {
      score: Math.max(prev.score ?? 0, Math.round(score)),
      stars: Math.max(prev.stars ?? 0, Math.min(3, Math.max(1, stars)))
    };
  }

  /**
   * @param {string} levelId
   * @returns {{ score: number, stars: number } | null}
   */
  getBestRecord(levelId) {
    return this.records[levelId] ?? null;
  }

  /**
   * @returns {number}
   */
  getTotalScore() {
    let sum = 0;
    for (const rec of Object.values(this.records)) {
      sum += rec?.score ?? 0;
    }
    return sum;
  }

  /**
   * Mark a level completed and unlock the subsequent level if applicable.
   * @param {number} index
   * @param {Array<{ id: string }>} levels
   * @returns {{ completed: boolean, newlyUnlockedIndex: number | null }}
   */
  completeLevel(index, levels) {
    if (!this.isUnlocked(index) || !levels[index]) {
      return { completed: false, newlyUnlockedIndex: null };
    }

    this.completedIds.add(levels[index].id);

    let newlyUnlockedIndex = null;
    const nextCount = Math.min(levels.length, index + 2);
    if (nextCount > this.unlockedCount) {
      this.unlockedCount = nextCount;
      newlyUnlockedIndex = index + 1;
    }

    return { completed: true, newlyUnlockedIndex };
  }

  reset() {
    this.unlockedCount = 1;
    this.completedIds.clear();
    this.records = {};
  }

  toJSON() {
    return {
      unlockedCount: this.unlockedCount,
      completedIds: Array.from(this.completedIds),
      records: this.records
    };
  }
}

export class GameUI {
  /**
   * @param {object} [options]
   * @param {import('./effects.js').SoundManager} [options.sound]
   * @param {Array<object>} [options.levels]
   * @param {(index: number) => void} [options.onSelectLevel]
   * @param {() => void} [options.onPause]
   * @param {() => void} [options.onResume]
   * @param {() => void} [options.onRestart]
   * @param {(screen: string) => void} [options.onNavigate]
   * @param {(settings: object) => void} [options.onSettingsChange]
   */
  constructor({
    sound = null,
    levels = [],
    onSelectLevel = null,
    onPause = null,
    onResume = null,
    onRestart = null,
    onNavigate = null,
    onCapstanAction = null,
    onSettingsChange = null
  } = {}) {
    this.sound = sound;
    this.levels = levels;
    this.onSelectLevel = onSelectLevel;
    this.onPause = onPause;
    this.onResume = onResume;
    this.onRestart = onRestart;
    this.onNavigate = onNavigate;
    this.onCapstanAction = onCapstanAction;
    this.onSettingsChange = onSettingsChange;

    this.activeScreen = 'menu';
    this.currentLevelIndex = 0;
    this.settings = this._loadSettings();
    this.progress = new LevelProgress(levels.length, this._loadProgress());

    // HUD elements
    this.hudBarEl = typeof document.querySelector === 'function' ? document.querySelector('.hud-bar') : null;
    this.levelEl = document.getElementById('hud-level');
    this.levelNameEl = document.getElementById('hud-level-name');
    this.timerEl = document.getElementById('hud-timer');
    this.currentEl = document.getElementById('hud-current');
    this.fogEl = document.getElementById('hud-fog');
    this.energyEl = document.getElementById('hud-energy');
    this.scoreEl = document.getElementById('hud-score');
    this.statusEl = document.getElementById('hud-status');
    this.hintEl = document.getElementById('hud-hint');
    this.overlayEl = document.getElementById('ui-overlay');

    this.hudCompleteBtn = document.getElementById('btn-hud-complete');
    this.hudPauseBtn = document.getElementById('btn-hud-pause');
    this.hudRestartBtn = document.getElementById('btn-hud-restart');
    this.hudLevelsBtn = document.getElementById('btn-hud-levels');
    this.hudMenuBtn = document.getElementById('btn-hud-menu');
    this.hudSoundBtn = document.getElementById('btn-hud-sound');

    // Capstan Control Dock elements
    this.capstanDockEl = document.getElementById('capstan-dock');
    this.capstanNameEl = document.getElementById('capstan-node-name');
    this.capstanModeEl = document.getElementById('capstan-node-mode');
    this.capstanStatusEl = document.getElementById('capstan-status');
    this.capstanTensionEl = document.getElementById('capstan-tension');
    this.capstanForceEl = document.getElementById('capstan-force');
    this.capstanCapacityEl = document.getElementById('capstan-capacity');
    this.capstanChainStateEl = document.getElementById('capstan-chain-state');
    this.capstanCcwBtn = document.getElementById('btn-capstan-ccw');
    this.capstanCwBtn = document.getElementById('btn-capstan-cw');
    this.capstanRatchetEngageBtn = document.getElementById('btn-capstan-ratchet-engage');
    this.capstanRatchetBtn = document.getElementById('btn-capstan-ratchet');
    this.capstanForceDownBtn = document.getElementById('btn-capstan-force-down');
    this.capstanForceUpBtn = document.getElementById('btn-capstan-force-up');
    this.capstanChainBtn = document.getElementById('btn-capstan-chain');
    this.capstanLugBtn = document.getElementById('btn-capstan-lug');
    this.capstanConnectBtn = document.getElementById('btn-capstan-connect');
    this.capstanDetachBtn = document.getElementById('btn-capstan-detach');
    this.capstanNextBtn = document.getElementById('btn-capstan-next');

    // Tutorial & Barge Progress elements
    this.tutorialBannerEl = document.getElementById('tutorial-banner');
    this.tutorialStepEl = document.getElementById('tutorial-step');
    this.tutorialTitleEl = document.getElementById('tutorial-title');
    this.tutorialTextEl = document.getElementById('tutorial-text');
    this.tutorialSkipBtn = document.getElementById('btn-tutorial-skip');
    this.bargeProgressPanelEl = document.getElementById('barge-progress-panel');

    // Screen elements
    this.screens = {
      menu: document.getElementById('screen-menu'),
      levels: document.getElementById('screen-levels'),
      paused: document.getElementById('screen-pause'),
      complete: document.getElementById('screen-complete'),
      failed: document.getElementById('screen-failed'),
      instructions: document.getElementById('screen-instructions'),
      settings: document.getElementById('screen-settings')
    };

    // Main menu & modal controls
    this.playBtn = document.getElementById('btn-play');
    this.menuPlayTag = document.getElementById('menu-play-tag');
    this.levelsBtn = document.getElementById('btn-levels');
    this.menuLevelsTag = document.getElementById('menu-levels-tag');
    this.instructionsBtn = document.getElementById('btn-instructions');
    this.settingsBtn = document.getElementById('btn-settings');
    this.menuSoundBtn = document.getElementById('btn-menu-sound');
    this.instructionsPlayBtn = document.getElementById('btn-instructions-play');

    // Level Selection controls
    this.levelGridEl = document.getElementById('level-grid');
    this.progressSummaryEl = document.getElementById('levels-progress-summary');
    this.resetProgressBtn = document.getElementById('btn-reset-progress');

    // Pause controls
    this.pauseResumeBtn = document.getElementById('btn-pause-resume');
    this.pauseRestartBtn = document.getElementById('btn-pause-restart');
    this.pauseLevelsBtn = document.getElementById('btn-pause-levels');
    this.pauseMenuBtn = document.getElementById('btn-pause-menu');

    // Level Complete controls
    this.completeCardEl = document.getElementById('complete-card');
    this.completeKickerEl = document.getElementById('complete-kicker');
    this.victoryCrestEl = document.getElementById('victory-crest');
    this.completeTitleEl = document.getElementById('complete-title');
    this.completeStarsEl = document.getElementById('complete-stars');
    this.completeSubtitleEl = document.getElementById('complete-subtitle');
    this.completeBreakdownEl = document.getElementById('complete-score-breakdown');
    this.completeNextBtn = document.getElementById('btn-complete-next');
    this.completeReplayBtn = document.getElementById('btn-complete-replay');
    this.completeLevelsBtn = document.getElementById('btn-complete-levels');
    this.completeMenuBtn = document.getElementById('btn-complete-menu');

    // Level Failed / Game Over controls
    this.failedKickerEl = document.getElementById('failed-kicker');
    this.failedTitleEl = document.getElementById('failed-title');
    this.failedSubtitleEl = document.getElementById('failed-subtitle');
    this.failedRetryBtn = document.getElementById('btn-failed-retry');
    this.failedLevelsBtn = document.getElementById('btn-failed-levels');
    this.failedMenuBtn = document.getElementById('btn-failed-menu');

    // Settings controls
    this.settingSoundBtn = document.getElementById('btn-setting-sound');
    this.settingOceanBtn = document.getElementById('btn-setting-ocean');
    this.settingCurrentsBtn = document.getElementById('btn-setting-currents');
    this.settingMistBtn = document.getElementById('btn-setting-mist');
    this.settingsResetBtn = document.getElementById('btn-settings-reset');
    this.volumeButtons = Array.from(document.querySelectorAll('[data-volume]'));
    this.beamButtons = Array.from(document.querySelectorAll('[data-beam]'));
    this.backButtons = Array.from(document.querySelectorAll('[data-nav]'));
  }

  /**
   * Bind all menu, level progression, pause/restart, modal, and HUD actions.
   */
  init() {
    this._renderLevelCards();
    this._syncSettingsUI();
    this._notifySettings();
    this._bindEvents();
    this.showScreen('menu', { silent: true });
  }

  /**
   * Apply per-level HUD theme, accent color, and panel visibility from level.hudConfig.
   * @param {object} level
   */
  applyHudConfig(level) {
    const cfg = level?.hudConfig ?? {};
    if (this.hudBarEl) {
      this.hudBarEl.setAttribute?.('data-hud-theme', cfg.theme ?? 'standard');
      this.hudBarEl.style?.setProperty('--hud-accent', cfg.accentColor ?? '#f6c95d');
    }
    this.setStatus({
      level: `Level ${level?.number ?? 1}`,
      levelName: level?.name ?? 'Training'
    });
    this.timerEl?.classList.toggle('is-hidden', cfg.showTimer === false);
    this.scoreEl?.classList.remove('is-hidden');
    this.fogEl?.classList.toggle('is-hidden', cfg.showFog === false);
    this.setTimerSeverity('normal');
    this.setFogSeverity('normal');
  }

  /**
   * Update top HUD status labels.
   * @param {{ level?: string, levelName?: string, timer?: string, current?: string, fog?: string, score?: string, status?: string, hint?: string }} info
   */
  setStatus({ level, levelName, timer, current, fog, score, status, hint }) {
    if (level && this.levelEl) this.levelEl.textContent = level;
    if (levelName && this.levelNameEl) this.levelNameEl.textContent = levelName;
    if (timer && this.timerEl) this.timerEl.textContent = timer;
    if (current && this.currentEl) this.currentEl.textContent = current;
    if (fog && this.fogEl) this.fogEl.textContent = fog;
    if (score && this.scoreEl) this.scoreEl.textContent = score;
    if (status && this.statusEl) this.statusEl.textContent = status;
    if (hint && this.hintEl) this.hintEl.textContent = hint;
  }

  /**
   * Update timer HUD pill severity styling ('normal' | 'warn' | 'danger').
   * @param {'normal'|'warn'|'danger'} severity
   */
  setTimerSeverity(severity = 'normal') {
    if (!this.timerEl) return;
    this.timerEl.classList.remove('hud-pill--warn', 'hud-pill--danger');
    if (severity === 'warn') this.timerEl.classList.add('hud-pill--warn');
    else if (severity === 'danger') this.timerEl.classList.add('hud-pill--danger');
  }

  /**
   * Launch an unlocked level by index (including replaying completed levels).
   * @param {number} index
   */
  launchLevel(index) {
    if (!this.progress.isUnlocked(index) || !this.levels[index]) return;
    this.currentLevelIndex = index;
    this._renderLevelCards();
    this.sound?.playSelect();
    this.onSelectLevel?.(index);
    this.showScreen('playing', { silent: true });
  }

  /**
   * Complete the currently active level, unlock the next level, and open the completion screen.
   */
  /**
   * Complete the currently active level, compute star rating, unlock the next level, and open the completion screen.
   * @param {{ timeRemaining?: number | null, energyRemaining?: number | null, elapsed?: number, dockedCount?: number, totalBarges?: number, collisionsCount?: number, overloadSeconds?: number } | null} [stats]
   */
  completeCurrentLevel(stats = null) {
    const level = this.levels[this.currentLevelIndex];
    if (!level) return;

    const { completed, newlyUnlockedIndex } = this.progress.completeLevel(
      this.currentLevelIndex,
      this.levels
    );
    if (!completed) return;

    const scoring = calculateLevelScore({
      level,
      elapsed: stats?.elapsed ?? 0,
      timeRemaining: stats?.timeRemaining ?? null,
      energyRemaining: stats?.energyRemaining ?? null,
      energyLimit: level.energyLimit ?? null,
      dockedCount: stats?.dockedCount ?? level.barges?.length ?? 1,
      totalBarges: stats?.totalBarges ?? level.barges?.length ?? 1,
      avgProgress: 1,
      collisionsCount: stats?.collisionsCount ?? 0,
      overloadSeconds: stats?.overloadSeconds ?? 0,
      completed: true
    });
    this.progress.recordScore(level.id, scoring.totalScore, scoring.stars);

    this._saveProgress();
    this._renderLevelCards();

    const hasNext = this.currentLevelIndex + 1 < this.levels.length;
    const nextLevel = hasNext ? this.levels[this.currentLevelIndex + 1] : null;
    const isFinalVictory = Boolean(level.isFinal || !hasNext);

    if (isFinalVictory) {
      this.sound?.playFinalVictory?.();
    } else {
      this.sound?.playComplete();
    }

    this.completeCardEl?.classList.toggle('complete-card--victory', isFinalVictory);
    this.victoryCrestEl?.classList.toggle('is-hidden', !isFinalVictory);
    if (this.completeKickerEl) {
      this.completeKickerEl.textContent = isFinalVictory ? 'GRAND HARBOR MASTER' : 'SECTOR SECURED';
    }
    if (this.completeStarsEl) {
      this.completeStarsEl.textContent = '\u2605'.repeat(scoring.stars) + '\u2606'.repeat(3 - scoring.stars);
    }
    if (this.completeBreakdownEl) {
      this.completeBreakdownEl.classList.remove('is-hidden');
      this.completeBreakdownEl.innerHTML = `
        <span>Delivery: <strong>+${scoring.deliveryBonus}</strong></span>
        <span>Time Pace: <strong>+${scoring.timeBonus}</strong></span>
        <span>Efficiency: <strong>+${scoring.efficiencyBonus}</strong></span>
        <span>Total Score: <strong>${scoring.totalScore}</strong></span>
      `;
    }
    this.setStatus({ score: `Score: ${scoring.totalScore}` });

    if (this.completeTitleEl) {
      this.completeTitleEl.textContent = isFinalVictory
        ? 'Ultimate Beacon Master!'
        : `Level ${level.number} Completed`;
    }
    if (this.completeSubtitleEl) {
      if (isFinalVictory) {
        const extras = [];
        if (typeof stats?.timeRemaining === 'number') {
          extras.push(`${Math.max(0, Math.ceil(stats.timeRemaining))}s remaining`);
        }
        if (typeof stats?.energyRemaining === 'number') {
          extras.push(`${Math.max(0, Math.round(stats.energyRemaining))}% energy left`);
        }
        const suffix = extras.length > 0 ? ` (${extras.join(' • ')})` : '';
        this.completeSubtitleEl.textContent =
          `All three heavy barges safely moored across Sector G1167!${suffix}`;
      } else if (newlyUnlockedIndex !== null && nextLevel) {
        this.completeSubtitleEl.textContent =
          `${level.name} cleared! Level ${nextLevel.number}: ${nextLevel.name} is now unlocked.`;
      } else if (nextLevel) {
        this.completeSubtitleEl.textContent =
          `${level.name} replayed cleanly. Continue to Level ${nextLevel.number} or choose another sector.`;
      } else {
        this.completeSubtitleEl.textContent =
          'All five coastal lighthouse sectors completed! Replay any sector from Level Selection.';
      }
    }
    if (this.completeNextBtn) {
      this.completeNextBtn.classList.toggle('is-hidden', !hasNext);
    }

    this.onNavigate?.('complete');
    this.showScreen('complete', { silent: true });
  }

  /**
   * Transition UI overlay state without reloading the browser.
   * @param {'menu'|'levels'|'paused'|'complete'|'instructions'|'settings'|'playing'} screenName
   * @param {{ silent?: boolean }} [options]
   */
  showScreen(screenName, { silent = false } = {}) {
    this.activeScreen = screenName;

    if (!silent && this.sound) {
      this.sound.playClick();
    }

    for (const [key, el] of Object.entries(this.screens)) {
      if (!el) continue;
      if (key === screenName) {
        el.hidden = false;
        requestAnimationFrame(() => el.classList.add('is-visible'));
      } else {
        el.classList.remove('is-visible');
        el.hidden = true;
      }
    }

    const isPlaying = screenName === 'playing';
    const isPaused = screenName === 'paused';
    const inSession = isPlaying || isPaused;

    if (this.overlayEl) {
      this.overlayEl.classList.toggle('is-active', !isPlaying);
    }

    this.hudCompleteBtn?.classList.toggle('is-hidden', !inSession);
    this.hudPauseBtn?.classList.toggle('is-hidden', !inSession);
    this.hudRestartBtn?.classList.toggle('is-hidden', !inSession);
    this.hudMenuBtn?.classList.toggle('is-hidden', !inSession);
    this.hudLevelsBtn?.classList.toggle('is-hidden', !inSession);
    this.capstanDockEl?.classList.toggle('is-hidden', !isPlaying);
    if (!isPlaying) {
      this.tutorialBannerEl?.classList.add('is-hidden');
      this.bargeProgressPanelEl?.classList.add('is-hidden');
    }
    if (!inSession) {
      this.energyEl?.classList.add('is-hidden');
      this.timerEl?.classList.add('is-hidden');
      if (screenName !== 'complete') {
        this.scoreEl?.classList.add('is-hidden');
      }
    }

    if (this.hudPauseBtn) {
      this.hudPauseBtn.textContent = isPaused ? 'Resume' : 'Pause';
    }

    if (screenName === 'menu') {
      this.setStatus({
        status: 'Main Menu',
        hint: 'Select Play Game to open Level Selection'
      });
    } else if (screenName === 'levels') {
      this._renderLevelCards();
      this.setStatus({
        status: 'Level Selection',
        hint: 'Select an unlocked or completed level to play or replay'
      });
    } else if (screenName === 'paused') {
      this.setStatus({
        status: 'Paused',
        hint: 'Game paused — press P or Resume to continue, R to Restart'
      });
    } else if (screenName === 'complete') {
      this.setStatus({
        status: 'Level Completed',
        hint: 'Advance to the next level, replay, or return to Level Selection'
      });
    } else if (screenName === 'failed') {
      const level = this.levels[this.currentLevelIndex];
      const label = level?.deadlineLabel ? `${level.deadlineLabel} Expired` : 'Fog Deadline Expired';
      this.setStatus({
        status: label,
        hint: 'Press R or Retry Level to attempt the harbor crossing again'
      });
    } else if (screenName === 'instructions') {
      this.setStatus({
        status: 'Briefing',
        hint: 'Review harbor optics, currents, and mooring systems'
      });
    } else if (screenName === 'settings') {
      this.setStatus({
        status: 'Settings',
        hint: 'Calibrate audio, ocean guides, and Fresnel beam intensity'
      });
    }
  }

  /**
   * Update the Level 1 interactive tutorial banner.
   * @param {{ active: boolean, stepNumber?: number, totalSteps?: number, title?: string, text?: string } | null} info
   */
  updateTutorialBanner(info) {
    if (!this.tutorialBannerEl) return;
    if (!info || !info.active || this.activeScreen !== 'playing') {
      this.tutorialBannerEl.classList.add('is-hidden');
      return;
    }

    this.tutorialBannerEl.classList.remove('is-hidden');
    if (this.tutorialStepEl) {
      this.tutorialStepEl.textContent = `STEP ${info.stepNumber} / ${info.totalSteps}`;
    }
    if (this.tutorialTitleEl) {
      this.tutorialTitleEl.textContent = info.title ?? '';
    }
    if (this.tutorialTextEl) {
      this.tutorialTextEl.textContent = info.text ?? '';
    }
  }

  /**
   * Show the Game Over / Failure modal cleanly without reloading.
   * @param {string} [reason]
   * @param {string} [title]
   * @param {string} [kicker]
   */
  failCurrentLevel(reason = '', title = '', kicker = 'GAME OVER') {
    const level = this.levels[this.currentLevelIndex];
    const label = title || (level?.deadlineLabel ? `${level.deadlineLabel} Expired` : 'Fog Deadline Expired');
    this.sound?.playFailed?.();
    if (this.failedKickerEl) {
      this.failedKickerEl.textContent = kicker;
    }
    if (this.failedTitleEl) {
      this.failedTitleEl.textContent = level ? `Level ${level.number}: ${label}` : label;
    }
    if (this.failedSubtitleEl) {
      this.failedSubtitleEl.textContent =
        reason || 'Mission ended before all barges reached their assigned safe docks.';
    }
    this.onNavigate?.('failed');
    this.showScreen('failed', { silent: true });
  }

  /**
   * Update fog HUD pill severity styling ('normal' | 'warn' | 'danger').
   * @param {'normal'|'warn'|'danger'} severity
   */
  setFogSeverity(severity = 'normal') {
    if (!this.fogEl) return;
    this.fogEl.classList.remove('hud-pill--warn', 'hud-pill--danger');
    if (severity === 'warn') this.fogEl.classList.add('hud-pill--warn');
    else if (severity === 'danger') this.fogEl.classList.add('hud-pill--danger');
  }

  /**
   * Update the HUD limited operating energy pill for Level 5.
   * @param {number | null} remaining
   * @param {number | null} limit
   */
  updateEnergy(remaining = null, limit = null) {
    if (!this.energyEl) return;
    if (typeof remaining !== 'number' || typeof limit !== 'number' || limit <= 0 || this.activeScreen === 'menu') {
      this.energyEl.classList.add('is-hidden');
      return;
    }

    const pct = Math.max(0, Math.min(100, (remaining / limit) * 100));
    this.energyEl.classList.remove('is-hidden', 'hud-pill--warn', 'hud-pill--danger');
    this.energyEl.textContent = `Energy: ${Math.round(pct)}%`;
    if (pct <= 15) {
      this.energyEl.classList.add('hud-pill--danger');
    } else if (pct <= 35) {
      this.energyEl.classList.add('hud-pill--warn');
    }
  }

  /**
   * Update objective progress and real-time status for all active barges across Levels 1-5.
   * @param {Array<{ id: string, name: string, color: string, berthLabel: string, progress: number, docked: boolean, wrongDock: boolean, speedKt?: number, colliding?: boolean }>} items
   * @param {{ label?: string, dockedCount?: number, totalCount?: number } | null} [objectiveInfo=null]
   */
  updateBargeProgress(items = [], objectiveInfo = null) {
    if (!this.bargeProgressPanelEl) return;
    if (this.activeScreen !== 'playing' || items.length === 0) {
      this.bargeProgressPanelEl.classList.add('is-hidden');
      return;
    }

    const dockedCount = objectiveInfo?.dockedCount ?? items.filter((i) => i.docked).length;
    const totalCount = objectiveInfo?.totalCount ?? items.length;
    const objTitle = objectiveInfo?.label ?? '';
    const rowsHtml = items
      .map((item) => {
        const pct = Math.round(Math.max(0, Math.min(1, item.progress)) * 100);
        const speedStr = typeof item.speedKt === 'number' ? `${item.speedKt}kt` : '';
        const statusText = item.docked
          ? 'MOORED \u2713'
          : item.wrongDock
            ? 'WRONG DOCK'
            : item.colliding
              ? `IMPACT ${speedStr}`
              : `${speedStr ? `${speedStr} \u2022 ` : ''}${pct}%`;
        const statusClass = item.docked ? 'barge-prog-status is-docked' : 'barge-prog-status';
        return `
          <div class="barge-prog-row">
            <div class="barge-prog-header">
              <span class="barge-prog-name">
                <span class="barge-prog-dot" style="background:${item.color}"></span>
                ${item.name} &rarr; ${item.berthLabel}
              </span>
              <span class="${statusClass}">${statusText}</span>
            </div>
            <div class="barge-prog-track">
              <div class="barge-prog-fill" style="width:${pct}%;background:${item.color}"></div>
            </div>
          </div>
        `;
      })
      .join('');

    this.bargeProgressPanelEl.classList.remove('is-hidden');
    this.bargeProgressPanelEl.innerHTML = `
      <div class="objective-summary-row">
        <span>OBJECTIVE PROGRESS</span>
        <span>${dockedCount} / ${totalCount} DOCKED</span>
      </div>
      ${objTitle ? `<div class="objective-summary-sub">${objTitle}</div>` : ''}
      ${rowsHtml}
    `;
  }

  /**
   * Update the Capstan Control Dock telemetry and button labels.
   * @param {import('./capstan.js').Capstan | null} capstan
   * @param {{ chainState?: string, connecting?: boolean, capacityState?: object }} [extra]
   */
  updateCapstanDock(capstan, { chainState = 'slack', connecting = false, capacityState = null } = {}) {
    if (!this.capstanDockEl) return;
    if (!capstan) {
      this.capstanDockEl.classList.add('is-hidden');
      return;
    }

    if (this.activeScreen === 'playing') {
      this.capstanDockEl.classList.remove('is-hidden');
    }

    if (this.capstanNameEl) this.capstanNameEl.textContent = capstan.label;
    if (this.capstanModeEl) {
      this.capstanModeEl.textContent =
        capstan.nodeMode === 'multi-node'
          ? `Multi-Node (${capstan.attachmentCount})`
          : 'Two-Node (2)';
    }
    if (this.capstanStatusEl) {
      const engaged = capstan.ratchetEngaged !== false;
      const dir = capstan.ratchetDirection > 0 ? 'CW' : 'CCW';
      const modeLabel = capstan.chainMode === 'haul' ? 'HAUL' : 'PAYOUT';
      this.capstanStatusEl.classList.remove('dock-badge--taut', 'dock-badge--high');
      if (capstan.colliding) {
        this.capstanStatusEl.textContent = 'COLLISION';
        this.capstanStatusEl.classList.add('dock-badge--high');
      } else {
        this.capstanStatusEl.textContent = engaged ? `RATCHET ${dir} · ${modeLabel}` : `FREE · ${modeLabel}`;
        if (engaged) this.capstanStatusEl.classList.add('dock-badge--taut');
      }
    }
    if (this.capstanTensionEl) {
      const pct = Math.round(capstan.currentTension * 100);
      this.capstanTensionEl.textContent = `Tension: ${pct}%`;
    }
    if (this.capstanForceEl) {
      const forcePct = Math.round((capstan.pullPower ?? 1) * 100);
      this.capstanForceEl.textContent = `Force: ${forcePct}%`;
    }
    if (this.capstanCapacityEl) {
      if (capacityState?.enabled) {
        this.capstanCapacityEl.classList.remove('is-hidden', 'dock-badge--taut', 'dock-badge--high');
        const availPct = Math.round((capacityState.availableRatio ?? 1) * 100);
        if (capacityState.overloaded) {
          this.capstanCapacityEl.textContent = `Cap: ${Math.round(capacityState.capacityScale * 100)}% OVERLOAD`;
          this.capstanCapacityEl.classList.add('dock-badge--high');
        } else {
          this.capstanCapacityEl.textContent = `Avail Cap: ${availPct}%`;
          if (availPct < 45) this.capstanCapacityEl.classList.add('dock-badge--taut');
        }
      } else {
        this.capstanCapacityEl.classList.add('is-hidden');
      }
    }
    if (this.capstanChainStateEl) {
      this.capstanChainStateEl.classList.remove('dock-badge--taut', 'dock-badge--high');
      if (chainState === 'high-tension') {
        this.capstanChainStateEl.textContent = 'HIGH TENSION';
        this.capstanChainStateEl.classList.add('dock-badge--high');
      } else if (chainState === 'taut') {
        this.capstanChainStateEl.textContent = 'TAUT';
        this.capstanChainStateEl.classList.add('dock-badge--taut');
      } else {
        this.capstanChainStateEl.textContent = 'SLACK';
      }
    }
    if (this.capstanRatchetEngageBtn) {
      const engaged = capstan.ratchetEngaged !== false;
      this.capstanRatchetEngageBtn.classList.toggle('is-active', engaged);
      this.capstanRatchetEngageBtn.setAttribute('aria-pressed', String(engaged));
      this.capstanRatchetEngageBtn.textContent = engaged ? 'Ratchet: ON' : 'Ratchet: FREE';
    }
    if (this.capstanRatchetBtn) {
      this.capstanRatchetBtn.textContent =
        capstan.ratchetDirection > 0 ? 'Pawl: CW' : 'Pawl: CCW';
    }
    if (this.capstanChainBtn) {
      this.capstanChainBtn.textContent =
        capstan.chainMode === 'haul' ? 'Chain: Haul' : 'Chain: Pay Out';
    }
    if (this.capstanLugBtn) {
      this.capstanLugBtn.textContent = `Lug #${capstan.activeSlot + 1}`;
    }
    if (this.capstanConnectBtn) {
      this.capstanConnectBtn.classList.toggle('is-active', connecting);
      this.capstanConnectBtn.textContent = connecting ? 'Cancel Link' : 'Link Chain';
    }
  }

  /**
   * Toggle audio state across Main Menu, HUD, and Settings.
   */
  toggleSound() {
    this.settings.soundEnabled = !this.settings.soundEnabled;
    this._saveSettings();
    this._syncSettingsUI();
    if (this.sound) {
      this.sound.playToggle(this.settings.soundEnabled);
    }
    this._notifySettings();
  }

  _navigateTo(screenName) {
    this.onNavigate?.(screenName);
    this.showScreen(screenName);
  }

  _bindEvents() {
    this.playBtn?.addEventListener('click', () => {
      const targetIndex = Math.min(
        Math.max(0, this.levels.length - 1),
        Math.max(0, this.progress.unlockedCount - 1)
      );
      this.launchLevel(targetIndex);
    });
    this.levelsBtn?.addEventListener('click', () => this._navigateTo('levels'));
    this.instructionsBtn?.addEventListener('click', () => this._navigateTo('instructions'));
    this.settingsBtn?.addEventListener('click', () => this._navigateTo('settings'));
    this.instructionsPlayBtn?.addEventListener('click', () => this._navigateTo('levels'));

    // Sound toggles
    this.menuSoundBtn?.addEventListener('click', () => this.toggleSound());
    this.hudSoundBtn?.addEventListener('click', () => {
      this.toggleSound();
      this.hudSoundBtn.blur?.();
    });
    this.settingSoundBtn?.addEventListener('click', () => this.toggleSound());

    // HUD gameplay controls
    this.hudCompleteBtn?.addEventListener('click', () => {
      this.completeCurrentLevel();
      this.hudCompleteBtn.blur?.();
    });
    this.hudPauseBtn?.addEventListener('click', () => {
      if (this.activeScreen === 'paused') this.onResume?.();
      else this.onPause?.();
      this.hudPauseBtn.blur?.();
    });
    this.hudRestartBtn?.addEventListener('click', () => {
      this.onRestart?.();
      this.hudRestartBtn.blur?.();
    });
    this.hudMenuBtn?.addEventListener('click', () => this._navigateTo('menu'));
    this.hudLevelsBtn?.addEventListener('click', () => this._navigateTo('levels'));

    // Pause screen controls
    this.pauseResumeBtn?.addEventListener('click', () => this.onResume?.());
    this.pauseRestartBtn?.addEventListener('click', () => this.onRestart?.());
    this.pauseLevelsBtn?.addEventListener('click', () => this._navigateTo('levels'));
    this.pauseMenuBtn?.addEventListener('click', () => this._navigateTo('menu'));

    // Level complete controls
    this.completeNextBtn?.addEventListener('click', () => {
      const nextIndex = this.currentLevelIndex + 1;
      if (this.progress.isUnlocked(nextIndex)) {
        this.launchLevel(nextIndex);
      }
    });
    this.completeReplayBtn?.addEventListener('click', () => {
      this.launchLevel(this.currentLevelIndex);
    });
    this.completeLevelsBtn?.addEventListener('click', () => this._navigateTo('levels'));
    this.completeMenuBtn?.addEventListener('click', () => this._navigateTo('menu'));

    // Level Failed controls
    this.failedRetryBtn?.addEventListener('click', () => this.onRestart?.());
    this.failedLevelsBtn?.addEventListener('click', () => this._navigateTo('levels'));
    this.failedMenuBtn?.addEventListener('click', () => this._navigateTo('menu'));

    this.resetProgressBtn?.addEventListener('click', () => {
      this.progress.reset();
      this.currentLevelIndex = 0;
      this._saveProgress();
      this._renderLevelCards();
      this.sound?.playClick();
      this.onSelectLevel?.(0);
      this.setStatus({
        hint: 'Progress reset — Level 1 unlocked'
      });
    });

    // Back / Save & Return navigation buttons
    for (const btn of this.backButtons) {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-nav') || 'menu';
        this._navigateTo(target);
      });
    }

    // Settings controls
    this.settingOceanBtn?.addEventListener('click', () => {
      this.settings.oceanAudio = !this.settings.oceanAudio;
      this._commitSettingChange();
    });

    for (const btn of this.volumeButtons) {
      btn.addEventListener('click', () => {
        this.settings.soundVolume = btn.getAttribute('data-volume') || 'high';
        this._commitSettingChange();
      });
    }

    this.settingCurrentsBtn?.addEventListener('click', () => {
      this.settings.showCurrents = !this.settings.showCurrents;
      this._commitSettingChange();
    });

    this.settingMistBtn?.addEventListener('click', () => {
      this.settings.showMist = !this.settings.showMist;
      this._commitSettingChange();
    });

    for (const btn of this.beamButtons) {
      btn.addEventListener('click', () => {
        this.settings.beamIntensity = btn.getAttribute('data-beam') || 'high';
        this._commitSettingChange();
      });
    }

    this.settingsResetBtn?.addEventListener('click', () => {
      this.settings = { ...DEFAULT_SETTINGS };
      this._commitSettingChange();
    });

    // Capstan Control Dock actions (supports press-and-hold on mobile & desktop, plus blur to keep Spacebar clean)
    this._bindHoldButton(this.capstanCcwBtn, 'rotate-ccw', 110);
    this._bindHoldButton(this.capstanCwBtn, 'rotate-cw', 110);
    this._bindHoldButton(this.capstanForceDownBtn, 'force-down', 130);
    this._bindHoldButton(this.capstanForceUpBtn, 'force-up', 130);

    const bindDockClick = (btn, action) => {
      btn?.addEventListener('click', () => {
        this.onCapstanAction?.(action);
        btn.blur?.();
      });
    };
    bindDockClick(this.capstanRatchetEngageBtn, 'toggle-ratchet-engage');
    bindDockClick(this.capstanRatchetBtn, 'toggle-ratchet');
    bindDockClick(this.capstanChainBtn, 'toggle-chain');
    bindDockClick(this.capstanLugBtn, 'cycle-lug');
    bindDockClick(this.capstanConnectBtn, 'toggle-connect');
    bindDockClick(this.capstanDetachBtn, 'detach-chain');
    bindDockClick(this.capstanNextBtn, 'next-node');
    bindDockClick(this.tutorialSkipBtn, 'dismiss-tutorial');
  }

  /**
   * Bind a press-and-hold button for responsive mobile & mouse continuous control.
   * @param {HTMLButtonElement | null} btn
   * @param {string} action
   * @param {number} intervalMs
   */
  _bindHoldButton(btn, action, intervalMs = 120) {
    if (!btn) return;
    let timerId = null;
    let handledByPointer = false;

    const stopHold = () => {
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
      btn.blur?.();
    };

    btn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      handledByPointer = true;
      this.onCapstanAction?.(action);
      stopHold();
      timerId = setInterval(() => {
        this.onCapstanAction?.(action);
      }, intervalMs);
    });

    btn.addEventListener('pointerup', stopHold);
    btn.addEventListener('pointercancel', stopHold);
    btn.addEventListener('pointerleave', stopHold);

    // Keyboard accessibility fallback (Enter/Space on focused button)
    btn.addEventListener('click', () => {
      if (handledByPointer) {
        handledByPointer = false;
        return;
      }
      this.onCapstanAction?.(action);
      btn.blur?.();
    });
  }

  _renderLevelCards() {
    if (!this.levelGridEl) return;
    this.levelGridEl.innerHTML = '';

    const completedCount = this.levels.filter((lvl) => this.progress.isCompleted(lvl.id)).length;
    const totalScore = this.progress.getTotalScore();
    if (this.progressSummaryEl) {
      this.progressSummaryEl.textContent =
        `${this.progress.unlockedCount} of ${this.levels.length} Unlocked \u2022 ${completedCount} Completed \u2022 Total Score: ${totalScore}`;
    }
    if (this.menuLevelsTag) {
      this.menuLevelsTag.textContent = `${this.progress.unlockedCount}/${this.levels.length} Open`;
    }
    if (this.menuPlayTag) {
      const targetNum = Math.min(this.levels.length, Math.max(1, this.progress.unlockedCount));
      this.menuPlayTag.textContent = `Level ${targetNum}`;
    }

    this.levels.forEach((level, index) => {
      const unlocked = this.progress.isUnlocked(index);
      const completed = this.progress.isCompleted(level.id);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card';
      if (!unlocked) card.classList.add('is-locked');
      if (completed) card.classList.add('is-completed');
      if (index === this.currentLevelIndex && unlocked) card.classList.add('is-current');

      card.setAttribute('role', 'listitem');
      card.setAttribute('aria-disabled', String(!unlocked));
      card.dataset.levelIndex = String(index);

      const lockLabel = unlocked ? 'Unlocked' : 'Locked';
      const lockClass = unlocked ? 'status-badge--unlocked' : 'status-badge--locked';
      const compLabel = completed ? 'Completed' : 'Not Completed';
      const compClass = completed ? 'status-badge--completed' : 'status-badge--pending';
      const bestRec = this.progress.getBestRecord(level.id);
      const starText = bestRec
        ? `${'\u2605'.repeat(bestRec.stars)}${'\u2606'.repeat(3 - bestRec.stars)} ${bestRec.score}pts`
        : '';

      const actionLabel = !unlocked
        ? `Complete Level ${level.number - 1} to unlock`
        : completed
          ? 'Replay Level \u21bb'
          : 'Play Level \u2192';

      card.innerHTML = `
        <div class="level-card-top">
          <span class="level-num">LEVEL ${level.number ?? index + 1}</span>
          <span class="level-diff">${level.difficulty ?? 'Standard'}</span>
        </div>
        <h3 class="level-name">${level.name}</h3>
        <p class="level-desc">${level.description ?? ''}</p>
        <div class="level-status-row">
          <span class="status-badge ${lockClass}">${lockLabel}</span>
          <span class="status-badge ${compClass}">${compLabel}</span>
          ${starText ? `<span class="level-stars-badge">${starText}</span>` : ''}
        </div>
        <span class="level-launch">${actionLabel}</span>
      `;

      card.addEventListener('click', () => {
        if (!unlocked) {
          this.sound?.playLocked();
          card.classList.remove('is-shaking');
          void card.offsetWidth;
          card.classList.add('is-shaking');
          this.setStatus({
            hint: `Level ${level.number} is locked \u2014 complete Level ${level.number - 1} first`
          });
          return;
        }
        this.launchLevel(index);
      });

      this.levelGridEl.appendChild(card);
    });
  }

  _commitSettingChange() {
    this.sound?.playClick();
    this._saveSettings();
    this._syncSettingsUI();
    this._notifySettings();
  }

  _syncSettingsUI() {
    const soundOn = this.settings.soundEnabled;

    if (this.menuSoundBtn) {
      this.menuSoundBtn.setAttribute('aria-pressed', String(soundOn));
      const label = this.menuSoundBtn.querySelector('.sound-label');
      if (label) label.textContent = soundOn ? 'Sound: ON' : 'Sound: OFF';
    }

    if (this.hudSoundBtn) {
      this.hudSoundBtn.setAttribute('aria-pressed', String(soundOn));
      this.hudSoundBtn.textContent = soundOn ? 'Sound: ON' : 'Sound: OFF';
    }

    if (this.settingSoundBtn) {
      this.settingSoundBtn.setAttribute('aria-pressed', String(soundOn));
      this.settingSoundBtn.classList.toggle('is-on', soundOn);
      this.settingSoundBtn.textContent = soundOn ? 'ON' : 'OFF';
    }

    if (this.settingOceanBtn) {
      const on = this.settings.oceanAudio !== false;
      this.settingOceanBtn.setAttribute('aria-pressed', String(on));
      this.settingOceanBtn.classList.toggle('is-on', on);
      this.settingOceanBtn.textContent = on ? 'ON' : 'OFF';
    }

    for (const btn of this.volumeButtons) {
      const active = btn.getAttribute('data-volume') === (this.settings.soundVolume ?? 'high');
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    if (this.settingCurrentsBtn) {
      const on = this.settings.showCurrents;
      this.settingCurrentsBtn.setAttribute('aria-pressed', String(on));
      this.settingCurrentsBtn.classList.toggle('is-on', on);
      this.settingCurrentsBtn.textContent = on ? 'VISIBLE' : 'HIDDEN';
    }

    if (this.settingMistBtn) {
      const on = this.settings.showMist;
      this.settingMistBtn.setAttribute('aria-pressed', String(on));
      this.settingMistBtn.classList.toggle('is-on', on);
      this.settingMistBtn.textContent = on ? 'ON' : 'OFF';
    }

    for (const btn of this.beamButtons) {
      const active = btn.getAttribute('data-beam') === this.settings.beamIntensity;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  _notifySettings() {
    this.sound?.setEnabled(this.settings.soundEnabled);
    this.sound?.setVolume?.(this.settings.soundVolume ?? 'high');
    this.sound?.setOceanEnabled?.(this.settings.oceanAudio !== false);
    this.onSettingsChange?.({ ...this.settings });
  }

  _loadSettings() {
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  _saveSettings() {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage errors.
    }
  }

  _loadProgress() {
    try {
      const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
      if (!raw) return {};
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }

  _saveProgress() {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(this.progress.toJSON()));
    } catch {
      // Ignore storage errors.
    }
  }
}
