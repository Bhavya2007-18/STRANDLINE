import type { AabbSolid, PortalState, Vec3 } from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import type { PortalRejectReason } from '../../core/events';
import {
  clamp,
  vecCross,
  vecDot,
  vecLength,
  vecNormalize,
} from '../../core/math';
import type { SpatialIndex } from '../world/SpatialIndex';
import type { WorldDefinition } from '../world/WorldDefinition';

export interface PortalBasis {
  right: Vec3;
  up: Vec3;
  normal: Vec3;
  position: Vec3;
}

export interface PortalBoltState {
  active: boolean;
  color: 'blue' | 'orange';
  start: Vec3;
  target: Vec3;
  normal: Vec3;
  hostSolidId: string | null;
  progress: number;
  byPlayer: boolean;
}

export interface PortalTeleportResult {
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  speedIn: number;
  speedOut: number;
  flung: boolean;
}

/**
 * Builds an orthonormal right-handed rigid frame [right, up, normal | position] for a portal.
 * Scale-free and consistent across player, projectile, grapple virtual anchor, and portal camera.
 */
export function buildPortalBasis(portal: Readonly<PortalState>): PortalBasis {
  const normal = vecNormalize(portal.normal);
  const refUp: Vec3 = Math.abs(normal.y) > 0.88 ? { x: 0, y: 0, z: -1 } : { x: 0, y: 1, z: 0 };
  const right = vecNormalize(vecCross({ x: 0, y: 0, z: 0 }, refUp, normal));
  const up = vecNormalize(vecCross({ x: 0, y: 0, z: 0 }, normal, right));
  return {
    right,
    up,
    normal,
    position: { ...portal.position },
  };
}

/**
 * Transforms a world point through `T = M_D · R_y(π) · M_S⁻¹`.
 * Entering front (+n_S) maps to exiting front (+n_D) with local right negated and local up preserved.
 */
export function transformPointThroughPortals(
  point: Readonly<Vec3>,
  entry: Readonly<PortalState>,
  exit: Readonly<PortalState>,
): Vec3 {
  const s = buildPortalBasis(entry);
  const d = buildPortalBasis(exit);
  const rx = point.x - s.position.x;
  const ry = point.y - s.position.y;
  const rz = point.z - s.position.z;

  const localX = rx * s.right.x + ry * s.right.y + rz * s.right.z;
  const localY = rx * s.up.x + ry * s.up.y + rz * s.up.z;
  const localZ = rx * s.normal.x + ry * s.normal.y + rz * s.normal.z;

  // R_y(pi): (x, y, z) -> (-x, y, -z)
  const outX = -localX;
  const outY = localY;
  const outZ = -localZ;

  return {
    x: d.position.x + d.right.x * outX + d.up.x * outY + d.normal.x * outZ,
    y: d.position.y + d.right.y * outX + d.up.y * outY + d.normal.y * outZ,
    z: d.position.z + d.right.z * outX + d.up.z * outY + d.normal.z * outZ,
  };
}

/**
 * Transforms a world direction/velocity vector through `R_D · R_y(π) · R_S⁻¹`.
 * Pure rigid rotation (preserves exact vector magnitude).
 */
export function transformVectorThroughPortals(
  vec: Readonly<Vec3>,
  entry: Readonly<PortalState>,
  exit: Readonly<PortalState>,
): Vec3 {
  const s = buildPortalBasis(entry);
  const d = buildPortalBasis(exit);

  const localX = vec.x * s.right.x + vec.y * s.right.y + vec.z * s.right.z;
  const localY = vec.x * s.up.x + vec.y * s.up.y + vec.z * s.up.z;
  const localZ = vec.x * s.normal.x + vec.y * s.normal.y + vec.z * s.normal.z;

  const outX = -localX;
  const outY = localY;
  const outZ = -localZ;

  return {
    x: d.right.x * outX + d.up.x * outY + d.normal.x * outZ,
    y: d.right.y * outX + d.up.y * outY + d.normal.y * outZ,
    z: d.right.z * outX + d.up.z * outY + d.normal.z * outZ,
  };
}

