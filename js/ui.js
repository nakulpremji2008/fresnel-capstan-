(function (global) {
  'use strict';

  const FC = (global.FC = global.FC || {});

  function createSound() {
    let ctx = null;
    let enabled = true;
    let ambientGain = null;
    let ambientStarted = false;

    function ensure() {
      if (!ctx && (window.AudioContext || window.webkitAudioContext)) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        ctx = new AudioCtx();
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (ctx && !ambientStarted && enabled) {
        startOceanAmbience();
      }
    }

    function startOceanAmbience() {
      if (!ctx || ambientStarted) return;
      ambientStarted = true;
      const bufSize = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * 0.4;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;

      // Gentle ocean wave swell LFO
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      ambientGain = ctx.createGain();
      ambientGain.gain.value = enabled ? 0.045 : 0;

      src.connect(filter);
      filter.connect(ambientGain);
      ambientGain.connect(ctx.destination);
      src.start();
      lfo.start();
    }

    function playClick() {
      if (!enabled) return;
      ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      // Brass ratchet click
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.045);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);

      // Subtle metallic chain clink
      const ch = ctx.createOscillator();
      const chGain = ctx.createGain();
      ch.type = 'square';
      ch.frequency.setValueAtTime(1180, now + 0.01);
      ch.frequency.exponentialRampToValueAtTime(640, now + 0.04);
      chGain.gain.setValueAtTime(0.012, now + 0.01);
      chGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      ch.connect(chGain);
      chGain.connect(ctx.destination);
      ch.start(now + 0.01);
      ch.stop(now + 0.05);
    }

    function playSplash() {
      if (!enabled) return;
      ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * 0.14);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 650;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
    }

    function playWin() {
      if (!enabled) return;
      ensure();
      if (!ctx) return;
      const notes = [392.0, 493.88, 587.33, 783.99];
      const now = ctx.currentTime;
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.09);
        gain.gain.setValueAtTime(0.001, now + i * 0.09);
        gain.gain.linearRampToValueAtTime(0.09, now + i * 0.09 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.58);
      });
    }

    return {
      isEnabled: () => enabled,
      toggle: () => {
        enabled = !enabled;
        if (ambientGain && ctx) {
          ambientGain.gain.setTargetAtTime(enabled ? 0.045 : 0, ctx.currentTime, 0.15);
        } else if (enabled) {
          ensure();
        }
        return enabled;
      },
      playClick,
      playSplash,
      playWin
    };
  }

  function createUI(engine) {
    const elSubtitle = document.getElementById('level-subtitle');
    const elLevel = document.getElementById('stat-level');
    const elTimer = document.getElementById('stat-timer');
    const elMoves = document.getElementById('stat-moves');
    const elPar = document.getElementById('stat-par');
    const elBeacons = document.getElementById('stat-beacons');
    const elCurrent = document.getElementById('stat-current');
    const elTension = document.getElementById('stat-tension');
    const elCapstan = document.getElementById('stat-capstan');
    const elFog = document.getElementById('stat-fog');
    const elEnergy = document.getElementById('stat-energy');
    const elHint = document.getElementById('hint-text');

    const btnMenu = document.getElementById('btn-menu');
    const btnPause = document.getElementById('btn-pause');
    const btnUndo = document.getElementById('btn-undo');
    const btnReset = document.getElementById('btn-reset');
    const btnLevels = document.getElementById('btn-levels');
    const btnSound = document.getElementById('btn-sound');
    const btnRotCcw = document.getElementById('btn-rot-ccw');
    const btnRotCw = document.getElementById('btn-rot-cw');
    const btnRatchet = document.getElementById('btn-ratchet');
    const pullForceInput = document.getElementById('pull-force');
    const pullForceVal = document.getElementById('pull-force-val');

    const pauseOverlay = document.getElementById('pause-overlay');
    const btnResume = document.getElementById('btn-resume');
    const btnPauseRestart = document.getElementById('btn-pause-restart');
    const btnPauseMenu = document.getElementById('btn-pause-menu');

    const menuOverlay = document.getElementById('menu-overlay');
    const menuPlay = document.getElementById('menu-play');
    const menuLevels = document.getElementById('menu-levels');
    const menuInstructions = document.getElementById('menu-instructions');
    const menuSettings = document.getElementById('menu-settings');
    const menuSound = document.getElementById('menu-sound');

    const instructionsOverlay = document.getElementById('instructions-overlay');
    const btnCloseInstructions = document.getElementById('btn-close-instructions');
    const btnInstructionsOk = document.getElementById('btn-instructions-ok');

    const settingsOverlay = document.getElementById('settings-overlay');
    const btnCloseSettings = document.getElementById('btn-close-settings');
    const btnSettingsOk = document.getElementById('btn-settings-ok');
    const setSound = document.getElementById('set-sound');
    const setHints = document.getElementById('set-hints');
    const btnClearProgress = document.getElementById('btn-clear-progress');
    const hintBar = document.getElementById('hint-bar');

    const winOverlay = document.getElementById('win-overlay');
    const winTitle = document.getElementById('win-title');
    const winSummary = document.getElementById('win-summary');
    const winStars = document.getElementById('win-stars');
    const btnReplay = document.getElementById('btn-replay');
    const btnNext = document.getElementById('btn-next');

    const loseOverlay = document.getElementById('lose-overlay');
    const loseTitle = document.getElementById('lose-title');
    const btnLoseRetry = document.getElementById('btn-lose-retry');
    const btnLoseMenu = document.getElementById('btn-lose-menu');

    const levelsOverlay = document.getElementById('levels-overlay');
    const levelGrid = document.getElementById('level-grid');
    const btnCloseLevels = document.getElementById('btn-close-levels');

    const sound = createSound();

    function syncSoundUI(on) {
      btnSound.textContent = on ? 'SFX: On' : 'SFX: Off';
      menuSound.textContent = on ? 'Sound: On' : 'Sound: Off';
      setSound.checked = on;
    }

    function showMenu() {
      hideWin();
      hideLevelSelect();
      instructionsOverlay.classList.add('hidden');
      settingsOverlay.classList.add('hidden');
      menuOverlay.classList.remove('hidden');
    }

    function hideMenu() {
      menuOverlay.classList.add('hidden');
    }

    function showPause() {
      pauseOverlay.classList.remove('hidden');
      btnPause.textContent = 'Resume';
    }

    function hidePause() {
      pauseOverlay.classList.add('hidden');
      btnPause.textContent = 'Pause';
    }

    btnMenu.addEventListener('click', () => {
      hidePause();
      showMenu();
    });
    btnPause.addEventListener('click', () => engine.togglePause());
    btnResume.addEventListener('click', () => engine.resume());
    btnPauseRestart.addEventListener('click', () => {
      hidePause();
      engine.resetLevel();
      engine.resume();
    });
    btnPauseMenu.addEventListener('click', () => {
      hidePause();
      showMenu();
    });
    window.addEventListener('keydown', (evt) => {
      if (evt.key === 'Escape' && menuOverlay.classList.contains('hidden')) {
        engine.togglePause();
      }
    });
    btnUndo.addEventListener('click', () => engine.undo());
    btnReset.addEventListener('click', () => engine.resetLevel());
    btnLevels.addEventListener('click', () => showLevelSelect());
    btnCloseLevels.addEventListener('click', () => hideLevelSelect());
    btnSound.addEventListener('click', () => syncSoundUI(sound.toggle()));

    function nudgeSelected(sign) {
      if (engine.state.won || engine.state.paused) return;
      const cap = engine.getCapstanById(engine.state.selectedId) || engine.state.capstans[0];
      if (!cap) return;
      const step = engine.state.ratchetEngaged ? (cap.stepDeg || 15) : 5;
      engine.setSelected(cap.id);
      engine.pushUndo();
      engine.applyRotation(cap.id, sign * step, true);
    }

    function toggleRatchet() {
      engine.state.ratchetEngaged = !engine.state.ratchetEngaged;
      btnRatchet.textContent = engine.state.ratchetEngaged ? 'Ratchet: On' : 'Ratchet: Off';
      sound.playClick();
    }

    btnRotCcw.addEventListener('click', () => nudgeSelected(-1));
    btnRotCw.addEventListener('click', () => nudgeSelected(1));
    btnRatchet.addEventListener('click', () => toggleRatchet());
    pullForceInput.addEventListener('input', () => {
      const v = parseFloat(pullForceInput.value) || 1.0;
      engine.state.pullForceScale = v;
      pullForceVal.textContent = v.toFixed(1) + '×';
    });
    window.addEventListener('keydown', (evt) => {
      if (evt.key && evt.key.toLowerCase() === 't') toggleRatchet();
    });

    menuPlay.addEventListener('click', () => {
      hideMenu();
      engine.loadLevel(engine.state.levelIndex);
    });
    menuLevels.addEventListener('click', () => {
      showLevelSelect();
    });
    menuInstructions.addEventListener('click', () => {
      instructionsOverlay.classList.remove('hidden');
    });
    menuSettings.addEventListener('click', () => {
      settingsOverlay.classList.remove('hidden');
    });
    menuSound.addEventListener('click', () => syncSoundUI(sound.toggle()));

    btnCloseInstructions.addEventListener('click', () => instructionsOverlay.classList.add('hidden'));
    btnInstructionsOk.addEventListener('click', () => instructionsOverlay.classList.add('hidden'));
    instructionsOverlay.addEventListener('click', (evt) => {
      if (evt.target === instructionsOverlay) instructionsOverlay.classList.add('hidden');
    });

    btnCloseSettings.addEventListener('click', () => settingsOverlay.classList.add('hidden'));
    btnSettingsOk.addEventListener('click', () => settingsOverlay.classList.add('hidden'));
    settingsOverlay.addEventListener('click', (evt) => {
      if (evt.target === settingsOverlay) settingsOverlay.classList.add('hidden');
    });
    setSound.addEventListener('change', () => {
      if (setSound.checked !== sound.isEnabled()) syncSoundUI(sound.toggle());
    });
    setHints.addEventListener('change', () => {
      hintBar.style.display = setHints.checked ? '' : 'none';
    });
    btnClearProgress.addEventListener('click', () => {
      engine.resetProgress();
      sound.playClick();
      btnClearProgress.textContent = 'Cleared!';
      setTimeout(() => { btnClearProgress.textContent = 'Reset Progress'; }, 1200);
    });

    btnReplay.addEventListener('click', () => {
      hideWin();
      engine.resetLevel();
    });
    btnNext.addEventListener('click', () => {
      hideWin();
      engine.nextLevel();
    });
    btnLoseRetry.addEventListener('click', () => {
      hideLose();
      engine.resetLevel();
    });
    btnLoseMenu.addEventListener('click', () => {
      hideLose();
      showMenu();
    });

    levelsOverlay.addEventListener('click', (evt) => {
      if (evt.target === levelsOverlay) hideLevelSelect();
    });

    function computeStars(moves, par) {
      if (moves <= par) return 3;
      if (moves <= par + 2) return 2;
      return 1;
    }

    function updateHUD(state) {
      const total = FC.LEVELS.length;
      const lvl = FC.LEVELS[state.levelIndex];
      elSubtitle.textContent = lvl.name;
      elLevel.textContent = (state.levelIndex + 1) + ' / ' + total;
      elMoves.textContent = String(state.moves);
      elPar.textContent = String(lvl.par);
      elHint.textContent = lvl.hint;

      const litCount = state.receivers.filter((r) => r.lit).length;
      elBeacons.textContent = litCount + ' / ' + state.receivers.length;

      // Dynamic timer
      if (elTimer) {
        if (typeof state.fogTimer === 'number') {
          elTimer.textContent = Math.ceil(state.fogTimer) + 's';
          elTimer.style.color = state.fogTimer <= 15 ? '#ff6b7a' : '#f0cf85';
        } else {
          elTimer.textContent = 'Open';
          elTimer.style.color = '';
        }
      }

      // Current direction & arrow
      if (elCurrent && lvl.current) {
        const deg = lvl.current.angleDeg;
        elCurrent.textContent = deg + '°';
      }

      // Chain tension (live load from turning capstans)
      if (elTension) {
        let maxTurn = 0;
        for (let i = 0; i < state.capstans.length; i++) {
          const c = state.capstans[i];
          maxTurn = Math.max(maxTurn, Math.abs(c.targetAngle - c.angle));
        }
        const pct = Math.min(100, Math.round((0.25 + Math.min(1, maxTurn / 10) * 0.75) * 100 * (lvl.chainTensionScale || 1)));
        elTension.textContent = pct + '%';
      }

      // Capstan status
      if (elCapstan) {
        const isTurning = state.capstans.some((c) => Math.abs(c.targetAngle - c.angle) > 0.4);
        elCapstan.textContent = isTurning ? 'Turning' : (state.ratchetEngaged ? 'Ratchet' : 'Free');
      }

      // Fog visibility
      if (elFog) {
        const d = typeof lvl.fogDensity === 'number' ? lvl.fogDensity : 0;
        elFog.textContent = d <= 0.005 ? 'Clear' : Math.round((1 - d) * 100) + '%';
      }

      // Energy remaining based on turns & pull force
      if (elEnergy) {
        const energy = Math.max(0, Math.round(100 - state.moves * 4 * (state.pullForceScale || 1)));
        elEnergy.textContent = energy + '%';
      }

      btnUndo.disabled = state.undoStack.length === 0;
    }

    function showWin(state) {
      const lvl = FC.LEVELS[state.levelIndex];
      const stars = computeStars(state.moves, lvl.par);
      winTitle.textContent = lvl.name;
      winSummary.textContent = 'Completed in ' + state.moves + ' turn' + (state.moves === 1 ? '' : 's') + ' (Par ' + lvl.par + ').';
      winStars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      btnNext.textContent = state.levelIndex < FC.LEVELS.length - 1 ? 'Next Sector' : 'Play Sector 1';
      winOverlay.classList.remove('hidden');
      sound.playWin();
    }

    function hideWin() {
      winOverlay.classList.add('hidden');
    }

    function showLose(state) {
      const lvl = FC.LEVELS[state.levelIndex];
      loseTitle.textContent = lvl.name + ' Failed';
      loseOverlay.classList.remove('hidden');
    }

    function hideLose() {
      loseOverlay.classList.add('hidden');
    }

    function showLevelSelect() {
      levelGrid.innerHTML = '';
      FC.LEVELS.forEach((lvl, idx) => {
        const unlocked = idx <= engine.state.unlockedLevel;
        const tile = document.createElement('button');
        const diffClass = (lvl.difficulty || 'Easy').toLowerCase();
        tile.className = 'level-tile'
          + (idx === engine.state.levelIndex ? ' active' : '')
          + (unlocked ? '' : ' locked');
        tile.disabled = !unlocked;
        const best = engine.state.bestStars[idx] || 0;
        const starStr = unlocked
          ? (best > 0 ? '★'.repeat(best) + '☆'.repeat(3 - best) : 'Unlocked')
          : 'Locked';
        tile.innerHTML =
          '<div class="tile-top">' +
            '<span class="num">LEVEL ' + (idx + 1) + '</span>' +
            '<span class="diff-badge ' + diffClass + '">' + lvl.difficulty + '</span>' +
          '</div>' +
          '<span class="name">' + lvl.name + '</span>' +
          '<span class="meta">Par ' + lvl.par + ' · ' + starStr + '</span>';
        if (unlocked) {
          tile.addEventListener('click', () => {
            hideMenu();
            hideLevelSelect();
            hideWin();
            engine.loadLevel(idx);
          });
        }
        levelGrid.appendChild(tile);
      });
      levelsOverlay.classList.remove('hidden');
    }

    function hideLevelSelect() {
      levelsOverlay.classList.add('hidden');
    }

    return {
      sound,
      updateHUD,
      showMenu,
      hideMenu,
      showPause,
      hidePause,
      showWin,
      hideWin,
      showLose,
      hideLose,
      showLevelSelect,
      hideLevelSelect,
      computeStars
    };
  }

  FC.createUI = createUI;
})(window);
