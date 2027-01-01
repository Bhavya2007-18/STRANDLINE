import * as THREE from 'three';
import type { Actor, WeaponId } from '../sim/types';
import { ClothMesh, clothMaps, type Cloth } from './fabric';

export const TEAM_COLOR = [0xe5423b, 0x2f74ea] as const;
const TEAM_DARK = [0x8f2530, 0x1f3f95] as const;
const CLOTH_SKIN = [0xf3d9b8, 0xb98058, 0xe9b98f, 0x7d5138, 0xf6e6cf];
const YARN = [0x3a2a24, 0xe2a33a, 0xc9532f, 0x1f1a2a, 0xd9c8a4];

type Parts = { soft: ClothMesh; spin?: ClothMesh; hard: ClothMesh };
const T = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

/** Builds a weapon pointing down -Z with the grip at the origin. `spin` turns as it fires. */
export function weaponParts(id: WeaponId, team: 0 | 1, soft: Cloth = 'wood', hard: Cloth = 'metal'): Parts {
  const s = new ClothMesh(soft), h = new ClothMesh(hard), spin = new ClothMesh('thread'), dye = TEAM_COLOR[team];
  const half = Math.PI / 2, oak = 0xb9793f, steel = 0xdfe6f2, brass = 0xf0b84a;
  if (id === 0) {
    s.box(-0.035, -0.045, -0.3, 0.035, 0.035, 0.2, oak, 0.02).box(-0.028, -0.17, 0.02, 0.028, -0.03, 0.1, oak, 0.02).box(-0.03, -0.1, 0.16, 0.03, 0.03, 0.36, oak, 0.025);
    h.add(new THREE.CylinderGeometry(0.016, 0.012, 0.62, 10).rotateX(-half), steel, T(0, 0.012, -0.5)).add(new THREE.TorusGeometry(0.03, 0.009, 8, 16), steel, T(0, 0.012, -0.8)).box(-0.042, -0.02, -0.2, 0.042, 0.008, -0.12, brass, 0.01);
    spin.add(new THREE.CylinderGeometry(0.036, 0.036, 0.07, 20, 1, true).rotateZ(half), dye, undefined, [3, 0.6]);
    for (const x of [-0.042, 0.042]) spin.add(new THREE.CylinderGeometry(0.048, 0.048, 0.014, 20).rotateZ(half), 0xf0cf9a, T(x, 0, 0), [0.2, 0.2]);
  } else if (id === 1) {
    s.box(-0.045, -0.05, -0.18, 0.045, 0.05, 0.16, oak, 0.03).box(-0.03, -0.19, 0.03, 0.03, -0.03, 0.12, oak, 0.02).box(-0.032, -0.1, 0.14, 0.032, 0.03, 0.34, oak, 0.025);
    h.add(new THREE.CylinderGeometry(0.095, 0.045, 0.34, 20, 1, true).rotateX(-half), brass, T(0, 0.01, -0.34)).add(new THREE.CylinderGeometry(0.09, 0.04, 0.33, 20, 1, true).rotateX(-half).scale(-1, 1, 1), 0x3a2a24, T(0, 0.01, -0.34)).add(new THREE.TorusGeometry(0.095, 0.012, 8, 24), brass, T(0, 0.01, -0.51));
    spin.add(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 24), dye, undefined, [0.3, 0.3]).add(new THREE.TorusGeometry(0.075, 0.014, 8, 24).rotateX(half), dye, T(0, 0.025, 0), [0.3, 0.3]);
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) spin.add(new THREE.CylinderGeometry(0.014, 0.014, 0.06, 10), 0x211a3d, T(a * 0.027, 0, b * 0.027), [0.1, 0.1]);
  } else {
    s.add(new THREE.CapsuleGeometry(0.04, 0.3, 6, 14).rotateX(half), oak, T(0, 0, 0.08), [0.3, 0.3]).box(-0.028, -0.16, 0.05, 0.028, -0.02, 0.12, oak, 0.02);
    h.add(new THREE.CylinderGeometry(0.004, 0.022, 0.95, 12).rotateX(-half), steel, T(0, 0.01, -0.6)).add(new THREE.TorusGeometry(0.04, 0.012, 8, 20).scale(0.6, 1, 1).rotateY(half), steel, T(0, 0.06, 0.0)).add(new THREE.CylinderGeometry(0.046, 0.046, 0.05, 16).rotateX(half), brass, T(0, 0, -0.12));
    spin.add(new THREE.CylinderGeometry(0.044, 0.044, 0.1, 18, 1, true).rotateX(half), dye, undefined, [2, 0.6]);
  }
  return { soft: s, hard: h, spin };
}
export const SPIN_AT: Record<WeaponId, [number, number, number]> = { 0: [0, 0.078, -0.06], 1: [0, 0.085, -0.02], 2: [0, 0, -0.02] };

