import { BALANCE } from '../../../core/balance';
import { clamp, wrapAngle } from '../../../core/math';
import type { SimEnemy } from '../EnemyManager';
import type { ArchetypeStepContext } from './strider';

/**
 * AEGIS — Defensive armored turret with directional front shield & rear weakpoint.
 * States: Idle/Track -> Telegraph (0.68s) -> 3-Shot Volley -> Recover (0.9s, shield lowered & slow turn).
 * Flanking reaction: briefly activates brace turn-rate boost (0.5s, 3.0s cooldown) when flanked from behind,
 * keeping portals & high-speed flanking deeply rewarding.
 */
export function stepAegis(en: SimEnemy, ctx: ArchetypeStepContext): void {
  const prof = BALANCE.archetypes.aegis;
  const { playerTorso, perception, dt, simTime, tick } = ctx;
  const toX = playerTorso.x - en.pos.x;
  const toY = playerTorso.y - (en.pos.y + 2.1);
  const toZ = playerTorso.z - en.pos.z;
  const dist = Math.hypot(toX, toY, toZ) || 1;
  const targetYaw = Math.atan2(toX, toZ);

  en.braceTimer = Math.max(0, en.braceTimer - dt);
  en.braceCooldown = Math.max(0, en.braceCooldown - dt);

  if (en.awareness === 'Unaware') {
    // Slow ambient turret sweep before detection
    en.yaw = wrapAngle(en.yaw + dt * 0.45);
    return;
  }

  const diff = wrapAngle(targetYaw - en.yaw);
  // If player flanks into rear arc while not recovering, trigger brief defensive brace (with cooldown)
  if (
    Math.abs(diff) > Math.PI * 0.65 &&
    en.state !== 'recover' &&
    en.braceCooldown <= 0 &&
    perception.hasLos
  ) {
    en.braceTimer = BALANCE.ai.aegisBraceDuration;
    en.braceCooldown = BALANCE.ai.aegisBraceCooldown;
  }

  const turnRate =
    en.state === 'recover'
      ? BALANCE.ai.aegisTurnRateRecover
      : en.braceTimer > 0
        ? BALANCE.ai.aegisTurnRateBrace
        : BALANCE.ai.aegisTurnRateNormal;

  en.yaw = wrapAngle(en.yaw + clamp(diff, -turnRate * dt, turnRate * dt));

  if (en.state === 'patrol') {
    const canAttack =
      en.awareness === 'Engaged' &&
      perception.hasLos &&
      dist < prof.attackRange &&
      Math.abs(diff) < 0.75 &&
      en.cooldownTimer <= 0;

    if (canAttack) {
      en.waitForTokenTime += dt;
      const token = ctx.director.tryAcquire(en.id, 'aegis_volley', prof.minTelegraph + 0.2, simTime, false);
      if (token !== null) {
        en.tokenId = token;
        en.waitForTokenTime = 0;
        en.state = 'telegraph';
        en.stateTimer = prof.minTelegraph;
        ctx.events.emit({
          type: 'enemy.telegraph_started',
          tick,
          enemyId: en.id,
          archetype: 'aegis',
          attack: 'volley',
          origin: { x: en.pos.x, y: en.pos.y + 2.1, z: en.pos.z },
          targetPos: { ...playerTorso },
        });
      }
    }
  } else if (en.state === 'telegraph') {
    en.stateTimer -= dt;
    if (en.stateTimer <= 0) {
      const spd = prof.projectileSpeed;
      const baseAng = Math.atan2(toX, toZ);
      for (const spread of [-0.13, 0, 0.13]) {
        const ang = baseAng + spread;
        ctx.projectiles.spawn({
          fromPlayer: false,
          isBossWave: false,
          pos: { x: en.pos.x, y: en.pos.y + 2.1, z: en.pos.z },
          vel: {
            x: Math.sin(ang) * spd,
            y: (toY / dist) * spd * 0.85,
            z: Math.cos(ang) * spd,
          },
          damage: Math.round(prof.projectileDamage * ctx.damageScale),
          radius: prof.projectileRadius,
          sourceEnemyId: en.id,
          tick,
        });
      }
      ctx.events.emit({
        type: 'enemy.attack_executed',
        tick,
        enemyId: en.id,
        archetype: 'aegis',
        attack: 'volley',
        origin: { x: en.pos.x, y: en.pos.y + 2.1, z: en.pos.z },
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
      en.state = 'patrol';
      en.cooldownTimer = prof.baseCooldown / ctx.fireRateScale;
    }
  }
}
