import type {
  BossPhase,
  CinematicState,
  EncounterState,
  EnemyArchetype,
  GameOutcome,
  GamePhase,
  PlayerState,
  Vec3,
} from '../types';
import { BALANCE, type WaveSpec } from '../core/balance';
import type { EventBus } from '../core/EventBus';
import { StateMachine } from '../core/fsm';
import type { SeededRng } from '../core/rng';
import type { ProjectileSystem } from './combat/ProjectileSystem';
import type { ScoreSystem } from './combat/ScoreSystem';
import type { AttackDirector } from './enemies/AttackDirector';
import type { EnemyManager } from './enemies/EnemyManager';
import type { NavigationGraph } from './world/NavigationGraph';
import type { SpatialIndex } from './world/SpatialIndex';
import {
  type WorldDefinition,
  getAdjacentSectors,
  getSectorAt,
} from './world/WorldDefinition';

export const ENCOUNTER_TRANSITIONS: Readonly<Record<EncounterState, readonly EncounterState[]>> = {
  Initializing: ['Title'],
  Title: ['Training', 'WaveIntro'],
  Training: ['WaveIntro', 'Title'],
  WaveIntro: ['Combat', 'BossIntro', 'Defeat', 'Title'],
  Combat: ['WaveClear', 'Defeat', 'Title'],
  WaveClear: ['WaveIntro', 'BossIntro', 'Victory', 'Title'],
  BossIntro: ['BossPhaseOne', 'Title'],
  BossPhaseOne: ['BossTransition', 'Victory', 'Defeat', 'Title'],
  BossTransition: ['BossPhaseTwo', 'Title'],
  BossPhaseTwo: ['Victory', 'Defeat', 'Title'],
  Victory: ['Title', 'WaveIntro', 'Training'],
  Defeat: ['Title', 'WaveIntro', 'Training'],
};

const PAUSABLE_STATES: ReadonlySet<EncounterState> = new Set([
  'Training',
  'WaveIntro',
  'Combat',
  'WaveClear',
  'BossPhaseOne',
  'BossPhaseTwo',
]);

/**
 * Validated safe spawn selection (fixes D19 & D24):
 * Prefers spawns of matching kind in player's sector & adjacent sectors, 18–140m away,
 * outside player LOS where possible, not inside solids, nav-reachable, chosen with SeededRng.
 */
export function selectValidatedSpawnPoint(
  kind: 'ground' | 'air' | 'sniper',
  playerPos: Readonly<Vec3>,
  world: WorldDefinition,
  spatial: SpatialIndex,
  nav: NavigationGraph,
  rng: SeededRng,
): Vec3 {
  const playerSector = getSectorAt(playerPos.x, playerPos.z).id;
  const allowedSectors = new Set(getAdjacentSectors(playerSector));
  const playerEye: Vec3 = { x: playerPos.x, y: playerPos.y + 1.66, z: playerPos.z };

  const allOfKind = world.spawnPoints.filter((sp) => sp.kind === kind);
  const validGeom = allOfKind.filter(
    (sp) => !spatial.isPointInsideSolid({ x: sp.position.x, y: sp.position.y + 0.5, z: sp.position.z }, 0.35),
  );
  const pool = validGeom.length > 0 ? validGeom : allOfKind;

  // Tier 1: adjacent sector + safe engage range + out of player LOS + nav reachable
  const tier1 = pool.filter((sp) => {
    if (!allowedSectors.has(sp.sectorId)) return false;
    const d = Math.hypot(sp.position.x - playerPos.x, sp.position.z - playerPos.z);
    if (d < BALANCE.ai.spawnMinSafeDist || d > BALANCE.ai.spawnMaxEngageDist) return false;
    if (spatial.hasLineOfSight(playerEye, { x: sp.position.x, y: sp.position.y + 1.0, z: sp.position.z })) {
      return false;
    }
    return nav.isReachableFrom(playerPos, sp.position);
  });
  if (tier1.length > 0) return { ...rng.pick(tier1).position };

  // Tier 2: safe engage range (any LOS), prefer adjacent sectors
  const tier2 = pool.filter((sp) => {
    const d = Math.hypot(sp.position.x - playerPos.x, sp.position.z - playerPos.z);
    return d >= BALANCE.ai.spawnMinSafeDist && d <= BALANCE.ai.spawnMaxEngageDist;
  });
  if (tier2.length > 0) return { ...rng.pick(tier2).position };

  // Tier 3: at least minSafeDist away
  const tier3 = pool.filter((sp) => {
    const d = Math.hypot(sp.position.x - playerPos.x, sp.position.z - playerPos.z);
    return d >= BALANCE.ai.spawnMinSafeDist;
  });
  if (tier3.length > 0) return { ...rng.pick(tier3).position };

  // Fallback: farthest spawn point
  let farthest = pool[0];
  let bestD = -1;
  for (const sp of pool) {
    const d = Math.hypot(sp.position.x - playerPos.x, sp.position.z - playerPos.z);
    if (d > bestD) {
      bestD = d;
      farthest = sp;
    }
  }
  return { ...farthest.position };
}

