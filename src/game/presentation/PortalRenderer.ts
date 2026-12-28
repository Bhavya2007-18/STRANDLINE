import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import { buildPortalMesh, type PortalMeshRig } from '../entityBuilder';
import type { PortalSim } from '../sim/traversal/PortalSim';
import type { ProceduralTextureSet } from '../textures';
import type { PortalState } from '../types';

// Reusable scratch math objects (zero GC per frame)
const _pPosA = new THREE.Vector3();
const _pPosB = new THREE.Vector3();
const _pMatA = new THREE.Matrix4();
const _pMatB = new THREE.Matrix4();
const _pMatInvA = new THREE.Matrix4();
const _pFlipY = new THREE.Matrix4().makeRotationY(Math.PI);
const _pCamMat = new THREE.Matrix4();
const _pLook = new THREE.Vector3();
const _pNormal = new THREE.Vector3();
const _pQuatA = new THREE.Quaternion();
const _pQuatB = new THREE.Quaternion();
const _pUnitScale = new THREE.Vector3(1, 1, 1);
const _frustum = new THREE.Frustum();
const _projScreenMat = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const _clipPlaneWorld = new THREE.Plane();
const _clipPlaneCam = new THREE.Plane();
const _clipVec4 = new THREE.Vector4();
const _qCorner = new THREE.Vector4();
const _invProj = new THREE.Matrix4();

/**
 * Applies Eric Lengyel's oblique near-plane clipping modification to a perspective projection matrix
 * so geometry sitting behind the destination portal plane never occludes the rendered portal view.
 */
function applyObliqueNearPlane(
  projMatrix: THREE.Matrix4,
  planeNormalCam: THREE.Vector3,
  planeDistCam: number,
): void {
  _clipVec4.set(planeNormalCam.x, planeNormalCam.y, planeNormalCam.z, planeDistCam);
  _invProj.copy(projMatrix).invert();

  _qCorner.set(
    Math.sign(_clipVec4.x),
    Math.sign(_clipVec4.y),
    1.0,
    1.0,
  );
  _qCorner.applyMatrix4(_invProj);

  const dot = _clipVec4.dot(_qCorner);
  if (dot <= 1e-4) return;

  const scale = 2.0 / dot;
  const e = projMatrix.elements;
  e[2] = _clipVec4.x * scale;
  e[6] = _clipVec4.y * scale;
  e[10] = _clipVec4.z * scale + 1.0;
  e[14] = _clipVec4.w * scale;
}

/**
 * Presentation-only Portal Renderer split cleanly from PortalSim.
 * - Syncs portal meshes and flight bolt strictly from PortalSim state
 * - Renders live destination views with oblique near-plane clipping & off-screen frustum culling
 * - Never mutates gameplay state (gameplay is 100% independent of render targets)
 */
export class PortalRenderer {
  public readonly blueRig: PortalMeshRig;
  public readonly orangeRig: PortalMeshRig;

  private readonly scene: THREE.Scene;
  private readonly boltMesh: THREE.Mesh;
  private blueShock = 0;
  private orangeShock = 0;
  private shaderTime = 0;

