import type { EnemyArchetype, HitVolumeKind, Vec3 } from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import { segmentVsSphere } from '../collision';

export type EnemyAiState = 'patrol' | 'telegraph' | 'attack' | 'recover' | 'reposition';
export type AwarenessState = 'Unaware' | 'Alerted' | 'Engaged' | 'Searching';
export type BossAttackKind = 'slash' | 'flashstep' | 'barrage' | 'skybeam';

export interface EnemyHitVolume {
  readonly kind: HitVolumeKind;
  readonly center: Vec3;
  readonly radius: number;
}

export interface EnemyHitResult {
  readonly enemy: SimEnemy;
  readonly t: number;
  readonly hitPosition: Vec3;
  readonly hitVolume: HitVolumeKind;
}

export interface SimEnemy {
  readonly id: number;
  readonly archetype: EnemyArchetype;
  pos: Vec3;
  prevPos: Vec3;
  vel: Vec3;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  dying: boolean;
  dyingTimer: number;
  hitFlashTimer: number;
  staggerTimer: number;
  state: EnemyAiState;
  stateTimer: number;
  cooldownTimer: number;
  awareness: AwarenessState;
  awarenessTimer: number;
  lastKnownPlayerPos: Vec3;
  hasLastKnownPos: boolean;
  portalBlindTimer: number;
  aimExposedTime: number;
  evadeCooldown: number;
  braceTimer: number;
  braceCooldown: number;
  shotsSinceRelocate: number;
  orbitAngle: number;
  orbitDir: 1 | -1;
  chargeDir: Vec3;
  homePos: Vec3;
  targetPos: Vec3;
  tokenId: number | null;
  waitForTokenTime: number;
  isTutorialDummy: boolean;
  scored: boolean;
  // Boss-specific state
  bossPhase2: boolean;
  bossAttackKind: BossAttackKind;
  bossAttackCallout: string;
  bossAnimTime: number;
  bossAuraTimer: number;
  bossSkyBeamTimer: number;
  bossTargetPos: Vec3;
  // Nav waypoints
  navPath: Vec3[];
  navIndex: number;
}

/**
 * Pure data-driven enemy hit volume definitions derived from BALANCE.archetypes.
 * Eliminates hard-coded sphere offsets and enables swept segment / ray tests without meshes (fixes D34).
 */
export function getEnemyHitVolumes(en: Readonly<SimEnemy>): EnemyHitVolume[] {
  const prof = BALANCE.archetypes[en.archetype];
  const bodyCenter: Vec3 = {
    x: en.pos.x,
    y: en.pos.y + prof.bodyCenterY,
    z: en.pos.z,
  };

  if (en.archetype === 'aegis') {
    const fwdX = Math.sin(en.yaw);
    const fwdZ = Math.cos(en.yaw);
    const rearCore: Vec3 = {
      x: en.pos.x - fwdX * 0.95,
      y: en.pos.y + prof.weakpointCenterY,
      z: en.pos.z - fwdZ * 0.95,
    };
    return [
      { kind: 'weakpoint', center: rearCore, radius: prof.weakpointRadius },
      { kind: 'body', center: bodyCenter, radius: prof.bodyRadius },
    ];
  }

  if (en.archetype === 'sniper') {
    const headCenter: Vec3 = {
      x: en.pos.x,
      y: en.pos.y + prof.weakpointCenterY,
      z: en.pos.z,
    };
    return [
      { kind: 'weakpoint', center: headCenter, radius: prof.weakpointRadius },
      { kind: 'body', center: bodyCenter, radius: prof.bodyRadius },
    ];
  }

  if (en.archetype === 'boss') {
    const coreCenter: Vec3 = {
      x: en.pos.x + Math.sin(en.yaw) * 0.65,
      y: en.pos.y + prof.weakpointCenterY,
      z: en.pos.z + Math.cos(en.yaw) * 0.65,
    };
    return [
      { kind: 'core', center: coreCenter, radius: prof.weakpointRadius },
      { kind: 'body', center: bodyCenter, radius: prof.bodyRadius },
    ];
  }

  // Strider / Viper
  const coreCenter: Vec3 = {
    x: en.pos.x,
    y: en.pos.y + prof.weakpointCenterY,
    z: en.pos.z,
  };
  return [
    { kind: 'weakpoint', center: coreCenter, radius: prof.weakpointRadius },
    { kind: 'body', center: bodyCenter, radius: prof.bodyRadius },
  ];
}

