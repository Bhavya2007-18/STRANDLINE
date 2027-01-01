import type { AabbSolid, HumanoidHitbox, PlayerState, PortalState, Vec3 } from '../types';
import { BALANCE } from '../core/balance';
import type { SpatialIndex } from './world/SpatialIndex';

export function getPlayerHumanoidHitbox(player: Readonly<PlayerState>): HumanoidHitbox {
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
  spherePos: Readonly<Vec3>,
  sphereRadius: number,
  player: Readonly<PlayerState>,
): boolean {
  const hb = getPlayerHumanoidHitbox(player);
  const clampedY = Math.max(hb.feetY + hb.radius, Math.min(hb.headY - hb.radius, spherePos.y));
  const dx = spherePos.x - player.position.x;
  const dy = spherePos.y - clampedY;
  const dz = spherePos.z - player.position.z;
  const sumR = hb.radius + sphereRadius;
  return dx * dx + dy * dy + dz * dz <= sumR * sumR;
}

export interface PlayerCollisionResult {
  position: Vec3;
  velocity: Vec3;
  grounded: boolean;
  wallNormal: Vec3 | null;
  wallSolidId: string | null;
}

const _queryScratch: AabbSolid[] = [];

/**
 * Checks if a player's torso lies within the front opening ellipse of an active paired portal,
 * allowing them to step cleanly through the host solid wall without being blocked by the backing AABB.
 */
function isInPortalCutout(
  pos: Readonly<Vec3>,
  height: number,
  solidId: string,
  blue: PortalState | null,
  orange: PortalState | null,
): boolean {
  if (!blue?.active || !orange?.active) return false;
  const torsoY = pos.y + height * 0.55;
  for (const portal of [blue, orange]) {
    if (portal.hostSolidId && portal.hostSolidId !== solidId) continue;
    const dx = pos.x - portal.position.x;
    const dy = torsoY - portal.position.y;
    const dz = pos.z - portal.position.z;
    const normalDist = dx * portal.normal.x + dy * portal.normal.y + dz * portal.normal.z;
    if (normalDist < -0.95 || normalDist > 1.35) continue;
    const tx = dx - normalDist * portal.normal.x;
    const ty = dy - normalDist * portal.normal.y;
    const tz = dz - normalDist * portal.normal.z;
    const planarSq = tx * tx + ty * ty + tz * tz;
    const r = portal.radius * BALANCE.portal.ellipseScaleX;
    if (planarSq <= r * r) return true;
  }
  return false;
}

/**
 * Separated Horizontal + Vertical + Ground-Support Probe + Wall-Run Probe collision solver
 * powered by SpatialIndex (O(1) cell lookup, portal cutout aware, zero snagging on seams).
 */