  private renderViewsEnabled = false;
  private texSize = 256;
  private blueRT: THREE.WebGLRenderTarget | null = null;
  private orangeRT: THREE.WebGLRenderTarget | null = null;
  private readonly portalCamera: THREE.PerspectiveCamera;
  private renderFrameToggle = 0;
  private unsubs: Array<() => void> = [];

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet, events: EventBus) {
    this.scene = scene;
    this.blueRig = buildPortalMesh('blue', textures);
    this.orangeRig = buildPortalMesh('orange', textures);
    scene.add(this.blueRig.group);
    scene.add(this.orangeRig.group);

    this.boltMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }),
    );
    this.boltMesh.visible = false;
    scene.add(this.boltMesh);

    this.portalCamera = new THREE.PerspectiveCamera(78, 0.88 / 1.24, 0.25, 4800);

    this.unsubs.push(
      events.subscribePresentation('portal.placed', (ev) => {
        const rig = ev.color === 'blue' ? this.blueRig : this.orangeRig;
        if (ev.byPlayer) {
          rig.group.scale.setScalar(0.15);
          if (ev.color === 'blue') this.blueShock = 1.0;
          else this.orangeShock = 1.0;
        } else {
          rig.group.scale.setScalar(1);
        }
      }),
    );
  }

  public configureRenderViews(enabled: boolean, texSize: number): void {
    this.renderViewsEnabled = enabled;
    this.texSize = texSize;

    if (!enabled) {
      this.blueRig.viewMesh.visible = false;
      this.orangeRig.viewMesh.visible = false;
      (this.blueRig.vortex.material as THREE.MeshBasicMaterial).opacity = 0.94;
      (this.orangeRig.vortex.material as THREE.MeshBasicMaterial).opacity = 0.94;
      return;
    }

    if (
      !this.blueRT ||
      !this.orangeRT ||
      this.blueRT.width !== texSize ||
      this.orangeRT.width !== texSize
    ) {
      this.blueRT?.dispose();
      this.orangeRT?.dispose();
      const opts: THREE.RenderTargetOptions = {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
      };
      this.blueRT = new THREE.WebGLRenderTarget(texSize, texSize, opts);
      this.orangeRT = new THREE.WebGLRenderTarget(texSize, texSize, opts);
      this.blueRig.viewMat.map = this.blueRT.texture;
      this.blueRig.viewMat.needsUpdate = true;
      this.orangeRig.viewMat.map = this.orangeRT.texture;
      this.orangeRig.viewMat.needsUpdate = true;
    }
  }

  public recreateRenderTargets(): void {
    if (!this.renderViewsEnabled) return;
    this.blueRT?.dispose();
    this.orangeRT?.dispose();
    this.blueRT = null;
    this.orangeRT = null;
    this.configureRenderViews(true, this.texSize);
  }

  private syncPortalRig(portal: Readonly<PortalState>, rig: PortalMeshRig): void {
    rig.group.visible = portal.active;
    if (!portal.active) return;

    rig.group.position.set(portal.position.x, portal.position.y, portal.position.z);
    _pLook.set(
      portal.position.x + portal.normal.x,
      portal.position.y + portal.normal.y,
      portal.position.z + portal.normal.z,
    );
    if (Math.abs(portal.normal.y) > 0.88) {
      rig.group.up.set(0, 0, -1);
    } else {
      rig.group.up.set(0, 1, 0);
    }
    rig.group.lookAt(_pLook);
    rig.group.updateMatrixWorld(true);
  }

  public update(simPortals: PortalSim, dt: number): void {
    this.syncPortalRig(simPortals.blue, this.blueRig);
    this.syncPortalRig(simPortals.orange, this.orangeRig);

    // Flight bolt animation driven strictly by PortalSim.bolt
    const bolt = simPortals.bolt;
    if (bolt.active) {
      const t = Math.min(1, bolt.progress);
      const x = THREE.MathUtils.lerp(bolt.start.x, bolt.target.x, t);
      const y = THREE.MathUtils.lerp(bolt.start.y, bolt.target.y, t);
      const z = THREE.MathUtils.lerp(bolt.start.z, bolt.target.z, t);
      (this.boltMesh.material as THREE.MeshBasicMaterial).color.setHex(
        bolt.color === 'blue' ? 0x0ea5e9 : 0xf97316,
      );
      this.boltMesh.position.set(x, y, z);
      this.boltMesh.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.7);
      this.boltMesh.visible = true;
    } else {
      this.boltMesh.visible = false;
    }

    this.shaderTime += dt;
    if (simPortals.blue.active) {
      this.blueRig.vortex.rotation.z += dt * 2.8;
      this.blueRig.rimHaloMat.uniforms.uTime.value = this.shaderTime;
      const s = this.blueRig.group.scale.x;
      if (s < 0.999) {
        this.blueRig.group.scale.setScalar(s + (1 - s) * (1 - Math.exp(-18 * dt)));
      }
      if (this.blueShock > 0) {
        this.blueShock = Math.max(0, this.blueShock - dt * 3.0);
        const sc = 1 + (1 - this.blueShock) * 0.95;
        this.blueRig.shockRing.scale.set(0.88 * sc, 1.24 * sc, 1);
        (this.blueRig.shockRing.material as THREE.MeshBasicMaterial).opacity = this.blueShock * 0.85;
      }
    }

    if (simPortals.orange.active) {
      this.orangeRig.vortex.rotation.z -= dt * 2.8;
      this.orangeRig.rimHaloMat.uniforms.uTime.value = this.shaderTime;
      const s = this.orangeRig.group.scale.x;
      if (s < 0.999) {
        this.orangeRig.group.scale.setScalar(s + (1 - s) * (1 - Math.exp(-18 * dt)));
      }
      if (this.orangeShock > 0) {
        this.orangeShock = Math.max(0, this.orangeShock - dt * 3.0);
        const sc = 1 + (1 - this.orangeShock) * 0.95;
        this.orangeRig.shockRing.scale.set(0.88 * sc, 1.24 * sc, 1);
        (this.orangeRig.shockRing.material as THREE.MeshBasicMaterial).opacity = this.orangeShock * 0.85;
      }
    }
  }

  public renderPortalViews(
    renderer: THREE.WebGLRenderer,
    mainCamera: THREE.PerspectiveCamera,
    viewModelRoot: THREE.Object3D,
    simPortals: PortalSim,
  ): void {
    const bothActive = simPortals.arePaired();
    if (!this.renderViewsEnabled || !bothActive || !this.blueRT || !this.orangeRT) {
      this.blueRig.viewMesh.visible = false;
      this.orangeRig.viewMesh.visible = false;
      (this.blueRig.vortex.material as THREE.MeshBasicMaterial).opacity = 0.94;
      (this.orangeRig.vortex.material as THREE.MeshBasicMaterial).opacity = 0.94;
      return;
    }

    this.blueRig.viewMesh.visible = true;
    this.orangeRig.viewMesh.visible = true;
    (this.blueRig.vortex.material as THREE.MeshBasicMaterial).opacity = 0.28;
    (this.orangeRig.vortex.material as THREE.MeshBasicMaterial).opacity = 0.28;

    mainCamera.updateMatrixWorld(true);
    _projScreenMat.multiplyMatrices(mainCamera.projectionMatrix, mainCamera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMat);

    const prevTarget = renderer.getRenderTarget();
    const prevShadows = renderer.shadowMap.enabled;
    const prevVmVisible = viewModelRoot.visible;

    renderer.shadowMap.enabled = false;
    viewModelRoot.visible = false;

    this.renderFrameToggle = (this.renderFrameToggle + 1) % 2;

    this.renderSinglePortalView(
      renderer,
      mainCamera,
      this.blueRig,
      this.orangeRig,
      this.blueRT,
      this.renderFrameToggle === 0,
    );
    this.renderSinglePortalView(
      renderer,
      mainCamera,
      this.orangeRig,
      this.blueRig,
      this.orangeRT,
      this.renderFrameToggle === 1,
    );

    viewModelRoot.visible = prevVmVisible;
    renderer.shadowMap.enabled = prevShadows;
    renderer.setRenderTarget(prevTarget);
  }

  private renderSinglePortalView(
    renderer: THREE.WebGLRenderer,
    mainCamera: THREE.PerspectiveCamera,
    entryRig: PortalMeshRig,
    exitRig: PortalMeshRig,
    targetRT: THREE.WebGLRenderTarget,
    forceEvenIfFar: boolean,
  ): void {
    entryRig.group.updateMatrixWorld(true);
    exitRig.group.updateMatrixWorld(true);
    entryRig.group.getWorldPosition(_pPosA);

    // Off-screen frustum culling: skip secondary render when portal is not visible
    _sphere.set(_pPosA, 2.6);
    if (!_frustum.intersectsSphere(_sphere)) return;

    const dist = _pPosA.distanceTo(mainCamera.position);
    if (dist > 220 && !forceEvenIfFar) return;

    entryRig.group.getWorldQuaternion(_pQuatA);
    _pMatA.compose(_pPosA, _pQuatA, _pUnitScale);

    exitRig.group.getWorldPosition(_pPosB);
    exitRig.group.getWorldQuaternion(_pQuatB);
    _pMatB.compose(_pPosB, _pQuatB, _pUnitScale);

    _pMatInvA.copy(_pMatA).invert();

    // Cam_portal = M_exit * R_y(PI) * M_entry^-1 * M_mainCam
    _pCamMat
      .copy(_pMatB)
      .multiply(_pFlipY)
      .multiply(_pMatInvA)
      .multiply(mainCamera.matrixWorld);

    _pCamMat.decompose(this.portalCamera.position, this.portalCamera.quaternion, _pUnitScale);
    _pUnitScale.set(1, 1, 1);

    this.portalCamera.fov = Math.min(82, mainCamera.fov);
    this.portalCamera.updateProjectionMatrix();
    this.portalCamera.updateMatrixWorld(true);

    // Apply oblique near-plane clipping aligned with the destination portal plane
    _pNormal.set(0, 0, 1).transformDirection(_pMatB).normalize();
    _clipPlaneWorld.setFromNormalAndCoplanarPoint(_pNormal, _pPosB);
    _clipPlaneCam.copy(_clipPlaneWorld).applyMatrix4(this.portalCamera.matrixWorldInverse);
    // Only apply oblique clip when camera sits behind exit plane facing into destination scene
    if (_clipPlaneCam.constant < -0.05 && _clipPlaneCam.normal.z < -0.05) {
      applyObliqueNearPlane(
        this.portalCamera.projectionMatrix,
        _clipPlaneCam.normal,
        _clipPlaneCam.constant,
      );
      this.portalCamera.projectionMatrixInverse
        .copy(this.portalCamera.projectionMatrix)
        .invert();
    }

    entryRig.group.visible = false;
    exitRig.group.visible = false;

    renderer.setRenderTarget(targetRT);
    renderer.clear();
    renderer.render(this.scene, this.portalCamera);

    entryRig.group.visible = true;
    exitRig.group.visible = true;
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.scene.remove(this.blueRig.group);
    this.scene.remove(this.orangeRig.group);
    this.scene.remove(this.boltMesh);
    this.blueRig.dispose();
    this.orangeRig.dispose();
    this.boltMesh.geometry.dispose();
    (this.boltMesh.material as THREE.Material).dispose();
    this.blueRT?.dispose();
    this.orangeRT?.dispose();
  }
}