/** Dyed-cloth material with a team-coloured edge glow so fighters stand out from scenery. */
function dollMaterial(team: 0 | 1): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ ...clothMaps('felt'), vertexColors: true, roughness: 0.9, transparent: false });
  const rim = { value: new THREE.Color(team ? 0x5f9bff : 0xff6a5c) };
  m.onBeforeCompile = (s) => {
    s.uniforms.rim = rim;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rim;')
      .replace('#include <opaque_fragment>', 'outgoingLight += rim * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.2) * 0.85;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'doll';
  return m;
}

function build(f: (c: ClothMesh) => void): THREE.BufferGeometry { const c = new ClothMesh('felt'); f(c); return c.geometry(); }

export class Doll {
  readonly root = new THREE.Group();
  readonly hand = new THREE.Object3D();
  private readonly body = new THREE.Group(); private readonly torso: THREE.Mesh; private readonly head: THREE.Mesh;
  private readonly arms: THREE.Mesh[] = []; private readonly legs: THREE.Mesh[] = []; private readonly tail: THREE.Mesh;
  private readonly guns: THREE.Mesh[] = [];
  private readonly mat: THREE.MeshStandardMaterial;
  private stride = 0; private kick = 0; private lean = 0; private squash = 1; private tuck = 0;
  private readonly tag: THREE.Sprite | null;

  constructor(readonly actor: Actor, showTag: boolean) {
    const team = actor.team, dye = TEAM_COLOR[team], deep = TEAM_DARK[team], skin = CLOTH_SKIN[actor.id % 5], yarn = YARN[(actor.id * 2 + team) % 5], look = actor.id % 5;
    this.mat = dollMaterial(team);
    const uv: [number, number] = [0.5, 0.5], half = Math.PI / 2;
    const mesh = (g: THREE.BufferGeometry, parent: THREE.Object3D): THREE.Mesh => { const m = new THREE.Mesh(g, this.mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
    this.root.add(this.body);
    this.torso = mesh(build((c) => {
      c.add(new THREE.CapsuleGeometry(0.26, 0.26, 8, 18).scale(1, 1, 0.86), dye, T(0, 0.26, 0), uv);
      for (const y of [0.1, 0.4]) c.add(new THREE.TorusGeometry(0.262, 0.018, 6, 24).rotateX(half).scale(1, 1, 0.87), 0xfff1d6, T(0, y, 0), uv);
      for (const y of [0.18, 0.28]) c.add(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12).rotateX(half), 0xffd35c, T(0, y, -0.225), uv);
      c.add(new THREE.CapsuleGeometry(0.16, 0.14, 6, 12), deep, T(0, 0.28, 0.23), uv).add(new THREE.TorusGeometry(0.2, 0.065, 8, 20).rotateX(half), deep, T(0, 0.55, 0), uv);
    }), this.body);
    this.torso.position.y = 0.72;
    this.head = mesh(build((c) => {
      c.add(new THREE.SphereGeometry(0.29, 22, 16).scale(1, 0.95, 0.95), skin, T(0, 0.2, 0), uv);
      for (const x of [-0.1, 0.1]) c.add(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 16).rotateX(half), 0x17122b, T(x, 0.23, -0.262, 0, x * -1.1), uv).add(new THREE.SphereGeometry(0.014, 6, 6), 0xffffff, T(x + 0.016, 0.25, -0.283), uv);
      for (let i = -2; i <= 2; i++) c.add(new THREE.BoxGeometry(0.02, 0.04, 0.012), 0x8a3b3b, T(i * 0.032, 0.1 + Math.abs(i) * 0.008, -0.258), uv);
      for (const x of [-0.18, 0.18]) c.add(new THREE.SphereGeometry(0.045, 8, 6).scale(1, 0.7, 0.35), 0xf08a8a, T(x, 0.15, -0.21, 0, x * -1.6), uv);
      const cap = (k: number, r = 0.305) => new THREE.SphereGeometry(r, 22, 10, 0, Math.PI * 2, 0, Math.PI * k);
      if (look === 0) c.add(cap(0.46), dye, T(0, 0.22, 0.01), uv).add(new THREE.TorusGeometry(0.295, 0.045, 8, 24).rotateX(half), 0xfff1d6, T(0, 0.25, 0.01), uv).add(new THREE.IcosahedronGeometry(0.1, 1), 0xfff1d6, T(0, 0.56, 0.01), uv);
      else if (look === 1) { c.add(cap(0.5), yarn, T(0, 0.21, 0.03, 0.25), uv); for (const x of [-0.24, 0.24]) c.add(new THREE.SphereGeometry(0.13, 12, 10), yarn, T(x, 0.44, 0.03), uv).add(new THREE.TorusGeometry(0.07, 0.026, 6, 14), dye, T(x * 0.8, 0.37, 0.02, half, 0.4), uv); }
      else if (look === 2) c.add(new THREE.CylinderGeometry(0.22, 0.31, 0.3, 24), 0xc3cad8, T(0, 0.43, 0.01), uv).add(new THREE.SphereGeometry(0.22, 20, 8, 0, 7, 0, half).scale(1, 0.5, 1), 0xc3cad8, T(0, 0.58, 0.01), uv).add(new THREE.TorusGeometry(0.315, 0.03, 8, 24).rotateX(half), dye, T(0, 0.29, 0.01), uv);
      else if (look === 3) { c.add(cap(0.48), yarn, T(0, 0.21, 0.02, 0.2), uv); for (const x of [-0.12, 0.12]) c.add(new THREE.CapsuleGeometry(0.06, 0.26, 6, 12).scale(1, 1, 0.5), dye, T(x, 0.62, 0.02, 0, 0, -x * 1.6), uv).add(new THREE.CapsuleGeometry(0.032, 0.2, 4, 8).scale(1, 1, 0.5), 0xffd9d0, T(x, 0.62, -0.015, 0, 0, -x * 1.6), uv); }
      else { for (let i = 0; i < 7; i++) { const a = -0.9 + i * 0.36; c.add(new THREE.SphereGeometry(0.085, 10, 8), yarn, T(0, 0.21 + Math.cos(a) * 0.3, Math.sin(a) * 0.3), uv); } c.add(new THREE.TorusGeometry(0.29, 0.03, 8, 24).rotateX(half), dye, T(0, 0.3, 0), uv); }
    }), this.torso);
    this.head.position.y = 0.6;
    for (const k of [-1, 1]) {
      const arm = mesh(build((c) => c.add(new THREE.CapsuleGeometry(0.08, 0.26, 6, 12), dye, T(0, -0.17, 0), uv).add(new THREE.SphereGeometry(0.095, 12, 10), skin, T(0, -0.41, 0), uv).add(new THREE.TorusGeometry(0.082, 0.025, 6, 14).rotateX(half), 0xfff1d6, T(0, -0.32, 0), uv)), this.torso);
      arm.position.set(k * 0.31, 0.47, 0); this.arms.push(arm);
      const leg = mesh(build((c) => c.add(new THREE.CapsuleGeometry(0.1, 0.34, 6, 12), 0x3b3358, T(0, -0.28, 0), uv).add(new THREE.SphereGeometry(0.13, 12, 10).scale(1, 0.75, 1.4), deep, T(0, -0.62, -0.04), uv).add(new THREE.TorusGeometry(0.11, 0.025, 6, 14).rotateX(half), 0xfff1d6, T(0, -0.5, 0), uv)), this.body);
      leg.position.set(k * 0.13, 0.74, 0); this.legs.push(leg);
    }
    this.tail = mesh(build((c) => c.add(new THREE.BoxGeometry(0.13, 0.5, 0.03).translate(0, -0.25, 0), dye, T(-0.05, 0, 0, 0, 0, -0.12), uv).add(new THREE.BoxGeometry(0.11, 0.4, 0.03).translate(0, -0.2, 0), deep, T(0.06, 0, 0.01, 0, 0, 0.15), uv)), this.torso);
    this.tail.position.set(0, 0.55, 0.2);
    for (const w of [0, 1, 2] as WeaponId[]) {
      const p = weaponParts(w, team, 'felt', 'felt'), g = new THREE.Group(), at = SPIN_AT[w];
      const a = mesh(p.soft.geometry(), g); mesh(p.hard.geometry(), a); mesh(p.spin!.geometry(), a).position.set(...at);
      this.arms[1].add(a); a.position.set(0, -0.44, -0.02); a.rotation.x = -half; a.scale.setScalar(1.15); this.guns.push(a);
    }
    this.hand.position.y = -0.45; this.arms[0].add(this.hand);
    this.tag = showTag ? nameTag(actor.name, team) : null;
    if (this.tag) { this.tag.position.y = 2.25; this.root.add(this.tag); }
  }

  shot(): void { this.kick = 1; }
  landed(): void { this.squash = 0.72; }

  update(pos: THREE.Vector3, now: number, dt: number, mine: boolean): void {
    const a = this.actor, v = a.vel, sp = Math.hypot(v.x, v.z), k = 1 - Math.exp(-14 * dt), mode = a.mode;
    this.root.visible = a.alive; if (!a.alive) return;
    this.root.position.copy(pos); this.root.rotation.y = a.yaw;
    const veil = a.powers.moth > 0, fade = veil ? (mine ? 0.4 : 0.13) : 1;
    if (this.mat.transparent !== veil) { this.mat.transparent = veil; this.mat.needsUpdate = true; }
    this.mat.opacity = fade; for (const c of [this.torso, this.head]) c.castShadow = !veil;
    if (this.tag) this.tag.visible = true;
    this.stride += sp * dt * 1.05; this.kick *= Math.exp(-16 * dt); this.squash += (1 - this.squash) * Math.min(1, dt * 11);
    const s = Math.sin(a.yaw), c = Math.cos(a.yaw), fwd = (-v.x * s - v.z * c) / 13, side = (v.x * c - v.z * s) / 13;
    const run = mode === 'ground' ? Math.min(1, sp / 11) : 0, ph = this.stride, L = this.legs, A = this.arms;
    const ease = (o: THREE.Object3D, x: number, z = 0): void => { o.rotation.x += (x - o.rotation.x) * k; o.rotation.z += (z - o.rotation.z) * k; };
    const air = mode === 'air' ? 1 : 0;
    this.tuck += ((mode === 'slide' ? 1 : 0) - this.tuck) * k;
    if (mode === 'slide') { ease(L[0], 1.5, -0.1); ease(L[1], 1.15, 0.15); }
    else if (mode === 'swing') { ease(L[0], -0.5 + Math.sin(now * 3) * 0.2); ease(L[1], -0.15 + Math.sin(now * 3 + 1) * 0.2); }
    else if (air) { ease(L[0], v.y > 0 ? 0.9 : 0.35); ease(L[1], v.y > 0 ? -0.5 : -0.25); }
    else { const q = mode === 'wall' ? 1 : run; L[0].rotation.x = Math.sin(ph) * 0.95 * q * Math.sign(fwd || 1); L[1].rotation.x = -Math.sin(ph) * 0.95 * q * Math.sign(fwd || 1); L[0].rotation.z = L[1].rotation.z = 0; }
    this.lean += ((mode === 'wall' && a.wallN ? (a.wallN.x * c - a.wallN.z * s) * -0.32 : -side * 0.16) - this.lean) * k;
    this.body.rotation.set(mode === 'slide' ? 0.55 : mode === 'swing' ? -fwd * 0.28 : -fwd * 0.14, 0, this.lean);
    this.body.position.y = -this.tuck * 0.52 + Math.abs(Math.sin(ph)) * 0.06 * run; this.body.scale.set(2 - this.squash, this.squash, 2 - this.squash);
    this.head.rotation.x = a.pitch * 0.7 - this.body.rotation.x * 0.8; this.head.rotation.z = -this.lean * 0.6;
    // right arm aims, left arm steadies the gun or holds the thread
    A[1].rotation.set(Math.PI / 2 + a.pitch - this.body.rotation.x + this.kick * 0.25, 0.12, 0);
    if (a.rope) {
      const d = new THREE.Vector3(a.rope.anchor.x - pos.x, a.rope.anchor.y - pos.y - 1.2, a.rope.anchor.z - pos.z).normalize(), lx = d.x * c - d.z * s, lz = d.x * s + d.z * c;
      A[0].quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(lx, d.y, lz));
    } else A[0].rotation.set(Math.PI / 2 + a.pitch - this.body.rotation.x - 0.25, -0.55, 0);
    this.tail.rotation.x = -0.25 - Math.min(1.15, sp * 0.055 + Math.max(0, -v.y) * 0.05) + Math.sin(now * 9 + a.id) * 0.1;
    this.guns.forEach((g, i) => { g.visible = i === a.weapon; });
  }
  setTag(on: boolean): void { if (this.tag) this.tag.visible = on; }
  dispose(): void { this.root.removeFromParent(); this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.mat.dispose(); if (this.tag) { this.tag.material.map?.dispose(); this.tag.material.dispose(); } }
}

function nameTag(name: string, team: 0 | 1): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d')!; g.font = '700 30px "Hanken Grotesk Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(244, g.measureText(name).width + 40);
  g.fillStyle = team ? '#2f74ea' : '#d93a34'; g.beginPath(); g.roundRect(128 - w / 2, 10, w, 44, 10); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.setLineDash([6, 4]); g.beginPath(); g.roundRect(133 - w / 2, 15, w - 10, 34, 6); g.stroke();
  g.fillStyle = '#fff'; g.fillText(name, 128, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, sizeAttenuation: false, toneMapped: false }));
  s.scale.set(0.17, 0.0425, 1); s.renderOrder = 20;
  return s;
}
