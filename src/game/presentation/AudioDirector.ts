import type { SoundEngine } from '../audio';
import { BALANCE } from '../core/balance';
import type { EventBus } from '../core/EventBus';

interface ActiveVoiceRecord {
  readonly key: string;
  readonly startedAtMs: number;
  readonly expiresAtMs: number;
}

/**
 * Presentation Audio Director (fixes D22 & D25):
 * - Subscribes exclusively to EventBus presentation events (never drives gameplay)
 * - Enforces global voice cap (32), per-sound cap (4), and 30ms minimum retrigger floor
 * - Drives adaptive soundtrack intensity strictly from authoritative EncounterState & Boss Phase events
 */
export class AudioDirector {
  private readonly sound: SoundEngine;
  private readonly activeVoices: ActiveVoiceRecord[] = [];
  private readonly lastPlayedAt = new Map<string, number>();
  private unsubs: Array<() => void> = [];

  constructor(sound: SoundEngine, events: EventBus) {
    this.sound = sound;

    this.unsubs.push(
      events.subscribePresentation('player.footstep', (ev) => {
        this.playBudgeted('footstep', 90, () => this.sound.playFootstep(ev.sprinting));
      }),
      events.subscribePresentation('player.landed', (ev) => {
        this.playBudgeted('land', 160, () => this.sound.playLand(ev.impactSpeed));
      }),
      events.subscribePresentation('player.jumped', () => {
        this.playBudgeted('jump', 140, () => this.sound.playJump(false));
      }),
      events.subscribePresentation('player.wall_kicked', () => {
        this.playBudgeted('wallkick', 140, () => this.sound.playJump(true));
      }),
      events.subscribePresentation('player.mode_changed', (ev) => {
        if (ev.to === 'SLIDE') {
          this.playBudgeted('slide', 200, () => this.sound.playSlide());
        }
      }),
      events.subscribePresentation('traversal.jump_pad', () => {
        this.playBudgeted('jumppad', 240, () => this.sound.playJumpPad());
      }),
      events.subscribePresentation('traversal.traffic_bump', () => {
        this.playBudgeted('traffic_bump', 220, () => this.sound.playPlayerHurt());
      }),
      events.subscribePresentation('grapple.attached', () => {
        this.playBudgeted('grapple', 160, () => this.sound.playWebThwip());
      }),
      events.subscribePresentation('portal.bolt_fired', (ev) => {
        this.playBudgeted(`portal_${ev.color}`, 220, () => this.sound.playPortalFire(ev.color));
      }),
      events.subscribePresentation('portal.rejected', () => {
        this.playBudgeted('portal_invalid', 140, () => this.sound.playPortalInvalid());
      }),
      events.subscribePresentation('portal.traversed', (ev) => {
        if (ev.entityKind === 'player') {
          this.playBudgeted('portal_warp', 260, () => this.sound.playPortalWarp());
        }
      }),
      events.subscribePresentation('weapon.fired', (ev) => {
        this.playBudgeted('carbine', 110, () =>
          this.sound.playCarbineShot(ev.styleContext.scoreMult > 1.2),
        );
      }),
      events.subscribePresentation('weapon.reload_started', () => {
        this.playBudgeted('reload_start', 180, () => this.sound.playReload('start'));
      }),
      events.subscribePresentation('weapon.reload_finished', () => {
        this.playBudgeted('reload_finish', 180, () => this.sound.playReload('finish'));
      }),
      events.subscribePresentation('enemy.deflected', () => {
        this.playBudgeted('deflect', 100, () => this.sound.playShieldDeflect());
      }),
      events.subscribePresentation('enemy.damaged', (ev) => {
        if (ev.hitVolume !== 'shield') {
          this.playBudgeted('hitmarker', 70, () =>
            this.sound.playHitMarker(ev.weakpointCrit || ev.styleBoosted),
          );
        }
      }),
      events.subscribePresentation('enemy.killed', () => {
        this.playBudgeted('enemy_kill', 260, () => this.sound.playEnemyKill());
      }),
      events.subscribePresentation('enemy.telegraph_started', () => {
        this.playBudgeted('telegraph', 260, () => this.sound.playTelegraph());
      }),
      events.subscribePresentation('enemy.attack_executed', (ev) => {
        if (ev.archetype === 'boss') {
          if (ev.attack === 'slash' || ev.attack === 'barrage') {
            this.playBudgeted('boss_slash', 280, () => this.sound.playAnimeSlash());
          } else if (ev.attack === 'flashstep') {
            this.playBudgeted('boss_flash', 200, () => this.sound.playAnimeFlashStep());
          } else if (ev.attack === 'skybeam') {
            this.playBudgeted('boss_skybeam', 540, () => this.sound.playSkyBeam());
          }
        } else {
          this.playBudgeted(`enemy_fire_${ev.archetype}`, 160, () =>
            this.sound.playEnemyFire(ev.archetype),
          );
        }
      }),
      events.subscribePresentation('player.damaged', () => {
        this.playBudgeted('player_hurt', 210, () => this.sound.playPlayerHurt());
      }),
      events.subscribePresentation('player.died', () => {
        this.playBudgeted('defeat', 500, () => this.sound.playDefeat());
      }),
      events.subscribePresentation('wave.completed', (ev) => {
        if (ev.isFinal) {
          this.playBudgeted('victory', 700, () => this.sound.playVictoryFanfare());
        } else {
          this.playBudgeted('wave_clear', 400, () => this.sound.playWaveClear());
        }
      }),
      events.subscribePresentation('boss.phase_changed', () => {
        this.playBudgeted('boss_overdrive', 600, () => this.sound.playBossOverdrive());
        this.sound.setMusicIntensity('boss2');
      }),
      events.subscribePresentation('tutorial.stage_advanced', () => {
        this.playBudgeted('tut_stage', 250, () => this.sound.playTutorialComplete());
      }),
      events.subscribePresentation('encounter.state_changed', (ev) => {
        if (ev.to === 'Title' || ev.to === 'Training') {
          this.sound.setMusicIntensity('title');
        } else if (ev.to === 'WaveIntro' || ev.to === 'Combat' || ev.to === 'WaveClear') {
          this.sound.setMusicIntensity('combat');
        } else if (ev.to === 'BossIntro' || ev.to === 'BossPhaseOne') {
          this.sound.setMusicIntensity('boss1');
          if (ev.to === 'BossIntro') {
            this.playBudgeted('boss_intro', 600, () => this.sound.playBossOverdrive());
          }
        } else if (ev.to === 'BossTransition' || ev.to === 'BossPhaseTwo') {
          this.sound.setMusicIntensity('boss2');
        } else if (ev.to === 'Victory' || ev.to === 'Defeat') {
          this.sound.setMusicIntensity('silent');
        }
      }),
    );
  }

