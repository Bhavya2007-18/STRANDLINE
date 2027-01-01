# STRANDLINE — Integration Test Plan & Traceability Matrix

## 1. Test Architecture & Levels

| Level | Tool | Location | Coverage |
|---|---|---|---|
| **Level 1 — Unit** | `node:test` via `tsx` | `tests/unit/*.test.ts` | Ported live physics/collision/grapple/portal tests, simulation purity guard, docs↔BALANCE sync & O1 guard, V3 frame-stats reset, balance-bot smoke, determinism/FPS-independence, Encounter FSM table, D04 decorative audit, NavigationGraph connectivity, Save v4 migration, AudioDirector voice budgets, Damage formula order, Style expiry/chain, AttackDirector TTL, Fairness thresholds |
| **Level 2 — System Integration** | Headless `createTestSimulation` | `tests/integration/*.test.ts` | Scenarios A–E: full movement chain + jump pads + traffic + grapple LOS, portal combat + zero tunneling, threaded-rope portal swing, Aegis shield vs rear weakpoint + double-reward guard, multi-archetype wave + token cap + portal perception |
| **Level 3 — Game Flow** | Headless `createTestSimulation` | `tests/flow/*.test.ts` | Scenarios F–H: 2-phase KAZE-ZERO boss (50% clamp, invulnerable transition, once-only victory), full 7-stage real-event training (invalid shortcut rejections + skip + reset), pause/map/defeat/restart state equivalence |
| **Level 4 — Browser Production** | Playwright (`vite preview` of `dist/`) | `e2e/lifecycle.spec.ts` | Fresh title boot, Settings modal, `?autostart=1&testhooks=1`, Tactical Map (`Tab`), Pause/Resume (`P`), viewport resize, console-error capture |

## 2. Test Commands

```bash
npm install
npm run lint
npm test
npm run build
npx playwright install chromium   # first time only
npm run test:e2e
```

Test-only browser hook: append `?testhooks=1` to expose `window.__STRANDLINE_TEST__` (disabled in normal play).

## 3. Feature-to-Test Traceability Matrix