/**
 * Resolves exact hit volume kind for a given impact point on an enemy (including Aegis front shield arc).
 */
function classifyHitVolume(en: Readonly<SimEnemy>, hitPos: Readonly<Vec3>, initialKind: HitVolumeKind): HitVolumeKind {
  if (en.archetype === 'aegis') {
    const fwdX = Math.sin(en.yaw);
    const fwdZ = Math.cos(en.yaw);
    const toHitX = hitPos.x - en.pos.x;
    const toHitZ = hitPos.z - en.pos.z;
    const len = Math.hypot(toHitX, toHitZ) || 1;
    const frontDot = (toHitX / len) * fwdX + (toHitZ / len) * fwdZ;
    if (frontDot > 0.35 && en.state !== 'recover') {
      return 'shield';
    }
    if (frontDot < -0.2 || initialKind === 'weakpoint') {
      return 'weakpoint';
    }
    return 'body';
  }
  return initialKind;
}

/**
 * Authoritative owner of all simulated enemies (standard archetypes + KAZE-ZERO boss).
 */
export class EnemyManager {
  public readonly enemies: SimEnemy[] = [];
  private nextEnemyId = 1;
  private readonly events: EventBus;

  constructor(events: EventBus) {
    this.events = events;
  }

  public reset(): void {
    this.enemies.length = 0;
    this.nextEnemyId = 1;
  }

  public spawn(opts: {
    archetype: EnemyArchetype;
    position: Vec3;
    hpScale: number;
    isTutorialDummy: boolean;
    orbitAngle: number;
    orbitDir: 1 | -1;
    initialCooldown: number;
    tick: number;
  }): SimEnemy {
    const prof = BALANCE.archetypes[opts.archetype];
    const baseHp = opts.isTutorialDummy ? prof.tutorialHp : prof.baseHp;
    const maxHp = Math.round(baseHp * opts.hpScale);

    const enemy: SimEnemy = {
      id: this.nextEnemyId++,
      archetype: opts.archetype,
      pos: { ...opts.position },
      prevPos: { ...opts.position },
      vel: { x: 0, y: 0, z: 0 },
      yaw: 0,
      hp: maxHp,
      maxHp,
      alive: true,
      dying: false,
      dyingTimer: 0,
      hitFlashTimer: 0,
      staggerTimer: 0,
      state: 'patrol',
      stateTimer: 1.0,
      cooldownTimer: opts.initialCooldown,
      awareness: opts.archetype === 'boss' ? 'Engaged' : 'Unaware',
      awarenessTimer: 0,
      lastKnownPlayerPos: { ...opts.position },
      hasLastKnownPos: false,
      portalBlindTimer: 0,
      aimExposedTime: 0,
      evadeCooldown: 0,
      braceTimer: 0,
      braceCooldown: 0,
      shotsSinceRelocate: 0,
      orbitAngle: opts.orbitAngle,
      orbitDir: opts.orbitDir,
      chargeDir: { x: 0, y: 0, z: 1 },
      homePos: { ...opts.position },
      targetPos: { ...opts.position },
      tokenId: null,
      waitForTokenTime: 0,
      isTutorialDummy: opts.isTutorialDummy,
      scored: false,
      bossPhase2: false,
      bossAttackKind: 'slash',
      bossAttackCallout: '',
      bossAnimTime: 0,
      bossAuraTimer: opts.archetype === 'boss' ? 1.2 : 0,
      bossSkyBeamTimer: opts.archetype === 'boss' ? 2.6 : 0,
      bossTargetPos: { ...opts.position },
      navPath: [],
      navIndex: 0,
    };

    this.enemies.push(enemy);
    this.events.emit({
      type: 'enemy.spawned',
      tick: opts.tick,
      enemyId: enemy.id,
      archetype: enemy.archetype,
      position: { ...enemy.pos },
      isTutorialDummy: enemy.isTutorialDummy,
    });
    return enemy;
  }

