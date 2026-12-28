import { BALANCE } from '../core/balance';
import type { EventBus } from '../core/EventBus';
import { vecLength } from '../core/math';
import type { Simulation } from '../sim/Simulation';
import { getSectorAt, getSubZoneAt } from '../sim/world/WorldDefinition';
import type {
  AbilityTipPopup,
  BossHudState,
  DeepReadonly,
  HudSnapshot,
  MinimapBlip,
  PerfStats,
  StyleEvent,
  ThreatIndicator,
} from '../types';

export const INITIAL_HUD_SNAPSHOT: HudSnapshot = {
  phase: 'title',
  encounterState: 'Title',
  outcome: null,
  hp: 100,
  maxHp: 100,
  ammo: 24,
  maxAmmo: 24,
  reloading: false,
  reloadProgress: 0,
  speed: 0,
  peakSpeed: 0,
  movementMode: 'GROUND',
  score: 0,
  bestScore: 0,
  wave: 1,
  maxWaves: BALANCE.waves.length,
  waveDifficultyLabel: BALANCE.waves[0].difficultyLabel,
  enemiesRemaining: 0,
  kills: 0,
  shotsFired: 0,
  shotsHit: 0,
  damageDealt: 0,
  highestStyleMultiplier: 1,
  styleMultiplier: 1,
  styleLabel: '',
  styleChain: 0,
  bluePortalActive: true,
  orangePortalActive: true,
  portalInvalidFlash: 0,
  portalRejectReason: '',
  grappleInRange: false,
  swinging: false,
  ropeThreaded: false,
  hitMarkerTimer: 0,
  hitCrit: false,
  damageFlash: 0,
  waveBanner: '',
  objective: '',
  pointerLocked: false,
  gamepadConnected: false,
  muted: false,
  elapsedTime: 0,
  styleFeed: [],
  tutorial: {
    active: false,
    stageIndex: 0,
    totalStages: BALANCE.tutorial.stages.length,
    stageId: 'done',
    title: '',
    instruction: '',
    hintKeys: '',
    progressText: '',
  },
  boss: {
    active: false,
    name: 'KAZE-ZERO',
    subtitle: 'CRIMSON SERAPH',
    hp: 0,
    maxHp: BALANCE.archetypes.boss.baseHp,
    phase2: false,
    bossPhase: 'none',
    attackCallout: '',
    vulnerable: false,
  },
  cinematic: {
    active: false,
    kind: null,
    title: '',
    subtitle: '',
    progress: 0,
  },
  perf: {
    fps: 60,
    frameTimeMs: 16.6,
    simStepMs: 0.2,
    drawCalls: 0,
    triangles: 0,
    activeParticles: 0,
    activeEntities: 0,
    pixelRatio: 1,
  },
  threatIndicators: [],
  abilityTip: null,
  playerX: 0,
  playerZ: 36,
  playerYaw: 0,
  sectorId: 'south_launch',
  subZoneId: 'south_deck',
  currentZoneName: 'SOUTH LAUNCH DECK',
  minimapBlips: [],
  mapOpen: false,
};

const REJECT_LABELS: Record<string, string> = {
  no_surface: 'NO TARGET SURFACE',
  not_portalable: 'NON-PORTALABLE SURFACE',
  too_small: 'SURFACE TOO SMALL',
  overlap: 'PORTAL OVERLAP',
  hazard: 'HAZARDOUS SURFACE',
};

/**
 * Diff-gated HUD Snapshot Bridge (fixes D26):
 * - Builds DeepReadonly<HudSnapshot> strictly from Simulation authoritative state
 * - Folds presentation feedback timers (hit marker, damage flash, portal reject) cleanly
 * - Throttles continuous fields to <= 11 Hz while flushing discrete gameplay transitions immediately
 */
export class HudBridge {
  public hitMarkerTimer = 0;
  public hitCrit = false;
  public damageFlash = 0;
  public portalInvalidFlash = 0;
  public portalRejectReason = '';

