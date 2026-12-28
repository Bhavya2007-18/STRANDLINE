# STRANDLINE — Gameplay System Interactions

Every major gameplay and presentation system is documented below with its exact ownership, dependencies, consumers, events, reset semantics, disposal, and validation tests.

## 1. `WorldDefinition`, `SpatialIndex`, `NavigationGraph`
- **Owns:** Authoritative 5 Sky-Foundry sectors, city sub-zones, all playable solids (including 32 promoted city-block towers), outer horizon buildings, cranes, jump pads, traffic lane specs, spawns, training checkpoints, 16m XZ spatial grid, and vertical navigation graph.
- **Depends on:** `types`, `core/balance`, `core/math`.
- **Consumed by:** All simulation systems, `worldBuilder.ts`, `MapOverlay.tsx`, `GameHud.tsx`, `HudBridge`.
- **Publishes / Listens:** Immutable after construction; publishes no events.
- **Reset / Cleanup:** Immutable static data; path cache is bounded (64 entries).
- **Tested by:** `tests/unit/core_and_world.test.ts` (D04 visual-collision parity, nav graph validation, sector lookup).

## 2. `MovementController`
- **Owns:** `PlayerState` kinematics, `mode` FSM, `flags`, coyote/jump buffer/wall-run/slide timers, stride phase.
- **Depends on:** `SpatialIndex`, `GrappleSystem`, `PortalSim`, `EventBus`, `collision.ts`, `BALANCE`.
- **Consumed by:** `Simulation`, `TraversalSystem`, `StyleSystem`, `TutorialSystem`, `CameraRig`, `BodyAnimator`, `HudBridge`.
- **Publishes:** `player.mode_changed`, `player.jumped`, `player.wall_kicked`, `player.landed`, `player.footstep`.
- **Listens:** None (driven directly in Steps 4–7 of `Simulation.step`).
- **Reset / Cleanup:** `reset()` clears stride step counter & fall-speed peak; `Simulation` replaces `player` via `createInitialPlayer()`.
- **Tested by:** `src/game/physics.test.ts`, `tests/integration/traversal.chain.test.ts` (Scenario A + invariants).

## 3. `GrappleSystem`
- **Owns:** Rope attachment, length, virtual anchor (`ropeThreaded`, `threadedWorldAnchor`), obstruction counter.
- **Depends on:** `WorldDefinition.anchors`, `SpatialIndex`, `PortalSim`, `EventBus`, `BALANCE`.
- **Consumed by:** `MovementController` (Step 5), `TraversalSystem` (Step 8), `StyleSystem`, `ViewModelAnimator`.
- **Publishes:** `grapple.attached`, `grapple.released`.
- **Listens:** `PortalSim.onPortalMoved` (detaches gracefully if a portal moves while threaded).
- **Reset / Cleanup:** `reset()` clears obstruction steps; `dispose()` unsubscribes portal-moved hook.
- **Tested by:** `tests/integration/traversal.chain.test.ts` (LOS check, zero attach velocity injection), `tests/integration/portal.swing.test.ts` (Scenario C threaded rope).

## 4. `PortalSim` & `PortalRenderer`
- **Owns:** `PortalSim` owns Blue/Orange `PortalState`, fixed-step bolt flight, face-fit validation, per-pair fling cooldown. `PortalRenderer` owns Three.js portal rigs & `WebGLRenderTarget` views with oblique clipping.
- **Depends on:** `PortalSim` → `WorldDefinition`, `SpatialIndex`, `EventBus`. `PortalRenderer` → `PortalSim` (read-only), `EventBus` (presentation).
- **Consumed by:** `TraversalSystem`, `ProjectileSystem`, `GrappleSystem`, `HudBridge`.
- **Publishes:** `portal.bolt_fired`, `portal.placed`, `portal.rejected`, `portal.traversed`.
- **Listens:** `PortalRenderer` listens to `portal.placed` for opening animation/shockwave.
- **Reset / Cleanup:** `resetToInitial()` restores initial paired portals; `clearPortals()` used for Stage 5 training; `PortalRenderer.dispose()` frees geometries, materials, and render targets.
- **Tested by:** `tests/integration/portal.combat.test.ts` (Scenario B), `tests/integration/portal.swing.test.ts` (Scenario C).

