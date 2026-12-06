/**
 * Level registry and loader for G1167: Fresnel Capstan.
 * Defines the coastal lighthouse environment, harbor geometry, currents,
 * rocks, capstans, barges, and anchor chains in logical world coordinates (1200x720).
 */

export const LEVELS = [
  {
    id: 'sector-01',
    name: 'Breakwater Basin',
    worldSize: { width: 1200, height: 720 },

    // Rocky headland & stone breakwater sheltering the harbor
    landmasses: {
      headland: [
        { x: -80, y: -80 },
        { x: 350, y: -80 },
        { x: 320, y: 78 },
        { x: 268, y: 140 },
        { x: 256, y: 215 },
        { x: 210, y: 278 },
        { x: 132, y: 318 },
        { x: 52, y: 342 },
        { x: -80, y: 365 }
      ],
      breakwater: [
        { x: 225, y: 256 },
        { x: 315, y: 345 },
        { x: 378, y: 438 },
        { x: 392, y: 498 },
        { x: 344, y: 518 },
        { x: 316, y: 462 },
        { x: 262, y: 374 },
        { x: 185, y: 294 }
      ],
      harborShore: [
        { x: 1020, y: -80 },
        { x: 1280, y: -80 },
        { x: 1280, y: 800 },
        { x: 985, y: 800 },
        { x: 998, y: 615 },
        { x: 1035, y: 520 },
        { x: 1048, y: 390 },
        { x: 1038, y: 240 },
        { x: 1005, y: 120 }
      ]
    },

    // Coastal lighthouse positioned on the rocky headland
    lighthouse: {
      x: 168,
      y: 175,
      baseRadius: 42,
      towerRadius: 25,
      beamAngle: 0.35,
      beamSpeed: 0.28,
      beamRange: 860,
      beamSpread: 0.19
    },

    // Wooden piers, quay apron, bollards, lanterns, and cargo berth zone
    harbor: {
      quayWall: { x: 1012, y: 215, width: 52, height: 340 },
      docks: [
        { x: 838, y: 255, width: 184, height: 36, orientation: 'horizontal' },
        { x: 822, y: 465, width: 204, height: 40, orientation: 'horizontal' }
      ],
      berthZone: { x: 825, y: 315, width: 176, height: 124, label: 'BERTH A-01' },
      bollards: [
        { x: 856, y: 273 },
        { x: 942, y: 273 },
        { x: 842, y: 485 },
        { x: 938, y: 485 },
        { x: 1018, y: 375 }
      ],
      lanterns: [
        { x: 848, y: 260 },
        { x: 992, y: 260 },
        { x: 834, y: 500 },
        { x: 992, y: 500 }
      ]
    },

    // Beacon-prism capstans mounted on sea caisson & breakwater head
    capstans: [
      {
        id: 'capstan-main',
        x: 525,
        y: 350,
        radius: 30,
        angle: -0.45,
        spinSpeed: 0.32,
        beamSpread: 0.16,
        beamRange: 340,
        prismColor: '#5eead4'
      },
      {
        id: 'capstan-jetty',
        x: 362,
        y: 486,
        radius: 26,
        angle: -0.78,
        spinSpeed: -0.22,
        beamSpread: 0.15,
        beamRange: 270,
        prismColor: '#f6c95d'
      }
    ],

    // Heavy cargo barges in the basin & approach channel
    barges: [
      {
        id: 'barge-alpha',
        name: 'MV FERRUM',
        x: 685,
        y: 265,
        angle: -0.18,
        length: 118,
        width: 50,
        hullColor: '#254a63',
        trimColor: '#d97706',
        cargoStyle: 'crates'
      },
      {
        id: 'barge-beta',
        name: 'MV SILTWIND',
        x: 590,
        y: 525,
        angle: 0.14,
        length: 126,
        width: 52,
        hullColor: '#214159',
        trimColor: '#38bdf8',
        cargoStyle: 'containers'
      }
    ],

    // Seabed anchor buoys & chain links
    buoys: [
      { id: 'buoy-north', x: 782, y: 145, radius: 13 }
    ],

    chains: [
      {
        from: { type: 'capstan', id: 'capstan-main' },
        to: { type: 'bargeBow', id: 'barge-alpha' },
        sag: 18,
        tension: 0.85
      },
      {
        from: { type: 'bargeStern', id: 'barge-alpha' },
        to: { type: 'buoy', id: 'buoy-north' },
        sag: 26,
        tension: 0.55
      },
      {
        from: { type: 'capstan', id: 'capstan-jetty' },
        to: { type: 'bargeBow', id: 'barge-beta' },
        sag: 22,
        tension: 0.72
      },
      {
        from: { type: 'bargeStern', id: 'barge-beta' },
        to: { type: 'point', x: 842, y: 485 },
        sag: 28,
        tension: 0.45
      }
    ],

    // Animated ocean current channels
    currents: [
      {
        id: 'current-outer',
        points: [
          { x: 355, y: 125 },
          { x: 540, y: 165 },
          { x: 745, y: 188 },
          { x: 935, y: 135 }
        ],
        width: 72,
        speed: 44
      },
      {
        id: 'current-channel',
        points: [
          { x: 140, y: 615 },
          { x: 390, y: 605 },
          { x: 675, y: 585 },
          { x: 920, y: 615 }
        ],
        width: 80,
        speed: 52
      }
    ],

    // Coastal rock clusters and submerged shoals
    rocks: [
      { x: 430, y: 112, radius: 26, seed: 11 },
      { x: 472, y: 132, radius: 16, seed: 23 },
      { x: 112, y: 448, radius: 34, seed: 37 },
      { x: 164, y: 478, radius: 19, seed: 41 },
      { x: 265, y: 595, radius: 28, seed: 53 },
      { x: 752, y: 642, radius: 32, seed: 67 },
      { x: 805, y: 626, radius: 18, seed: 71 },
      { x: 892, y: 108, radius: 24, seed: 83 },
      { x: 285, y: 245, radius: 20, seed: 97 }
    ]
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