  private discreteDirty = true;
  private syncAccum = 0;
  private lastSnapshot: HudSnapshot | null = null;
  private cachedStyleFeed: readonly StyleEvent[] = [];
  private cachedFeedKey = '';
  private cachedBlips: readonly MinimapBlip[] = [];
  private cachedBlipKey = '';
  private cachedThreats: readonly ThreatIndicator[] = [];
  private cachedThreatKey = '';
  private unsubs: Array<() => void> = [];

  // Contextual Tactical Ability Pop-Up Director
  private activeTip: (AbilityTipPopup & { remaining: number; duration: number }) | null = null;
  private nextTipId = 1;
  private tipGlobalCooldown = 2.0;
  private tipClock = 0;
  private readonly tipCooldowns = new Map<string, number>();
  private lastSlideUsedAt = -30;
  private lastGrappleUsedAt = -30;
  private lastPortalUsedAt = -30;
  private lastWallrunUsedAt = -30;

  constructor(events: EventBus) {
    this.unsubs.push(
      events.subscribePresentation('enemy.damaged', (ev) => {
        if (ev.hitVolume !== 'shield') {
          this.hitMarkerTimer = 0.15;
          this.hitCrit = ev.weakpointCrit;
          this.discreteDirty = true;
        }
      }),
      events.subscribePresentation('enemy.deflected', (ev) => {
        if (ev.reason === 'shield') {
          this.triggerTip({
            abilityKey: 'aegis_flank',
            keyBadge: 'Q / F · SHIFT',
            title: 'AEGIS SHIELD DEFLECTED',
            body: 'Fire Blue & Orange portals behind Aegis or sprint-flank its rear core for 2.0× Crits.',
            accent: 'cyan',
            duration: 5.0,
            cooldown: 22,
            priority: true,
          });
        }
      }),
      events.subscribePresentation('enemy.telegraph_started', (ev) => {
        if (ev.archetype === 'sniper') {
          this.triggerTip({
            abilityKey: 'sniper_break',
            keyBadge: 'C SLIDE · Q / F',
            title: 'SNIPER LASER LOCK',
            body: 'Power-Slide, Wall-Run, or Portal out of line-of-sight to cancel the rail shot.',
            accent: 'crimson',
            duration: 4.5,
            cooldown: 24,
            priority: true,
          });
        }
      }),
      events.subscribePresentation('player.damaged', (ev) => {
        this.damageFlash = 0.5;
        this.discreteDirty = true;
        if (ev.hpAfter <= 55 && this.tipClock - this.lastPortalUsedAt > 8) {
          this.triggerTip({
            abilityKey: 'portal_evade',
            keyBadge: 'Q BLUE · F ORANGE',
            title: 'TACTICAL PORTAL REPOSITION',
            body: 'Place linked portals on pale concrete walls to warp out of crossfire and disorient bots.',
            accent: 'orange',
            duration: 5.0,
            cooldown: 24,
          });
        }
      }),
      events.subscribePresentation('player.mode_changed', (ev) => {
        if (ev.to === 'SLIDE') {
          this.lastSlideUsedAt = this.tipClock;
          this.dismissIfKey('power_slide');
          this.dismissIfKey('sniper_break');
        } else if (ev.to === 'WALLRUN') {
          this.lastWallrunUsedAt = this.tipClock;
          this.dismissIfKey('wallrun_kick');
          this.dismissIfKey('sniper_break');
        }
      }),
      events.subscribePresentation('grapple.attached', () => {
        this.lastGrappleUsedAt = this.tipClock;
        this.dismissIfKey('web_swing');
      }),
      events.subscribePresentation('portal.placed', () => {
        this.lastPortalUsedAt = this.tipClock;
        this.dismissIfKey('portal_evade');
        this.dismissIfKey('aegis_flank');
        this.discreteDirty = true;
      }),
      events.subscribePresentation('portal.traversed', (ev) => {
        if (ev.entityKind === 'player') {
          this.lastPortalUsedAt = this.tipClock;
          this.dismissIfKey('portal_evade');
          this.dismissIfKey('aegis_flank');
          if (ev.ropeThreaded) this.dismissIfKey('portal_swing_apex');
        }
      }),
      events.subscribePresentation('weapon.reload_started', () => {
        this.dismissIfKey('low_ammo');
        this.discreteDirty = true;
      }),
      events.subscribePresentation('portal.rejected', (ev) => {
        this.portalInvalidFlash = 0.38;
        this.portalRejectReason = REJECT_LABELS[ev.reason] ?? 'INVALID SURFACE';
        this.discreteDirty = true;
      }),
      events.subscribePresentation('encounter.state_changed', () => {
        this.discreteDirty = true;
      }),
      events.subscribePresentation('wave.started', (ev) => {
        this.discreteDirty = true;
        if (ev.wave === 2) {
          this.triggerTip({
            abilityKey: 'web_swing',
            keyBadge: 'RMB / E + SPACE',
            title: 'USE WEB-SWING GRAPPLE',
            body: 'Lock onto overhead amber cranes to swing above bots for 2.0× Web-Swing damage.',
            accent: 'amber',
            duration: 5.2,
            cooldown: 26,
            priority: true,
          });
        } else if (ev.wave === 3) {
          this.triggerTip({
            abilityKey: 'wallrun_kick',
            keyBadge: 'WALL-RUN + SPACE',
            title: 'CHAIN WALL-RUNS & KICKS',
            body: 'Run along orange chevron fins and Wall-Kick for 1.8× damage and conserved momentum.',
            accent: 'orange',
            duration: 5.2,
            cooldown: 26,
            priority: true,
          });
        } else if (ev.wave >= 4 && !ev.isBossWave) {
          this.triggerTip({
            abilityKey: 'portal_swing_apex',
            keyBadge: 'Q / F + RMB / E',
            title: 'APEX COMBO · PORTAL SWING (3.0×)',
            body: 'Swing straight through linked portals for 3.0× Score and 1.5× Kinetic Carbine damage!',
            accent: 'cyan',
            duration: 5.4,
            cooldown: 32,
            priority: true,
          });
        }
      }),
      events.subscribePresentation('wave.completed', () => {
        this.discreteDirty = true;
      }),
      events.subscribePresentation('boss.phase_changed', () => {
        this.discreteDirty = true;
      }),
      events.subscribePresentation('tutorial.stage_advanced', () => {
        this.discreteDirty = true;
      }),
      events.subscribePresentation('enemy.killed', () => {
        this.discreteDirty = true;
      }),
      events.subscribePresentation('weapon.reload_finished', () => {
        this.discreteDirty = true;
      }),
      events.subscribePresentation('style.tier_changed', () => {
        this.discreteDirty = true;
      }),
    );
  }