/**
 * Authoritative Encounter & Progression State Machine (fixes D17, D18, D19).
 * Owns wave transitions, validated spawning, strict completion predicate, boss intro/transition,
 * and once-only victory/defeat finalization.
 */
export class EncounterDirector {
  public readonly fsm: StateMachine<EncounterState>;
  public paused = false;
  public mapOpen = false;
  public waveIndex = 0;
  public waveBanner = '';
  public waveBannerTimer = 0;
  public outcome: GameOutcome = null;

  public cinematic: CinematicState = {
    active: false,
    kind: null,
    title: '',
    subtitle: '',
    progress: 0,
  };

  private spawnQueue: EnemyArchetype[] = [];
  private pendingSpawns = 0;
  private spawnTimer = 0;
  private stateTimer = 0;
  private cinematicDuration = 0;
  private deathDelayTimer = 0;
  private runFinalized = false;
  private bestScoreRef = 0;

  private readonly world: WorldDefinition;
  private readonly spatial: SpatialIndex;
  private readonly nav: NavigationGraph;
  private readonly enemies: EnemyManager;
  private readonly director: AttackDirector;
  private readonly projectiles: ProjectileSystem;
  private readonly score: ScoreSystem;
  private readonly events: EventBus;
  private readonly rng: SeededRng;
  private unsubs: Array<() => void> = [];

  constructor(deps: {
    world: WorldDefinition;
    spatial: SpatialIndex;
    nav: NavigationGraph;
    enemies: EnemyManager;
    director: AttackDirector;
    projectiles: ProjectileSystem;
    score: ScoreSystem;
    events: EventBus;
    rng: SeededRng;
    strictFsm?: boolean;
  }) {
    this.world = deps.world;
    this.spatial = deps.spatial;
    this.nav = deps.nav;
    this.enemies = deps.enemies;
    this.director = deps.director;
    this.projectiles = deps.projectiles;
    this.score = deps.score;
    this.events = deps.events;
    this.rng = deps.rng;
    this.fsm = new StateMachine<EncounterState>('Initializing', ENCOUNTER_TRANSITIONS, deps.strictFsm);

    // React authoritatively to Boss Phase 2 and Player Death events during EventBus flush
    this.unsubs.push(
      this.events.subscribeSim('boss.phase_changed', (ev) => {
        if (ev.phase === 2 && this.fsm.state === 'BossPhaseOne') {
          this.transitionTo('BossTransition', ev.tick);
          this.stateTimer = BALANCE.ai.bossTransitionDuration;
          this.cinematicDuration = BALANCE.ai.bossTransitionDuration;
          this.cinematic = {
            active: true,
            kind: 'boss_phase2',
            title: 'OVERDRIVE AWAKENING',
            subtitle: 'PHASE II · CRIMSON STORM',
            progress: 0,
          };
          this.waveBanner = 'KAZE-ZERO — OVERDRIVE PHASE II';
          this.waveBannerTimer = 2.5;
        }
      }),
      this.events.subscribeSim('player.died', () => {
        if (this.deathDelayTimer <= 0 && !this.runFinalized) {
          this.deathDelayTimer = BALANCE.player.deathDelaySec;
        }
      }),
    );

    this.transitionTo('Title', 0);
  }

  public setBestScore(best: number): void {
    this.bestScoreRef = Math.max(0, Math.round(best));
  }

  public get state(): EncounterState {
    return this.fsm.state;
  }

