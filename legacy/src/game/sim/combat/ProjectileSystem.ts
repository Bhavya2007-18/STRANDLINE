import type { PlayerState, ShotStyleContext, Vec3 } from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import { segmentVsHumanoidCapsule } from '../collision';
import type { EnemyManager } from '../enemies/EnemyManager';
import { computePortalTeleportRigid, isCrossingPortalSwept, type PortalSim } from '../traversal/PortalSim';
import type { SpatialIndex } from '../world/SpatialIndex';
import type { DamageKind, DamageSystem } from './DamageSystem';

export interface SimProjectile {
  readonly id: number;
  active: boolean;
  spawnTick: number;
  fromPlayer: boolean;
  isBossWave: boolean;
  pos: Vec3;
  prevPos: Vec3;
  vel: Vec3;
  life: number;
  damage: number;
  damageType: DamageKind;
  radius: number;
  shotContext: ShotStyleContext | null;
  portalPassed: boolean;
  rollAngle: number;
  sourceEnemyId: number;
  hitTargets: Set<number>;
}

export interface SpawnProjectileParams {
  fromPlayer: boolean;
  isBossWave: boolean;
  pos: Vec3;
  vel: Vec3;
  damage: number;
  damageType?: DamageKind;
  radius: number;
  shotContext?: ShotStyleContext | null;
  rollAngle?: number;
  sourceEnemyId?: number;
  tick: number;
}

/**
 * Fixed-step pooled Projectile Simulation (Step 11 of the 120 Hz fixed loop).
 * - Fixes D01: steps deterministically at 120 Hz (independent of rendering FPS)
 * - Fixes D02: swept segment tests against SpatialIndex solids & enemy hit volumes (zero tunneling)
 * - Swept portal crossing preserving lifetime, damage, and ShotStyleContext
 * - Oldest-recycle pool policy so player shots are never silently dropped
 */
export class ProjectileSystem {
  public readonly pool: SimProjectile[] = [];
  private readonly spatial: SpatialIndex;
  private readonly portals: PortalSim;
  private readonly enemies: EnemyManager;
  private readonly damage: DamageSystem;
  private readonly events: EventBus;

  constructor(
    spatial: SpatialIndex,
    portals: PortalSim,
    enemies: EnemyManager,
    damage: DamageSystem,
    events: EventBus,
  ) {
    this.spatial = spatial;
    this.portals = portals;
    this.enemies = enemies;
    this.damage = damage;
    this.events = events;

    for (let i = 0; i < BALANCE.weapon.projectilePoolSize; i++) {
      this.pool.push({
        id: i + 1,
        active: false,
        spawnTick: 0,
        fromPlayer: true,
        isBossWave: false,
        pos: { x: 0, y: -999, z: 0 },
        prevPos: { x: 0, y: -999, z: 0 },
        vel: { x: 0, y: 0, z: 0 },
        life: 0,
        damage: BALANCE.weapon.baseDamage,
        damageType: 'kinetic',
        radius: BALANCE.weapon.projectileRadius,
        shotContext: null,
        portalPassed: false,
        rollAngle: 0,
        sourceEnemyId: 0,
        hitTargets: new Set<number>(),
      });
    }
  }

