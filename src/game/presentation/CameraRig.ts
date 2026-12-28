import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import { vecLength } from '../core/math';
import type { CinematicState, GameSettings, PlayerState, Vec3 } from '../types';

const _vecA = new THREE.Vector3();

/**
 * Presentation Camera Rig:
 * - Interpolated first-person pose (alpha), speed-based FOV, landing dip, portal pulse, trauma shake
 * - Respects reducedMotion and cameraShake accessibility settings
 * - Drives Title orbit and skippable Boss Intro / Overdrive cinematics
 */
export class CameraRig {
  public trauma = 0;
  public landDipOffset = 0;
  public portalFovPulse = 0;
  public titleOrbitTime = 0.58;

  private readonly camera: THREE.PerspectiveCamera;
  private settings: GameSettings;
  private unsubs: Array<() => void> = [];

  constructor(camera: THREE.PerspectiveCamera, settings: GameSettings, events: EventBus) {
    this.camera = camera;
    this.settings = settings;

    this.unsubs.push(
      events.subscribePresentation('player.landed', (ev) => {
        if (ev.impactSpeed > 4.5) {
          const scale = this.settings.reducedMotion ? 0.35 : 1.0;
          this.landDipOffset = Math.min(0.24, ev.impactSpeed * 0.011) * scale;
          this.addTrauma(Math.min(0.18, ev.impactSpeed * 0.008));
        }
      }),
      events.subscribePresentation('grapple.attached', () => this.addTrauma(0.12)),
      events.subscribePresentation('portal.bolt_fired', () => this.addTrauma(0.11)),
      events.subscribePresentation('portal.traversed', (ev) => {
        if (ev.entityKind === 'player') {
          this.addTrauma(0.24);
          if (!this.settings.reducedMotion) {
            this.portalFovPulse = 7.5;
          }
        }
      }),
      events.subscribePresentation('traversal.jump_pad', () => this.addTrauma(0.16)),
      events.subscribePresentation('traversal.traffic_bump', () => this.addTrauma(0.32)),
      events.subscribePresentation('weapon.fired', () => this.addTrauma(0.068)),
      events.subscribePresentation('player.damaged', () => this.addTrauma(0.42)),
      events.subscribePresentation('enemy.killed', (ev) => {
        this.addTrauma(ev.archetype === 'boss' ? 0.7 : 0.3);
      }),
      events.subscribePresentation('enemy.attack_executed', (ev) => {
        if (ev.archetype === 'boss' && ev.attack === 'skybeam') {
          this.addTrauma(0.42);
        }
      }),
      events.subscribePresentation('boss.phase_changed', () => this.addTrauma(0.55)),
    );
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = settings;
    this.camera.fov = settings.fov;
    this.camera.updateProjectionMatrix();
  }

  public reset(): void {
    this.trauma = 0;
    this.landDipOffset = 0;
    this.portalFovPulse = 0;
  }

  public addTrauma(amount: number): void {
    const scale = this.settings.reducedMotion
      ? this.settings.cameraShake * 0.25
      : this.settings.cameraShake;
    this.trauma = Math.min(1, this.trauma + amount * scale);
  }

  public updateTitleOrbit(dt: number): void {
    this.titleOrbitTime += dt * 0.12;
    const radius = 148;
    const camX = Math.sin(this.titleOrbitTime) * radius;
    const camZ = Math.cos(this.titleOrbitTime) * radius;
    const camY = 64 + Math.sin(this.titleOrbitTime * 1.2) * 14.0;
    this.camera.position.set(camX, camY, camZ);
    _vecA.set(-camZ, 0, camX).normalize();
    this.camera.lookAt(_vecA.x * 24, 34, -2 + _vecA.z * 24);
  }

  public updateCinematic(cinematic: Readonly<CinematicState>, bossPos: Readonly<Vec3> | null): void {
    const targetX = bossPos ? bossPos.x : 0;
    const targetY = bossPos ? bossPos.y + 3.0 : 18;
    const targetZ = bossPos ? bossPos.z : -2;
    const progress = cinematic.progress;

    if (cinematic.kind === 'boss_intro') {
      const ang = -0.65 + progress * 1.3;
      const dist = 24 - progress * 5;
      this.camera.position.set(
        targetX + Math.sin(ang) * dist,
        targetY - 3.5 + progress * 5.2,
        targetZ + Math.cos(ang) * dist,
      );
      this.camera.lookAt(targetX, targetY, targetZ);
    } else {
      const ang = progress * 0.9;
      const dist = 16 - progress * 3;
      this.camera.position.set(
        targetX + Math.sin(ang) * dist,
        targetY + 1.2,
        targetZ + Math.cos(ang) * dist,
      );
      this.camera.lookAt(targetX, targetY, targetZ);
    }
  }

  public updateFirstPerson(
    player: Readonly<PlayerState>,
    alpha: number,
    dt: number,
  ): { x: number; y: number; z: number } {
    const interpX = THREE.MathUtils.lerp(player.prevPosition.x, player.position.x, alpha);
    const interpY = THREE.MathUtils.lerp(player.prevPosition.y, player.position.y, alpha);
    const interpZ = THREE.MathUtils.lerp(player.prevPosition.z, player.position.z, alpha);

    this.landDipOffset *= Math.exp(-16 * dt);
    this.portalFovPulse *= Math.exp(-10 * dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.9);

    const speed = vecLength(player.velocity);
    const baseFov = this.settings.fov;
    const fovBoostMax = this.settings.reducedMotion ? 6 : 16;
    const targetFov = THREE.MathUtils.clamp(
      baseFov + Math.max(0, speed - 11.5) * 0.72 + this.portalFovPulse,
      baseFov,
      baseFov + fovBoostMax + 4,
    );
    if (Math.abs(this.camera.fov - targetFov) > 0.04) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-10 * dt));
      this.camera.updateProjectionMatrix();
    }

    const shake = this.trauma * this.trauma;
    const shakeX = (Math.random() * 2 - 1) * shake * 0.1;
    const shakeY = (Math.random() * 2 - 1) * shake * 0.1;
    const shakeRoll = (Math.random() * 2 - 1) * shake * 0.032;
    const rollScale = this.settings.reducedMotion ? 0.3 : 1.0;

    this.camera.position.set(
      interpX + shakeX,
      interpY + player.eyeHeight - this.landDipOffset + shakeY,
      interpZ,
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(player.pitch, player.yaw, player.roll * rollScale + shakeRoll);

    return { x: interpX, y: interpY, z: interpZ };
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
  }
}
