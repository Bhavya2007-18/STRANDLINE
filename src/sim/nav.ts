import { BODY } from './config';
import { add, dist, flatDist, v3 } from './math';
import { Spatial } from './spatial';
import type { MapDef, Solid, V3 } from './types';

export type LinkKind = 'walk' | 'jump' | 'pad' | 'eyelet';
export interface Link { to: number; cost: number; kind: LinkKind }
export interface PathStep { pos: V3; kind: LinkKind; node: number }

const CELL = 5, STEP = 3;

/** Walkable graph built straight from a map's solids, so maps never need hand-placed waypoints. */
export class Nav {
  readonly nodes: V3[] = [];
  readonly links: Link[][] = [];
  private readonly grid = new Map<number, number[]>();
  private readonly scratch: Solid[] = [];
  private readonly g: Float32Array; private readonly from: Int32Array; private readonly kind: Uint8Array; private readonly stamp: Int32Array;
  private run = 0;

  constructor(readonly map: MapDef, readonly spatial: Spatial) {
    const owner: number[] = [];
    for (const s of map.solids) {
      const inset = 0.55, w = s.maxX - s.minX - inset * 2, d = s.maxZ - s.minZ - inset * 2;
      const nx = Math.max(1, Math.round(w / STEP) + 1), nz = Math.max(1, Math.round(d / STEP) + 1);
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = nx === 1 || w <= 0 ? (s.minX + s.maxX) / 2 : s.minX + inset + (w * i) / (nx - 1);
        const z = nz === 1 || d <= 0 ? (s.minZ + s.maxZ) / 2 : s.minZ + inset + (d * j) / (nz - 1);
        if (Math.abs(x) > map.halfX - 0.5 || Math.abs(z) > map.halfZ - 0.5) continue;
        const p = v3(x, s.maxY, z);
        if (!this.standable(p)) continue;
        const key = this.key(x, z);
        const cell = this.grid.get(key);
        if (cell?.some((n) => dist(this.nodes[n], p) < 1)) continue;
        if (cell) cell.push(this.nodes.length); else this.grid.set(key, [this.nodes.length]);
        this.nodes.push(p); owner.push(s.id);
      }
    }
    for (let a = 0; a < this.nodes.length; a++) {
      const A = this.nodes[a], out: Link[] = [];
      this.links.push(out);
      for (const b of this.around(A, 9.5)) {
        if (b === a) continue;
        const B = this.nodes[b], d = flatDist(A, B), up = B.y - A.y;
        if (d <= 4.7 && this.walkable(A, B)) { out.push({ to: b, cost: dist(A, B), kind: 'walk' }); continue; }
        if (up > 3.3 || up < -26 || owner[a] === owner[b]) continue;
        if (d > (up > 1.5 ? 6.5 : 9.5) || d < 0.8) continue;
        if (this.arcClear(A, B)) out.push({ to: b, cost: d * 1.3 + Math.abs(up) * 0.5 + 4, kind: 'jump' });
      }
    }
    for (const p of map.pads) this.join(p.pos, p.target, 'pad', 5);
    for (const e of map.eyelets) { const a = this.foot(e.a.pos, e.a.n), b = this.foot(e.b.pos, e.b.n); this.join(a, b, 'eyelet', 3); this.join(b, a, 'eyelet', 3); }
    const n = this.nodes.length;
    this.g = new Float32Array(n); this.from = new Int32Array(n); this.kind = new Uint8Array(n); this.stamp = new Int32Array(n);
  }

  private foot(p: V3, n: V3): V3 {
    const o = add(p, n, 1.2), h = this.spatial.raycastSolids(o, v3(0, -1, 0), 8);
    return h.hit ? h.point : o;
  }
  private join(a: V3, b: V3, kind: LinkKind, cost: number): void {
    const i = this.nearest(a), j = this.nearest(b);
    if (i >= 0 && j >= 0 && i !== j) this.links[i].push({ to: j, cost, kind });
  }
  private key(x: number, z: number): number { return (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512; }

  private *around(p: V3, r: number): Generator<number> {
    const k = Math.ceil(r / CELL);
    for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
      const c = this.grid.get(this.key(p.x + i * CELL, p.z + j * CELL));
      if (c) yield* c;
    }
  }
  *near(p: V3, r: number): Generator<V3> { for (const n of this.around(p, r)) yield this.nodes[n]; }
  private standable(p: V3): boolean {
    return this.spatial.queryAabb(p.x - 0.4, p.y + 0.12, p.z - 0.4, p.x + 0.4, p.y + BODY.stand, p.z + 0.4, this.scratch).length === 0;
  }
  floorAt(x: number, y: number, z: number, drop = 1.4): number {
    const h = this.spatial.raycastSolids(v3(x, y + 0.9, z), v3(0, -1, 0), drop + 0.9);
    return h.hit ? h.point.y : -Infinity;
  }
  /** True when a straight line can be walked without jumping or falling. */
  walkable(a: V3, b: V3): boolean {
    const d = flatDist(a, b), n = Math.max(1, Math.ceil(d / 0.5));
    if (Math.abs(b.y - a.y) > d * 0.9 + 0.1) return false;
    let y = a.y;
    for (let i = 1; i <= n; i++) {
      const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, f = this.floorAt(x, y, z);
      if (Math.abs(f - y) > BODY.step - 0.03) return false;
      y = f;
      if (this.spatial.queryAabb(x - 0.44, y + BODY.step, z - 0.44, x + 0.44, y + BODY.stand, z + 0.44, this.scratch).length) return false;
    }
    return Math.abs(y - b.y) < 0.3;
  }
  private arcClear(a: V3, b: V3): boolean {
    const top = Math.max(a.y, b.y) + 2.1, s = this.spatial;
    const A = v3(a.x, top, a.z), B = v3(b.x, top, b.z);
    if (s.queryAabb(a.x - 0.4, a.y + 0.2, a.z - 0.4, a.x + 0.4, top, a.z + 0.4, this.scratch).length) return false;
    if (s.queryAabb(b.x - 0.4, b.y + 0.2, b.z - 0.4, b.x + 0.4, top, b.z + 0.4, this.scratch).length) return false;
    const d = flatDist(a, b) || 1, ox = (-(b.z - a.z) / d) * 0.45, oz = ((b.x - a.x) / d) * 0.45;
    for (const k of [-1, 1]) for (const dy of [0.1, -1.4]) {
      if (s.segmentcastSolids(v3(A.x + ox * k, A.y + dy, A.z + oz * k), v3(B.x + ox * k, B.y + dy, B.z + oz * k)).hit) return false;
    }
    return true;
  }

  nearest(p: V3, maxUp = 3): number {
    let best = -1, bd = Infinity;
    for (const r of [5, 12, 30]) {
      for (const n of this.around(p, r)) {
        const q = this.nodes[n], dy = q.y - p.y, d = flatDist(p, q) + (dy > 0.7 ? dy * 4 : -dy * 1.2);
        if (dy < maxUp && d < bd) { bd = d; best = n; }
      }
      if (best >= 0) break;
    }
    return best;
  }

  /** A* from one point to another. `salt` nudges costs so team-mates fan out over different routes. */
  path(a: V3, b: V3, salt = 0): PathStep[] | null {
    const s = this.nearest(a), e = this.nearest(b);
    if (s < 0 || e < 0) return null;
    const KINDS: LinkKind[] = ['walk', 'jump', 'pad', 'eyelet'];
    const E = this.nodes[e], run = ++this.run, heap: [number, number][] = [[0, s]];
    const { g, from, kind, stamp, nodes, links } = this;
    g[s] = 0; from[s] = -1; stamp[s] = run;
    const closed = new Set<number>();
    while (heap.length) {
      const [, n] = pop(heap);
      if (n === e) {
        const out: PathStep[] = [];
        for (let k = e; k >= 0; k = from[k]) out.push({ pos: nodes[k], kind: k === s ? 'walk' : KINDS[kind[k]], node: k });
        return out.reverse();
      }
      if (closed.has(n)) continue;
      closed.add(n);
      for (const l of links[n]) {
        const jitter = salt ? 1 + (((Math.imul(l.to + salt, 2654435761) >>> 24) & 63) / 64) * 0.9 : 1;
        const c = g[n] + l.cost * jitter;
        if (stamp[l.to] === run && g[l.to] <= c) continue;
        stamp[l.to] = run; g[l.to] = c; from[l.to] = n; kind[l.to] = KINDS.indexOf(l.kind);
        push(heap, [c + dist(nodes[l.to], E) * 0.7, l.to]);
      }
    }
    return null;
  }
}

function push(h: [number, number][], v: [number, number]): void {
  let i = h.push(v) - 1;
  while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= v[0]) break; h[i] = h[p]; i = p; }
  h[i] = v;
}
function pop(h: [number, number][]): [number, number] {
  const top = h[0], v = h.pop()!;
  if (!h.length) return top;
  let i = 0;
  for (;;) { let c = i * 2 + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++; if (h[c][0] >= v[0]) break; h[i] = h[c]; i = c; }
  h[i] = v;
  return top;
}

const cache = new WeakMap<MapDef, { spatial: Spatial; nav: Nav }>();
export function navFor(map: MapDef): { spatial: Spatial; nav: Nav } {
  let c = cache.get(map);
  if (!c) { const spatial = new Spatial(map.solids); c = { spatial, nav: new Nav(map, spatial) }; cache.set(map, c); }
  return c;
}
