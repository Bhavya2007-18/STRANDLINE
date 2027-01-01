# STRANDLINE — Game System Architecture

## 1. Architectural Layers

STRANDLINE enforces a strict one-way layered architecture separating deterministic gameplay simulation from Three.js presentation, platform lifecycle, and React UI.

| Layer | Location | Dependencies | Forbidden Dependencies |
|---|---|---|---|
| **Core** | `src/game/core/` | None | Three.js, DOM, React, Web Audio, Simulation |
| **Simulation** | `src/game/sim/` | Core | Three.js rendering, DOM, React, Web Audio |
| **Presentation** | `src/game/presentation/`, `src/game/engine.ts`, `worldBuilder.ts`, `entityBuilder.ts`, `audio.ts`, `vfxSystem.ts` | Core, read-only Simulation + EventBus | Mutating gameplay physics/health/score state |
| **Platform** | `src/game/platform/`, `src/game/input.ts`, `src/game/storage.ts` | Core, Presentation | — |
| **UI (React)** | `src/App.tsx`, `src/components/*` | `DeepReadonly<HudSnapshot>`, `GameApplication` commands | Authoritative simulation internals |

## 2. Module Map

- **Core**
  - `src/game/core/balance.ts`: Single authoritative balance table (`BALANCE`) for movement, swing, portals, weapons, enemy profiles, waves, boss, tutorial, and audio budgets.
  - `src/game/core/events.ts`: Strongly typed discriminated union (`GameEvent`) of all gameplay events.
  - `src/game/core/EventBus.ts`: Two-phase deterministic bus (non-reentrant sim queue flushed at Step 19 + bounded 256-event presentation ring buffer drained once per render frame).
  - `src/game/core/rng.ts`: Seeded mulberry32 PRNG (`SeededRng`) replacing `Math.random()` inside gameplay.
  - `src/game/core/fsm.ts`: Validated generic `StateMachine<TState>` with explicit transition tables.
  - `src/game/core/math.ts`: Zero-GC mutable vector utilities and deterministic FNV-1a log hashing.
- **Simulation (Headless, Deterministic 120 Hz)**
  - `src/game/sim/Simulation.ts`: Central manual-DI container (`Simulation`) and 20-step 120 Hz fixed-step loop (`step(intent)`), plus `createTestSimulation()`.
  - `src/game/sim/world/WorldDefinition.ts`: Single source of truth for the 5 Sky-Foundry sectors, nested city sub-zones, all playable solids (including 32 promoted city-block skyscrapers), 52 outer horizon buildings, 50+ grapple cranes, 28 jump pads, traffic lanes, spawn points, and training checkpoints.
  - `src/game/sim/world/SpatialIndex.ts`: 16m uniform XZ grid with zero-allocation stamped AABB queries, Amanatides-Woo DDA raycasts, swept segmentcasts, and LOS queries.
  - `src/game/sim/world/NavigationGraph.ts`: Vertical navigation graph (`walk`, `pad`, `anchor`, `air` nodes; `walk`, `bridge`, `jump_pad`, `grapple`, `fly` edges) with bounded A* pathfinding and validation report.
  - `src/game/sim/collision.ts`: Portal-cutout-aware separated horizontal/vertical player collision, flying enemy sphere push-out, and swept segment-vs-sphere/capsule tests.
  - `src/game/sim/player/MovementController.ts`: Integrated Player Movement FSM (`GROUND`, `SPRINT`, `SLIDE`, `AIR`, `WALLRUN`, `SWING`, `PORTAL_TRANSIT`, `STUNNED`, `DEAD`) + secondary flags.
  - `src/game/sim/player/GrappleSystem.ts`: LOS-verified crane acquisition, inextensible pendulum constraint, obstruction detach, and real threaded-rope Portal Swing (`anchor' = T(anchor)`).
  - `src/game/sim/traversal/PortalSim.ts`: Rigid frame transform (`M_D · R_y(π) · M_S⁻¹`), swept crossing, face-fit placement validation, fixed-step bolt flight, and anti-farm fling cooldown.
  - `src/game/sim/traversal/TraversalSystem.ts`: Player swept portal traversal, edge-triggered jump pads, deterministic kinematic traffic collision, and abyss recovery.
  - `src/game/sim/combat/{WeaponSystem,ProjectileSystem,DamageSystem,StyleSystem,ScoreSystem}.ts`: Unified combat, swept projectiles, deterministic `DamageRequest` resolution, stateful style & `ShotStyleContext`, and single-award scoring.
  - `src/game/sim/enemies/{EnemyManager,Perception,AttackDirector,BossController}.ts` & `archetypes/{strider,aegis,viper,sniper}.ts`.
  - `src/game/sim/EncounterDirector.ts` & `src/game/sim/TutorialSystem.ts`.
