import { BALANCE } from '../../../core/balance';
import { clamp } from '../../../core/math';
import type { DamageSystem } from '../../combat/DamageSystem';
import { resolveSphereCollisionsSpatial, segmentVsHumanoidCapsule } from '../../collision';
import type { SimEnemy } from '../EnemyManager';
import { type ArchetypeStepContext, steerFlyingEnemy } from './strider';

/**
 * VIPER — High-speed flanking assault drone.
 * States: Patrol -> Stalk -> Coil Telegraph (0.52s) -> Dash Attack -> Recover (0.55s, ×1.25 vulnerable) -> Evade.
 * Reacts to sustained player aim (>0.4s) with a crisp flanking sidestep (2.0s cooldown).
 */
export function stepViper(
  en: SimEnemy,
  ctx: ArchetypeStepContext,
  damage: DamageSystem,
): void {
  const prof = BALANCE.archetypes.viper;
  const { player, playerTorso, perception, dt, simTime, tick } = ctx;
  const toX = playerTorso.x - en.pos.x;
  const toY = playerTorso.y - en.pos.y;
  const toZ = playerTorso.z - en.pos.z;
  const dist = Math.hypot(toX, toY, toZ) || 1;
  const targetYaw = Math.atan2(toX, toZ);

  en.evadeCooldown = Math.max(0, en.evadeCooldown - dt);

  if (en.awareness === 'Unaware') {
    en.orbitAngle += en.orbitDir * dt * 1.1;
    const tx = clamp(en.homePos.x + Math.cos(en.orbitAngle) * 12, -395, 395);
    const tz = clamp(en.homePos.z + Math.sin(en.orbitAngle) * 12, -395, 395);
    const ty = clamp(en.homePos.y + Math.sin(en.orbitAngle * 2.5) * 1.8, 4.5, 112);
    steerFlyingEnemy(en, tx, ty, tz, 2.6, dt, ctx.spatial);
    en.yaw = Math.atan2(tx - en.pos.x, tz - en.pos.z);
    return;
  }

  en.yaw = targetYaw;

  if (en.state === 'patrol') {
    // Aim-cone dodge reaction
    if (perception.playerAimingAtEnemy) {
      en.aimExposedTime += dt;
      if (en.aimExposedTime >= BALANCE.ai.viperAimDodgeThreshold && en.evadeCooldown <= 0) {
        en.aimExposedTime = 0;
        en.evadeCooldown = BALANCE.ai.viperAimDodgeCooldown;
        en.orbitDir = (en.orbitDir * -1) as 1 | -1;
        en.state = 'reposition';
        en.stateTimer = 0.34;
        return;
      }
    } else {
      en.aimExposedTime = Math.max(0, en.aimExposedTime - dt * 2);
    }

    const anchor = en.awareness === 'Searching' && en.hasLastKnownPos ? en.lastKnownPlayerPos : playerTorso;
    en.orbitAngle += en.orbitDir * dt * (en.staggerTimer > 0 ? 2.4 : 1.55);
    const hoverX = clamp(anchor.x + Math.cos(en.orbitAngle) * 16, -395, 395);
    const hoverZ = clamp(anchor.z + Math.sin(en.orbitAngle) * 16, -395, 395);
    const hoverY = clamp(anchor.y + 2.6 + Math.sin(en.orbitAngle * 2.5) * 1.8, 4.5, 112);
    steerFlyingEnemy(en, hoverX, hoverY, hoverZ, 2.5, dt, ctx.spatial);

    if (
      en.awareness === 'Engaged' &&
      en.cooldownTimer <= 0 &&
      perception.hasLos &&
      dist < prof.attackRange
    ) {
      const token = ctx.director.tryAcquire(en.id, 'viper_dash', prof.minTelegraph + 0.65, simTime, false);
      if (token !== null) {
        en.tokenId = token;
        en.state = 'telegraph';
        en.stateTimer = prof.minTelegraph;
        en.chargeDir.x = toX / dist;
        en.chargeDir.y = toY / dist;
        en.chargeDir.z = toZ / dist;
        ctx.events.emit({
          type: 'enemy.telegraph_started',
          tick,
          enemyId: en.id,
          archetype: 'viper',
          attack: 'dash',
          origin: { ...en.pos },
          targetPos: { ...playerTorso },
        });
      }
    }
  } else if (en.state === 'reposition') {
    // Rapid lateral evasive dart
    en.stateTimer -= dt;
    en.orbitAngle += en.orbitDir * dt * 3.8;
    const dodgeX = clamp(playerTorso.x + Math.cos(en.orbitAngle) * 17, -395, 395);
    const dodgeZ = clamp(playerTorso.z + Math.sin(en.orbitAngle) * 17, -395, 395);
    const dodgeY = clamp(playerTorso.y + 3.2, 4.5, 112);
    steerFlyingEnemy(en, dodgeX, dodgeY, dodgeZ, 6.0, dt, ctx.spatial);
    if (en.stateTimer <= 0) {
      en.state = 'patrol';
    }
  } else if (en.state === 'telegraph') {
    en.stateTimer -= dt;
    // Slight backward coil before lunging
    en.pos.x -= en.chargeDir.x * 3.5 * dt;
    en.pos.z -= en.chargeDir.z * 3.5 * dt;
    resolveSphereCollisionsSpatial(en.pos, en.vel, prof.bodyRadius * 0.85, ctx.spatial);
    if (en.stateTimer <= 0) {
      en.state = 'attack';
      en.stateTimer = 0.56;
      ctx.events.emit({
        type: 'enemy.attack_executed',
        tick,
        enemyId: en.id,
        archetype: 'viper',
        attack: 'dash',
        origin: { ...en.pos },
        targetPos: { ...playerTorso },
      });
    }
  } else if (en.state === 'attack') {
    en.stateTimer -= dt;
    const prevX = en.pos.x;
    const prevY = en.pos.y;
    const prevZ = en.pos.z;

    const dashSpd = prof.projectileSpeed;
    en.pos.x = clamp(en.pos.x + en.chargeDir.x * dashSpd * dt, -395, 395);
    en.pos.y = Math.max(3.2, en.pos.y + en.chargeDir.y * dashSpd * dt);
    en.pos.z = clamp(en.pos.z + en.chargeDir.z * dashSpd * dt, -395, 395);

    const hitWall = resolveSphereCollisionsSpatial(en.pos, en.vel, prof.bodyRadius * 0.85, ctx.spatial);
    const playerH = player.sliding ? BALANCE.player.slideHeight : BALANCE.player.standHeight;
    const hitPlayer = segmentVsHumanoidCapsule(
      { x: prevX, y: prevY, z: prevZ },
      en.pos,
      player.position,
      playerH,
      BALANCE.player.radius,
      prof.projectileRadius,
    );

    if (hitPlayer !== null) {
      damage.enqueuePlayerDamage(
        Math.round(prof.projectileDamage * ctx.damageScale),
        'melee',
        en.pos,
        'enemy',
        en.id,
      );
      en.stateTimer = 0;
    } else if (hitWall) {
      en.stateTimer = 0;
    }

    if (en.stateTimer <= 0) {
      en.state = 'recover';
      en.stateTimer = prof.recoveryDuration;
      en.orbitDir = (en.orbitDir * -1) as 1 | -1;
      ctx.director.release(en.id);
      en.tokenId = null;
    }
  } else if (en.state === 'recover') {
    en.stateTimer -= dt;
    if (en.stateTimer <= 0) {
      en.state = 'patrol';
      en.cooldownTimer = prof.baseCooldown / ctx.fireRateScale;
    }
  }
}
