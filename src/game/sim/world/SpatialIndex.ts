import type { AabbSolid, Vec3 } from '../../types';

export interface SolidRayHit {
  hit: boolean;
  t: number; // distance along ray (or fraction [0..1] for segmentcast)
  point: Vec3;
  normal: Vec3;
  solid: AabbSolid | null;
}

const CELL_SIZE = 16;

function cellCoord(v: number): number {
  return Math.floor(v / CELL_SIZE);
}

function cellKey(cx: number, cz: number): number {
  // Packs signed cell coords (-512..511) cleanly into one safe integer
  return ((cx + 1024) << 12) | (cz + 1024);
}

/**
 * Uniform 16m XZ spatial grid over authoritative WorldDefinition solids.
 * Replaces brute-force O(N) loops and Three.js mesh raycasts inside gameplay simulation.
 */
export class SpatialIndex {
  public readonly solids: readonly AabbSolid[];
  private readonly cells = new Map<number, number[]>();
  private readonly stamps: Uint32Array;
  private currentStamp = 0;

  constructor(solids: readonly AabbSolid[]) {
    this.solids = solids;
    this.stamps = new Uint32Array(solids.length);

    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      const x0 = cellCoord(s.minX);
      const x1 = cellCoord(s.maxX);
      const z0 = cellCoord(s.minZ);
      const z1 = cellCoord(s.maxZ);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const key = cellKey(cx, cz);
          let bucket = this.cells.get(key);
          if (!bucket) {
            bucket = [];
            this.cells.set(key, bucket);
          }
          bucket.push(i);
        }
      }
    }
  }

  private nextStamp(): number {
    this.currentStamp = (this.currentStamp + 1) >>> 0;
    if (this.currentStamp === 0) {
      this.stamps.fill(0);
      this.currentStamp = 1;
    }
    return this.currentStamp;
  }

  /** Appends all solids intersecting the given AABB into `out` (caller clears `out` or sets length=0). */
  public queryAabb(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    out: AabbSolid[],
  ): AabbSolid[] {
    out.length = 0;
    const stamp = this.nextStamp();
    const x0 = cellCoord(minX);
    const x1 = cellCoord(maxX);
    const z0 = cellCoord(minZ);
    const z1 = cellCoord(maxZ);

    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const bucket = this.cells.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (let j = 0; j < bucket.length; j++) {
          const idx = bucket[j];
          if (this.stamps[idx] === stamp) continue;
          this.stamps[idx] = stamp;
          const b = this.solids[idx];
          if (
            maxX >= b.minX &&
            minX <= b.maxX &&
            maxY >= b.minY &&
            minY <= b.maxY &&
            maxZ >= b.minZ &&
            minZ <= b.maxZ
          ) {
            out.push(b);
          }
        }
      }
    }
    return out;
  }

  /** Tests if a point lies strictly inside any solid (with optional margin). */
  public isPointInsideSolid(p: Readonly<Vec3>, margin = 0): boolean {
    const bucket = this.cells.get(cellKey(cellCoord(p.x), cellCoord(p.z)));
    if (!bucket) return false;
    for (let i = 0; i < bucket.length; i++) {
      const b = this.solids[bucket[i]];
      if (
        p.x > b.minX - margin &&
        p.x < b.maxX + margin &&
        p.y > b.minY - margin &&
        p.y < b.maxY + margin &&
        p.z > b.minZ - margin &&
        p.z < b.maxZ + margin
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Exact NaN-safe slab raycast against world solids using spatial cell traversal.
   * `dir` must be normalized; returns hit distance `t` in meters along `dir`.
   */
  public raycastSolids(
    origin: Readonly<Vec3>,
    dir: Readonly<Vec3>,
    maxDist: number,
    filter?: (solid: AabbSolid) => boolean,
    ignoreSolidId?: string | null,
  ): SolidRayHit {
    const endX = origin.x + dir.x * maxDist;
    const endY = origin.y + dir.y * maxDist;
    const endZ = origin.z + dir.z * maxDist;
    const res = this.segmentcastSolids(
      origin,
      { x: endX, y: endY, z: endZ },
      filter,
      ignoreSolidId,
      0.0001,
      1.0,
    );
    if (res.hit) {
      res.t *= maxDist;
    }
    return res;
  }

  /**
   * Swept segment cast `from -> to` against world solids.
   * Returns `t` as normalized segment parameter in `[minFrac, maxFrac]`.
   */
  public segmentcastSolids(
    from: Readonly<Vec3>,
    to: Readonly<Vec3>,
    filter?: (solid: AabbSolid) => boolean,
    ignoreSolidId?: string | null,
    minFrac = 0,
    maxFrac = 1,
  ): SolidRayHit {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;

    let bestT = maxFrac + 1;
    let bestSolid: AabbSolid | null = null;
    let bestNx = 0;
    let bestNy = 0;
    let bestNz = 0;

    const stamp = this.nextStamp();

    // 2D DDA grid traversal over XZ cells crossed by segment
    const x0 = cellCoord(from.x);
    const z0 = cellCoord(from.z);
    const x1 = cellCoord(to.x);
    const z1 = cellCoord(to.z);

    const minCx = Math.min(x0, x1);
    const maxCx = Math.max(x0, x1);
    const minCz = Math.min(z0, z1);
    const maxCz = Math.max(z0, z1);

    // If short segment (<= 6 cells wide), bounding-box cell sweep is faster and zero-branch;
    // for long rays, step DDA cleanly along XZ.
    const cellArea = (maxCx - minCx + 1) * (maxCz - minCz + 1);
    if (cellArea <= 36) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const bucket = this.cells.get(cellKey(cx, cz));
          if (!bucket) continue;
          for (let j = 0; j < bucket.length; j++) {
            const idx = bucket[j];
            if (this.stamps[idx] === stamp) continue;
            this.stamps[idx] = stamp;
            const b = this.solids[idx];
            if (ignoreSolidId && b.id === ignoreSolidId) continue;
            if (filter && !filter(b)) continue;
            const hit = testSegmentAabb(from, dx, dy, dz, b, minFrac, Math.min(maxFrac, bestT));
            if (hit && hit.t < bestT) {
              bestT = hit.t;
              bestSolid = b;
              bestNx = hit.nx;
              bestNy = hit.ny;
              bestNz = hit.nz;
            }
          }
        }
      }
    } else {
      // 2D Amanatides & Woo DDA in XZ
      let cx = x0;
      let cz = z0;
      const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
      const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
      const nextBoundaryX = stepX > 0 ? (cx + 1) * CELL_SIZE : cx * CELL_SIZE;
      const nextBoundaryZ = stepZ > 0 ? (cz + 1) * CELL_SIZE : cz * CELL_SIZE;
      let tMaxX = stepX !== 0 ? (nextBoundaryX - from.x) / dx : Infinity;
      let tMaxZ = stepZ !== 0 ? (nextBoundaryZ - from.z) / dz : Infinity;
      const tDeltaX = stepX !== 0 ? Math.abs(CELL_SIZE / dx) : Infinity;
      const tDeltaZ = stepZ !== 0 ? Math.abs(CELL_SIZE / dz) : Infinity;

      const maxSteps = Math.abs(x1 - x0) + Math.abs(z1 - z0) + 4;
      for (let step = 0; step <= maxSteps; step++) {
        const bucket = this.cells.get(cellKey(cx, cz));
        if (bucket) {
          for (let j = 0; j < bucket.length; j++) {
            const idx = bucket[j];
            if (this.stamps[idx] === stamp) continue;
            this.stamps[idx] = stamp;
            const b = this.solids[idx];
            if (ignoreSolidId && b.id === ignoreSolidId) continue;
            if (filter && !filter(b)) continue;
            const hit = testSegmentAabb(from, dx, dy, dz, b, minFrac, Math.min(maxFrac, bestT));
            if (hit && hit.t < bestT) {
              bestT = hit.t;
              bestSolid = b;
              bestNx = hit.nx;
              bestNy = hit.ny;
              bestNz = hit.nz;
            }
          }
        }
        if (cx === x1 && cz === z1) break;
        const tNextCell = Math.min(tMaxX, tMaxZ);
        if (bestSolid && tNextCell > bestT) break;
        if (tMaxX < tMaxZ) {
          cx += stepX;
          tMaxX += tDeltaX;
        } else {
          cz += stepZ;
          tMaxZ += tDeltaZ;
        }
      }
    }

    if (!bestSolid || bestT > maxFrac) {
      return {
        hit: false,
        t: maxFrac,
        point: { x: to.x, y: to.y, z: to.z },
        normal: { x: 0, y: 1, z: 0 },
        solid: null,
      };
    }

    return {
      hit: true,
      t: bestT,
      point: {
        x: from.x + dx * bestT,
        y: from.y + dy * bestT,
        z: from.z + dz * bestT,
      },
      normal: { x: bestNx, y: bestNy, z: bestNz },
      solid: bestSolid,
    };
  }

  /** Fast unobstructed line-of-sight query between two 3D points. */
  public hasLineOfSight(
    from: Readonly<Vec3>,
    to: Readonly<Vec3>,
    ignoreSolidId?: string | null,
  ): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    if (dx * dx + dy * dy + dz * dz < 1e-4) return true;
    const hit = this.segmentcastSolids(from, to, undefined, ignoreSolidId, 0.04, 0.96);
    return !hit.hit;
  }
}

