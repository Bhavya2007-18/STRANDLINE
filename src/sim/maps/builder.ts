import { MOVE } from '../config';
import { makeFrame } from '../eyelets';
import { v3 } from '../math';
import type { Decor, Fabric, Frame, MapDef, Pad, PickupSpot, Shape, Solid, V3 } from '../types';

type Meta = Pick<MapDef, 'id' | 'name' | 'blurb' | 'trait' | 'halfX' | 'halfZ' | 'killY' | 'look'>;
type Tint = number | [number, number];

/**
 * Lays out an arena. Every call also places its twin turned half a circle about the centre,
 * so both houses always get exactly the same map.
 */
export class Builder {
  private solids: Solid[] = [];
  private anchors: V3[] = [];
  private pads: Pad[] = [];
  private spawns: [V3[], V3[]] = [[], []];
  private spots: PickupSpot[] = [];
  private patches: V3[] = [];
  private eyelets: { a: Frame; b: Frame }[] = [];
  private decor: Decor[] = [];
  constructor(private readonly meta: Meta) {}

  private put(x: number, y: number, z: number, w: number, h: number, d: number, fabric: Fabric, color: number, shape: Shape): void {
    this.solids.push({ id: this.solids.length, minX: x - w / 2, maxX: x + w / 2, minY: y, maxY: y + h, minZ: z - d / 2, maxZ: z + d / 2, fabric, color, shape });
  }
  /** x and z are the centre, y is the underside. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, fabric: Fabric, tint: Tint, shape: Shape = 'box'): this {
    const [a, b] = Array.isArray(tint) ? tint : [tint, tint];
    this.put(x, y, z, w, h, d, fabric, a, shape);
    if (x !== 0 || z !== 0) this.put(-x, y, -z, w, h, d, fabric, b, shape);
    return this;
  }
  spool(x: number, y: number, z: number, r: number, h: number, tint: Tint): this { return this.box(x, y, z, r * 1.78, h, r * 1.78, 'knit', tint, 'spool'); }
  button(x: number, y: number, z: number, r: number, h: number, tint: Tint): this { return this.box(x, y, z, r * 1.78, h, r * 1.78, 'metal', tint, 'button'); }
  /** A walkable run of slabs between two points that share an x or a z. Solid down to `down` if given. */
  ribbon(a: [number, number, number], b: [number, number, number], width: number, fabric: Fabric, tint: Tint, down?: number): this {
    const alongX = a[2] === b[2], length = Math.abs(alongX ? b[0] - a[0] : b[2] - a[2]), rise = b[1] - a[1];
    const n = Math.max(1, Math.ceil(Math.abs(rise) / 0.5)), run = length / n;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, top = a[1] + (rise * (i + 1)) / n, under = down ?? top - 0.5;
      const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
      this.box(x, under, z, alongX ? run : width, top - under, alongX ? width : run, fabric, tint);
    }
    return this;
  }
  walls(h: number, fabric: Fabric, tint: number, y = 0): this {
    const { halfX: X, halfZ: Z } = this.meta;
    return this.box(X + 1, y, 0, 2, h, Z * 2 + 4, fabric, tint).box(0, y, Z + 1, X * 2, h, 2, fabric, tint);
  }
  pin(x: number, y: number, z: number): this { this.anchors.push(v3(x, y, z)); if (x !== 0 || z !== 0) this.anchors.push(v3(-x, y, -z)); return this; }
  pad(p: [number, number, number], t: [number, number, number], arc = 3): this {
    for (const s of [1, -1]) {
      const pos = v3(p[0] * s, p[1], p[2] * s), target = v3(t[0] * s, t[1], t[2] * s);
      const apex = Math.max(target.y - pos.y, 0) + arc, vy = Math.sqrt(2 * MOVE.gravity * apex);
      const time = vy / MOVE.gravity + Math.sqrt((2 * (pos.y + apex - target.y)) / MOVE.gravity);
      this.pads.push({ pos, target, time, vel: v3((target.x - pos.x) / time, vy, (target.z - pos.z) / time) });
    }
    return this;
  }
  spot(group: PickupSpot['group'], x: number, y: number, z: number): this {
    this.spots.push({ group, pos: v3(x, y, z) });
    if (x !== 0 || z !== 0) this.spots.push({ group, pos: v3(-x, y, -z) });
    return this;
  }
  patch(x: number, y: number, z: number): this { this.patches.push(v3(x, y, z)); if (x !== 0 || z !== 0) this.patches.push(v3(-x, y, -z)); return this; }
  spawn(x: number, y: number, z: number): this { this.spawns[0].push(v3(x, y, z)); this.spawns[1].push(v3(-x, y, -z)); return this; }
  eyelet(a: [number, number, number], an: [number, number, number], b: [number, number, number], bn: [number, number, number]): this {
    for (const s of [1, -1]) this.eyelets.push({
      a: makeFrame(v3(a[0] * s, a[1], a[2] * s), v3(an[0] * s, an[1], an[2] * s)),
      b: makeFrame(v3(b[0] * s, b[1], b[2] * s), v3(bn[0] * s, bn[1], bn[2] * s)),
    });
    return this;
  }
  /** Scenery outside the play area. Never solid. */
  deco(kind: Decor['kind'], x: number, y: number, z: number, s: number, color: number, rot = 0): this { this.decor.push({ kind, x, y, z, s, color, rot }); return this; }
  done(): MapDef {
    return { ...this.meta, solids: this.solids, anchors: this.anchors, pads: this.pads, spawns: this.spawns, spots: this.spots, patches: this.patches, eyelets: this.eyelets, decor: this.decor };
  }
}