/**
 * Pure validation helper: ensures a proposed portal placement doesn't overlap the opposite portal.
 */
export function validatePortalSeparation(
  targetPos: Readonly<Vec3>,
  otherPortal: Readonly<PortalState>,
  minSeparation: number = BALANCE.portal.minSeparation,
): boolean {
  if (!otherPortal.active) return true;
  const dx = targetPos.x - otherPortal.position.x;
  const dy = targetPos.y - otherPortal.position.y;
  const dz = targetPos.z - otherPortal.position.z;
  return dx * dx + dy * dy + dz * dz >= minSeparation * minSeparation;
}

/**
 * Checks whether a portal ellipse fits on the hit face of an AABB solid, nudging up to maxNudge (0.5m)
 * along the face tangent axes if near an edge.
 */
export function fitPortalOnSolidFace(
  hitPoint: Readonly<Vec3>,
  normal: Readonly<Vec3>,
  solid: Readonly<AabbSolid>,
  radius: number = BALANCE.portal.radius,
  maxNudge: number = BALANCE.portal.maxNudge,
): { fits: boolean; position: Vec3 } {
  const halfW = radius * BALANCE.portal.ellipseScaleX * 0.75;
  const halfH = radius * BALANCE.portal.ellipseScaleY * 0.75;
  const out: Vec3 = {
    x: hitPoint.x + normal.x * 0.08,
    y: hitPoint.y + normal.y * 0.08,
    z: hitPoint.z + normal.z * 0.08,
  };

  const clampAxis = (val: number, min: number, max: number, halfSpan: number): { ok: boolean; val: number } => {
    const faceSpan = max - min;
    if (faceSpan < halfSpan * 1.65) return { ok: false, val };
    const lo = min + halfSpan;
    const hi = max - halfSpan;
    const clamped = lo <= hi ? clamp(val, lo, hi) : (min + max) * 0.5;
    if (Math.abs(clamped - val) > maxNudge + 0.05) {
      return { ok: false, val };
    }
    return { ok: true, val: clamped };
  };

  if (Math.abs(normal.x) > 0.7) {
    const cz = clampAxis(out.z, solid.minZ, solid.maxZ, halfW);
    const cy = clampAxis(out.y, solid.minY, solid.maxY, halfH);
    if (!cz.ok || !cy.ok) return { fits: false, position: out };
    out.z = cz.val;
    out.y = cy.val;
  } else if (Math.abs(normal.z) > 0.7) {
    const cx = clampAxis(out.x, solid.minX, solid.maxX, halfW);
    const cy = clampAxis(out.y, solid.minY, solid.maxY, halfH);
    if (!cx.ok || !cy.ok) return { fits: false, position: out };
    out.x = cx.val;
    out.y = cy.val;
  } else {
    // Floor / ceiling face
    const cx = clampAxis(out.x, solid.minX, solid.maxX, halfW);
    const cz = clampAxis(out.z, solid.minZ, solid.maxZ, halfW);
    if (!cx.ok || !cz.ok) return { fits: false, position: out };
    out.x = cx.val;
    out.z = cz.val;
  }

  return { fits: true, position: out };
}

/**
 * Tests if a 3D point lies inside the portal's elliptical aperture projected onto its plane.
 */
export function isPointInsidePortalEllipse(
  point: Readonly<Vec3>,
  portal: Readonly<PortalState>,
  scale = 1.0,
): boolean {
  const b = buildPortalBasis(portal);
  const dx = point.x - b.position.x;
  const dy = point.y - b.position.y;
  const dz = point.z - b.position.z;
  const rx = (dx * b.right.x + dy * b.right.y + dz * b.right.z) / (portal.radius * BALANCE.portal.ellipseScaleX * scale);
  const ry = (dx * b.up.x + dy * b.up.y + dz * b.up.z) / (portal.radius * BALANCE.portal.ellipseScaleY * scale);
  return rx * rx + ry * ry <= 1.0;
}