  public reset(): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      p.active = false;
      p.hitTargets.clear();
    }
  }

  public clearHostile(): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (p.active && !p.fromPlayer) {
        p.active = false;
        p.hitTargets.clear();
      }
    }
  }

  private acquireSlot(preferPlayerRecycle: boolean): SimProjectile {
    for (let i = 0; i < this.pool.length; i++) {
      if (!this.pool[i].active) return this.pool[i];
    }
    // Pool full: recycle oldest projectile (prefer recycling non-player projectile when player fires)
    let oldest = this.pool[0];
    for (let i = 1; i < this.pool.length; i++) {
      const candidate = this.pool[i];
      if (preferPlayerRecycle && oldest.fromPlayer && !candidate.fromPlayer) {
        oldest = candidate;
      } else if (
        (!preferPlayerRecycle || oldest.fromPlayer === candidate.fromPlayer) &&
        candidate.spawnTick < oldest.spawnTick
      ) {
        oldest = candidate;
      }
    }
    return oldest;
  }

  public spawn(opts: SpawnProjectileParams): SimProjectile {
    const slot = this.acquireSlot(opts.fromPlayer);
    slot.active = true;
    slot.spawnTick = opts.tick;
    slot.fromPlayer = opts.fromPlayer;
    slot.isBossWave = opts.isBossWave;
    slot.pos.x = opts.pos.x;
    slot.pos.y = opts.pos.y;
    slot.pos.z = opts.pos.z;
    slot.prevPos.x = opts.pos.x;
    slot.prevPos.y = opts.pos.y;
    slot.prevPos.z = opts.pos.z;
    slot.vel.x = opts.vel.x;
    slot.vel.y = opts.vel.y;
    slot.vel.z = opts.vel.z;
    slot.life = opts.isBossWave
      ? BALANCE.weapon.bossWaveLifetime
      : opts.fromPlayer
        ? BALANCE.weapon.projectileLifetime
        : BALANCE.weapon.enemyProjectileLifetime;
    slot.damage = opts.damage;
    slot.damageType = opts.damageType ?? (opts.fromPlayer ? 'kinetic' : 'energy');
    slot.radius = opts.radius;
    slot.shotContext = opts.shotContext ?? null;
    slot.portalPassed = false;
    slot.rollAngle = opts.rollAngle ?? 0;
    slot.sourceEnemyId = opts.sourceEnemyId ?? 0;
    slot.hitTargets.clear();
    return slot;
  }

  public step(player: Readonly<PlayerState>, dt: number, tick: number): void {
    const paired = this.portals.arePaired();
    const playerHeight = player.sliding ? BALANCE.player.slideHeight : BALANCE.player.standHeight;

    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }

      p.prevPos.x = p.pos.x;
      p.prevPos.y = p.pos.y;
      p.prevPos.z = p.pos.z;

      const nextPos: Vec3 = {
        x: p.pos.x + p.vel.x * dt,
        y: p.pos.y + p.vel.y * dt,
        z: p.pos.z + p.vel.z * dt,
      };

      // 1. Swept portal crossing for player projectiles (preserves lifetime, damage, ShotStyleContext)
      if (p.fromPlayer && !p.portalPassed && paired) {
        const hitBlue = isCrossingPortalSwept(
          p.prevPos,
          nextPos,
          p.vel,
          this.portals.blue,
          1.12,
        );
        const hitOrange = !hitBlue.crossing
          ? isCrossingPortalSwept(p.prevPos, nextPos, p.vel, this.portals.orange, 1.12)
          : { crossing: false, t: 0, hitPoint: nextPos };

        if (hitBlue.crossing || hitOrange.crossing) {
          const entry = hitBlue.crossing ? this.portals.blue : this.portals.orange;
          const exit = hitBlue.crossing ? this.portals.orange : this.portals.blue;
          const crossT = hitBlue.crossing ? hitBlue.t : hitOrange.t;
          const segDist = Math.hypot(
            nextPos.x - p.prevPos.x,
            nextPos.y - p.prevPos.y,
            nextPos.z - p.prevPos.z,
          );
          const remDist = Math.max(0, (1 - crossT) * segDist);

          const out = computePortalTeleportRigid(
            hitBlue.crossing ? hitBlue.hitPoint : hitOrange.hitPoint,
            p.vel,
            0,
            entry,
            exit,
            {
              entityRadius: p.radius,
              verticalFootOffset: 0,
              remainingDistance: remDist,
              minFloorExitSpeed: 0, // Projectiles keep exact speed ×1.0
            },
          );

          p.pos.x = out.position.x;
          p.pos.y = out.position.y;
          p.pos.z = out.position.z;
          p.prevPos.x = out.position.x;
          p.prevPos.y = out.position.y;
          p.prevPos.z = out.position.z;
          p.vel.x = out.velocity.x;
          p.vel.y = out.velocity.y;
          p.vel.z = out.velocity.z;
          p.portalPassed = true;

          this.events.emit({
            type: 'portal.traversed',
            tick,
            entityKind: 'projectile',
            entryColor: entry.color,
            exitColor: exit.color,
            entryPos: { ...entry.position },
            exitPos: { ...exit.position },
            speedIn: out.speedIn,
            speedOut: out.speedOut,
            flung: false,
            ropeThreaded: false,
          });
          continue;
        }
      }

      // 2. Swept solid collision (skipped for boss energy slash waves which cleave through cover)
      const solidHit = !p.isBossWave
        ? this.spatial.segmentcastSolids(p.prevPos, nextPos)
        : { hit: false, t: 2, point: nextPos, normal: { x: 0, y: 1, z: 0 }, solid: null };

      // 3. Swept entity hit test — earliest hit along segment wins!
      if (p.fromPlayer) {
        const enemyHit = this.enemies.segmentcastEnemies(
          p.prevPos,
          nextPos,
          p.radius,
          p.hitTargets,
        );

        if (enemyHit && (!solidHit.hit || enemyHit.t <= solidHit.t)) {
          p.hitTargets.add(enemyHit.enemy.id);
          p.pos.x = enemyHit.hitPosition.x;
          p.pos.y = enemyHit.hitPosition.y;
          p.pos.z = enemyHit.hitPosition.z;
          p.active = false;

          this.damage.enqueue({
            sourceKind: 'player',
            sourceId: 0,
            targetKind: 'enemy',
            targetId: enemyHit.enemy.id,
            baseDamage: p.damage,
            damageType: p.damageType,
            hitPosition: enemyHit.hitPosition,
            hitVolume: enemyHit.hitVolume,
            shotContext: p.shotContext,
            portalPassed: p.portalPassed,
            projectileId: p.id,
            impulseVel: { ...p.vel },
          });

          this.events.emit({
            type: 'projectile.impact',
            tick,
            fromPlayer: true,
            position: enemyHit.hitPosition,
            surface: 'enemy',
          });
          continue;
        }
      } else {
        const playerHitT = segmentVsHumanoidCapsule(
          p.prevPos,
          nextPos,
          player.position,
          playerHeight,
          BALANCE.player.radius,
          p.radius,
        );
        if (playerHitT !== null && (!solidHit.hit || playerHitT <= solidHit.t)) {
          const hitPos: Vec3 = {
            x: p.prevPos.x + (nextPos.x - p.prevPos.x) * playerHitT,
            y: p.prevPos.y + (nextPos.y - p.prevPos.y) * playerHitT,
            z: p.prevPos.z + (nextPos.z - p.prevPos.z) * playerHitT,
          };
          p.pos.x = hitPos.x;
          p.pos.y = hitPos.y;
          p.pos.z = hitPos.z;
          p.active = false;

          this.damage.enqueue({
            sourceKind: 'enemy',
            sourceId: p.sourceEnemyId,
            targetKind: 'player',
            targetId: 0,
            baseDamage: p.damage,
            damageType: p.damageType,
            hitPosition: hitPos,
            hitVolume: 'body',
            shotContext: null,
            portalPassed: false,
            projectileId: p.id,
            sourcePos: { ...p.prevPos },
          });

          this.events.emit({
            type: 'projectile.impact',
            tick,
            fromPlayer: false,
            position: hitPos,
            surface: 'player',
          });
          continue;
        }
      }

      if (solidHit.hit) {
        p.pos.x = solidHit.point.x;
        p.pos.y = solidHit.point.y;
        p.pos.z = solidHit.point.z;
        p.active = false;
        this.events.emit({
          type: 'projectile.impact',
          tick,
          fromPlayer: p.fromPlayer,
          position: solidHit.point,
          surface: 'solid',
        });
        continue;
      }

      // Advance unobstructed
      p.pos.x = nextPos.x;
      p.pos.y = nextPos.y;
      p.pos.z = nextPos.z;
    }
  }
}