  private triggerTip(opts: {
    abilityKey: string;
    keyBadge: string;
    title: string;
    body: string;
    accent: AbilityTipPopup['accent'];
    duration: number;
    cooldown: number;
    priority?: boolean;
  }): void {
    const nextAllowed = this.tipCooldowns.get(opts.abilityKey) ?? -Infinity;
    if (this.tipClock < nextAllowed) return;
    if (!opts.priority && (this.activeTip !== null || this.tipGlobalCooldown > 0)) return;

    this.activeTip = {
      id: this.nextTipId++,
      abilityKey: opts.abilityKey,
      keyBadge: opts.keyBadge,
      title: opts.title,
      body: opts.body,
      accent: opts.accent,
      progress: 1,
      remaining: opts.duration,
      duration: opts.duration,
    };
    this.tipCooldowns.set(opts.abilityKey, this.tipClock + opts.cooldown);
    this.tipGlobalCooldown = opts.duration + 6.5;
    this.discreteDirty = true;
  }

  private dismissIfKey(abilityKey: string): void {
    if (this.activeTip && this.activeTip.abilityKey === abilityKey) {
      this.activeTip = null;
      this.tipGlobalCooldown = Math.min(this.tipGlobalCooldown, 4.5);
      this.discreteDirty = true;
    }
  }