/**
 * Tests whether a 3D line segment `a -> b` passes through a portal's elliptical aperture.
 * Used both for swept entity/projectile crossings and threaded grapple rope validation.
 */
export function segmentIntersectsPortalEllipse(
  a: Readonly<Vec3>,
  b: Readonly<Vec3>,
  portal: Readonly<PortalState>,
  ellipseScale = 1.05,
): { hit: boolean; t: number; point: Vec3; fromFront: boolean } {
  if (!portal.active) {
    return { hit: false, t: 0, point: { ...a }, fromFront: false };
  }
  const n = portal.normal;
  const da = (a.x - portal.position.x) * n.x + (a.y - portal.position.y) * n.y + (a.z - portal.position.z) * n.z;
  const db = (b.x - portal.position.x) * n.x + (b.y - portal.position.y) * n.y + (b.z - portal.position.z) * n.z;

  const denom = da - db;
  if (Math.abs(denom) < 1e-6) {
    // Segment parallel to plane: allow crossing if right on the aperture moving into it
    if (Math.abs(da) <= 0.45 && isPointInsidePortalEllipse(b, portal, ellipseScale)) {
      return { hit: true, t: 1, point: { ...b }, fromFront: da >= -0.2 };
    }
    return { hit: false, t: 0, point: { ...a }, fromFront: false };
  }

  const t = da / denom;
  if (t < -0.05 || t > 1.05) {
    return { hit: false, t: 0, point: { ...a }, fromFront: false };
  }
  const tc = clamp(t, 0, 1);
  const pt: Vec3 = {
    x: a.x + (b.x - a.x) * tc,
    y: a.y + (b.y - a.y) * tc,
    z: a.z + (b.z - a.z) * tc,
  };
  const inside = isPointInsidePortalEllipse(pt, portal, ellipseScale);
  return { hit: inside, t: tc, point: pt, fromFront: da >= db };
}

/**
 * Swept crossing check for player or projectile moving from `prevPos` to `nextPos`.
 */
export function isCrossingPortalSwept(
  prevPos: Readonly<Vec3>,
  nextPos: Readonly<Vec3>,
  velocity: Readonly<Vec3>,
  portal: Readonly<PortalState>,
  triggerScale = 1.05,
): { crossing: boolean; t: number; hitPoint: Vec3 } {
  if (!portal.active) {
    return { crossing: false, t: 0, hitPoint: { ...nextPos } };
  }

  const velIntoPortal = -(
    velocity.x * portal.normal.x +
    velocity.y * portal.normal.y +
    velocity.z * portal.normal.z
  );

  // 1. Exact swept plane crossing from front face toward back face
  const swept = segmentIntersectsPortalEllipse(prevPos, nextPos, portal, triggerScale);
  if (swept.hit && swept.fromFront && velIntoPortal > 0.15) {
    return { crossing: true, t: swept.t, hitPoint: swept.point };
  }

  // 2. Proximity fallback for players walking directly into the aperture at modest speeds
  const dx = nextPos.x - portal.position.x;
  const dy = nextPos.y - portal.position.y;
  const dz = nextPos.z - portal.position.z;
  const normalDist = dx * portal.normal.x + dy * portal.normal.y + dz * portal.normal.z;
  if (normalDist >= -0.85 && normalDist <= 0.85 && velIntoPortal > 0.25) {
    if (isPointInsidePortalEllipse(nextPos, portal, triggerScale)) {
      return { crossing: true, t: 1, hitPoint: { ...nextPos } };
    }
  }

  return { crossing: false, t: 0, hitPoint: { ...nextPos } };
}

/**
 * Unified momentum-preserving portal teleportation using `T = M_D · R_y(π) · M_S⁻¹`.
 * Fixes D08: preserves speed ×1.0 (no arbitrary ×1.1 gain or forced wall normal push);
 * applies minimum exit speed only when entering a floor/ceiling portal (vertical fling).
 */
