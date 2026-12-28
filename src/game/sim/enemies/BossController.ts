import type { EncounterState, PlayerState, Vec3 } from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import { clamp } from '../../core/math';
import type { SeededRng } from '../../core/rng';
import type { DamageSystem } from '../combat/DamageSystem';
import type { ProjectileSystem } from '../combat/ProjectileSystem';
import { resolveSphereCollisionsSpatial } from '../collision';
import type { SpatialIndex } from '../world/SpatialIndex';
import type { AttackDirector } from './AttackDirector';
import type { BossAttackKind, SimEnemy } from './EnemyManager';

/**
 * Pure Simulation KAZE-ZERO Two-Phase Final Boss Controller (Step 14 of the 120 Hz loop).
 * - Registered with EnemyManager, DamageSystem, and dedicated AttackDirector budget
 * - Respects BossIntro / BossTransition locks (invulnerable & non-attacking during transitions)
 * - Uses deterministic SeededRng and SpatialIndex collision
 */
export class BossController {
  private readonly spatial: SpatialIndex;
  private readonly director: AttackDirector;
  private readonly projectiles: ProjectileSystem;
  private readonly damage: DamageSystem;
  private readonly events: EventBus;
  private readonly rng: SeededRng;

  constructor(
    spatial: SpatialIndex,
    director: AttackDirector,
    projectiles: ProjectileSystem,
    damage: DamageSystem,
    events: EventBus,
    rng: SeededRng,
  ) {
    this.spatial = spatial;
    this.director = director;
    this.projectiles = projectiles;
    this.damage = damage;
    this.events = events;
    this.rng = rng;
  }

