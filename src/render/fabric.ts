import * as THREE from 'three';
import type { Fabric } from '../sim/types';

export type Cloth = Fabric | 'thread';
const N = 512, TAU = Math.PI * 2;

/** Metres covered by one repeat of each texture. */
export const TILE: Record<Cloth, number> = { denim: 1.5, quilt: 5, felt: 2.4, corduroy: 2, wood: 6, paper: 6, velvet: 3, canvas: 1.5, knit: 2.2, metal: 3, thread: 1.2 };
const ROUGH: Record<Cloth, number> = { denim: 0.92, quilt: 0.86, felt: 1, corduroy: 0.9, wood: 0.62, paper: 0.9, velvet: 0.75, canvas: 0.95, knit: 0.95, metal: 0.34, thread: 0.55 };
const BUMP: Record<Cloth, number> = { denim: 1.1, quilt: 3.2, felt: 1, corduroy: 2.6, wood: 1, paper: 0.5, velvet: 0.5, canvas: 1.3, knit: 2.4, metal: 0.08, thread: 1.5 };

// value noise that repeats every `p` cells
const hash = (x: number, y: number): number => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x: number, y: number, p: number, q = p): number {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(X % p, Y % q), b = hash((X + 1) % p, Y % q), c = hash(X % p, (Y + 1) % q), d = hash((X + 1) % p, (Y + 1) % q);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}
const tri = (t: number): number => 1 - Math.abs(((t % 1) + 1) % 1 * 2 - 1);

/** Returns [height, tone] for a texel. Tone multiplies the block's dye colour. */
const WEAVE: Record<Cloth, (x: number, y: number) => [number, number]> = {
  denim(x, y) { const t = tri((x + y) / 8), slub = noise(x / 4, y / 64, 128, 8), h = t * 0.8 + slub * 0.2; return [h, (t > 0.62 ? 1.16 : 0.8) + slub * 0.16]; },
  canvas(x, y) { const a = Math.sin((x / 16) * TAU), b = Math.sin((y / 16) * TAU), over = a * b > 0 ? Math.abs(a) : Math.abs(b); return [over, 0.84 + over * 0.18 + noise(x / 8, y / 32, 64, 16) * 0.08]; },
  corduroy(x, y) { const r = Math.pow(Math.abs(Math.sin((x / 32) * Math.PI)), 0.6), f = noise(x / 2, y / 6, 256, 86); return [r * 0.9 + f * 0.1, 0.62 + r * 0.42 + f * 0.06]; },
  knit(x, y) {
    const cx = ((x % 32) - 16) / 16, side = Math.abs(cx), v = (y / 20.48 + side * 0.9) % 1, lobe = Math.sin(v * Math.PI) * Math.sin(Math.min(1, side * 1.06) * Math.PI);
    return [Math.max(0, lobe), 0.68 + Math.max(0, lobe) * 0.42 + noise(x / 2, y / 2, 256) * 0.05];
  },
  felt(x, y) { const n = noise(x / 3, y / 3, 171) * 0.45 + noise(x / 9, y / 5, 57, 103) * 0.35 + noise(x / 64, y / 64, 8) * 0.2; return [n, 0.84 + n * 0.28]; },
  velvet(x, y) { const n = noise(x / 90, y / 40, 6, 13) * 0.7 + noise(x / 2, y / 2, 256) * 0.3; return [n, 0.78 + n * 0.4]; },
  quilt(x, y) {
    const s = 128, u = (x % s) / s, v = (y % s) / s, cell = hash(Math.floor(x / s), Math.floor(y / s) + 7);
    const puff = Math.pow(Math.sin(u * Math.PI) * Math.sin(v * Math.PI), 0.45), edge = Math.min(u, v, 1 - u, 1 - v) * s;
    const dash = edge > 7 && edge < 11 && ((u < v === u < 1 - v ? y : x) % 20) < 12, print = cell > 0.66 ? (Math.hypot((x % 32) - 16, (y % 32) - 16) < 5 ? 0.2 : 0) : cell > 0.33 ? ((x + y) % 32 < 7 ? 0.14 : 0) : 0;
    return [puff + (dash ? 0.1 : 0) + noise(x / 3, y / 3, 171) * 0.05, 0.72 + cell * 0.3 + puff * 0.12 + print + (dash ? 0.35 : 0)];
  },
  wood(x, y) {
    const row = Math.floor(y / 128), seam = y % 128 < 3 || (x + row * 197) % 512 < 3, wob = noise(x / 64, y / 16, 8, 32) * 9, g = tri((y + wob) / 14) * 0.5 + noise(x / 40, y / 2, 13, 256) * 0.5;
    return [seam ? 0 : 0.55 + g * 0.3, (seam ? 0.45 : 0.82 + hash(row, 3) * 0.16) + g * 0.14];
  },
  paper(x, y) {
    const n = noise(x / 3, y / 3, 171), line = (x % 128 < 2 && y % 24 < 15) || (y % 128 < 2 && x % 24 < 15), cross = Math.abs((x % 256) - 64) + Math.abs((y % 256) - 64) < 9 && (Math.abs((x % 256) - 64) < 2 || Math.abs((y % 256) - 64) < 2);
    return [n * 0.4, 0.94 + n * 0.08 - (line ? 0.26 : 0) - (cross ? 0.45 : 0)];
  },
  metal(x, y) { const n = noise(x / 60, y / 1.5, 9, 342); return [n, 0.97 + n * 0.05]; },
  thread(x, y) { const r = Math.abs(Math.sin(((y + x * 0.0625) / 16) * Math.PI)), f = tri((x + y * 2) / 16); return [r, 0.58 + r * 0.4 + f * 0.1]; },
};