export function computePortalTeleportRigid(
  position: Readonly<Vec3>,
  velocity: Readonly<Vec3>,
  yaw: number,
  entry: Readonly<PortalState>,
  exit: Readonly<PortalState>,
  options?: {
    entityRadius?: number;
    verticalFootOffset?: number;
    remainingDistance?: number;
    minFloorExitSpeed?: number;
  },
): PortalTeleportResult {
  const nIn = vecNormalize(entry.normal);
  const nOut = vecNormalize(exit.normal);
  const speedIn = vecLength(velocity);

  // Exact rigid rotation of velocity through T = M_D · R_y(pi) · M_S^-1
  let outVel = transformVectorThroughPortals(velocity, entry, exit);

  // Ensure velocity exits forward out of destination portal (dot(outVel, nOut) >= 0)
  const outNormalComp = vecDot(outVel, nOut);
  if (outNormalComp < 0.25) {
    const push = 0.25 - outNormalComp;
    outVel = {
      x: outVel.x + nOut.x * push,
      y: outVel.y + nOut.y * push,
      z: outVel.z + nOut.z * push,
    };
  }

  // Minimum floor/ceiling exit launch speed applies ONLY when entering a floor/ceiling portal
  const isFloorOrCeilingEntry = Math.abs(nIn.y) > 0.7;
  const minFloorSpd = options?.minFloorExitSpeed ?? BALANCE.portal.minFloorExitSpeed;
  const currentOutSpeed = vecLength(outVel);
  let targetSpeed = currentOutSpeed;
  if (isFloorOrCeilingEntry && currentOutSpeed < minFloorSpd) {
    targetSpeed = minFloorSpd;
  }
  targetSpeed = Math.min(BALANCE.movement.maxSpeedCap, targetSpeed);

  if (currentOutSpeed > 1e-4 && Math.abs(targetSpeed - currentOutSpeed) > 1e-4) {
    const scale = targetSpeed / currentOutSpeed;
    outVel = { x: outVel.x * scale, y: outVel.y * scale, z: outVel.z * scale };
  }

  // Transform lateral offset on the entry aperture to the exit aperture, clamped cleanly inside ellipse
  const s = buildPortalBasis(entry);
  const d = buildPortalBasis(exit);
  const dx = position.x - s.position.x;
  const dy = position.y - s.position.y;
  const dz = position.z - s.position.z;
  const maxLatR = exit.radius * 0.42;
  const localR = clamp(dx * s.right.x + dy * s.right.y + dz * s.right.z, -maxLatR, maxLatR);
  const localU = clamp(dx * s.up.x + dy * s.up.y + dz * s.up.z, -maxLatR, maxLatR);

  const entityRadius = options?.entityRadius ?? BALANCE.player.radius;
  const isHorizontalExit = Math.abs(nOut.y) < 0.5;
  const exitClearance = isHorizontalExit
    ? Math.max(entityRadius + 0.08, BALANCE.portal.exitOffsetWall)
    : Math.max(entityRadius + 0.6, BALANCE.portal.exitOffsetFloor);
  const footOffset = isHorizontalExit ? (options?.verticalFootOffset ?? 0.9) : 0;

  const outPos: Vec3 = {
    x: d.position.x - d.right.x * localR + d.up.x * localU + nOut.x * exitClearance,
    y: d.position.y - d.right.y * localR + d.up.y * localU + nOut.y * exitClearance - footOffset,
    z: d.position.z - d.right.z * localR + d.up.z * localU + nOut.z * exitClearance,
  };

  // Continue any remaining sub-step travel along transformed direction
  if (options?.remainingDistance && options.remainingDistance > 0 && targetSpeed > 1e-4) {
    const inv = 1 / targetSpeed;
    outPos.x += outVel.x * inv * options.remainingDistance;
    outPos.y += outVel.y * inv * options.remainingDistance;
    outPos.z += outVel.z * inv * options.remainingDistance;
  }

  // Transform player horizontal look vector cleanly through portals
  const lookIn: Vec3 = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
  const lookOut = transformVectorThroughPortals(lookIn, entry, exit);
  let newYaw = yaw;
  if (Math.hypot(lookOut.x, lookOut.z) > 0.2) {
    newYaw = Math.atan2(-lookOut.x, -lookOut.z);
  } else if (Math.hypot(nOut.x, nOut.z) > 0.35) {
    newYaw = Math.atan2(-nOut.x, -nOut.z);
  }

  const speedOut = vecLength(outVel);
  const flung =
    speedIn >= BALANCE.portal.flingMinSpeedIn && speedOut >= BALANCE.portal.flingMinSpeedOut;

  return {
    position: outPos,
    velocity: outVel,
    yaw: newYaw,
    speedIn,
    speedOut,
    flung,
  };
}