  public step(
    boss: SimEnemy,
    player: Readonly<PlayerState>,
    encounterState: EncounterState,
    dt: number,
    simTime: number,
    tick: number,
    damageScale = 1.0,
    fireRateScale = 1.0,
  ): void {
    if (!boss.alive) return;

    boss.bossAnimTime += dt;
    if (boss.bossAuraTimer > 0) {
      boss.bossAuraTimer = Math.max(0, boss.bossAuraTimer - dt * 1.4);
    }
    if (boss.bossSkyBeamTimer > 0) {
      boss.bossSkyBeamTimer = Math.max(0, boss.bossSkyBeamTimer - dt);
    }

    const playerTorso: Vec3 = {
      x: player.position.x,
      y: player.position.y + 1.15,
      z: player.position.z,
    };
    const toPlayerX = playerTorso.x - boss.pos.x;
    const toPlayerZ = playerTorso.z - boss.pos.z;
    const dist = Math.hypot(toPlayerX, playerTorso.y - boss.pos.y, toPlayerZ) || 1;
    boss.yaw = Math.atan2(toPlayerX, toPlayerZ);

    // Lock attacks cleanly during BossIntro / BossTransition (fixes D18)
    if (encounterState === 'BossIntro' || encounterState === 'BossTransition') {
      if (boss.tokenId !== null) {
        this.director.release(boss.id);
        boss.tokenId = null;
      }
      boss.state = 'patrol';
      boss.cooldownTimer = boss.bossPhase2 ? 0.65 : 1.0;
      if (encounterState === 'BossTransition') {
        boss.bossAttackCallout = 'OVERDRIVE AWAKENING';
      }
      return;
    }

    if (encounterState !== 'BossPhaseOne' && encounterState !== 'BossPhaseTwo') {
      return;
    }

    if (boss.state === 'patrol') {
      boss.bossAttackCallout = '';
      boss.orbitAngle += dt * (boss.bossPhase2 ? 0.96 : 0.64);
      const anchorX = clamp(playerTorso.x * 0.85, -360, 360);
      const anchorZ = clamp(playerTorso.z * 0.85, -360, 360);
      const desiredX = anchorX + Math.cos(boss.orbitAngle) * 22;
      const desiredZ = anchorZ + Math.sin(boss.orbitAngle) * 22;
      const desiredY = clamp(
        playerTorso.y + 10 + Math.sin(boss.bossAnimTime * 2.2) * 3.0,
        12,
        118,
      );
      const blend = 1 - Math.exp(-2.3 * dt);
      boss.pos.x += (desiredX - boss.pos.x) * blend;
      boss.pos.y += (desiredY - boss.pos.y) * blend;
      boss.pos.z += (desiredZ - boss.pos.z) * blend;
      resolveSphereCollisionsSpatial(boss.pos, boss.vel, 2.2, this.spatial);

      if (boss.cooldownTimer <= 0) {
        const cycle: BossAttackKind[] = boss.bossPhase2
          ? ['slash', 'skybeam', 'flashstep', 'barrage']
          : ['slash', 'flashstep', 'barrage'];
        const nextIdx = (cycle.indexOf(boss.bossAttackKind) + 1) % cycle.length;
        const kind = cycle[nextIdx];
        const telegraphDur =
          kind === 'flashstep'
            ? BALANCE.ai.bossTelegraphFlashStep
            : kind === 'skybeam'
              ? BALANCE.ai.bossTelegraphSkyBeam
              : kind === 'barrage'
                ? BALANCE.ai.bossTelegraphBarrage
                : BALANCE.ai.bossTelegraphSlash;

        const token = this.director.tryAcquire(boss.id, `boss_${kind}`, telegraphDur + 0.6, simTime, true);
        if (token !== null) {
          boss.tokenId = token;
          boss.bossAttackKind = kind;
          boss.state = 'telegraph';
          boss.stateTimer = telegraphDur;
          boss.bossTargetPos = {
            x: playerTorso.x,
            y: Math.max(2.1, player.position.y + 0.1),
            z: playerTorso.z,
          };

          if (kind === 'skybeam') {
            boss.bossAttackCallout = 'CRIMSON SKY-BEAM PILLAR';
          } else if (kind === 'slash') {
            boss.bossAttackCallout = boss.bossPhase2
              ? 'X-CROSS ZANTETSUKEN'
              : 'ZANTETSUKEN SLASH';
          } else if (kind === 'flashstep') {
            boss.bossAttackCallout = 'SHUNPO FLASH-STEP';
          } else {
            boss.bossAttackCallout = boss.bossPhase2
              ? 'OVERDRIVE FUNNEL STORM'
              : 'SERAPH FUNNEL BARRAGE';
          }

          this.events.emit({
            type: 'enemy.telegraph_started',
            tick,
            enemyId: boss.id,
            archetype: 'boss',
            attack: kind,
            origin: { ...boss.pos },
            targetPos: { ...boss.bossTargetPos },
          });
        }
      }
    } else if (boss.state === 'telegraph') {
      boss.stateTimer -= dt;
      if (boss.bossAttackKind === 'barrage' || boss.bossAttackKind === 'skybeam') {
        boss.pos.y += (21 - boss.pos.y) * (1 - Math.exp(-3.6 * dt));
      }

      if (boss.stateTimer <= 0) {
        boss.state = 'attack';
        boss.stateTimer = 0.44;
        this.executeAttack(boss, player, playerTorso, toPlayerX, toPlayerZ, dist, tick, damageScale);
      }
    } else if (boss.state === 'attack') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        this.director.release(boss.id);
        boss.tokenId = null;
        boss.state = 'recover';
        boss.stateTimer = boss.bossPhase2
          ? BALANCE.ai.bossRecoverPhase2
          : BALANCE.ai.bossRecoverPhase1;
        boss.bossAttackCallout = 'CORE EXPOSED';
      }
    } else if (boss.state === 'recover') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.state = 'patrol';
        boss.bossAttackCallout = '';
        const baseCd = boss.bossPhase2
          ? BALANCE.ai.bossCooldownPhase2
          : BALANCE.ai.bossCooldownPhase1;
        boss.cooldownTimer = Math.max(0.55, baseCd / Math.max(1.0, fireRateScale * 0.72));
      }
    }
  }

  private executeAttack(
    boss: SimEnemy,
    player: Readonly<PlayerState>,
    playerTorso: Readonly<Vec3>,
    toPlayerX: number,
    toPlayerZ: number,
    dist: number,
    tick: number,
    damageScale: number,
  ): void {
    const kind = boss.bossAttackKind;

    if (kind === 'slash') {
      const spd = boss.bossPhase2 ? 43 : 36;
      const dirX = toPlayerX / dist;
      const dirY = (playerTorso.y - (boss.pos.y + 2.5)) / dist;
      const dirZ = toPlayerZ / dist;
      const rolls = boss.bossPhase2 ? [-0.58, 0.58] : [0.22];
      for (const roll of rolls) {
        this.projectiles.spawn({
          fromPlayer: false,
          isBossWave: true,
          pos: { x: boss.pos.x, y: boss.pos.y + 2.5, z: boss.pos.z },
          vel: { x: dirX * spd, y: dirY * spd, z: dirZ * spd },
          damage: Math.round(BALANCE.ai.bossSlashDamage * damageScale),
          damageType: 'energy',
          radius: 1.9,
          rollAngle: roll,
          sourceEnemyId: boss.id,
          tick,
        });
      }
    } else if (kind === 'flashstep') {
      const flankSign = this.rng.chance(0.5) ? 1.15 : -1.15;
      const flankAng = Math.atan2(playerTorso.x, playerTorso.z) + flankSign;
      boss.pos.x = clamp(playerTorso.x + Math.sin(flankAng) * 15, -390, 390);
      boss.pos.z = clamp(playerTorso.z + Math.cos(flankAng) * 15, -390, 390);
      boss.pos.y = clamp(playerTorso.y + 3.5, 6, 115);
      resolveSphereCollisionsSpatial(boss.pos, boss.vel, 2.2, this.spatial);
      boss.prevPos.x = boss.pos.x;
      boss.prevPos.y = boss.pos.y;
      boss.prevPos.z = boss.pos.z;
      boss.bossAuraTimer = 0.95;

      const ndx = playerTorso.x - boss.pos.x;
      const ndy = playerTorso.y - (boss.pos.y + 2.2);
      const ndz = playerTorso.z - boss.pos.z;
      const nd = Math.hypot(ndx, ndy, ndz) || 1;
      this.projectiles.spawn({
        fromPlayer: false,
        isBossWave: true,
        pos: { x: boss.pos.x, y: boss.pos.y + 2.2, z: boss.pos.z },
        vel: { x: (ndx / nd) * 39, y: (ndy / nd) * 39, z: (ndz / nd) * 39 },
        damage: Math.round(BALANCE.ai.bossFlashStepDamage * damageScale),
        damageType: 'energy',
        radius: 1.7,
        rollAngle: 0,
        sourceEnemyId: boss.id,
        tick,
      });
    } else if (kind === 'skybeam') {
      boss.bossSkyBeamTimer = 0.72;
      const t = boss.bossTargetPos;
      const dPlayer = Math.hypot(player.position.x - t.x, player.position.z - t.z);
      if (dPlayer < BALANCE.ai.bossSkyBeamRadius) {
        this.damage.enqueuePlayerDamage(
          Math.round(BALANCE.ai.bossSkyBeamDamage * damageScale),
          'skybeam',
          t,
          'enemy',
          boss.id,
        );
      }
    } else {
      // Seraph Funnel Wing Barrage
      const count = boss.bossPhase2 ? 9 : 6;
      const baseAng = Math.atan2(toPlayerX, toPlayerZ);
      for (let k = 0; k < count; k++) {
        const spread = ((k - (count - 1) * 0.5) / count) * 0.54;
        const ang = baseAng + spread;
        const spd = 31 + (k % 2) * 5;
        this.projectiles.spawn({
          fromPlayer: false,
          isBossWave: false,
          pos: { x: boss.pos.x + Math.cos(ang) * 2.1, y: boss.pos.y + 3.2, z: boss.pos.z },
          vel: {
            x: Math.sin(ang) * spd,
            y: ((playerTorso.y - (boss.pos.y + 3.2)) / dist) * spd,
            z: Math.cos(ang) * spd,
          },
          damage: Math.round(BALANCE.ai.bossBarrageDamage * damageScale),
          damageType: 'energy',
          radius: 0.45,
          sourceEnemyId: boss.id,
          tick,
        });
      }
    }

    this.events.emit({
      type: 'enemy.attack_executed',
      tick,
      enemyId: boss.id,
      archetype: 'boss',
      attack: kind,
      origin: { ...boss.pos },
      targetPos: { ...boss.bossTargetPos },
    });
  }
}
