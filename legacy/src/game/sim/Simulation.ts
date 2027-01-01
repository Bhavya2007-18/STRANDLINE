import type { InputIntent, PlayerState, ThreatIndicator, Vec3 } from '../types';
import { NEUTRAL_INTENT } from '../types';
import { BALANCE } from '../core/balance';
import { EventBus } from '../core/EventBus';
import { clamp, getLookDirectionInto, vecLength, wrapAngle } from '../core/math';
import { SeededRng } from '../core/rng';
import { DamageSystem } from './combat/DamageSystem';
import { ProjectileSystem } from './combat/ProjectileSystem';
import { ScoreSystem } from './combat/ScoreSystem';
import { StyleSystem } from './combat/StyleSystem';
import { WeaponSystem } from './combat/WeaponSystem';
import { EncounterDirector } from './EncounterDirector';
import { AttackDirector } from './enemies/AttackDirector';
import { BossController } from './enemies/BossController';
import { EnemyManager } from './enemies/EnemyManager';
import { PerceptionSystem } from './enemies/Perception';
import { stepAegis } from './enemies/archetypes/aegis';
import { stepSniper } from './enemies/archetypes/sniper';
import { stepStrider } from './enemies/archetypes/strider';
import { stepViper } from './enemies/archetypes/viper';
import { GrappleSystem } from './player/GrappleSystem';
import { MovementController } from './player/MovementController';
import { PortalSim } from './traversal/PortalSim';
import { TraversalSystem } from './traversal/TraversalSystem';
import { TutorialSystem } from './TutorialSystem';
import { NavigationGraph } from './world/NavigationGraph';
import { SpatialIndex } from './world/SpatialIndex';
import { WORLD_DEFINITION, type WorldDefinition } from './world/WorldDefinition';

export interface SimulationOptions {
  seed?: number;
  world?: WorldDefinition;
  recordEvents?: boolean;
  strictFsm?: boolean;
}

export interface SimulationCommand {
  type:
    | 'start_training'
    | 'start_direct'
    | 'skip_tutorial'
    | 'skip_cinematic'
    | 'pause'
    | 'resume'
    | 'toggle_map'
    | 'set_map'
    | 'return_title';
}

const _lookScratch: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * Authoritative Headless 120 Hz Simulation Core.
 * Zero Three.js, DOM, React, or Web Audio dependencies — runs identically in browser and Node tests.
 * Executes the exact documented 20-step fixed-timestep simulation order (§4.1).
 */
export class Simulation {
  public readonly world: WorldDefinition;
  public readonly spatial: SpatialIndex;
  public readonly nav: NavigationGraph;
  public readonly events: EventBus;
  public readonly rng: SeededRng;

  public readonly portals: PortalSim;
  public readonly grapple: GrappleSystem;
  public readonly movement: MovementController;
  public readonly traversal: TraversalSystem;
  public readonly enemies: EnemyManager;
  public readonly perception: PerceptionSystem;
  public readonly attackDirector: AttackDirector;
  public readonly style: StyleSystem;
  public readonly damage: DamageSystem;
  public readonly projectiles: ProjectileSystem;
  public readonly weapon: WeaponSystem;
  public readonly score: ScoreSystem;
  public readonly bossController: BossController;
  public readonly encounter: EncounterDirector;
  public readonly tutorial: TutorialSystem;

  public player: PlayerState;
  public tick = 0;
  public simTime = 0;
  public hitstopTicks = 0;
  public hudDirty = true;
  public grappleInRange = false;

  private pendingCommands: SimulationCommand[] = [];
  private activeThreats: Array<{
    id: number;
    origin: Vec3;
    kind: 'telegraph' | 'damage' | 'boss';
    timer: number;
    maxTimer: number;
  }> = [];
  private nextThreatId = 1;
  private portalEmitterHint: Vec3 | null = null;
  private unsubs: Array<() => void> = [];

