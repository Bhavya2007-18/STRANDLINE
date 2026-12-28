import type { PlayerState, Vec3 } from '../../../types';
import { BALANCE } from '../../../core/balance';
import type { EventBus } from '../../../core/EventBus';
import { clamp } from '../../../core/math';
import type { ProjectileSystem } from '../../combat/ProjectileSystem';
import { resolveSphereCollisionsSpatial } from '../../collision';
import type { NavigationGraph } from '../../world/NavigationGraph';
import type { SpatialIndex } from '../../world/SpatialIndex';
import type { AttackDirector } from '../AttackDirector';
import type { SimEnemy } from '../EnemyManager';
import type { PerceptionSnapshot } from '../Perception';

export interface ArchetypeStepContext {
  readonly player: Readonly<PlayerState>;
  readonly playerTorso: Readonly<Vec3>;
  readonly perception: PerceptionSnapshot;
  readonly spatial: SpatialIndex;
  readonly nav: NavigationGraph;
  readonly director: AttackDirector;
  readonly projectiles: ProjectileSystem;
  readonly events: EventBus;
  readonly fireRateScale: number;
  readonly damageScale: number;
  readonly simTime: number;
  readonly dt: number;
  readonly tick: number;
}

/**
 * STRIDER — Mobile aerial reconnaissance & attack drone.
 * States: Patrol (around homePos before detection) -> Engage (orbit + altitude adaptation)
 *         -> Telegraph (0.52s) -> Fire -> Recover (0.35s) -> Reposition.
 */