  public reset(): void {
    this.hitMarkerTimer = 0;
    this.hitCrit = false;
    this.damageFlash = 0;
    this.portalInvalidFlash = 0;
    this.portalRejectReason = '';
    this.activeTip = null;
    this.tipGlobalCooldown = 2.0;
    this.tipClock = 0;
    this.tipCooldowns.clear();
    this.lastSlideUsedAt = -30;
    this.lastGrappleUsedAt = -30;
    this.lastPortalUsedAt = -30;
    this.lastWallrunUsedAt = -30;
    this.discreteDirty = true;
    this.syncAccum = 0;
    this.lastSnapshot = null;
  }

  public markDirty(): void {
    this.discreteDirty = true;
  }

  public tickVisualTimers(dt: number, sim?: Simulation): void {
    this.tipClock += dt;
    this.tipGlobalCooldown = Math.max(0, this.tipGlobalCooldown - dt);
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8);
    if (this.portalInvalidFlash > 0) {
      this.portalInvalidFlash = Math.max(0, this.portalInvalidFlash - dt * 2.2);
      if (this.portalInvalidFlash <= 0) this.portalRejectReason = '';
    }
    if (this.activeTip) {
      this.activeTip.remaining -= dt;
      if (this.activeTip.remaining <= 0) {
        this.activeTip = null;
        this.discreteDirty = true;
      } else {
        this.activeTip.progress = Math.max(0, this.activeTip.remaining / this.activeTip.duration);
      }
    }

    // Evaluate live contextual ability pop-ups during active non-tutorial combat
    if (
      sim &&
      !sim.tutorial.active &&
      !sim.encounter.isCinematicState() &&
      (sim.encounter.state === 'Combat' ||
        sim.encounter.state === 'BossPhaseOne' ||
        sim.encounter.state === 'BossPhaseTwo')
    ) {
      const p = sim.player;
      const boss = sim.enemies.getBoss();
      if (boss && boss.alive && boss.state === 'recover') {
        this.triggerTip({
          abilityKey: 'boss_core_exposed',
          keyBadge: 'LEFT-CLICK · CARBINE',
          title: 'KAZE-ZERO CORE EXPOSED',
          body: 'Boss recovery window active — focus fire now for 1.35× Weakpoint Damage!',
          accent: 'crimson',
          duration: 3.6,
          cooldown: 18,
          priority: true,
        });
      } else if (p.ammo <= 4 && !p.reloading) {
        this.triggerTip({
          abilityKey: 'low_ammo',
          keyBadge: 'R RELOAD',
          title: 'MAGAZINE LOW',
          body: 'Tap R while swinging or sliding to top up all 24 carbine rounds without losing speed.',
          accent: 'amber',
          duration: 3.8,
          cooldown: 22,
        });
      } else if (sim.grappleInRange && !p.swinging && p.grounded && this.tipClock - this.lastGrappleUsedAt > 12) {
        this.triggerTip({
          abilityKey: 'web_swing',
          keyBadge: 'HOLD RMB / E',
          title: 'CRANE ANCHOR IN RANGE',
          body: 'Hold Right-Click or E to Web-Swing overhead — press Space mid-swing to launch!',
          accent: 'amber',
          duration: 4.5,
          cooldown: 26,
        });
      } else if (p.sprinting && p.grounded && vecLength(p.velocity) >= 14 && this.tipClock - this.lastSlideUsedAt > 14) {
        this.triggerTip({
          abilityKey: 'power_slide',
          keyBadge: 'C SLIDE + SPACE',
          title: 'POWER SLIDE-HOP READY',
          body: 'Press C while sprinting to Power Slide (1.5×), then jump immediately to Slide-Hop!',
          accent: 'cyan',
          duration: 4.5,
          cooldown: 28,
        });
      } else if (
        sim.encounter.waveIndex >= 2 &&
        this.tipClock - this.lastWallrunUsedAt > 18 &&
        !p.wallRunning
      ) {
        this.triggerTip({
          abilityKey: 'wallrun_kick',
          keyBadge: 'JUMP NEAR FINS',
          title: 'WALL-RUN FOR 1.8× DAMAGE',
          body: 'Jump along orange chevron billboards and Wall-Kick to keep high-speed combat multipliers.',
          accent: 'orange',
          duration: 4.5,
          cooldown: 30,
        });
      }
    }