  constructor(opts: SimulationOptions = {}) {
    this.world = opts.world ?? WORLD_DEFINITION;
    this.spatial = new SpatialIndex(this.world.solids);
    this.nav = new NavigationGraph(this.world, this.spatial);
    this.events = new EventBus();
    if (opts.recordEvents) this.events.enableRecording(true);
    this.rng = new SeededRng(opts.seed ?? 0x57a4d11e);

    // Construct systems via explicit manual DI (acyclic DAG)
    this.portals = new PortalSim(this.world, this.spatial, this.events);
    this.grapple = new GrappleSystem(this.world.anchors, this.spatial, this.portals, this.events);
    this.movement = new MovementController(this.spatial, this.grapple, this.portals, this.events);
    this.traversal = new TraversalSystem(this.world, this.portals, this.grapple, this.events);

    this.enemies = new EnemyManager(this.events);
    this.perception = new PerceptionSystem(this.spatial, this.enemies, this.events);
    this.attackDirector = new AttackDirector();
    this.style = new StyleSystem(this.events);
    this.damage = new DamageSystem(this.enemies, this.events);
    this.projectiles = new ProjectileSystem(
      this.spatial,
      this.portals,
      this.enemies,
      this.damage,
      this.events,
    );
    this.weapon = new WeaponSystem(
      this.spatial,
      this.enemies,
      this.style,
      this.projectiles,
      this.events,
    );
    this.score = new ScoreSystem(this.events);
    this.bossController = new BossController(
      this.spatial,
      this.attackDirector,
      this.projectiles,
      this.damage,
      this.events,
      this.rng,
    );

    this.encounter = new EncounterDirector({
      world: this.world,
      spatial: this.spatial,
      nav: this.nav,
      enemies: this.enemies,
      director: this.attackDirector,
      projectiles: this.projectiles,
      score: this.score,
      events: this.events,
      rng: this.rng,
      strictFsm: opts.strictFsm,
    });

    this.tutorial = new TutorialSystem(
      this.world,
      this.enemies,
      this.portals,
      this.events,
      (tick) => {
        this.enemies.reset();
        this.player.hp = this.player.maxHp;
        this.player.ammo = this.player.maxAmmo;
        this.encounter.waveBanner = 'TRAINING COMPLETE — WAVE 1 INCOMING';
        this.encounter.waveBannerTimer = 2.6;
        this.encounter.beginWave(0, tick, this.player);
      },
    );

    this.player = this.createInitialPlayer();
    this.grapple.bindPlayer(this.player);

    // Track directional HUD threat indicators from authoritative telegraph & damage events
    this.unsubs.push(
      this.events.subscribeSim('enemy.telegraph_started', (ev) => {
        this.pushThreat(ev.origin, ev.archetype === 'boss' ? 'boss' : 'telegraph', 0.9);
      }),
      this.events.subscribeSim('player.damaged', (ev) => {
        this.pushThreat(
          {
            x: this.player.position.x + ev.sourceDir.x * 10,
            y: this.player.position.y + 1,
            z: this.player.position.z + ev.sourceDir.z * 10,
          },
          'damage',
          0.65,
        );
      }),
      this.events.subscribeSim('player.died', (ev) => {
        this.grapple.release(this.player, 'death', ev.tick);
      }),
    );

    // Spawn ambient title drones
    this.spawnTitleDrones();
  }

  public createInitialPlayer(): PlayerState {
    return {
      position: { ...this.world.playerSpawn },
      prevPosition: { ...this.world.playerSpawn },
      velocity: { x: 0, y: 0, z: 0 },
      yaw: this.world.playerSpawnYaw,
      pitch: 0.04,
      roll: 0,
      eyeHeight: BALANCE.player.standEye,
      mode: 'GROUND',
      flags: {
        firing: false,
        reloading: false,
        jumpBuffered: false,
        coyoteActive: false,
        postPortalWindow: false,
        ropeThreaded: false,
        airDiving: false,
      },
      grounded: true,
      sprinting: false,
      stridePhase: 0,
      coyoteTimer: BALANCE.movement.coyoteDuration,
      jumpBufferTimer: 0,
      airJumpsLeft: 1,
      sliding: false,
      slideTimer: 0,
      slideReentryCooldown: 0,
      wallRunning: false,
      wallRunTimer: 0,
      wallNormal: { x: 0, y: 0, z: 0 },
      wallSide: 0,
      wallCoyoteTimer: 0,
      lastWallId: null,
      lastWallCooldown: 0,
      swinging: false,
      swingAnchor: null,
      swingAnchorId: null,
      swingLength: 16,
      ropeThreaded: false,
      threadedWorldAnchor: null,
      threadedEntryColor: null,
      threadedExitColor: null,
      portalCooldown: 0,
      lastExitedPortal: null,
      postPortalTimer: 0,
      hp: BALANCE.player.maxHp,
      maxHp: BALANCE.player.maxHp,
      ammo: BALANCE.weapon.magazine,
      maxAmmo: BALANCE.weapon.magazine,
      reloading: false,
      reloadTimer: 0,
      lastSafePos: { ...this.world.playerSpawn },
    };
  }

