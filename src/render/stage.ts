import * as THREE from 'three';
import type { Settings } from '../core/settings';
import { BODY } from '../sim/config';
import type { Match } from '../sim/match';
import type { SimEvent, V3 } from '../sim/types';
import { POWERS } from '../sim/config';
import { Doll } from './doll';
import { EyeletViews } from './eyelets';
import { Fx } from './fx';
import { Hands } from './hands';
import { WorldView } from './world';

const LEVELS = [{ ratio: 0.8, shadow: 0, live: 0 }, { ratio: 1, shadow: 2048, live: 1 }, { ratio: 1.5, shadow: 4096, live: 2 }];

/** Draws one match. Reads the simulation, never writes to it. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(95, 1, 0.05, 420);
  fps = 60; drawCalls = 0;
  private readonly scene = new THREE.Scene();
  private match: Match | null = null; private world: WorldView | null = null; private dolls: Doll[] = []; private fx: Fx | null = null; private eyes: EyeletViews | null = null; private hands: Hands | null = null;
  private eye: number = BODY.eye; private roll = 0; private dip = 0; private fov = 95; private w = 1; private h = 1; private level = 2; private scale = 1; private slow = 0; private quick = 0;
  private orbit = 0.6; private readonly deathAt = new THREE.Vector3(); private stepAt = 0;

  constructor(canvas: HTMLCanvasElement, private readonly s: () => Settings) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const r = this.renderer; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.06; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.autoClear = false; r.info.autoReset = false;
    this.applyQuality();
  }
  applyQuality(): void {
    const q = this.s().quality; if (q !== 'auto') { this.level = ['low', 'medium', 'high'].indexOf(q); this.scale = 1; }
    const L = LEVELS[this.level]; this.world?.setShadow(L.shadow); if (this.eyes) this.eyes.live = L.live; this.resize(this.w, this.h);
  }
  resize(w: number, h: number): void {
    this.w = Math.max(1, w); this.h = Math.max(1, h); this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LEVELS[this.level].ratio) * this.scale); this.renderer.setSize(this.w, this.h, false);
    for (const c of [this.camera, this.hands?.camera]) if (c) { c.aspect = this.w / this.h; c.updateProjectionMatrix(); }
  }
  load(m: Match): void {
    this.unload(); this.match = m;
    const L = m.map.look; this.scene.fog = new THREE.Fog(L.fog, L.fogNear, L.fogFar); this.scene.background = new THREE.Color(L.skyLow);
    this.world = new WorldView(m.map, LEVELS[this.level].shadow, this.renderer, this.scene); this.fx = new Fx(() => this.s().reducedMotion); this.eyes = new EyeletViews(m.pairs.length); this.eyes.live = LEVELS[this.level].live;
    const me = m.actors[0];
    this.dolls = m.actors.map((a) => new Doll(a, !me.isBot && a.team === 0 && a.id !== 0));
    if (!me.isBot) { this.hands = new Hands(me.team); this.hands.tint(L.sun, L.fillSky); }
    this.scene.add(this.world.group, this.fx.group, this.eyes.group, ...this.dolls.map((d) => d.root)); this.resize(this.w, this.h);
    this.orbit = 0.6; this.eye = BODY.eye; this.roll = 0;
  }
  unload(): void {
    this.world?.dispose(); this.fx?.dispose(); this.eyes?.dispose(); this.hands?.dispose(); for (const d of this.dolls) d.dispose();
    this.dolls = []; this.world = null; this.fx = null; this.eyes = null; this.hands = null; this.match = null;
  }

  onEvent(e: SimEvent): void {
    const m = this.match, fx = this.fx; if (!m || !fx) return;
    if (e.t === 'shot') { this.dolls[e.id].shot(); if (e.id === 0) this.hands?.shot(e.weapon); }
    else if (e.t === 'impact') fx.impact(e.pos, e.n, e.weapon);
    else if (e.t === 'hurt') fx.hurt(e.pos, m.actors[e.id].team, e.shield);
    else if (e.t === 'down') { fx.unravel(e.pos, m.actors[e.id].team); if (e.id === 0) this.deathAt.set(e.pos.x, Math.max(e.pos.y, m.map.killY + 14) + 1.5, e.pos.z); }
    else if (e.t === 'land') { this.dolls[e.id].landed(); if (e.speed > 9) fx.puff(m.actors[e.id].pos, 5); if (e.id === 0) { this.dip = Math.min(0.32, e.speed * 0.013); this.hands?.landed(e.speed); } }
    else if (e.t === 'jump' && e.kind !== 'jump') fx.puff(m.actors[e.id].pos, 5, 0.09);
    else if (e.t === 'pad') { const p = m.actors[e.id].pos; this.world?.kickPad(p.x, p.z); fx.puff(p, 8, 0.12, 0xffd0c0); }
    else if (e.t === 'cross') { fx.puff({ x: e.to.x, y: e.to.y + 1, z: e.to.z }, 6, 0.08, 0x9ff0d8); if (e.id === 0) this.roll = 0; }
    else if (e.t === 'pickup' && e.id !== 0) fx.sparkle(e.pos, e.kind === 'mend' ? 0xff6b5e : POWERS[e.kind].color);
  }

  /** Places a world point on the screen, for HTML markers. z > 1 means behind. */
  project(p: V3): { x: number; y: number; behind: boolean } { const v = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(this.camera.matrixWorldInverse), behind = v.z > 0; v.applyMatrix4(this.camera.projectionMatrix); return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h, behind }; }

  frame(alpha: number, dt: number, now: number, view: { mode: 'orbit' | 'eyes'; yaw: number; pitch: number; killer: number }): { step: boolean } {
    const m = this.match; if (!m || !this.world || !this.fx || !this.eyes) return { step: false };
    const calm = this.s().reducedMotion, me = m.actors[0], cam = this.camera, at = new THREE.Vector3(); let footstep = false;
    const lerpPos = (i: number, o: THREE.Vector3): THREE.Vector3 => { const a = m.actors[i]; return o.set(a.prev.x + (a.pos.x - a.prev.x) * alpha, a.prev.y + (a.pos.y - a.prev.y) * alpha, a.prev.z + (a.pos.z - a.prev.z) * alpha); };
    const eyes = view.mode === 'eyes', alive = me.alive;
    if (eyes && alive) {
      lerpPos(0, at); const sp = Math.hypot(me.vel.x, me.vel.z), k = 1 - Math.exp(-14 * dt);
      this.eye += ((me.mode === 'slide' ? BODY.slideEye : BODY.eye) - this.eye) * k; this.dip *= Math.exp(-9 * dt);
      const side = me.mode === 'wall' && me.wallN ? (me.wallN.x * Math.cos(view.yaw) - me.wallN.z * Math.sin(view.yaw)) * -0.16 : me.rope ? Math.max(-0.1, Math.min(0.1, (me.vel.x * Math.cos(view.yaw) - me.vel.z * Math.sin(view.yaw)) * -0.005)) : 0;
      this.roll += ((calm ? 0 : side) - this.roll) * k;
      if (me.mode === 'ground' || me.mode === 'wall') { this.stepAt += sp * dt; if (this.stepAt > 3.4) { this.stepAt = 0; footstep = true; } }
      cam.position.set(at.x, at.y + this.eye - (calm ? 0 : this.dip), at.z); cam.rotation.set(view.pitch, view.yaw, this.roll, 'YXZ');
      const want = this.s().fov + (calm ? 0 : Math.min(13, Math.max(0, sp - 13) * 0.75)); this.fov += (want - this.fov) * Math.min(1, dt * 7);
    } else if (eyes) {
      const k = m.actors[view.killer]; this.orbit += dt * 0.25; const back = new THREE.Vector3(this.deathAt.x + Math.sin(this.orbit) * 4.5, this.deathAt.y + 2, this.deathAt.z + Math.cos(this.orbit) * 4.5); cam.position.lerp(back, 1 - Math.exp(-3 * dt));
      const look = k?.alive ? lerpPos(k.id, at).setY(at.y + 1.2) : this.deathAt, q = cam.quaternion.clone(); cam.lookAt(look); cam.quaternion.slerpQuaternions(q, cam.quaternion.clone(), 1 - Math.exp(-5 * dt)); this.fov += (72 - this.fov) * Math.min(1, dt * 4);
    } else {
      this.orbit += dt * (calm ? 0.02 : 0.055); const r = Math.max(m.map.halfX, m.map.halfZ) * 1.02, y = 38 + Math.sin(this.orbit * 0.7) * 5; cam.position.set(Math.sin(this.orbit) * r * 0.85, y, Math.cos(this.orbit) * r);
      // keep the arena clear of the menu column on wide screens
      const off = this.w > 900 ? r * 0.3 : 0; cam.lookAt(-Math.cos(this.orbit) * off, -4, Math.sin(this.orbit) * off); this.fov = 55;
    }
    // settings use horizontal degrees at 16:9; the camera wants vertical
    const vertical = eyes && alive ? (2 * Math.atan(Math.tan((this.fov * Math.PI) / 360) / (16 / 9)) * 180) / Math.PI : this.fov * (this.w < this.h ? 1.25 : 0.8);
    if (Math.abs(cam.fov - vertical) > 0.01) { cam.fov = vertical; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();

    this.world.update(m, now, dt);
    this.dolls.forEach((d, i) => { d.update(lerpPos(i, at), now, dt, i === 0 || (!me.isBot && m.actors[i].team === me.team)); });
    if (eyes) this.dolls.forEach((d, i) => { if (i && d.root.visible && d.root.position.distanceTo(cam.position) < 2.1 && Math.hypot(d.root.position.x - cam.position.x, d.root.position.z - cam.position.z) < 0.75) d.root.visible = false; });
    this.eyes.sync(m, now, dt);
    this.fx.update(m, alpha, dt, (id, o) => {
      if (id === 0 && eyes) { const k = Math.tan((cam.fov * Math.PI) / 360); o.set(-0.444 * k, -0.235 * k, -0.75).applyMatrix4(cam.matrixWorld); } // meets the hand drawn by Hands
      else { this.dolls[id].root.updateWorldMatrix(true, true); this.dolls[id].hand.getWorldPosition(o); }
    });

    const r = this.renderer; r.info.reset(); r.shadowMap.needsUpdate = true;
    const own = this.dolls[0]; // visible through eyelets and after the match, not from behind our own eyes
    this.eyes.renderThrough(r, this.scene, cam);
    if (eyes && alive) own.root.visible = false;
    r.clear(); r.render(this.scene, cam);
    if (eyes && alive && this.hands) { this.hands.update(me, dt, calm); r.clearDepth(); const bg = this.hands.scene; r.render(bg, this.hands.camera); }
    this.drawCalls = r.info.render.calls;
    this.pace(dt);
    return { step: footstep };
  }
  /** On Auto, trades sharpness and then extras for a steady frame rate. */
  private pace(dt: number): void {
    if (dt > 0 && dt < 0.5) this.fps += (1 / dt - this.fps) * 0.05;
    if (this.s().quality !== 'auto') return;
    if (this.fps < 48) { this.slow += dt; this.quick = 0; } else { this.slow = Math.max(0, this.slow - dt); if (this.fps > 57) this.quick += dt; }
    if (this.slow > 1.5) { this.slow = 0; this.fps = 55; if (this.scale > 0.75) this.scale -= 0.15; else if (this.level > 0) { this.level--; this.scale = 1; } else if (this.scale > 0.45) this.scale -= 0.1; else return; this.applyQuality(); }
    else if (this.quick > 25 && this.scale < 1) { this.quick = 0; this.scale = Math.min(1, this.scale + 0.15); this.applyQuality(); }
  }
  dispose(): void { this.unload(); this.renderer.dispose(); }
}
