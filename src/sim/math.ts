import type { V3 } from './types';

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const copy = (o: V3, a: Readonly<V3>): V3 => { o.x = a.x; o.y = a.y; o.z = a.z; return o; };
export const clone = (a: Readonly<V3>): V3 => ({ x: a.x, y: a.y, z: a.z });
export const add = (a: Readonly<V3>, b: Readonly<V3>, s = 1): V3 => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s });
export const sub = (a: Readonly<V3>, b: Readonly<V3>): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const dot = (a: Readonly<V3>, b: Readonly<V3>): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Readonly<V3>, b: Readonly<V3>): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const len = (a: Readonly<V3>): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: Readonly<V3>, b: Readonly<V3>): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const flatDist = (a: Readonly<V3>, b: Readonly<V3>): number => Math.hypot(a.x - b.x, a.z - b.z);
export const norm = (a: Readonly<V3>): V3 => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const wrap = (a: number): number => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };

/** yaw 0 looks along -Z, positive yaw turns left; same convention as a Three.js YXZ camera. */
export const lookDir = (yaw: number, pitch: number): V3 => {
  const c = Math.cos(pitch);
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
};
export const yawOf = (d: Readonly<V3>): number => Math.atan2(-d.x, -d.z);
export const pitchOf = (d: Readonly<V3>): number => Math.atan2(d.y, Math.hypot(d.x, d.z));
