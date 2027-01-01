import type {
  AabbSolid,
  EnemyArchetype,
  HumanoidHitbox,
  MovementMode,
  PlayerState,
  PortalState,
  SwingAnchor,
  TutorialStageId,
  Vec3,
} from './types';
import { BALANCE, type TutorialStageConfig, type WaveSpec } from './core/balance';
import {
  getForwardHorizontalInto,
  getLookDirectionInto,
  getRightHorizontalInto,
  vecDot,
  vecHorizSpeed,
  vecLength,
  vecNormalize,
} from './core/math';
import { resolvePlayerCollisionsSpatial } from './sim/collision';
import { applyPendulumConstraint, findBestSwingAnchorWithLos } from './sim/player/GrappleSystem';
import { deriveMovementMode } from './sim/player/MovementController';
import {
  computePortalTeleportRigid,
  isCrossingPortalSwept,
} from './sim/traversal/PortalSim';
import { SpatialIndex } from './sim/world/SpatialIndex';

/**
 * Compatibility facade over BALANCE & Simulation math modules.
 * Preserves existing pure helper exports consumed by unit tests while delegating to the
 * single source of truth in core/balance.ts and sim/*.
 */
export const PHYSICS = {
  fixedDt: BALANCE.sim.fixedDt,
  gravity: BALANCE.movement.gravity,
  wallRunGravity: BALANCE.movement.wallRunGravity,
  playerRadius: BALANCE.player.radius,
  standHeight: BALANCE.player.standHeight,
  slideHeight: BALANCE.player.slideHeight,
  standEye: BALANCE.player.standEye,
  slideEye: BALANCE.player.slideEye,
  walkSpeed: BALANCE.movement.walkSpeed,
  sprintSpeed: BALANCE.movement.sprintSpeed,
  groundFriction: BALANCE.movement.groundFriction,
  slideFriction: BALANCE.movement.slideFriction,
  airAccel: BALANCE.movement.airAccel,
  airMaxSpeed: BALANCE.movement.airMaxSpeed,
  jumpSpeed: BALANCE.movement.jumpSpeed,
  doubleJumpSpeed: BALANCE.movement.doubleJumpSpeed,
  wallKickUp: BALANCE.movement.wallKickUp,
  wallKickOut: BALANCE.movement.wallKickOut,
  wallRunSpeed: BALANCE.movement.wallRunSpeed,
  slideBoost: BALANCE.movement.slideMinEntrySpeed,
  slideHopBoost: BALANCE.movement.slideHopBoost,
  coyoteDuration: BALANCE.movement.coyoteDuration,
  jumpBufferDuration: BALANCE.movement.jumpBufferDuration,
  swingMaxRange: BALANCE.swing.maxRange,
  swingMinLength: BALANCE.swing.minLength,
  swingPumpForce: BALANCE.swing.pumpForce,
  swingReelRate: BALANCE.swing.reelRate,
  swingReleaseBoostY: BALANCE.swing.jumpReleaseBoostY,
  swingReleaseBoostFwd: BALANCE.swing.jumpReleaseBoostFwd,
  portalRadius: BALANCE.portal.radius,
  portalCooldown: BALANCE.portal.cooldown,
  portalMinExitSpeed: BALANCE.portal.minFloorExitSpeed,
  maxSpeedCap: BALANCE.movement.maxSpeedCap,
} as const;

export interface MovementInput {
  forward: number;
  right: number;
  sprintHeld: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  jumpJustReleased: boolean;
  slideHeld: boolean;
  slideJustPressed: boolean;
}

export type WaveDefinition = WaveSpec;
export const WAVE_DEFINITIONS: readonly WaveSpec[] = BALANCE.waves;

export type TutorialStageSpec = TutorialStageConfig;
export const TUTORIAL_STAGES: readonly TutorialStageConfig[] = BALANCE.tutorial.stages;

export { vecDot, vecHorizSpeed, vecLength, vecNormalize };

export function getForwardHorizontal(yaw: number): Vec3 {
  return getForwardHorizontalInto(yaw, { x: 0, y: 0, z: 0 });
}

export function getRightHorizontal(yaw: number): Vec3 {
  return getRightHorizontalInto(yaw, { x: 0, y: 0, z: 0 });
}

export function getLookDirection(yaw: number, pitch: number): Vec3 {
  return getLookDirectionInto(yaw, pitch, { x: 0, y: 0, z: 0 });
}