## 5. `TraversalSystem`
- **Owns:** Jump-pad edge-trigger & per-pad cooldown map, 48 deterministic kinematic street traffic vehicles, abyss recovery.
- **Depends on:** `WorldDefinition`, `PortalSim`, `GrappleSystem`, `EventBus`, `DamageSystem` (via sink interface).
- **Consumed by:** `Simulation` (Steps 8–9), `worldBuilder.ts` (`syncTraffic`).
- **Publishes:** `traversal.jump_pad`, `traversal.traffic_bump`, `traversal.abyss_recovery`, `portal.traversed`.
- **Listens:** None.
- **Reset / Cleanup:** `reset()` clears cooldowns and reinitializes deterministic traffic lane positions.
- **Tested by:** `tests/integration/traversal.chain.test.ts` (edge-triggered jump pads, traffic push-out/knockback).

## 6. `WeaponSystem` & `ProjectileSystem`
- **Owns:** `WeaponSystem` owns fire cooldown, reload timing, magazine state. `ProjectileSystem` owns pooled `SimProjectile[]` slots (64, oldest-recycle).
- **Depends on:** `SpatialIndex`, `EnemyManager`, `StyleSystem`, `PortalSim`, `DamageSystem`, `EventBus`.
- **Consumed by:** `Simulation` (Steps 10–11), `StrandlineEngine` (visual projectile mirror).
- **Publishes:** `weapon.fired`, `weapon.reload_started`, `weapon.reload_finished`, `projectile.impact`, `portal.traversed` (`entityKind: 'projectile'`).
- **Listens:** None.
- **Reset / Cleanup:** `reset()` zeroes cooldowns and deactivates all projectile pool slots (`clearHostile()` on victory/defeat).
- **Tested by:** `tests/integration/portal.combat.test.ts` (swept zero-tunneling & portal shot), `tests/integration/aegis.weakpoint.test.ts`.

## 7. `DamageSystem`
- **Owns:** Ordered `DamageRequest` queue, player HP & enemy HP mutations, boss 50% threshold clamp, single-trigger death/Phase-2 guards.
- **Depends on:** `EnemyManager`, `EventBus`, `BALANCE`.
- **Consumed by:** `ProjectileSystem`, `TraversalSystem`, `BossController`, `viper.ts`, `Simulation` (Step 15).
- **Publishes:** `enemy.damaged`, `enemy.weakpoint_hit`, `enemy.deflected`, `enemy.killed`, `boss.phase_changed`, `player.damaged`, `player.died`.
- **Listens:** None.
- **Reset / Cleanup:** `reset()` clears queue, sequence counter, and once-only boss/death flags.
- **Tested by:** `tests/unit/combat_and_ai.test.ts`, `tests/integration/aegis.weakpoint.test.ts` (Scenario D), `tests/flow/boss.test.ts` (Scenario F).

## 8. `StyleSystem` & `ScoreSystem`
- **Owns:** `StyleSystem` owns active tier, transition grace, post-portal window, action chain. `ScoreSystem` owns score, kills, shot accuracy, damage dealt, peak style, peak speed, elapsed time, style feed, and `scoredEnemyIds` guard.
- **Depends on:** `EventBus`, `BALANCE`.
- **Consumed by:** `WeaponSystem` (`captureShotContext`), `EncounterDirector` (`buildSummary`), `HudBridge`.
- **Publishes:** `style.tier_changed`, `style.event`.
- **Listens:** `portal.traversed`, `grapple.attached`, `grapple.released`, `player.mode_changed`, `player.wall_kicked`, `traversal.jump_pad`, `weapon.fired`, `enemy.damaged`, `enemy.killed`, `wave.completed`.
- **Reset / Cleanup:** `reset()` clears all counters & `scoredEnemyIds`; `dispose()` unsubscribes all EventBus hooks.
- **Tested by:** `tests/unit/combat_and_ai.test.ts`, `tests/integration/portal.swing.test.ts`, `tests/integration/aegis.weakpoint.test.ts`.