export function stepStrider(en: SimEnemy, ctx: ArchetypeStepContext): void {
  const prof = BALANCE.archetypes.strider;
  const { playerTorso, perception, dt, simTime, tick } = ctx;
  const toX = playerTorso.x - en.pos.x;
  const toY = playerTorso.y - en.pos.y;
  const toZ = playerTorso.z - en.pos.z;
  const dist = Math.hypot(toX, toY, toZ) || 1;
  const targetYaw = Math.atan2(toX, toZ);

  // Movement & steering
  if (en.awareness === 'Unaware') {
    // Pre-detection perimeter patrol around homePos
    en.orbitAngle += en.orbitDir * dt * 0.55;
    const targetX = clamp(en.homePos.x + Math.cos(en.orbitAngle) * 10, -395, 395);
    const targetZ = clamp(en.homePos.z + Math.sin(en.orbitAngle) * 10, -395, 395);
    const targetY = clamp(en.homePos.y + Math.sin(en.orbitAngle * 2) * 1.4, 5.5, 115);
    steerFlyingEnemy(en, targetX, targetY, targetZ, 2.0, dt, ctx.spatial);
    en.yaw = Math.atan2(targetX - en.pos.x, targetZ - en.pos.z);
    return;
  }

  // Engaged / Searching / Alerted orbit
  const anchor = en.awareness === 'Searching' && en.hasLastKnownPos ? en.lastKnownPlayerPos : playerTorso;
  const strafeRate = en.staggerTimer > 0 ? 1.45 : en.state === 'reposition' ? 1.35 : 0.78;
  en.orbitAngle += en.orbitDir * dt * strafeRate;
  const idealDist = perception.hasLos ? 19 : 14;
  const airBonus = !ctx.player.grounded ? 3.5 : 0;

  let desiredX = clamp(anchor.x + Math.cos(en.orbitAngle) * idealDist, -395, 395);
  let desiredZ = clamp(anchor.z + Math.sin(en.orbitAngle) * idealDist, -395, 395);
  let desiredY = clamp(
    anchor.y + (perception.hasLos ? 4.5 : 9.5) + airBonus + Math.sin(en.orbitAngle * 2) * 2.2,
    5.5,
    115,
  );

  // If desired point is inside a building, steer via NavigationGraph air node
  if (ctx.spatial.isPointInsideSolid({ x: desiredX, y: desiredY, z: desiredZ }, prof.bodyRadius)) {
    const path = ctx.nav.findPath(en.pos, anchor, 'air');
    const wp = path[Math.min(1, path.length - 1)];
    if (wp) {
      desiredX = wp.x;
      desiredY = Math.max(6.0, wp.y);
      desiredZ = wp.z;
    }
  }

  steerFlyingEnemy(en, desiredX, desiredY, desiredZ, 2.4, dt, ctx.spatial);
  en.yaw = targetYaw;

  // Combat FSM
  if (en.state === 'patrol') {
    const canAttack =
      en.awareness === 'Engaged' &&
      perception.hasLos &&
      dist < prof.attackRange &&
      en.cooldownTimer <= 0;
    if (canAttack) {
      en.waitForTokenTime += dt;
      const token = ctx.director.tryAcquire(en.id, 'strider_bolt', prof.minTelegraph + 0.15, simTime, false);
      if (token !== null) {
        en.tokenId = token;
        en.waitForTokenTime = 0;
        en.state = 'telegraph';
        en.stateTimer = prof.minTelegraph;
        ctx.events.emit({
          type: 'enemy.telegraph_started',
          tick,
          enemyId: en.id,
          archetype: 'strider',
          attack: 'bolt',
          origin: { ...en.pos },
          targetPos: { ...playerTorso },
        });
      }
    }
  } else if (en.state === 'telegraph') {
    en.stateTimer -= dt;
    if (en.stateTimer <= 0) {
      const spd = prof.projectileSpeed;
      ctx.projectiles.spawn({
        fromPlayer: false,
        isBossWave: false,
        pos: { ...en.pos },
        vel: { x: (toX / dist) * spd, y: (toY / dist) * spd, z: (toZ / dist) * spd },
        damage: Math.round(prof.projectileDamage * ctx.damageScale),
        radius: prof.projectileRadius,
        sourceEnemyId: en.id,
        tick,
      });
      ctx.events.emit({
        type: 'enemy.attack_executed',
        tick,
        enemyId: en.id,
        archetype: 'strider',
        attack: 'bolt',
        origin: { ...en.pos },
        targetPos: { ...playerTorso },
      });
      ctx.director.release(en.id);
      en.tokenId = null;
      en.state = 'recover';
      en.stateTimer = prof.recoveryDuration;
    }
  } else if (en.state === 'recover') {
    en.stateTimer -= dt;
    if (en.stateTimer <= 0) {
      en.state = 'reposition';
      en.stateTimer = 0.65;
      en.orbitDir = (en.orbitDir * -1) as 1 | -1;
    }
  } else if (en.state === 'reposition') {
    en.stateTimer -= dt;
    if (en.stateTimer <= 0) {
      en.state = 'patrol';
      en.cooldownTimer = prof.baseCooldown / ctx.fireRateScale;
    }
  }
}

export function steerFlyingEnemy(
  en: SimEnemy,
  desiredX: number,
  desiredY: number,
  desiredZ: number,
  responsiveness: number,
  dt: number,
  spatial: SpatialIndex,
): void {
  const blend = 1 - Math.exp(-responsiveness * dt);
  const nextX = en.pos.x + (desiredX - en.pos.x) * blend;
  const nextY = en.pos.y + (desiredY - en.pos.y) * blend;
  const nextZ = en.pos.z + (desiredZ - en.pos.z) * blend;

  en.vel.x = (nextX - en.pos.x) / Math.max(dt, 1e-4);
  en.vel.y = (nextY - en.pos.y) / Math.max(dt, 1e-4);
  en.vel.z = (nextZ - en.pos.z) / Math.max(dt, 1e-4);

  en.pos.x = clamp(nextX, -395, 395);
  en.pos.y = clamp(nextY, 4.0, 125);
  en.pos.z = clamp(nextZ, -395, 395);

  const radius = BALANCE.archetypes[en.archetype].bodyRadius * 0.85;
  resolveSphereCollisionsSpatial(en.pos, en.vel, radius, spatial);
}
