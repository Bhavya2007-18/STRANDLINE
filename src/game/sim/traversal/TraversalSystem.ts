import type { PlayerState, Vec3 } from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import { vecLength } from '../../core/math';
import type { WorldDefinition } from '../world/WorldDefinition';
import type { GrappleSystem } from '../player/GrappleSystem';
import {
  computePortalTeleportRigid,
  isCrossingPortalSwept,
  type PortalSim,
} from './PortalSim';

export interface SimTrafficVehicle {
  readonly id: string;
  readonly isBus: boolean;
  readonly axis: 'x' | 'z';
  readonly laneOffset: number;
  readonly y: number;
  readonly minPos: number;
  readonly maxPos: number;
  readonly speed: number;
  readonly halfW: number;
  readonly halfL: number;
  readonly height: number;
  pos: number;
}

export interface TraversalDamageSink {
  applyEnvironmentDamage(amount: number, sourcePos: Vec3, tick: number): void;
}

/**
 * Authoritative Traversal & Environmental Interaction System (Steps 8–9 of the 120 Hz fixed loop):
 * - Player swept portal crossing (incl. real threaded-rope Portal Swing)
 * - Edge-triggered kinetic Jump Pads with per-pad cooldown (fixes D03)
 * - Deterministic kinematic street traffic obstacles with push-out + knockback (Open Decision 4)
 * - Abyss recovery routing damage through DamageSystem
 */
export class TraversalSystem {
  public readonly vehicles: SimTrafficVehicle[] = [];
  private readonly world: WorldDefinition;
  private readonly portals: PortalSim;
  private readonly grapple: GrappleSystem;
  private readonly events: EventBus;

  private readonly padCooldowns = new Map<string, number>();
  private readonly padWasInside = new Set<string>();
  private trafficBumpCooldown = 0;

  constructor(
    world: WorldDefinition,
    portals: PortalSim,
    grapple: GrappleSystem,
    events: EventBus,
  ) {
    this.world = world;
    this.portals = portals;
    this.grapple = grapple;
    this.events = events;
    this.initTraffic();
  }

  private initTraffic(): void {
    this.vehicles.length = 0;
    let idx = 0;
    for (const lane of this.world.trafficLanes) {
      const span = lane.maxPos - lane.minPos;
      for (let k = 0; k < lane.count; k++) {
        const isBus = k % 4 === 0;
        const startPos = lane.minPos + ((k + 0.5) / lane.count) * span;
        this.vehicles.push({
          id: `${lane.id}_${k}_${idx++}`,
          isBus,
          axis: lane.axis,
          laneOffset: lane.laneOffset,
          y: lane.y,
          minPos: lane.minPos,
          maxPos: lane.maxPos,
          pos: startPos,
          speed: lane.dir * (isBus ? 15 : 22 + (k % 3) * 4),
          halfW: isBus ? BALANCE.traversal.trafficBusHalfW : BALANCE.traversal.trafficCarHalfW,
          halfL: isBus ? BALANCE.traversal.trafficBusHalfL : BALANCE.traversal.trafficCarHalfL,
          height: isBus ? BALANCE.traversal.trafficBusH : BALANCE.traversal.trafficCarH,
        });
      }
    }
  }

  public reset(): void {
    this.padCooldowns.clear();
    this.padWasInside.clear();
    this.trafficBumpCooldown = 0;
    this.initTraffic();
  }

