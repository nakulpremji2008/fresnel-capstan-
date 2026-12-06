# G1167: Fresnel Capstan

A 2D HTML5 Canvas maritime physics & puzzle strategy game where you command beacon-prism capstans, ratchet drums, and anchor chains to guide heavy cargo barges into harbor docks through shifting ocean currents, sea-fog refraction bands, storms, and drifting hazards.

## Levels
1. **Level 1 — Basic Capstan Training**: Interactive 7-step coastal lighthouse tutorial, two-node capstan, one heavy barge (`MV HARBORLIGHT`), shifting currents, and clear skies.
2. **Level 2 — Advanced Capstan Navigation**: Multi-node repositionable capstans, stronger shifting currents, active sea-fog refraction bands obscuring `BERTH 02`, and a `95s` fog deadline.
3. **Level 3 — Dual Barge Challenge**: Two heavy barges (`MV FERRUM`, `MV SILTWIND`), opposing lane currents, shared capstan operating capacity, individual route progress bars, and assigned docks (`BERTH 03-N`, `BERTH 03-S`).
4. **Level 4 — Storm and Fog Survival**: Rotating storm winds, dynamic drifting floating hazards, animated storm clouds/waves/rain/lightning, thick fog, and a `115s` storm window.
5. **Level 5 — Ultimate Beacon Master**: Three heavy barges (`MV VANGUARD`, `MV SOVEREIGN`, `MV BEACON`), three designated docks, 4 multi-node capstans, 6 anchor chains, floating debris, countdown timer, operating energy limit, and final victory celebration.

## Controls
- **Desktop**: Click capstans to select, drag center to reposition (`Levels 2–5`), drag outer ring or press **Left/Right Arrows** to rotate, **Spacebar** engage/release ratchet, **G** toggle pawl direction, **F** toggle haul/pay-out, **W/S** adjust pulling force, **Tab** next node, **P** pause, **R** restart, **Esc** menu/cancel link.
- **Mobile & Touch**: Tap nodes to select, drag center/ring, use touch-friendly bottom dock buttons for rotation, ratchet, chain direction, force, linking, pause, and restart.

## Running Locally
Because the project uses native ES Modules (`<script type="module">`), serve the folder over HTTP:

```bash
npm start
# or: npx serve .
# or: python -m http.server 8080
```

Then open `http://localhost:3000` (or `http://localhost:8080`) in any desktop or mobile browser.

## Deploying to Vercel / GitHub
1. Push the repository to GitHub.
2. Import the repository into Vercel as a **Static Site** (no build step required; `vercel.json` and `index.html` at the root are configured automatically).