export function getPlayerHumanoidHitbox(player: PlayerState): HumanoidHitbox {
  const height = player.sliding ? BALANCE.player.slideHeight : BALANCE.player.standHeight;
  return {
    feetY: player.position.y,
    headY: player.position.y + height,
    centerY: player.position.y + height * 0.52,
    radius: BALANCE.player.radius,
    height,
  };
}

export function testSphereVsHumanoidHitbox(
  spherePos: Vec3,
  sphereRadius: number,
  player: PlayerState,
): boolean {
  const hb = getPlayerHumanoidHitbox(player);
  const clampedY = Math.max(hb.feetY + hb.radius, Math.min(hb.headY - hb.radius, spherePos.y));
  const dx = spherePos.x - player.position.x;
  const dy = spherePos.y - clampedY;
  const dz = spherePos.z - player.position.z;
  const sumR = hb.radius + sphereRadius;
  return dx * dx + dy * dy + dz * dz <= sumR * sumR;
}

export function findBestSwingAnchor(
  eyePos: Vec3,
  lookDir: Vec3,
  anchors: SwingAnchor[],
  maxRange: number = BALANCE.swing.maxRange,
  spatial: SpatialIndex | null = null,
): SwingAnchor | null {
  return findBestSwingAnchorWithLos(eyePos, lookDir, anchors, spatial, maxRange);
}

export function applyWebSwingConstraint(
  position: Vec3,
  velocity: Vec3,
  anchor: Vec3,
  ropeLength: number,
  wishDir: Vec3,
  dt: number,
): { position: Vec3; velocity: Vec3; tension: number } {
  return applyPendulumConstraint(position, velocity, anchor, ropeLength, wishDir, dt);
}

export function computePortalTeleport(
  position: Vec3,
  velocity: Vec3,
  yaw: number,
  entry: PortalState,
  exit: PortalState,
  minExitSpeed: number = BALANCE.portal.minFloorExitSpeed,
  verticalExitOffset = 0.9,
): { position: Vec3; velocity: Vec3; yaw: number; flung: boolean } {
  const res = computePortalTeleportRigid(position, velocity, yaw, entry, exit, {
    minFloorExitSpeed: minExitSpeed,
    verticalFootOffset: verticalExitOffset,
  });
  return {
    position: res.position,
    velocity: res.velocity,
    yaw: res.yaw,
    flung: res.flung,
  };
}

export function isEnteringPortal(
  torsoPos: Vec3,
  velocity: Vec3,
  portal: PortalState,
  triggerRadius: number = BALANCE.portal.radius,
): boolean {
  const scale = triggerRadius / Math.max(0.1, portal.radius);
  return isCrossingPortalSwept(torsoPos, torsoPos, velocity, portal, scale).crossing;
}

const spatialCache = new WeakMap<readonly AabbSolid[], SpatialIndex>();

function getSpatialForSolids(solids: readonly AabbSolid[]): SpatialIndex {
  let idx = spatialCache.get(solids);
  if (!idx) {
    idx = new SpatialIndex(solids);
    spatialCache.set(solids, idx);
  }
  return idx;
}

export function resolvePlayerCollisions(
  position: Vec3,
  velocity: Vec3,
  height: number,
  solids: AabbSolid[],
): {
  position: Vec3;
  velocity: Vec3;
  grounded: boolean;
  wallNormal: Vec3 | null;
} {
  const col = resolvePlayerCollisionsSpatial(
    position,
    velocity,
    height,
    getSpatialForSolids(solids),
  );
  return {
    position: col.position,
    velocity: col.velocity,
    grounded: col.grounded,
    wallNormal: col.wallNormal,
  };
}

/**
 * Pure standalone movement step kept for direct unit testing compatibility.
 * Mirrors MovementController physics identically.
 */