/**
 * Pure simulation owner for Blue & Orange portals, fixed-step bolt flight, placement validation,
 * and anti-farm fling tracking. Independent of WebGL / PortalRenderer.
 */
export class PortalSim {
  public readonly blue: PortalState;
  public readonly orange: PortalState;
  public readonly bolt: PortalBoltState;
  public flingPairCooldown = 0;

  private readonly world: WorldDefinition;
  private readonly spatial: SpatialIndex;
  private readonly events: EventBus;
  private onPortalMovedCallbacks: Array<(color: 'blue' | 'orange') => void> = [];

  constructor(world: WorldDefinition, spatial: SpatialIndex, events: EventBus) {
    this.world = world;
    this.spatial = spatial;
    this.events = events;

    this.blue = {
      color: 'blue',
      active: false,
      position: { ...world.initialBluePortal.position },
      normal: { ...world.initialBluePortal.normal },
      up: { ...world.initialBluePortal.up },
      radius: BALANCE.portal.radius,
      hostSolidId: world.initialBluePortal.hostSolidId,
    };
    this.orange = {
      color: 'orange',
      active: false,
      position: { ...world.initialOrangePortal.position },
      normal: { ...world.initialOrangePortal.normal },
      up: { ...world.initialOrangePortal.up },
      radius: BALANCE.portal.radius,
      hostSolidId: world.initialOrangePortal.hostSolidId,
    };
    this.bolt = {
      active: false,
      color: 'blue',
      start: { x: 0, y: 0, z: 0 },
      target: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      hostSolidId: null,
      progress: 0,
      byPlayer: true,
    };

    this.resetToInitial();
  }

  public onPortalMoved(cb: (color: 'blue' | 'orange') => void): () => void {
    this.onPortalMovedCallbacks.push(cb);
    return () => {
      this.onPortalMovedCallbacks = this.onPortalMovedCallbacks.filter((c) => c !== cb);
    };
  }

  public arePaired(): boolean {
    return this.blue.active && this.orange.active;
  }

  public getPortal(color: 'blue' | 'orange'): PortalState {
    return color === 'blue' ? this.blue : this.orange;
  }

  public getOtherPortal(color: 'blue' | 'orange'): PortalState {
    return color === 'blue' ? this.orange : this.blue;
  }

  public resetToInitial(): void {
    this.bolt.active = false;
    this.flingPairCooldown = 0;
    this.placeImmediate(
      'blue',
      this.world.initialBluePortal.position,
      this.world.initialBluePortal.normal,
      this.world.initialBluePortal.hostSolidId,
      false,
      0,
      false,
    );
    this.placeImmediate(
      'orange',
      this.world.initialOrangePortal.position,
      this.world.initialOrangePortal.normal,
      this.world.initialOrangePortal.hostSolidId,
      false,
      0,
      false,
    );
  }

  /** Clears both portals (used when entering Tutorial Stage 5 so players must place both portals). */
  public clearPortals(): void {
    this.bolt.active = false;
    this.blue.active = false;
    this.orange.active = false;
    for (const cb of this.onPortalMovedCallbacks) {
      cb('blue');
      cb('orange');
    }
  }

