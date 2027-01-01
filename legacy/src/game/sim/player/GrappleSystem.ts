import type { PlayerState, PortalState, SwingAnchor, Vec3 } from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import type { GrappleReleaseReason } from '../../core/events';
import { clamp, vecLength } from '../../core/math';
import {
  segmentIntersectsPortalEllipse,
  transformPointThroughPortals,
  type PortalSim,
} from '../traversal/PortalSim';
import type { SpatialIndex } from '../world/SpatialIndex';

/**
 * Selects the best elevated overhead crane anchor inside the forward view cone,
 * verifying unobstructed line of sight via SpatialIndex (fixes D06).
 */
export function findBestSwingAnchorWithLos(
  eyePos: Readonly<Vec3>,
  lookDir: Readonly<Vec3>,
  anchors: readonly SwingAnchor[],
  spatial: SpatialIndex | null,
  maxRange: number = BALANCE.swing.maxRange,
): SwingAnchor | null {
  let best: SwingAnchor | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const dx = a.x - eyePos.x;
    const dy = a.y - eyePos.y;
    const dz = a.z - eyePos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < BALANCE.swing.minAnchorDist || dist > maxRange) continue;
    if (dy < BALANCE.swing.minAnchorAboveEye) continue;

    const inv = 1 / dist;
    const align = dx * inv * lookDir.x + dy * inv * lookDir.y + dz * inv * lookDir.z;
    if (align < BALANCE.swing.viewConeMinDot) continue;

    const idealDistPenalty = Math.abs(dist - 24) * 0.012;
    const elevationBonus = Math.min(dy / 22, 0.35);
    const score = align * 2.2 + elevationBonus - idealDistPenalty;
    if (score <= bestScore) continue;

    if (spatial && !spatial.hasLineOfSight(eyePos, a)) {
      continue;
    }
    bestScore = score;
    best = a;
  }

  return best;
}

/**
 * Pure inextensible pendulum web-swing constraint (fixes D10):
 * - Removes outward radial velocity only (slack allowed when dist < ropeLength)
 * - Gentle Baumgarte positional correction without constant artificial inward acceleration
 * - Tangential pumping strictly perpendicular to the rope and disabled above maxPumpSpeed
 */
export function applyPendulumConstraint(
  position: Readonly<Vec3>,
  velocity: Readonly<Vec3>,
  anchor: Readonly<Vec3>,
  ropeLength: number,
  wishDir: Readonly<Vec3>,
  dt: number,
  outPos: Vec3 = { x: 0, y: 0, z: 0 },
  outVel: Vec3 = { x: 0, y: 0, z: 0 },
): { position: Vec3; velocity: Vec3; tension: number } {
  outPos.x = position.x;
  outPos.y = position.y;
  outPos.z = position.z;
  outVel.x = velocity.x;
  outVel.y = velocity.y;
  outVel.z = velocity.z;

  const torsoY = outPos.y + 1.1;
  const rx = outPos.x - anchor.x;
  const ry = torsoY - anchor.y;
  const rz = outPos.z - anchor.z;
  const dist = Math.hypot(rx, ry, rz);

  // Tangential directional pumping (strictly perpendicular to rope, capped at maxPumpSpeed)
  const curSpeed = vecLength(outVel);
  if (dist > 1e-4 && curSpeed < BALANCE.swing.maxPumpSpeed) {
    const nx = rx / dist;
    const ny = ry / dist;
    const nz = rz / dist;
    const wishDotN = wishDir.x * nx + wishDir.y * ny + wishDir.z * nz;
    const tx = wishDir.x - nx * wishDotN;
    const ty = wishDir.y - ny * wishDotN;
    const tz = wishDir.z - nz * wishDotN;
    const tLen = Math.hypot(tx, ty, tz);
    if (tLen > 1e-4) {
      const invT = 1 / tLen;
      const room = Math.max(0, BALANCE.swing.maxPumpSpeed - curSpeed);
      const dv = Math.min(room, BALANCE.swing.pumpForce * dt);
      outVel.x += tx * invT * dv;
      outVel.y += ty * invT * dv;
      outVel.z += tz * invT * dv;
    }
  }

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

    // Small Baumgarte damping to prevent numerical stretch drift without adding kinetic energy
    const corr = Math.min(excess * BALANCE.swing.baumgarteStiffness, 0.6) * dt;
    outVel.x -= nx * corr;
    outVel.y -= ny * corr;
    outVel.z -= nz * corr;
  }

  return { position: outPos, velocity: outVel, tension };
}

