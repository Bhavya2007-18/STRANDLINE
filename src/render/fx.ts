import * as THREE from 'three';
import type { Match } from '../sim/match';
import type { V3 } from '../sim/types';
import { clothMaps } from './fabric';
import { TEAM_COLOR } from './doll';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), D = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; spin: number; drag: number; fall: number }

/** A fixed pool of tumbling scraps drawn in one call. */
class Bits {
  readonly mesh: THREE.InstancedMesh; private readonly list: (Bit | null)[]; private next = 0;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private readonly n: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, n); this.mesh.frustumCulled = false; this.list = Array(n).fill(null);
    for (let i = 0; i < n; i++) { this.mesh.setMatrixAt(i, HIDE); this.mesh.setColorAt(i, C.set(0xffffff)); }
  }
  add(b: Bit, tint: number): void { const i = this.next; this.next = (i + 1) % this.n; this.list[i] = b; this.mesh.setColorAt(i, C.set(tint)); this.mesh.instanceColor!.needsUpdate = true; }
  update(dt: number): void {
    for (let i = 0; i < this.n; i++) {
      const b = this.list[i]; if (!b) continue;
      b.life -= dt; if (b.life <= 0) { this.list[i] = null; this.mesh.setMatrixAt(i, HIDE); continue; }
      const k = Math.exp(-b.drag * dt); b.vx *= k; b.vz *= k; b.vy = b.vy * k - b.fall * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const t = b.life / b.max, s = b.size * Math.min(1, t * 3);
      M.compose(P.set(b.x, b.y, b.z), Q.setFromAxisAngle(D.set(Math.sin(i), Math.cos(i * 2), Math.sin(i * 3)).normalize(), b.spin * (b.max - b.life)), S.setScalar(s)); this.mesh.setMatrixAt(i, M);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Fx {
  readonly group = new THREE.Group();
  private readonly fluff: Bits; private readonly buttons: Bits; private readonly scraps: Bits;
  private readonly needles: THREE.InstancedMesh; private readonly discs: THREE.InstancedMesh; private readonly stuck: THREE.InstancedMesh; private stuckAt = 0;
  private readonly ropes: THREE.Mesh[] = []; private readonly own: { dispose(): void }[] = [];

  constructor(private readonly reduced: () => boolean) {
    const soft = new THREE.MeshStandardMaterial({ roughness: 1 }), shiny = new THREE.MeshStandardMaterial({ roughness: 0.35 });
    this.fluff = new Bits(new THREE.IcosahedronGeometry(1, 1), soft, 320); this.buttons = new Bits(new THREE.CylinderGeometry(1, 1, 0.35, 12), shiny, 90); this.scraps = new Bits(new THREE.BoxGeometry(1, 0.08, 1.6), soft, 160);
    const glow = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.needles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.035, 1, 6).rotateX(Math.PI / 2), glow, 160); this.discs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 10), glow, 260);
    this.stuck = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 5).translate(0, 0.1, 0), shiny, 220);
    for (const m of [this.needles, this.discs, this.stuck]) { m.frustumCulled = false; for (let i = 0; i < m.count; i++) { m.setMatrixAt(i, HIDE); m.setColorAt(i, C.set(0xffffff)); } }
    const ropeGeo = new THREE.CylinderGeometry(0.045, 0.045, 1, 8, 1, true).translate(0, 0.5, 0), maps = clothMaps('thread');
    for (let i = 0; i < 20; i++) { // two lengths each, for threads that run through an eyelet
      const t = maps.map.clone(); t.needsUpdate = true; const mat = new THREE.MeshStandardMaterial({ map: t, color: i < 10 ? 0xffb1a6 : 0xa9c8ff, roughness: 0.6, emissive: i < 10 ? 0x7a1f1a : 0x1c3f8a, emissiveIntensity: 0.5 });
      const r = new THREE.Mesh(ropeGeo, mat); r.visible = false; r.castShadow = true; r.frustumCulled = false; this.ropes.push(r); this.group.add(r); this.own.push(t, mat);
    }
    this.group.add(this.fluff.mesh, this.buttons.mesh, this.scraps.mesh, this.needles, this.discs, this.stuck);
    this.own.push(soft, shiny, glow, ropeGeo); for (const m of [this.fluff.mesh, this.buttons.mesh, this.scraps.mesh, this.needles, this.discs, this.stuck]) this.own.push(m.geometry, m);
  }

  private burst(pool: Bits, p: V3, n: number, speed: number, size: number, tints: number[], o: { up?: number; life?: number; fall?: number; drag?: number } = {}): void {
    if (this.reduced()) n = Math.ceil(n * 0.4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), s = speed * (0.35 + Math.random() * 0.75), life = (o.life ?? 0.9) * (0.6 + Math.random() * 0.7);
      pool.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * r * s, vy: u * s + (o.up ?? 1.5), vz: Math.sin(a) * r * s, life, max: life, size: size * (0.5 + Math.random()), spin: (Math.random() - 0.5) * 16, drag: o.drag ?? 2.2, fall: o.fall ?? 7 }, tints[i % tints.length]);
    }
  }
  impact(p: V3, n: V3, weapon: number): void {
    this.burst(this.fluff, p, weapon === 2 ? 7 : 2, 2, 0.05, [0xfff6e4], { life: 0.45 });
    if (weapon === 1) { this.burst(this.buttons, p, 1, 3, 0.07, [0xffd35c, 0xff7a4d, 0x7fd8c4], { life: 0.7, fall: 16 }); return; }
    const i = this.stuckAt; this.stuckAt = (i + 1) % this.stuck.count;
    D.set(n.x + Math.random() * 0.5 - 0.25, n.y + Math.random() * 0.5 - 0.25, n.z + Math.random() * 0.5 - 0.25).normalize();
    this.stuck.setMatrixAt(i, M.compose(P.set(p.x, p.y, p.z), Q.setFromUnitVectors(UP, D), S.setScalar(weapon === 2 ? 2.2 : 1))); this.stuck.instanceMatrix.needsUpdate = true;
  }
  hurt(p: V3, team: number, shield: boolean): void { this.burst(this.fluff, p, shield ? 2 : 4, 3, 0.07, shield ? [0xc9d2e4] : [0xfff6e4], { life: 0.6 }); if (!shield) this.burst(this.scraps, p, 1, 3, 0.07, [TEAM_COLOR[team]], { life: 0.7 }); }
  unravel(p: V3, team: number): void {
    const c = { x: p.x, y: p.y + 1, z: p.z };
    this.burst(this.fluff, c, 46, 6.5, 0.17, [0xffffff, 0xfff1d6], { life: 1.5, drag: 2.8, fall: 4 }); this.burst(this.scraps, c, 22, 7, 0.15, [TEAM_COLOR[team], 0x3b3358, TEAM_COLOR[team]], { life: 1.7, drag: 1.6 }); this.burst(this.buttons, c, 6, 6, 0.09, [0x17122b, 0xffd35c], { life: 2, drag: 0.4, fall: 16, up: 4 });
  }
  puff(p: V3, n: number, size = 0.1, tint = 0xfff6e4): void { this.burst(this.fluff, p, n, 2.6, size, [tint], { life: 0.6, up: 0.6, fall: 1 }); }
  sparkle(p: V3, tint: number): void { this.burst(this.scraps, { x: p.x, y: p.y + 1, z: p.z }, 16, 5, 0.09, [tint, 0xffffff], { life: 0.9, up: 3 }); }

  /** `hands` gives the world position each fighter's thread starts from. */
  update(m: Match, alpha: number, dt: number, hands: (id: number, out: THREE.Vector3) => void): void {
    this.fluff.update(dt); this.buttons.update(dt); this.scraps.update(dt);
    let n = 0, d = 0;
    for (const s of m.shots) {
      P.set(s.prev.x + (s.pos.x - s.prev.x) * alpha, s.prev.y + (s.pos.y - s.prev.y) * alpha, s.prev.z + (s.pos.z - s.prev.z) * alpha);
      D.set(s.vel.x, s.vel.y, s.vel.z).normalize(); Q.setFromUnitVectors(S.set(0, 0, 1), D);
      const age = (s.weapon === 1 ? 0.26 : 0.9) - s.life, near = s.owner === 0 && age < 0.025 && !s.crossed; // keep our own shots out of the lens
      const tint = s.flair === 'threaded' ? 0xffe27a : s.team ? 0x8fbcff : 0xff9c90;
      if (s.weapon === 1) { if (d < this.discs.count) { this.discs.setMatrixAt(d, near ? HIDE : M.compose(P, Q, S.setScalar(1))); this.discs.setColorAt(d++, C.set(tint)); } }
      else if (n < this.needles.count) { this.needles.setMatrixAt(n, near ? HIDE : M.compose(P, Q, S.set(s.weapon === 2 ? 2 : 1, s.weapon === 2 ? 2 : 1, s.weapon === 2 ? 6 : 2.4))); this.needles.setColorAt(n++, C.set(tint)); }
    }
    for (const [mesh, count] of [[this.needles, n], [this.discs, d]] as const) { const before = mesh.userData.n ?? 0; for (let i = count; i < before; i++) mesh.setMatrixAt(i, HIDE); mesh.userData.n = count; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    const from = new THREE.Vector3(), to = new THREE.Vector3();
    for (const a of m.actors) {
      const i = a.team * 10 + (a.id % 5) * 2, one = this.ropes[i], two = this.ropes[i + 1];
      one.visible = two.visible = false;
      if (!a.rope || !a.alive) continue;
      hands(a.id, from); const t = a.rope.thread;
      const thin = a.isBot ? 1 : 0.4; // our own thread starts right by the lens
      if (!t) this.line(one, from, to.set(a.rope.anchor.x, a.rope.anchor.y, a.rope.anchor.z), thin);
      else { this.line(one, from, to.set(t.exit.pos.x, t.exit.pos.y, t.exit.pos.z), thin); this.line(two, from.set(t.entry.pos.x, t.entry.pos.y, t.entry.pos.z), to.set(t.real.x, t.real.y, t.real.z)); }
    }
  }
  private line(r: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, thick = 1): void {
    D.subVectors(b, a); const l = D.length(); if (l < 0.01) return;
    r.visible = true; r.position.copy(a); r.quaternion.setFromUnitVectors(UP, D.divideScalar(l)); r.scale.set(thick, l, thick);
    const t = (r.material as THREE.MeshStandardMaterial).map!; t.repeat.set(0.4, l * 1.4);
  }
  dispose(): void { this.group.removeFromParent(); for (const o of this.own) o.dispose(); }
}
