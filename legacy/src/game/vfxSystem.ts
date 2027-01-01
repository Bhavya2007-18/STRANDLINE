import * as THREE from 'three';
import type { Vec3 } from './types';

interface ParticleSlot {
  active: boolean;
  pos: Vec3;
  vel: Vec3;
  life: number;
  maxLife: number;
  size: number;
  gravityScale: number;
  colorHex: number;
}

interface ShockwaveSlot {
  active: boolean;
  life: number;
  maxLife: number;
  maxScale: number;
  mesh: THREE.Mesh;
}

interface LightningSlot {
  active: boolean;
  life: number;
  maxLife: number;
  line: THREE.Line;
}

interface DynamicFlashSlot {
  light: THREE.PointLight;
  life: number;
  maxDuration: number;
  maxIntensity: number;
}

const _vPos = new THREE.Vector3();
const _vScale = new THREE.Vector3();
const _qId = new THREE.Quaternion();
const _m4 = new THREE.Matrix4();
const _col = new THREE.Color();

/**
 * Zero-GC Pooled VFX System:
 * - Instanced spark/debris/smoke/energy particles (dynamic budget per graphics preset)
 * - Floating sunlit atmospheric dust/ember motes across Sky-Foundry Citadel
 * - Pooled expanding 3D shockwave rings
 * - Pooled jagged electrical lightning arcs (Boss Overdrive & critical hits)
 * - Pooled dynamic impact flash point lights
 */
export class VfxSystem {
  private scene: THREE.Scene;
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private particleBudget = 340;
  private readonly maxParticles = 420;

  private shockwaves: ShockwaveSlot[] = [];
  private lightnings: LightningSlot[] = [];
  private flashes: DynamicFlashSlot[] = [];

  private dustPoints: THREE.Points;
  private dustBasePositions: Float32Array;
  private dustEnabled = true;

