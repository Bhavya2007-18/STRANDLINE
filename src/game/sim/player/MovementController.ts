import type { MovementMode, PlayerState, Vec3 } from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import {
  clamp,
  getForwardHorizontalInto,
  getLookDirectionInto,
  getRightHorizontalInto,
  vecDot,
  vecHorizSpeed,
  vecLength,
  vecNormalizeInPlace,
} from '../../core/math';
import { resolvePlayerCollisionsSpatial } from '../collision';
import type { PortalSim } from '../traversal/PortalSim';
import type { SpatialIndex } from '../world/SpatialIndex';
import { WORLD_HALF_EXTENT } from '../world/WorldDefinition';
import type { GrappleSystem } from './GrappleSystem';

export interface MovementStepInput {
  forward: number;
  right: number;
  sprintHeld: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  jumpJustReleased: boolean;
  slideHeld: boolean;
  slideJustPressed: boolean;
}

export interface MovementStepResult {
  jumped: boolean;
  wallKicked: boolean;
  landed: boolean;
  slideStarted: boolean;
  impactSpeed: number;
  displacementHoriz: number;
}

// Reusable scratch vectors (zero per-tick allocations)
const _fwd: Vec3 = { x: 0, y: 0, z: 0 };
const _right: Vec3 = { x: 0, y: 0, z: 0 };
const _wish: Vec3 = { x: 0, y: 0, z: 0 };
const _look: Vec3 = { x: 0, y: 0, z: 0 };
const _tangent: Vec3 = { x: 0, y: 0, z: 0 };
const _slideDir: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * Pure derivation of the player's authoritative primary MovementMode.
 * Preserves mode-exclusivity invariants (never sliding && swinging, grounded && wallRunning, etc.).
 */
export function deriveMovementMode(player: Readonly<PlayerState>): MovementMode {
  if (player.hp <= 0 || player.mode === 'DEAD') return 'DEAD';
  if (player.swinging) return 'SWING';
  if (player.wallRunning) return 'WALLRUN';
  if (player.sliding) return 'SLIDE';
  if (player.sprinting && player.grounded) return 'SPRINT';
  if (player.grounded) return 'GROUND';
  return 'AIR';
}

/**
 * Integrated Player Movement State Machine (Steps 4–7 of the 120 Hz fixed simulation loop).
 * Owns player kinematics, orientation, contacts, slide, wall-run/kick, and mode transitions.
 */
export class MovementController {
  private readonly spatial: SpatialIndex;
  private readonly grapple: GrappleSystem;
  private readonly portals: PortalSim;
  private readonly events: EventBus;
  private lastStrideStep = 0;
  private prevAirFallSpeed = 0;

  constructor(
    spatial: SpatialIndex,
    grapple: GrappleSystem,
    portals: PortalSim,
    events: EventBus,
  ) {
    this.spatial = spatial;
    this.grapple = grapple;
    this.portals = portals;
    this.events = events;
  }

  public reset(): void {
    this.lastStrideStep = 0;
    this.prevAirFallSpeed = 0;
  }

