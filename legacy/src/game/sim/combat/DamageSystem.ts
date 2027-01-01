import type {
  EncounterState,
  EnemyArchetype,
  HitVolumeKind,
  PlayerState,
  ShotStyleContext,
  Vec3,
} from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import { vecNormalize } from '../../core/math';
import type { EnemyManager, SimEnemy } from '../enemies/EnemyManager';

export type DamageKind = 'kinetic' | 'energy' | 'melee' | 'skybeam' | 'environment';

export interface DamageRequest {
  readonly seq: number;
  readonly sourceKind: 'player' | 'enemy' | 'environment';
  readonly sourceId: number;
  readonly targetKind: 'player' | 'enemy';
  readonly targetId: number;
  readonly baseDamage: number;
  readonly damageType: DamageKind;
  readonly hitPosition: Vec3;
  readonly hitVolume: HitVolumeKind;
  readonly shotContext: ShotStyleContext | null;
  readonly portalPassed: boolean;
  readonly projectileId: number | null;
  readonly impulseVel?: Vec3;
  readonly sourcePos?: Vec3;
}

export interface ComputedDamageResult {
  readonly finalDamage: number;
  readonly movementMod: number;
  readonly hitLocationMod: number;
  readonly targetVulnMod: number;
  readonly explicitMod: number;
  readonly weakpointCrit: boolean;
  readonly styleBoosted: boolean;
  readonly deflected: boolean;
}

/**
 * Pure deterministic damage calculation following the exact spec pipeline order (§8.4):
 * Final = round(max(1, Base * MovementMod * HitLocationMod * TargetVulnMod * ExplicitMod))
 */
export function computeUnifiedDamage(params: {
  baseDamage: number;
  archetype: EnemyArchetype;
  hitVolume: HitVolumeKind;
  isRecovering: boolean;
  bossPhase2: boolean;
  shotContext: ShotStyleContext | null;
  portalPassed: boolean;
  explicitMod?: number;
}): ComputedDamageResult {
  const prof = BALANCE.archetypes[params.archetype];
  const movementMod = params.shotContext ? params.shotContext.damageMult : 1.0;

  let hitLocationMod = 1.0;
  let weakpointCrit = false;
  let deflected = false;

  if (params.hitVolume === 'shield' && !params.isRecovering) {
    hitLocationMod = prof.shieldMult;
    deflected = true;
  } else if (params.hitVolume === 'weakpoint') {
    hitLocationMod = prof.weakpointMult;
    weakpointCrit = true;
  } else if (params.hitVolume === 'core' && params.archetype === 'boss' && params.isRecovering) {
    hitLocationMod = 1.0;
    weakpointCrit = true;
  }

  let targetVulnMod = 1.0;
  if (params.isRecovering && prof.recoveryVulnMult !== 1.0) {
    targetVulnMod *= prof.recoveryVulnMult;
    if (params.archetype === 'boss') weakpointCrit = true;
  }
  if (params.archetype === 'boss' && params.bossPhase2) {
    targetVulnMod *= prof.phase2ArmorMult;
  }

  const explicitMod = params.explicitMod ?? 1.0;
  const raw = params.baseDamage * movementMod * hitLocationMod * targetVulnMod * explicitMod;
  const finalDamage = Math.max(1, Math.round(raw));
  const styleBoosted = movementMod > 1.05 || params.portalPassed;

  return {
    finalDamage,
    movementMod,
    hitLocationMod,
    targetVulnMod,
    explicitMod,
    weakpointCrit,
    styleBoosted,
    deflected,
  };
}

export interface DamageResolveContext {
  player: PlayerState;
  encounterState: EncounterState;
  isTutorial: boolean;
  onHitstopTicks: (ticks: number) => void;
  onReleaseEnemyToken: (enemy: SimEnemy) => void;
}

/**
 * Single authoritative Damage Resolution System (Step 15 of the 120 Hz fixed simulation loop).
 * Owns all mutations to player HP and enemy HP, boss 50% threshold clamp, and death triggers.
 */
export class DamageSystem {
  private readonly enemies: EnemyManager;
  private readonly events: EventBus;
  private queue: DamageRequest[] = [];
  private nextSeq = 1;
  private bossPhase2Triggered = false;
  private playerDeathEmitted = false;

