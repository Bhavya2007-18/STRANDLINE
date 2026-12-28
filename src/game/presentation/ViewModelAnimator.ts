import * as THREE from 'three';
import { BALANCE } from '../core/balance';
import type { EventBus } from '../core/EventBus';
import { vecLength } from '../core/math';
import type { ViewModelRig } from '../entityBuilder';
import type { PortalSim } from '../sim/traversal/PortalSim';
import type { GameSettings, PlayerState, Vec3 } from '../types';

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _quatA = new THREE.Quaternion();

/**
 * Presentation Viewmodel & Threaded Web-Swing Cable Animator.
 * Renders two-segment rope (`worldAnchor -> entryPortal`, `exitPortal -> hand`) during real Portal Swing!
 */
export class ViewModelAnimator {
  public recoilOffset = 0;
  public muzzleFlashTimer = 0;
  public portalClawKick = 0;
  public swayYawVel = 0;
  public swayPitchVel = 0;
  public lastPortalColor: 'blue' | 'orange' = 'blue';

  private readonly viewModel: ViewModelRig;
  private readonly scene: THREE.Scene;
  private readonly cableSeg1: THREE.Mesh;
  private readonly cableSeg2: THREE.Mesh;
  private readonly anchorHalo: THREE.Mesh;
  private settings: GameSettings;
  private unsubs: Array<() => void> = [];

  constructor(
    scene: THREE.Scene,
    viewModel: ViewModelRig,
    settings: GameSettings,
    events: EventBus,
  ) {
    this.scene = scene;
    this.viewModel = viewModel;
    this.settings = settings;

    const webGeo = new THREE.CylinderGeometry(0.034, 0.012, 1, 8);
    const webMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    this.cableSeg1 = new THREE.Mesh(webGeo, webMat);
    this.cableSeg1.visible = false;
    this.cableSeg2 = new THREE.Mesh(webGeo, webMat);
    this.cableSeg2.visible = false;
    scene.add(this.cableSeg1, this.cableSeg2);

    this.anchorHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.095, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    this.anchorHalo.visible = false;
    scene.add(this.anchorHalo);

    this.unsubs.push(
      events.subscribePresentation('weapon.fired', () => {
        this.recoilOffset = Math.min(0.16, this.recoilOffset + 0.088);
        this.muzzleFlashTimer = 0.048;
      }),
      events.subscribePresentation('portal.bolt_fired', (ev) => {
        this.portalClawKick = 1.0;
        this.lastPortalColor = ev.color;
        const hex = ev.color === 'blue' ? 0x0ea5e9 : 0xf97316;
        this.viewModel.portalCoreMat.color.setHex(hex);
        this.viewModel.portalCoreMat.emissive.setHex(hex);
      }),
    );
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = settings;
  }

  public addLookSway(yawDelta: number, pitchDelta: number): void {
    if (this.settings.reducedMotion) return;
    this.swayYawVel = THREE.MathUtils.clamp(this.swayYawVel - yawDelta * 0.25, -0.045, 0.045);
    this.swayPitchVel = THREE.MathUtils.clamp(this.swayPitchVel - pitchDelta * 0.22, -0.035, 0.035);
  }

  public hideCables(): void {
    this.cableSeg1.visible = false;
    this.cableSeg2.visible = false;
    this.anchorHalo.visible = false;
  }

  public reset(): void {
    this.recoilOffset = 0;
    this.muzzleFlashTimer = 0;
    this.portalClawKick = 0;
    this.swayYawVel = 0;
    this.swayPitchVel = 0;
    this.hideCables();
  }

  private orientSegment(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    const dist = a.distanceTo(b);
    if (dist < 0.05) {
      mesh.visible = false;
      return;
    }
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.scale.set(1, dist, 1);
    _vecC.copy(b).sub(a).normalize();
    _quatA.setFromUnitVectors(_upVec, _vecC);
    mesh.quaternion.copy(_quatA);
    mesh.visible = true;
  }