  private spawnTitleDrones(): void {
    const air0 = this.world.spawnPoints.find((s) => s.kind === 'air');
    const air1 = this.world.spawnPoints.filter((s) => s.kind === 'air')[1];
    if (air0) {
      this.enemies.spawn({
        archetype: 'strider',
        position: air0.position,
        hpScale: 1,
        isTutorialDummy: false,
        orbitAngle: 0,
        orbitDir: 1,
        initialCooldown: 99,
        tick: this.tick,
      });
    }
    if (air1) {
      this.enemies.spawn({
        archetype: 'viper',
        position: air1.position,
        hpScale: 1,
        isTutorialDummy: false,
        orbitAngle: Math.PI,
        orbitDir: -1,
        initialCooldown: 99,
        tick: this.tick,
      });
    }
  }

  private pushThreat(origin: Vec3, kind: 'telegraph' | 'damage' | 'boss', duration: number): void {
    this.activeThreats.push({
      id: this.nextThreatId++,
      origin: { ...origin },
      kind,
      timer: duration,
      maxTimer: duration,
    });
    if (this.activeThreats.length > 8) {
      this.activeThreats.shift();
    }
  }

  public getThreatIndicators(): ThreatIndicator[] {
    const out: ThreatIndicator[] = [];
    for (let i = 0; i < this.activeThreats.length; i++) {
      const th = this.activeThreats[i];
      const dx = th.origin.x - this.player.position.x;
      const dz = th.origin.z - this.player.position.z;
      // world heading from player to threat: 0 = -Z, +PI/2 = +X
      const worldAng = Math.atan2(dx, -dz);
      // relative to player yaw (player forward = (-sin yaw, -cos yaw))
      const rel = wrapAngle(worldAng + this.player.yaw);
      out.push({
        id: th.id,
        angleRad: rel,
        kind: th.kind,
        urgency: clamp(th.timer / Math.max(0.01, th.maxTimer), 0, 1),
      });
    }
    return out;
  }

  /** Optional read-only portal emitter position hint from Presentation (falls back to player eye). */
  public setPortalEmitterHint(pos: Readonly<Vec3> | null): void {
    if (!pos) {
      this.portalEmitterHint = null;
      return;
    }
    if (!this.portalEmitterHint) this.portalEmitterHint = { x: pos.x, y: pos.y, z: pos.z };
    else {
      this.portalEmitterHint.x = pos.x;
      this.portalEmitterHint.y = pos.y;
      this.portalEmitterHint.z = pos.z;
    }
  }

  public enqueueCommand(cmd: SimulationCommand): void {
    this.pendingCommands.push(cmd);
  }

  /** Immediate command execution (useful for UI button clicks or deterministic tests). */
  public applyCommand(cmd: SimulationCommand): void {
    switch (cmd.type) {
      case 'start_training':
        this.resetRun(true);
        break;
      case 'start_direct':
        this.resetRun(false);
        break;
      case 'skip_tutorial':
        if (this.encounter.state === 'Training') {
          this.tutorial.skip();
          this.enemies.reset();
          this.portals.resetToInitial();
          this.player.hp = this.player.maxHp;
          this.player.ammo = this.player.maxAmmo;
          this.encounter.beginWave(0, this.tick, this.player);
          this.events.flushSim();
          this.hudDirty = true;
        }
        break;
      case 'skip_cinematic':
        if (this.encounter.skipCinematic(this.tick)) {
          this.events.flushSim();
          this.hudDirty = true;
        }
        break;
      case 'pause':
        if (this.encounter.setPaused(true)) {
          this.grapple.release(this.player, 'pause', this.tick);
          this.events.flushSim();
          this.hudDirty = true;
        }
        break;
      case 'resume':
        this.encounter.setPaused(false);
        this.hudDirty = true;
        break;
      case 'toggle_map':
        this.encounter.setMapOpen(!this.encounter.mapOpen);
        this.hudDirty = true;
        break;
      case 'set_map':
        this.encounter.setMapOpen(false);
        this.hudDirty = true;
        break;
      case 'return_title':
        this.resetToTitle();
        break;
    }
  }