- **Presentation & Platform**
  - `src/game/presentation/{PortalRenderer,AudioDirector,VfxDirector,CameraRig,ViewModelAnimator,BodyAnimator,HudBridge}.ts`
  - `src/game/engine.ts`: Slim Three.js renderer + post-processing + Simulation visual mirror (`StrandlineEngine`).
  - `src/game/platform/GameApplication.ts`: Browser lifecycle owner, modal input-context synchronization, `?testhooks=1` test bridge, and ordered disposal.

## 3. State Ownership Matrix

| Authoritative State | Sole Owner (Writer) | Primary Readers |
|---|---|---|
| Player kinematics, mode, contacts, timers | `MovementController` | `GrappleSystem`, `TraversalSystem`, `WeaponSystem`, `StyleSystem`, `PerceptionSystem`, `CameraRig`, `HudBridge` |
| Grapple rope, length, threaded virtual anchor | `GrappleSystem` | `MovementController`, `StyleSystem`, `ViewModelAnimator`, `HudBridge` |
| Portal states, bolts, fling cooldown | `PortalSim` | `TraversalSystem`, `ProjectileSystem`, `GrappleSystem`, `PortalRenderer`, `HudBridge` |
| Player HP & Enemy HP, death & boss phase 2 trigger | `DamageSystem` | `EncounterDirector`, `ScoreSystem`, `HudBridge` |
| Magazine, fire cooldown, reload state | `WeaponSystem` | `HudBridge`, `ViewModelAnimator` |
| Pooled projectile slots | `ProjectileSystem` | `DamageSystem` (direct call), `StrandlineEngine` (visual mirror) |
| Active style tier, grace, chain | `StyleSystem` | `WeaponSystem` (`captureShotContext`), `HudBridge` |
| Score, kills, accuracy, peak style, feed | `ScoreSystem` | `EncounterDirector` (`RunSummary`), `HudBridge`, `SaveData` |
| Enemy actors & hit volumes | `EnemyManager` / Archetypes / `BossController` | `PerceptionSystem`, `DamageSystem`, `ProjectileSystem`, `StrandlineEngine` |
| Attack tokens & TTLs | `AttackDirector` | Archetype controllers, `BossController` |
| Encounter state, wave queue, cinematic timers | `EncounterDirector` | `Simulation`, `AudioDirector`, `HudBridge` |
| 7-stage onboarding progress | `TutorialSystem` | `HudBridge` |
| World sectors, solids, anchors, pads, nav | `WorldDefinition` (immutable) | All systems, `MapOverlay`, `worldBuilder` |
| Persistent records & user settings | `storage.ts` (`SaveData` v4) | `StrandlineEngine`, `InputManager`, `SoundEngine`, `App.tsx` |

## 4. Dependency Graph

```mermaid
flowchart TD
  App["App.tsx (React UI)"] --> GameApp["GameApplication (Platform)"]
  GameApp --> Engine["StrandlineEngine (Presentation)"]
  Engine --> Input["InputManager (InputContext)"]
  Engine --> Sim["Simulation (120 Hz Headless Core)"]
  World["WorldDefinition + SpatialIndex + NavGraph"] --> Sim
  Sim --> Move["MovementController"]
  Sim --> Grap["GrappleSystem"]
  Sim --> Port["PortalSim"]
  Sim --> Trav["TraversalSystem"]
  Sim --> Weap["WeaponSystem"]
  Sim --> Proj["ProjectileSystem"]
  Sim --> Dmg["DamageSystem"]
  Sim --> Sty["StyleSystem"]
  Sim --> Sc["ScoreSystem"]
  Sim --> AI["EnemyManager + Perception + AttackDirector + Archetypes + Boss"]
  Sim --> Enc["EncounterDirector"]
  Sim --> Tut["TutorialSystem"]
  Sim --> Bus["EventBus (Sim Flush -> Presentation Buffer)"]
  Bus --> Pres["PortalRenderer / AudioDirector / VfxDirector / CameraRig / ViewModelAnimator / HudBridge"]
  Pres --> App
```

## 5. Construction & Disposal Order

1. **Construction (`GameApplication.mount`)**:
   - WebGL2 probe → `Simulation` (Core → World/Spatial/Nav → EventBus → Portal/Grapple/Movement/Traversal → Enemies/Perception/AttackDirector → Style/Damage/Projectile/Weapon/Score/Boss → Encounter/Tutorial) → Three.js Renderer/Scene/IBL/WorldBuilder → Presentation Directors → `InputManager` → `ResizeObserver` → start frame loop.
2. **Disposal (`GameApplication.dispose`)**:
   - Remove `window.__STRANDLINE_TEST__` (if enabled) → cancel rAF/timers → disconnect `ResizeObserver` → unbind `InputManager` & WebGL context listeners → dispose `HudBridge`, `ViewModelAnimator`, `CameraRig`, `VfxDirector`, `AudioDirector`, `PortalRenderer` → clear & dispose enemy rigs, VFX, arena, viewmodel, body, textures, PMREM, EffectComposer passes, `SoundEngine` → dispose `Simulation` (unsubscribes all EventBus listeners) → `renderer.dispose()` and detach canvas.