  constructor(enemies: EnemyManager, events: EventBus) {
    this.enemies = enemies;
    this.events = events;
  }

  public reset(): void {
    this.queue.length = 0;
    this.nextSeq = 1;
    this.bossPhase2Triggered = false;
    this.playerDeathEmitted = false;
  }

  public enqueue(req: Omit<DamageRequest, 'seq'>): number {
    const seq = this.nextSeq++;
    this.queue.push({ ...req, seq });
    return seq;
  }

  /** Convenience helper for TraversalSystem abyss damage (routed through the same pipeline). */
  public enqueuePlayerDamage(
    amount: number,
    damageType: DamageKind,
    sourcePos: Vec3,
    sourceKind: 'enemy' | 'environment' = 'enemy',
    sourceId = 0,
  ): void {
    this.enqueue({
      sourceKind,
      sourceId,
      targetKind: 'player',
      targetId: 0,
      baseDamage: amount,
      damageType,
      hitPosition: { ...sourcePos },
      hitVolume: 'body',
      shotContext: null,
      portalPassed: false,
      projectileId: null,
      sourcePos: { ...sourcePos },
    });
  }

  public resolveAll(ctx: DamageResolveContext, tick: number): void {
    if (this.queue.length === 0) return;
    // Process deterministically in sequence order
    const batch = this.queue;
    this.queue = [];
    batch.sort((a, b) => a.seq - b.seq);

    for (let i = 0; i < batch.length; i++) {
      const req = batch[i];
      if (req.targetKind === 'enemy') {
        this.resolveEnemyDamage(req, ctx, tick);
      } else {
        this.resolvePlayerDamage(req, ctx, tick);
      }
    }
  }

  private isCombatDamageAllowed(state: EncounterState): boolean {
    return (
      state === 'Training' ||
      state === 'WaveIntro' ||
      state === 'Combat' ||
      state === 'BossPhaseOne' ||
      state === 'BossPhaseTwo'
    );
  }

