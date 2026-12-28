import type { PlayerState, ShotStyleContext, StyleTier } from '../../types';
import { BALANCE, type StyleTierSpec } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import { vecLength } from '../../core/math';

export type TraversalActionKind =
  | 'sprint'
  | 'slide'
  | 'wallrun'
  | 'wallkick'
  | 'swing'
  | 'portal'
  | 'jump_pad'
  | 'airborne';

export interface StyleState {
  tier: StyleTier;
  graceRemaining: number;
  postPortalRemaining: number;
  chain: number;
  lastActionKind: TraversalActionKind | null;
  lastActionTime: number;
  groundNonSprintTime: number;
  portalSwingAttachedInWindow: boolean;
}

/**
 * Stateful Style & Combo System (fixes D12, D13):
 * - Evaluates highest active style tier with deterministic 0.35s transition grace
 * - Real Portal Swing requires threaded rope OR swing attached during post-portal window
 * - Airborne expires cleanly after landing + grace
 * - Chain increments ONLY on distinct traversal actions within 1.5s; resets after 0.6s grounded non-sprint
 * - Captures immutable ShotStyleContext at weapon fire time
 */
export class StyleSystem {
  public readonly state: StyleState;
  private readonly events: EventBus;
  private readonly jumpPadStyleCooldowns = new Map<string, number>();
  private simTime = 0;
  private unsubs: Array<() => void> = [];

  constructor(events: EventBus) {
    this.events = events;
    this.state = {
      tier: 'NONE',
      graceRemaining: 0,
      postPortalRemaining: 0,
      chain: 0,
      lastActionKind: null,
      lastActionTime: -10,
      groundNonSprintTime: 0,
      portalSwingAttachedInWindow: false,
    };

    this.unsubs.push(
      this.events.subscribeSim('portal.traversed', (ev) => {
        if (ev.entityKind !== 'player') return;
        this.state.postPortalRemaining = BALANCE.portal.postPortalWindow;
        this.recordAction('portal');
        if (ev.flung) {
          this.events.emit({
            type: 'style.event',
            tick: ev.tick,
            label: 'PORTAL FLING',
            points: BALANCE.portal.flingScore,
            accent: ev.exitColor === 'blue' ? 'cyan' : 'orange',
          });
        }
      }),
      this.events.subscribeSim('grapple.attached', () => {
        this.state.portalSwingAttachedInWindow = this.state.postPortalRemaining > 0;
        this.recordAction('swing');
      }),
      this.events.subscribeSim('grapple.released', () => {
        this.state.portalSwingAttachedInWindow = false;
      }),
      this.events.subscribeSim('player.wall_kicked', () => {
        this.recordAction('wallkick');
      }),
      this.events.subscribeSim('player.mode_changed', (ev) => {
        if (ev.to === 'SLIDE') this.recordAction('slide');
        else if (ev.to === 'WALLRUN') this.recordAction('wallrun');
      }),
      this.events.subscribeSim('traversal.jump_pad', (ev) => {
        const cd = this.jumpPadStyleCooldowns.get(ev.padId) ?? 0;
        if (cd <= 0) {
          this.jumpPadStyleCooldowns.set(ev.padId, BALANCE.traversal.jumpPadStyleCooldown);
          this.recordAction('jump_pad');
        }
      }),
    );
  }

  public reset(): void {
    this.simTime = 0;
    this.jumpPadStyleCooldowns.clear();
    this.state.tier = 'NONE';
    this.state.graceRemaining = 0;
    this.state.postPortalRemaining = 0;
    this.state.chain = 0;
    this.state.lastActionKind = null;
    this.state.lastActionTime = -10;
    this.state.groundNonSprintTime = 0;
    this.state.portalSwingAttachedInWindow = false;
  }

  private recordAction(kind: TraversalActionKind): void {
    const dtSinceLast = this.simTime - this.state.lastActionTime;
    if (kind !== this.state.lastActionKind && dtSinceLast <= BALANCE.style.chainWindow) {
      this.state.chain = Math.min(BALANCE.style.maxChain, this.state.chain + 1);
    } else if (dtSinceLast > BALANCE.style.chainWindow || this.state.chain === 0) {
      this.state.chain = 1;
    }
    this.state.lastActionKind = kind;
    this.state.lastActionTime = this.simTime;
    this.state.groundNonSprintTime = 0;
  }

