(function (global) {
  'use strict';

  const FC = (global.FC = global.FC || {});

  FC.LEVELS = [
    {
      name: 'First Light (Tutorial)',
      difficulty: 'Easy',
      par: 3,
      bargeCount: 1,
      bargeMass: 100,
      fogDensity: 0,
      chainTensionScale: 0.85,
      current: { angleDeg: 15, strength: 12, pulseFreq: 0.5, pulseAmp: 3 },
      hint: 'Tutorial: Drag or click Capstan A to rotate both chain-linked wheels and steer the beam into the beacon.',
      emitters: [
        { id: 'em1', x: 140, y: 420, angle: 0, color: 'amber' }
      ],
      receivers: [
        { id: 'r1', x: 820, y: 180, color: 'amber' }
      ],
      capstans: [
        { id: 'c1', x: 480, y: 420, angle: 90, stepDeg: 15, links: [{ id: 'c2', ratio: 1 }] },
        { id: 'c2', x: 480, y: 180, angle: 90, stepDeg: 15, links: [{ id: 'c1', ratio: 1 }] }
      ],
      walls: [],
      shutters: []
    },
    {
      name: 'Dual Bearing',
      difficulty: 'Easy',
      par: 4,
      bargeCount: 2,
      bargeMass: 115,
      fogDensity: 0.12,
      chainTensionScale: 0.95,
      current: { angleDeg: 155, strength: 18, pulseFreq: 0.7, pulseAmp: 5 },
      hint: 'Two barges, two docks, two separate routes. Align each capstan independently to guide both amber and cyan beams.',
      emitters: [
        { id: 'em1', x: 120, y: 230, angle: 0, color: 'amber' },
        { id: 'em2', x: 120, y: 390, angle: 0, color: 'cyan' }
      ],
      receivers: [
        { id: 'r1', x: 520, y: 90, color: 'amber' },
        { id: 'r2', x: 520, y: 520, color: 'cyan' }
      ],
      capstans: [
        { id: 'c1', x: 520, y: 230, angle: 90, stepDeg: 15 },
        { id: 'c2', x: 520, y: 390, angle: 90, stepDeg: 15 }
      ],
      walls: [],
      shutters: []
    },
    {
      name: 'Coupled Winch',
      difficulty: 'Medium',
      par: 4,
      bargeCount: 2,
      bargeMass: 125,
      fogDensity: 0.20,
      fogDeadline: 120,
      chainTensionScale: 1.05,
      current: { angleDeg: -35, strength: 22, pulseFreq: 0.85, pulseAmp: 7 },
      hint: 'Capstans A and B are linked by an anchor chain: turning one counter-rotates the other.',
      emitters: [
        { id: 'em1', x: 120, y: 450, angle: 0, color: 'amber' }
      ],
      receivers: [
        { id: 'r1', x: 740, y: 450, color: 'amber' }
      ],
      capstans: [
        { id: 'c1', x: 400, y: 450, angle: 90, stepDeg: 15, links: [{ id: 'c2', ratio: -1 }] },
        { id: 'c2', x: 400, y: 160, angle: 180, stepDeg: 15, links: [{ id: 'c1', ratio: -1 }] },
        { id: 'c3', x: 740, y: 160, angle: 15, stepDeg: 15 }
      ],
      walls: [
        { x1: 570, y1: 320, x2: 570, y2: 560 }
      ],
      shutters: []
    },
    {
      name: 'Harbor Passage',
      difficulty: 'Hard',
      par: 4,
      bargeCount: 1,
      bargeMass: 140,
      fogDensity: 0.32,
      fogDeadline: 105,
      chainTensionScale: 1.20,
      current: { angleDeg: 90, strength: 28, pulseFreq: 0.95, pulseAmp: 9 },
      hint: 'Guide the single beam past the stationary reef obstacles through light fog to reach the destination dock.',
      emitters: [
        { id: 'em1', x: 110, y: 170, angle: 0, color: 'amber' }
      ],
      receivers: [
        { id: 'r1', x: 850, y: 420, color: 'amber' }
      ],
      capstans: [
        { id: 'c1', x: 420, y: 170, angle: 0, stepDeg: 15 },
        { id: 'c2', x: 420, y: 420, angle: 90, stepDeg: 15 }
      ],
      walls: [
        { x1: 600, y1: 110, x2: 600, y2: 290 },
        { x1: 250, y1: 310, x2: 250, y2: 490 }
      ],
      shutters: []
    },
    {
      name: 'G1167: Grand Capstan',
      difficulty: 'Master',
      par: 6,
      bargeCount: 3,
      bargeMass: 160,
      fogDensity: 0.42,
      fogDeadline: 140,
      chainTensionScale: 1.35,
      current: { angleDeg: -145, strength: 34, pulseFreq: 1.1, pulseAmp: 12 },
      hint: 'Deliver all three barges: align the Fresnel prism and simple capstans to light the amber, cyan, and ruby docks.',
      emitters: [
        { id: 'em1', x: 96, y: 240, angle: 0, color: 'white' },
        { id: 'em2', x: 96, y: 455, angle: 0, color: 'ruby' }
      ],
      receivers: [
        { id: 'r1', x: 840, y: 120, color: 'amber' },
        { id: 'r2', x: 840, y: 360, color: 'cyan' },
        { id: 'r3', x: 840, y: 495, color: 'ruby' }
      ],
      capstans: [
        { id: 'p1', x: 280, y: 240, angle: 30, stepDeg: 15, kind: 'prism', prismColors: ['amber', 'cyan'], prismSpread: 30 },
        { id: 'c1', x: 522, y: 100, angle: 15, stepDeg: 15, links: [{ id: 'c2', ratio: -1 }] },
        { id: 'c2', x: 522, y: 380, angle: -15, stepDeg: 15, links: [{ id: 'c1', ratio: -1 }] },
        { id: 'c3', x: 460, y: 455, angle: 0, stepDeg: 15 }
      ],
      walls: [
        { x1: 680, y1: 190, x2: 680, y2: 300 }
      ],
      shutters: []
    }
  ];
})(window);