const maps = new Map<Cloth, { map: THREE.Texture; normalMap: THREE.Texture }>();
export function clothMaps(kind: Cloth): { map: THREE.Texture; normalMap: THREE.Texture } {
  const hit = maps.get(kind);
  if (hit) return hit;
  const H = new Float32Array(N * N), col = new Uint8Array(N * N * 4), nor = new Uint8Array(N * N * 4), weave = WEAVE[kind];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const [h, t] = weave(x, y), i = y * N + x, c = Math.max(0, Math.min(255, t * 200));
    H[i] = h; col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = c; col[i * 4 + 3] = 255;
  }
  const k = BUMP[kind];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    const dx = (H[y * N + ((x + 1) % N)] - H[y * N + ((x + N - 1) % N)]) * k, dy = (H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]) * k, l = Math.hypot(dx, dy, 1);
    nor[i] = (-dx / l * 0.5 + 0.5) * 255; nor[i + 1] = (-dy / l * 0.5 + 0.5) * 255; nor[i + 2] = (1 / l * 0.5 + 0.5) * 255; nor[i + 3] = 255;
  }
  const tex = (d: Uint8Array, srgb: boolean): THREE.Texture => {
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const made = { map: tex(col, true), normalMap: tex(nor, false) };
  maps.set(kind, made);
  return made;
}

/** Cloth material: dyed by vertex colour, with a row of stitches and a soft puff along every panel edge. */
export function clothMaterial(kind: Cloth): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ ...clothMaps(kind), vertexColors: true, roughness: ROUGH[kind], metalness: kind === 'metal' ? 0.7 : 0 });
  const stitched = kind !== 'wood' && kind !== 'metal' && kind !== 'thread';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFace; varying vec4 vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aFace;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFace;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (vFace.z > 0.0) {
        vec2 q = vFace.zw - abs(vFace.xy); float d = min(q.x, q.y);
        diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.0, 0.22, d));
        ${stitched ? `if (min(vFace.z, vFace.w) > 0.5) {
          float along = q.x < q.y ? vFace.y : vFace.x, w = fwidth(d) + 1e-4;
          float line = 1.0 - smoothstep(0.028, 0.028 + w, abs(d - 0.3));
          float dash = smoothstep(0.0, 0.05, abs(fract(along * 2.2) - 0.5) - 0.17);
          float near = 1.0 - smoothstep(0.03, 0.12, w);
          diffuseColor.rgb *= 1.0 - 0.28 * near * (1.0 - smoothstep(0.03, 0.1, abs(d - 0.3)));
          vec3 thread = mix(vec3(1.0, 0.93, 0.78), diffuseColor.rgb * 1.9 + 0.12, 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, thread, line * dash * (0.25 + 0.65 * near));
        }` : ''}
      }`);
    if (kind === 'velvet' || kind === 'felt') {
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float nap = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.5);
        outgoingLight += diffuseColor.rgb * nap * ${kind === 'velvet' ? '0.9' : '0.25'};
        #include <opaque_fragment>`);
    }
  };
  // fabrics differ in shader text, so each needs its own program
  m.customProgramCacheKey = () => `cloth-${kind}`;
  return m;
}

