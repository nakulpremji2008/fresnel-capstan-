# G1167: Fresnel Capstan

A 2D nautical optical strategy puzzle game built with HTML5 Canvas, CSS3, and modular vanilla JavaScript. Rotate brass Fresnel capstan wheels, split prism beams, manage iron-link anchor chains, and guide cargo barges safely through changing ocean currents and sea fog.

## Features
- **5 Playable Levels** with distinct environments, barge counts, masses, ocean currents, fog density, chain tension, and time limits:
  1. **First Light (Tutorial)** — Easy · 1 barge, 1 dock, two-node chain-linked capstan, clear sky
  2. **Dual Bearing** — Easy · 2 barges, 2 designated docks, separate amber & cyan routes
  3. **Coupled Winch** — Medium · 2 barges, counter-rotating anchor-chain capstans, mild fog
  4. **Harbor Passage** — Hard · 1 barge, stationary reef obstacles, moderate fog & current
  5. **G1167: Grand Capstan** — Master · 3 barges, Fresnel prism splitter, amber/cyan/ruby docks
- **Optical & Physics Engine**: Real-time ray casting, mirror reflection, prism splitting, dynamic catenary anchor chains, 2D barge mass/velocity/momentum physics, ocean currents, and solid dock/wall/barge collision detection.
- **Controls**: Click/drag capstans, scroll wheel fine aim, keyboard (`←`/`→`, `Q`/`E`, `T` ratchet toggle, `Z` undo, `R` reset, `Esc` pause), and responsive mobile touch buttons.
- **UI & Audio**: Animated lighthouse main menu, live HUD telemetry, procedural Web Audio ocean waves/ratchet/chain/splash SFX, and `localStorage` persistence for unlocked levels, stars, best times, and settings.

## Project Structure
```text
├── index.html          # App shell, HUD, overlays & script loader
├── css/styles.css      # Maritime theme, animated menu & responsive breakpoints
└── js/
    ├── objects.js      # Emitter, Receiver, Capstan, Wall, Shutter, Beam, Particle
    ├── physics.js      # 2D ray casting, reflection, prism split & coupled rotation
    ├── levels.js       # 5 handcrafted, balanced levels
    ├── controls.js     # Mouse, touch, wheel & keyboard input
    ├── ui.js           # HUD telemetry, modals, sound synthesis & settings
    ├── engine.js       # Canvas game loop, barge/chain physics, fog, currents & saving
    └── main.js         # Bootstrap entry point
```

## Run Locally
No build step or backend is required. Open `index.html` directly in any modern browser.

## Deploy to GitHub & Vercel
1. Push this repository to GitHub.
2. Import the repository into [Vercel](https://vercel.com) as a static site (no build command needed; output directory is `.`).