  public resetToTitle(seed?: number): void {
    if (seed !== undefined) this.rng.reset(seed);
    else this.rng.reset();

    this.tick = 0;
    this.simTime = 0;
    this.hitstopTicks = 0;
    this.activeThreats.length = 0;
    this.pendingCommands.length = 0;

    this.enemies.reset();
    this.perception.reset();
    this.attackDirector.reset();
    this.projectiles.reset();
    this.damage.reset();
    this.weapon.reset();
    this.style.reset();
    this.score.reset();
    this.grapple.reset();
    this.movement.reset();
    this.traversal.reset();
    this.tutorial.reset();
    this.portals.resetToInitial();
    this.events.clearQueues();

    this.player = this.createInitialPlayer();
    this.grapple.bindPlayer(this.player);
    this.encounter.resetToTitle(0);
    this.spawnTitleDrones();
    this.events.flushSim();
    this.hudDirty = true;
  }

  /** Clean run restart — resets ALL run-specific systems without touching saved records or settings. */
  public resetRun(withTutorial: boolean, seed?: number): void {
    if (seed !== undefined) this.rng.reset(seed);
    else this.rng.reset();

    this.tick = 0;
    this.simTime = 0;
    this.hitstopTicks = 0;
    this.activeThreats.length = 0;
    this.pendingCommands.length = 0;

    this.enemies.reset();
    this.perception.reset();
    this.attackDirector.reset();
    this.projectiles.reset();
    this.damage.reset();
    this.weapon.reset();
    this.style.reset();
    this.score.reset();
    this.grapple.reset();
    this.movement.reset();
    this.traversal.reset();
    this.tutorial.reset();
    this.portals.resetToInitial();
    this.events.clearQueues();

    this.player = this.createInitialPlayer();
    this.grapple.bindPlayer(this.player);

    if (withTutorial) {
      this.tutorial.start();
    }
    this.encounter.startRun(withTutorial, 0);
    this.events.flushSim();
    this.hudDirty = true;
  }

