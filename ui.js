/**
 * HUD, Main Menu, Level Selection, Instructions, and Settings UI controller
 * for G1167: Fresnel Capstan.
 */

const STORAGE_KEY = 'g1167_fresnel_capstan_settings';

export const DEFAULT_SETTINGS = Object.freeze({
  soundEnabled: true,
  showCurrents: true,
  showMist: true,
  beamIntensity: 'high'
});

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

    // HUD elements
    this.levelEl = document.getElementById('hud-level');
    this.statusEl = document.getElementById('hud-status');
    this.hintEl = document.getElementById('hud-hint');
    this.overlayEl = document.getElementById('ui-overlay');

    this.hudLevelsBtn = document.getElementById('btn-hud-levels');
    this.hudMenuBtn = document.getElementById('btn-hud-menu');
    this.hudSoundBtn = document.getElementById('btn-hud-sound');

    // Screen elements
    this.screens = {
      menu: document.getElementById('screen-menu'),
      levels: document.getElementById('screen-levels'),
      instructions: document.getElementById('screen-instructions'),
      settings: document.getElementById('screen-settings')
    };

    // Main menu & modal controls
    this.playBtn = document.getElementById('btn-play');
    this.levelsBtn = document.getElementById('btn-levels');
    this.instructionsBtn = document.getElementById('btn-instructions');
    this.settingsBtn = document.getElementById('btn-settings');
    this.menuSoundBtn = document.getElementById('btn-menu-sound');
    this.instructionsPlayBtn = document.getElementById('btn-instructions-play');
    this.levelGridEl = document.getElementById('level-grid');

    // Settings controls
    this.settingSoundBtn = document.getElementById('btn-setting-sound');
    this.settingCurrentsBtn = document.getElementById('btn-setting-currents');
    this.settingMistBtn = document.getElementById('btn-setting-mist');
    this.settingsResetBtn = document.getElementById('btn-settings-reset');
    this.beamButtons = Array.from(document.querySelectorAll('[data-beam]'));
    this.backButtons = Array.from(document.querySelectorAll('[data-nav]'));
  }

  /**
   * Bind all menu, modal, HUD, and keyboard actions.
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
   * Transition to a menu screen or enter active sector view ('playing').
   * @param {'menu'|'levels'|'instructions'|'settings'|'playing'} screenName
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
    if (this.hudMenuBtn) {
      this.hudMenuBtn.classList.toggle('is-hidden', !isPlaying);
    }
    if (this.hudLevelsBtn) {
      this.hudLevelsBtn.classList.toggle('is-hidden', !isPlaying);
    }

    if (screenName === 'menu') {
      this.setStatus({
        status: 'Main Menu',
        hint: 'Select Play Game to chart a harbor sector'
      });
    } else if (screenName === 'levels') {
      this.setStatus({
        status: 'Level Selection',
        hint: 'Choose a coastal sector to load'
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
    // Play Game opens Level Selection screen per specification
    this.playBtn?.addEventListener('click', () => {
      this.showScreen('levels');
    });

    this.levelsBtn?.addEventListener('click', () => {
      this.showScreen('levels');
    });

    this.instructionsBtn?.addEventListener('click', () => {
      this.showScreen('instructions');
    });

    this.settingsBtn?.addEventListener('click', () => {
      this.showScreen('settings');
    });

    this.instructionsPlayBtn?.addEventListener('click', () => {
      this.showScreen('levels');
    });

    // Sound toggles
    this.menuSoundBtn?.addEventListener('click', () => this.toggleSound());
    this.hudSoundBtn?.addEventListener('click', () => this.toggleSound());
    this.settingSoundBtn?.addEventListener('click', () => this.toggleSound());

    // HUD navigation buttons
    this.hudMenuBtn?.addEventListener('click', () => {
      this.showScreen('menu');
    });
    this.hudLevelsBtn?.addEventListener('click', () => {
      this.showScreen('levels');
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

    this.levels.forEach((level, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card';
      if (index === this.currentLevelIndex) {
        card.classList.add('is-current');
      }
      card.setAttribute('role', 'listitem');
      card.dataset.levelIndex = String(index);

      card.innerHTML = `
        <div class="level-card-top">
          <span class="level-num">SECTOR ${level.number ?? `0${index + 1}`}</span>
          <span class="level-diff">${level.difficulty ?? 'Standard'}</span>
        </div>
        <h3 class="level-name">${level.name}</h3>
        <p class="level-desc">${level.description ?? ''}</p>
        <span class="level-launch">Enter Sector &rarr;</span>
      `;

      card.addEventListener('click', () => {
        this.currentLevelIndex = index;
        this._updateSelectedLevelCard();
        this.sound?.playSelect();
        this.onSelectLevel?.(index);
        this.showScreen('playing', { silent: true });
      });

      this.levelGridEl.appendChild(card);
    });
  }

  _updateSelectedLevelCard() {
    if (!this.levelGridEl) return;
    const cards = this.levelGridEl.querySelectorAll('.level-card');
    cards.forEach((card) => {
      const idx = Number(card.dataset.levelIndex);
      card.classList.toggle('is-current', idx === this.currentLevelIndex);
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
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  _saveSettings() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota or privacy-mode errors.
    }
  }
}