function testSegmentAabb(
  from: Readonly<Vec3>,
  dx: number,
  dy: number,
  dz: number,
  b: AabbSolid,
  minT: number,
  maxT: number,
): { t: number; nx: number; ny: number; nz: number } | null {
  let tmin = minT;
  let tmax = maxT;
  let hitAxis = -1;
  let hitSign = 0;

  // X slab
  if (Math.abs(dx) <= 1e-7) {
    if (from.x < b.minX || from.x > b.maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (b.minX - from.x) * inv;
    let t2 = (b.maxX - from.x) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      hitAxis = 0;
      hitSign = sign;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Y slab
  if (Math.abs(dy) <= 1e-7) {
    if (from.y < b.minY || from.y > b.maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (b.minY - from.y) * inv;
    let t2 = (b.maxY - from.y) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      hitAxis = 1;
      hitSign = sign;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Z slab
  if (Math.abs(dz) <= 1e-7) {
    if (from.z < b.minZ || from.z > b.maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (b.minZ - from.z) * inv;
    let t2 = (b.maxZ - from.z) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      hitAxis = 2;
      hitSign = sign;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Handle ray starting inside box gracefully
  let nx = 0;
  let ny = 0;
  let nz = 0;
  if (hitAxis === 0) nx = hitSign;
  else if (hitAxis === 1) ny = hitSign;
  else if (hitAxis === 2) nz = hitSign;
  else {
    // Starting inside: approximate normal opposing ray direction
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    const adz = Math.abs(dz);
    if (adx >= ady && adx >= adz) nx = dx > 0 ? -1 : 1;
    else if (ady >= adz) ny = dy > 0 ? -1 : 1;
    else nz = dz > 0 ? -1 : 1;
  }

  return { t: tmin, nx, ny, nz };
}
