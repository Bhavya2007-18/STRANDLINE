# STRANDLINE — Kinetic Grapple & Portal Arena

A standalone, browser-native first-person 3D kinetic parkour shooter built with **Three.js**, **React**, **TypeScript**, **WebGL2**, **Vite**, and **Web Audio API**.

Run, sprint, power-slide, wall-run, pendulum web-swing through linked dual portals, and fight four distinct enemy archetypes culminating in a two-phase final boss (**KAZE-ZERO, the Crimson Seraph**) across an 880m × 880m interconnected **Sky-Foundry Citadel** metropolis — entirely in the browser with **no backend, no API keys, and no external game server**.

---

## Key Features

- **Deterministic 120 Hz Headless Simulation:** All player movement, grapple constraints, portals, weapons, swept projectiles, enemy AI, perception, attack tokens, damage resolution, scoring, boss phases, and encounter progression run inside a fixed 120 Hz timestep with seeded RNG (`SeededRng`), independent of rendering FPS.
- **Kinetic Movement & Real Threaded-Rope Portal Swing:**
  - Sprint, Power-Slide (lowered hitbox + anti-spam boost cooldown), Slide-Hop, Double Jump, Coyote Time, Jump Buffering, Momentum-Preserving Wall-Run & Wall-Kick, Air Dive.
  - LOS-verified pendulum Web-Swing with reeling, tangential pumping, obstruction detach, and **threaded-rope Portal Swing** (swinging through a portal pair transforms the anchor into the exit portal frame and renders a two-segment cable through the portal aperture).
- **Momentum-Preserving Dual Portals (`Q` Blue / `F` Orange):**
  - Rigid matrix transformation (`M_D · R_y(π) · M_S⁻¹`) shared identically by player, projectiles, grapple virtual anchors, and live `WebGLRenderTarget` portal views with oblique near-plane clipping and frustum culling.
  - Exact speed conservation (`×1.0`) with vertical floor-portal launch speed and swept portal crossings.
- **Kinetic Carbine & Unified Combat Pipeline:**
  - 24-round carbine with swept zero-tunneling projectiles, fire-time `ShotStyleContext` capture, unified `DamageRequest` pipeline distinguishing weakpoint crits from movement style boosts, and single-award scoring.
  - Six movement style tiers (`Airborne 1.4×` → `Power Slide 1.5×` → `Wallrun 1.8×` → `Web-Swing 2.0×` → `Portal Fling 2.5×` → `Portal Swing 3.0×`) with transition grace and distinct-action combo chaining.
- **Intelligent AI & Two-Phase Final Boss:**
  - Staggered 10 Hz perception with awareness states (`Unaware → Alerted → Engaged → Searching`) and portal disorientation.
  - Attack-token coordinator with TTL auto-expiration and isolated boss token budget.
  - **4 Archetypes:** `Strider` (aerial recon drone), `Aegis` (front-shielded turret with rear weakpoint & defensive brace), `Viper` (flanking aim-dodging dasher), `Sniper` (continuous-LOS laser spire relocating between perches).
  - **10 Escalating AI Bot Waves & KAZE-ZERO Omega Singularity:** Waves 1–9 scale continuously across bot count (5 → 25), HP (`1.0× → 2.8×`), fire rate (`0.88× → 2.08×`), damage (`1.0× → 2.04×`), concurrency, and attack tokens, culminating in near-impossible **Wave 10 — OMEGA SINGULARITY** (1080 HP two-phase **KAZE-ZERO** + 10 elite escort bots at `3.15× HP` / `2.25× DMG` / `8` attack tokens) with 50% threshold clamp, invulnerable Overdrive transition, crimson storm lighting shift, and skippable cinematics.
- **5 Authoritative Sectors & Living Metropolis:**
  - `South Launch Deck`, `Central Spire Citadel`, `West Foundry Deck`, `East Turbine Deck`, `North Overlook Rampart`, with nested city districts, 32 collidable city-block skyscrapers, 48 deterministic kinematic street traffic vehicles, 28 edge-triggered jump pads, 50+ grapple cranes, merged static geometry, and Golden-Hour PMREM IBL lighting.
- **Real-Event 7-Stage Training & Complete UI:**
  - Guided onboarding verifying real gameplay events (`Movement`, `Sprint & Slide`, `Web-Swing`, `Parkour`, `Portal Gun`, `FPV Shooting`, `Kinetic Combo`) plus `Arena Direct` and `Skip [T]`.
  - Memoized tactical HUD with contextual real-time **Ability Suggestion Pop-Ups** (Portal Flank, Sniper Laser Break, Web-Swing, Wall-Run, 3.0× Portal Swing, Boss Core Exposed), directional threat arcs, live radar, `Tab` architectural Tactical Map driven directly by `WorldDefinition.sectors`, redesigned interactive Title Screen with 10-wave threat ladder, Settings (Low/Medium/High/Ultra, resolution scale, exposure, bloom, FOV, sensitivity, audio buses, reduced motion, perf telemetry), Controls/Credits modal, and `SaveData` v4 local persistence.