| Feature | Implementation | Key Integration Points | Validation Tests |
|---|---|---|---|
| Fixed-step determinism & FPS independence | `sim/Simulation.ts`, `core/rng.ts` | All sim systems | `tests/unit/core_and_world.test.ts` (30/60/144 FPS hash) |
| Movement FSM & invariants | `sim/player/MovementController.ts` | `SpatialIndex`, `GrappleSystem`, `StyleSystem` | `tests/unit/physics.test.ts`, `tests/integration/traversal.chain.test.ts` (Scenario A) |
| Slide / slide-hop / wall-kick momentum | `sim/player/MovementController.ts` | Hitbox, `CameraRig`, `AudioDirector` | `tests/unit/physics.test.ts`, `tests/integration/traversal.chain.test.ts` |
| Grapple LOS & pendulum physics | `sim/player/GrappleSystem.ts` | `SpatialIndex`, `MovementController` | `tests/unit/physics.test.ts`, `tests/integration/traversal.chain.test.ts` |
| Real threaded-rope Portal Swing | `sim/player/GrappleSystem.ts`, `sim/traversal/PortalSim.ts` | `StyleSystem`, `ScoreSystem`, `ViewModelAnimator` | `tests/integration/portal.swing.test.ts` (Scenario C) |
| Rigid portal transform & swept crossings | `sim/traversal/PortalSim.ts`, `sim/traversal/TraversalSystem.ts` | Player, `ProjectileSystem`, `GrappleSystem` | `tests/unit/physics.test.ts`, `tests/integration/portal.combat.test.ts` (Scenario B) |
| Edge-triggered jump pads & kinematic traffic | `sim/traversal/TraversalSystem.ts` | `MovementController`, `worldBuilder.ts` | `tests/integration/traversal.chain.test.ts` |
| Swept projectiles & zero tunneling | `sim/combat/ProjectileSystem.ts`, `sim/collision.ts` | `SpatialIndex`, `PortalSim`, `EnemyManager`, `DamageSystem` | `tests/integration/portal.combat.test.ts` |
| Unified `DamageRequest` pipeline | `sim/combat/DamageSystem.ts`, `core/balance.ts` | `EnemyManager`, `BossController`, `ScoreSystem` | `tests/unit/combat_and_ai.test.ts`, `tests/integration/aegis.weakpoint.test.ts` (Scenario D) |
| Stateful Style & `ShotStyleContext` | `sim/combat/StyleSystem.ts`, `sim/combat/WeaponSystem.ts` | `ProjectileSystem`, `ScoreSystem`, `HudBridge` | `tests/unit/combat_and_ai.test.ts`, `tests/integration/portal.swing.test.ts` |
| Single-award Score & RunStats | `sim/combat/ScoreSystem.ts` | `EventBus`, `EncounterDirector`, `storage.ts` | `tests/integration/aegis.weakpoint.test.ts`, `tests/flow/boss.test.ts` |
| Perception, AttackDirector, 4 Archetypes | `sim/enemies/Perception.ts`, `AttackDirector.ts`, `archetypes/*` | `SpatialIndex`, `NavigationGraph`, `PortalSim` | `tests/unit/combat_and_ai.test.ts`, `tests/integration/encounter.wave.test.ts` (Scenario E) |
| World parity & NavigationGraph | `sim/world/WorldDefinition.ts`, `SpatialIndex.ts`, `NavigationGraph.ts` | `worldBuilder.ts`, `MapOverlay.tsx`, AI, Spawns | `tests/unit/core_and_world.test.ts` |
| Encounter FSM & 2-Phase KAZE-ZERO | `sim/EncounterDirector.ts`, `sim/enemies/BossController.ts` | `DamageSystem`, `AudioDirector`, `HudBridge` | `tests/unit/core_and_world.test.ts`, `tests/flow/boss.test.ts` (Scenario F) |
| Real-event 7-stage Training | `sim/TutorialSystem.ts` | `EventBus`, `PortalSim`, `EnemyManager` | `tests/flow/training.test.ts` (Scenario G) |
| Audio budgeting & VFX directors | `presentation/AudioDirector.ts`, `VfxDirector.ts` | `EventBus` presentation ring buffer | `tests/unit/core_and_world.test.ts` |
| Input contexts, modal lock, lifecycle, Save v4 | `input.ts`, `platform/GameApplication.ts`, `storage.ts` | `App.tsx`, `StrandlineEngine` | `tests/unit/core_and_world.test.ts`, `tests/flow/lifecycle.test.ts`, `e2e/lifecycle.spec.ts` (Scenario H) |

## 4. Execution Log & Honest Verification Status

> [!WARNING]
> **Host Shell Blocker:** In the agent build environment, `run_command` failed with `exec: "d:\CODING\STRANDLINE\powershell": executable file not found in %PATH%`. Consequently, `npm run lint`, `npm test`, `npm run build`, and `npm run test:e2e` have **not been executed inside the agent shell** and their pass status below is explicitly marked **Pending Local Execution** rather than fabricated.

| Check | Command | Status | Notes |
|---|---|---|---|
| TypeScript strict check | `npm run lint` | **Pending local run** | Statically audited for strict imports, types, and acyclic DAG |
| Level 1–3 headless suite | `npm test` | **Pending local run** | 11 test files written (`physics.test.ts` + `tests/{unit,integration,flow}/*`) |
| Static production build | `npm run build` | **Pending local run** | Stamps build hash into `dist/sw.js` |
| Level 4 browser e2e | `npm run test:e2e` | **Pending local run** | Uses SwiftShader ANGLE in headless Chromium; tests `dist/` via `vite preview` |
| GPU Performance profiling | Chrome DevTools Trace + Perf HUD (`SIM ms`, `DRAW`, `FPS`) | **Pending local run** | Static solid merging (`worldBuilder.ts`) + SpatialIndex (`16m` grid) + frustum-culled portal views implemented |

## 5. Known Remaining Limitations

1. **Software WebGL in Headless E2E:** Headless Chromium runs SwiftShader, exercising the software-GL code path (shadows/bloom/live portal views disabled automatically). High/Ultra visual presets require manual desktop GPU inspection.
2. **Rope Wrapping:** Unthreaded grapple ropes detach cleanly after `> 3` obstructed ticks rather than wrapping around building corners.
3. **Playwright Dependency:** `@playwright/test` was added to `devDependencies` (never bundled into `dist/`); run `npm install && npx playwright install chromium` locally before `npm run test:e2e`.