  /** Step 8: Swept player portal crossing with threaded-rope preservation and anti-reentry. */
  public stepPlayerPortals(player: PlayerState, tick: number): boolean {
    if (!this.portals.arePaired() || player.portalCooldown > 0) return false;

    const prevTorso: Vec3 = {
      x: player.prevPosition.x,
      y: player.prevPosition.y + 1.0,
      z: player.prevPosition.z,
    };
    const nextTorso: Vec3 = {
      x: player.position.x,
      y: player.position.y + 1.0,
      z: player.position.z,
    };

    const crossBlue = isCrossingPortalSwept(prevTorso, nextTorso, player.velocity, this.portals.blue);
    const crossOrange = !crossBlue.crossing
      ? isCrossingPortalSwept(prevTorso, nextTorso, player.velocity, this.portals.orange)
      : { crossing: false, t: 0, hitPoint: nextTorso };

    if (!crossBlue.crossing && !crossOrange.crossing) {
      // Clear lastExitedPortal once player has moved clearly away from both portals
      if (player.lastExitedPortal) {
        const last = this.portals.getPortal(player.lastExitedPortal);
        const dx = nextTorso.x - last.position.x;
        const dy = nextTorso.y - last.position.y;
        const dz = nextTorso.z - last.position.z;
        if (dx * dx + dy * dy + dz * dz > 5.0) {
          player.lastExitedPortal = null;
        }
      }
      return false;
    }

    const entry = crossBlue.crossing ? this.portals.blue : this.portals.orange;
    const exit = crossBlue.crossing ? this.portals.orange : this.portals.blue;
    const crossingT = crossBlue.crossing ? crossBlue.t : crossOrange.t;
    const stepDist = Math.hypot(
      nextTorso.x - prevTorso.x,
      nextTorso.y - prevTorso.y,
      nextTorso.z - prevTorso.z,
    );
    const remainingDist = Math.max(0, (1 - crossingT) * stepDist);

    const prevMode = player.mode;
    const result = computePortalTeleportRigid(
      nextTorso,
      player.velocity,
      player.yaw,
      entry,
      exit,
      {
        entityRadius: BALANCE.player.radius,
        verticalFootOffset: 0.9,
        remainingDistance: remainingDist,
      },
    );

    player.position.x = result.position.x;
    player.position.y = result.position.y;
    player.position.z = result.position.z;
    player.prevPosition.x = result.position.x;
    player.prevPosition.y = result.position.y;
    player.prevPosition.z = result.position.z;
    player.velocity.x = result.velocity.x;
    player.velocity.y = result.velocity.y;
    player.velocity.z = result.velocity.z;
    player.yaw = result.yaw;

    player.portalCooldown = BALANCE.portal.cooldown;
    player.lastExitedPortal = exit.color;
    player.postPortalTimer = BALANCE.portal.postPortalWindow;
    player.flags.postPortalWindow = true;
    player.grounded = false;
    player.airJumpsLeft = 1;

    // Attempt to thread active swing rope through the portal pair (real Portal Swing — fixes D07!)
    let ropeThreaded = false;
    if (player.swinging) {
      ropeThreaded = this.grapple.onPlayerPortalTraversed(player, entry, exit, tick);
    }

    // Brief authoritative mode notification for PortalTransit
    const nextMode = player.swinging ? 'SWING' : 'AIR';
    if (prevMode !== 'PORTAL_TRANSIT') {
      this.events.emit({
        type: 'player.mode_changed',
        tick,
        from: prevMode,
        to: 'PORTAL_TRANSIT',
        speed: result.speedOut,
      });
    }
    player.mode = nextMode;
    this.events.emit({
      type: 'player.mode_changed',
      tick,
      from: 'PORTAL_TRANSIT',
      to: nextMode,
      speed: result.speedOut,
    });

    const flingAwarded = this.portals.tryConsumeFlingBonus(result.flung);

    this.events.emit({
      type: 'portal.traversed',
      tick,
      entityKind: 'player',
      entryColor: entry.color,
      exitColor: exit.color,
      entryPos: { ...entry.position },
      exitPos: { ...exit.position },
      speedIn: result.speedIn,
      speedOut: result.speedOut,
      flung: flingAwarded,
      ropeThreaded,
    });

    return true;
  }

