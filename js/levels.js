(function (global) {
  'use strict';

  const FC = (global.FC = global.FC || {});

  FC.LEVELS = [
    {
      name: 'I. First Light',
      par: 3,
      hint: 'Drag or click the brass capstan wheel to rotate its mirror and reflect the amber beam into the beacon.',
      emitters: [
        { id: 'em1', x: 140, y: 300, angle: 0, color: 'amber' }
      ],
      receivers: [
        { id: 'r1', x: 500, y: 120, color: 'amber' }
      ],
      capstans: [
        { id: 'c1', x: 500, y: 300, angle: 90, stepDeg: 15 }
      ],
      walls: [
        { x1: 280, y1: 110, x2: 280, y2: 220 }
      ],
      shutters: []
    },
    {
      name: 'II. Dual Bearing',
      par: 5,
      hint: 'Two independent capstans. Steer the beam north at the first wheel, then east into the harbor beacon.',
      emitters: [
        { id: 'em1', x: 120, y: 440, angle: 0, color: 'amber' }
      ],
      receivers: [
        { id: 'r1', x: 840, y: 160, color: 'amber' }
      ],
      capstans: [
        { id: 'c1', x: 460, y: 440, angle: 75, stepDeg: 15 },
        { id: 'c2', x: 460, y: 160, angle: 90, stepDeg: 15 }
      ],
      walls: [
        { x1: 630, y1: 300, x2: 630, y2: 560 },
        { x1: 220, y1: 260, x2: 360, y2: 260 }
      ],
      shutters: []
    },
    {
      name: 'III. Coupled Winch',
      par: 4,
      hint: 'Capstans A and B are gear-linked (dashed line): turning one counter-rotates the other.',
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
      name: 'IV. The Prism Gate',
      par: 2,
      hint: 'Rotate the Fresnel prism to split the white beam into amber and cyan rays that light both beacons.',
      emitters: [
        { id: 'em1', x: 120, y: 300, angle: 0, color: 'white' }
      ],
      receivers: [
        { id: 'r1', x: 654, y: 130, color: 'amber' },
        { id: 'r2', x: 654, y: 470, color: 'cyan' }
      ],
      capstans: [
        { id: 'p1', x: 360, y: 300, angle: 45, stepDeg: 15, kind: 'prism', prismColors: ['amber', 'cyan'], prismSpread: 30 }
      ],
      walls: [
        { x1: 800, y1: 180, x2: 800, y2: 420 }
      ],
      shutters: []
    },
    {
      name: 'V. Tide Shutter',
      par: 3,
      hint: 'Light the amber relay ring first to lift the tide shutter blocking the cyan lighthouse beam.',
      emitters: [
        { id: 'em1', x: 120, y: 150, angle: 0, color: 'amber' },
        { id: 'em2', x: 120, y: 310, angle: 0, color: 'cyan' }
      ],
      receivers: [
        { id: 'relay1', x: 460, y: 470, color: 'amber', triggersShutter: 's1' },
        { id: 'r2', x: 850, y: 310, color: 'cyan' }
      ],
      capstans: [
        { id: 'c1', x: 460, y: 150, angle: 0, stepDeg: 15 }
      ],
      walls: [
        { x1: 600, y1: 40, x2: 600, y2: 245 },
        { x1: 600, y1: 375, x2: 600, y2: 560 }
      ],
      shutters: [
        { id: 's1', x1: 600, y1: 245, x2: 600, y2: 375, color: 'amber' }
      ]
    },
    {
      name: 'VI. G1167: Grand Capstan',
      par: 4,
      hint: 'Align the Fresnel prism and counter-rotating twin capstans to ignite both outer beacons simultaneously.',
      emitters: [
        { id: 'em1', x: 96, y: 300, angle: 0, color: 'white' }
      ],
      receivers: [
        { id: 'r1', x: 830, y: 160, color: 'amber' },
        { id: 'r2', x: 830, y: 440, color: 'cyan' }
      ],
      capstans: [
        { id: 'p1', x: 280, y: 300, angle: 30, stepDeg: 15, kind: 'prism', prismColors: ['amber', 'cyan'], prismSpread: 30 },
        { id: 'c1', x: 522, y: 160, angle: 30, stepDeg: 15, links: [{ id: 'c2', ratio: -1 }] },
        { id: 'c2', x: 522, y: 440, angle: -30, stepDeg: 15, links: [{ id: 'c1', ratio: -1 }] }
      ],
      walls: [
        { x1: 680, y1: 240, x2: 680, y2: 360 }
      ],
      shutters: []
    }
  ];
})(window);