export function stepPlayerMovement(
  player: PlayerState,
  input: MovementInput,
  solids: AabbSolid[],
  dt: number,
): { jumped: boolean; wallKicked: boolean; landed: boolean; slideStarted: boolean } {
  player.prevPosition.x = player.position.x;
  player.prevPosition.y = player.position.y;
  player.prevPosition.z = player.position.z;

  const wasGrounded = player.grounded;
  let jumped = false;
  let wallKicked = false;
  let slideStarted = false;

  player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
  player.wallCoyoteTimer = Math.max(0, player.wallCoyoteTimer - dt);
  player.portalCooldown = Math.max(0, player.portalCooldown - dt);
  player.postPortalTimer = Math.max(0, player.postPortalTimer - dt);
  player.slideReentryCooldown = Math.max(0, (player.slideReentryCooldown ?? 0) - dt);
  player.lastWallCooldown = Math.max(0, (player.lastWallCooldown ?? 0) - dt);

  if (input.jumpPressed) {
    player.jumpBufferTimer = BALANCE.movement.jumpBufferDuration;
  }

  const fwd = getForwardHorizontal(player.yaw);
  const right = getRightHorizontal(player.yaw);
  const wishDir = vecNormalize({
    x: fwd.x * input.forward + right.x * input.right,
    y: 0,
    z: fwd.z * input.forward + right.z * input.right,
  });
  const hasMoveInput = Math.abs(input.forward) > 0.05 || Math.abs(input.right) > 0.05;

  player.sprinting = player.grounded && !player.sliding && input.sprintHeld && input.forward > 0.1;

  const horizSpeed = vecHorizSpeed(player.velocity);
  if (player.grounded && input.slideHeld && !player.swinging) {
    if (!player.sliding && horizSpeed >= BALANCE.movement.slideMinSpeed) {
      player.sliding = true;
      player.sprinting = false;
      player.slideTimer = BALANCE.movement.slideDuration;
      slideStarted = true;
      const dir =
        horizSpeed > 1
          ? vecNormalize({ x: player.velocity.x, y: 0, z: player.velocity.z })
          : fwd;
      if ((player.slideReentryCooldown ?? 0) <= 0) {
        const boostSpeed = Math.min(
          Math.max(horizSpeed, BALANCE.movement.slideMaxEntrySpeed),
          Math.max(horizSpeed + BALANCE.movement.slideEntryBoost, BALANCE.movement.slideMinEntrySpeed),
        );
        player.velocity.x = dir.x * boostSpeed;
        player.velocity.z = dir.z * boostSpeed;
        player.slideReentryCooldown = BALANCE.movement.slideReentryCooldown;
      }
    } else if (player.sliding) {
      player.slideTimer = Math.max(0, player.slideTimer - dt);
      if (horizSpeed < BALANCE.movement.slideEndSpeed || player.slideTimer <= 0) {
        player.sliding = false;
      }
    }
  } else {
    player.sliding = false;
  }

  const targetEye = player.sliding ? BALANCE.player.slideEye : BALANCE.player.standEye;
  player.eyeHeight += (targetEye - player.eyeHeight) * (1 - Math.exp(-18 * dt));

  if (player.swinging && player.jumpBufferTimer > 0) {
    player.swinging = false;
    player.swingAnchor = null;
    player.jumpBufferTimer = 0;
    const look = getLookDirection(player.yaw, Math.max(0.2, player.pitch));
    player.velocity.x += look.x * BALANCE.swing.jumpReleaseBoostFwd;
    player.velocity.y = Math.max(
      player.velocity.y + BALANCE.swing.jumpReleaseBoostY,
      BALANCE.swing.jumpReleaseMinVy,
    );
    player.velocity.z += look.z * BALANCE.swing.jumpReleaseBoostFwd;
    player.airJumpsLeft = 1;
    jumped = true;
  }

  if (player.jumpBufferTimer > 0 && !player.swinging) {
    if (player.wallRunning || player.wallCoyoteTimer > 0) {
      const wn = player.wallNormal;
      const vn = player.velocity.x * wn.x + player.velocity.z * wn.z;
      const tanX = player.velocity.x - wn.x * vn;
      const tanZ = player.velocity.z - wn.z * vn;
      player.velocity.x =
        tanX + wn.x * BALANCE.movement.wallKickOut + fwd.x * BALANCE.movement.wallKickForwardBoost;
      player.velocity.z =
        tanZ + wn.z * BALANCE.movement.wallKickOut + fwd.z * BALANCE.movement.wallKickForwardBoost;
      player.velocity.y = BALANCE.movement.wallKickUp;
      player.wallRunning = false;
      player.wallCoyoteTimer = 0;
      player.lastWallCooldown = BALANCE.movement.wallRunSameWallCooldown;
      player.jumpBufferTimer = 0;
      player.airJumpsLeft = 1;
      wallKicked = true;
      jumped = true;
    } else if (player.grounded || player.coyoteTimer > 0) {
      const wasSliding = player.sliding;
      player.sliding = false;
      player.grounded = false;
      player.coyoteTimer = 0;
      player.jumpBufferTimer = 0;
      player.velocity.y = BALANCE.movement.jumpSpeed;
      player.position.y += 0.05;
      if (wasSliding) {
        const dir = vecNormalize({ x: player.velocity.x, y: 0, z: player.velocity.z });
        player.velocity.x += dir.x * BALANCE.movement.slideHopBoost;
        player.velocity.z += dir.z * BALANCE.movement.slideHopBoost;
      }
      jumped = true;
    } else if (player.airJumpsLeft > 0) {
      player.airJumpsLeft -= 1;
      player.jumpBufferTimer = 0;
      player.velocity.y = Math.max(player.velocity.y * 0.25, 0) + BALANCE.movement.doubleJumpSpeed;
      if (hasMoveInput) {
        player.velocity.x += wishDir.x * BALANCE.movement.doubleJumpSteerBoost;
        player.velocity.z += wishDir.z * BALANCE.movement.doubleJumpSteerBoost;
      }
      jumped = true;
    }
  }

  if (input.jumpJustReleased && player.velocity.y > BALANCE.movement.jumpCutMinVy && !player.swinging) {
    player.velocity.y *= BALANCE.movement.jumpCutFactor;
  }

  if (player.grounded && !player.swinging) {
    if (!player.sliding) {
      const targetSpeed = player.sprinting ? BALANCE.movement.sprintSpeed : BALANCE.movement.walkSpeed;
      const targetVx = wishDir.x * targetSpeed;
      const targetVz = wishDir.z * targetSpeed;
      const response = hasMoveInput ? BALANCE.movement.groundAccelResponse : BALANCE.movement.groundFriction;
      const blend = 1 - Math.exp(-response * dt);
      player.velocity.x += (targetVx - player.velocity.x) * blend;
      player.velocity.z += (targetVz - player.velocity.z) * blend;
      if (!hasMoveInput && vecHorizSpeed(player.velocity) < 0.08) {
        player.velocity.x = 0;
        player.velocity.z = 0;
      }
    } else {
      const drop = Math.exp(-BALANCE.movement.slideFriction * dt);
      player.velocity.x *= drop;
      player.velocity.z *= drop;
      if (hasMoveInput) {
        player.velocity.x += wishDir.x * BALANCE.movement.slideSteerAccel * dt;
        player.velocity.z += wishDir.z * BALANCE.movement.slideSteerAccel * dt;
      }
    }
  } else if (player.wallRunning && !player.swinging) {
    const tangent: Vec3 = {
      x: fwd.x - player.wallNormal.x * vecDot(fwd, player.wallNormal),
      y: 0,
      z: fwd.z - player.wallNormal.z * vecDot(fwd, player.wallNormal),
    };
    const tDir = vecNormalize(tangent);
    const speed = Math.max(BALANCE.movement.wallRunSpeed, vecHorizSpeed(player.velocity));
    player.velocity.x = tDir.x * speed;
    player.velocity.z = tDir.z * speed;
    if (player.velocity.y < -1.2) {
      player.velocity.y *= 0.78;
    }
  } else if (!player.swinging) {
    const currentInWish = player.velocity.x * wishDir.x + player.velocity.z * wishDir.z;
    const addSpeed = Math.max(0, BALANCE.movement.airMaxSpeed - currentInWish);
    const accel = Math.min(addSpeed, BALANCE.movement.airAccel * dt);
    player.velocity.x += wishDir.x * accel;
    player.velocity.z += wishDir.z * accel;

    if (input.slideHeld && player.velocity.y > BALANCE.movement.airDiveMaxFall) {
      player.velocity.y -= BALANCE.movement.airDiveAccel * dt;
    }
  }

  if (!player.grounded) {
    const g = player.wallRunning ? BALANCE.movement.wallRunGravity : BALANCE.movement.gravity;
    player.velocity.y -= g * dt;
  }

  player.position.x += player.velocity.x * dt;
  player.position.y += player.velocity.y * dt;
  player.position.z += player.velocity.z * dt;

  if (player.swinging && player.swingAnchor) {
    if (input.forward > 0.2 && player.swingLength > BALANCE.swing.minLength + BALANCE.swing.reelMinBuffer) {
      player.swingLength = Math.max(
        BALANCE.swing.minLength,
        player.swingLength - BALANCE.swing.reelRate * dt,
      );
    }
    const swung = applyWebSwingConstraint(
      player.position,
      player.velocity,
      player.swingAnchor,
      player.swingLength,
      wishDir,
      dt,
    );
    player.position = swung.position;
    player.velocity = swung.velocity;
  }

  const totalSpeed = vecLength(player.velocity);
  if (totalSpeed > BALANCE.movement.maxSpeedCap) {
    const s = BALANCE.movement.maxSpeedCap / totalSpeed;
    player.velocity.x *= s;
    player.velocity.y *= s;
    player.velocity.z *= s;
  }

  const activeHeight = player.sliding ? BALANCE.player.slideHeight : BALANCE.player.standHeight;
  const col = resolvePlayerCollisionsSpatial(
    player.position,
    player.velocity,
    activeHeight,
    getSpatialForSolids(solids),
  );
  player.position = col.position;
  player.velocity = col.velocity;
  player.grounded = col.grounded;

  if (player.grounded && !player.sliding) {
    player.stridePhase += vecHorizSpeed(player.velocity) * dt * 0.95;
  }

  if (player.grounded) {
    player.coyoteTimer = BALANCE.movement.coyoteDuration;
    player.airJumpsLeft = 1;
    player.wallRunning = false;
    player.wallRunTimer = 0;
    player.wallSide = 0;
    player.lastSafePos = { ...player.position };
  } else if (
    col.wallNormal &&
    !player.swinging &&
    vecHorizSpeed(player.velocity) >= BALANCE.movement.wallRunMinSpeed &&
    input.forward > 0 &&
    (player.wallRunTimer ?? 0) < BALANCE.movement.wallRunMaxDuration
  ) {
    player.wallRunning = true;
    player.wallRunTimer = (player.wallRunTimer ?? 0) + dt;
    player.wallNormal = col.wallNormal;
    player.wallCoyoteTimer = BALANCE.movement.wallCoyoteDuration;
    player.airJumpsLeft = 1;
    const rightDot = right.x * col.wallNormal.x + right.z * col.wallNormal.z;
    player.wallSide = rightDot < 0 ? 1 : -1;
  } else {
    player.wallRunning = false;
    player.wallSide = 0;
  }

  let targetRoll = 0;
  if (player.wallRunning) targetRoll = player.wallSide * 0.22;
  else if (player.swinging) targetRoll = -input.right * 0.14;
  else if (player.sliding) targetRoll = -0.09;
  else targetRoll = -input.right * 0.028;
  player.roll += (targetRoll - player.roll) * (1 - Math.exp(-13 * dt));
  player.mode = deriveMovementMode(player);

  return {
    jumped,
    wallKicked,
    landed: !wasGrounded && player.grounded,
    slideStarted,
  };
}

