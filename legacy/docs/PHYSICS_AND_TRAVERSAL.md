# STRANDLINE — Physics, Movement & Traversal Specification

## 1. Master 120 Hz Fixed-Timestep Order

`Simulation.step(intent)` executes at an exact fixed timestep (`fixedDt = 1/120 s`, max 4 substeps per render frame, input `dt` clamped to `0.05 s`) in this deterministic sequence:

1. Consume latched `InputIntent` & queued `SimulationCommand`s.
2. Check encounter stepping gates & tick-counted deterministic `hitstopTicks`.
3. Process discrete ability intents (`swingStart`, `swingRelease`, `bluePortal`, `orangePortal`).
4. Integrate movement acceleration, slide/air-dive forces, and gravity (`MovementController`).
5. Apply pendulum grapple rope constraint, reeling, and obstruction/threading checks (`GrappleSystem`).
6. Resolve separated Horizontal + Vertical + Ground-Probe collision with portal-opening cutout via `SpatialIndex`.
7. Resolve wall-run contacts (duration cap `1.6 s`, per-wall cooldown `0.4 s`), stride footsteps, and authoritative `MovementMode`.
8. Advance portal bolt flight and swept player portal crossings (including virtual-anchor rope threading).
9. Process edge-triggered jump pads (`0.3 s` per-pad cooldown), deterministic kinematic traffic obstacles, and abyss recovery.
10. Advance weapon cooldown, firing (`ShotStyleContext` capture), and reload (`WeaponSystem`).
11. Integrate projectiles with swept solid/entity/portal tests (`ProjectileSystem`).
12. Run staggered ~10 Hz AI perception (`PerceptionSystem`).
13. Expire stale attack tokens & step Strider/Aegis/Viper/Sniper AI (`AttackDirector`, `archetypes/*`).
14. Step KAZE-ZERO boss controller (`BossController`).
15. Resolve all queued `DamageRequest`s in deterministic sequence order (`DamageSystem`).
16. Step dying enemy animations & cleanup (`EnemyManager`).
17. Update style grace/chain windows (`StyleSystem`) and continuous tutorial criteria (`TutorialSystem`).
18. Advance encounter wave timers, validated spawns, strict completion predicate, and run finalization (`EncounterDirector`).
19. Flush `EventBus` sim queue (non-reentrant) and copy batch to presentation ring buffer.
20. Mark `HudBridge` dirty (render loop interpolates transforms by `alpha = accum / fixedDt`).

## 2. Player Movement State Machine

Primary modes (strictly mutually exclusive): `GROUND`, `SPRINT`, `SLIDE`, `AIR`, `WALLRUN`, `SWING`, `PORTAL_TRANSIT`, `STUNNED`, `DEAD`.
Coexisting secondary flags: `firing`, `reloading`, `jumpBuffered`, `coyoteActive`, `postPortalWindow`, `ropeThreaded`, `airDiving`.

| Transition | Guard | Momentum Rule |
|---|---|---|
| `GROUND` → `SPRINT` | `forward > 0.1`, sprint held, grounded | Smooth acceleration to `17.5 m/s` |
| `GROUND/SPRINT` → `SLIDE` | slide held, `horizSpeed >= 6.5` | Bounded boost up to `24.5 m/s`; `0.5 s` re-entry boost cooldown (anti-spam); hitbox drops `1.85m → 1.0m` |
| `SLIDE` → `AIR` (Slide-Hop) | jump during slide | `vy = 12.2`, horizontal `+4.5 m/s` along velocity |
| `AIR` → `WALLRUN` | `wallRunnable` solid, `horizSpeed >= 6`, `forward > 0`, not swinging, `wallRunTimer < 1.6 s`, same-wall cooldown expired | Velocity projected onto wall tangent preserving speed (`>= 18.2 m/s`); low gravity `4.2 m/s²` |
| `WALLRUN` → `AIR` (Wall-Kick) | jump during wall-run / wall-coyote | **Preserves tangential velocity** along wall + adds outward normal `12.6 m/s` + forward `4.5 m/s` + up `11.8 m/s` |
| `GROUND/AIR` → `SWING` | LOS-verified crane or `SpatialIndex` surface | Zero velocity injection on attach |
| `SWING` → `AIR` | release (`input`/`obstructed`/`portal_broken`) | Exact velocity preservation (zero free boost); `jump_launch` applies configured launch boost |
| Any → `PORTAL_TRANSIT` | Swept crossing of active paired portal | Rigid portal matrix transform `T = M_D · R_y(π) · M_S⁻¹` |

## 3. Grapple & Real Threaded-Rope Portal Swing

- **Acquisition:** View-cone crane search verified with `SpatialIndex.hasLineOfSight`; fallback `SpatialIndex.raycastSolids` surface attach.
- **Pendulum Constraint:** Inextensible distance constraint removing only outward radial velocity, plus bounded tangential pumping (`maxPumpSpeed = 42 m/s`) and energy-capped reeling.
- **Obstruction Detach:** If the segment from torso to unthreaded anchor is blocked by solid geometry for `> 3` consecutive ticks, the rope detaches cleanly (`reason: 'obstructed'`).
- **Threaded Portal Swing:** When crossing a paired portal while swinging, the world anchor is transformed into the exit portal's frame (`anchor' = T(anchor)`). Each tick verifies that the segment `anchor' → torso` intersects the exit portal ellipse; if the angle breaks or either portal moves, the rope detaches gracefully preserving full velocity. Visually, `ViewModelAnimator` renders two taut cable segments (`worldAnchor → entryPortal` and `exitPortal → hand`).

## 4. Portal Mathematics & Placement

- **Rigid Basis Transform:** Every portal defines an orthonormal scale-free frame `M = [right, up, normal | position]`. Point and velocity transforms use `T = M_D · R_y(π) · M_S⁻¹` consistently across players, projectiles, virtual grapple anchors, and `PortalRenderer`'s virtual camera.
- **Momentum Conservation:** Speed is preserved at `×1.0` with no wall-to-wall energy gain. A minimum exit speed (`15.5 m/s`) applies only when entering floor/ceiling portals (`|nIn.y| > 0.7`).
- **Swept Crossing & Cutout:** Entities test segment `prevPos → nextPos` against the portal's `0.88·r × 1.24·r` ellipse; host solid collision is temporarily cut out inside the aperture when paired portals are active.
- **Placement Validation:** `SpatialIndex.raycastSolids` verifies `portalable`, face-fit bounds (with up to `0.5 m` edge nudge), and `2.9 m` separation from the opposite portal.
- **Rendering Independence:** `PortalRenderer` uses oblique near-plane clipping and frustum culling; simulation behavior is identical whether live portal views are enabled or disabled.
