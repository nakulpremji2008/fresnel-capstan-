/**
 * Input & pointer/keyboard controller for G1167: Fresnel Capstan.
 * Tracks screen/world pointer coordinates, click edges, and keyboard shortcuts.
 */

export class Controls {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ onKeyAction?: (key: string) => void }} [options]
   */
  constructor(canvas, { onKeyAction = null } = {}) {
    this.canvas = canvas;
    this.onKeyAction = onKeyAction;
    this.pointer = {
      x: 0,
      y: 0,
      worldX: 0,
      worldY: 0,
      down: false,
      active: false,
      justPressed: false,
      justReleased: false
    };
    this.keysDown = new Set();
    this._boundHandlers = [];
  }

  attach() {
    const onPointerMove = (event) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = event.clientX - rect.left;
      this.pointer.y = event.clientY - rect.top;
      this.pointer.active = true;
    };

    const onPointerDown = (event) => {
      onPointerMove(event);
      if (!this.pointer.down) {
        this.pointer.justPressed = true;
      }
      this.pointer.down = true;
    };

    const onPointerUp = () => {
      if (this.pointer.down) {
        this.pointer.justReleased = true;
      }
      this.pointer.down = false;
    };

    const onPointerLeave = () => {
      this.pointer.active = false;
      this.pointer.down = false;
    };

    const onKeyDown = (event) => {
      const key = event.key.toLowerCase();
      if (!this.keysDown.has(key)) {
        this.keysDown.add(key);
        this.onKeyAction?.(key, event);
      }
    };

    const onKeyUp = (event) => {
      this.keysDown.delete(event.key.toLowerCase());
    };

    this.canvas.addEventListener('pointermove', onPointerMove);
    this.canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    this.canvas.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    this._boundHandlers = [
      [this.canvas, 'pointermove', onPointerMove],
      [this.canvas, 'pointerdown', onPointerDown],
      [window, 'pointerup', onPointerUp],
      [this.canvas, 'pointerleave', onPointerLeave],
      [window, 'keydown', onKeyDown],
      [window, 'keyup', onKeyUp]
    ];
  }

  /**
   * Convert screen pointer coordinates into world coordinates for the active camera.
   * @param {{ scale: number, offsetX: number, offsetY: number }} camera
   */
  updateWorldPointer(camera) {
    this.pointer.worldX = (this.pointer.x - camera.offsetX) / camera.scale;
    this.pointer.worldY = (this.pointer.y - camera.offsetY) / camera.scale;
  }

  /**
   * Clear single-frame edge flags after each update step.
   */
  consumeFrameEvents() {
    this.pointer.justPressed = false;
    this.pointer.justReleased = false;
  }

  /**
   * @param {string} key
   * @returns {boolean}
   */
  isKeyDown(key) {
    return this.keysDown.has(key.toLowerCase());
  }

  detach() {
    for (const [target, type, handler] of this._boundHandlers) {
      target.removeEventListener(type, handler);
    }
    this._boundHandlers = [];
    this.keysDown.clear();
  }
}