export function getMovementMode(player: PlayerState): MovementMode {
  return deriveMovementMode(player);
}

export function computeStyleBonus(player: PlayerState): {
  multiplier: number;
  damageScale: number;
  label: string;
  accent: 'cyan' | 'orange' | 'amber' | 'white';
} {
  const speed = vecLength(player.velocity);
  const spec =
    player.swinging && (player.ropeThreaded || player.postPortalTimer > 0)
      ? BALANCE.style.tiers.PORTAL_SWING
      : player.postPortalTimer > 0
        ? BALANCE.style.tiers.PORTAL_FLING
        : player.swinging
          ? BALANCE.style.tiers.WEB_SWING
          : player.wallRunning
            ? BALANCE.style.tiers.WALLRUN
            : player.sliding && speed > BALANCE.style.slideMinSpeed
              ? BALANCE.style.tiers.POWER_SLIDE
              : !player.grounded && speed > BALANCE.style.airborneMinSpeed
                ? BALANCE.style.tiers.AIRBORNE
                : BALANCE.style.tiers.NONE;
  return {
    multiplier: spec.scoreMult,
    damageScale: spec.damageMult,
    label: spec.label,
    accent: spec.accent,
  };
}

export function calculateKillScore(basePoints: number, multiplier: number, speed: number): number {
  const speedBonus = Math.min(BALANCE.score.speedBonusMax, Math.floor(speed * BALANCE.score.speedBonusRate));
  return Math.round((basePoints + speedBonus) * multiplier);
}