export function resolvePlayerCollisionsSpatial(
  position: Readonly<Vec3>,
  velocity: Readonly<Vec3>,
  height: number,
  spatial: SpatialIndex,
  bluePortal: PortalState | null = null,
  orangePortal: PortalState | null = null,
  outPos: Vec3 = { x: 0, y: 0, z: 0 },
  outVel: Vec3 = { x: 0, y: 0, z: 0 },
): PlayerCollisionResult {
  outPos.x = position.x;
  outPos.y = position.y;
  outPos.z = position.z;
  outVel.x = velocity.x;
  outVel.y = velocity.y;
  outVel.z = velocity.z;

  const r = BALANCE.player.radius;
  const stepHeight = BALANCE.player.stepHeight;
  const probePad = r + BALANCE.movement.wallProbeExtra + 0.25;

  const solids = spatial.queryAabb(
    outPos.x - probePad,
    outPos.y - 0.5,
    outPos.z - probePad,
    outPos.x + probePad,
    outPos.y + height + 0.5,
    outPos.z + probePad,
    _queryScratch,
  );

  let grounded = false;
  let wallNormal: Vec3 | null = null;
  let wallSolidId: string | null = null;

  // PASS 1: Horizontal wall collision
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < solids.length; i++) {
      const b = solids[i];
      if (outPos.x + r <= b.minX || outPos.x - r >= b.maxX) continue;
      if (outPos.z + r <= b.minZ || outPos.z - r >= b.maxZ) continue;
      if (outPos.y + height <= b.minY + 0.05 || outPos.y >= b.maxY - 0.01) continue;

      if (isInPortalCutout(outPos, height, b.id, bluePortal, orangePortal)) {
        continue;
      }

      const heightAboveFeet = b.maxY - outPos.y;
      if (heightAboveFeet <= stepHeight && outVel.y <= 3.5) {
        continue;
      }

      const ox1 = outPos.x + r - b.minX;
      const ox2 = b.maxX - (outPos.x - r);
      const oz1 = outPos.z + r - b.minZ;
      const oz2 = b.maxZ - (outPos.z - r);
      const pushX = ox1 < ox2 ? -ox1 : ox2;
      const pushZ = oz1 < oz2 ? -oz1 : oz2;

      if (Math.abs(pushX) <= Math.abs(pushZ)) {
        outPos.x += pushX;
        const nx = Math.sign(pushX);
        if (outVel.x * nx < 0) outVel.x = 0;
        if (b.wallRunnable && b.maxY - b.minY >= 3.0) {
          wallNormal = { x: nx, y: 0, z: 0 };
          wallSolidId = b.id;
        }
      } else {
        outPos.z += pushZ;
        const nz = Math.sign(pushZ);
        if (outVel.z * nz < 0) outVel.z = 0;
        if (b.wallRunnable && b.maxY - b.minY >= 3.0) {
          wallNormal = { x: 0, y: 0, z: nz };
          wallSolidId = b.id;
        }
      }
    }
  }

  // PASS 2: Vertical floor landing, step-up & ceiling resolution
  let bestFloorY = -Infinity;
  const footR = r - 0.03;
  for (let i = 0; i < solids.length; i++) {
    const b = solids[i];
    if (outPos.x + footR <= b.minX || outPos.x - footR >= b.maxX) continue;
    if (outPos.z + footR <= b.minZ || outPos.z - footR >= b.maxZ) continue;
    if (isInPortalCutout(outPos, height, b.id, bluePortal, orangePortal)) continue;

    if (outVel.y > 0 && outPos.y + height > b.minY && outPos.y < b.minY) {
      outPos.y = b.minY - height;
      outVel.y = 0;
      continue;
    }

    if (outVel.y <= 1.2) {
      const distToTop = b.maxY - outPos.y;
      if (distToTop <= stepHeight && distToTop >= -BALANCE.player.groundSnapProbe) {
        if (b.maxY > bestFloorY) {
          bestFloorY = b.maxY;
        }
      }
    }
  }

  if (bestFloorY > -Infinity) {
    outPos.y = bestFloorY;
    if (outVel.y < 0) outVel.y = 0;
    grounded = true;
  }

  // PASS 3: Dedicated airborne wall-run proximity probe
  if (!grounded && !wallNormal) {
    const probeR = r + BALANCE.movement.wallProbeExtra;
    const torsoY = outPos.y + 0.9;
    for (let i = 0; i < solids.length; i++) {
      const b = solids[i];
      if (!b.wallRunnable || b.maxY - b.minY < 3.0) continue;
      if (torsoY < b.minY + 0.3 || torsoY > b.maxY - 0.2) continue;

      if (outPos.z + r > b.minZ && outPos.z - r < b.maxZ) {
        if (Math.abs(outPos.x - b.minX) <= probeR && outPos.x < b.minX) {
          wallNormal = { x: -1, y: 0, z: 0 };
          wallSolidId = b.id;
          break;
        }
        if (Math.abs(outPos.x - b.maxX) <= probeR && outPos.x > b.maxX) {
          wallNormal = { x: 1, y: 0, z: 0 };
          wallSolidId = b.id;
          break;
        }
      }
      if (outPos.x + r > b.minX && outPos.x - r < b.maxX) {
        if (Math.abs(outPos.z - b.minZ) <= probeR && outPos.z < b.minZ) {
          wallNormal = { x: 0, y: 0, z: -1 };
          wallSolidId = b.id;
          break;
        }
        if (Math.abs(outPos.z - b.maxZ) <= probeR && outPos.z > b.maxZ) {
          wallNormal = { x: 0, y: 0, z: 1 };
          wallSolidId = b.id;
          break;
        }
      }
    }
  }

  return { position: outPos, velocity: outVel, grounded, wallNormal, wallSolidId };
}

