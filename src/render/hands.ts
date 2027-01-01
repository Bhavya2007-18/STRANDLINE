import * as THREE from 'three';
import type { Actor, WeaponId } from '../sim/types';
import { ClothMesh, sharedCloth } from './fabric';
import { SPIN_AT, TEAM_COLOR, weaponParts } from './doll';

/** First-person arms and weapon, drawn over the world in their own small scene. */
export class Hands {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
  private readonly rig = new THREE.Group(); private readonly left = new THREE.Group();
  private readonly guns: { g: THREE.Group; spin: THREE.Mesh }[] = [];
  private bob = 0; private kick = 0; private swap = 1; private shown: WeaponId = 0; private swayX = 0; private swayY = 0; private lastYaw = 0; private lastPitch = 0; private dip = 0; private reach = 0; private readonly own: THREE.BufferGeometry[] = [];
  private readonly key = new THREE.DirectionalLight(0xffffff, 2.4); private readonly fill = new THREE.HemisphereLight(0xffffff, 0x8a7a90, 1.6);

  constructor(team: 0 | 1) {
    this.key.position.set(0.6, 1, 0.7); this.scene.add(this.key, this.fill, this.rig, this.left); this.rig.scale.setScalar(0.92);
    const mesh = (c: ClothMesh, to: THREE.Object3D): THREE.Mesh => { const geo = c.geometry(); this.own.push(geo); const m = new THREE.Mesh(geo, sharedCloth(c.kind)); m.frustumCulled = false; to.add(m); return m; };
    const arm = (to: THREE.Object3D, hand: THREE.Vector3, elbow: THREE.Vector3): void => {
      const d = new THREE.Vector3().subVectors(elbow, hand), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), M = (k: number): THREE.Matrix4 => new THREE.Matrix4().compose(hand.clone().addScaledVector(d, k), q, new THREE.Vector3(1, 1, 1));
      const k = new ClothMesh('knit'), f = new ClothMesh('felt');
      k.add(new THREE.CylinderGeometry(0.06, 0.045, l, 18, 1, true), TEAM_COLOR[team], M(l / 2 + 0.05), [0.6, 0.6]); k.add(new THREE.TorusGeometry(0.046, 0.014, 8, 20).rotateX(Math.PI / 2), 0xfff1d6, M(0.055), [0.3, 0.3]);
      f.add(new THREE.SphereGeometry(0.052, 16, 12).scale(1, 1.15, 0.95), 0xf3d9b8, M(0), [0.2, 0.2]).add(new THREE.CapsuleGeometry(0.018, 0.035, 4, 8), 0xf3d9b8, new THREE.Matrix4().makeRotationZ(0.7).setPosition(hand.x - 0.045, hand.y + 0.02, hand.z - 0.015), [0.1, 0.1]);
      mesh(k, to); mesh(f, to);
    };
    for (const w of [0, 1, 2] as WeaponId[]) { const p = weaponParts(w, team), g = new THREE.Group(); mesh(p.soft, g); mesh(p.hard, g); const s = mesh(p.spin!, g); s.position.set(...SPIN_AT[w]); g.visible = w === 0; this.rig.add(g); this.guns.push({ g, spin: s }); }
    arm(this.rig, new THREE.Vector3(0.005, -0.1, 0.08), new THREE.Vector3(0.16, -0.36, 0.5));
    arm(this.left, new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.1, -0.3, 0.42));
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  }
  tint(sun: number, sky: number): void { this.key.color.set(sun); this.fill.color.set(sky); }
  shot(w: WeaponId): void { this.kick = w === 0 ? 0.45 : 1; }
  landed(v: number): void { this.dip = Math.min(1, v / 22); }

  update(a: Actor, dt: number, calm: boolean): void {
    const k = 1 - Math.exp(-13 * dt), sp = Math.hypot(a.vel.x, a.vel.z), move = a.mode === 'ground' || a.mode === 'wall' ? Math.min(1, sp / 12) : 0, amp = calm ? 0.25 : 1;
    this.bob += sp * dt * 0.95; this.kick *= Math.exp(-12 * dt); this.dip *= Math.exp(-8 * dt);
    let dy = a.yaw - this.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const dp = a.pitch - this.lastPitch; this.lastYaw = a.yaw; this.lastPitch = a.pitch;
    this.swayX += (Math.max(-0.07, Math.min(0.07, dy * 1.1)) * amp - this.swayX) * k; this.swayY += (Math.max(-0.05, Math.min(0.05, -dp * 1.1)) * amp - this.swayY) * k;
    if (a.weapon !== this.shown && this.swap >= 1) this.swap = 0;
    if (this.swap < 1) { const was = this.swap; this.swap = Math.min(1, this.swap + dt / 0.26); if (was < 0.5 && this.swap >= 0.5) { this.shown = a.weapon; this.guns.forEach((g, i) => { g.g.visible = i === a.weapon; }); } }
    const drop = Math.sin(this.swap * Math.PI) * 0.3, rel = a.reloadT > 0 ? Math.sin(Math.min(1, a.reloadT / 0.9) * Math.PI) : 0, slide = a.mode === 'slide' ? 1 : 0;
    this.rig.position.set(0.27 + Math.cos(this.bob) * 0.009 * move * amp + this.swayX, -0.235 - Math.abs(Math.sin(this.bob)) * 0.013 * move * amp - drop - rel * 0.1 - this.dip * 0.07 + this.swayY, -0.62 + this.kick * 0.075);
    this.rig.rotation.set(this.kick * 0.13 - rel * 0.75 - drop * 1.2, 0.05 + this.swayX * 1.6, rel * 0.5 + slide * 0.35 + this.swayX * 2);
    const g = this.guns[this.shown].spin; g.rotation[this.shown === 0 ? 'x' : this.shown === 1 ? 'y' : 'z'] += (this.kick * 26 + rel * 20) * dt;
    this.reach += ((a.rope ? 1 : 0) - this.reach) * k; const r = this.reach;
    this.left.position.set(0.235 - 0.55 * r + (this.rig.position.x - 0.27), -0.275 + 0.1 * r + (this.rig.position.y + 0.235) * (1 - r), -0.9 - 0.06 * r + this.kick * 0.06 * (1 - r)); this.left.rotation.set(0.25 + 0.5 * r, -0.12 + 0.25 * r, 0.1 - 0.3 * r);
    this.left.visible = this.shown !== 2 || r > 0.05;
  }
  dispose(): void { for (const g of this.own) g.dispose(); }
}
