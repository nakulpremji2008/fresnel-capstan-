/**
 * HUD and overlay UI management for G1167: Fresnel Capstan.
 */

export class GameUI {
  constructor() {
    this.levelEl = document.getElementById('hud-level');
    this.statusEl = document.getElementById('hud-status');
    this.hintEl = document.getElementById('hud-hint');
    this.overlayEl = document.getElementById('ui-overlay');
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
}