  /** Step 9: Jump pads (edge-triggered), kinematic street traffic, and abyss recovery. */
  public stepEnvironment(
    player: PlayerState,
    dt: number,
    tick: number,
    damageSink: TraversalDamageSink,
  ): void {
    // 1. Update pad cooldowns & test edge-triggered activation (fixes D03)
    for (const [id, cd] of this.padCooldowns) {
      const next = cd - dt;
      if (next <= 0) this.padCooldowns.delete(id);
      else this.padCooldowns.set(id, next);
    }

    for (let i = 0; i < this.world.jumpPads.length; i++) {
      const jp = this.world.jumpPads[i];
      const dx = player.position.x - jp.x;
      const dz = player.position.z - jp.z;
      const dy = Math.abs(player.position.y - jp.y);
      const inside =
        dy < BALANCE.traversal.jumpPadVerticalTol && dx * dx + dz * dz <= jp.radius * jp.radius;

      if (inside) {
        const wasInside = this.padWasInside.has(jp.id);
        const onCooldown = (this.padCooldowns.get(jp.id) ?? 0) > 0;
        if (!wasInside && !onCooldown) {
          this.padWasInside.add(jp.id);
          this.padCooldowns.set(jp.id, BALANCE.traversal.jumpPadCooldown);
          player.velocity.y = Math.max(player.velocity.y, jp.boostY);
          player.velocity.x += jp.boostDirX;
          player.velocity.z += jp.boostDirZ;
          // Respect speed cap
          const spd = vecLength(player.velocity);
          if (spd > BALANCE.movement.maxSpeedCap) {
            const s = BALANCE.movement.maxSpeedCap / spd;
            player.velocity.x *= s;
            player.velocity.y *= s;
            player.velocity.z *= s;
          }
          player.grounded = false;
          player.airJumpsLeft = 1;
          this.events.emit({
            type: 'traversal.jump_pad',
            tick,
            padId: jp.id,
            position: { x: jp.x, y: jp.y, z: jp.z },
            boostY: jp.boostY,
          });
        }
      } else {
        this.padWasInside.delete(jp.id);
      }
    }

    // 2. Advance deterministic street traffic & resolve solid kinematic push-out + knockback (no damage)
    this.trafficBumpCooldown = Math.max(0, this.trafficBumpCooldown - dt);
    const pr = BALANCE.player.radius;
    const ph = player.sliding ? BALANCE.player.slideHeight : BALANCE.player.standHeight;

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      v.pos += v.speed * dt;
      if (v.speed > 0 && v.pos > v.maxPos) v.pos = v.minPos;
      else if (v.speed < 0 && v.pos < v.minPos) v.pos = v.maxPos;

      const vx = v.axis === 'x' ? v.pos : v.laneOffset;
      const vz = v.axis === 'z' ? v.pos : v.laneOffset;
      const halfX = v.axis === 'x' ? v.halfL : v.halfW;
      const halfZ = v.axis === 'z' ? v.halfL : v.halfW;

      if (
        player.position.x + pr > vx - halfX &&
        player.position.x - pr < vx + halfX &&
        player.position.z + pr > vz - halfZ &&
        player.position.z - pr < vz + halfZ &&
        player.position.y + ph > v.y &&
        player.position.y < v.y + v.height
      ) {
        // Push player cleanly out of the vehicle volume
        const ox1 = player.position.x + pr - (vx - halfX);
        const ox2 = vx + halfX - (player.position.x - pr);
        const oz1 = player.position.z + pr - (vz - halfZ);
        const oz2 = vz + halfZ - (player.position.z - pr);
        const pushX = ox1 < ox2 ? -ox1 : ox2;
        const pushZ = oz1 < oz2 ? -oz1 : oz2;
        const topDist = v.y + v.height - player.position.y;

        if (topDist <= 0.65 && player.velocity.y <= 2) {
          // Riding smoothly on top of a car/bus roof!
          player.position.y = v.y + v.height;
          if (player.velocity.y < 0) player.velocity.y = 0;
          player.grounded = true;
        } else {
          if (Math.abs(pushX) <= Math.abs(pushZ)) {
            player.position.x += pushX;
          } else {
            player.position.z += pushZ;
          }
          if (this.trafficBumpCooldown <= 0) {
            this.trafficBumpCooldown = BALANCE.traversal.trafficCooldown;
            const kbX =
              v.axis === 'x'
                ? Math.sign(v.speed) * BALANCE.traversal.trafficKnockbackSpeed
                : Math.sign(pushX || 1) * BALANCE.traversal.trafficKnockbackSpeed * 0.7;
            const kbZ =
              v.axis === 'z'
                ? Math.sign(v.speed) * BALANCE.traversal.trafficKnockbackSpeed
                : Math.sign(pushZ || 1) * BALANCE.traversal.trafficKnockbackSpeed * 0.7;
            player.velocity.x = kbX;
            player.velocity.y = Math.max(player.velocity.y, BALANCE.traversal.trafficKnockbackUp);
            player.velocity.z = kbZ;
            player.grounded = false;
            this.events.emit({
              type: 'traversal.traffic_bump',
              tick,
              vehicleId: v.id,
              position: { x: vx, y: v.y + 1.0, z: vz },
              knockback: { x: kbX, y: BALANCE.traversal.trafficKnockbackUp, z: kbZ },
            });
          }
        }
      }
    }

    // 3. Abyss recovery
    if (player.position.y < BALANCE.traversal.abyssKillY) {
      this.grapple.release(player, 'abyss', tick);
      player.position.x = player.lastSafePos.x;
      player.position.y = player.lastSafePos.y + 1.2;
      player.position.z = player.lastSafePos.z;
      player.prevPosition.x = player.position.x;
      player.prevPosition.y = player.position.y;
      player.prevPosition.z = player.position.z;
      player.velocity.x = 0;
      player.velocity.y = 4;
      player.velocity.z = 0;
      this.events.emit({
        type: 'traversal.abyss_recovery',
        tick,
        position: { ...player.position },
      });
      damageSink.applyEnvironmentDamage(
        BALANCE.traversal.abyssDamage,
        { x: player.position.x, y: player.position.y - 5, z: player.position.z },
        tick,
      );
    }
  }
}
