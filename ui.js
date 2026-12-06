/**
 * HUD, Main Menu, 5-Level Selection & Progression, Instructions, and Settings UI controller
 * for G1167: Fresnel Capstan.
 */

const SETTINGS_STORAGE_KEY = 'g1167_fresnel_capstan_settings';
const PROGRESS_STORAGE_KEY = 'g1167_fresnel_capstan_progress';

export const DEFAULT_SETTINGS = Object.freeze({
  soundEnabled: true,
  showCurrents: true,
  showMist: true,
  beamIntensity: 'high'
});

/**
 * Pure progression tracker for unlocking and replaying levels.
 * Initially unlocks only Level 1 (index 0).
 */
export class LevelProgress {
  /**
   * @param {number} totalLevels
   * @param {{ unlockedCount?: number, completedIds?: string[] }} [initial]
   */
  constructor(totalLevels = 5, initial = {}) {
    this.totalLevels = Math.max(1, totalLevels);
    const count = Number.isInteger(initial.unlockedCount) ? initial.unlockedCount : 1;
    this.unlockedCount = Math.min(this.totalLevels, Math.max(1, count));
    this.completedIds = new Set(Array.isArray(initial.completedIds) ? initial.completedIds : []);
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
  }

  toJSON() {
    return {
      unlockedCount: this.unlockedCount,
      completedIds: Array.from(this.completedIds)
    };
  }
}

export class GameUI {
  /**
   * @param {object} [options]
   * @param {import('./effects.js').SoundManager} [options.sound]
   * @param {Array<object>} [options.levels]
   * @param {(index: number) => void} [options.onSelectLevel]
   * @param {(settings: object) => void} [options.onSettingsChange]
   */
  constructor({ sound = null, levels = [], onSelectLevel = null, onSettingsChange = null } = {}) {
    this.sound = sound;
    this.levels = levels;
    this.onSelectLevel = onSelectLevel;
    this.onSettingsChange = onSettingsChange;

    this.activeScreen = 'menu';
    this.currentLevelIndex = 0;
    this.settings = this._loadSettings();
    this.progress = new LevelProgress(levels.length, this._loadProgress());

    // HUD elements
    this.levelEl = document.getElementById('hud-level');
    this.statusEl = document.getElementById('hud-status');
    this.hintEl = document.getElementById('hud-hint');
    this.overlayEl = document.getElementById('ui-overlay');

    this.hudCompleteBtn = document.getElementById('btn-hud-complete');
    this.hudLevelsBtn = document.getElementById('btn-hud-levels');
    this.hudMenuBtn = document.getElementById('btn-hud-menu');
    this.hudSoundBtn = document.getElementById('btn-hud-sound');

    // Screen elements
    this.screens = {
      menu: document.getElementById('screen-menu'),
      levels: document.getElementById('screen-levels'),
      complete: document.getElementById('screen-complete'),
      instructions: document.getElementById('screen-instructions'),
      settings: document.getElementById('screen-settings')
    };

    // Main menu & modal controls
    this.playBtn = document.getElementById('btn-play');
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

    // Level Complete controls
    this.completeTitleEl = document.getElementById('complete-title');
    this.completeSubtitleEl = document.getElementById('complete-subtitle');
    this.completeNextBtn = document.getElementById('btn-complete-next');
    this.completeReplayBtn = document.getElementById('btn-complete-replay');
    this.completeLevelsBtn = document.getElementById('btn-complete-levels');

    // Settings controls
    this.settingSoundBtn = document.getElementById('btn-setting-sound');
    this.settingCurrentsBtn = document.getElementById('btn-setting-currents');
    this.settingMistBtn = document.getElementById('btn-setting-mist');
    this.settingsResetBtn = document.getElementById('btn-settings-reset');
    this.beamButtons = Array.from(document.querySelectorAll('[data-beam]'));
    this.backButtons = Array.from(document.querySelectorAll('[data-nav]'));
  }

  /**
   * Bind all menu, level progression, modal, HUD, and keyboard actions.
   */
  init() {
    this._renderLevelCards();
    this._syncSettingsUI();
    this._notifySettings();
    this._bindEvents();
    this.showScreen('menu', { silent: true });
  }

