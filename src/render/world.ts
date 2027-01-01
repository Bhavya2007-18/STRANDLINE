import * as THREE from 'three';
import { ICONS } from '../core/icons';
import { PATCH, POWERS } from '../sim/config';
import type { Match } from '../sim/match';
import type { MapDef, PickupKind } from '../sim/types';
import { ClothMesh, clothMaps, sharedCloth, type Cloth } from './fabric';

const col = (h: number): THREE.Color => new THREE.Color(h);

/** Draws a round embroidered badge for a pickup. */
function badge(kind: PickupKind): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!, hue = kind === 'mend' ? '#ffffff' : `#${POWERS[kind].color.toString(16).padStart(6, '0')}`;
  g.fillStyle = hue; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = kind === 'mend' ? '#e0453f' : 'rgba(255,255,255,.9)'; g.lineWidth = 7; g.setLineDash([17, 11]); g.beginPath(); g.arc(128, 128, 104, 0, 7); g.stroke();
  g.setLineDash([]); g.translate(58, 58); g.scale(5.85, 5.85); g.lineWidth = 2.1; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = kind === 'mend' ? '#e0453f' : '#211a3d';
  g.stroke(new Path2D(ICONS[kind]));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const SKY_FRAG = /* glsl */ `
  uniform vec3 top, mid, low, sun; uniform vec3 sunDir; uniform float stars, t; varying vec3 vDir;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+7.; a*=.5; } return s; }
  void main(){
    vec3 d = normalize(vDir); float y = d.y;
    vec3 c = mix(low, mid, smoothstep(-0.04, 0.24, y) + smoothstep(-0.03, -0.45, y)); c = mix(c, top, smoothstep(0.18, 0.85, y));
    float s = max(dot(d, sunDir), 0.); c += sun * (pow(s, 260.) * 1.2 + pow(s, 10.) * .14) * (1. - stars * .6);
    // felt clouds: layered, with a stitched lower edge
    vec2 uv = d.xz / max(y + .16, .05); float f = fbm(uv * .85 + t * .004), g = fbm(uv * 1.7 - 3. + t * .006);
    float cl = smoothstep(.5, .56, f) * smoothstep(.02, .2, y); vec3 cc = mix(low, vec3(1.), .6 - stars * .4) * (1.35 - stars * .35);
    c = mix(c, cc * (.86 + .2 * smoothstep(.5, .75, f)), cl * (.8 - stars * .55));
    c = mix(c, cc, smoothstep(.56, .6, g) * smoothstep(.04, .3, y) * .28 * (1. - stars));
    // cross-stitch stars
    vec2 q = vec2(atan(d.z, d.x) * 26., asin(clamp(y, -1., 1.)) * 30.), id = floor(q), p = fract(q) - .5; float r = h(id);
    float cross1 = step(min(abs(p.x - p.y), abs(p.x + p.y)), .07) * step(max(abs(p.x), abs(p.y)), .1 + .2 * h(id + 3.));
    c += vec3(1., .88, .66) * cross1 * step(.86, r) * stars * smoothstep(.05, .3, y) * (.7 + .3 * sin(t * 2. + r * 90.)) * (1. - cl);
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Everything about an arena that is drawn but is not a fighter. */
export class WorldView {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  private readonly sky: THREE.ShaderMaterial;
  private readonly spots: { root: THREE.Group; face: THREE.Mesh; glow: THREE.Mesh; kind: PickupKind }[] = [];
  private readonly badges = new Map<PickupKind, THREE.CanvasTexture>();
  private readonly padTops: THREE.Mesh[] = [];
  private readonly patch: THREE.Group; private readonly patchRing: THREE.MeshBasicMaterial; private readonly patchWall: THREE.ShaderMaterial;
  private readonly own: { dispose(): void }[] = [];

  constructor(private readonly map: MapDef, shadow: number, r: THREE.WebGLRenderer, scene: THREE.Scene) {
    const L = map.look, g = this.group;
    // light
    this.sun = new THREE.DirectionalLight(L.sun, L.sunPower);
    const dir = new THREE.Vector3(L.sunDir.x, L.sunDir.y, L.sunDir.z).normalize(), reach = Math.hypot(map.halfX, map.halfZ) + 4;
    this.sun.position.copy(dir).multiplyScalar(130);
    const cam = this.sun.shadow.camera; cam.left = -reach; cam.right = reach; cam.top = reach; cam.bottom = -reach; cam.near = 20; cam.far = 260;
    this.setShadow(shadow);
    g.add(this.sun, this.sun.target, new THREE.HemisphereLight(L.fillSky, L.fillGround, L.fillPower));
    // sky
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, fragmentShader: SKY_FRAG,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
      uniforms: { top: { value: col(L.skyTop) }, mid: { value: col(L.skyMid) }, low: { value: col(L.skyLow) }, sun: { value: col(L.sun) }, sunDir: { value: dir }, stars: { value: map.id === 'pincushion' ? 1 : 0 }, t: { value: 0 } },
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), this.sky); dome.frustumCulled = false; dome.renderOrder = -10; g.add(dome);
    this.own.push(dome.geometry, this.sky);

    // steel and glass need a sky to reflect
    const pm = new THREE.PMREMGenerator(r), box = new THREE.Scene(), ball = dome.clone(); box.add(ball); const env = pm.fromScene(box, 0.02, 0.1, 100); pm.dispose();
    scene.environment = env.texture; scene.environmentIntensity = 0.5; this.own.push(env);

    this.buildSolids(); this.buildDecor(); this.buildPins(); this.buildPads(); this.buildSpots();
    // control patch marker
    this.patch = new THREE.Group(); this.patchRing = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const dashes = 30, ring = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 0.05, 0.16), this.patchRing, dashes), M = new THREE.Matrix4();
    for (let i = 0; i < dashes; i++) { const a = (i / dashes) * Math.PI * 2; M.makeRotationY(-a + Math.PI / 2).setPosition(Math.cos(a) * PATCH.radius, 0.06, Math.sin(a) * PATCH.radius); ring.setMatrixAt(i, M); }
    this.patchWall = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: col(0xffffff) }, t: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 c; uniform float t; varying vec2 u; void main(){ float s = smoothstep(.1,.0,abs(fract(u.x*30.)-.5)-.28)*.35+.3; gl_FragColor = vec4(c, pow(1.-u.y, 2.4)*s*(.85+.15*sin(t*3.))); \n#include <colorspace_fragment>\n }',
    });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(PATCH.radius, PATCH.radius, 5, 60, 1, true), this.patchWall); wall.position.y = 2.5;
    this.patch.add(ring, wall); this.patch.visible = false; g.add(this.patch);
    this.own.push(ring.geometry, this.patchRing, this.patchWall, wall.geometry);
  }

  setShadow(size: number): void {
    const s = this.sun;
    s.castShadow = size > 0;
    if (size > 0 && s.shadow.mapSize.x !== size) { s.shadow.mapSize.set(size, size); s.shadow.map?.dispose(); s.shadow.map = null; }
    s.shadow.bias = -0.0004; s.shadow.normalBias = 0.06;
  }

  private buildSolids(): void {
    const by = new Map<Cloth, ClothMesh>(), use = (k: Cloth): ClothMesh => { let m = by.get(k); if (!m) by.set(k, (m = new ClothMesh(k))); return m; };
    for (const s of this.map.solids) {
      const x = (s.minX + s.maxX) / 2, z = (s.minZ + s.maxZ) / 2, w = s.maxX - s.minX, h = s.maxY - s.minY;
      if (s.shape === 'spool') {
        const r = w / 1.78, cap = Math.min(0.45, h * 0.14), at = (y: number) => new THREE.Matrix4().makeTranslation(x, y, z);
        use('thread').add(new THREE.CylinderGeometry(r * 0.93, r * 0.93, h - cap * 2, 28, 1, true), s.color, at(s.minY + h / 2), [r * 5, (h - cap * 2) / 1.2]);
        for (const y of [s.minY + cap / 2, s.maxY - cap / 2]) use('wood').add(new THREE.CylinderGeometry(r, r, cap, 28), 0xc99a5e, at(y), [1, 0.3]);
        use('wood').add(new THREE.CylinderGeometry(r * 0.28, r * 0.28, 0.04, 16), 0x4a2f1f, at(s.maxY + 0.01));
      } else if (s.shape === 'button') {
        const r = w / 1.78, at = (y: number, dx = 0, dz = 0) => new THREE.Matrix4().makeTranslation(x + dx, y, z + dz);
        use('metal').add(new THREE.CylinderGeometry(r * 0.97, r, h, 40), s.color, at(s.minY + h / 2));
        use('metal').add(new THREE.TorusGeometry(r * 0.82, r * 0.07, 8, 40).rotateX(Math.PI / 2), s.color, at(s.maxY));
        for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) use('metal').add(new THREE.CylinderGeometry(r * 0.13, r * 0.13, 0.03, 14), 0x2a2030, at(s.maxY + 0.01, a * r * 0.27, b * r * 0.27));
      } else use(s.fabric).box(s.minX, s.minY, s.minZ, s.maxX, s.maxY, s.maxZ, s.color, h < 0.8 ? 0.07 : 0.14);
    }
    this.flush(by, true);
  }

  private flush(by: Map<Cloth, ClothMesh>, shadow: boolean): void {
    for (const [k, c] of by) { const m = new THREE.Mesh(c.geometry(), sharedCloth(k)); m.castShadow = m.receiveShadow = shadow; this.group.add(m); this.own.push(m.geometry); }
  }

  private buildDecor(): void {
    const by = new Map<Cloth, ClothMesh>(), use = (k: Cloth): ClothMesh => { let m = by.get(k); if (!m) by.set(k, (m = new ClothMesh(k))); return m; };
    for (const d of this.map.decor) {
      const base = new THREE.Matrix4().compose(new THREE.Vector3(d.x, d.y, d.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, d.rot, 0)), new THREE.Vector3(1, 1, 1));
      const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 => base.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
      const s = d.s;
      if (d.kind === 'spool') {
        use('thread').add(new THREE.CylinderGeometry(s * 0.9, s * 0.9, s * 2.2, 40, 1, true), d.color, at(0, s * 1.35, 0), [30, s * 0.9]);
        for (const y of [s * 0.13, s * 2.57]) use('wood').add(new THREE.CylinderGeometry(s * 1.12, s * 1.12, s * 0.26, 40), 0xc08a50, at(0, y, 0), [3, 0.4]);
      } else if (d.kind === 'yarn') {
        for (let i = 0; i < 3; i++) use('thread').add(new THREE.SphereGeometry(s * (1 - i * 0.004), 32, 20), d.color, at(0, 0, 0, i * 1.1, 0, i * 0.9), [s * 2.4, s * 1.4]);
      } else if (d.kind === 'button') {
        use('felt').add(new THREE.CylinderGeometry(s, s * 1.04, s * 0.22, 48).rotateX(Math.PI / 2), d.color, at(0, 0, 0)).add(new THREE.TorusGeometry(s * 0.84, s * 0.1, 10, 48), d.color, at(0, 0, s * 0.1)).add(new THREE.TorusGeometry(s * 0.84, s * 0.1, 10, 48), d.color, at(0, 0, -s * 0.1));
        for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) use('felt').add(new THREE.CylinderGeometry(s * 0.14, s * 0.14, s * 0.24, 16).rotateX(Math.PI / 2), 0x2b2140, at(a * s * 0.28, b * s * 0.28, 0));
      } else if (d.kind === 'needle') {
        use('metal').add(new THREE.CylinderGeometry(s * 0.16, s * 0.1, s * 24, 10), 0xe6ebf5, at(0, s * 11, 0, d.rot * 0.5, 0, d.rot)).add(new THREE.SphereGeometry(s * 1.5, 24, 16), d.color, at(-Math.sin(d.rot) * s * 12, s * 11 + Math.cos(d.rot) * s * 12, Math.sin(d.rot * 0.5) * s * 12));
      } else if (d.kind === 'scissors') {
        for (const k of [-1, 1]) {
          const blade = new THREE.Shape(); blade.moveTo(-0.9, 0); blade.lineTo(0.9, 0); blade.lineTo(0.5, 9); blade.lineTo(0.1, 11); blade.lineTo(-0.9, 8);
          const geo = new THREE.ExtrudeGeometry(blade, { depth: 0.35, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 }).scale(s, s, s);
          use('metal').add(geo, 0xdfe7ef, at(0, 0, k * s * 0.3, 0, 0, k * 0.34));
          use('felt').add(new THREE.TorusGeometry(s * 1.7, s * 0.42, 12, 32).scale(1, 1.25, 1), 0xff7a4d, at(-k * s * 2.1, -s * 3.2, k * s * 0.3, 0, 0, k * 0.3)).add(new THREE.CylinderGeometry(s * 0.4, s * 0.5, s * 3, 10), 0xff7a4d, at(-k * s * 0.55, -s * 0.9, k * s * 0.3, 0, 0, -k * 0.5));
        }
        use('metal').add(new THREE.CylinderGeometry(s * 0.45, s * 0.45, s * 1.4, 20).rotateX(Math.PI / 2), 0xffd98a, at(0, 0.5 * s, 0));
      } else if (d.kind === 'thimble') {
        const pts = [[1, 0], [1.08, 0.06], [1, 0.14], [0.84, 1.5], [0.72, 1.78], [0.4, 1.95], [0, 2]].map(([x, y]) => new THREE.Vector2(x * s, y * s));
        use('metal').add(new THREE.LatheGeometry(pts, 40), d.color, at(0, 0, 0));
        for (let r = 0; r < 6; r++) for (let i = 0; i < 22; i++) { const a = ((i + (r % 2) / 2) / 22) * 6.283, y = 0.45 + r * 0.17, q = 1 - 0.115 * (y - 0.1) + 0.0; use('metal').add(new THREE.SphereGeometry(s * 0.045, 6, 4), 0x6f7690, at(Math.cos(a) * q * s, y * s, Math.sin(a) * q * s)); }
      } else if (d.kind === 'puff') {
        for (let i = 0; i < 6; i++) { const a = i * 2.4 + d.rot, r = i ? s * 0.75 : 0, q = s * (i ? 0.62 - (i % 3) * 0.08 : 0.9); use('felt').add(new THREE.IcosahedronGeometry(q, 3), 0xffffff, at(Math.cos(a) * r, (i % 2) * s * 0.12, Math.sin(a) * r * 0.8), [6, 4]); }
      } else if (d.kind === 'loom') {
        for (const k of [-1, 1]) use('wood').add(new THREE.BoxGeometry(s * 3, s * 34, s * 5), d.color, at(k * s * 20, s * 17, 0), [1, 3]);
        for (const y of [8, 20, 33]) use('wood').add(new THREE.BoxGeometry(s * 44, s * 2.4, s * 3), d.color, at(0, y * s, 0), [6, 0.4]);
        for (let i = 0; i < 34; i++) use('felt').add(new THREE.BoxGeometry(s * 0.34, s * 25, s * 0.3), [0xf0c35a, 0xe2725b, 0x2f8f86, 0xf3ead2][Math.floor(i / 3) % 4], at((i - 16.5) * s * 1.08, s * 20.5, 0));
      } else for (let i = 0; i < 5; i++) use('denim').box(d.x - s * (7 - (i % 2) * 0.5), d.y + i * s * 2.5, d.z - s * (5.4 - (i % 3) * 0.3), d.x + s * (7 - (i % 3) * 0.35), d.y + (i + 1) * s * 2.5 - 0.2, d.z + s * 5.4, [d.color, 0x6f9ac6, 0x24406b, 0xa9c6de, d.color][i], s * 0.9);
    }
    this.flush(by, false);
  }

  /** Giant glass-headed pins: the best things to hook a thread on. */
  private buildPins(): void {
    const n = this.map.anchors.length, glass = new THREE.MeshStandardMaterial({ color: 0xffc23d, emissive: 0xff9a1f, emissiveIntensity: 0.55, roughness: 0.12 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xdfe6f2, roughness: 0.3, metalness: 0.6 });
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.85, 24, 16), glass, n), shafts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 8), steel, n), M = new THREE.Matrix4();
    this.map.anchors.forEach((a, i) => {
      let floor = -Infinity;
      for (const s of this.map.solids) if (a.x > s.minX && a.x < s.maxX && a.z > s.minZ && a.z < s.maxZ && s.maxY < a.y) floor = Math.max(floor, s.maxY);
      heads.setMatrixAt(i, M.makeTranslation(a.x, a.y, a.z));
      const lo = floor > -Infinity ? floor : a.y, hi = floor > -Infinity ? a.y : a.y + 60; // over open sky they hang from above
      shafts.setMatrixAt(i, M.makeScale(1, hi - lo, 1).setPosition(a.x, (lo + hi) / 2, a.z));
    });
    heads.castShadow = shafts.castShadow = true;
    this.group.add(heads, shafts); this.own.push(heads.geometry, glass, shafts.geometry, steel);
  }

  private buildPads(): void {
    const by = new Map<Cloth, ClothMesh>([['felt', new ClothMesh('felt')]]), felt = by.get('felt')!;
    const top = new THREE.SphereGeometry(1.25, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1), mat = new THREE.MeshStandardMaterial({ color: 0xff5f4a, roughness: 0.8, ...clothMaps('felt') });
    const arrow = new THREE.Shape(); arrow.moveTo(0, 0.75); arrow.lineTo(0.6, 0); arrow.lineTo(0.24, 0); arrow.lineTo(0.24, -0.6); arrow.lineTo(-0.24, -0.6); arrow.lineTo(-0.24, 0); arrow.lineTo(-0.6, 0);
    const ag = new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2), am = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
    for (const p of this.map.pads) {
      felt.add(new THREE.TorusGeometry(1.42, 0.17, 10, 32).rotateX(Math.PI / 2), 0x4f9a4a, new THREE.Matrix4().makeTranslation(p.pos.x, p.pos.y + 0.1, p.pos.z));
      const m = new THREE.Mesh(top, mat), a = new THREE.Mesh(ag, am); m.position.set(p.pos.x, p.pos.y + 0.02, p.pos.z); m.receiveShadow = true;
      a.position.y = 0.415; a.rotation.y = Math.atan2(-p.vel.x, -p.vel.z); m.add(a); this.group.add(m); this.padTops.push(m);
    }
    this.flush(by, true); this.own.push(top, mat, ag, am);
  }
  kickPad(x: number, z: number): void { for (const p of this.padTops) if (Math.hypot(p.position.x - x, p.position.z - z) < 2.5) p.scale.y = 3.2; }

  private buildSpots(): void {
    const disc = new THREE.CylinderGeometry(0.72, 0.72, 0.2, 32).rotateX(Math.PI / 2), halo = new THREE.RingGeometry(0.95, 1.15, 40).rotateX(-Math.PI / 2);
    for (const p of this.map.spots) {
      const root = new THREE.Group(), glow = new THREE.Mesh(halo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }));
      const face = new THREE.Mesh(disc, [new THREE.MeshStandardMaterial({ roughness: 0.7 }), new THREE.MeshStandardMaterial({ roughness: 0.75 }), new THREE.MeshStandardMaterial({ roughness: 0.75 })]);
      face.castShadow = true; face.position.y = 1.15; glow.position.y = 0.06; root.position.set(p.pos.x, p.pos.y, p.pos.z); root.add(face, glow); this.group.add(root);
      this.spots.push({ root, face, glow, kind: 'mend' }); this.dress(this.spots[this.spots.length - 1], 'mend');
      this.own.push(...(face.material as THREE.Material[]), glow.material as THREE.Material);
    }
    this.own.push(disc, halo);
  }
  private dress(s: (typeof this.spots)[number], kind: PickupKind): void {
    let t = this.badges.get(kind); if (!t) { t = badge(kind); this.badges.set(kind, t); this.own.push(t); }
    const tint = kind === 'mend' ? 0xff6b5e : POWERS[kind].color, [side, a, b] = s.face.material as THREE.MeshStandardMaterial[];
    side.color.set(tint); for (const m of [a, b]) { m.map = t; m.emissiveMap = t; m.emissive.set(0xffffff); m.emissiveIntensity = 0.28; m.needsUpdate = true; }
    (s.glow.material as THREE.MeshBasicMaterial).color.set(tint); s.kind = kind;
  }

  update(m: Match, now: number, dt: number): void {
    this.sky.uniforms.t.value = now;
    m.pickups.forEach((p, i) => {
      const s = this.spots[i], on = p.readyAt === 0;
      if (s.kind !== p.kind) this.dress(s, p.kind);
      s.face.visible = on; (s.glow.material as THREE.MeshBasicMaterial).opacity = on ? 0.85 : 0.18;
      s.face.rotation.y = now * 1.6 + i; s.face.position.y = 1.15 + Math.sin(now * 2 + i) * 0.12;
    });
    for (const p of this.padTops) p.scale.y += (1 - p.scale.y) * Math.min(1, dt * 9);
    this.patch.visible = m.mode === 'patch' && m.phase !== 'over';
    if (this.patch.visible) {
      const c = m.map.patches[m.patch]; this.patch.position.set(c.x, c.y, c.z);
      const tint = m.contested ? 0xffd23f : m.holder === 0 ? 0xff5a50 : m.holder === 1 ? 0x4f8cff : 0xffffff;
      this.patchRing.color.set(tint); this.patchWall.uniforms.c.value.set(tint); this.patchWall.uniforms.t.value = now;
    }
  }
  dispose(): void { this.group.removeFromParent(); for (const o of this.own) o.dispose(); this.sun.shadow.map?.dispose(); this.sun.dispose(); }
}