/**
 * Authoritative Grapple & Swing system:
 * - LOS-verified crane acquisition + SpatialIndex surface grapple fallback
 * - Obstruction detection & clean detach
 * - Real threaded-rope Portal Swing (virtual anchor `anchor' = T(anchor)` validated through exit ellipse)
 */
export class GrappleSystem {
  private readonly anchors: readonly SwingAnchor[];
  private readonly spatial: SpatialIndex;
  private readonly events: EventBus;
  private obstructionSteps = 0;
  private unsubscribePortalMoved: (() => void) | null = null;
  private activePlayerRef: PlayerState | null = null;

  constructor(
    anchors: readonly SwingAnchor[],
    spatial: SpatialIndex,
    portals: PortalSim,
    events: EventBus,
  ) {
    this.anchors = anchors;
    this.spatial = spatial;
    this.events = events;

    // If either portal moves while rope is threaded through the portal pair, detach gracefully
    this.unsubscribePortalMoved = portals.onPortalMoved(() => {
      if (this.activePlayerRef && this.activePlayerRef.swinging && this.activePlayerRef.ropeThreaded) {
        this.release(this.activePlayerRef, 'portal_broken', 0);
      }
    });
  }

  public bindPlayer(player: PlayerState): void {
    this.activePlayerRef = player;
  }

  public hasAnchorInRange(eyePos: Readonly<Vec3>, lookDir: Readonly<Vec3>): boolean {
    return findBestSwingAnchorWithLos(eyePos, lookDir, this.anchors, this.spatial) !== null;
  }

  public tryAttach(
    player: PlayerState,
    eyePos: Readonly<Vec3>,
    lookDir: Readonly<Vec3>,
    tick: number,
  ): boolean {
    if (player.swinging || player.mode === 'DEAD') return false;

    let anchorPos: Vec3 | null = null;
    let anchorId: string | null = null;

    const bestCrane = findBestSwingAnchorWithLos(eyePos, lookDir, this.anchors, this.spatial);
    if (bestCrane) {
      anchorPos = { x: bestCrane.x, y: bestCrane.y, z: bestCrane.z };
      anchorId = bestCrane.id;
    } else {
      const hit = this.spatial.raycastSolids(eyePos, lookDir, BALANCE.swing.maxRange);
      if (
        hit.hit &&
        hit.t >= BALANCE.swing.minLength &&
        hit.point.y >= eyePos.y + BALANCE.swing.surfaceMinAboveEye
      ) {
        anchorPos = { ...hit.point };
        anchorId = hit.solid?.id ?? null;
      }
    }

    if (!anchorPos) return false;

    const dx = anchorPos.x - player.position.x;
    const dy = anchorPos.y - (player.position.y + 1.1);
    const dz = anchorPos.z - player.position.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < BALANCE.swing.minAnchorDist) return false;

    player.swinging = true;
    player.swingAnchor = anchorPos;
    player.swingAnchorId = anchorId;
    player.swingLength = clamp(
      dist * BALANCE.swing.attachLengthFactor,
      BALANCE.swing.minLength,
      BALANCE.swing.maxLength,
    );
    player.ropeThreaded = false;
    player.threadedWorldAnchor = null;
    player.threadedEntryColor = null;
    player.threadedExitColor = null;
    player.flags.ropeThreaded = false;
    player.grounded = false;
    player.sliding = false;
    player.wallRunning = false;
    player.airJumpsLeft = 1;
    this.obstructionSteps = 0;

