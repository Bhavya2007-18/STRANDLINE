import { StrandlineEngine, checkWebGl2Support, type EngineCallbacks } from '../engine';
import type { GameSettings, SaveData } from '../types';

export interface StrandlineTestHooks {
  getEncounterState: () => string;
  getEventHash: () => string;
  getEventCount: () => number;
  warpToWave: (waveIndex: number) => void;
  setBossHp: (hp: number) => void;
  killAllEnemies: () => void;
  skipTutorial: () => void;
  skipCinematic: () => void;
}

declare global {
  interface Window {
    __STRANDLINE_TEST__?: StrandlineTestHooks;
  }
}

/**
 * Browser Platform Application Lifecycle Owner (§17.1).
 * Owns WebGL2 probe, StrandlineEngine mounting, modal input-context synchronization,
 * fullscreen API, URL query hooks (`?autostart=1`, `?tutorial=1`, `?testhooks=1`), and ordered teardown.
 */
export class GameApplication {
  public readonly engine: StrandlineEngine;
  private testHooksInstalled = false;

  private constructor(engine: StrandlineEngine) {
    this.engine = engine;
  }

  public static mount(
    container: HTMLElement,
    callbacks: EngineCallbacks,
  ): { app: GameApplication | null; error: string | null } {
    const check = checkWebGl2Support();
    if (!check.supported) {
      return {
        app: null,
        error: check.reason ?? 'WebGL2 is required to run STRANDLINE.',
      };
    }

    try {
      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const enableTestHooks = params?.get('testhooks') === '1';
      const seedParam = params?.get('seed');
      const parsedSeed = seedParam ? parseInt(seedParam, 10) : undefined;

      const engine = new StrandlineEngine(
        container,
        callbacks,
        check.isSoftwareGl,
        Number.isFinite(parsedSeed) ? parsedSeed : undefined,
        enableTestHooks,
      );
      const app = new GameApplication(engine);

      if (enableTestHooks && typeof window !== 'undefined') {
        app.installTestHooks();
      }

      if (params?.get('tutorial') === '1') {
        engine.startNewGame(false, true);
      } else if (params?.get('autostart') === '1') {
        engine.startNewGame(false, false);
      }

      return { app, error: null };
    } catch (err) {
      return {
        app: null,
        error: err instanceof Error ? err.message : 'Failed to initialize 3D WebGL2 renderer.',
      };
    }
  }

  private installTestHooks(): void {
    this.testHooksInstalled = true;
    window.__STRANDLINE_TEST__ = {
      getEncounterState: () => this.engine.sim.encounter.state,
      getEventHash: () => this.engine.sim.events.computeRecordedHash(),
      getEventCount: () => this.engine.sim.events.getRecordedLog().length,
      warpToWave: (waveIndex: number) => {
        const sim = this.engine.sim;
        sim.tutorial.skip();
        sim.enemies.reset();
        sim.encounter.paused = false;
        sim.encounter.mapOpen = false;
        sim.encounter.fsm.forceReset('WaveClear');
        sim.encounter.beginWave(waveIndex, sim.tick, sim.player);
        sim.events.flushSim();
      },
      setBossHp: (hp: number) => {
        const boss = this.engine.sim.enemies.getBoss();
        if (boss) boss.hp = Math.max(1, hp);
      },
      killAllEnemies: () => {
        const sim = this.engine.sim;
        for (const en of sim.enemies.enemies) {
          if (!en.alive) continue;
          sim.damage.enqueue({
            sourceKind: 'player',
            sourceId: 0,
            targetKind: 'enemy',
            targetId: en.id,
            baseDamage: 9999,
            damageType: 'kinetic',
            hitPosition: { ...en.pos },
            hitVolume: 'body',
            shotContext: null,
            portalPassed: false,
            projectileId: null,
          });
        }
      },
      skipTutorial: () => this.engine.skipTutorial(),
      skipCinematic: () => this.engine.skipCinematic(),
    };
  }

  public setUiModalOpen(open: boolean): void {
    this.engine.setUiModalOpen(open);
  }

  public startNewGame(requestLock: boolean, withTutorial: boolean): void {
    this.engine.startNewGame(requestLock, withTutorial);
  }

  public skipTutorial(): void {
    this.engine.skipTutorial();
  }

  public skipCinematic(): void {
    this.engine.skipCinematic();
  }

  public toggleMapOverlay(): void {
    this.engine.toggleMapOverlay();
  }

  public pauseGame(): void {
    this.engine.pauseGame();
  }

  public resumeGame(): void {
    this.engine.resumeGame();
  }

  public returnToTitle(): void {
    this.engine.returnToTitle();
  }

  public toggleMute(): boolean {
    return this.engine.toggleMute();
  }

  public applySettings(partial: Partial<GameSettings>, save = true): SaveData {
    return this.engine.applySettings(partial, save);
  }

  public static toggleFullscreen(): void {
    try {
      if (!document.fullscreenElement) {
        const res = document.documentElement.requestFullscreen?.();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } else {
        const res = document.exitFullscreen?.();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {
      // Ignore fullscreen denial cleanly
    }
  }

  public dispose(): void {
    if (this.testHooksInstalled && typeof window !== 'undefined') {
      delete window.__STRANDLINE_TEST__;
      this.testHooksInstalled = false;
    }
    this.engine.dispose();
  }
}
