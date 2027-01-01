import type { PlayerState, TutorialStageId, TutorialStatus } from '../types';
import { BALANCE } from '../core/balance';
import type { EventBus } from '../core/EventBus';
import { vecLength } from '../core/math';
import type { EnemyManager } from './enemies/EnemyManager';
import type { PortalSim } from './traversal/PortalSim';
import type { WorldDefinition } from './world/WorldDefinition';

/**
 * Real-Event Interactive 7-Stage Training System (fixes D20):
 * Consumes genuine engine events & player kinematics — never fake key checks!
 * - Stage 1 (move): >= 6m grounded horizontal displacement with movement input
 * - Stage 2 (sprint): Sprinting at >= 14.5 m/s for >= 0.3s AND mode_changed -> SLIDE
 * - Stage 3 (swing): grapple.attached + continuous SWING >= 0.55s with >= 4m displacement
 * - Stage 4 (parkour): reach training checkpoint after wall-run >= 0.4s OR jump-pad + wall-kick
 * - Stage 5 (portal): pre-placed portals cleared; requires player-placed Blue + Orange + traversal
 * - Stage 6 (shoot): weapon.fired + 2 training drone kills via unified DamageSystem
 * - Stage 7 (combo): enemy.killed with shotContext.tier >= AIRBORNE or portalPassed
 */
export class TutorialSystem {
  public active = false;
  public stageIndex = 0;
  public completed = false;

  // Dynamic counters powering both real validation and HUD progressText
  private moveDist = 0;
  private sprintHoldTime = 0;
  private sprintMet = false;
  private slideMet = false;

  private swingAttached = false;
  private swingTime = 0;
  private swingDist = 0;

  private wallRunDuration = 0;
  private hitJumpPad = false;
  private didWallKick = false;
  private parkourQualified = false;
  private checkpointReached = false;

  private bluePlacedByPlayer = false;
  private orangePlacedByPlayer = false;
  private portalWarped = false;

  private firedWeapon = false;
  private shootKills = 0;
  private comboKills = 0;

  private readonly world: WorldDefinition;
  private readonly enemies: EnemyManager;
  private readonly portals: PortalSim;
  private readonly events: EventBus;
  private readonly onComplete: (tick: number) => void;
  private unsubs: Array<() => void> = [];

  constructor(
    world: WorldDefinition,
    enemies: EnemyManager,
    portals: PortalSim,
    events: EventBus,
    onComplete: (tick: number) => void,
  ) {
    this.world = world;
    this.enemies = enemies;
    this.portals = portals;
    this.events = events;
    this.onComplete = onComplete;

    this.unsubs.push(
      this.events.subscribeSim('player.mode_changed', (ev) => {
        if (!this.active) return;
        const stage = this.currentStageId();
        if (stage === 'sprint' && ev.to === 'SLIDE') {
          this.slideMet = true;
          if (this.sprintMet && this.slideMet) this.advanceStage(ev.tick);
        }
      }),
      this.events.subscribeSim('grapple.attached', () => {
        if (!this.active) return;
        if (this.currentStageId() === 'swing') {
          this.swingAttached = true;
        }
      }),
      this.events.subscribeSim('grapple.released', () => {
        if (!this.active) return;
        if (this.currentStageId() === 'swing') {
          this.swingAttached = false;
          this.swingTime = 0;
          this.swingDist = 0;
        }
      }),
      this.events.subscribeSim('traversal.jump_pad', () => {
        if (!this.active) return;
        if (this.currentStageId() === 'parkour') {
          this.hitJumpPad = true;
        }
      }),
      this.events.subscribeSim('player.wall_kicked', () => {
        if (!this.active) return;
        if (this.currentStageId() === 'parkour') {
          this.didWallKick = true;
          if (this.hitJumpPad || this.wallRunDuration >= BALANCE.tutorial.parkourWallRunReq) {
            this.parkourQualified = true;
          }
        }
      }),
      this.events.subscribeSim('portal.placed', (ev) => {
        if (!this.active || !ev.byPlayer) return;
        if (this.currentStageId() === 'portal') {
          if (ev.color === 'blue') this.bluePlacedByPlayer = true;
          else this.orangePlacedByPlayer = true;
        }
      }),
      this.events.subscribeSim('portal.traversed', (ev) => {
        if (!this.active || ev.entityKind !== 'player') return;
        if (this.currentStageId() === 'portal') {
          if (this.bluePlacedByPlayer && this.orangePlacedByPlayer) {
            this.portalWarped = true;
            this.advanceStage(ev.tick);
          }
        }
      }),
      this.events.subscribeSim('weapon.fired', () => {
        if (!this.active) return;
        if (this.currentStageId() === 'shoot') {
          this.firedWeapon = true;
        }
      }),
      this.events.subscribeSim('enemy.killed', (ev) => {
        if (!this.active || !ev.isTutorialDummy) return;
        const stage = this.currentStageId();
        if (stage === 'shoot') {
          if (this.firedWeapon) {
            this.shootKills += 1;
            if (this.shootKills >= BALANCE.tutorial.shootKillsReq) {
              this.advanceStage(ev.tick);
            }
          }
        } else if (stage === 'combo') {
          const validStyle =
            ev.portalAssisted || (ev.shotContext !== null && ev.shotContext.tier !== 'NONE');
          if (validStyle) {
            this.comboKills = 1;
            this.advanceStage(ev.tick);
          } else {
            this.events.emit({
              type: 'style.event',
              tick: ev.tick,
              label: 'TRY AIR / SWING / PORTAL SHOT!',
              points: 0,
              accent: 'amber',
            });
            // Respawn the combo drone so player can execute a genuine styled elimination
            this.enemies.spawn({
              archetype: 'viper',
              position: { x: 0, y: 9.5, z: 4 },
              hpScale: 1.0,
              isTutorialDummy: true,
              orbitAngle: 0,
              orbitDir: 1,
              initialCooldown: 999,
              tick: ev.tick,
            });
          }
        }
      }),
    );
  }

