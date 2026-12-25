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

export const PHYSICS = {
  fixedDt: 1 / 120,
  gravity: 27.5,
  wallRunGravity: 4.2,
  playerRadius: 0.42,
  standHeight: 1.85,
  slideHeight: 1.0,
  standEye: 1.66,
  slideEye: 0.86,
  walkSpeed: 11.5,
  sprintSpeed: 17.5,
  groundFriction: 11.0,
  slideFriction: 1.55,
  airAccel: 36,
  airMaxSpeed: 17.5,
  jumpSpeed: 12.2,
  doubleJumpSpeed: 11.2,
  wallKickUp: 11.8,
  wallKickOut: 12.6,
  wallRunSpeed: 18.2,
  slideBoost: 20.0,
  slideHopBoost: 4.5,
  coyoteDuration: 0.13,
  jumpBufferDuration: 0.13,
  swingMaxRange: 58,
  swingMinLength: 4.5,
  swingPumpForce: 22.5,
  swingReelRate: 5.8,
  swingReleaseBoostY: 9.0,
  swingReleaseBoostFwd: 8.0,
  portalRadius: 1.8,
  portalCooldown: 0.35,
  portalMinExitSpeed: 14.5,
  maxSpeedCap: 48,
} as const;

export interface MovementInput {
  forward: number; // -1..1
  right: number; // -1..1
  sprintHeld: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  jumpJustReleased: boolean;
  slideHeld: boolean;
  slideJustPressed: boolean;
}

export interface WaveDefinition {
  wave: number;
  title: string;
  roster: EnemyArchetype[];
  maxConcurrent: number;
  enemyHpScale: number;
  enemyFireRateScale: number;
  isBossWave?: boolean;
}

// 3 Escalating Combat Waves + Wave 4 Final Boss (KAZE-ZERO)
export const WAVE_DEFINITIONS: WaveDefinition[] = [
  {
    wave: 1,
    title: 'VANGUARD RECON',
    roster: ['strider', 'strider', 'viper', 'strider', 'viper'],
    maxConcurrent: 3,
    enemyHpScale: 1.0,
    enemyFireRateScale: 0.88,
  },
  {
    wave: 2,
    title: 'PHALANX BREACH',
    roster: ['aegis', 'strider', 'viper', 'aegis', 'strider', 'viper'],
    maxConcurrent: 4,
    enemyHpScale: 1.1,
    enemyFireRateScale: 1.0,
  },
  {
    wave: 3,
    title: 'SKYLINE SIEGE',
    roster: ['sniper', 'aegis', 'viper', 'strider', 'sniper', 'viper', 'aegis'],
    maxConcurrent: 5,
    enemyHpScale: 1.2,
    enemyFireRateScale: 1.12,
  },
  {
    wave: 4,
    title: 'FINAL BOSS — KAZE-ZERO',
    roster: ['boss'],
    maxConcurrent: 1,
    enemyHpScale: 1.0,
    enemyFireRateScale: 1.0,
    isBossWave: true,
  },
];

export interface TutorialStageSpec {
  id: TutorialStageId;
  title: string;
  instruction: string;
  hintKeys: string;
}