  private resolveEnemyDamage(
    req: DamageRequest,
    ctx: DamageResolveContext,
    tick: number,
  ): void {
    const en = this.enemies.getById(req.targetId);
    if (!en || !en.alive) return;

    // Gate: invulnerable during BossIntro, BossTransition, Victory, Defeat,
    // or on the same tick immediately after the 50% Phase 2 clamp before BossTransition starts
    if (
      !this.isCombatDamageAllowed(ctx.encounterState) ||
      (en.archetype === 'boss' &&
        (ctx.encounterState === 'BossIntro' ||
          ctx.encounterState === 'BossTransition' ||
          (en.bossPhase2 && ctx.encounterState === 'BossPhaseOne')))
    ) {
      this.events.emit({
        type: 'enemy.deflected',
        tick,
        enemyId: en.id,
        archetype: en.archetype,
        hitPosition: { ...req.hitPosition },
        reason: 'invulnerable',
      });
      return;
    }

    const res = computeUnifiedDamage({
      baseDamage: req.baseDamage,
      archetype: en.archetype,
      hitVolume: req.hitVolume,
      isRecovering: en.state === 'recover',
      bossPhase2: en.bossPhase2,
      shotContext: req.shotContext,
      portalPassed: req.portalPassed,
    });

    const thresholdHp = Math.ceil(en.maxHp * BALANCE.ai.bossPhase2Threshold);
    let appliedDamage = res.finalDamage;
    let triggersPhase2 = false;

    // Boss 50% threshold clamp: hit that crosses 50% clamps cleanly to 50% and triggers Phase 2 ONCE
    if (
      en.archetype === 'boss' &&
      !this.bossPhase2Triggered &&
      !en.bossPhase2 &&
      en.hp > thresholdHp &&
      en.hp - appliedDamage <= thresholdHp
    ) {
      appliedDamage = en.hp - thresholdHp;
      en.hp = thresholdHp;
      triggersPhase2 = true;
    } else if (
      en.archetype === 'boss' &&
      !this.bossPhase2Triggered &&
      !en.bossPhase2 &&
      en.hp <= thresholdHp
    ) {
      en.hp = Math.max(1, en.hp - appliedDamage);
      triggersPhase2 = true;
    } else {
      en.hp -= appliedDamage;
    }

    en.hitFlashTimer = 0.055;
    en.staggerTimer = 0.45;

    if (res.deflected) {
      this.events.emit({
        type: 'enemy.deflected',
        tick,
        enemyId: en.id,
        archetype: en.archetype,
        hitPosition: { ...req.hitPosition },
        reason: 'shield',
      });
    }

    this.events.emit({
      type: 'enemy.damaged',
      tick,
      enemyId: en.id,
      archetype: en.archetype,
      amount: appliedDamage,
      hitPosition: { ...req.hitPosition },
      hitVolume: req.hitVolume,
      weakpointCrit: res.weakpointCrit,
      styleBoosted: res.styleBoosted,
      shotContext: req.shotContext,
    });

    if (res.weakpointCrit) {
      this.events.emit({
        type: 'enemy.weakpoint_hit',
        tick,
        enemyId: en.id,
        archetype: en.archetype,
        amount: appliedDamage,
        hitPosition: { ...req.hitPosition },
        shotContext: req.shotContext,
      });
    }

    if (triggersPhase2) {
      this.bossPhase2Triggered = true;
      en.bossPhase2 = true;
      en.bossAuraTimer = 1.25;
      en.bossSkyBeamTimer = 2.2;
      en.bossAttackCallout = 'OVERDRIVE AWAKENING';
      ctx.onHitstopTicks(BALANCE.sim.hitstopBossPhaseTicks);
      this.events.emit({
        type: 'boss.phase_changed',
        tick,
        enemyId: en.id,
        phase: 2,
        position: { ...en.pos },
      });
      return;
    }

    if (en.hp <= 0) {
      en.hp = 0;
      en.alive = false;
      en.dying = true;
      en.dyingTimer =
        en.archetype === 'boss'
          ? BALANCE.ai.dyingDurationBoss
          : BALANCE.ai.dyingDurationStandard;
      ctx.onReleaseEnemyToken(en);

      if (req.impulseVel) {
        en.vel.x = req.impulseVel.x * 0.06;
        en.vel.y = 6.8;
        en.vel.z = req.impulseVel.z * 0.06;
      } else {
        en.vel.x = 0;
        en.vel.y = 6.8;
        en.vel.z = 0;
      }

      ctx.onHitstopTicks(
        en.archetype === 'boss'
          ? BALANCE.sim.hitstopBossKillTicks
          : BALANCE.sim.hitstopKillTicks,
      );

      this.events.emit({
        type: 'enemy.killed',
        tick,
        enemyId: en.id,
        archetype: en.archetype,
        position: { ...en.pos },
        shotContext: req.shotContext,
        portalAssisted: req.portalPassed,
        weakpointKill: res.weakpointCrit,
        isTutorialDummy: en.isTutorialDummy,
      });
    }
  }

  private resolvePlayerDamage(
    req: DamageRequest,
    ctx: DamageResolveContext,
    tick: number,
  ): void {
    const p = ctx.player;
    if (this.playerDeathEmitted || p.hp <= 0) return;
    if (!this.isCombatDamageAllowed(ctx.encounterState)) return;

    const rawAmt = Math.max(1, Math.round(req.baseDamage));
    const applied = ctx.isTutorial
      ? Math.min(rawAmt, Math.max(0, p.hp - BALANCE.tutorial.playerHpFloor))
      : rawAmt;

    p.hp = Math.max(0, p.hp - applied);

    const src = req.sourcePos ?? req.hitPosition;
    const sourceDir = vecNormalize({
      x: src.x - p.position.x,
      y: src.y - (p.position.y + 1.0),
      z: src.z - p.position.z,
    });

    this.events.emit({
      type: 'player.damaged',
      tick,
      amount: applied,
      hpAfter: p.hp,
      sourceDir,
    });

    if (p.hp <= 0 && !this.playerDeathEmitted) {
      this.playerDeathEmitted = true;
      p.mode = 'DEAD';
      this.events.emit({
        type: 'player.died',
        tick,
        position: { ...p.position },
      });
    }
  }
}
