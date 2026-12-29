(function (global) {
  'use strict';

  const FC = (global.FC = global.FC || {});

  function createSound() {
    let ctx = null;
    let enabled = true;

    function ensure() {
      if (!ctx && (window.AudioContext || window.webkitAudioContext)) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        ctx = new AudioCtx();
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    }

    function playClick() {
      if (!enabled) return;
      ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.045);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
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
        return enabled;
      },
      playClick,
      playWin
    };
  }

  function createUI(engine) {
    const elSubtitle = document.getElementById('level-subtitle');
    const elLevel = document.getElementById('stat-level');
    const elMoves = document.getElementById('stat-moves');
    const elPar = document.getElementById('stat-par');
    const elBeacons = document.getElementById('stat-beacons');
    const elHint = document.getElementById('hint-text');

    const btnUndo = document.getElementById('btn-undo');
    const btnReset = document.getElementById('btn-reset');
    const btnLevels = document.getElementById('btn-levels');
    const btnSound = document.getElementById('btn-sound');

    const winOverlay = document.getElementById('win-overlay');
    const winTitle = document.getElementById('win-title');
    const winSummary = document.getElementById('win-summary');
    const winStars = document.getElementById('win-stars');
    const btnReplay = document.getElementById('btn-replay');
    const btnNext = document.getElementById('btn-next');

    const levelsOverlay = document.getElementById('levels-overlay');
    const levelGrid = document.getElementById('level-grid');
    const btnCloseLevels = document.getElementById('btn-close-levels');

    const sound = createSound();

    btnUndo.addEventListener('click', () => engine.undo());
    btnReset.addEventListener('click', () => engine.resetLevel());
    btnLevels.addEventListener('click', () => showLevelSelect());
    btnCloseLevels.addEventListener('click', () => hideLevelSelect());
    btnSound.addEventListener('click', () => {
      const on = sound.toggle();
      btnSound.textContent = on ? 'SFX: On' : 'SFX: Off';
    });

    btnReplay.addEventListener('click', () => {
      hideWin();
      engine.resetLevel();
    });
    btnNext.addEventListener('click', () => {
      hideWin();
      engine.nextLevel();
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

    function showLevelSelect() {
      levelGrid.innerHTML = '';
      FC.LEVELS.forEach((lvl, idx) => {
        const tile = document.createElement('button');
        tile.className = 'level-tile' + (idx === engine.state.levelIndex ? ' active' : '');
        const best = engine.state.bestStars[idx] || 0;
        const starStr = best > 0 ? '★'.repeat(best) + '☆'.repeat(3 - best) : 'Unlit';
        tile.innerHTML =
          '<span class="num">SECTOR ' + (idx + 1) + '</span>' +
          '<span class="name">' + lvl.name + '</span>' +
          '<span class="meta">Par ' + lvl.par + ' · ' + starStr + '</span>';
        tile.addEventListener('click', () => {
          hideLevelSelect();
          hideWin();
          engine.loadLevel(idx);
        });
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
      showWin,
      hideWin,
      showLevelSelect,
      hideLevelSelect,
      computeStars
    };
  }

  FC.createUI = createUI;
})(window);
