import type {
  EncounterState,
  EnemyArchetype,
  HitVolumeKind,
  MovementMode,
  RunSummary,
  ShotStyleContext,
  StyleEvent,
  StyleTier,
  TutorialStageId,
  Vec3,
} from '../types';

export type PortalRejectReason = 'no_surface' | 'not_portalable' | 'too_small' | 'overlap' | 'hazard';

export type GrappleReleaseReason = 'input' | 'jump_launch' | 'obstructed' | 'portal_broken' | 'abyss' | 'pause' | 'death';

export type GameEvent =
  | {
      type: 'player.mode_changed';
      tick: number;
      from: MovementMode;
      to: MovementMode;
      speed: number;
    }
  | {
      type: 'player.jumped';
      tick: number;
      position: Vec3;
      velocity: Vec3;
      kind: 'ground' | 'coyote' | 'slide_hop' | 'double' | 'swing_launch';
    }
  | {
      type: 'player.wall_kicked';
      tick: number;
      position: Vec3;
      velocity: Vec3;
      wallNormal: Vec3;
    }
  | {
      type: 'player.landed';
      tick: number;
      position: Vec3;
      impactSpeed: number;
    }
  | {
      type: 'player.footstep';
      tick: number;
      position: Vec3;
      sprinting: boolean;
    }
  | {
      type: 'traversal.jump_pad';
      tick: number;
      padId: string;
      position: Vec3;
      boostY: number;
    }
  | {
      type: 'traversal.traffic_bump';
      tick: number;
      vehicleId: string;
      position: Vec3;
      knockback: Vec3;
    }
  | {
      type: 'traversal.abyss_recovery';
      tick: number;
      position: Vec3;
    }
  | {
      type: 'grapple.attached';
      tick: number;
      anchorId: string | null;
      anchorPos: Vec3;
      ropeLength: number;
      speed: number;
    }
  | {
      type: 'grapple.released';
      tick: number;
      reason: GrappleReleaseReason;
      speed: number;
    }
  | {
      type: 'portal.bolt_fired';
      tick: number;
      color: 'blue' | 'orange';
      start: Vec3;
      target: Vec3;
      normal: Vec3;
    }
  | {
      type: 'portal.placed';
      tick: number;
      color: 'blue' | 'orange';
      position: Vec3;
      normal: Vec3;
      byPlayer: boolean;
    }
  | {
      type: 'portal.rejected';
      tick: number;
      color: 'blue' | 'orange';
      reason: PortalRejectReason;
    }
  | {
      type: 'portal.traversed';
      tick: number;
      entityKind: 'player' | 'projectile';
      entryColor: 'blue' | 'orange';
      exitColor: 'blue' | 'orange';
      entryPos: Vec3;
      exitPos: Vec3;
      speedIn: number;
      speedOut: number;
      flung: boolean;
      ropeThreaded: boolean;
    }
  | {
      type: 'weapon.fired';
      tick: number;
      ammo: number;
      styleContext: ShotStyleContext;
      origin: Vec3;
      direction: Vec3;
    }
  | {
      type: 'weapon.reload_started';
      tick: number;
    }
  | {
      type: 'weapon.reload_finished';
      tick: number;
      ammo: number;
    }
  | {
      type: 'projectile.impact';
      tick: number;
      fromPlayer: boolean;
      position: Vec3;
      surface: 'solid' | 'enemy' | 'player';
    }
  | {
      type: 'enemy.spawned';
      tick: number;
      enemyId: number;
      archetype: EnemyArchetype;
      position: Vec3;
      isTutorialDummy: boolean;
    }
  | {
      type: 'enemy.damaged';
      tick: number;
      enemyId: number;
      archetype: EnemyArchetype;
      amount: number;
      hitPosition: Vec3;
      hitVolume: HitVolumeKind;
      weakpointCrit: boolean;
      styleBoosted: boolean;
      shotContext: ShotStyleContext | null;
    }
  | {
      type: 'enemy.weakpoint_hit';
      tick: number;
      enemyId: number;
      archetype: EnemyArchetype;
      amount: number;
      hitPosition: Vec3;
      shotContext: ShotStyleContext | null;
    }
  | {
      type: 'enemy.deflected';
      tick: number;
      enemyId: number;
      archetype: EnemyArchetype;
      hitPosition: Vec3;
      reason: 'shield' | 'invulnerable';
    }
  | {
      type: 'enemy.killed';
      tick: number;
      enemyId: number;
      archetype: EnemyArchetype;
      position: Vec3;
      shotContext: ShotStyleContext | null;
      portalAssisted: boolean;
      weakpointKill: boolean;
      isTutorialDummy: boolean;
    }
  | {
      type: 'enemy.telegraph_started';
      tick: number;
      enemyId: number;
      archetype: EnemyArchetype;
      attack: string;
      origin: Vec3;
      targetPos: Vec3;
    }
  | {
      type: 'enemy.attack_executed';
      tick: number;
      enemyId: number;
      archetype: EnemyArchetype;
      attack: string;
      origin: Vec3;
      targetPos: Vec3;
    }
  | {
      type: 'player.damaged';
      tick: number;
      amount: number;
      hpAfter: number;
      sourceDir: Vec3;
    }
  | {
      type: 'player.died';
      tick: number;
      position: Vec3;
    }
  | {
      type: 'style.tier_changed';
      tick: number;
      tier: StyleTier;
      multiplier: number;
      label: string;
      chain: number;
    }
  | {
      type: 'style.event';
      tick: number;
      label: string;
      points: number;
      accent: StyleEvent['accent'];
    }
  | {
      type: 'encounter.state_changed';
      tick: number;
      from: EncounterState;
      to: EncounterState;
      wave: number;
    }
  | {
      type: 'wave.started';
      tick: number;
      wave: number;
      title: string;
      isBossWave: boolean;
    }
  | {
      type: 'wave.completed';
      tick: number;
      wave: number;
      isFinal: boolean;
    }
  | {
      type: 'boss.phase_changed';
      tick: number;
      enemyId: number;
      phase: 1 | 2;
      position: Vec3;
    }
  | {
      type: 'tutorial.stage_advanced';
      tick: number;
      completedStage: TutorialStageId;
      nextStage: TutorialStageId;
    }
  | {
      type: 'run.finished';
      tick: number;
      outcome: 'victory' | 'defeat';
      summary: RunSummary;
    };

export type GameEventType = GameEvent['type'];
export type GameEventOf<T extends GameEventType> = Extract<GameEvent, { type: T }>;
export type EventListener<T extends GameEvent = GameEvent> = (event: T) => void;
