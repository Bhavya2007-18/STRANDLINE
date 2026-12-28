import type { Vec3 } from '../../../types';
import { BALANCE } from '../../../core/balance';
import type { SeededRng } from '../../../core/rng';
import type { WorldDefinition } from '../../world/WorldDefinition';
import type { SimEnemy } from '../EnemyManager';
import type { ArchetypeStepContext } from './strider';

/**
 * SNIPER — Long-range precision spire.
 * States: Scan -> Acquire (0.82s visible laser requiring continuous LOS) -> Rail Shot
 *         -> Recover (0.85s, ×1.3 vulnerable) -> Relocate (hops between sniper perches after 2 shots).
 */
export function stepSniper(
  en: SimEnemy,
  ctx: ArchetypeStepContext,
  world: WorldDefinition,
  rng: SeededRng,
): void {
  const prof = BALANCE.archetypes.sniper;
  const { playerTorso, perception, dt, simTime, tick } = ctx;
  const muzzleY = en.pos.y + 2.68;
  const toX = playerTorso.x - en.pos.x;
  const toY = playerTorso.y - muzzleY;
  const toZ = playerTorso.z - en.pos.z;
  const dist = Math.hypot(toX, toY, toZ) || 1;

  if (en.awareness === 'Unaware') {
    en.yaw += dt * 0.35;
    return;
  }

  en.yaw = Math.atan2(toX, toZ);

  if (en.state === 'patrol') {
    const canAcquire =
      en.awareness === 'Engaged' &&
      perception.hasLos &&
      dist < prof.attackRange &&
      en.cooldownTimer <= 0;

    if (canAcquire) {
      const token = ctx.director.tryAcquire(en.id, 'sniper_rail', prof.minTelegraph + 0.2, simTime, false);
      if (token !== null) {
        en.tokenId = token;
        en.state = 'telegraph';
        en.stateTimer = prof.minTelegraph;
        ctx.events.emit({
          type: 'enemy.telegraph_started',
          tick,
          enemyId: en.id,
          archetype: 'sniper',
          attack: 'rail',
          origin: { x: en.pos.x, y: muzzleY, z: en.pos.z },
          targetPos: { ...playerTorso },
        });
      }
    }
  } else if (en.state === 'telegraph') {
    // Continuous LOS required throughout laser lock: breaking cover or portaling cancels the lock!
    if (!perception.hasLos || en.portalBlindTimer > 0) {
      ctx.director.release(en.id);
      en.tokenId = null;
      en.state = 'patrol';
      en.cooldownTimer = 0.85;
      return;
    }
    en.stateTimer -= dt;
    if (en.stateTimer <= 0) {
      const spd = prof.projectileSpeed;
      ctx.projectiles.spawn({
        fromPlayer: false,
        isBossWave: false,
        pos: { x: en.pos.x, y: muzzleY, z: en.pos.z },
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
        archetype: 'sniper',
        attack: 'rail',
        origin: { x: en.pos.x, y: muzzleY, z: en.pos.z },
        targetPos: { ...playerTorso },
      });
      ctx.director.release(en.id);
      en.tokenId = null;
      en.shotsSinceRelocate += 1;
      en.state = 'recover';
      en.stateTimer = prof.recoveryDuration;
    }
  } else if (en.state === 'recover') {
    en.stateTimer -= dt;
    if (en.stateTimer <= 0) {
      if (en.shotsSinceRelocate >= BALANCE.ai.sniperRelocateAfterShots) {
        en.shotsSinceRelocate = 0;
        const perch = pickAlternateSniperPerch(en.pos, playerTorso, world, rng);
        if (perch) {
          en.targetPos = perch;
          en.state = 'reposition';
          en.stateTimer = 0.7;
          return;
        }
      }
      en.state = 'patrol';
      en.cooldownTimer = prof.baseCooldown / ctx.fireRateScale;
    }
  } else if (en.state === 'reposition') {
    // Warp-reposition between validated sniper perches
    en.stateTimer -= dt;
    if (en.stateTimer <= 0) {
      en.pos.x = en.targetPos.x;
      en.pos.y = en.targetPos.y;
      en.pos.z = en.targetPos.z;
      en.prevPos.x = en.pos.x;
      en.prevPos.y = en.pos.y;
      en.prevPos.z = en.pos.z;
      en.state = 'patrol';
      en.cooldownTimer = (prof.baseCooldown * 0.85) / ctx.fireRateScale;
    }
  }
}

function pickAlternateSniperPerch(
  currentPos: Readonly<Vec3>,
  playerPos: Readonly<Vec3>,
  world: WorldDefinition,
  rng: SeededRng,
): Vec3 | null {
  const perches = world.spawnPoints.filter((sp) => {
    if (sp.kind !== 'sniper') return false;
    const distFromSelf = Math.hypot(sp.position.x - currentPos.x, sp.position.z - currentPos.z);
    const distFromPlayer = Math.hypot(sp.position.x - playerPos.x, sp.position.z - playerPos.z);
    return distFromSelf > 12 && distFromPlayer >= 18 && distFromPlayer <= 135;
  });
  if (perches.length === 0) return null;
  return { ...rng.pick(perches).position };
}