    this.syncAccum += dt;
  }

  public shouldEmit(force = false): boolean {
    if (force || this.discreteDirty) return true;
    return this.syncAccum >= 0.09; // ~11 Hz cap for continuous values
  }

  public buildAndEmitIfChanged(
    sim: Simulation,
    meta: {
      bestScore: number;
      pointerLocked: boolean;
      gamepadConnected: boolean;
      muted: boolean;
      perf: Readonly<PerfStats>;
    },
    onEmit: (snapshot: DeepReadonly<HudSnapshot>) => void,
    force = false,
  ): boolean {
    if (!this.shouldEmit(force)) return false;
    this.syncAccum = 0;
    this.discreteDirty = false;
    sim.hudDirty = false;

    const snap = this.buildSnapshot(sim, meta);
    if (!force && this.lastSnapshot && !this.hasMeaningfulChange(this.lastSnapshot, snap)) {
      return false;
    }
    this.lastSnapshot = snap;
    onEmit(snap);
    return true;
  }

  public buildSnapshot(
    sim: Simulation,
    meta: {
      bestScore: number;
      pointerLocked: boolean;
      gamepadConnected: boolean;
      muted: boolean;
      perf: Readonly<PerfStats>;
    },
  ): HudSnapshot {
    const p = sim.player;
    const enc = sim.encounter;
    const styleSpec = sim.style.getActiveSpec();
    const aliveEnemies = sim.enemies.countAlive(false);
    const subZone = getSubZoneAt(p.position.x, p.position.z);
    const sector = getSectorAt(p.position.x, p.position.z);

    // Reuse styleFeed array reference when contents are identical
    const feedKey = sim.score.styleFeed.map((e) => e.id).join(',');
    if (feedKey !== this.cachedFeedKey) {
      this.cachedFeedKey = feedKey;
      this.cachedStyleFeed = sim.score.styleFeed.map((e) => ({ ...e }));
    }

    // Reuse minimapBlips array when quantized coordinates unchanged
    const rawBlips: MinimapBlip[] = [];
    if (sim.portals.blue.active) {
      rawBlips.push({
        x: Math.round(sim.portals.blue.position.x),
        z: Math.round(sim.portals.blue.position.z),
        kind: 'bluePortal',
      });
    }
    if (sim.portals.orange.active) {
      rawBlips.push({
        x: Math.round(sim.portals.orange.position.x),
        z: Math.round(sim.portals.orange.position.z),
        kind: 'orangePortal',
      });
    }
    for (const en of sim.enemies.enemies) {
      if (!en.alive) continue;
      rawBlips.push({
        x: Math.round(en.pos.x),
        z: Math.round(en.pos.z),
        kind: en.archetype === 'boss' ? 'boss' : 'enemy',
      });
    }
    const blipKey = rawBlips.map((b) => `${b.kind}:${b.x}:${b.z}`).join('|');
    if (blipKey !== this.cachedBlipKey) {
      this.cachedBlipKey = blipKey;
      this.cachedBlips = rawBlips;
    }

    // Reuse threatIndicators when quantized unchanged
    const rawThreats = sim.getThreatIndicators();
    const threatKey = rawThreats
      .map((t) => `${t.id}:${Math.round(t.angleRad * 20)}:${Math.round(t.urgency * 10)}`)
      .join('|');
    if (threatKey !== this.cachedThreatKey) {
      this.cachedThreatKey = threatKey;
      this.cachedThreats = rawThreats;
    }

    const boss = sim.enemies.getBoss();
    const bossHud: BossHudState =
      boss && boss.alive
        ? {
            active: true,
            name: 'KAZE-ZERO',
            subtitle: boss.bossPhase2 ? 'OVERDRIVE SERAPH' : 'CRIMSON SERAPH',
            hp: Math.max(0, Math.round(boss.hp)),
            maxHp: boss.maxHp,
            phase2: boss.bossPhase2,
            bossPhase: enc.getBossPhase(),
            attackCallout: boss.bossAttackCallout,
            vulnerable: boss.state === 'recover',
          }
        : {
            active: false,
            name: 'KAZE-ZERO',
            subtitle: 'CRIMSON SERAPH',
            hp: 0,
            maxHp: BALANCE.archetypes.boss.baseHp,
            phase2: false,
            bossPhase: enc.getBossPhase(),
            attackCallout: '',
            vulnerable: false,
          };

    const tutStatus = sim.tutorial.buildStatus();
    const objective = tutStatus.active
      ? tutStatus.title
      : bossHud.active
        ? 'DEFEAT KAZE-ZERO'
        : `CLEAR WAVE ${enc.waveIndex + 1}`;

    return {
      phase: enc.getGamePhase(),
      encounterState: enc.state,
      outcome: enc.outcome,
      hp: Math.round(p.hp),
      maxHp: p.maxHp,
      ammo: p.ammo,
      maxAmmo: p.maxAmmo,
      reloading: p.reloading,
      reloadProgress: p.reloading
        ? Math.min(1, Math.max(0, 1 - p.reloadTimer / BALANCE.weapon.reloadDuration))
        : 0,
      speed: Math.round(vecLength(p.velocity)),
      peakSpeed: Math.round(sim.score.peakSpeed),
      movementMode: p.mode,
      score: Math.round(sim.score.score),
      bestScore: Math.max(Math.round(meta.bestScore), Math.round(sim.score.score)),
      wave: enc.waveIndex + 1,
      maxWaves: BALANCE.waves.length,
      waveDifficultyLabel: enc.getCurrentWaveSpec().difficultyLabel,
      enemiesRemaining: sim.tutorial.active
        ? aliveEnemies
        : aliveEnemies + enc.getPendingSpawnCount(),
      kills: sim.score.kills,
      shotsFired: sim.score.shotsFired,
      shotsHit: sim.score.shotsHit,
      damageDealt: Math.round(sim.score.damageDealt),
      highestStyleMultiplier: Number(sim.score.highestStyleMultiplier.toFixed(1)),
      styleMultiplier: styleSpec.scoreMult,
      styleLabel: styleSpec.label,
      styleChain: sim.style.state.chain,
      bluePortalActive: sim.portals.blue.active,
      orangePortalActive: sim.portals.orange.active,
      portalInvalidFlash: Number(this.portalInvalidFlash.toFixed(2)),
      portalRejectReason: this.portalRejectReason,
      grappleInRange: sim.grappleInRange,
      swinging: p.swinging,
      ropeThreaded: p.ropeThreaded,
      hitMarkerTimer: Number(this.hitMarkerTimer.toFixed(2)),
      hitCrit: this.hitCrit,
      damageFlash: Number(this.damageFlash.toFixed(2)),
      waveBanner: enc.waveBanner,
      objective,
      pointerLocked: meta.pointerLocked,
      gamepadConnected: meta.gamepadConnected,
      muted: meta.muted,
      elapsedTime: Math.round(sim.score.elapsedTime),
      styleFeed: this.cachedStyleFeed,
      tutorial: tutStatus,
      boss: bossHud,
      cinematic: { ...enc.cinematic },
      perf: { ...meta.perf },
      threatIndicators: this.cachedThreats,
      abilityTip:
        this.activeTip && !sim.tutorial.active && !enc.isCinematicState()
          ? {
              id: this.activeTip.id,
              abilityKey: this.activeTip.abilityKey,
              keyBadge: this.activeTip.keyBadge,
              title: this.activeTip.title,
              body: this.activeTip.body,
              accent: this.activeTip.accent,
              progress: Number(this.activeTip.progress.toFixed(2)),
            }
          : null,
      playerX: Math.round(p.position.x * 10) / 10,
      playerZ: Math.round(p.position.z * 10) / 10,
      playerYaw: Math.round(p.yaw * 100) / 100,
      sectorId: sector.id,
      subZoneId: subZone.id,
      currentZoneName: subZone.name,
      minimapBlips: this.cachedBlips,
      mapOpen: enc.mapOpen,
    };
  }

  private hasMeaningfulChange(a: HudSnapshot, b: HudSnapshot): boolean {
    return (
      a.phase !== b.phase ||
      a.encounterState !== b.encounterState ||
      a.hp !== b.hp ||
      a.ammo !== b.ammo ||
      a.reloading !== b.reloading ||
      Math.abs(a.reloadProgress - b.reloadProgress) > 0.04 ||
      a.speed !== b.speed ||
      a.movementMode !== b.movementMode ||
      a.score !== b.score ||
      a.wave !== b.wave ||
      a.enemiesRemaining !== b.enemiesRemaining ||
      a.styleMultiplier !== b.styleMultiplier ||
      a.styleChain !== b.styleChain ||
      a.bluePortalActive !== b.bluePortalActive ||
      a.orangePortalActive !== b.orangePortalActive ||
      a.portalInvalidFlash !== b.portalInvalidFlash ||
      a.portalRejectReason !== b.portalRejectReason ||
      a.grappleInRange !== b.grappleInRange ||
      a.swinging !== b.swinging ||
      a.ropeThreaded !== b.ropeThreaded ||
      a.hitMarkerTimer !== b.hitMarkerTimer ||
      a.hitCrit !== b.hitCrit ||
      a.damageFlash !== b.damageFlash ||
      a.waveBanner !== b.waveBanner ||
      a.pointerLocked !== b.pointerLocked ||
      a.gamepadConnected !== b.gamepadConnected ||
      a.muted !== b.muted ||
      a.mapOpen !== b.mapOpen ||
      a.sectorId !== b.sectorId ||
      a.subZoneId !== b.subZoneId ||
      a.styleFeed !== b.styleFeed ||
      a.minimapBlips !== b.minimapBlips ||
      a.threatIndicators !== b.threatIndicators ||
      (a.abilityTip?.id ?? 0) !== (b.abilityTip?.id ?? 0) ||
      Math.abs((a.abilityTip?.progress ?? 0) - (b.abilityTip?.progress ?? 0)) > 0.05 ||
      a.playerX !== b.playerX ||
      a.playerZ !== b.playerZ ||
      a.playerYaw !== b.playerYaw ||
      a.boss.hp !== b.boss.hp ||
      a.boss.active !== b.boss.active ||
      a.boss.phase2 !== b.boss.phase2 ||
      a.boss.vulnerable !== b.boss.vulnerable ||
      a.boss.attackCallout !== b.boss.attackCallout ||
      a.cinematic.active !== b.cinematic.active ||
      Math.abs(a.cinematic.progress - b.cinematic.progress) > 0.02 ||
      a.tutorial.active !== b.tutorial.active ||
      a.tutorial.stageIndex !== b.tutorial.stageIndex ||
      a.tutorial.progressText !== b.tutorial.progressText ||
      a.perf.fps !== b.perf.fps ||
      a.perf.frameTimeMs !== b.perf.frameTimeMs ||
      a.perf.simStepMs !== b.perf.simStepMs ||
      a.perf.drawCalls !== b.perf.drawCalls ||
      a.perf.triangles !== b.perf.triangles ||
      a.perf.activeParticles !== b.perf.activeParticles
    );
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
  }
}