  public getCurrentWaveSpec(): WaveSpec {
    return BALANCE.waves[this.waveIndex] ?? BALANCE.waves[0];
  }

  public getPendingSpawnCount(): number {
    return this.spawnQueue.length + this.pendingSpawns;
  }

  public getGamePhase(): GamePhase {
    if (this.fsm.state === 'Initializing' || this.fsm.state === 'Title') return 'title';
    if (this.fsm.state === 'Victory' || this.fsm.state === 'Defeat') return 'gameover';
    if (this.paused) return 'paused';
    return 'playing';
  }

  public getBossPhase(): BossPhase {
    const s = this.fsm.state;
    if (s === 'BossIntro') return 'intro';
    if (s === 'BossPhaseOne') return 'phase1';
    if (s === 'BossTransition') return 'transition';
    if (s === 'BossPhaseTwo') return 'phase2';
    if (this.score.bossDefeated) return 'defeated';
    return 'none';
  }

  public isGameplaySteppingAllowed(): boolean {
    const s = this.fsm.state;
    if (this.paused || this.mapOpen) return false;
    return (
      s === 'Training' ||
      s === 'WaveIntro' ||
      s === 'Combat' ||
      s === 'WaveClear' ||
      s === 'BossIntro' ||
      s === 'BossPhaseOne' ||
      s === 'BossTransition' ||
      s === 'BossPhaseTwo'
    );
  }

  public isCinematicState(): boolean {
    return this.fsm.state === 'BossIntro' || this.fsm.state === 'BossTransition';
  }

  public transitionTo(next: EncounterState, tick: number): boolean {
    const res = this.fsm.transition(next);
    if (!res.ok) return false;
    this.events.emit({
      type: 'encounter.state_changed',
      tick,
      from: res.from,
      to: res.to,
      wave: this.waveIndex + 1,
    });
    return true;
  }

  public resetToTitle(tick: number): void {
    this.paused = false;
    this.mapOpen = false;
    this.waveIndex = 0;
    this.spawnQueue.length = 0;
    this.pendingSpawns = 0;
    this.spawnTimer = 0;
    this.stateTimer = 0;
    this.deathDelayTimer = 0;
    this.runFinalized = false;
    this.outcome = null;
    this.waveBanner = '';
    this.waveBannerTimer = 0;
    this.cinematic = { active: false, kind: null, title: '', subtitle: '', progress: 0 };
    if (this.fsm.state !== 'Title') {
      this.fsm.forceReset('Title');
      this.events.emit({
        type: 'encounter.state_changed',
        tick,
        from: 'Title',
        to: 'Title',
        wave: 1,
      });
    }
  }

  public startRun(withTutorial: boolean, tick: number): void {
    this.paused = false;
    this.mapOpen = false;
    this.waveIndex = 0;
    this.spawnQueue.length = 0;
    this.pendingSpawns = 0;
    this.spawnTimer = 0;
    this.stateTimer = 0;
    this.deathDelayTimer = 0;
    this.runFinalized = false;
    this.outcome = null;
    this.cinematic = { active: false, kind: null, title: '', subtitle: '', progress: 0 };

    if (withTutorial) {
      if (!this.fsm.canTransition('Training')) {
        this.fsm.forceReset('Title');
      }
      this.transitionTo('Training', tick);
      this.waveBanner = 'TRAINING — 01 MOVEMENT';
      this.waveBannerTimer = 2.2;
    } else {
      if (!this.fsm.canTransition('WaveIntro')) {
        this.fsm.forceReset('Title');
      }
      this.beginWave(0, tick, null);
    }
  }