  public getById(id: number): SimEnemy | undefined {
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].id === id) return this.enemies[i];
    }
    return undefined;
  }

  public getBoss(): SimEnemy | undefined {
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].archetype === 'boss' && (this.enemies[i].alive || this.enemies[i].dying)) {
        return this.enemies[i];
      }
    }
    return undefined;
  }

  public countAlive(excludeTutorialDummies = false): number {
    let n = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.alive && (!excludeTutorialDummies || !e.isTutorialDummy)) n++;
    }
    return n;
  }

  public countDying(excludeTutorialDummies = false): number {
    let n = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive && e.dying && (!excludeTutorialDummies || !e.isTutorialDummy)) n++;
    }
    return n;
  }

  /** Swept segment test against all living enemy hit volumes (fixes D02 & D34). */
  public segmentcastEnemies(
    from: Readonly<Vec3>,
    to: Readonly<Vec3>,
    projectileRadius: number,
    ignoreIds?: ReadonlySet<number>,
  ): EnemyHitResult | null {
    let best: EnemyHitResult | null = null;
    let bestT = 2;

    for (let i = 0; i < this.enemies.length; i++) {
      const en = this.enemies[i];
      if (!en.alive) continue;
      if (ignoreIds?.has(en.id)) continue;

      const volumes = getEnemyHitVolumes(en);
      let enemyBestT = 2;
      let enemyBestKind: HitVolumeKind = 'body';

      // Evaluate weakpoint / core first so concentric inner weakpoints aren't overwritten by outer body sphere
      let matchedInnerCrit = false;
      for (let v = 0; v < volumes.length; v++) {
        const vol = volumes[v];
        const t = segmentVsSphere(from, to, vol.center, vol.radius + projectileRadius);
        if (t === null) continue;
        if (vol.kind === 'weakpoint' || vol.kind === 'core') {
          enemyBestT = t;
          enemyBestKind = vol.kind;
          matchedInnerCrit = true;
        } else if (!matchedInnerCrit && t < enemyBestT) {
          enemyBestT = t;
          enemyBestKind = vol.kind;
        } else if (en.archetype === 'aegis' && matchedInnerCrit && t < enemyBestT) {
          // For Aegis, check if earlier body impact hit the front shield before reaching rear core
          const bodyHitPos: Vec3 = {
            x: from.x + (to.x - from.x) * t,
            y: from.y + (to.y - from.y) * t,
            z: from.z + (to.z - from.z) * t,
          };
          if (classifyHitVolume(en, bodyHitPos, 'body') === 'shield') {
            enemyBestT = t;
            enemyBestKind = 'shield';
            matchedInnerCrit = false;
          }
        }
      }

      if (enemyBestT <= 1 && enemyBestT < bestT) {
        bestT = enemyBestT;
        const hitPos: Vec3 = {
          x: from.x + (to.x - from.x) * enemyBestT,
          y: from.y + (to.y - from.y) * enemyBestT,
          z: from.z + (to.z - from.z) * enemyBestT,
        };
        best = {
          enemy: en,
          t: enemyBestT,
          hitPosition: hitPos,
          hitVolume: classifyHitVolume(en, hitPos, enemyBestKind),
        };
      }
    }

    return best;
  }

  /** Aim raycast against enemy hit volumes (headless replacement for mesh raycast). */
  public raycastEnemies(
    origin: Readonly<Vec3>,
    dir: Readonly<Vec3>,
    maxDist: number,
  ): { hit: boolean; distance: number; point: Vec3; enemy: SimEnemy | null } {
    const end: Vec3 = {
      x: origin.x + dir.x * maxDist,
      y: origin.y + dir.y * maxDist,
      z: origin.z + dir.z * maxDist,
    };
    const res = this.segmentcastEnemies(origin, end, 0.08);
    if (!res) {
      return { hit: false, distance: maxDist, point: end, enemy: null };
    }
    return {
      hit: true,
      distance: res.t * maxDist,
      point: res.hitPosition,
      enemy: res.enemy,
    };
  }

  /** Steps hit-flash timers and dying fall animations, purging finished corpses deterministically. */
  public stepLifecycle(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      if (en.hitFlashTimer > 0) {
        en.hitFlashTimer = Math.max(0, en.hitFlashTimer - dt);
      }
      if (!en.alive && en.dying) {
        en.prevPos.x = en.pos.x;
        en.prevPos.y = en.pos.y;
        en.prevPos.z = en.pos.z;
        en.dyingTimer -= dt;
        en.vel.y -= 18 * dt;
        en.pos.x += en.vel.x * dt;
        en.pos.y += en.vel.y * dt;
        en.pos.z += en.vel.z * dt;
        if (en.dyingTimer <= 0) {
          en.dying = false;
          this.enemies.splice(i, 1);
        }
      }
    }
  }
}