  /**
   * Executes one exact 120 Hz fixed simulation step following the documented 20-step order (§4.1).
   */
  public step(intent: Readonly<InputIntent> = NEUTRAL_INTENT): void {
    const dt = BALANCE.sim.fixedDt;

    // Step 1–2: Process queued state commands
    if (this.pendingCommands.length > 0) {
      const cmds = this.pendingCommands.splice(0, this.pendingCommands.length);
      for (const cmd of cmds) this.applyCommand(cmd);
    }

    if (!this.encounter.isGameplaySteppingAllowed()) {
      return;
    }

    // Deterministic hit-stop counted in fixed ticks (not wall clock!)
    if (this.hitstopTicks > 0) {
      this.hitstopTicks -= 1;
      return;
    }

    this.tick += 1;
    this.simTime += dt;

    // Advance threat indicator decay
    for (let i = this.activeThreats.length - 1; i >= 0; i--) {
      this.activeThreats[i].timer -= dt;
      if (this.activeThreats[i].timer <= 0) this.activeThreats.splice(i, 1);
    }

    // BossIntro / BossTransition: only advance encounter cinematic timer, boss animation & reject queued damage
    if (this.encounter.isCinematicState()) {
      const boss = this.enemies.getBoss();
      if (boss) {
        this.bossController.step(boss, this.player, this.encounter.state, dt, this.simTime, this.tick);
      }
      this.damage.resolveAll(
        {
          player: this.player,
          encounterState: this.encounter.state,
          isTutorial: false,
          onHitstopTicks: () => {},
          onReleaseEnemyToken: () => {},
        },
        this.tick,
      );
      this.encounter.step(this.player, dt, this.tick);
      this.events.flushSim();
      this.hudDirty = true;
      return;
    }

    this.score.advanceTime(dt);

    // Apply look deltas from intent
    this.player.yaw += intent.turnDeltaYaw;
    this.player.pitch = clamp(
      this.player.pitch + intent.turnDeltaPitch,
      -Math.PI * 0.47,
      Math.PI * 0.47,
    );

    const eyePos: Vec3 = {
      x: this.player.position.x,
      y: this.player.position.y + this.player.eyeHeight,
      z: this.player.position.z,
    };
    getLookDirectionInto(this.player.yaw, this.player.pitch, _lookScratch);

    // Step 3: Process discrete ability requests inside the fixed step (grapple & portals)
    if (intent.swingStartPressed) {
      this.grapple.tryAttach(this.player, eyePos, _lookScratch, this.tick);
    }
    if (intent.swingReleasePressed) {
      this.grapple.release(this.player, 'input', this.tick);
    }
    if (intent.bluePortalPressed) {
      this.portals.tryFirePortal(
        'blue',
        eyePos,
        _lookScratch,
        this.portalEmitterHint ?? eyePos,
        this.tick,
      );
    }
    if (intent.orangePortalPressed) {
      this.portals.tryFirePortal(
        'orange',
        eyePos,
        _lookScratch,
        this.portalEmitterHint ?? eyePos,
        this.tick,
      );
    }

    // Step 4–7: Player Movement, Grapple Constraint, Spatial Collision, Wall-Run/Kick
    const moveRes = this.movement.step(
      this.player,
      {
        forward: intent.forward,
        right: intent.right,
        sprintHeld: intent.sprintHeld,
        jumpPressed: intent.jumpPressed,
        jumpHeld: intent.jumpHeld,
        jumpJustReleased: intent.jumpJustReleased,
        slideHeld: intent.slideHeld,
        slideJustPressed: intent.slideJustPressed,
      },
      dt,
      this.tick,
    );

    const speed = vecLength(this.player.velocity);
    this.score.recordSpeed(speed);

    // Step 8: Portal bolt flight & swept player portal crossings (incl. threaded rope)
    this.portals.step(dt, this.tick);
    this.traversal.stepPlayerPortals(this.player, this.tick);

    // Step 9: Jump pads, kinematic traffic obstacles, abyss recovery
    this.traversal.stepEnvironment(this.player, dt, this.tick, {
      applyEnvironmentDamage: (amount, sourcePos) => {
        this.damage.enqueuePlayerDamage(amount, 'environment', sourcePos, 'environment', 0);
      },
    });

    // Update grapple-in-range reticle indicator using LOS-verified anchor search
    const postEye: Vec3 = {
      x: this.player.position.x,
      y: this.player.position.y + this.player.eyeHeight,
      z: this.player.position.z,
    };
    getLookDirectionInto(this.player.yaw, this.player.pitch, _lookScratch);
    this.grappleInRange =
      this.player.swinging || this.grapple.hasAnchorInRange(postEye, _lookScratch);

    // Step 10: Weapon cooldown, firing, reload (fixed step — fixes D01!)
    this.weapon.step(
      this.player,
      intent.shootHeld || intent.shootPressed,
      intent.reloadPressed,
      dt,
      this.tick,
    );

    // Step 11: Projectiles integration, swept solid/entity hits, portal crossings (fixed step — fixes D01 & D02!)
    this.projectiles.step(this.player, dt, this.tick);

    // Step 12: Staggered 10 Hz AI perception
    this.perception.step(this.player, dt, this.tick);

    // Step 13 & 14: AttackDirector token expiry, Archetype AI, and BossController
    const expiredOwners = this.attackDirector.step(this.simTime);
    for (let i = 0; i < expiredOwners.length; i++) {
      const en = this.enemies.getById(expiredOwners[i]);
      if (en && en.alive) {
        en.tokenId = null;
        if (en.state === 'telegraph') {
          en.state = 'patrol';
        }
      }
    }

    const waveSpec = this.encounter.getCurrentWaveSpec();
    const playerTorso: Vec3 = {
      x: this.player.position.x,
      y: this.player.position.y + 1.15,
      z: this.player.position.z,
    };

    for (let i = 0; i < this.enemies.enemies.length; i++) {
      const en = this.enemies.enemies[i];
      if (!en.alive) continue;

      en.prevPos.x = en.pos.x;
      en.prevPos.y = en.pos.y;
      en.prevPos.z = en.pos.z;
      en.cooldownTimer = Math.max(0, en.cooldownTimer - dt);
      en.staggerTimer = Math.max(0, en.staggerTimer - dt);

      if (en.isTutorialDummy) {
        en.orbitAngle += dt * 1.4;
        en.pos.x = en.homePos.x + Math.sin(en.orbitAngle) * 1.4;
        en.pos.y = en.homePos.y + Math.cos(en.orbitAngle * 1.5) * 0.45;
        en.pos.z = en.homePos.z;
        en.yaw = Math.atan2(playerTorso.x - en.pos.x, playerTorso.z - en.pos.z);
        continue;
      }

      if (en.archetype === 'boss') {
        this.bossController.step(
          en,
          this.player,
          this.encounter.state,
          dt,
          this.simTime,
          this.tick,
          waveSpec.enemyDamageScale,
          waveSpec.enemyFireRateScale,
        );
        continue;
      }

      const aiCtx = {
        player: this.player,
        playerTorso,
        perception: this.perception.getSnapshot(en.id),
        spatial: this.spatial,
        nav: this.nav,
        director: this.attackDirector,
        projectiles: this.projectiles,
        events: this.events,
        fireRateScale: waveSpec.enemyFireRateScale,
        damageScale: waveSpec.enemyDamageScale,
        simTime: this.simTime,
        dt,
        tick: this.tick,
      };

      if (en.archetype === 'strider') stepStrider(en, aiCtx);
      else if (en.archetype === 'aegis') stepAegis(en, aiCtx);
      else if (en.archetype === 'viper') stepViper(en, aiCtx, this.damage);
      else stepSniper(en, aiCtx, this.world, this.rng);
    }

    // Step 15 & 16: Resolve all queued DamageRequests deterministically & step dying enemies
    this.damage.resolveAll(
      {
        player: this.player,
        encounterState: this.encounter.state,
        isTutorial: this.tutorial.active,
        onHitstopTicks: (ticks) => {
          this.hitstopTicks = Math.max(this.hitstopTicks, ticks);
        },
        onReleaseEnemyToken: (en) => {
          if (en.tokenId !== null) {
            this.attackDirector.release(en.id);
            en.tokenId = null;
          }
        },
      },
      this.tick,
    );
    this.enemies.stepLifecycle(dt);

    // Step 17: Style windows & Tutorial continuous checks
    this.style.step(this.player, dt, this.tick);
    const hasMoveInput = Math.abs(intent.forward) > 0.05 || Math.abs(intent.right) > 0.05;
    this.tutorial.step(this.player, hasMoveInput, moveRes.displacementHoriz, dt, this.tick);

    // Step 18: Encounter wave spawning, completion predicate, victory/defeat
    this.encounter.step(this.player, dt, this.tick);

    // Step 19: Flush ordered EventBus queue (sim subscribers run, then copy to presentation buffer)
    this.events.flushSim();

    // Step 20: Mark HUD snapshot dirty
    this.hudDirty = true;
  }

  /** Helper for deterministic multi-tick execution in tests and headless verification. */
  public stepTicks(count: number, intentFn?: (tickOffset: number) => Partial<InputIntent>): void {
    for (let i = 0; i < count; i++) {
      const overrides = intentFn ? intentFn(i) : undefined;
      const intent = overrides ? { ...NEUTRAL_INTENT, ...overrides } : NEUTRAL_INTENT;
      this.step(intent);
    }
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.tutorial.dispose();
    this.encounter.dispose();
    this.score.dispose();
    this.style.dispose();
    this.perception.dispose();
    this.grapple.dispose();
    this.portals.dispose();
    this.events.dispose();
  }
}

export function createTestSimulation(
  opts: SimulationOptions & { startMode?: 'title' | 'training' | 'direct' } = {},
): Simulation {
  const sim = new Simulation({
    seed: opts.seed ?? 1337,
    world: opts.world ?? WORLD_DEFINITION,
    recordEvents: opts.recordEvents ?? true,
    strictFsm: opts.strictFsm ?? true,
  });
  if (opts.startMode === 'training') {
    sim.applyCommand({ type: 'start_training' });
  } else if (opts.startMode === 'direct') {
    sim.applyCommand({ type: 'start_direct' });
  }
  return sim;
}
