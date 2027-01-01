# STRANDLINE — Enemy AI, Navigation & Encounter Progression

## 1. Perception & Awareness FSM (`PerceptionSystem`)

Perception updates run on a deterministic staggered ~10 Hz cadence (`(tick + enemy.id) % 12 === 0` at 120 Hz) via `SpatialIndex.hasLineOfSight`:
- **States:** `Unaware → Alerted (0.4 s) → Engaged → Searching (4.0 s at last known pos) → Unaware`.
- **Player Movement & Portal Reactions:**
  - When `portal.traversed{entityKind: 'player'}` fires, Engaged standard enemies receive a `0.75 s` `portalBlindTimer`, switch to `Searching` at the entry portal, and Snipers abort active laser locks.
  - Player aim-cone tracking triggers Viper's lateral evade when aimed at for `> 0.4 s` (`2.0 s` cooldown).

## 2. Attack-Token Coordinator (`AttackDirector`)

- Standard simultaneous token budget scales continuously across 10 escalating waves: `3` (Waves 1–2) → `4` (Waves 3–4) → `5` (Waves 5–6) → `6` (Waves 7–8) → `7` (Wave 9) → `8` (Wave 10 Omega), configured per wave in `BALANCE.waves` alongside `enemyHpScale` (`1.00× → 3.15×`), `enemyFireRateScale` (`0.88× → 2.28×`), and `enemyDamageScale` (`1.00× → 2.25×`).
- Every token records `{ tokenId, ownerId, attack, grantedAt, expiresAt }` with automatic TTL expiration (`duration + 0.5 s`) and immediate release on recovery, death, or reset.
- KAZE-ZERO uses an isolated boss token budget (`1`), preventing boss encounters from starving or being blocked by escort enemies.

## 3. Escalating 10-Wave Roster (`BALANCE.waves`)

| Wave | Title | Units | Max Active | HP × | Fire Rate × | Damage × | Attack Tokens |
|---:|---|---:|---:|---:|---:|---:|---:|
| 1 | VANGUARD RECON | 5 | 3 | 1.00× | 0.88× | 1.00× | 3 |
| 2 | PHALANX BREACH | 7 | 4 | 1.12× | 1.00× | 1.06× | 3 |
| 3 | SKYLINE SIEGE | 9 | 5 | 1.26× | 1.14× | 1.14× | 4 |
| 4 | IRON CROSSFIRE | 11 | 6 | 1.44× | 1.26× | 1.24× | 4 |
| 5 | SERAPH INTERCEPT | 13 | 7 | 1.65× | 1.40× | 1.36× | 5 |
| 6 | CITADEL LOCKDOWN | 15 | 8 | 1.88× | 1.54× | 1.50× | 5 |
| 7 | CRIMSON SWARM | 18 | 9 | 2.15× | 1.70× | 1.66× | 6 |
| 8 | KILLZONE PROTOCOL | 21 | 10 | 2.45× | 1.88× | 1.84× | 6 |
| 9 | EXTINCTION GAUNTLET | 25 | 12 | 2.80× | 2.08× | 2.04× | 7 |
| 10 | OMEGA SINGULARITY — KAZE-ZERO | 11 | 7 | 3.15× | 2.28× | 2.25× | 8 |

## 4. Enemy Archetypes & Fairness Table

| Archetype | Role | States | World Movement & Reactions | Min Telegraph | Recovery |
|---|---|---|---|---:|---:|
| **Strider** | Mobile recon drone | Patrol → Engage → Telegraph → Fire → Recover → Reposition | Pre-detection orbit around home; engaged altitude-adaptive orbit + `NavigationGraph` obstacle steering + sphere push-out | 0.52 s | 0.35 s |
| **Aegis** | Shielded ground turret | Idle → Track → Telegraph → Volley → Recover | Tracks yaw at `1.3 rad/s` (`0.35` in recovery); defensive rear-arc brace (`2.6 rad/s` for `0.5 s`, `3.0 s` cooldown); drops shield during recovery | 0.68 s | 0.90 s |
| **Viper** | Fast assault dasher | Patrol → Stalk → Coil → Dash → Recover → Evade | Pre-detection patrol; aim-cone sidestep; backward coil telegraph; `31 m/s` swept lunge with wall collision; `×1.25` vulnerable in recovery | 0.52 s | 0.55 s |
| **Sniper** | Long-range precision spire | Scan → Acquire → Fire → Recover → Relocate | Continuous-LOS visible laser lock (broken by cover or portals); relocates between validated sniper perches after 2 shots; `×1.3` vulnerable in recovery | 0.82 s | 0.85 s |

## 5. KAZE-ZERO Two-Phase Boss (`BossController` — Wave 10 Omega Singularity)

- **Phase 1 (`BossPhaseOne`, `1080 HP` at `1.5× bossHpScale` → `540 HP`):** Cycles `Cleaver Arc` (`0.78 s` telegraph), `Phase Blink` (`0.54 s`), and `Seraph Funnel Barrage` (`0.78 s`), each followed by a `1.15 s` `CORE EXPOSED` (`×1.35` damage) recovery window while 10 elite Wave 10 escort bots reinforce up to `maxConcurrent: 7`.
- **Phase 2 Awakening (`BossTransition`, `1.8 s`, skippable):** Triggered strictly once via `DamageSystem` 50% clamp (`540 HP`). Boss is invulnerable and attacks are locked during transition; `AudioDirector` shifts soundtrack to `boss2` and `StrandlineEngine` blends sky/fog to Crimson Storm.
- **Phase 2 (`BossPhaseTwo`, `540 HP` → `0 HP`):** Adds `Crimson Sky-Beam Pillar` (`0.92 s` ground-ring telegraph, `4.6 m` strike radius), dual `Shear Cross Arc`, 9-orb `Overdrive Funnel Storm`, `×0.9` Phase 2 armor, and faster `0.85 s` recovery / `1.45 s` cooldowns. Victory triggers only after KAZE-ZERO and all queued Wave 10 escorts are eliminated.

## 6. World Navigation & Validated Spawning

- **`NavigationGraph`** links `walk`, `pad`, `anchor`, and `air` nodes across all 5 Sky-Foundry sectors (`south_launch`, `central_spire`, `west_foundry`, `east_turbine`, `north_rampart`) via `walk`, `bridge`, `jump_pad`, `grapple`, and `fly` edges with bounded A* pathfinding.
- **`selectValidatedSpawnPoint`** selects archetype-appropriate spawns in the player's sector and adjacent sectors within `18–140 m`, prioritizing points outside player LOS, clear of solid geometry, and reachable via `NavigationGraph`, chosen deterministically with `SeededRng`.
- **Strict Wave Completion Predicate:** A wave completes only when `spawnQueue.length === 0 && pendingSpawns === 0 && requiredAlive === 0 && dyingRequired === 0 && !events.hasPendingSimEvents()`.