## 9. `EnemyManager`, `PerceptionSystem`, `AttackDirector`, Archetypes, `BossController`
- **Owns:** Active `SimEnemy` list, staggered 10 Hz awareness snapshots, attack tokens with TTLs, archetype & boss AI states.
- **Depends on:** `SpatialIndex`, `NavigationGraph`, `ProjectileSystem`, `DamageSystem`, `EventBus`, `SeededRng`.
- **Consumed by:** `Simulation` (Steps 12–16), `EncounterDirector`, `StrandlineEngine` (visual rig mirror).
- **Publishes:** `enemy.spawned`, `enemy.telegraph_started`, `enemy.attack_executed`.
- **Listens:** `PerceptionSystem` subscribes to `portal.traversed` for player portal disorientation.
- **Reset / Cleanup:** `reset()` empties enemies, tokens, and snapshots; `PerceptionSystem.dispose()` unsubscribes.
- **Tested by:** `tests/unit/combat_and_ai.test.ts`, `tests/integration/encounter.wave.test.ts` (Scenario E), `tests/flow/boss.test.ts` (Scenario F).

## 10. `EncounterDirector` & `TutorialSystem`
- **Owns:** Validated `EncounterState` FSM, pause/map overlays, wave spawn queue, cinematic timers, once-only run finalization, and real-event 7-stage onboarding counters.
- **Depends on:** `WorldDefinition`, `SpatialIndex`, `NavigationGraph`, `EnemyManager`, `AttackDirector`, `ProjectileSystem`, `ScoreSystem`, `PortalSim`, `EventBus`, `SeededRng`.
- **Consumed by:** `Simulation`, `StrandlineEngine`, `HudBridge`.
- **Publishes:** `encounter.state_changed`, `wave.started`, `wave.completed`, `tutorial.stage_advanced`, `run.finished`.
- **Listens:** `EncounterDirector` listens to `boss.phase_changed` & `player.died`; `TutorialSystem` listens to real movement, grapple, portal, weapon, and kill events.
- **Reset / Cleanup:** `resetRun()` / `resetToTitle()` clear queues, timers, and counters; `dispose()` unsubscribes all listeners.
- **Tested by:** `tests/unit/core_and_world.test.ts`, `tests/flow/boss.test.ts` (Scenario F), `tests/flow/training.test.ts` (Scenario G), `tests/flow/lifecycle.test.ts` (Scenario H).

## 11. Presentation Directors (`AudioDirector`, `VfxDirector`, `CameraRig`, `ViewModelAnimator`, `HudBridge`) & `GameApplication`
- **Owns:** Budgeted audio voice tracking, pooled VFX dispatch, interpolated camera effects, 2-segment threaded rope & weapon animation, diff-gated `HudSnapshot` generation, and browser lifecycle/input-context orchestration.
- **Depends on:** `EventBus` (presentation buffer only), read-only `Simulation` state, Three.js / Web Audio / DOM APIs.
- **Consumed by:** `StrandlineEngine`, `App.tsx`, React HUD/Map components.
- **Publishes:** Never publishes simulation events; never mutates simulation state.
- **Listens:** Drains `EventBus.drainPresentation()` once per render frame.
- **Reset / Cleanup:** Every director exposes `reset()` and `dispose()` unsubscribing all presentation listeners and releasing GPU/audio resources.
- **Tested by:** `tests/unit/core_and_world.test.ts` (AudioDirector budgets), `e2e/lifecycle.spec.ts` (Scenario H browser e2e).