  private disposablesGeo: THREE.BufferGeometry[] = [];
  private disposablesMat: THREE.Material[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // 1. Instanced Particle Pool
    const partGeo = new THREE.OctahedronGeometry(0.17, 0);
    const partMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.disposablesGeo.push(partGeo);
    this.disposablesMat.push(partMat);

    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, this.maxParticles);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        pos: { x: 0, y: -999, z: 0 },
        vel: { x: 0, y: 0, z: 0 },
        life: 0,
        maxLife: 1,
        size: 1,
        gravityScale: 1,
        colorHex: 0xffffff,
      });
      _m4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _m4);
      this.particleMesh.setColorAt(i, _col.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    scene.add(this.particleMesh);

    // 2. Pooled 3D Shockwave Rings
    const ringGeo = new THREE.RingGeometry(0.7, 1.0, 28);
    this.disposablesGeo.push(ringGeo);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.disposablesMat.push(mat);
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.shockwaves.push({
        active: false,
        life: 0,
        maxLife: 0.4,
        maxScale: 4,
        mesh,
      });
    }

    // 3. Pooled Electrical Lightning Arcs
    for (let i = 0; i < 10; i++) {
      const pts = new Float32Array(8 * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xff4d6d,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
      });
      this.disposablesGeo.push(geo);
      this.disposablesMat.push(mat);
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      scene.add(line);
      this.lightnings.push({ active: false, life: 0, maxLife: 0.14, line });
    }

    // 4. Pooled Dynamic Impact Point Lights
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0x38bdf8, 0, 14, 2);
      light.position.set(0, -999, 0);
      scene.add(light);
      this.flashes.push({ light, life: 0, maxDuration: 0.12, maxIntensity: 0 });
    }

    // 5. Floating Atmospheric Sunlit Motes / Pollen / Embers
    const dustCount = 220;
    const dustPos = new Float32Array(dustCount * 3);
    this.dustBasePositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const x = (Math.random() - 0.5) * 96;
      const y = 1 + Math.random() * 34;
      const z = (Math.random() - 0.5) * 96;
      dustPos[i * 3] = x;
      dustPos[i * 3 + 1] = y;
      dustPos[i * 3 + 2] = z;
      this.dustBasePositions[i * 3] = x;
      this.dustBasePositions[i * 3 + 1] = y;
      this.dustBasePositions[i * 3 + 2] = z;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xffecc2,
      size: 0.24,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposablesGeo.push(dustGeo);
    this.disposablesMat.push(dustMat);
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(this.dustPoints);
  }

  public configure(particleBudget: number, dustVisible: boolean): void {
    this.particleBudget = Math.max(60, Math.min(this.maxParticles, particleBudget));
    this.dustEnabled = dustVisible;
    this.dustPoints.visible = dustVisible;
  }

  public getActiveParticleCount(): number {
    let n = 0;
    for (let i = 0; i < this.particles.length; i++) {
      if (this.particles[i].active) n++;
    }
    return n;
  }

  public spawnParticles(
    origin: Vec3,
    count: number,
    colorHex: number,
    speed = 8,
    gravityScale = 1.0,
    sizeScale = 1.0,
  ): void {
    const budgetScale = this.particleBudget / 340;
    const actualCount = Math.max(2, Math.round(count * budgetScale));
    for (let i = 0; i < actualCount; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particleBudget;
      slot.active = true;
      slot.pos.x = origin.x;
      slot.pos.y = origin.y;
      slot.pos.z = origin.z;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI - Math.PI * 0.5;
      const mag = speed * (0.45 + Math.random() * 0.8);
      slot.vel.x = Math.cos(theta) * Math.cos(phi) * mag;
      slot.vel.y = Math.sin(phi) * mag + (gravityScale > 0 ? 2.4 : 1.0);
      slot.vel.z = Math.sin(theta) * Math.cos(phi) * mag;
      slot.maxLife = 0.26 + Math.random() * 0.4;
      slot.life = slot.maxLife;
      slot.size = (0.62 + Math.random() * 0.85) * sizeScale;
      slot.gravityScale = gravityScale;
      slot.colorHex = colorHex;
    }
  }

  public spawnSmoke(origin: Vec3, count = 6): void {
    this.spawnParticles(origin, count, 0x94a3b8, 3.2, -0.22, 1.85);
  }

  public spawnShockwave(
    origin: Vec3,
    colorHex: number,
    maxScale = 5.0,
    duration = 0.36,
    horizontal = false,
  ): void {
    const slot = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    slot.active = true;
    slot.maxLife = duration;
    slot.life = duration;
    slot.maxScale = maxScale;
    slot.mesh.position.set(origin.x, origin.y, origin.z);
    slot.mesh.scale.setScalar(0.4);
    if (horizontal) {
      slot.mesh.rotation.set(-Math.PI / 2, 0, 0);
    } else {
      slot.mesh.rotation.set(0, 0, 0);
    }
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.9;
    slot.mesh.visible = true;
  }

  public spawnLightningArc(
    from: Vec3,
    to: Vec3,
    colorHex = 0xff2e55,
    jitter = 0.9,
    duration = 0.14,
  ): void {
    const slot = this.lightnings.find((l) => !l.active) ?? this.lightnings[0];
    slot.active = true;
    slot.maxLife = duration;
    slot.life = duration;

    const attr = slot.line.geometry.attributes.position as THREE.BufferAttribute;
    const segments = 7;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const spread = i === 0 || i === segments ? 0 : jitter * Math.sin(t * Math.PI);
      const x = THREE.MathUtils.lerp(from.x, to.x, t) + (Math.random() - 0.5) * spread;
      const y = THREE.MathUtils.lerp(from.y, to.y, t) + (Math.random() - 0.5) * spread;
      const z = THREE.MathUtils.lerp(from.z, to.z, t) + (Math.random() - 0.5) * spread;
      attr.setXYZ(i, x, y, z);
    }
    attr.needsUpdate = true;

    const mat = slot.line.material as THREE.LineBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.95;
    slot.line.visible = true;
  }

  public spawnFlashLight(origin: Vec3, colorHex: number, intensity = 4.5, duration = 0.12): void {
    const slot = this.flashes.find((f) => f.life <= 0) ?? this.flashes[0];
    slot.light.color.setHex(colorHex);
    slot.light.position.set(origin.x, origin.y, origin.z);
    slot.light.intensity = intensity;
    slot.maxIntensity = intensity;
    slot.maxDuration = Math.max(0.02, duration);
    slot.life = slot.maxDuration;
  }

  public update(dt: number, elapsed: number, cameraPos: THREE.Vector3, bossOverdrive: boolean): void {
    // 1. Update Instanced Particles
    let anyUpdated = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyUpdated = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _m4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _m4);
        continue;
      }
      p.vel.y -= 14 * p.gravityScale * dt;
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      p.pos.z += p.vel.z * dt;
      const ratio = p.life / p.maxLife;
      const s = p.size * ratio;
      _vPos.set(p.pos.x, p.pos.y, p.pos.z);
      _vScale.set(s, s, s);
      _m4.compose(_vPos, _qId, _vScale);
      this.particleMesh.setMatrixAt(i, _m4);
      this.particleMesh.setColorAt(i, _col.setHex(p.colorHex));
    }
    if (anyUpdated) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    // 2. Update Shockwaves
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const prog = 1 - sw.life / sw.maxLife;
      const sc = 0.4 + prog * sw.maxScale;
      sw.mesh.scale.setScalar(sc);
      if (Math.abs(sw.mesh.rotation.x) < 0.1) {
        sw.mesh.lookAt(cameraPos);
      }
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.85;
    }

    // 3. Update Lightning Arcs
    for (const l of this.lightnings) {
      if (!l.active) continue;
      l.life -= dt;
      if (l.life <= 0) {
        l.active = false;
        l.line.visible = false;
        continue;
      }
      (l.line.material as THREE.LineBasicMaterial).opacity = (l.life / l.maxLife) * 0.95;
    }

    // 4. Update Impact Flash Lights
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life = Math.max(0, f.life - dt);
      f.light.intensity = f.life > 0 ? f.maxIntensity * (f.life / f.maxDuration) : 0;
    }

    // 5. Update Atmospheric Dust / Embers (wraps smoothly around camera across the 880m mega-citadel!)
    if (this.dustEnabled) {
      const attr = this.dustPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const speed = bossOverdrive ? 1.8 : 0.65;
      const span = 120;
      const half = span * 0.5;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = this.dustBasePositions[i];
        const by = this.dustBasePositions[i + 1];
        const bz = this.dustBasePositions[i + 2];
        const wx = bx + Math.sin(elapsed * 0.4 * speed + i) * 2.0;
        const wy = by + ((elapsed * (bossOverdrive ? 2.4 : 0.45) + i * 0.17) % 18);
        const wz = bz + Math.cos(elapsed * 0.35 * speed + i) * 2.0;
        arr[i] = cameraPos.x + ((((wx - cameraPos.x + half) % span) + span) % span) - half;
        arr[i + 1] = Math.max(
          1,
          cameraPos.y + ((((wy - cameraPos.y + 24) % 48) + 48) % 48) - 24,
        );
        arr[i + 2] = cameraPos.z + ((((wz - cameraPos.z + half) % span) + span) % span) - half;
      }
      attr.needsUpdate = true;
      (this.dustPoints.material as THREE.PointsMaterial).color.setHex(
        bossOverdrive ? 0xff7a59 : 0xffecc2,
      );
    }
  }

  public clearTransient(): void {
    for (let i = 0; i < this.particles.length; i++) {
      this.particles[i].active = false;
      _m4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _m4);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    for (const sw of this.shockwaves) {
      sw.active = false;
      sw.mesh.visible = false;
    }
    for (const l of this.lightnings) {
      l.active = false;
      l.line.visible = false;
    }
    for (const f of this.flashes) {
      f.life = 0;
      f.light.intensity = 0;
    }
  }

  public dispose(): void {
    this.scene.remove(this.particleMesh);
    this.particleMesh.dispose();
    this.scene.remove(this.dustPoints);
    for (const sw of this.shockwaves) this.scene.remove(sw.mesh);
    for (const l of this.lightnings) this.scene.remove(l.line);
    for (const f of this.flashes) this.scene.remove(f.light);
    for (const g of this.disposablesGeo) g.dispose();
    for (const m of this.disposablesMat) m.dispose();
  }
}