- **Warm Procedural Web Audio & Budgeted Voice Director:**
  - Click-free filtered synthesis + dynamics compressor + adaptive 4-state soundtrack + global/per-sound voice budgeting (`32` global / `4` per sound / `30 ms` retrigger floor).
- **Standalone Static Build & PWA:**
  - Configurable `VITE_BASE_PATH` (defaults to `./`), zero runtime backend dependencies, and build-hash versioned Service Worker (`dist/sw.js`).

---

## Controls

| Action | Keyboard & Mouse | Xbox-Compatible Gamepad |
|---|---|---|
| Move | `W A S D` / Arrow Keys | Left Stick |
| Look | Mouse (Pointer Lock or Drag-Look) / `← →` | Right Stick |
| Sprint | Hold `Shift` | Click `L3` (Toggle) |
| Power Slide / Air Dive | Hold `C` or `Ctrl` | `B` |
| Jump / Slide-Hop / Wall-Kick / Swing Launch | `Space` | `A` |
| Web-Swing Grapple | Hold `Right-Click` or `E` | Hold `LT` |
| Fire Kinetic Carbine | `Left-Click` or `J` | `RT` |
| Reload | `R` | `X` |
| Blue Portal / Orange Portal | `Q` / `F` (or `Middle-Click`) | `LB` / `RB` |
| Tactical Map | `Tab` | `Back / View` |
| Pause / Resume | `P` or `Esc` | `Start / Menu` |
| Skip Training / Boss Cinematic | `T` (or `Space` during cinematic) | `Y` (or `A` during cinematic) |
| Mute Audio | `M` | — |

---

## Requirements

- **Runtime:** Modern desktop browser with WebGL2 support (Chrome, Edge, Firefox, or Safari). Gracefully displays a clear message if WebGL2 is unavailable and auto-adjusts for software WebGL.
- **Development / Build Tools:** Node.js `>= 22` and npm `>= 10` (used strictly at build/test time; Node 21+ is required for `node --test` quoted globs; never required at runtime).

---

## Development Setup & Commands

```bash
# Install dependencies
npm install

# Start development server (http://localhost:3000)
npm run dev

# TypeScript strict type-check
npm run lint

# Run Level 1–3 deterministic unit, integration & game-flow test suites
npm test

# Build static production bundle into dist/
npm run build

# Preview production build locally (http://localhost:4173)
npm run preview

# Run headless C1 & C2 combat/spawn balance baseline harness
npm run balance:bot

# Run Level 4 Playwright browser production tests against dist/
npx playwright install chromium   # first time only
npm run test:e2e
```

---

## Static Deployment

The production output in `dist/` is 100% static and works on **GitHub Pages**, **Cloudflare Pages**, **Netlify**, **Vercel**, or any static file host.

```bash
# Default relative base ('./') — works at root or any subpath
npm run build

# Or explicitly set a subpath base (e.g. GitHub Pages project site)
VITE_BASE_PATH=/STRANDLINE/ npm run build
```

Deploy the `dist/` directory directly. No server rewrites, backend APIs, or environment secrets are required.

---

## Architecture & Documentation

Full engineering documentation lives in [`docs/`](docs/):

- [`docs/GAME_SYSTEM_ARCHITECTURE.md`](docs/GAME_SYSTEM_ARCHITECTURE.md) — Layers, module map, ownership matrix, dependency graph, and lifecycle order.
- [`docs/GAMEPLAY_SYSTEM_INTERACTIONS.md`](docs/GAMEPLAY_SYSTEM_INTERACTIONS.md) — Per-system contracts (ownership, dependencies, events, reset, cleanup, tests).
- [`docs/PHYSICS_AND_TRAVERSAL.md`](docs/PHYSICS_AND_TRAVERSAL.md) — 20-step 120 Hz simulation loop, movement FSM, threaded-rope grapple, and rigid portal math.
- [`docs/COMBAT_AND_DAMAGE.md`](docs/COMBAT_AND_DAMAGE.md) — Weapon/projectile lifecycle, unified `DamageRequest` pipeline, style tiers, and scoring.
- [`docs/ENEMY_AI_AND_ENCOUNTERS.md`](docs/ENEMY_AI_AND_ENCOUNTERS.md) — Staggered perception, attack tokens, archetype FSMs, KAZE-ZERO boss, and navigation.
- [`docs/GAME_STATE_FLOW.md`](docs/GAME_STATE_FLOW.md) — Encounter FSM, input contexts, browser lifecycle, and Save v4 migration.
- [`docs/INTEGRATION_TEST_PLAN.md`](docs/INTEGRATION_TEST_PLAN.md) — Test harness, Scenarios A–H, feature-to-test traceability matrix, and honest verification status.
- [`ASSET_LICENSES.md`](ASSET_LICENSES.md) — Asset provenance (100% original procedural PBR textures, GLSL shaders, procedural meshes, and synthesized Web Audio).