  public start(): void {
    this.active = true;
    this.completed = false;
    this.stageIndex = 0;
    this.resetStageCounters();
  }

  public reset(): void {
    this.active = false;
    this.completed = false;
    this.stageIndex = 0;
    this.resetStageCounters();
  }

  public skip(): void {
    this.active = false;
    this.stageIndex = BALANCE.tutorial.stages.length;
    this.resetStageCounters();
  }

  public currentStageId(): TutorialStageId {
    if (!this.active || this.stageIndex >= BALANCE.tutorial.stages.length) return 'done';
    return BALANCE.tutorial.stages[this.stageIndex].id;
  }

  private resetStageCounters(): void {
    this.moveDist = 0;
    this.sprintHoldTime = 0;
    this.sprintMet = false;
    this.slideMet = false;
    this.swingAttached = false;
    this.swingTime = 0;
    this.swingDist = 0;
    this.wallRunDuration = 0;
    this.hitJumpPad = false;
    this.didWallKick = false;
    this.parkourQualified = false;
    this.checkpointReached = false;
    this.bluePlacedByPlayer = false;
    this.orangePlacedByPlayer = false;
    this.portalWarped = false;
    this.firedWeapon = false;
    this.shootKills = 0;
    this.comboKills = 0;
  }

  public step(
    player: Readonly<PlayerState>,
    hasMoveInput: boolean,
    horizDisp: number,
    dt: number,
    tick: number,
  ): void {
    if (!this.active) return;
    const stage = this.currentStageId();
    const speed = vecLength(player.velocity);

    if (stage === 'move') {
      if (player.grounded && hasMoveInput) {
        this.moveDist += horizDisp;
        if (this.moveDist >= BALANCE.tutorial.moveDistanceReq) {
          this.advanceStage(tick);
        }
      }
    } else if (stage === 'sprint') {
      if (player.mode === 'SPRINT' && speed >= BALANCE.tutorial.sprintMinSpeed) {
        this.sprintHoldTime += dt;
        if (this.sprintHoldTime >= BALANCE.tutorial.sprintHoldDuration) {
          this.sprintMet = true;
        }
      }
      if (this.sprintMet && this.slideMet) {
        this.advanceStage(tick);
      }
    } else if (stage === 'swing') {
      if (player.mode === 'SWING' && this.swingAttached) {
        this.swingTime += dt;
        this.swingDist += horizDisp;
        if (
          this.swingTime >= BALANCE.tutorial.swingDurationReq &&
          this.swingDist >= BALANCE.tutorial.swingDisplacementReq
        ) {
          this.advanceStage(tick);
        }
      }
    } else if (stage === 'parkour') {
      if (player.mode === 'WALLRUN') {
        this.wallRunDuration += dt;
        if (this.wallRunDuration >= BALANCE.tutorial.parkourWallRunReq) {
          this.parkourQualified = true;
        }
      }
      if (this.hitJumpPad && this.didWallKick) {
        this.parkourQualified = true;
      }
      if (this.parkourQualified) {
        for (const cp of this.world.trainingCheckpoints) {
          const dx = player.position.x - cp.center.x;
          const dz = player.position.z - cp.center.z;
          if (
            player.position.y >= cp.minY &&
            player.position.y <= cp.maxY &&
            dx * dx + dz * dz <= cp.radius * cp.radius
          ) {
            this.checkpointReached = true;
            this.advanceStage(tick);
            break;
          }
        }
      }
    }
  }

