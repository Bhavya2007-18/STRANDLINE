import type { EnemyArchetype, RunSummary, ShotStyleContext, StyleEvent } from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';

/**
 * Pure kill score formula using shot-captured speed & style multiplier (fixes D12).
 */
export function computeKillScore(params: {
  archetype: EnemyArchetype;
  shotContext: ShotStyleContext | null;
  portalAssisted: boolean;
  weakpointKill: boolean;
}): number {
  const base = BALANCE.archetypes[params.archetype].scoreBase;
  const speedAtFire = params.shotContext ? params.shotContext.speedAtFire : 0;
  const scoreMult = params.shotContext ? params.shotContext.scoreMult : 1.0;
  const chainAtFire = params.shotContext ? params.shotContext.chainAtFire : 0;

  const speedBonus = Math.min(
    BALANCE.score.speedBonusMax,
    Math.floor(speedAtFire * BALANCE.score.speedBonusRate),
  );
  const chainMult = 1 + Math.max(0, chainAtFire - 1) * BALANCE.style.chainBonusPerStep;
  const portalMult = params.portalAssisted ? BALANCE.score.portalAssistMult : 1.0;
  const weakpointMult = params.weakpointKill ? 1 + BALANCE.score.weakpointKillBonus : 1.0;

  return Math.round((base + speedBonus) * scoreMult * chainMult * portalMult * weakpointMult);
}

/**
 * Authoritative Score & RunStats owner.
 * - Updates highestStyleMultiplier ONLY on confirmed enemy hits (fixes D13)
 * - Uses ShotStyleContext from fire time, never kill-time velocity (fixes D12)
 * - Prevents double scoring via scoredEnemyIds Set
 */
export class ScoreSystem {
  public score = 0;
  public kills = 0;
  public shotsFired = 0;
  public shotsHit = 0;
  public damageDealt = 0;
  public highestStyleMultiplier = 1.0;
  public peakSpeed = 0;
  public elapsedTime = 0;
  public bossDefeated = false;
  public readonly styleFeed: StyleEvent[] = [];

  private nextFeedId = 1;
  private readonly scoredEnemyIds = new Set<number>();
  private readonly events: EventBus;
  private unsubs: Array<() => void> = [];

  constructor(events: EventBus) {
    this.events = events;

    this.unsubs.push(
      this.events.subscribeSim('weapon.fired', () => {
        this.shotsFired += 1;
      }),
      this.events.subscribeSim('enemy.damaged', (ev) => {
        this.shotsHit += 1;
        this.damageDealt += ev.amount;
        if (ev.shotContext && ev.shotContext.scoreMult > this.highestStyleMultiplier) {
          this.highestStyleMultiplier = ev.shotContext.scoreMult;
        }
      }),
      this.events.subscribeSim('portal.traversed', (ev) => {
        if (ev.entityKind === 'player' && ev.flung) {
          this.score += BALANCE.portal.flingScore;
        }
      }),
      this.events.subscribeSim('style.event', (ev) => {
        this.pushFeed(ev.label, ev.points, ev.accent);
      }),
      this.events.subscribeSim('enemy.killed', (ev) => {
        if (this.scoredEnemyIds.has(ev.enemyId)) return; // double-reward guard
        this.scoredEnemyIds.add(ev.enemyId);

        const gained = computeKillScore({
          archetype: ev.archetype,
          shotContext: ev.shotContext,
          portalAssisted: ev.portalAssisted,
          weakpointKill: ev.weakpointKill,
        });

        this.score += gained;
        this.kills += 1;
        if (ev.archetype === 'boss') {
          this.bossDefeated = true;
        }

        const label =
          ev.archetype === 'boss'
            ? 'BOSS VANQUISHED'
            : ev.portalAssisted
              ? 'PORTAL SHOT'
              : ev.shotContext?.label ||
                (ev.archetype === 'aegis' && ev.weakpointKill ? 'SHIELD FLANK' : 'ELIMINATED');
        const accent: StyleEvent['accent'] =
          ev.archetype === 'boss'
            ? 'amber'
            : ev.portalAssisted
              ? 'cyan'
              : ev.shotContext?.accent ?? 'white';
        this.pushFeed(label, gained, accent);
      }),
      this.events.subscribeSim('wave.completed', (ev) => {
        const bonus = ev.isFinal
          ? BALANCE.score.bossVictoryBonus
          : BALANCE.score.waveClearBase * ev.wave;
        this.score += bonus;
        this.pushFeed(ev.isFinal ? 'CITADEL LIBERATED' : `WAVE ${ev.wave} CLEAR`, bonus, 'amber');
      }),
    );
  }

  public reset(): void {
    this.score = 0;
    this.kills = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.damageDealt = 0;
    this.highestStyleMultiplier = 1.0;
    this.peakSpeed = 0;
    this.elapsedTime = 0;
    this.bossDefeated = false;
    this.styleFeed.length = 0;
    this.nextFeedId = 1;
    this.scoredEnemyIds.clear();
  }

  public recordSpeed(speed: number): void {
    if (speed > this.peakSpeed) this.peakSpeed = speed;
  }

  public advanceTime(dt: number): void {
    this.elapsedTime += dt;
  }

  public pushFeed(label: string, points: number, accent: StyleEvent['accent']): void {
    this.styleFeed.unshift({
      id: this.nextFeedId++,
      label,
      points,
      accent,
    });
    if (this.styleFeed.length > 4) {
      this.styleFeed.length = 4;
    }
  }

  public buildSummary(
    outcome: 'victory' | 'defeat',
    bestScore: number,
    waveReached: number,
  ): RunSummary {
    const accuracy =
      this.shotsFired > 0 ? Math.min(100, Math.round((this.shotsHit / this.shotsFired) * 100)) : 0;
    return {
      outcome,
      score: Math.round(this.score),
      bestScore: Math.max(Math.round(this.score), Math.round(bestScore)),
      waveReached,
      maxWaves: BALANCE.waves.length,
      kills: this.kills,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      accuracy,
      damageDealt: Math.round(this.damageDealt),
      highestStyleMultiplier: Number(this.highestStyleMultiplier.toFixed(1)),
      peakSpeed: Math.round(this.peakSpeed),
      elapsedTime: Math.round(this.elapsedTime),
      bossDefeated: this.bossDefeated,
    };
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
  }
}