  public getActiveVoiceCount(nowMs = Date.now()): number {
    this.pruneExpired(nowMs);
    return this.activeVoices.length;
  }

  private pruneExpired(nowMs: number): void {
    for (let i = this.activeVoices.length - 1; i >= 0; i--) {
      if (this.activeVoices[i].expiresAtMs <= nowMs) {
        this.activeVoices.splice(i, 1);
      }
    }
  }

  /**
   * Enforces voice caps (32 global, 4 per sound) and 30ms retrigger floor before triggering audio.
   */
  public playBudgeted(key: string, durationMs: number, playFn: () => void, nowMs = Date.now()): boolean {
    this.pruneExpired(nowMs);

    const prevTime = this.lastPlayedAt.get(key) ?? -Infinity;
    if (nowMs - prevTime < BALANCE.audio.minRetriggerMs) {
      return false;
    }

    let perKeyCount = 0;
    let oldestKeyIdx = -1;
    for (let i = 0; i < this.activeVoices.length; i++) {
      if (this.activeVoices[i].key === key) {
        perKeyCount++;
        if (oldestKeyIdx === -1) oldestKeyIdx = i;
      }
    }
    if (perKeyCount >= BALANCE.audio.maxPerSound && oldestKeyIdx !== -1) {
      this.activeVoices.splice(oldestKeyIdx, 1);
    }

    if (this.activeVoices.length >= BALANCE.audio.maxGlobalVoices) {
      this.activeVoices.shift(); // oldest-voice stealing
    }

    this.activeVoices.push({
      key,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + durationMs,
    });
    this.lastPlayedAt.set(key, nowMs);
    playFn();
    return true;
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.activeVoices.length = 0;
    this.lastPlayedAt.clear();
  }
}