/** Collects many dyed shapes of one fabric into a single mesh. */
export class ClothMesh {
  private p: number[] = []; private n: number[] = []; private u: number[] = []; private c: number[] = []; private f: number[] = []; private ix: number[] = [];
  constructor(readonly kind: Cloth) {}
  get empty(): boolean { return this.ix.length === 0; }

  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: THREE.Color, f: readonly number[]): number {
    const t = TILE[this.kind];
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u / t, v / t); this.c.push(c.r, c.g, c.b); this.f.push(f[0], f[1], f[2], f[3]);
    return this.p.length / 3 - 1;
  }

  /** Box with softly rounded edges. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tint: number, bevel = 0.13): this {
    const c = new THREE.Color(tint), b = Math.min(bevel, (x1 - x0) * 0.3, (y1 - y0) * 0.3, (z1 - z0) * 0.3);
    const mid = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], half = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], none = [0, 0, 0, 0];
    const corner: number[][] = [];
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
      const a = (k + 1) % 3, e = (k + 2) % 3, ring: number[] = [];
      for (const [sa, se] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const P = [0, 0, 0], M = [0, 0, 0];
        P[k] = mid[k] + half[k] * s; P[a] = mid[a] + (half[a] - b) * sa; P[e] = mid[e] + (half[e] - b) * se; M[k] = s;
        // u runs level and v runs up on walls
        const [ua, va] = k === 1 ? [0, 2] : k === 0 ? [2, 1] : [0, 1];
        ring.push(this.vert(P[0], P[1], P[2], M[0], M[1], M[2], P[ua], P[va], c, [P[ua] - mid[ua], P[va] - mid[va], half[ua], half[va]]));
      }
      if (s > 0) this.ix.push(ring[0], ring[1], ring[2], ring[0], ring[2], ring[3]); else this.ix.push(ring[0], ring[2], ring[1], ring[0], ring[3], ring[2]);
      corner.push(ring);
    }
    // bevel strips between neighbouring faces
    const at = (i: number): [number, number, number] => [this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]];
    const dup = (i: number): number => { const q = at(i); return this.vert(q[0], q[1], q[2], this.n[i * 3], this.n[i * 3 + 1], this.n[i * 3 + 2], q[0] + q[2], q[1], c, none); };
    const tri3 = (a: number, d: number, e: number): void => {
      const A = at(a), D = at(d), E = at(e);
      const nx = (D[1] - A[1]) * (E[2] - A[2]) - (D[2] - A[2]) * (E[1] - A[1]), ny = (D[2] - A[2]) * (E[0] - A[0]) - (D[0] - A[0]) * (E[2] - A[2]), nz = (D[0] - A[0]) * (E[1] - A[1]) - (D[1] - A[1]) * (E[0] - A[0]);
      const o = nx * (A[0] - mid[0]) + ny * (A[1] - mid[1]) + nz * (A[2] - mid[2]);
      if (o >= 0) this.ix.push(a, d, e); else this.ix.push(a, e, d);
    };
    const faces = corner.map((r) => r.map(dup));
    const sgn = (i: number, k: number): number => Math.sign(at(i)[k] - mid[k]);
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
      const ki = i >> 1, kj = j >> 1; if (ki === kj) continue;
      const si = i & 1 ? 1 : -1, sj = j & 1 ? 1 : -1, kl = 3 - ki - kj;
      const A = faces[i].filter((v) => sgn(v, kj) === sj).sort((p, q) => at(p)[kl] - at(q)[kl]), B = faces[j].filter((v) => sgn(v, ki) === si).sort((p, q) => at(p)[kl] - at(q)[kl]);
      tri3(A[0], A[1], B[1]); tri3(A[0], B[1], B[0]);
    }
    for (const sx of [0, 1]) for (const sy of [0, 1]) for (const sz of [0, 1]) {
      const pick = (fi: number): number => faces[fi].find((v) => sgn(v, 0) * (sx ? 1 : -1) >= 0 && sgn(v, 1) * (sy ? 1 : -1) >= 0 && sgn(v, 2) * (sz ? 1 : -1) >= 0)!;
      tri3(pick(sx), pick(2 + sy), pick(4 + sz));
    }
    return this;
  }

  /** Adds any Three.js geometry, dyed one colour. */
  add(g: THREE.BufferGeometry, tint: number, matrix?: THREE.Matrix4, uvScale: [number, number] = [1, 1]): this {
    if (matrix) g.applyMatrix4(matrix);
    const c = new THREE.Color(tint), P = g.attributes.position, M = g.attributes.normal, U = g.attributes.uv, base = this.p.length / 3, t = TILE[this.kind];
    for (let i = 0; i < P.count; i++) this.vert(P.getX(i), P.getY(i), P.getZ(i), M.getX(i), M.getY(i), M.getZ(i), (U ? U.getX(i) : 0) * uvScale[0] * t, (U ? U.getY(i) : 0) * uvScale[1] * t, c, [0, 0, 0, 0]);
    if (g.index) for (let i = 0; i < g.index.count; i++) this.ix.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.ix.push(base + i);
    g.dispose();
    return this;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aFace', f(this.f, 4));
    g.setIndex(this.ix);
    return g;
  }
}

const mats = new Map<Cloth, THREE.MeshStandardMaterial>();
export function sharedCloth(kind: Cloth): THREE.MeshStandardMaterial {
  let m = mats.get(kind);
  if (!m) { m = clothMaterial(kind); mats.set(kind, m); }
  return m;
}