  /**
   * Update top HUD status labels.
   * @param {{ level?: string, status?: string, hint?: string }} info
   */
  setStatus({ level, status, hint }) {
    if (level && this.levelEl) this.levelEl.textContent = level;
    if (status && this.statusEl) this.statusEl.textContent = status;
    if (hint && this.hintEl) this.hintEl.textContent = hint;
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
  completeCurrentLevel() {
    const level = this.levels[this.currentLevelIndex];
    if (!level) return;

    const { completed, newlyUnlockedIndex } = this.progress.completeLevel(
      this.currentLevelIndex,
      this.levels
    );
    if (!completed) return;

    this._saveProgress();
    this._renderLevelCards();
    this.sound?.playComplete();

    const hasNext = this.currentLevelIndex + 1 < this.levels.length;
    const nextLevel = hasNext ? this.levels[this.currentLevelIndex + 1] : null;

    if (this.completeTitleEl) {
      this.completeTitleEl.textContent = `Level ${level.number} Completed`;
    }
    if (this.completeSubtitleEl) {
      if (newlyUnlockedIndex !== null && nextLevel) {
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

    this.showScreen('complete', { silent: true });
  }

  /**
   * Transition to a menu screen or enter active level view ('playing').
   * @param {'menu'|'levels'|'complete'|'instructions'|'settings'|'playing'} screenName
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
    if (this.overlayEl) {
      this.overlayEl.classList.toggle('is-active', !isPlaying);
    }
    this.hudCompleteBtn?.classList.toggle('is-hidden', !isPlaying);
    this.hudMenuBtn?.classList.toggle('is-hidden', !isPlaying);
    this.hudLevelsBtn?.classList.toggle('is-hidden', !isPlaying);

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
    } else if (screenName === 'complete') {
      this.setStatus({
        status: 'Level Completed',
        hint: 'Advance to the next level, replay, or return to Level Selection'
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

  _bindEvents() {
    this.playBtn?.addEventListener('click', () => this.showScreen('levels'));
    this.levelsBtn?.addEventListener('click', () => this.showScreen('levels'));
    this.instructionsBtn?.addEventListener('click', () => this.showScreen('instructions'));
    this.settingsBtn?.addEventListener('click', () => this.showScreen('settings'));
    this.instructionsPlayBtn?.addEventListener('click', () => this.showScreen('levels'));

    // Sound toggles
    this.menuSoundBtn?.addEventListener('click', () => this.toggleSound());
    this.hudSoundBtn?.addEventListener('click', () => this.toggleSound());
    this.settingSoundBtn?.addEventListener('click', () => this.toggleSound());

    // HUD & Progression actions
    this.hudCompleteBtn?.addEventListener('click', () => this.completeCurrentLevel());
    this.hudMenuBtn?.addEventListener('click', () => this.showScreen('menu'));
    this.hudLevelsBtn?.addEventListener('click', () => this.showScreen('levels'));

    this.completeNextBtn?.addEventListener('click', () => {
      const nextIndex = this.currentLevelIndex + 1;
      if (this.progress.isUnlocked(nextIndex)) {
        this.launchLevel(nextIndex);
      }
    });
    this.completeReplayBtn?.addEventListener('click', () => {
      this.launchLevel(this.currentLevelIndex);
    });
    this.completeLevelsBtn?.addEventListener('click', () => {
      this.showScreen('levels');
    });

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
        this.showScreen(target);
      });
    }

    // Settings controls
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

    // Escape key returns to Main Menu from sub-screens or active view
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (this.activeScreen !== 'menu') {
        this.showScreen('menu');
      }
    });
  }

  _renderLevelCards() {
    if (!this.levelGridEl) return;
    this.levelGridEl.innerHTML = '';

    const completedCount = this.levels.filter((lvl) => this.progress.isCompleted(lvl.id)).length;
    if (this.progressSummaryEl) {
      this.progressSummaryEl.textContent =
        `${this.progress.unlockedCount} of ${this.levels.length} Unlocked \u2022 ${completedCount} Completed`;
    }
    if (this.menuLevelsTag) {
      this.menuLevelsTag.textContent = `${this.progress.unlockedCount}/${this.levels.length} Open`;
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
            hint: `Level ${level.number} is locked — complete Level ${level.number - 1} first`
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