export const TUTORIAL_STAGES: TutorialStageSpec[] = [
  {
    id: 'move',
    title: '01 · MOVEMENT',
    instruction: 'Move across the Launch Deck using WASD to calibrate your stride.',
    hintKeys: 'W A S D',
  },
  {
    id: 'sprint',
    title: '02 · SPRINT & SLIDE',
    instruction: 'Hold Shift while moving forward to Sprint, then press C or Ctrl to Power Slide.',
    hintKeys: 'Shift + W · C / Ctrl Slide',
  },
  {
    id: 'swing',
    title: '03 · WEB-SWING',
    instruction: 'Look up toward an amber Grapple Crane and hold Right-Click or E to swing.',
    hintKeys: 'Hold Right-Click or E · Space Launch',
  },
  {
    id: 'parkour',
    title: '04 · PARKOUR',
    instruction: 'Run & jump alongside an orange Chevron Wall-Run Fin (or hit a Jump-Pad) and Wall-Kick.',
    hintKeys: 'Jump near Chevron Wall · Space Kick',
  },
  {
    id: 'portal',
    title: '05 · PORTAL GUN',
    instruction: 'Fire Blue (Q) and Orange (F) portals onto pale concrete panels, then leap through!',
    hintKeys: 'Q Blue Portal · F Orange Portal',
  },
  {
    id: 'shoot',
    title: '06 · FPV SHOOTING',
    instruction: 'Eliminate 2 Training Drones using your Kinetic Carbine.',
    hintKeys: 'Left-Click or J Shoot · R Reload',
  },
  {
    id: 'combo',
    title: '07 · KINETIC COMBO',
    instruction: 'Destroy the Combo Drone while Airborne, Swinging, Wall-Running, or via Portal!',
    hintKeys: 'Swing / Jump / Portal + Shoot',
  },
];