  public step(
    player: PlayerState,
    input: MovementStepInput,
    dt: number,
    tick: number,
  ): MovementStepResult {
    // Record previous position for 120 Hz render interpolation
    player.prevPosition.x = player.position.x;
    player.prevPosition.y = player.position.y;
    player.prevPosition.z = player.position.z;

    if (player.hp <= 0) {
      this.setMode(player, 'DEAD', tick);
      return {
        jumped: false,
        wallKicked: false,
        landed: false,
        slideStarted: false,
        impactSpeed: 0,
        displacementHoriz: 0,
      };
    }

    const wasGrounded = player.grounded;
    if (!wasGrounded && player.velocity.y < 0) {
      this.prevAirFallSpeed = Math.max(this.prevAirFallSpeed, -player.velocity.y);
    }

    let jumped = false;
    let wallKicked = false;
    let slideStarted = false;

    // Decrement timers
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
    player.wallCoyoteTimer = Math.max(0, player.wallCoyoteTimer - dt);
    player.portalCooldown = Math.max(0, player.portalCooldown - dt);
    player.postPortalTimer = Math.max(0, player.postPortalTimer - dt);
    player.slideReentryCooldown = Math.max(0, player.slideReentryCooldown - dt);
    player.lastWallCooldown = Math.max(0, player.lastWallCooldown - dt);
    if (player.lastWallCooldown <= 0) {
      player.lastWallId = null;
    }

    if (input.jumpPressed) {
      player.jumpBufferTimer = BALANCE.movement.jumpBufferDuration;
    }

    getForwardHorizontalInto(player.yaw, _fwd);
    getRightHorizontalInto(player.yaw, _right);
    _wish.x = _fwd.x * input.forward + _right.x * input.right;
    _wish.y = 0;
    _wish.z = _fwd.z * input.forward + _right.z * input.right;
    vecNormalizeInPlace(_wish);
    const hasMoveInput = Math.abs(input.forward) > 0.05 || Math.abs(input.right) > 0.05;

    // Sprint
    player.sprinting = player.grounded && !player.sliding && input.sprintHeld && input.forward > 0.1;

    // Kinetic Slide (bounded entry boost + re-entry anti-spam cooldown)
    const horizSpeed = vecHorizSpeed(player.velocity);
    if (player.grounded && input.slideHeld && !player.swinging) {
      if (!player.sliding && horizSpeed >= BALANCE.movement.slideMinSpeed) {
        player.sliding = true;
        player.sprinting = false;
        player.slideTimer = BALANCE.movement.slideDuration;
        slideStarted = true;
        if (horizSpeed > 1) {
          _slideDir.x = player.velocity.x / horizSpeed;
          _slideDir.y = 0;
          _slideDir.z = player.velocity.z / horizSpeed;
        } else {
          _slideDir.x = _fwd.x;
          _slideDir.y = 0;
          _slideDir.z = _fwd.z;
        }
        // Apply entry boost only if outside slide re-entry cooldown (anti-spam)
        if (player.slideReentryCooldown <= 0) {
          const boostSpeed = clamp(
            Math.max(horizSpeed + BALANCE.movement.slideEntryBoost, BALANCE.movement.slideMinEntrySpeed),
            horizSpeed,
            Math.max(horizSpeed, BALANCE.movement.slideMaxEntrySpeed),
          );
          player.velocity.x = _slideDir.x * boostSpeed;
          player.velocity.z = _slideDir.z * boostSpeed;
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

    // Smooth exponential eye height transition
    const targetEye = player.sliding ? BALANCE.player.slideEye : BALANCE.player.standEye;
    player.eyeHeight += (targetEye - player.eyeHeight) * (1 - Math.exp(-18 * dt));

    // Jump-Release Launch while Swinging
    if (player.swinging && player.jumpBufferTimer > 0) {
      this.grapple.release(player, 'jump_launch', tick);
      player.jumpBufferTimer = 0;
      getLookDirectionInto(player.yaw, Math.max(0.2, player.pitch), _look);
      player.velocity.x += _look.x * BALANCE.swing.jumpReleaseBoostFwd;
      player.velocity.y = Math.max(
        player.velocity.y + BALANCE.swing.jumpReleaseBoostY,
        BALANCE.swing.jumpReleaseMinVy,
      );
      player.velocity.z += _look.z * BALANCE.swing.jumpReleaseBoostFwd;
      player.airJumpsLeft = 1;
      jumped = true;
      this.events.emit({
        type: 'player.jumped',
        tick,
        position: { ...player.position },
        velocity: { ...player.velocity },
        kind: 'swing_launch',
      });
    }

    // Wall-Kick (preserves tangential momentum — fixes D09!), Ground/Coyote Jump, or Double Jump
    if (player.jumpBufferTimer > 0 && !player.swinging) {
      if (player.wallRunning || player.wallCoyoteTimer > 0) {
        const wn = player.wallNormal;
        // Preserve tangential velocity along the wall rather than overwriting horizontal momentum!
        const vn = player.velocity.x * wn.x + player.velocity.z * wn.z;
        const tanX = player.velocity.x - wn.x * vn;
        const tanZ = player.velocity.z - wn.z * vn;
        player.velocity.x =
          tanX + wn.x * BALANCE.movement.wallKickOut + _fwd.x * BALANCE.movement.wallKickForwardBoost;
        player.velocity.z =
          tanZ + wn.z * BALANCE.movement.wallKickOut + _fwd.z * BALANCE.movement.wallKickForwardBoost;
        player.velocity.y = BALANCE.movement.wallKickUp;
        player.wallRunning = false;
        player.wallRunTimer = 0;
        player.wallCoyoteTimer = 0;
        player.lastWallCooldown = BALANCE.movement.wallRunSameWallCooldown;
        player.jumpBufferTimer = 0;
        player.airJumpsLeft = 1;
        wallKicked = true;
        jumped = true;
        this.events.emit({
          type: 'player.wall_kicked',
          tick,
          position: { ...player.position },
          velocity: { ...player.velocity },
          wallNormal: { ...wn },
        });
      } else if (player.grounded || player.coyoteTimer > 0) {
        const wasSliding = player.sliding;
        const isCoyote = !player.grounded;
        player.sliding = false;
        player.grounded = false;
        player.coyoteTimer = 0;
        player.jumpBufferTimer = 0;
        player.velocity.y = BALANCE.movement.jumpSpeed;
        player.position.y += 0.05;
        if (wasSliding) {
          const hSpd = vecHorizSpeed(player.velocity);
          if (hSpd > 1e-4) {
            player.velocity.x += (player.velocity.x / hSpd) * BALANCE.movement.slideHopBoost;
            player.velocity.z += (player.velocity.z / hSpd) * BALANCE.movement.slideHopBoost;
          }
        }
        jumped = true;
        this.events.emit({
          type: 'player.jumped',
          tick,
          position: { ...player.position },
          velocity: { ...player.velocity },
          kind: wasSliding ? 'slide_hop' : isCoyote ? 'coyote' : 'ground',
        });
      } else if (player.airJumpsLeft > 0) {
        player.airJumpsLeft -= 1;
        player.jumpBufferTimer = 0;
        player.velocity.y =
          Math.max(player.velocity.y * 0.25, 0) + BALANCE.movement.doubleJumpSpeed;
        if (hasMoveInput) {
          player.velocity.x += _wish.x * BALANCE.movement.doubleJumpSteerBoost;
          player.velocity.z += _wish.z * BALANCE.movement.doubleJumpSteerBoost;
        }
        jumped = true;
        this.events.emit({
          type: 'player.jumped',
          tick,
          position: { ...player.position },
          velocity: { ...player.velocity },
          kind: 'double',
        });
      }
    }

    // Variable jump cut
    if (
      input.jumpJustReleased &&
      player.velocity.y > BALANCE.movement.jumpCutMinVy &&
      !player.swinging
    ) {
      player.velocity.y *= BALANCE.movement.jumpCutFactor;
    }

    // Horizontal acceleration & friction
    let airDiving = false;
    if (player.grounded && !player.swinging) {
      if (!player.sliding) {
        const targetSpeed = player.sprinting
          ? BALANCE.movement.sprintSpeed
          : BALANCE.movement.walkSpeed;
        const targetVx = _wish.x * targetSpeed;
        const targetVz = _wish.z * targetSpeed;
        const response = hasMoveInput
          ? BALANCE.movement.groundAccelResponse
          : BALANCE.movement.groundFriction;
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
          player.velocity.x += _wish.x * BALANCE.movement.slideSteerAccel * dt;
          player.velocity.z += _wish.z * BALANCE.movement.slideSteerAccel * dt;
        }
      }
    } else if (player.wallRunning && !player.swinging) {
      const fDotN = vecDot(_fwd, player.wallNormal);
      _tangent.x = _fwd.x - player.wallNormal.x * fDotN;
      _tangent.y = 0;
      _tangent.z = _fwd.z - player.wallNormal.z * fDotN;
      vecNormalizeInPlace(_tangent);
      const speed = Math.max(BALANCE.movement.wallRunSpeed, vecHorizSpeed(player.velocity));
      player.velocity.x = _tangent.x * speed;
      player.velocity.z = _tangent.z * speed;
      if (player.velocity.y < -1.2) {
        player.velocity.y *= 0.78;
      }
    } else if (!player.swinging) {
      // Quake-style momentum-preserving air steering
      const currentInWish = player.velocity.x * _wish.x + player.velocity.z * _wish.z;
      const addSpeed = Math.max(0, BALANCE.movement.airMaxSpeed - currentInWish);
      const accel = Math.min(addSpeed, BALANCE.movement.airAccel * dt);
      player.velocity.x += _wish.x * accel;
      player.velocity.z += _wish.z * accel;

      if (input.slideHeld && player.velocity.y > BALANCE.movement.airDiveMaxFall) {
        player.velocity.y -= BALANCE.movement.airDiveAccel * dt;
        airDiving = true;
      }
    }

    // Gravity
    if (!player.grounded) {
      const g = player.wallRunning ? BALANCE.movement.wallRunGravity : BALANCE.movement.gravity;
      player.velocity.y -= g * dt;
    }

    // Integrate position
    player.position.x += player.velocity.x * dt;
    player.position.y += player.velocity.y * dt;
    player.position.z += player.velocity.z * dt;

    // Step 5: Pendulum grapple constraint
    if (player.swinging) {
      this.grapple.stepConstraint(player, _wish, input.forward, dt, this.portals, tick);
    }

    // Clamp max total speed
    const totalSpeed = vecLength(player.velocity);
    if (totalSpeed > BALANCE.movement.maxSpeedCap) {
      const s = BALANCE.movement.maxSpeedCap / totalSpeed;
      player.velocity.x *= s;
      player.velocity.y *= s;
      player.velocity.z *= s;
    }

    // Step 6: Separated spatial collision with portal-opening cutout
    const activeHeight = player.sliding ? BALANCE.player.slideHeight : BALANCE.player.standHeight;
    const col = resolvePlayerCollisionsSpatial(
      player.position,
      player.velocity,
      activeHeight,
      this.spatial,
      this.portals.blue,
      this.portals.orange,
      player.position,
      player.velocity,
    );
    player.grounded = col.grounded;

    // Hard horizontal playable boundary clamp so high-altitude flings never leave the ±440m metropolis
    const maxBound = WORLD_HALF_EXTENT - 1.2;
    if (player.position.x > maxBound) {
      player.position.x = maxBound;
      if (player.velocity.x > 0) player.velocity.x = 0;
    } else if (player.position.x < -maxBound) {
      player.position.x = -maxBound;
      if (player.velocity.x < 0) player.velocity.x = 0;
    }
    if (player.position.z > maxBound) {
      player.position.z = maxBound;
      if (player.velocity.z > 0) player.velocity.z = 0;
    } else if (player.position.z < -maxBound) {
      player.position.z = -maxBound;
      if (player.velocity.z < 0) player.velocity.z = 0;
    }

    // Distance-synced stride phase & footsteps
    if (player.grounded && !player.sliding) {
      player.stridePhase += vecHorizSpeed(player.velocity) * dt * 0.95;
      const stepIdx = Math.floor(player.stridePhase / Math.PI);
      if (stepIdx !== this.lastStrideStep && vecLength(player.velocity) > 3.0) {
        this.lastStrideStep = stepIdx;
        this.events.emit({
          type: 'player.footstep',
          tick,
          position: { ...player.position },
          sprinting: player.sprinting,
        });
      }
    }

    // Step 7: Wall-run state resolution with duration cap & per-wall cooldown
    if (player.grounded) {
      player.coyoteTimer = BALANCE.movement.coyoteDuration;
      player.airJumpsLeft = 1;
      player.wallRunning = false;
      player.wallRunTimer = 0;
      player.wallSide = 0;
      player.lastWallId = null;
      player.lastWallCooldown = 0;
      player.lastSafePos.x = player.position.x;
      player.lastSafePos.y = player.position.y;
      player.lastSafePos.z = player.position.z;
    } else if (
      col.wallNormal &&
      !player.swinging &&
      vecHorizSpeed(player.velocity) >= BALANCE.movement.wallRunMinSpeed &&
      input.forward > 0 &&
      !(col.wallSolidId && col.wallSolidId === player.lastWallId && player.lastWallCooldown > 0) &&
      player.wallRunTimer < BALANCE.movement.wallRunMaxDuration
    ) {
      player.wallRunning = true;
      player.wallRunTimer += dt;
      player.wallNormal.x = col.wallNormal.x;
      player.wallNormal.y = col.wallNormal.y;
      player.wallNormal.z = col.wallNormal.z;
      player.lastWallId = col.wallSolidId;
      player.wallCoyoteTimer = BALANCE.movement.wallCoyoteDuration;
      player.airJumpsLeft = 1;
      const rightDot = _right.x * col.wallNormal.x + _right.z * col.wallNormal.z;
      player.wallSide = rightDot < 0 ? 1 : -1;
    } else {
      if (player.wallRunning) {
        player.lastWallCooldown = BALANCE.movement.wallRunSameWallCooldown;
      }
      player.wallRunning = false;
      player.wallRunTimer = 0;
      player.wallSide = 0;
    }

    // Smooth camera roll target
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

    // Landing event
    const landed = !wasGrounded && player.grounded;
    let impactSpeed = 0;
    if (landed) {
      impactSpeed = this.prevAirFallSpeed;
      this.prevAirFallSpeed = 0;
      if (impactSpeed > 4.5) {
        this.events.emit({
          type: 'player.landed',
          tick,
          position: { ...player.position },
          impactSpeed,
        });
      }
    }

    // Sync secondary flags & authoritative primary MovementMode
    player.flags.jumpBuffered = player.jumpBufferTimer > 0;
    player.flags.coyoteActive = !player.grounded && player.coyoteTimer > 0;
    player.flags.postPortalWindow = player.postPortalTimer > 0;
    player.flags.ropeThreaded = player.ropeThreaded;
    player.flags.airDiving = airDiving;
    player.flags.reloading = player.reloading;

    const nextMode = deriveMovementMode(player);
    this.setMode(player, nextMode, tick);

    const displacementHoriz = Math.hypot(
      player.position.x - player.prevPosition.x,
      player.position.z - player.prevPosition.z,
    );

    return {
      jumped,
      wallKicked,
      landed,
      slideStarted,
      impactSpeed,
      displacementHoriz,
    };
  }

  public setMode(player: PlayerState, nextMode: MovementMode, tick: number): void {
    if (player.mode === nextMode) return;
    const from = player.mode;
    player.mode = nextMode;
    this.events.emit({
      type: 'player.mode_changed',
      tick,
      from,
      to: nextMode,
      speed: vecLength(player.velocity),
    });
  }
}