  public beginWave(index: number, tick: number, player: PlayerState | null): void {
    this.waveIndex = Math.max(0, Math.min(BALANCE.waves.length - 1, index));
    const def = this.getCurrentWaveSpec();
    this.director.setMaxTokens(def.maxAttackTokens);
    this.spawnQueue = [...def.roster];
    this.pendingSpawns = 0;

    if (index > 0 && player) {
      player.hp = Math.min(player.maxHp, player.hp + BALANCE.player.waveHealAmount);
      player.ammo = player.maxAmmo;
      player.reloading = false;
      player.reloadTimer = 0;
    }

    if (def.isBossWave) {
      // Spawn KAZE-ZERO immediately and retain any elite escort bots in the wave queue
      this.spawnQueue = def.roster.filter((arch) => arch !== 'boss');
      this.spawnTimer = 2.4;
      this.enemies.spawn({
        archetype: 'boss',
        position: { ...this.world.bossSpawn },
        hpScale: def.bossHpScale ?? 1.0,
        isTutorialDummy: false,
        orbitAngle: 0,
        orbitDir: 1,
        initialCooldown: 1.6,
        tick,
      });
      this.transitionTo('BossIntro', tick);
      this.stateTimer = BALANCE.ai.bossIntroDuration;
      this.cinematicDuration = BALANCE.ai.bossIntroDuration;
      this.cinematic = {
        active: true,
        kind: 'boss_intro',
        title: 'KAZE-ZERO',
        subtitle: `WAVE ${def.wave} · ${def.difficultyLabel}`,
        progress: 0,
      };
      this.waveBanner = `WAVE ${def.wave} — ${def.title}`;
      this.waveBannerTimer = 2.8;
    } else {
      this.transitionTo('WaveIntro', tick);
      this.stateTimer = BALANCE.ai.waveIntroDuration;
      this.spawnTimer = 0.25;
      this.waveBanner = `WAVE ${def.wave}/${BALANCE.waves.length} — ${def.title}`;
      this.waveBannerTimer = 2.8;
    }

    this.events.emit({
      type: 'wave.started',
      tick,
      wave: def.wave,
      title: def.title,
      isBossWave: Boolean(def.isBossWave),
    });
  }

  public setPaused(paused: boolean): boolean {
    if (paused) {
      if (!PAUSABLE_STATES.has(this.fsm.state)) return false;
      this.paused = true;
      this.mapOpen = false;
      return true;
    }
    this.paused = false;
    return true;
  }

  public setMapOpen(open: boolean): boolean {
    if (open) {
      if (!PAUSABLE_STATES.has(this.fsm.state) || this.paused) return false;
      this.mapOpen = true;
      return true;
    }
    this.mapOpen = false;
    return true;
  }

  public skipCinematic(tick: number): boolean {
    if (this.fsm.state === 'BossIntro') {
      this.cinematic = { active: false, kind: null, title: '', subtitle: '', progress: 1 };
      this.stateTimer = 0;
      return this.transitionTo('BossPhaseOne', tick);
    }
    if (this.fsm.state === 'BossTransition') {
      this.cinematic = { active: false, kind: null, title: '', subtitle: '', progress: 1 };
      this.stateTimer = 0;
      return this.transitionTo('BossPhaseTwo', tick);
    }
    return false;
  }

  /** Step 18: Advances encounter timers, validated spawning, strict wave completion & victory/defeat. */
  public step(player: PlayerState, dt: number, tick: number): void {
    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer = Math.max(0, this.waveBannerTimer - dt);
      if (this.waveBannerTimer <= 0) this.waveBanner = '';
    }

    // Player defeat delay countdown
    if (this.deathDelayTimer > 0) {
      this.deathDelayTimer -= dt;
      if (this.deathDelayTimer <= 0) {
        this.finalizeRun('defeat', tick);
      }
      return;
    }

    const s = this.fsm.state;

    if (s === 'BossIntro' || s === 'BossTransition') {
      this.stateTimer -= dt;
      this.cinematic.progress =
        1 - Math.max(0, this.stateTimer) / Math.max(0.01, this.cinematicDuration);
      if (this.stateTimer <= 0) {
        this.skipCinematic(tick);
      }
      return;
    }

