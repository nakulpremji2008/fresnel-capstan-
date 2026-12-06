/**
 * Level registry and loader for G1167: Fresnel Capstan.
 * Designed for easy addition of new puzzle sectors.
 */

export const LEVELS = [
  {
    id: 'sector-00',
    name: 'Harbor Calibration',
    worldSize: { width: 1200, height: 720 },
    capstans: [],
    barges: [],
    beacons: [],
    obstacles: []
  }
];

/**
 * Retrieve a level definition by index.
 * @param {number} index
 * @returns {object}
 */
export function getLevel(index = 0) {
  return LEVELS[index] ?? LEVELS[0];
}