  public update(
    player: Readonly<PlayerState>,
    portals: PortalSim,
    camera: THREE.PerspectiveCamera,
    landDipOffset: number,
    dt: number,
  ): { muzzleWorld: Vec3; portalEmitterWorld: Vec3 } {
    this.recoilOffset = Math.max(0, this.recoilOffset - dt * 0.78);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    this.portalClawKick = Math.max(0, this.portalClawKick - dt * 3.4);

    const swayDecay = Math.exp(-12 * dt);
    this.swayYawVel *= swayDecay;
    this.swayPitchVel *= swayDecay;

    const flashActive = this.muzzleFlashTimer > 0;
    this.viewModel.muzzleFlash.visible = flashActive;
    this.viewModel.muzzleLight.intensity = flashActive ? 4.5 : 0;
    if (flashActive) {
      this.viewModel.muzzleFlash.rotation.z += dt * 42;
    }

    const speed = vecLength(player.velocity);
    const bobAmp =
      player.grounded && !player.sliding && !this.settings.reducedMotion
        ? Math.min(1, speed / 12)
        : 0;
    const bobX = Math.cos(player.stridePhase) * 0.011 * bobAmp;
    const bobY = Math.abs(Math.sin(player.stridePhase)) * 0.014 * bobAmp;

    const reloadProgress = player.reloading
      ? 1 - Math.max(0, player.reloadTimer) / BALANCE.weapon.reloadDuration
      : 0;
    const reloadArc = Math.sin(reloadProgress * Math.PI);
    const reloadDip = player.reloading ? -0.14 * reloadArc : 0;
    const magDropY = player.reloading
      ? -0.18 * Math.sin(Math.min(1, reloadProgress * 1.4) * Math.PI)
      : 0;
    this.viewModel.magazineGroup.position.y = -0.095 + magDropY;

    const sprintTilt = player.sprinting ? -0.14 : 0;

    this.viewModel.gunGroup.position.set(
      0.28 + bobX + this.swayYawVel * 0.55,
      -0.24 - bobY + reloadDip + this.swayPitchVel * 0.45 - landDipOffset * 0.2,
      -0.46 + this.recoilOffset,
    );
    this.viewModel.gunGroup.rotation.set(
      this.recoilOffset * 1.4 - (player.reloading ? 0.48 * reloadArc : 0),
      this.swayYawVel * 0.8 + sprintTilt,
      player.sliding ? -0.18 : player.reloading ? 0.25 * reloadArc : 0,
    );
    this.viewModel.boltCarrier.position.z =
      0.02 + this.recoilOffset * 0.85 + (reloadProgress > 0.78 ? (1 - reloadProgress) * 0.25 : 0);

    this.viewModel.blueCoilMat.emissiveIntensity = portals.blue.active ? 2.0 : 0.25;
    this.viewModel.orangeCoilMat.emissiveIntensity = portals.orange.active ? 2.0 : 0.25;

    // Left-Arm Tri-Claw Portal Emitter
    const kick = this.portalClawKick;
    const clawFlare = Math.sin(kick * Math.PI) * 0.52;
    this.viewModel.portalCore.rotation.z += dt * (2.6 + kick * 16);
    this.viewModel.portalCore.rotation.x += dt * (1.8 + kick * 10);
    this.viewModel.portalCore.scale.setScalar(1 + Math.sin(kick * Math.PI) * 0.45);
    for (const claw of this.viewModel.portalClaws) {
      claw.rotation.y = -clawFlare;
    }

    const leftActive = player.swinging || kick > 0.02;
    const targetLeftY = leftActive ? -0.22 : -0.31;
    const targetLeftZ = -0.44 + Math.sin(kick * Math.PI) * 0.095;
    const armDamp = 1 - Math.exp(-16 * dt);
    this.viewModel.leftArmGroup.position.x = -0.32 - bobX * 0.8 + this.swayYawVel * 0.45;
    this.viewModel.leftArmGroup.position.y +=
      (targetLeftY - bobY * 0.7 - this.viewModel.leftArmGroup.position.y) * armDamp;
    this.viewModel.leftArmGroup.position.z +=
      (targetLeftZ - this.viewModel.leftArmGroup.position.z) * armDamp;
    this.viewModel.leftArmGroup.rotation.x = Math.sin(kick * Math.PI) * 0.24;
    this.viewModel.portalCoreMat.emissiveIntensity = 1.4 + kick * 2.4;

    camera.updateMatrixWorld(true);
    this.viewModel.muzzlePoint.getWorldPosition(_vecB);
    const muzzleWorld: Vec3 = { x: _vecB.x, y: _vecB.y, z: _vecB.z };

    this.viewModel.portalEmitterPoint.getWorldPosition(_vecA);
    const portalEmitterWorld: Vec3 = { x: _vecA.x, y: _vecA.y, z: _vecA.z };

    // Taut 3D Web-Swing Tether (single segment normally, TWO segments when threaded through portals!)
    if (player.swinging && player.swingAnchor) {
      if (
        player.ropeThreaded &&
        player.threadedWorldAnchor &&
        player.threadedEntryColor &&
        player.threadedExitColor &&
        portals.arePaired()
      ) {
        const exitP = portals.getPortal(player.threadedExitColor);
        const entryP = portals.getPortal(player.threadedEntryColor);

        // Segment 1: hand -> exit portal center
        _vecB.set(exitP.position.x, exitP.position.y, exitP.position.z);
        this.orientSegment(this.cableSeg1, _vecA, _vecB);

        // Segment 2: entry portal center -> original world anchor
        _vecA.set(entryP.position.x, entryP.position.y, entryP.position.z);
        _vecB.set(
          player.threadedWorldAnchor.x,
          player.threadedWorldAnchor.y,
          player.threadedWorldAnchor.z,
        );
        this.orientSegment(this.cableSeg2, _vecA, _vecB);

        this.anchorHalo.position.copy(_vecB);
        this.anchorHalo.lookAt(camera.position);
        this.anchorHalo.visible = true;
      } else {
        _vecB.set(player.swingAnchor.x, player.swingAnchor.y, player.swingAnchor.z);
        this.orientSegment(this.cableSeg1, _vecA, _vecB);
        this.cableSeg2.visible = false;
        this.anchorHalo.position.copy(_vecB);
        this.anchorHalo.lookAt(camera.position);
        this.anchorHalo.visible = true;
      }
    } else {
      this.hideCables();
    }

    return { muzzleWorld, portalEmitterWorld };
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.scene.remove(this.cableSeg1, this.cableSeg2, this.anchorHalo);
    this.cableSeg1.geometry.dispose();
    (this.cableSeg1.material as THREE.Material).dispose();
    this.anchorHalo.geometry.dispose();
    (this.anchorHalo.material as THREE.Material).dispose();
  }
}
