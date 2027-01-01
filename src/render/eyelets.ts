import * as THREE from 'three';
import { EYELET } from '../sim/config';
import type { Match } from '../sim/match';
import type { Eyelet, Frame } from '../sim/types';

export const EYELET_COLOR = [0x2fe0b0, 0xffb627] as const;
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
const basis = (f: Frame, out: THREE.Matrix4): THREE.Matrix4 => out.makeBasis(new THREE.Vector3(f.right.x, f.right.y, f.right.z), new THREE.Vector3(f.up.x, f.up.y, f.up.z), new THREE.Vector3(f.n.x, f.n.y, f.n.z)).setPosition(f.pos.x, f.pos.y, f.pos.z);

interface View { root: THREE.Group; face: THREE.ShaderMaterial; ring: THREE.MeshStandardMaterial; e: Eyelet | null; other: Eyelet | null; open: number }

/** Draws eyelets, including a true view through the nearest ones. */
export class EyeletViews {
  readonly group = new THREE.Group();
  private readonly views: View[] = [];
  private targets: THREE.WebGLRenderTarget[] = [];
  private readonly cam = new THREE.PerspectiveCamera();
  private readonly geo = { face: new THREE.CircleGeometry(1, 48).scale(EYELET.rx, EYELET.ry, 1), ring: new THREE.TorusGeometry(1, 0.085, 12, 56).scale(EYELET.rx + 0.05, EYELET.ry + 0.05, 1.4), stitch: new THREE.BoxGeometry(0.1, 0.34, 0.07) };
  private readonly thread = new THREE.MeshStandardMaterial({ color: 0xfff1cf, roughness: 0.9 });
  live = 2;

  constructor(pairs: number) {
    for (let i = 0; i < pairs * 2; i++) {
      const slot = i % 2, root = new THREE.Group(), tint = new THREE.Color(EYELET_COLOR[slot]);
      const face = new THREE.ShaderMaterial({
        uniforms: { tex: { value: null }, res: { value: new THREE.Vector2(1, 1) }, live: { value: 0 }, t: { value: 0 }, c: { value: tint }, paired: { value: 0 } },
        vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform sampler2D tex; uniform vec2 res; uniform float live, t, paired; uniform vec3 c; varying vec2 u;
          void main(){ float r = length(u), a = atan(u.y, u.x);
            float w = sin(a * 9. + r * 16. - t * 3.) * .5 + .5, v = sin(a * 9. - r * 16. + t * 2.) * .5 + .5;
            vec3 weave = mix(c * .16, c * .85, smoothstep(.72, .95, max(w, v)) * (.35 + r * .65)) * mix(.45, 1., paired);
            vec3 col = mix(weave, texture2D(tex, gl_FragCoord.xy / res).rgb, live);
            col += c * smoothstep(.8, 1., r) * .55; gl_FragColor = vec4(col, 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      const ring = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.25, metalness: 0.35, emissive: tint, emissiveIntensity: 0.45 });
      root.add(new THREE.Mesh(this.geo.face, face), new THREE.Mesh(this.geo.ring, ring));
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, s = new THREE.Mesh(this.geo.stitch, this.thread); s.position.set(Math.cos(a) * (EYELET.rx + 0.17), Math.sin(a) * (EYELET.ry + 0.17), 0.02); s.rotation.z = Math.atan2(Math.sin(a) * EYELET.rx, Math.cos(a) * EYELET.ry) - Math.PI / 2; root.add(s); }
      root.visible = false; root.matrixAutoUpdate = false; this.group.add(root);
      this.views.push({ root, face, ring, e: null, other: null, open: 1 });
    }
  }

  sync(m: Match, now: number, dt: number): void {
    m.pairs.forEach((p, i) => { for (const slot of [0, 1]) {
      const v = this.views[i * 2 + slot], e = slot ? p.b : p.a; if (!v) continue;
      if (e !== v.e) { v.e = e; v.open = 0.05; }
      v.other = slot ? p.a : p.b; v.root.visible = !!e; if (!e) continue;
      v.open += (1 - v.open) * Math.min(1, dt * 12); basis(e, v.root.matrix).scale(new THREE.Vector3(v.open, v.open, 1)); v.root.matrixWorldNeedsUpdate = true;
      v.face.uniforms.t.value = now; v.face.uniforms.paired.value = v.other ? 1 : 0;
    } });
  }

  /** Renders the scene as seen through the closest eyelets facing the camera. Returns how many were drawn. */
  renderThrough(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera): number {
    for (const v of this.views) { v.face.uniforms.live.value = 0; v.face.uniforms.tex.value = null; } // never read a view while drawing into it
    if (!this.live) return 0;
    const eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), sph = new THREE.Sphere(undefined, EYELET.ry);
    const pick = this.views.filter((v) => v.e && v.other).map((v) => { const e = v.e!, d = new THREE.Vector3(eye.x - e.pos.x, eye.y - e.pos.y, eye.z - e.pos.z); return { v, d: d.length(), front: d.x * e.n.x + d.y * e.n.y + d.z * e.n.z }; })
      .filter((q) => q.front > 0.02 && q.d < 48 && fr.intersectsSphere(sph.set(sph.center.set(q.v.e!.pos.x, q.v.e!.pos.y, q.v.e!.pos.z), EYELET.ry))).sort((a, b) => a.d - b.d).slice(0, this.live);
    const size = r.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, Math.round(size.x * 0.6)), h = Math.max(2, Math.round(size.y * 0.6));
    pick.forEach(({ v }, i) => {
      let rt = this.targets[i];
      if (!rt || rt.width !== w || rt.height !== h) { rt?.dispose(); rt = this.targets[i] = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 }); }
      const e = v.e!, x = v.other!, M = basis(x, new THREE.Matrix4()).multiply(FLIP).multiply(basis(e, new THREE.Matrix4()).invert()), c = this.cam;
      c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false; c.matrixWorld.multiplyMatrices(M, cam.matrixWorld); c.matrixWorldInverse.copy(c.matrixWorld).invert();
      // clip away whatever stands between the virtual eye and the exit
      c.projectionMatrix.copy(cam.projectionMatrix);
      const n = new THREE.Vector3(x.n.x, x.n.y, x.n.z), plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(x.pos.x, x.pos.y, x.pos.z).addScaledVector(n, 0.04)).applyMatrix4(c.matrixWorldInverse), pv = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), E = c.projectionMatrix.elements;
      if (pv.w < -0.02) {
        const q = new THREE.Vector4((Math.sign(pv.x) + E[8]) / E[0], (Math.sign(pv.y) + E[9]) / E[5], -1, (1 + E[10]) / E[14]); pv.multiplyScalar(2 / pv.dot(q));
        E[2] = pv.x; E[6] = pv.y; E[10] = pv.z + 1; E[14] = pv.w;
      }
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      const exitView = this.views.find((k) => k.e === x); if (exitView) exitView.root.visible = false;
      r.setRenderTarget(rt); r.clear(); r.render(scene, c); if (exitView) exitView.root.visible = true;
    });
    r.setRenderTarget(null);
    pick.forEach(({ v }, i) => { const u = v.face.uniforms; u.tex.value = this.targets[i].texture; u.res.value.copy(size); u.live.value = 1; });
    return pick.length;
  }
  dispose(): void { this.group.removeFromParent(); for (const t of this.targets) t.dispose(); for (const v of this.views) { v.face.dispose(); v.ring.dispose(); } this.geo.face.dispose(); this.geo.ring.dispose(); this.geo.stitch.dispose(); this.thread.dispose(); }
}