  private evaluateInstantTier(player: Readonly<PlayerState>): StyleTier {
    const speed = vecLength(player.velocity);
    const hasPortalWindow = this.state.postPortalRemaining > 0 || player.postPortalTimer > 0;

    // Real Portal Swing: threaded rope through portals OR swing attached within post-portal window
    if (
      player.swinging &&
      (player.ropeThreaded || this.state.portalSwingAttachedInWindow || hasPortalWindow)
    ) {
      return 'PORTAL_SWING';
    }
    if (hasPortalWindow) {
      return 'PORTAL_FLING';
    }
    if (player.swinging) {
      return 'WEB_SWING';
    }
    if (player.wallRunning) {
      return 'WALLRUN';
    }
    if (player.sliding && speed > BALANCE.style.slideMinSpeed) {
      return 'POWER_SLIDE';
    }
    if (!player.grounded && speed > BALANCE.style.airborneMinSpeed) {
      return 'AIRBORNE';
    }
    return 'NONE';
  }

  public step(player: Readonly<PlayerState>, dt: number, tick: number): void {
    this.simTime += dt;

    for (const [id, cd] of this.jumpPadStyleCooldowns) {
      const next = cd - dt;
      if (next <= 0) this.jumpPadStyleCooldowns.delete(id);
      else this.jumpPadStyleCooldowns.set(id, next);
    }

    this.state.postPortalRemaining = Math.max(0, this.state.postPortalRemaining - dt);
    if (!player.swinging) {
      this.state.portalSwingAttachedInWindow = false;
    }

    // Chain decay on prolonged grounded non-sprint
    if (player.grounded && !player.sprinting && !player.sliding) {
      this.state.groundNonSprintTime += dt;
      if (this.state.groundNonSprintTime >= BALANCE.style.chainGroundReset) {
        this.state.chain = 0;
        this.state.lastActionKind = null;
      }
    } else {
      this.state.groundNonSprintTime = 0;
    }

    const instantTier = this.evaluateInstantTier(player);
    const prevTier = this.state.tier;
    const instantSpec = BALANCE.style.tiers[instantTier];
    const currentSpec = BALANCE.style.tiers[prevTier];

    if (instantSpec.rank >= currentSpec.rank && instantTier !== 'NONE') {
      this.state.tier = instantTier;
      this.state.graceRemaining = BALANCE.style.graceDuration;
    } else if (instantTier !== 'NONE') {
      // Dropped to a lower active tier: hold higher tier during grace, then step down
      this.state.graceRemaining = Math.max(0, this.state.graceRemaining - dt);
      if (this.state.graceRemaining <= 0) {
        this.state.tier = instantTier;
        this.state.graceRemaining = BALANCE.style.graceDuration;
      }
    } else {
      // No active tier condition: count down grace, then drop cleanly to NONE
      this.state.graceRemaining = Math.max(0, this.state.graceRemaining - dt);
      if (this.state.graceRemaining <= 0) {
        this.state.tier = 'NONE';
      }
    }

    if (this.state.tier !== prevTier) {
      const spec = BALANCE.style.tiers[this.state.tier];
      this.events.emit({
        type: 'style.tier_changed',
        tick,
        tier: spec.tier,
        multiplier: spec.scoreMult,
        label: spec.label,
        chain: this.state.chain,
      });
    }
  }

  public getActiveSpec(): StyleTierSpec {
    return BALANCE.style.tiers[this.state.tier];
  }

  /** Captures immutable ShotStyleContext at weapon fire time (fixes D12). */
  public captureShotContext(player: Readonly<PlayerState>): ShotStyleContext {
    const spec = this.getActiveSpec();
    return {
      tier: spec.tier,
      scoreMult: spec.scoreMult,
      damageMult: spec.damageMult,
      label: spec.label,
      accent: spec.accent,
      speedAtFire: vecLength(player.velocity),
      chainAtFire: this.state.chain,
      airborne: !player.grounded,
      swinging: player.swinging,
      wallRunning: player.wallRunning,
      sliding: player.sliding,
      postPortal: this.state.postPortalRemaining > 0 || player.postPortalTimer > 0,
      ropeThreaded: player.ropeThreaded,
    };
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
  }
}