  public tryFirePortal(
    color: 'blue' | 'orange',
    rayOrigin: Readonly<Vec3>,
    rayDir: Readonly<Vec3>,
    boltStart: Readonly<Vec3>,
    tick: number,
    instant = false,
  ): { accepted: boolean; reason?: PortalRejectReason } {
    const hit = this.spatial.raycastSolids(rayOrigin, rayDir, BALANCE.portal.maxPlacementRange);
    if (!hit.hit || !hit.solid) {
      this.events.emit({ type: 'portal.rejected', tick, color, reason: 'no_surface' });
      return { accepted: false, reason: 'no_surface' };
    }
    if (!hit.solid.portalable) {
      this.events.emit({ type: 'portal.rejected', tick, color, reason: 'not_portalable' });
      return { accepted: false, reason: 'not_portalable' };
    }

    const fit = fitPortalOnSolidFace(hit.point, hit.normal, hit.solid);
    if (!fit.fits) {
      this.events.emit({ type: 'portal.rejected', tick, color, reason: 'too_small' });
      return { accepted: false, reason: 'too_small' };
    }

    const other = this.getOtherPortal(color);
    if (!validatePortalSeparation(fit.position, other)) {
      this.events.emit({ type: 'portal.rejected', tick, color, reason: 'overlap' });
      return { accepted: false, reason: 'overlap' };
    }

    if (instant) {
      this.placeImmediate(color, fit.position, hit.normal, hit.solid.id, true, tick, true);
      return { accepted: true };
    }

    this.bolt.active = true;
    this.bolt.color = color;
    this.bolt.start = { ...boltStart };
    this.bolt.target = { ...fit.position };
    this.bolt.normal = { ...hit.normal };
    this.bolt.hostSolidId = hit.solid.id;
    this.bolt.progress = 0;
    this.bolt.byPlayer = true;

    this.events.emit({
      type: 'portal.bolt_fired',
      tick,
      color,
      start: { ...boltStart },
      target: { ...fit.position },
      normal: { ...hit.normal },
    });
    return { accepted: true };
  }

  public placeImmediate(
    color: 'blue' | 'orange',
    position: Readonly<Vec3>,
    normal: Readonly<Vec3>,
    hostSolidId: string | null,
    byPlayer: boolean,
    tick: number,
    emitEvent = true,
  ): void {
    const portal = this.getPortal(color);
    const n = vecNormalize(normal);
    portal.active = true;
    portal.position = { ...position };
    portal.normal = n;
    portal.up = Math.abs(n.y) > 0.88 ? { x: 0, y: 0, z: -1 } : { x: 0, y: 1, z: 0 };
    portal.hostSolidId = hostSolidId;

    for (const cb of this.onPortalMovedCallbacks) cb(color);

    if (emitEvent) {
      this.events.emit({
        type: 'portal.placed',
        tick,
        color,
        position: { ...position },
        normal: n,
        byPlayer,
      });
    }
  }

  public step(dt: number, tick: number): void {
    this.flingPairCooldown = Math.max(0, this.flingPairCooldown - dt);

    if (this.bolt.active) {
      this.bolt.progress += dt * BALANCE.portal.boltSpeedFactor;
      if (this.bolt.progress >= 1.0) {
        const { color, target, normal, hostSolidId, byPlayer } = this.bolt;
        this.bolt.active = false;
        this.bolt.progress = 1;
        this.placeImmediate(color, target, normal, hostSolidId, byPlayer, tick, true);
      }
    }
  }

  /** Consumes per-pair fling eligibility to prevent infinite facing-portal score farming. */
  public tryConsumeFlingBonus(flung: boolean): boolean {
    if (!flung || this.flingPairCooldown > 0) return false;
    this.flingPairCooldown = BALANCE.portal.flingPairCooldown;
    return true;
  }

  public dispose(): void {
    this.onPortalMovedCallbacks.length = 0;
  }
}
