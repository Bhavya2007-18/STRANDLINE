import { BALANCE } from './core/balance';
import { SpatialIndex } from './sim/world/SpatialIndex';
import type { AabbSolid, EnemyArchetype, Vec3 } from './types';

export type { BossAttackKind, SimEnemy as EnemyActor } from './sim/enemies/EnemyManager';

const spatialCache = new WeakMap<readonly AabbSolid[], SpatialIndex>();

/**
 * Pure slab ray-vs-AABB LOS helper backed by SpatialIndex.
 */
export function hasLineOfSight(from: Vec3, to: Vec3, solids: AabbSolid[]): boolean {
  let idx = spatialCache.get(solids);
  if (!idx) {
    idx = new SpatialIndex(solids);
    spatialCache.set(solids, idx);
  }
  return idx.hasLineOfSight(from, to);
}

/**
 * Selects a spawn point safely away from the player within engagement range.
 */
export function selectSafeSpawnPoint(
  pool: Vec3[],
  playerPos: Vec3,
  seedIndex: number,
  minSafeDist = BALANCE.ai.spawnMinSafeDist,
  maxEngageDist = BALANCE.ai.spawnMaxEngageDist,
): Vec3 {
  const localCandidates = pool.filter((pt) => {
    const d = Math.hypot(pt.x - playerPos.x, pt.z - playerPos.z);
    return d >= minSafeDist && d <= maxEngageDist;
  });
  if (localCandidates.length > 0) {
    return { ...localCandidates[seedIndex % localCandidates.length] };
  }
  const candidates = pool.filter((pt) => {
    const d = Math.hypot(pt.x - playerPos.x, pt.z - playerPos.z);
    return d >= minSafeDist;
  });
  if (candidates.length > 0) {
    return { ...candidates[seedIndex % candidates.length] };
  }
  let best = pool[0];
  let bestD = -1;
  for (const pt of pool) {
    const d = Math.hypot(pt.x - playerPos.x, pt.z - playerPos.z);
    if (d > bestD) {
      bestD = d;
      best = pt;
    }
  }
  return { ...best };
}

/**
 * Evaluates whether a boss damage tick triggers Phase 2 Overdrive (<= 50% HP, once).
 */
export function shouldTriggerBossPhase2(
  archetype: EnemyArchetype,
  currentlyPhase2: boolean,
  hp: number,
  maxHp: number,
): boolean {
  return (
    archetype === 'boss' &&
    !currentlyPhase2 &&
    hp > 0 &&
    hp <= maxHp * BALANCE.ai.bossPhase2Threshold
  );
}
