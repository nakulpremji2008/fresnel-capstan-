/**
 * Level registry and loader for G1167: Fresnel Capstan.
 * Defines 5 progressive coastal lighthouse sectors in logical world coordinates (1200x720).
 */

export const LEVELS = [
  {
    id: 'level-01',
    number: 1,
    name: 'Basic Capstan Training',
    difficulty: 'Easy',
    description: 'Engage the ratchet, link the anchor chain, and haul a heavy barge against shifting currents.',
    tutorialEnabled: true,
    hudConfig: {
      theme: 'training',
      accentColor: '#38bdf8',
      timerMode: 'elapsed',
      timerLabel: 'Training Pace',
      parTime: 90,
      showFog: true,
      showWind: false,
      showEnergy: false,
      showCapacity: false,
      objectiveLabel: 'Dock MV HARBOR inside BERTH 01'
    },
    loseConditions: {
      boundaryExit: true,
      maxCollisions: 8,
      specificLabel: 'Excessive Reef Grounding',
      specificReason: 'Repeated reef or shore impacts disabled MV HARBORLIGHT during training.'
    },
    worldSize: { width: 1200, height: 720 },
    weather: { waveAmp: 1.0, fogAlpha: 0 },
    fog: {
      enabled: false,
      intensity: 0,
      ambientHaze: 0,
      summary: 'Clear Skies',
      bands: []
    },

    landmasses: {
      headland: [
        { x: -80, y: -80 },
        { x: 340, y: -80 },
        { x: 310, y: 80 },
        { x: 262, y: 145 },
        { x: 248, y: 215 },
        { x: 202, y: 278 },
        { x: 125, y: 318 },
        { x: 48, y: 342 },
        { x: -80, y: 365 }
      ],
      breakwater: [
        { x: 218, y: 258 },
        { x: 308, y: 342 },
        { x: 372, y: 432 },
        { x: 386, y: 488 },
        { x: 338, y: 508 },
        { x: 310, y: 454 },
        { x: 256, y: 370 },
        { x: 180, y: 294 }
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

    lighthouse: {
      x: 164,
      y: 175,
      baseRadius: 42,
      towerRadius: 25,
      beamAngle: 0.35,
      beamSpeed: 0.25,
      beamRange: 860,
      beamSpread: 0.19
    },

    harbor: {
      quayWall: { x: 1012, y: 215, width: 52, height: 340 },
      docks: [
        { x: 805, y: 255, width: 215, height: 36, orientation: 'horizontal' },
        { x: 805, y: 465, width: 215, height: 40, orientation: 'horizontal' }
      ],
      berthZone: { x: 805, y: 315, width: 165, height: 124, label: 'BERTH 01' },
      bollards: [
        { x: 825, y: 273 },
        { x: 930, y: 273 },
        { x: 825, y: 485 },
        { x: 930, y: 485 },
        { x: 1018, y: 375 }
      ],
      lanterns: [
        { x: 822, y: 260 },
        { x: 988, y: 260 },
        { x: 822, y: 500 },
        { x: 988, y: 500 }
      ]
    },

    capstans: [
      {
        id: 'capstan-train',
        label: 'Node A1',
        x: 1004,
        y: 377,
        radius: 26,
        angle: Math.PI,
        spinSpeed: 0,
        nodeMode: 'two-node',
        attachmentCount: 2,
        ratchetDirection: 1,
        ratchetEngaged: false,
        pullPower: 1.15,
        chainMode: 'haul',
        beamSpread: 0.16,
        beamRange: 340,
        prismColor: '#5eead4'
      },
      {
        id: 'capstan-relay',
        label: 'Node A2',
        x: 590,
        y: 515,
        radius: 26,
        angle: -0.55,
        spinSpeed: 0,
        nodeMode: 'two-node',
        attachmentCount: 2,
        ratchetDirection: 1,
        ratchetEngaged: true,
        chainMode: 'haul',
        beamSpread: 0.15,
        beamRange: 270,
        prismColor: '#f6c95d'
      }
    ],

    barges: [
      {
        id: 'barge-cadet',
        name: 'MV HARBORLIGHT',
        x: 565,
        y: 377,
        angle: 0,
        length: 118,
        width: 50,
        mass: 2.0,
        hullColor: '#254a63',
        trimColor: '#d97706',
        cargoStyle: 'crates'
      }
    ],

    buoys: [{ id: 'buoy-train', x: 755, y: 595, radius: 13 }],

    chains: [
      {
        from: { type: 'capstan', id: 'capstan-relay', slot: 0 },
        to: { type: 'buoy', id: 'buoy-train' },
        sag: 18
      },
      {
        from: { type: 'capstan', id: 'capstan-relay', slot: 1 },
        to: { type: 'capstan', id: 'capstan-train', slot: 1 },
        sag: 24
      }
    ],

    currentSummary: 'Shifting Tide',
    currents: [
      {
        id: 'current-basin-shifting',
        label: 'SHIFTING TIDE 1.8 KT',
        pattern: 'shifting',
        frequency: 0.6,
        shiftAmp: 10,
        points: [
          { x: 880, y: 377 },
          { x: 745, y: 377 },
          { x: 615, y: 377 },
          { x: 520, y: 377 }
        ],
        width: 120,
        speed: 24
      },
      {
        id: 'current-calm',
        label: 'OUTER DRIFT',
        pattern: 'shifting',
        frequency: 0.5,
        shiftAmp: 8,
        points: [
          { x: 350, y: 155 },
          { x: 560, y: 185 },
          { x: 780, y: 165 },
          { x: 945, y: 140 }
        ],
        width: 68,
        speed: 30
      }
    ],

    rocks: [
      { x: 435, y: 120, radius: 24, seed: 11 },
      { x: 115, y: 455, radius: 30, seed: 37 },
      { x: 265, y: 590, radius: 26, seed: 53 },
      { x: 765, y: 630, radius: 28, seed: 67 }
    ]
  },

  {
    id: 'level-02',
    number: 2,
    name: 'Advanced Capstan Navigation',
    difficulty: 'Normal',
    description: 'Leapfrog multi-node capstans across strong shifting currents before the fog deadline.',
    fogDeadline: 95,
    hudConfig: {
      theme: 'fog-deadline',
      accentColor: '#f6c95d',
      timerMode: 'countdown',
      timerLabel: 'Fog Deadline',
      parTime: 95,
      showFog: true,
      showWind: false,
      showEnergy: false,
      showCapacity: false,
      objectiveLabel: 'Dock MV KESTREL at BERTH 02 before fog closes'
    },
    loseConditions: {
      boundaryExit: true,
      maxCollisions: 6,
      fogDeadline: true,
      specificLabel: 'Harbor Reef Breach',
      specificReason: 'Critical shoal impacts damaged MV KESTREL in low visibility.'
    },
    worldSize: { width: 1200, height: 720 },
    weather: { waveAmp: 1.22, fogAlpha: 0.06 },
    fog: {
      enabled: true,
      intensity: 0.62,
      ambientHaze: 0.1,
      summary: 'Refraction Fog Bands',
      bands: [
        { x0: 860, y0: 375, width: 290, height: 440, vx: 26, vy: 0, angle: -0.18, density: 1.0, waveAmp: 14, waveFreq: 0.48, phase: 0 },
        { x0: 540, y0: 270, width: 260, height: 370, vx: 20, vy: 8, angle: 0.2, density: 0.85, waveAmp: 12, waveFreq: 0.52, phase: 1.9 },
        { x0: 240, y0: 470, width: 240, height: 320, vx: 22, vy: -8, angle: -0.14, density: 0.78, waveAmp: 12, waveFreq: 0.45, phase: 3.4 }
      ]
    },

    landmasses: {
      headland: [
        { x: -80, y: -80 },
        { x: 315, y: -80 },
        { x: 285, y: 92 },
        { x: 242, y: 188 },
        { x: 182, y: 256 },
        { x: 92, y: 310 },
        { x: -80, y: 330 }
      ],
      breakwater: [
        { x: 208, y: 230 },
        { x: 292, y: 270 },
        { x: 356, y: 332 },
        { x: 332, y: 368 },
        { x: 252, y: 312 },
        { x: 178, y: 265 }
      ],
      harborShore: [
        { x: 1015, y: -80 },
        { x: 1280, y: -80 },
        { x: 1280, y: 800 },
        { x: 990, y: 800 },
        { x: 1020, y: 590 },
        { x: 1045, y: 410 },
        { x: 1026, y: 210 },
        { x: 995, y: 95 }
      ]
    },

    lighthouse: {
      x: 152,
      y: 154,
      baseRadius: 42,
      towerRadius: 25,
      beamAngle: 0.85,
      beamSpeed: 0.34,
      beamRange: 910,
      beamSpread: 0.18
    },

    harbor: {
      quayWall: { x: 1012, y: 190, width: 52, height: 375 },
      docks: [
        { x: 815, y: 225, width: 205, height: 36, orientation: 'horizontal' },
        { x: 815, y: 495, width: 205, height: 38, orientation: 'horizontal' }
      ],
      berthZone: { x: 815, y: 292, width: 170, height: 170, label: 'BERTH 02' },
      bollards: [
        { x: 842, y: 243 },
        { x: 948, y: 243 },
        { x: 842, y: 514 },
        { x: 948, y: 514 }
      ],
      lanterns: [
        { x: 836, y: 230 },
        { x: 992, y: 230 },
        { x: 836, y: 528 },
        { x: 992, y: 528 }
      ]
    },

    capstans: [
      {
        id: 'capstan-north',
        label: 'Node B1',
        x: 535,
        y: 305,
        radius: 27,
        angle: 0.25,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 3,
        ratchetDirection: 1,
        pullPower: 1.25,
        chainMode: 'haul',
        repositionable: true,
        beamSpread: 0.15,
        beamRange: 320,
        prismColor: '#5eead4'
      },
      {
        id: 'capstan-south',
        label: 'Node B2',
        x: 475,
        y: 495,
        radius: 27,
        angle: -0.65,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 3,
        ratchetDirection: -1,
        pullPower: 1.15,
        chainMode: 'payout',
        repositionable: true,
        beamSpread: 0.16,
        beamRange: 330,
        prismColor: '#f6c95d'
      },
      {
        id: 'capstan-harbor',
        label: 'Node B3',
        x: 1002,
        y: 377,
        radius: 26,
        angle: 2.38,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 3,
        ratchetDirection: 1,
        pullPower: 1.35,
        chainMode: 'haul',
        repositionable: true,
        beamSpread: 0.16,
        beamRange: 360,
        prismColor: '#5eead4'
      }
    ],

    barges: [
      {
        id: 'barge-nav',
        name: 'MV KESTREL',
        x: 410,
        y: 392,
        angle: 0.04,
        length: 122,
        width: 50,
        mass: 2.5,
        hullColor: '#254a63',
        trimColor: '#38bdf8',
        cargoStyle: 'containers'
      }
    ],

    buoys: [
      { id: 'buoy-narrows-1', x: 815, y: 165, radius: 13 },
      { id: 'buoy-narrows-2', x: 745, y: 585, radius: 13 }
    ],

    chains: [
      {
        from: { type: 'capstan', id: 'capstan-north', slot: 0 },
        to: { type: 'bargeBow', id: 'barge-nav' },
        sag: 20
      },
      {
        from: { type: 'capstan', id: 'capstan-south', slot: 0 },
        to: { type: 'bargeStern', id: 'barge-nav' },
        sag: 22
      },
      {
        from: { type: 'capstan', id: 'capstan-north', slot: 2 },
        to: { type: 'capstan', id: 'capstan-south', slot: 2 },
        sag: 24
      },
      {
        from: { type: 'capstan', id: 'capstan-harbor', slot: 0 },
        to: { type: 'buoy', id: 'buoy-narrows-1' },
        sag: 24
      }
    ],

    currentSummary: 'Strong Shifting Currents',
    currents: [
      {
        id: 'current-narrows-main',
        label: 'SHIFTING 3.6 KT',
        pattern: 'shifting',
        frequency: 0.85,
        phase: 0,
        shiftAmp: 20,
        points: [
          { x: 840, y: 355 },
          { x: 655, y: 385 },
          { x: 490, y: 405 },
          { x: 375, y: 420 }
        ],
        width: 124,
        speed: 44
      },
      {
        id: 'current-narrows-cross',
        label: 'SHOAL CROSS-DRIFT',
        pattern: 'shifting',
        frequency: 0.75,
        phase: 1.4,
        shiftAmp: 18,
        points: [
          { x: 560, y: 165 },
          { x: 635, y: 310 },
          { x: 675, y: 455 },
          { x: 710, y: 595 }
        ],
        width: 96,
        speed: 48
      }
    ],

    rocks: [
      { x: 580, y: 220, radius: 27, seed: 101 },
      { x: 616, y: 244, radius: 17, seed: 109 },
      { x: 605, y: 520, radius: 28, seed: 127 },
      { x: 745, y: 220, radius: 22, seed: 139 },
      { x: 765, y: 535, radius: 24, seed: 149 },
      { x: 145, y: 465, radius: 32, seed: 151 }
    ]
  },

  {
    id: 'level-03',
    number: 3,
    name: 'Dual Barge Challenge',
    difficulty: 'Medium',
    description: 'Coordinate two heavy barges across separate routes under shared capstan capacity.',
    sharedCapacity: {
      maxLoad: 100,
      minScale: 0.25
    },
    hudConfig: {
      theme: 'dual-ops',
      accentColor: '#5eead4',
      timerMode: 'elapsed',
      timerLabel: 'Dispatch Pace',
      parTime: 130,
      showFog: true,
      showWind: false,
      showEnergy: false,
      showCapacity: true,
      objectiveLabel: 'Moor MV FERRUM & MV SILTWIND to assigned docks'
    },
    loseConditions: {
      boundaryExit: true,
      maxCollisions: 6,
      maxWrongDockHold: 6.0,
      specificLabel: 'Berth Misassignment Lockout',
      specificReason: 'A barge remained inside the wrong assigned berth or suffered critical hull impacts.'
    },
    worldSize: { width: 1200, height: 720 },
    weather: { waveAmp: 1.25, fogAlpha: 0.08 },
    fog: {
      enabled: true,
      intensity: 0.62,
      ambientHaze: 0.1,
      summary: 'Drifting Fog Banks',
      bands: [
        { x0: 880, y0: 375, width: 320, height: 460, vx: 32, vy: -8, angle: -0.22, density: 1.0, waveAmp: 16, waveFreq: 0.55, phase: 0.4 },
        { x0: 490, y0: 230, width: 280, height: 340, vx: 26, vy: 10, angle: 0.15, density: 0.9, waveAmp: 14, waveFreq: 0.6, phase: 2.1 },
        { x0: 220, y0: 520, width: 300, height: 320, vx: 22, vy: -12, angle: -0.12, density: 0.85, waveAmp: 15, waveFreq: 0.5, phase: 3.7 }
      ]
    },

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

    lighthouse: {
      x: 168,
      y: 175,
      baseRadius: 42,
      towerRadius: 25,
      beamAngle: 0.55,
      beamSpeed: 0.34,
      beamRange: 880,
      beamSpread: 0.18
    },

    harbor: {
      quayWall: { x: 1012, y: 125, width: 52, height: 495 },
      docks: [
        { x: 805, y: 125, width: 215, height: 34, orientation: 'horizontal' },
        { x: 795, y: 342, width: 225, height: 36, orientation: 'horizontal' },
        { x: 805, y: 585, width: 215, height: 36, orientation: 'horizontal' }
      ],
      berthZone: { x: 805, y: 175, width: 170, height: 145, label: 'BERTH 03-N' },
      berths: [
        {
          id: 'berth-north',
          x: 805,
          y: 175,
          width: 170,
          height: 145,
          label: 'BERTH 03-N',
          color: '#f6c95d',
          assignedBargeId: 'barge-alpha'
        },
        {
          id: 'berth-south',
          x: 805,
          y: 412,
          width: 170,
          height: 145,
          label: 'BERTH 03-S',
          color: '#38bdf8',
          assignedBargeId: 'barge-beta'
        }
      ],
      bollards: [
        { x: 830, y: 142 },
        { x: 942, y: 142 },
        { x: 830, y: 360 },
        { x: 942, y: 360 },
        { x: 830, y: 603 },
        { x: 942, y: 603 }
      ],
      lanterns: [
        { x: 825, y: 132 },
        { x: 992, y: 132 },
        { x: 815, y: 360 },
        { x: 825, y: 598 },
        { x: 992, y: 598 }
      ]
    },

    capstans: [
      {
        id: 'capstan-dual-n',
        label: 'Node C1 (North)',
        x: 998,
        y: 247,
        radius: 26,
        angle: Math.PI,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 3,
        ratchetDirection: 1,
        pullPower: 1.25,
        chainMode: 'haul',
        beamSpread: 0.16,
        beamRange: 340,
        prismColor: '#f6c95d'
      },
      {
        id: 'capstan-dual-s',
        label: 'Node C2 (South)',
        x: 998,
        y: 484,
        radius: 26,
        angle: Math.PI,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 3,
        ratchetDirection: -1,
        pullPower: 1.25,
        chainMode: 'haul',
        beamSpread: 0.16,
        beamRange: 340,
        prismColor: '#5eead4'
      },
      {
        id: 'capstan-dual-mid',
        label: 'Node C3 (Relay)',
        x: 645,
        y: 360,
        radius: 27,
        angle: 0.35,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 3,
        ratchetDirection: 1,
        pullPower: 1.15,
        chainMode: 'haul',
        beamSpread: 0.15,
        beamRange: 290,
        prismColor: '#5eead4'
      }
    ],

    barges: [
      {
        id: 'barge-alpha',
        name: 'MV FERRUM',
        targetBerthId: 'berth-north',
        x: 470,
        y: 235,
        angle: 0.04,
        length: 118,
        width: 50,
        mass: 2.3,
        hullColor: '#254a63',
        trimColor: '#f6c95d',
        cargoStyle: 'crates'
      },
      {
        id: 'barge-beta',
        name: 'MV SILTWIND',
        targetBerthId: 'berth-south',
        x: 455,
        y: 505,
        angle: -0.04,
        length: 124,
        width: 52,
        mass: 2.4,
        hullColor: '#214159',
        trimColor: '#38bdf8',
        cargoStyle: 'containers'
      }
    ],

    buoys: [
      { id: 'buoy-dual-n', x: 760, y: 110, radius: 13 },
      { id: 'buoy-dual-s', x: 720, y: 635, radius: 13 }
    ],

    chains: [
      {
        from: { type: 'capstan', id: 'capstan-dual-n', slot: 0 },
        to: { type: 'bargeBow', id: 'barge-alpha' },
        sag: 18
      },
      {
        from: { type: 'capstan', id: 'capstan-dual-s', slot: 0 },
        to: { type: 'bargeBow', id: 'barge-beta' },
        sag: 18
      },
      {
        from: { type: 'capstan', id: 'capstan-dual-mid', slot: 0 },
        to: { type: 'buoy', id: 'buoy-dual-n' },
        sag: 22
      },
      {
        from: { type: 'capstan', id: 'capstan-dual-mid', slot: 2 },
        to: { type: 'buoy', id: 'buoy-dual-s' },
        sag: 22
      }
    ],

    currentSummary: 'Opposing Route Currents',
    currents: [
      {
        id: 'current-dual-north',
        label: 'NORTH ROUTE: WNW 3.0 KT',
        pattern: 'steady',
        points: [
          { x: 880, y: 255 },
          { x: 690, y: 242 },
          { x: 500, y: 228 },
          { x: 375, y: 220 }
        ],
        width: 102,
        speed: 34
      },
      {
        id: 'current-dual-south',
        label: 'SOUTH ROUTE: TIDAL REV',
        pattern: 'alternating',
        frequency: 0.48,
        phase: 0,
        points: [
          { x: 355, y: 515 },
          { x: 525, y: 522 },
          { x: 695, y: 498 },
          { x: 870, y: 485 }
        ],
        width: 106,
        speed: 42
      }
    ],

    rocks: [
      { x: 430, y: 112, radius: 26, seed: 11 },
      { x: 472, y: 132, radius: 16, seed: 23 },
      { x: 112, y: 448, radius: 34, seed: 37 },
      { x: 265, y: 595, radius: 28, seed: 53 },
      { x: 752, y: 642, radius: 26, seed: 67 },
      { x: 615, y: 120, radius: 22, seed: 83 }
    ]
  },

  {
    id: 'level-04',
    number: 4,
    name: 'Storm and Fog Survival',
    difficulty: 'Hard',
    description: 'Steer one heavy barge past drifting storm debris, veering gales, and blinding fog before time runs out.',
    timeLimit: 115,
    deadlineLabel: 'Storm Window',
    hudConfig: {
      theme: 'storm',
      accentColor: '#f59e0b',
      timerMode: 'countdown',
      timerLabel: 'Storm Window',
      parTime: 115,
      showFog: true,
      showWind: true,
      showEnergy: false,
      showCapacity: false,
      objectiveLabel: 'Guide MV TEMPEST through storm hazards to BERTH 04'
    },
    loseConditions: {
      boundaryExit: true,
      maxCollisions: 5,
      timeLimit: true,
      specificLabel: 'Storm Hull Breach',
      specificReason: 'Repeated impacts with drifting storm debris and reefs breached MV TEMPEST.'
    },
    worldSize: { width: 1200, height: 720 },
    weather: { waveAmp: 1.95, fogAlpha: 0.2 },
    storm: {
      enabled: true,
      intensity: 0.9,
      cloudCount: 6,
      lightningInterval: 8.5,
      rainDensity: 1.0
    },
    wind: {
      enabled: true,
      summary: 'Veering Gale',
      baseSpeed: 36,
      gustAmp: 18,
      baseAngle: 0.58,
      turnRate: 0.26,
      gustFreq: 0.54
    },
    fog: {
      enabled: true,
      intensity: 0.78,
      ambientHaze: 0.22,
      summary: 'Storm Fog Squalls',
      bands: [
        { x0: 895, y0: 382, width: 360, height: 490, vx: 42, vy: -14, angle: -0.24, density: 1.0, waveAmp: 20, waveFreq: 0.75, phase: 0.2 },
        { x0: 540, y0: 255, width: 320, height: 390, vx: 38, vy: 15, angle: 0.22, density: 0.95, waveAmp: 18, waveFreq: 0.7, phase: 1.6 },
        { x0: 320, y0: 495, width: 330, height: 360, vx: -34, vy: 12, angle: -0.15, density: 0.9, waveAmp: 16, waveFreq: 0.65, phase: 3.1 },
        { x0: 730, y0: 155, width: 300, height: 340, vx: 40, vy: 14, angle: 0.12, density: 0.88, waveAmp: 14, waveFreq: 0.8, phase: 4.4 }
      ]
    },

    landmasses: {
      headland: [
        { x: -80, y: -80 },
        { x: 300, y: -80 },
        { x: 268, y: 115 },
        { x: 230, y: 208 },
        { x: 165, y: 278 },
        { x: 70, y: 322 },
        { x: -80, y: 348 }
      ],
      breakwater: [
        { x: 185, y: 258 },
        { x: 275, y: 368 },
        { x: 332, y: 468 },
        { x: 284, y: 488 },
        { x: 228, y: 392 },
        { x: 148, y: 292 }
      ],
      harborShore: [
        { x: 1025, y: -80 },
        { x: 1280, y: -80 },
        { x: 1280, y: 800 },
        { x: 1000, y: 800 },
        { x: 1030, y: 565 },
        { x: 1048, y: 365 },
        { x: 1030, y: 180 },
        { x: 1002, y: 82 }
      ]
    },

    lighthouse: {
      x: 155,
      y: 165,
      baseRadius: 44,
      towerRadius: 26,
      beamAngle: 0.2,
      beamSpeed: 0.52,
      beamRange: 960,
      beamSpread: 0.2
    },

    harbor: {
      quayWall: { x: 1016, y: 205, width: 52, height: 350 },
      docks: [
        { x: 848, y: 245, width: 178, height: 36, orientation: 'horizontal' },
        { x: 838, y: 485, width: 188, height: 38, orientation: 'horizontal' }
      ],
      berthZone: { x: 836, y: 308, width: 170, height: 150, label: 'BERTH 04' },
      bollards: [
        { x: 866, y: 263 },
        { x: 956, y: 263 },
        { x: 858, y: 504 },
        { x: 956, y: 504 }
      ],
      lanterns: [
        { x: 858, y: 250 },
        { x: 994, y: 250 },
        { x: 850, y: 518 },
        { x: 994, y: 518 }
      ]
    },

    capstans: [
      {
        id: 'capstan-storm-1',
        label: 'Node D1',
        x: 415,
        y: 268,
        radius: 28,
        angle: -0.65,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 4,
        ratchetDirection: 1,
        pullPower: 1.25,
        chainMode: 'haul',
        repositionable: true,
        beamSpread: 0.17,
        beamRange: 360,
        prismColor: '#f6c95d'
      },
      {
        id: 'capstan-storm-2',
        label: 'Node D2',
        x: 590,
        y: 505,
        radius: 29,
        angle: 2.35,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 4,
        ratchetDirection: -1,
        pullPower: 1.25,
        chainMode: 'haul',
        repositionable: true,
        beamSpread: 0.17,
        beamRange: 350,
        prismColor: '#5eead4'
      },
      {
        id: 'capstan-storm-3',
        label: 'Node D3',
        x: 805,
        y: 215,
        radius: 26,
        angle: -1.45,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 4,
        ratchetDirection: 1,
        pullPower: 1.35,
        chainMode: 'payout',
        repositionable: true,
        beamSpread: 0.16,
        beamRange: 340,
        prismColor: '#5eead4'
      }
    ],

    barges: [
      {
        id: 'barge-storm',
        name: 'MV TEMPEST',
        x: 345,
        y: 398,
        angle: -0.14,
        length: 126,
        width: 52,
        mass: 2.55,
        dragCoeff: 1.25,
        oceanResistance: 2.15,
        lateralResistance: 3.9,
        hullColor: '#1d3c52',
        trimColor: '#f59e0b',
        cargoStyle: 'containers'
      }
    ],

    buoys: [
      { id: 'buoy-fog-1', x: 750, y: 140, radius: 13 },
      { id: 'buoy-fog-2', x: 775, y: 590, radius: 13 }
    ],

    floatingObstacles: [
      {
        id: 'float-1',
        subtype: 'timber-raft',
        label: 'DRIFT RAFT',
        x: 520,
        y: 325,
        radius: 22,
        patrolAmpX: 30,
        patrolAmpY: 36,
        patrolFreq: 0.55,
        phase: 0.4
      },
      {
        id: 'float-2',
        subtype: 'storm-buoy',
        label: 'LOOSE BUOY',
        x: 635,
        y: 415,
        radius: 19,
        patrolAmpX: 26,
        patrolAmpY: 32,
        patrolFreq: 0.65,
        phase: 1.8
      },
      {
        id: 'float-3',
        subtype: 'debris-hulk',
        label: 'WRECK DEBRIS',
        x: 735,
        y: 295,
        radius: 24,
        patrolAmpX: 32,
        patrolAmpY: 28,
        patrolFreq: 0.48,
        phase: 3.0
      },
      {
        id: 'float-4',
        subtype: 'storm-buoy',
        label: 'ADRIFT MARKER',
        x: 550,
        y: 545,
        radius: 18,
        patrolAmpX: 28,
        patrolAmpY: 24,
        patrolFreq: 0.58,
        phase: 4.3
      }
    ],

    chains: [
      {
        from: { type: 'capstan', id: 'capstan-storm-1', slot: 0 },
        to: { type: 'bargeStern', id: 'barge-storm' },
        sag: 20
      },
      {
        from: { type: 'capstan', id: 'capstan-storm-2', slot: 0 },
        to: { type: 'bargeBow', id: 'barge-storm' },
        sag: 22
      },
      {
        from: { type: 'capstan', id: 'capstan-storm-3', slot: 0 },
        to: { type: 'buoy', id: 'buoy-fog-1' },
        sag: 24
      },
      {
        from: { type: 'capstan', id: 'capstan-storm-2', slot: 2 },
        to: { type: 'buoy', id: 'buoy-fog-2' },
        sag: 26
      }
    ],

    currentSummary: 'Storm Surge & Squalls',
    currents: [
      {
        id: 'current-storm-main',
        label: 'SURGE 4.8 KT',
        pattern: 'surge',
        frequency: 0.9,
        phase: 0,
        points: [
          { x: 880, y: 355 },
          { x: 675, y: 365 },
          { x: 495, y: 388 },
          { x: 330, y: 412 }
        ],
        width: 118,
        speed: 54
      },
      {
        id: 'current-storm-cross',
        label: 'SQUALL CROSS-RIP',
        pattern: 'alternating',
        frequency: 0.68,
        phase: 1.2,
        points: [
          { x: 565, y: 150 },
          { x: 615, y: 315 },
          { x: 655, y: 475 },
          { x: 695, y: 610 }
        ],
        width: 102,
        speed: 52
      }
    ],

    rocks: [
      { x: 460, y: 175, radius: 26, seed: 307 },
      { x: 700, y: 155, radius: 24, seed: 313 },
      { x: 245, y: 590, radius: 29, seed: 331 },
      { x: 138, y: 468, radius: 33, seed: 347 },
      { x: 455, y: 585, radius: 26, seed: 359 },
      { x: 690, y: 590, radius: 26, seed: 367 }
    ]
  },

  {
    id: 'level-05',
    number: 5,
    name: 'Ultimate Beacon Master',
    difficulty: 'Master',
    isFinal: true,
    description: 'Command a full harbor network to moor three heavy barges into assigned slips before time and operating energy run out.',
    timeLimit: 150,
    deadlineLabel: 'Master Timer',
    energyLimit: 100,
    sharedCapacity: {
      maxLoad: 110,
      minScale: 0.22
    },
    hudConfig: {
      theme: 'master',
      accentColor: '#fbbf24',
      timerMode: 'countdown',
      timerLabel: 'Master Timer',
      parTime: 150,
      showFog: true,
      showWind: false,
      showEnergy: true,
      showCapacity: true,
      objectiveLabel: 'Moor all 3 barges within time & operating energy limits'
    },
    loseConditions: {
      boundaryExit: true,
      maxCollisions: 5,
      timeLimit: true,
      energyLimit: true,
      maxWrongDockHold: 6.0,
      specificLabel: 'Master Fleet Breach',
      specificReason: 'Critical fleet hull damage or prolonged wrong-berth mooring ended the operation.'
    },
    worldSize: { width: 1200, height: 720 },
    weather: { waveAmp: 1.65, fogAlpha: 0.2 },
    fog: {
      enabled: true,
      intensity: 0.84,
      ambientHaze: 0.2,
      summary: 'Refraction Gale Fog',
      bands: [
        { x0: 890, y0: 380, width: 380, height: 520, vx: -48, vy: 16, angle: 0.28, density: 1.0, waveAmp: 22, waveFreq: 0.85, phase: 0.5 },
        { x0: 580, y0: 270, width: 350, height: 420, vx: 46, vy: -18, angle: -0.26, density: 1.0, waveAmp: 20, waveFreq: 0.8, phase: 1.8 },
        { x0: 360, y0: 520, width: 350, height: 380, vx: 42, vy: 14, angle: 0.18, density: 0.92, waveAmp: 18, waveFreq: 0.75, phase: 3.3 },
        { x0: 140, y0: 190, width: 310, height: 340, vx: -38, vy: -14, angle: -0.14, density: 0.88, waveAmp: 16, waveFreq: 0.9, phase: 4.9 }
      ]
    },

    landmasses: {
      headland: [
        { x: -80, y: -80 },
        { x: 295, y: -80 },
        { x: 262, y: 110 },
        { x: 225, y: 215 },
        { x: 160, y: 275 },
        { x: 68, y: 318 },
        { x: -80, y: 345 }
      ],
      breakwater: [
        { x: 180, y: 255 },
        { x: 265, y: 365 },
        { x: 318, y: 472 },
        { x: 270, y: 492 },
        { x: 215, y: 392 },
        { x: 142, y: 290 }
      ],
      harborShore: [
        { x: 1030, y: -80 },
        { x: 1280, y: -80 },
        { x: 1280, y: 800 },
        { x: 1005, y: 800 },
        { x: 1035, y: 560 },
        { x: 1052, y: 360 },
        { x: 1035, y: 175 },
        { x: 1008, y: 80 }
      ]
    },

    lighthouse: {
      x: 156,
      y: 165,
      baseRadius: 44,
      towerRadius: 26,
      beamAngle: 0.1,
      beamSpeed: 0.5,
      beamRange: 980,
      beamSpread: 0.18
    },

    harbor: {
      quayWall: { x: 1018, y: 125, width: 54, height: 505 },
      docks: [
        { x: 842, y: 132, width: 184, height: 28, orientation: 'horizontal' },
        { x: 842, y: 294, width: 184, height: 26, orientation: 'horizontal' },
        { x: 842, y: 448, width: 184, height: 26, orientation: 'horizontal' },
        { x: 842, y: 604, width: 184, height: 28, orientation: 'horizontal' }
      ],
      berths: [
        {
          id: 'berth-5n',
          assignedBargeId: 'barge-titan',
          x: 844,
          y: 166,
          width: 166,
          height: 122,
          label: 'BERTH 05-N',
          color: '#f6c95d'
        },
        {
          id: 'berth-5c',
          assignedBargeId: 'barge-sovereign',
          x: 844,
          y: 326,
          width: 166,
          height: 116,
          label: 'BERTH 05-C',
          color: '#5eead4'
        },
        {
          id: 'berth-5s',
          assignedBargeId: 'barge-prism',
          x: 844,
          y: 480,
          width: 166,
          height: 118,
          label: 'BERTH 05-S',
          color: '#38bdf8'
        }
      ],
      bollards: [
        { x: 868, y: 146 },
        { x: 966, y: 146 },
        { x: 868, y: 307 },
        { x: 966, y: 307 },
        { x: 868, y: 461 },
        { x: 966, y: 461 },
        { x: 868, y: 618 },
        { x: 966, y: 618 }
      ],
      lanterns: [
        { x: 856, y: 142 },
        { x: 996, y: 142 },
        { x: 856, y: 307 },
        { x: 996, y: 307 },
        { x: 856, y: 461 },
        { x: 996, y: 461 },
        { x: 856, y: 620 },
        { x: 996, y: 620 }
      ]
    },

    capstans: [
      {
        id: 'capstan-west',
        label: 'Node E1',
        x: 315,
        y: 505,
        radius: 26,
        angle: -0.35,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 4,
        ratchetDirection: 1,
        pullPower: 1.25,
        chainMode: 'haul',
        repositionable: true,
        beamSpread: 0.16,
        beamRange: 320,
        prismColor: '#f6c95d'
      },
      {
        id: 'capstan-center',
        label: 'Node E2',
        x: 545,
        y: 345,
        radius: 29,
        angle: 0.55,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 4,
        ratchetDirection: -1,
        pullPower: 1.3,
        chainMode: 'haul',
        repositionable: true,
        beamSpread: 0.17,
        beamRange: 360,
        prismColor: '#5eead4'
      },
      {
        id: 'capstan-east',
        label: 'Node E3',
        x: 745,
        y: 235,
        radius: 27,
        angle: -1.1,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 4,
        ratchetDirection: 1,
        pullPower: 1.35,
        chainMode: 'haul',
        repositionable: true,
        beamSpread: 0.16,
        beamRange: 340,
        prismColor: '#f6c95d'
      },
      {
        id: 'capstan-south',
        label: 'Node E4',
        x: 735,
        y: 545,
        radius: 27,
        angle: -0.8,
        spinSpeed: 0,
        nodeMode: 'multi-node',
        attachmentCount: 4,
        ratchetDirection: 1,
        pullPower: 1.35,
        chainMode: 'haul',
        repositionable: true,
        beamSpread: 0.16,
        beamRange: 340,
        prismColor: '#38bdf8'
      }
    ],

    barges: [
      {
        id: 'barge-titan',
        targetBerthId: 'berth-5n',
        name: 'MV VANGUARD',
        x: 425,
        y: 205,
        angle: 0.08,
        length: 120,
        width: 48,
        mass: 2.35,
        hullColor: '#23455c',
        trimColor: '#f6c95d',
        cargoStyle: 'containers'
      },
      {
        id: 'barge-sovereign',
        targetBerthId: 'berth-5c',
        name: 'MV SOVEREIGN',
        x: 355,
        y: 382,
        angle: 0.02,
        length: 124,
        width: 50,
        mass: 2.5,
        hullColor: '#1a4254',
        trimColor: '#5eead4',
        cargoStyle: 'containers'
      },
      {
        id: 'barge-prism',
        targetBerthId: 'berth-5s',
        name: 'MV BEACON',
        x: 465,
        y: 552,
        angle: -0.06,
        length: 116,
        width: 48,
        mass: 2.2,
        hullColor: '#1f3d52',
        trimColor: '#38bdf8',
        cargoStyle: 'crates'
      }
    ],

    buoys: [
      { id: 'buoy-outer-1', x: 585, y: 118, radius: 13 },
      { id: 'buoy-mid', x: 645, y: 382, radius: 13 },
      { id: 'buoy-outer-2', x: 565, y: 655, radius: 13 }
    ],

    floatingObstacles: [
      {
        id: 'float-5a',
        subtype: 'timber-raft',
        label: 'DRIFT TIMBER',
        x: 615,
        y: 195,
        radius: 20,
        patrolAmpX: 28,
        patrolAmpY: 24,
        patrolFreq: 0.58,
        phase: 0.2
      },
      {
        id: 'float-5b',
        subtype: 'storm-buoy',
        label: 'ROGUE BUOY',
        x: 525,
        y: 445,
        radius: 18,
        patrolAmpX: 26,
        patrolAmpY: 28,
        patrolFreq: 0.64,
        phase: 1.5
      },
      {
        id: 'float-5c',
        subtype: 'debris-hulk',
        label: 'REEF HULK',
        x: 725,
        y: 385,
        radius: 22,
        patrolAmpX: 22,
        patrolAmpY: 30,
        patrolFreq: 0.5,
        phase: 2.8
      },
      {
        id: 'float-5d',
        subtype: 'storm-buoy',
        label: 'ADRIFT BELL',
        x: 640,
        y: 558,
        radius: 18,
        patrolAmpX: 28,
        patrolAmpY: 22,
        patrolFreq: 0.6,
        phase: 4.1
      },
      {
        id: 'float-5e',
        subtype: 'timber-raft',
        label: 'GALE RAFT',
        x: 440,
        y: 285,
        radius: 19,
        patrolAmpX: 24,
        patrolAmpY: 24,
        patrolFreq: 0.54,
        phase: 5.0
      }
    ],

    chains: [
      {
        from: { type: 'capstan', id: 'capstan-west', slot: 0 },
        to: { type: 'bargeStern', id: 'barge-prism' },
        sag: 20
      },
      {
        from: { type: 'bargeBow', id: 'barge-prism' },
        to: { type: 'capstan', id: 'capstan-south', slot: 0 },
        sag: 18
      },
      {
        from: { type: 'capstan', id: 'capstan-center', slot: 0 },
        to: { type: 'bargeBow', id: 'barge-sovereign' },
        sag: 22
      },
      {
        from: { type: 'capstan', id: 'capstan-east', slot: 0 },
        to: { type: 'bargeBow', id: 'barge-titan' },
        sag: 22
      },
      {
        from: { type: 'capstan', id: 'capstan-center', slot: 2 },
        to: { type: 'buoy', id: 'buoy-mid' },
        sag: 24
      },
      {
        from: { type: 'capstan', id: 'capstan-east', slot: 2 },
        to: { type: 'buoy', id: 'buoy-outer-1' },
        sag: 24
      }
    ],

    currentSummary: 'Opposing Gale Multi-Currents',
    currents: [
      {
        id: 'current-gale-north',
        label: 'N: ENE SURGE 5.4 KT',
        pattern: 'surge',
        frequency: 0.92,
        phase: 0,
        points: [
          { x: 345, y: 175 },
          { x: 545, y: 195 },
          { x: 745, y: 215 },
          { x: 920, y: 228 }
        ],
        width: 100,
        speed: 58
      },
      {
        id: 'current-gale-center',
        label: 'C: CROSS-RIP 4.6 KT',
        pattern: 'alternating',
        frequency: 0.58,
        phase: 0.9,
        points: [
          { x: 790, y: 340 },
          { x: 605, y: 382 },
          { x: 425, y: 418 }
        ],
        width: 96,
        speed: 52
      },
      {
        id: 'current-gale-south',
        label: 'S: WSW EBB 5.8 KT',
        pattern: 'pulsing',
        frequency: 1.0,
        phase: 1.2,
        points: [
          { x: 905, y: 558 },
          { x: 675, y: 548 },
          { x: 455, y: 540 },
          { x: 245, y: 545 }
        ],
        width: 106,
        speed: 62
      }
    ],

    rocks: [
      { x: 355, y: 122, radius: 22, seed: 203 },
      { x: 625, y: 292, radius: 22, seed: 211 },
      { x: 135, y: 465, radius: 33, seed: 239 },
      { x: 255, y: 615, radius: 26, seed: 251 },
      { x: 775, y: 118, radius: 22, seed: 263 },
      { x: 485, y: 655, radius: 24, seed: 277 }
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
