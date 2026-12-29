(function () {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const engine = window.FC.createEngine(canvas);
  const ui = window.FC.createUI(engine);
  engine.setUI(ui);
  window.FC.createControls(canvas, engine);
  engine.start();
})();
