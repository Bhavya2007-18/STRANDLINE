import type { PlayerState, Vec3 } from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import { clamp, getLookDirectionInto, vecNormalizeInPlace } from '../../core/math';
import type { EnemyManager } from '../enemies/EnemyManager';
import type { SpatialIndex } from '../world/SpatialIndex';
import type { ProjectileSystem } from './ProjectileSystem';
import type { StyleSystem } from './StyleSystem';

const _lookDir: Vec3 = { x: 0, y: 0, z: 0 };
const _shotDir: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * Authoritative Kinetic Carbine Weapon System (Step 10 of the 120 Hz fixed loop).
 * - Owns magazine, fire cooldown, reload timer
 * - Computes aim convergence via SpatialIndex + EnemyManager (zero mesh raycasts — fixes D23)
 * - Captures ShotStyleContext from StyleSystem at fire time
 */
export class WeaponSystem {
  public shootCooldown = 0;
  private muzzleWorldHint: Vec3 | null = null;
  private reducedMotion = false;

  private readonly spatial: SpatialIndex;
  private readonly enemies: EnemyManager;
  private readonly style: StyleSystem;
  private readonly projectiles: ProjectileSystem;
  private readonly events: EventBus;

  constructor(
    spatial: SpatialIndex,
    enemies: EnemyManager,
    style: StyleSystem,
    projectiles: ProjectileSystem,
    events: EventBus,
  ) {
    this.spatial = spatial;
    this.enemies = enemies;
    this.style = style;
    this.projectiles = projectiles;
    this.events = events;
  }

  public reset(): void {
    this.shootCooldown = 0;
    this.muzzleWorldHint = null;
  }

  /** Optional read-only visual muzzle position hint supplied by Presentation each frame. */
  public setMuzzleHint(pos: Readonly<Vec3> | null): void {
    if (!pos) {
      this.muzzleWorldHint = null;
      return;
    }
    if (!this.muzzleWorldHint) {
      this.muzzleWorldHint = { x: pos.x, y: pos.y, z: pos.z };
    } else {
      this.muzzleWorldHint.x = pos.x;
      this.muzzleWorldHint.y = pos.y;
      this.muzzleWorldHint.z = pos.z;
    }
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  public startReload(player: PlayerState, tick: number): boolean {
    if (player.reloading || player.ammo >= player.maxAmmo || player.mode === 'DEAD') {
      return false;
    }
    player.reloading = true;
    player.flags.reloading = true;
    player.reloadTimer = BALANCE.weapon.reloadDuration;
    this.events.emit({ type: 'weapon.reload_started', tick });
    return true;
  }

  public step(
    player: PlayerState,
    wantsFire: boolean,
    wantsReload: boolean,
    dt: number,
    tick: number,
  ): void {
    this.shootCooldown = Math.max(0, this.shootCooldown - dt);
    player.flags.firing = false;

    if (wantsReload) {
      this.startReload(player, tick);
    }

    if (player.reloading) {
      player.reloadTimer -= dt;
      if (player.reloadTimer <= 0) {
        player.reloading = false;
        player.flags.reloading = false;
        player.reloadTimer = 0;
        player.ammo = player.maxAmmo;
        this.events.emit({ type: 'weapon.reload_finished', tick, ammo: player.ammo });
      }
      return;
    }

    if (wantsFire && this.shootCooldown <= 0 && player.mode !== 'DEAD') {
      this.fire(player, tick);
    }
  }

  private fire(player: PlayerState, tick: number): void {
    if (player.ammo <= 0) {
      this.startReload(player, tick);
      return;
    }

    player.ammo -= 1;
    player.flags.firing = true;
    this.shootCooldown = BALANCE.weapon.fireInterval;

    // Capture authoritative ShotStyleContext at fire time
    const shotContext = this.style.captureShotContext(player);

    const eyePos: Vec3 = {
      x: player.position.x,
      y: player.position.y + player.eyeHeight,
      z: player.position.z,
    };
    getLookDirectionInto(player.yaw, player.pitch, _lookDir);

    // Headless aim convergence: nearest of SpatialIndex solid hit or EnemyManager hit-volume hit
    const maxRange = BALANCE.weapon.maxAimRange;
    const solidHit = this.spatial.raycastSolids(eyePos, _lookDir, maxRange);
    const enemyHit = this.enemies.raycastEnemies(eyePos, _lookDir, solidHit.hit ? solidHit.t : maxRange);

    const aimPoint: Vec3 = enemyHit.hit
      ? enemyHit.point
      : solidHit.hit
        ? solidHit.point
        : {
            x: eyePos.x + _lookDir.x * maxRange,
            y: eyePos.y + _lookDir.y * maxRange,
            z: eyePos.z + _lookDir.z * maxRange,
          };

    // Use visual muzzle hint when close to player eye; fallback to eyePos in headless tests
    let spawnOrigin: Vec3 = eyePos;
    if (this.muzzleWorldHint) {
      const dx = this.muzzleWorldHint.x - eyePos.x;
      const dy = this.muzzleWorldHint.y - eyePos.y;
      const dz = this.muzzleWorldHint.z - eyePos.z;
      if (dx * dx + dy * dy + dz * dz < 4.0) {
        spawnOrigin = { ...this.muzzleWorldHint };
      }
    }

    _shotDir.x = aimPoint.x - spawnOrigin.x;
    _shotDir.y = aimPoint.y - spawnOrigin.y;
    _shotDir.z = aimPoint.z - spawnOrigin.z;
    vecNormalizeInPlace(_shotDir);

    const spd = BALANCE.weapon.projectileSpeed;
    this.projectiles.spawn({
      fromPlayer: true,
      isBossWave: false,
      pos: spawnOrigin,
      vel: { x: _shotDir.x * spd, y: _shotDir.y * spd, z: _shotDir.z * spd },
      damage: BALANCE.weapon.baseDamage, // Raw base damage — DamageSystem applies movementMod & rounds once!
      damageType: 'kinetic',
      radius: BALANCE.weapon.projectileRadius,
      shotContext,
      tick,
    });

    // Subtle predictable camera recoil pitch kick
    const kickScale = this.reducedMotion ? BALANCE.weapon.recoilPitchReducedScale : 1.0;
    player.pitch = clamp(
      player.pitch + BALANCE.weapon.recoilPitch * kickScale,
      -Math.PI * 0.47,
      Math.PI * 0.47,
    );

    this.events.emit({
      type: 'weapon.fired',
      tick,
      ammo: player.ammo,
      styleContext: shotContext,
      origin: { ...spawnOrigin },
      direction: { ..._shotDir },
    });

    if (player.ammo <= 0) {
      this.startReload(player, tick);
    }
  }
}