    // Zero velocity injection on attach (fixes D10)
    this.events.emit({
      type: 'grapple.attached',
      tick,
      anchorId,
      anchorPos: { ...anchorPos },
      ropeLength: player.swingLength,
      speed: vecLength(player.velocity),
    });
    return true;
  }

  public release(player: PlayerState, reason: GrappleReleaseReason, tick: number): void {
    if (!player.swinging) return;
    player.swinging = false;
    player.swingAnchor = null;
    player.swingAnchorId = null;
    player.ropeThreaded = false;
    player.threadedWorldAnchor = null;
    player.threadedEntryColor = null;
    player.threadedExitColor = null;
    player.flags.ropeThreaded = false;
    this.obstructionSteps = 0;

    // Zero artificial velocity injection on normal release (fixes D10; jump-release has its own launch)
    this.events.emit({
      type: 'grapple.released',
      tick,
      reason,
      speed: vecLength(player.velocity),
    });
  }

  /**
   * Handles real threaded-rope Portal Swing (fixes D07):
   * Transforms the active swing anchor through `T = M_D · R_y(pi) · M_S^-1` into a virtual anchor
   * in the exit portal's frame, preserving pendulum tension through the linked portal pair.
   */
  public onPlayerPortalTraversed(
    player: PlayerState,
    entry: Readonly<PortalState>,
    exit: Readonly<PortalState>,
    tick: number,
  ): boolean {
    if (!player.swinging || !player.swingAnchor) return false;

    const worldAnchor = player.ropeThreaded && player.threadedWorldAnchor
      ? player.threadedWorldAnchor
      : player.swingAnchor;

    const virtualAnchor = transformPointThroughPortals(player.swingAnchor, entry, exit);
    const torsoPos: Vec3 = {
      x: player.position.x,
      y: player.position.y + 1.1,
      z: player.position.z,
    };

    // Validate the threaded segment actually passes through the exit portal opening
    const check = segmentIntersectsPortalEllipse(virtualAnchor, torsoPos, exit, 1.35);
    if (!check.hit) {
      this.release(player, 'portal_broken', tick);
      return false;
    }

    player.swingAnchor = virtualAnchor;
    player.ropeThreaded = true;
    player.threadedWorldAnchor = { ...worldAnchor };
    player.threadedEntryColor = entry.color;
    player.threadedExitColor = exit.color;
    player.flags.ropeThreaded = true;
    this.obstructionSteps = 0;
    return true;
  }

  /**
   * Advances pendulum rope constraint, reeling, obstruction checks, and threaded portal validation.
   */
  public stepConstraint(
    player: PlayerState,
    wishDir: Readonly<Vec3>,
    forwardInput: number,
    dt: number,
    portals: PortalSim,
    tick: number,
  ): void {
    if (!player.swinging || !player.swingAnchor) return;

    // Validate threaded rope still threads through the exit portal aperture
    const torsoPos: Vec3 = {
      x: player.position.x,
      y: player.position.y + 1.1,
      z: player.position.z,
    };
    if (player.ropeThreaded) {
      if (!portals.arePaired() || !player.threadedExitColor) {
        this.release(player, 'portal_broken', tick);
        return;
      }
      const exitPortal = portals.getPortal(player.threadedExitColor);
      const threadCheck = segmentIntersectsPortalEllipse(player.swingAnchor, torsoPos, exitPortal, 1.45);
      if (!threadCheck.hit) {
        this.release(player, 'portal_broken', tick);
        return;
      }
    } else {
      // Check rope obstruction against world solids (detach after >3 obstructed ticks)
      const clear = this.spatial.hasLineOfSight(
        torsoPos,
        player.swingAnchor,
        player.swingAnchorId,
      );
      if (!clear) {
        this.obstructionSteps += 1;
        if (this.obstructionSteps > BALANCE.swing.obstructionMaxSteps) {
          this.release(player, 'obstructed', tick);
          return;
        }
      } else {
        this.obstructionSteps = 0;
      }
    }

    // Reeling while holding forward (with energy-gain guard)
    const speedBefore = vecLength(player.velocity);
    if (
      forwardInput > 0.2 &&
      player.swingLength > BALANCE.swing.minLength + BALANCE.swing.reelMinBuffer
    ) {
      player.swingLength = Math.max(
        BALANCE.swing.minLength,
        player.swingLength - BALANCE.swing.reelRate * dt,
      );
    }

    applyPendulumConstraint(
      player.position,
      player.velocity,
      player.swingAnchor,
      player.swingLength,
      wishDir,
      dt,
      player.position,
      player.velocity,
    );

    // Cap unintended energy spikes during fast reeling
    const speedAfter = vecLength(player.velocity);
    const maxAllowedSpeed = Math.min(
      BALANCE.movement.maxSpeedCap,
      Math.max(speedBefore + BALANCE.swing.maxReelGainPerSec * dt, BALANCE.swing.maxPumpSpeed),
    );
    if (speedAfter > maxAllowedSpeed && speedAfter > 1e-4) {
      const s = maxAllowedSpeed / speedAfter;
      player.velocity.x *= s;
      player.velocity.y *= s;
      player.velocity.z *= s;
    }
  }

  public reset(): void {
    this.obstructionSteps = 0;
  }

  public dispose(): void {
    this.unsubscribePortalMoved?.();
    this.unsubscribePortalMoved = null;
    this.activePlayerRef = null;
  }
}