  private advanceStage(tick: number): void {
    const completedStage = this.currentStageId();
    this.stageIndex += 1;
    this.resetStageCounters();

    if (this.stageIndex >= BALANCE.tutorial.stages.length) {
      this.active = false;
      this.completed = true;
      this.events.emit({
        type: 'tutorial.stage_advanced',
        tick,
        completedStage,
        nextStage: 'done',
      });
      this.onComplete(tick);
      return;
    }

    const nextStage = BALANCE.tutorial.stages[this.stageIndex].id;
    this.events.emit({
      type: 'tutorial.stage_advanced',
      tick,
      completedStage,
      nextStage,
    });

    // Stage entry setup
    if (nextStage === 'portal') {
      // Remove pre-placed portals so Stage 5 requires placing BOTH Blue & Orange portals!
      this.portals.clearPortals();
    } else if (nextStage === 'shoot') {
      this.enemies.spawn({
        archetype: 'strider',
        position: { x: -5, y: 6.5, z: 6 },
        hpScale: 1.0,
        isTutorialDummy: true,
        orbitAngle: 0,
        orbitDir: 1,
        initialCooldown: 999,
        tick,
      });
      this.enemies.spawn({
        archetype: 'strider',
        position: { x: 5, y: 6.5, z: 6 },
        hpScale: 1.0,
        isTutorialDummy: true,
        orbitAngle: Math.PI,
        orbitDir: -1,
        initialCooldown: 999,
        tick,
      });
    } else if (nextStage === 'combo') {
      this.enemies.spawn({
        archetype: 'viper',
        position: { x: 0, y: 9.5, z: 4 },
        hpScale: 1.0,
        isTutorialDummy: true,
        orbitAngle: 0,
        orbitDir: 1,
        initialCooldown: 999,
        tick,
      });
    }
  }

  public buildStatus(): TutorialStatus {
    if (!this.active || this.stageIndex >= BALANCE.tutorial.stages.length) {
      return {
        active: false,
        stageIndex: BALANCE.tutorial.stages.length,
        totalStages: BALANCE.tutorial.stages.length,
        stageId: 'done',
        title: '',
        instruction: '',
        hintKeys: '',
        progressText: '',
      };
    }

    const spec = BALANCE.tutorial.stages[this.stageIndex];
    let progressText = '';
    switch (spec.id) {
      case 'move':
        progressText = `${Math.min(6, Math.floor(this.moveDist))} / ${BALANCE.tutorial.moveDistanceReq} m`;
        break;
      case 'sprint':
        progressText = `${this.sprintMet ? 'Sprint ✓' : `Sprint ${Math.min(100, Math.round((this.sprintHoldTime / BALANCE.tutorial.sprintHoldDuration) * 100))}%`} · ${this.slideMet ? 'Slide ✓' : 'Slide'}`;
        break;
      case 'swing':
        progressText = `${Math.min(100, Math.round((this.swingTime / BALANCE.tutorial.swingDurationReq) * 100))}% · ${Math.min(4, Math.floor(this.swingDist))}/${BALANCE.tutorial.swingDisplacementReq}m`;
        break;
      case 'parkour':
        progressText = this.checkpointReached
          ? 'Complete'
          : this.parkourQualified
            ? 'Reach Checkpoint'
            : `Wall-Run ${Math.min(100, Math.round((this.wallRunDuration / BALANCE.tutorial.parkourWallRunReq) * 100))}%`;
        break;
      case 'portal':
        progressText = `${this.bluePlacedByPlayer ? 'Blue ✓' : 'Blue [Q]'} · ${this.orangePlacedByPlayer ? 'Orange ✓' : 'Orange [F]'} · ${this.portalWarped ? 'Warp ✓' : 'Enter'}`;
        break;
      case 'shoot':
        progressText = `${this.shootKills} / ${BALANCE.tutorial.shootKillsReq} Drones`;
        break;
      case 'combo':
        progressText = `${this.comboKills} / 1 Styled Kill`;
        break;
      default:
        break;
    }

    return {
      active: true,
      stageIndex: this.stageIndex + 1,
      totalStages: BALANCE.tutorial.stages.length,
      stageId: spec.id,
      title: spec.title,
      instruction: spec.instruction,
      hintKeys: spec.hintKeys,
      progressText,
    };
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
  }
}