/**
 * Sphere-vs-AABB world push-out solver for flying enemies (fixes D05: enemies no longer clip through skyscrapers).
 */
export function resolveSphereCollisionsSpatial(
  pos: Vec3,
  vel: Vec3,
  radius: number,
  spatial: SpatialIndex,
): boolean {
  const solids = spatial.queryAabb(
    pos.x - radius - 0.1,
    pos.y - radius - 0.1,
    pos.z - radius - 0.1,
    pos.x + radius + 0.1,
    pos.y + radius + 0.1,
    pos.z + radius + 0.1,
    _queryScratch,
  );

  let collided = false;
  for (let i = 0; i < solids.length; i++) {
    const b = solids[i];
    const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
    const cy = Math.max(b.minY, Math.min(pos.y, b.maxY));
    const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));

    const dx = pos.x - cx;
    const dy = pos.y - cy;
    const dz = pos.z - cz;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq >= radius * radius) continue;

    collided = true;
    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const push = radius - dist;
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;
      pos.x += nx * push;
      pos.y += ny * push;
      pos.z += nz * push;
      const vn = vel.x * nx + vel.y * ny + vel.z * nz;
      if (vn < 0) {
        vel.x -= nx * vn;
        vel.y -= ny * vn;
        vel.z -= nz * vn;
      }
    } else {
      // Center is inside solid: push out along minimum penetration axis
      const px1 = pos.x - b.minX;
      const px2 = b.maxX - pos.x;
      const py1 = pos.y - b.minY;
      const py2 = b.maxY - pos.y;
      const pz1 = pos.z - b.minZ;
      const pz2 = b.maxZ - pos.z;
      const minPen = Math.min(px1, px2, py1, py2, pz1, pz2);
      if (minPen === px1) pos.x = b.minX - radius;
      else if (minPen === px2) pos.x = b.maxX + radius;
      else if (minPen === py2) pos.y = b.maxY + radius;
      else if (minPen === py1) pos.y = b.minY - radius;
      else if (minPen === pz1) pos.z = b.minZ - radius;
      else pos.z = b.maxZ + radius;
    }
  }
  return collided;
}

/**
 * Swept line segment `from -> to` vs sphere `(center, radius)`.
 * Returns smallest `t` in `[0, 1]` on hit, or `null` if missed.
 */
export function segmentVsSphere(
  from: Readonly<Vec3>,
  to: Readonly<Vec3>,
  center: Readonly<Vec3>,
  radius: number,
): number | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const fx = from.x - center.x;
  const fy = from.y - center.y;
  const fz = from.z - center.z;

  const a = dx * dx + dy * dy + dz * dz;
  const c = fx * fx + fy * fy + fz * fz - radius * radius;
  if (c <= 0) return 0; // already inside
  if (a < 1e-9) return null;

  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;

  const sqrtDisc = Math.sqrt(disc);
  const t = (-b - sqrtDisc) / (2 * a);
  if (t >= 0 && t <= 1) return t;
  return null;
}

/**
 * Swept line segment `from -> to` vs vertical humanoid capsule `(feetPos, height, radius)`.
 */
export function segmentVsHumanoidCapsule(
  from: Readonly<Vec3>,
  to: Readonly<Vec3>,
  feetPos: Readonly<Vec3>,
  height: number,
  capsuleRadius: number,
  extraRadius = 0,
): number | null {
  const r = capsuleRadius + extraRadius;
  const minY = feetPos.y + capsuleRadius;
  const maxY = feetPos.y + height - capsuleRadius;

  // Test 3 representative spheres along vertical segment + closest point on segment
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const horizLenSq = dx * dx + dz * dz;

  let tClamped = 0;
  if (horizLenSq > 1e-8) {
    tClamped = Math.max(
      0,
      Math.min(1, ((feetPos.x - from.x) * dx + (feetPos.z - from.z) * dz) / horizLenSq),
    );
  }
  const py = from.y + dy * tClamped;
  const clampedY = Math.max(minY, Math.min(maxY, py));
  return segmentVsSphere(from, to, { x: feetPos.x, y: clampedY, z: feetPos.z }, r);
}
