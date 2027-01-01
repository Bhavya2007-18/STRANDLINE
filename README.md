# STRANDLINE

A 5v5 first-person arena shooter in a world sewn from cloth. Swing on thread, step through eyelets and
unravel the rival dye house. It runs in the browser with no account, server or download of game files from elsewhere.

You play for **Madder** (red) with four AI team-mates against five AI rivals from **Woad** (blue).

## Play

```bash
npm install
npm run dev
```

Open <http://localhost:3000>, pick a map and press Play. You need Node 22 or newer and a browser with WebGL 2.

## Controls

| Action | Keyboard and mouse | Gamepad |
|---|---|---|
| Move / look | WASD / mouse or arrow keys | Left stick / right stick |
| Jump, double jump, wall-kick, launch from a swing | Space | A |
| Slide | Shift or C | B |
| Swing (hold) | Right mouse or E | LT |
| Shoot / reload | Left mouse or J / R | RT / X |
| Change weapon | 1 2 3 or wheel | Y |
| Green eyelet / gold eyelet | Q / F | LB / RB |
| Scores / pause | Tab / Esc or P | View / Menu |

## Rules

- **Skirmish:** first team to 40 knockouts, or the lead after 6 minutes.
- **Hold the Patch:** stand on the marked patch to score. It moves every 40 seconds. First to 100.
- A tie goes to 45 seconds of sudden death.

Moving well makes you hit harder:

| While you are | Damage |
|---|---|
| Wall-running | +10% |
| Swinging | +15% |
| Fresh out of an eyelet | +25% |
| **Threaded**: swinging on a rope that runs through an eyelet | +50% |

**Basic movement**, always available: run, jump, double jump, slide, wall-run, wall-kick, swing, eyelets, launch cushions.

**Powerups**, collected on the map:

| Movement | Combat |
|---|---|
| Bobbin Rush | Thimble |
| Springheel | Double Stitch |
| Long Thread | Pin Fan |
| Down Feather | Moth Veil |

Mending patches restore 50 health.

**Maps:** Loomworks, Denim Quarter, Quilt Isles, Pincushion, Cutting Floor.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3000 |
| `npm run build` / `npm run preview` | Production build into `dist/`, then serve it on port 4173 |
| `npm run lint` | Type check |
| `npm test` | Simulation, map, bot and full-match tests |
| `npm run test:e2e` | Browser tests against the production build (run `npm run build` first) |
| `npm run bots -- denim 4` | Play bot matches without graphics and print pacing and balance |
| `npm run test:legacy` | Tests for the earlier game in `legacy/` |

`dist/` is a static site that works from any folder and keeps working offline after the first visit.
Set `VITE_BASE_PATH` if your host needs a fixed base path.

## Where things are

| Folder | Contents |
|---|---|
| `src/sim/` | The whole game as plain data and functions: movement, combat, bots, rules, maps. No graphics or browser code |
| `src/sim/config.ts` | Every tuning number in one place |
| `src/render/` | Draws the simulation with Three.js |
| `src/ui/` | React menus and in-game display |
| `src/core/` | Input, sound, saved settings |
| `src/game.ts` | The frame loop that joins them |
| `legacy/` | The earlier single-player wave game, complete and separate. Not part of the build |

See [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md) for the plan and check results, and
[ASSET_LICENSES.md](ASSET_LICENSES.md) for licences.