export function vecLength(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function vecHorizSpeed(v: Vec3): number {
  return Math.hypot(v.x, v.z);
}

export function vecDot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vecNormalize(v: Vec3): Vec3 {
  const len = vecLength(v);
  if (len < 1e-6) return { x: 0, y: 0, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function getForwardHorizontal(yaw: number): Vec3 {
  return { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
}

export function getRightHorizontal(yaw: number): Vec3 {
  return { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
}

export function getLookDirection(yaw: number, pitch: number): Vec3 {
  const cosP = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cosP,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosP,
  };
}

/**
 * Returns the live capsule hitbox bounds for the humanoid player character.
 */
export function getPlayerHumanoidHitbox(player: PlayerState): HumanoidHitbox {
  const height = player.sliding ? PHYSICS.slideHeight : PHYSICS.standHeight;
  return {
    feetY: player.position.y,
    headY: player.position.y + height,
    centerY: player.position.y + height * 0.52,
    radius: PHYSICS.playerRadius,
    height,
  };
}

/**
 * Tests if a 3D sphere (e.g. enemy projectile or boss slash point) hits the humanoid capsule hitbox.
 */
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

/**
 * Selects the best Spider-Man swing anchor inside the forward assist cone.
 */
export function findBestSwingAnchor(
  eyePos: Vec3,
  lookDir: Vec3,
  anchors: SwingAnchor[],
  maxRange: number = PHYSICS.swingMaxRange,
): SwingAnchor | null {
  let best: SwingAnchor | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const dx = a.x - eyePos.x;
    const dy = a.y - eyePos.y;
    const dz = a.z - eyePos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 4.0 || dist > maxRange) continue;
    if (dy < -2.5) continue;

    const nx = dx / dist;
    const ny = dy / dist;
    const nz = dz / dist;
    const align = nx * lookDir.x + ny * lookDir.y + nz * lookDir.z;
    if (align < 0.4) continue;

    const idealDistPenalty = Math.abs(dist - 24) * 0.012;
    const elevationBonus = Math.min(dy / 22, 0.35);
    const score = align * 2.2 + elevationBonus - idealDistPenalty;
    if (score > bestScore) {
      bestScore = score;
      best = a;
    }
  }
  return best;
}

/**
 * Applies pendulum web-swing constraint to position & velocity, preserving tangential momentum
 * and allowing WASD swing pumping.
 */
export function applyWebSwingConstraint(
  position: Vec3,
  velocity: Vec3,
  anchor: Vec3,
  ropeLength: number,
  wishDir: Vec3,
  dt: number,
): { position: Vec3; velocity: Vec3; tension: number } {
  const outPos = { ...position };
  const outVel = { ...velocity };

  outVel.x += wishDir.x * PHYSICS.swingPumpForce * dt;
  outVel.z += wishDir.z * PHYSICS.swingPumpForce * dt;

  const torsoY = outPos.y + 1.1;
  const rx = outPos.x - anchor.x;
  const ry = torsoY - anchor.y;
  const rz = outPos.z - anchor.z;
  const dist = Math.hypot(rx, ry, rz);

  let tension = 0;
  if (dist > ropeLength && dist > 1e-4) {
    const nx = rx / dist;
    const ny = ry / dist;
    const nz = rz / dist;

    const excess = dist - ropeLength;
    outPos.x -= nx * excess;
    outPos.y -= ny * excess;
    outPos.z -= nz * excess;

    const radialVel = outVel.x * nx + outVel.y * ny + outVel.z * nz;
    if (radialVel > 0) {
      outVel.x -= nx * radialVel;
      outVel.y -= ny * radialVel;
      outVel.z -= nz * radialVel;
      tension = Math.min(1, radialVel / 18);
    }

    outVel.x -= nx * 4.0 * dt;
    outVel.y -= ny * 4.0 * dt;
    outVel.z -= nz * 4.0 * dt;
  }

  return { position: outPos, velocity: outVel, tension };
}

/**
 * Computes momentum-preserving portal teleportation from entryPortal -> exitPortal.
 */
export function computePortalTeleport(
  position: Vec3,
  velocity: Vec3,
  yaw: number,
  entry: PortalState,
  exit: PortalState,
  minExitSpeed: number = PHYSICS.portalMinExitSpeed,
): { position: Vec3; velocity: Vec3; yaw: number; flung: boolean } {
  const nIn = vecNormalize(entry.normal);
  const nOut = vecNormalize(exit.normal);

  const speed = vecLength(velocity);
  const targetSpeed = Math.max(speed * 1.1, minExitSpeed);

  const inForward: Vec3 = { x: -nIn.x, y: -nIn.y, z: -nIn.z };
  const outForward: Vec3 = { x: nOut.x, y: nOut.y, z: nOut.z };

  const vFwd = Math.max(0.2, vecDot(velocity, inForward));
  const tangentIn: Vec3 = {
    x: velocity.x - inForward.x * vFwd,
    y: velocity.y - inForward.y * vFwd,
    z: velocity.z - inForward.z * vFwd,
  };

  const refUpIn = Math.abs(nIn.y) > 0.85 ? { x: 0, y: 0, z: -1 } : { x: 0, y: 1, z: 0 };
  const rightIn = vecNormalize({
    x: refUpIn.y * inForward.z - refUpIn.z * inForward.y,
    y: refUpIn.z * inForward.x - refUpIn.x * inForward.z,
    z: refUpIn.x * inForward.y - refUpIn.y * inForward.x,
  });
  const upIn = vecNormalize({
    x: inForward.y * rightIn.z - inForward.z * rightIn.y,
    y: inForward.z * rightIn.x - inForward.x * rightIn.z,
    z: inForward.x * rightIn.y - inForward.y * rightIn.x,
  });

  const refUpOut = Math.abs(nOut.y) > 0.85 ? { x: 0, y: 0, z: -1 } : { x: 0, y: 1, z: 0 };
  const rightOut = vecNormalize({
    x: refUpOut.y * outForward.z - refUpOut.z * outForward.y,
    y: refUpOut.z * outForward.x - refUpOut.x * outForward.z,
    z: refUpOut.x * outForward.y - refUpOut.y * outForward.x,
  });
  const upOut = vecNormalize({
    x: outForward.y * rightOut.z - outForward.z * rightOut.y,
    y: outForward.z * rightOut.x - outForward.x * rightOut.z,
    z: outForward.x * rightOut.y - outForward.y * rightOut.x,
  });

  const localR = vecDot(tangentIn, rightIn);
  const localU = vecDot(tangentIn, upIn);

  let rawOutVel: Vec3 = {
    x: outForward.x * vFwd - rightOut.x * localR + upOut.x * localU,
    y: outForward.y * vFwd - rightOut.y * localR + upOut.y * localU,
    z: outForward.z * vFwd - rightOut.z * localR + upOut.z * localU,
  };

  const outNormalDot = vecDot(rawOutVel, nOut);
  if (outNormalDot < targetSpeed * 0.55) {
    rawOutVel = {
      x: rawOutVel.x + nOut.x * (targetSpeed * 0.55 - outNormalDot),
      y: rawOutVel.y + nOut.y * (targetSpeed * 0.55 - outNormalDot),
      z: rawOutVel.z + nOut.z * (targetSpeed * 0.55 - outNormalDot),
    };
  }

  const outDir = vecNormalize(rawOutVel);
  const finalSpeed = Math.min(PHYSICS.maxSpeedCap, Math.max(vecLength(rawOutVel), targetSpeed));
  const outVel: Vec3 = {
    x: outDir.x * finalSpeed,
    y: outDir.y * finalSpeed,
    z: outDir.z * finalSpeed,
  };

  const exitOffset = Math.abs(nOut.y) > 0.7 ? 1.55 : 1.35;
  const outPos: Vec3 = {
    x: exit.position.x + nOut.x * exitOffset,
    y: exit.position.y + nOut.y * exitOffset - (Math.abs(nOut.y) < 0.5 ? 0.9 : 0),
    z: exit.position.z + nOut.z * exitOffset,
  };

  let newYaw = yaw;
  if (Math.hypot(nOut.x, nOut.z) > 0.35) {
    newYaw = Math.atan2(-nOut.x, -nOut.z);
  }

  return {
    position: outPos,
    velocity: outVel,
    yaw: newYaw,
    flung: finalSpeed >= 18,
  };
}

export function isEnteringPortal(
  torsoPos: Vec3,
  velocity: Vec3,
  portal: PortalState,
  triggerRadius: number = PHYSICS.portalRadius,
): boolean {
  if (!portal.active) return false;
  const dx = torsoPos.x - portal.position.x;
  const dy = torsoPos.y - portal.position.y;
  const dz = torsoPos.z - portal.position.z;

  const normalDist = dx * portal.normal.x + dy * portal.normal.y + dz * portal.normal.z;
  if (normalDist < -0.9 || normalDist > 1.25) return false;

  const tx = dx - normalDist * portal.normal.x;
  const ty = dy - normalDist * portal.normal.y;
  const tz = dz - normalDist * portal.normal.z;
  const planarDist = Math.hypot(tx, ty, tz);
  if (planarDist > triggerRadius) return false;

  const velIntoPortal = -(
    velocity.x * portal.normal.x +
    velocity.y * portal.normal.y +
    velocity.z * portal.normal.z
  );
  return velIntoPortal > 0.3 || Math.abs(normalDist) < 0.65;
}

/**
 * Separated Horizontal + Vertical + Ground-Support Probe collision solver.
 * Guarantees the humanoid character NEVER sticks to floors, snags on bridge seams,
 * or flickers between grounded/ungrounded states!
 */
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
  const pos = { ...position };
  const vel = { ...velocity };
  const r = PHYSICS.playerRadius;
  const stepHeight = 0.56;
  let grounded = false;
  let wallNormal: Vec3 | null = null;

  // PASS 1: Horizontal wall collision (ignores floor tops within stepHeight of feet so seams never snag!)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < solids.length; i++) {
      const b = solids[i];
      if (pos.x + r <= b.minX || pos.x - r >= b.maxX) continue;
      if (pos.z + r <= b.minZ || pos.z - r >= b.maxZ) continue;
      if (pos.y + height <= b.minY + 0.05 || pos.y >= b.maxY - 0.01) continue;

      // If the top of this solid is within step-up range of our feet and we're not rising fast, let vertical pass step onto it
      const heightAboveFeet = b.maxY - pos.y;
      if (heightAboveFeet <= stepHeight && vel.y <= 3.5) {
        continue;
      }

      const ox1 = pos.x + r - b.minX;
      const ox2 = b.maxX - (pos.x - r);
      const oz1 = pos.z + r - b.minZ;
      const oz2 = b.maxZ - (pos.z - r);
      const pushX = ox1 < ox2 ? -ox1 : ox2;
      const pushZ = oz1 < oz2 ? -oz1 : oz2;

      if (Math.abs(pushX) <= Math.abs(pushZ)) {
        pos.x += pushX;
        const nx = Math.sign(pushX);
        if (vel.x * nx < 0) vel.x = 0;
        if (b.wallRunnable && b.maxY - b.minY >= 3.0) {
          wallNormal = { x: nx, y: 0, z: 0 };
        }
      } else {
        pos.z += pushZ;
        const nz = Math.sign(pushZ);
        if (vel.z * nz < 0) vel.z = 0;
        if (b.wallRunnable && b.maxY - b.minY >= 3.0) {
          wallNormal = { x: 0, y: 0, z: nz };
        }
      }
    }
  }

  // PASS 2: Vertical floor landing, step-up & ceiling resolution
  let bestFloorY = -Infinity;
  for (let i = 0; i < solids.length; i++) {
    const b = solids[i];
    // Slightly inset footprint (r - 0.03) so touching a wall doesn't falsely count as standing on top of it
    const footR = r - 0.03;
    if (pos.x + footR <= b.minX || pos.x - footR >= b.maxX) continue;
    if (pos.z + footR <= b.minZ || pos.z - footR >= b.maxZ) continue;

    // Ceiling bump when ascending
    if (vel.y > 0 && pos.y + height > b.minY && pos.y < b.minY) {
      pos.y = b.minY - height;
      vel.y = 0;
      continue;
    }

    // Floor landing & smooth step-up when descending or walking across seams
    if (vel.y <= 1.2) {
      const distToTop = b.maxY - pos.y;
      // Solid top is at/above feet within stepHeight, OR slightly below feet within ground-snap probe (0.14m)
      if (distToTop <= stepHeight && distToTop >= -0.14) {
        if (b.maxY > bestFloorY) {
          bestFloorY = b.maxY;
        }
      }
    }
  }

  if (bestFloorY > -Infinity) {
    pos.y = bestFloorY;
    if (vel.y < 0) vel.y = 0;
    grounded = true;
  }

  // PASS 3: Dedicated airborne wall-run proximity probe
  if (!grounded && !wallNormal) {
    const probeR = r + 0.36;
    const torsoY = pos.y + 0.9;
    for (let i = 0; i < solids.length; i++) {
      const b = solids[i];
      if (!b.wallRunnable || b.maxY - b.minY < 3.0) continue;
      if (torsoY < b.minY + 0.3 || torsoY > b.maxY - 0.2) continue;

      if (pos.z + r > b.minZ && pos.z - r < b.maxZ) {
        if (Math.abs(pos.x - b.minX) <= probeR && pos.x < b.minX) {
          wallNormal = { x: -1, y: 0, z: 0 };
          break;
        }
        if (Math.abs(pos.x - b.maxX) <= probeR && pos.x > b.maxX) {
          wallNormal = { x: 1, y: 0, z: 0 };
          break;
        }
      }
      if (pos.x + r > b.minX && pos.x - r < b.maxX) {
        if (Math.abs(pos.z - b.minZ) <= probeR && pos.z < b.minZ) {
          wallNormal = { x: 0, y: 0, z: -1 };
          break;
        }
        if (Math.abs(pos.z - b.maxZ) <= probeR && pos.z > b.maxZ) {
          wallNormal = { x: 0, y: 0, z: 1 };
          break;
        }
      }
    }
  }

  return { position: pos, velocity: vel, grounded, wallNormal };
}

