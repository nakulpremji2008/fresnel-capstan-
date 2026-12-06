/**
 * Input & pointer/keyboard controller for G1167: Fresnel Capstan.
 */

export class Controls {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.pointer = { x: 0, y: 0, down: false, active: false };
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
      this.pointer.down = true;
    };

    const onPointerUp = () => {
      this.pointer.down = false;
    };

    const onPointerLeave = () => {
      this.pointer.active = false;
      this.pointer.down = false;
    };

    this.canvas.addEventListener('pointermove', onPointerMove);
    this.canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    this.canvas.addEventListener('pointerleave', onPointerLeave);

    this._boundHandlers = [
      [this.canvas, 'pointermove', onPointerMove],
      [this.canvas, 'pointerdown', onPointerDown],
      [window, 'pointerup', onPointerUp],
      [this.canvas, 'pointerleave', onPointerLeave]
    ];
  }

  detach() {
    for (const [target, type, handler] of this._boundHandlers) {
      target.removeEventListener(type, handler);
    }
    this._boundHandlers = [];
  }
}
