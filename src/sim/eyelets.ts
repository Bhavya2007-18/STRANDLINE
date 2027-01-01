import { BODY, EYELET } from './config';
import { add, clone, cross, dot, flatDist, norm, sub, v3 } from './math';
import type { Spatial } from './spatial';
import type { Eyelet, EyeletPair, Frame, Solid, V3 } from './types';

export function makeFrame(pos: V3, n: V3): Frame {
  const up = Math.abs(n.y) > 0.7 ? v3(0, 0, -1) : v3(0, 1, 0);
  const right = norm(cross(up, n));
  return { pos: clone(pos), n: clone(n), right, up };
}

/** Direction carried from the front of one eyelet out of the front of another. */
export function carryDir(d: V3, from: Frame, to: Frame): V3 {
  const r = -dot(d, from.right), u = dot(d, from.up), n = -dot(d, from.n);
  return {
    x: to.right.x * r + to.up.x * u + to.n.x * n,
    y: to.right.y * r + to.up.y * u + to.n.y * n,
    z: to.right.z * r + to.up.z * u + to.n.z * n,
  };
}
export const carryPoint = (p: V3, from: Frame, to: Frame): V3 => add(to.pos, carryDir(sub(p, from.pos), from, to));

/** How far from the centre of the opening a point is: under 1 is inside. */
export function openingRadius(p: V3, e: Frame): number {
  const d = sub(p, e.pos);
  return Math.hypot(dot(d, e.right) / EYELET.rx, dot(d, e.up) / EYELET.ry);
}

/** Where segment a-b meets the eyelet's plane from its front side, or -1. */
export function crossing(a: V3, b: V3, e: Frame, slack = 1): number {
  const da = dot(sub(a, e.pos), e.n), db = dot(sub(b, e.pos), e.n);
  if (da <= 0 || db > 0) return -1;
  const t = da / (da - db);
  return openingRadius(add(a, sub(b, a), t), e) <= slack ? t : -1;
}

const axis = (s: Solid, n: V3): [number, number, number, number] => {
  // extents of the face along (right, up) for an axis-aligned normal
  if (Math.abs(n.x) > 0.7) return [s.minZ, s.maxZ, s.minY, s.maxY];
  if (Math.abs(n.z) > 0.7) return [s.minX, s.maxX, s.minY, s.maxY];
  return [s.minX, s.maxX, s.minZ, s.maxZ];
};

/** Finds a legal spot for an eyelet near a hit point, or null. */
export function fitEyelet(spatial: Spatial, solid: Solid, hit: V3, n: V3, others: readonly EyeletPair[], owner: number, slot: 0 | 1): Frame | null {
  if (solid.fabric === 'metal') return null;
  const flat = Math.abs(n.y) > 0.7;
  const [u0, u1, v0, v1] = axis(solid, n);
  const mu = EYELET.rx + 0.1, mv = EYELET.ry + 0.1;
  if (u1 - u0 < mu * 2 || v1 - v0 < mv * 2) return null;
  const p = clone(hit);
  const fit = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
  if (Math.abs(n.x) > 0.7) { p.z = fit(p.z, u0 + mu, u1 - mu); p.y = fit(p.y, v0 + mv, v1 - mv); }
  else if (Math.abs(n.z) > 0.7) { p.x = fit(p.x, u0 + mu, u1 - mu); p.y = fit(p.y, v0 + mv, v1 - mv); }
  else { p.x = fit(p.x, u0 + mu, u1 - mu); p.z = fit(p.z, v0 + mv, v1 - mv); }
  if (!flat) {
    // lift clear of a floor that covers the foot of the wall
    const front = add(p, n, 0.6);
    const down = spatial.raycastSolids(front, v3(0, -1, 0), EYELET.ry + 0.1);
    if (down.hit) p.y = down.point.y + EYELET.ry + 0.1;
    if (p.y > v1 - mv + 0.01) return null;
  }
  const f = makeFrame(add(p, n, 0.03), n);
  // the opening and the space in front of it must be clear
  for (const [r, u] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]] as const) {
    const q = add(add(add(f.pos, f.right, r * EYELET.rx), f.up, u * EYELET.ry), n, 0.35);
    if (spatial.isPointInsideSolid(q)) return null;
  }
  if (spatial.isPointInsideSolid(add(f.pos, n, flat ? BODY.stand : 1))) return null;
  for (const pair of others) {
    for (const e of [pair.a, pair.b]) {
      if (!e || (e.owner === owner && e.slot === slot)) continue;
      if (dot(e.n, n) > 0.9 && flatDist(e.pos, f.pos) < EYELET.rx * 2.1 && Math.abs(e.pos.y - f.pos.y) < EYELET.ry * 2.1) return null;
    }
  }
  return f;
}

/** Tries every open eyelet pair; returns the one a body would enter this step. */
export function findEntry(pairs: readonly EyeletPair[], centre: V3, vel: V3, height: number, dt: number): { entry: Eyelet; exit: Eyelet } | null {
  for (const p of pairs) {
    if (!p.a || !p.b) continue;
    for (const [entry, exit] of [[p.a, p.b], [p.b, p.a]] as const) {
      const ext = Math.abs(entry.n.y) > 0.7 ? height / 2 : BODY.radius;
      const d = dot(sub(centre, entry.pos), entry.n);
      const vn = dot(vel, entry.n);
      if (vn > -0.3 || d < -0.6 || d + vn * dt > ext + 0.06) continue;
      if (openingRadius(centre, entry) <= 1) return { entry, exit };
    }
  }
  return null;
}
