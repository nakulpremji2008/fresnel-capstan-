/**
 * Input & pointer/touch/keyboard controller for G1167: Fresnel Capstan.
 * Tracks mouse & touch pointer coordinates, press/release edges, keyboard hold states,
 * and prevents accidental browser scrolling during gameplay.
 */

const SCROLL_GUARD_KEYS = new Set([
  'space',
  'arrowleft',
  'arrowright',
  'arrowup',
  'arrowdown'
]);

export class Controls {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ onKeyAction?: (key: string, event: KeyboardEvent) => void, isGameplayActive?: () => boolean }} [options]
   */
  constructor(canvas, { onKeyAction = null, isGameplayActive = null } = {}) {
    this.canvas = canvas;
    this.onKeyAction = onKeyAction;
    this.isGameplayActive = isGameplayActive;

    this.pointer = {
      x: 0,
      y: 0,
      worldX: 0,
      worldY: 0,
      down: false,
      active: false,
      isTouch: false,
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
      this.pointer.isTouch = event.pointerType === 'touch';
      this.pointer.active = true;
    };

    const onPointerDown = (event) => {
      onPointerMove(event);
      if (!this.pointer.down) {
        this.pointer.justPressed = true;
      }
      this.pointer.down = true;
      if (event.pointerId !== undefined) {
        try {
          this.canvas.setPointerCapture?.(event.pointerId);
        } catch {
          // Ignore synthetic or unsupported pointer capture.
        }
      }
    };

    const onPointerUp = (event) => {
      if (this.pointer.down) {
        this.pointer.justReleased = true;
      }
      this.pointer.down = false;
      if (event?.pointerId !== undefined) {
        try {
          this.canvas.releasePointerCapture?.(event.pointerId);
        } catch {
          // Ignore if not captured.
        }
      }
    };

    const onPointerLeave = () => {
      if (!this.pointer.down) {
        this.pointer.active = false;
      }
    };

    // Prevent touch scrolling / pull-to-refresh on the game canvas
    const onTouchPreventScroll = (event) => {
      if (event.cancelable) {
        event.preventDefault();
      }
    };

    const onKeyDown = (event) => {
      const rawKey = event.key === ' ' || event.code === 'Space' ? 'space' : event.key.toLowerCase();
      const tag = event.target?.tagName;
      const inEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (!inEditable && SCROLL_GUARD_KEYS.has(rawKey)) {
        const active = this.isGameplayActive ? this.isGameplayActive() : true;
        if (active && event.cancelable !== false) {
          event.preventDefault();
        }
      }

      if (!this.keysDown.has(rawKey)) {
        this.keysDown.add(rawKey);
        this.onKeyAction?.(rawKey, event);
      }
    };

    const onKeyUp = (event) => {
      const rawKey = event.key === ' ' || event.code === 'Space' ? 'space' : event.key.toLowerCase();
      this.keysDown.delete(rawKey);
    };

    const onWindowBlur = () => {
      this.keysDown.clear();
      this.pointer.down = false;
    };

    this.canvas.addEventListener('pointermove', onPointerMove);
    this.canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    this.canvas.addEventListener('pointerleave', onPointerLeave);
    this.canvas.addEventListener('touchstart', onTouchPreventScroll, { passive: false });
    this.canvas.addEventListener('touchmove', onTouchPreventScroll, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    this._boundHandlers = [
      [this.canvas, 'pointermove', onPointerMove],
      [this.canvas, 'pointerdown', onPointerDown],
      [window, 'pointerup', onPointerUp],
      [window, 'pointercancel', onPointerUp],
      [this.canvas, 'pointerleave', onPointerLeave],
      [this.canvas, 'touchstart', onTouchPreventScroll],
      [this.canvas, 'touchmove', onTouchPreventScroll],
      [window, 'keydown', onKeyDown],
      [window, 'keyup', onKeyUp],
      [window, 'blur', onWindowBlur]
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