/**
 * Advances humanoid parkour + web-swing kinematics for a single fixed simulation step.
 */
export function stepPlayerMovement(
  player: PlayerState,
  input: MovementInput,
  solids: AabbSolid[],
  dt: number,
): { jumped: boolean; wallKicked: boolean; landed: boolean; slideStarted: boolean } {
  // Record previous position for smooth 120fps render interpolation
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

  if (input.jumpPressed) {
    player.jumpBufferTimer = PHYSICS.jumpBufferDuration;
  }

  const fwd = getForwardHorizontal(player.yaw);
  const right = getRightHorizontal(player.yaw);
  const rawWish = {
    x: fwd.x * input.forward + right.x * input.right,
    y: 0,
    z: fwd.z * input.forward + right.z * input.right,
  };
  const wishDir = vecNormalize(rawWish);
  const hasMoveInput = Math.abs(input.forward) > 0.05 || Math.abs(input.right) > 0.05;

  // Sprint state
  player.sprinting = player.grounded && !player.sliding && input.sprintHeld && input.forward > 0.1;

  // Kinetic slide state (C / Ctrl while moving fast)
  const horizSpeed = vecHorizSpeed(player.velocity);
  if (player.grounded && input.slideHeld && !player.swinging) {
    if (!player.sliding && horizSpeed >= 6.5) {
      player.sliding = true;
      player.sprinting = false;
      player.slideTimer = 0.9;
      slideStarted = true;
      const dir =
        horizSpeed > 1
          ? vecNormalize({ x: player.velocity.x, y: 0, z: player.velocity.z })
          : fwd;
      const boostSpeed = Math.max(horizSpeed + 3.6, PHYSICS.slideBoost);
      player.velocity.x = dir.x * boostSpeed;
      player.velocity.z = dir.z * boostSpeed;
    } else if (player.sliding) {
      player.slideTimer = Math.max(0, player.slideTimer - dt);
      if (horizSpeed < 4.2 || player.slideTimer <= 0) {
        player.sliding = false;
      }
    }
  } else {
    player.sliding = false;
  }

  // Smooth exponential eye height transition
  const targetEye = player.sliding ? PHYSICS.slideEye : PHYSICS.standEye;
  player.eyeHeight += (targetEye - player.eyeHeight) * (1 - Math.exp(-18 * dt));

  // Web-swing launch if player hits Jump while swinging
  if (player.swinging && player.jumpBufferTimer > 0) {
    player.swinging = false;
    player.swingAnchor = null;
    player.jumpBufferTimer = 0;
    const look = getLookDirection(player.yaw, Math.max(0.2, player.pitch));
    player.velocity.x += look.x * PHYSICS.swingReleaseBoostFwd;
    player.velocity.y = Math.max(player.velocity.y + PHYSICS.swingReleaseBoostY, 13.8);
    player.velocity.z += look.z * PHYSICS.swingReleaseBoostFwd;
    player.airJumpsLeft = 1;
    jumped = true;
  }

  // Wall-kick, ground/coyote jump, or double jump
  if (player.jumpBufferTimer > 0 && !player.swinging) {
    if (player.wallRunning || player.wallCoyoteTimer > 0) {
      player.velocity.x = player.wallNormal.x * PHYSICS.wallKickOut + fwd.x * 8.0;
      player.velocity.z = player.wallNormal.z * PHYSICS.wallKickOut + fwd.z * 8.0;
      player.velocity.y = PHYSICS.wallKickUp;
      player.wallRunning = false;
      player.wallCoyoteTimer = 0;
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
      player.velocity.y = PHYSICS.jumpSpeed;
      // Lift 0.05m immediately so vertical ground-snap doesn't re-catch takeoff frame
      player.position.y += 0.05;
      if (wasSliding) {
        const dir = vecNormalize({ x: player.velocity.x, y: 0, z: player.velocity.z });
        player.velocity.x += dir.x * PHYSICS.slideHopBoost;
        player.velocity.z += dir.z * PHYSICS.slideHopBoost;
      }
      jumped = true;
    } else if (player.airJumpsLeft > 0) {
      player.airJumpsLeft -= 1;
      player.jumpBufferTimer = 0;
      player.velocity.y = Math.max(player.velocity.y * 0.25, 0) + PHYSICS.doubleJumpSpeed;
      if (hasMoveInput) {
        player.velocity.x += wishDir.x * 4.8;
        player.velocity.z += wishDir.z * 4.8;
      }
      jumped = true;
    }
  }

  // Variable jump cut
  if (input.jumpJustReleased && player.velocity.y > 4.5 && !player.swinging) {
    player.velocity.y *= 0.54;
  }

  // Horizontal acceleration & friction
  if (player.grounded && !player.swinging) {
    if (!player.sliding) {
      const targetSpeed = player.sprinting ? PHYSICS.sprintSpeed : PHYSICS.walkSpeed;
      const targetVx = wishDir.x * targetSpeed;
      const targetVz = wishDir.z * targetSpeed;
      const response = hasMoveInput ? 14 : PHYSICS.groundFriction;
      const blend = 1 - Math.exp(-response * dt);
      player.velocity.x += (targetVx - player.velocity.x) * blend;
      player.velocity.z += (targetVz - player.velocity.z) * blend;
      if (!hasMoveInput && vecHorizSpeed(player.velocity) < 0.08) {
        player.velocity.x = 0;
        player.velocity.z = 0;
      }
    } else {
      const drop = Math.exp(-PHYSICS.slideFriction * dt);
      player.velocity.x *= drop;
      player.velocity.z *= drop;
      if (hasMoveInput) {
        player.velocity.x += wishDir.x * 8.5 * dt;
        player.velocity.z += wishDir.z * 8.5 * dt;
      }
    }
  } else if (player.wallRunning && !player.swinging) {
    const tangent: Vec3 = {
      x: fwd.x - player.wallNormal.x * vecDot(fwd, player.wallNormal),
      y: 0,
      z: fwd.z - player.wallNormal.z * vecDot(fwd, player.wallNormal),
    };
    const tDir = vecNormalize(tangent);
    const speed = Math.max(PHYSICS.wallRunSpeed, vecHorizSpeed(player.velocity));
    player.velocity.x = tDir.x * speed;
    player.velocity.z = tDir.z * speed;
    if (player.velocity.y < -1.2) {
      player.velocity.y *= 0.78;
    }
  } else if (!player.swinging) {
    const currentInWish = player.velocity.x * wishDir.x + player.velocity.z * wishDir.z;
    const addSpeed = Math.max(0, PHYSICS.airMaxSpeed - currentInWish);
    const accel = Math.min(addSpeed, PHYSICS.airAccel * dt);
    player.velocity.x += wishDir.x * accel;
    player.velocity.z += wishDir.z * accel;

    // Air dive when holding Slide (C/Ctrl) mid-air for portal flinging
    if (input.slideHeld && player.velocity.y > -28) {
      player.velocity.y -= 24 * dt;
    }
  }

  // Gravity (only when airborne)
  if (!player.grounded) {
    const g = player.wallRunning ? PHYSICS.wallRunGravity : PHYSICS.gravity;
    player.velocity.y -= g * dt;
  }

  // Integrate position
  player.position.x += player.velocity.x * dt;
  player.position.y += player.velocity.y * dt;
  player.position.z += player.velocity.z * dt;

  // Apply Spider-Man pendulum web-swing constraint
  if (player.swinging && player.swingAnchor) {
    if (input.forward > 0.2 && player.swingLength > PHYSICS.swingMinLength + 3) {
      player.swingLength = Math.max(
        PHYSICS.swingMinLength,
        player.swingLength - PHYSICS.swingReelRate * dt,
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

  // Clamp max total speed
  const totalSpeed = vecLength(player.velocity);
  if (totalSpeed > PHYSICS.maxSpeedCap) {
    const s = PHYSICS.maxSpeedCap / totalSpeed;
    player.velocity.x *= s;
    player.velocity.y *= s;
    player.velocity.z *= s;
  }

  // Resolve separated Horizontal + Vertical + Ground-Probe collisions
  const activeHeight = player.sliding ? PHYSICS.slideHeight : PHYSICS.standHeight;
  const col = resolvePlayerCollisions(player.position, player.velocity, activeHeight, solids);
  player.position = col.position;
  player.velocity = col.velocity;
  player.grounded = col.grounded;

  // Distance-synced stride phase for realistic humanoid legs & walk bob (zero foot skating!)
  if (player.grounded && !player.sliding) {
    player.stridePhase += vecHorizSpeed(player.velocity) * dt * 0.95;
  }

  if (player.grounded) {
    player.coyoteTimer = PHYSICS.coyoteDuration;
    player.airJumpsLeft = 1;
    player.wallRunning = false;
    player.wallSide = 0;
    player.lastSafePos = { ...player.position };
  } else if (
    col.wallNormal &&
    !player.swinging &&
    vecHorizSpeed(player.velocity) >= 6.0 &&
    input.forward > 0
  ) {
    player.wallRunning = true;
    player.wallNormal = col.wallNormal;
    player.wallCoyoteTimer = 0.18;
    player.airJumpsLeft = 1;
    const rightDot = right.x * col.wallNormal.x + right.z * col.wallNormal.z;
    player.wallSide = rightDot < 0 ? 1 : -1;
  } else {
    player.wallRunning = false;
    player.wallSide = 0;
  }

  // Silky Dutch camera roll
  let targetRoll = 0;
  if (player.wallRunning) {
    targetRoll = player.wallSide * 0.22;
  } else if (player.swinging) {
    targetRoll = -input.right * 0.14;
  } else if (player.sliding) {
    targetRoll = -0.09;
  } else {
    targetRoll = -input.right * 0.028;
  }
  player.roll += (targetRoll - player.roll) * (1 - Math.exp(-13 * dt));

  return {
    jumped,
    wallKicked,
    landed: !wasGrounded && player.grounded,
    slideStarted,
  };
}

export function getMovementMode(player: PlayerState): MovementMode {
  if (player.swinging) return 'SWING';
  if (player.wallRunning) return 'WALLRUN';
  if (player.sliding) return 'SLIDE';
  if (player.sprinting) return 'SPRINT';
  if (player.grounded) return 'GROUND';
  return 'AIR';
}

export function computeStyleBonus(player: PlayerState): {
  multiplier: number;
  damageScale: number;
  label: string;
  accent: 'cyan' | 'orange' | 'amber' | 'white';
} {
  const speed = vecLength(player.velocity);
  if (player.postPortalTimer > 0 && player.swinging) {
    return { multiplier: 3.0, damageScale: 1.5, label: 'PORTAL SWING', accent: 'cyan' };
  }
  if (player.postPortalTimer > 0) {
    return { multiplier: 2.5, damageScale: 1.4, label: 'PORTAL FLING', accent: 'orange' };
  }
  if (player.swinging) {
    return { multiplier: 2.0, damageScale: 1.35, label: 'WEB-SWING', accent: 'amber' };
  }
  if (player.wallRunning) {
    return { multiplier: 1.8, damageScale: 1.25, label: 'WALLRUN', accent: 'cyan' };
  }
  if (player.sliding && speed > 14) {
    return { multiplier: 1.5, damageScale: 1.2, label: 'POWER SLIDE', accent: 'amber' };
  }
  if (!player.grounded && speed > 10) {
    return { multiplier: 1.4, damageScale: 1.15, label: 'AIRBORNE', accent: 'white' };
  }
  return { multiplier: 1.0, damageScale: 1.0, label: '', accent: 'white' };
}

export function calculateKillScore(basePoints: number, multiplier: number, speed: number): number {
  const speedBonus = Math.min(120, Math.floor(speed * 3));
  return Math.round((basePoints + speedBonus) * multiplier);
}