    if (s === 'WaveIntro') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.transitionTo('Combat', tick);
      }
      return;
    }

    if (s === 'Combat') {
      const def = this.getCurrentWaveSpec();
      const aliveCount = this.enemies.countAlive(true);
      const dyingCount = this.enemies.countDying(true);

      if (this.spawnQueue.length > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && aliveCount < def.maxConcurrent) {
          const nextType = this.spawnQueue.shift()!;
          const kind =
            nextType === 'aegis' ? 'ground' : nextType === 'sniper' ? 'sniper' : 'air';
          const pos = selectValidatedSpawnPoint(
            kind,
            player.position,
            this.world,
            this.spatial,
            this.nav,
            this.rng,
          );
          this.enemies.spawn({
            archetype: nextType,
            position: pos,
            hpScale: def.enemyHpScale,
            isTutorialDummy: false,
            orbitAngle: this.rng.range(0, Math.PI * 2),
            orbitDir: this.rng.chance(0.5) ? 1 : -1,
            initialCooldown: 1.2 + this.rng.range(0, 0.9),
            tick,
          });
          this.spawnTimer = Math.max(0.55, BALANCE.ai.spawnInterval / Math.max(0.8, def.enemyFireRateScale));
        }
      } else if (
        this.pendingSpawns === 0 &&
        aliveCount === 0 &&
        dyingCount === 0 &&
        !this.events.hasPendingSimEvents()
      ) {
        // Strict wave completion predicate (§13.2)
        this.events.emit({
          type: 'wave.completed',
          tick,
          wave: def.wave,
          isFinal: false,
        });
        this.waveBanner = `WAVE ${def.wave} CLEARED — NEXT THREAT INCOMING`;
        this.waveBannerTimer = 2.1;
        this.stateTimer = BALANCE.ai.waveClearDuration;
        this.transitionTo('WaveClear', tick);
      }
      return;
    }

    if (s === 'WaveClear') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        if (this.waveIndex + 1 >= BALANCE.waves.length) {
          this.finalizeRun('victory', tick);
        } else {
          this.beginWave(this.waveIndex + 1, tick, player);
        }
      }
      return;
    }

    if (s === 'BossPhaseOne' || s === 'BossPhaseTwo') {
      const def = this.getCurrentWaveSpec();
      const aliveRequired = this.enemies.countAlive(true);
      const dyingRequired = this.enemies.countDying(true);

      // Reinforce Omega Boss Wave with elite escort bots up to maxConcurrent
      if (this.spawnQueue.length > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && aliveRequired < def.maxConcurrent) {
          const nextType = this.spawnQueue.shift()!;
          const kind =
            nextType === 'aegis' ? 'ground' : nextType === 'sniper' ? 'sniper' : 'air';
          const pos = selectValidatedSpawnPoint(
            kind,
            player.position,
            this.world,
            this.spatial,
            this.nav,
            this.rng,
          );
          this.enemies.spawn({
            archetype: nextType,
            position: pos,
            hpScale: def.enemyHpScale,
            isTutorialDummy: false,
            orbitAngle: this.rng.range(0, Math.PI * 2),
            orbitDir: this.rng.chance(0.5) ? 1 : -1,
            initialCooldown: 0.9 + this.rng.range(0, 0.7),
            tick,
          });
          this.spawnTimer = Math.max(1.1, 3.2 / Math.max(1, def.enemyFireRateScale));
        }
      }

      if (this.spawnQueue.length === 0 && aliveRequired === 0 && dyingRequired === 0) {
        this.events.emit({
          type: 'wave.completed',
          tick,
          wave: BALANCE.waves.length,
          isFinal: true,
        });
        this.waveBanner = 'WAVE 10 OMEGA CLEARED — CITADEL LIBERATED';
        this.waveBannerTimer = 2.4;
        // Flush wave.completed so ScoreSystem credits bossVictoryBonus before building RunSummary
        this.events.flushSim();
        this.finalizeRun('victory', tick);
      }
    }
  }

  /** Once-only victory/defeat finalization (§13.5). */
  public finalizeRun(outcome: 'victory' | 'defeat', tick: number): void {
    if (this.runFinalized) return;
    this.runFinalized = true;
    this.outcome = outcome;
    this.paused = false;
    this.mapOpen = false;
    this.spawnQueue.length = 0;
    this.pendingSpawns = 0;
    this.cinematic = { active: false, kind: null, title: '', subtitle: '', progress: 0 };

    // Cleanly stop hostile combat immediately
    this.projectiles.clearHostile();
    this.director.reset();

    const targetState: EncounterState = outcome === 'victory' ? 'Victory' : 'Defeat';
    if (this.fsm.canTransition(targetState)) {
      this.transitionTo(targetState, tick);
    } else {
      this.fsm.forceReset(targetState);
    }

    const summary = this.score.buildSummary(outcome, this.bestScoreRef, this.waveIndex + 1);
    this.events.emit({
      type: 'run.finished',
      tick,
      outcome,
      summary,
    });
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
  }
}
