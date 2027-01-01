# STRANDLINE — Combat, Weapon, Damage, Style & Scoring

## 1. Kinetic Carbine & Swept Projectiles

All weapon parameters live in `BALANCE.weapon`:
- Magazine: `24` rounds | Fire interval: `0.13 s` | Reload duration: `1.05 s` | Base damage: `28` | Speed: `122 m/s` | Lifetime: `1.8 s` | Pool size: `64` (oldest-recycle policy so player shots are never silently dropped).
- **Headless Aim Convergence:** `WeaponSystem` casts a camera ray against `SpatialIndex.raycastSolids` and `EnemyManager.raycastEnemies` (zero Three.js mesh raycasts), converging the projectile from the optional presentation muzzle hint (or eye position in headless mode) to the nearest target point.
- **Swept Hit Detection:** Each 120 Hz step, `ProjectileSystem` tests segment `prevPos → nextPos` against `SpatialIndex.segmentcastSolids`, `EnemyManager.segmentcastEnemies` (or `segmentVsHumanoidCapsule` for hostile shots), and `isCrossingPortalSwept`. Earliest hit along the segment wins — eliminating high-speed tunneling through thin 1.2m wall-run fins.
- **Portal Traversal:** Player projectiles crossing linked portals transform via `computePortalTeleportRigid` preserving exact speed (`×1.0`), remaining lifetime, base damage, and `ShotStyleContext`, while setting `portalPassed = true`.

## 2. Unified Damage Pipeline (`DamageSystem`)

All player, enemy, boss, and environment (abyss) damage passes through `DamageRequest` resolved in deterministic `seq` order at Step 15:

```text
FinalDamage = round(max(1,
  BaseDamage
  × MovementModifier (shotContext.damageMult captured at fire)
  × HitLocationModifier (shield 0.3, weakpoint 1.5–2.0, body/core 1.0)
  × TargetVulnerabilityModifier (recovery 1.25–1.35, boss Phase 2 armor 0.9)
  × ExplicitModifiers (1.0 default)
))
```

- **Rounding:** Applied **once** at the end.
- **Critical vs. Style Distinction:** `weakpointCrit` triggers strictly on weakpoint or exposed-core hits; movement/portal amplification triggers `styleBoosted`.
- **Invulnerability Gates:** Damage is rejected (`enemy.deflected{reason: 'invulnerable'}`) during `BossIntro`, `BossTransition`, `Victory`, and `Defeat`.
- **Boss 50% Threshold Clamp:** The hit that crosses 50% HP (`540/1080` in Wave 10 Omega at `1.5× bossHpScale`, derived from `720` base HP) clamps HP cleanly to `540` and emits `boss.phase_changed{phase: 2}` strictly once, ensuring Phase 2 Overdrive can never be skipped by burst damage.
- **Player Damage:** Tutorial floor prevents player HP dropping below `25`; normal play emits `player.damaged{sourceDir}` and triggers `player.died` strictly once at `0 HP`.

## 3. Archetype Vulnerability Profiles (`BALANCE.archetypes`)

| Archetype | Base HP (W1) | Hit Volumes | Modifiers |
|---|---:|---|---|
| Strider | 68 | Body `r=1.45`, Core `r=0.55` | Core weakpoint `×1.5` |
| Aegis | 140 | Body `r=1.9`, Front Shield arc (`dot > 0.35`), Rear Core `r=0.75` | Front shield `×0.3` (bypassed in recovery), Rear weakpoint `×2.0` |
| Viper | 58 | Body `r=1.48`, Core `r=0.52` | Core `×1.5`, Recovery vulnerability `×1.25` |
| Sniper | 82 | Pillar `r=1.48`, Head `r=0.62` | Head `×1.5`, Recovery vulnerability `×1.3` |
| KAZE-ZERO | 1080 (Wave 10; 720 base × 1.5×) | Torso `r=2.55`, Core `r=1.05` | Recovery vulnerability `×1.35`, Phase 2 armor `×0.9`, `0` during `BossTransition` |

## 4. Style Tiers, `ShotStyleContext`, & Anti-Farming

| Tier | Score × | Damage × | Trigger Condition |
|---|---:|---:|---|
| Portal Swing | 3.0× | 1.50× | Swinging with threaded rope OR swing attached within post-portal window |
| Portal Fling | 2.5× | 1.40× | Active `2.0 s` post-portal traversal window |
| Web-Swing | 2.0× | 1.35× | Active pendulum swing |
| Wallrun | 1.8× | 1.25× | Active wall-run |
| Power Slide | 1.5× | 1.20× | Sliding with speed `> 14 m/s` |
| Airborne | 1.4× | 1.15× | Airborne with speed `> 10 m/s` |

- **Transition Grace:** `0.35 s` hold prevents flicker between chained maneuvers; Airborne expires cleanly after landing + grace.
- **Combo Chain:** Increments only when a *different* traversal action occurs within `1.5 s` (max `8`); resets after `0.6 s` continuous grounded non-sprint.
- **Anti-Farming:** Portal Fling `+50` bonus has a `2.0 s` per-pair cooldown; slide boost has `0.5 s` re-entry cooldown; jump-pad style events have `1.0 s` per-pad cooldown.
- **Fire-Time Capture:** `ShotStyleContext` is captured when the weapon fires and travels with the projectile. Kill scores use `speedAtFire` and `scoreMult` captured at fire time, never the player's speed when the bullet lands. `highestStyleMultiplier` updates only on confirmed `enemy.damaged` hits.

## 5. Score Sources (`ScoreSystem`)

- **Confirmed Elimination:** `round((archetypeBase + min(120, floor(speedAtFire * 3))) × scoreMult × chainMult × portalAssistMult × weakpointKillMult)` where `portalAssistMult = 1.4` and `weakpointKillMult = 1.15`. Guarded by `scoredEnemyIds` Set (prevents double-scoring).
- **Portal Fling:** `+50` (subject to `2.0 s` cooldown).
- **Wave Clear:** `+250 × wave` (Waves 1–9).
- **Boss Defeat:** `1500` archetype base via kill formula + `+2000` Citadel Liberated completion bonus.
