import type { PlayerState, Vec3 } from '../../types';
import { BALANCE } from '../../core/balance';
import type { EventBus } from '../../core/EventBus';
import { getLookDirectionInto } from '../../core/math';
import type { SpatialIndex } from '../world/SpatialIndex';
import type { EnemyManager, SimEnemy } from './EnemyManager';

export interface PerceptionSnapshot {
  readonly hasLos: boolean;
  readonly dist: number;
  readonly playerAimingAtEnemy: boolean;
}

const _playerLook: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * Staggered ~10 Hz AI Perception & Awareness System (fixes D15).
 * Evaluates distance, SpatialIndex LOS, player aim cone, and portal traversal disorientation.
 * Awareness FSM: Unaware -> Alerted (0.4s) -> Engaged -> Searching (4.0s) -> Unaware.
 */
export class PerceptionSystem {
  private readonly spatial: SpatialIndex;
  private readonly enemies: EnemyManager;
  private readonly snapshots = new Map<number, PerceptionSnapshot>();
  private unsubPortal: (() => void) | null = null;

  constructor(spatial: SpatialIndex, enemies: EnemyManager, events: EventBus) {
    this.spatial = spatial;
    this.enemies = enemies;

    // Reward portal traversal: engaged enemies briefly lose lock and search the entry portal!
    this.unsubPortal = events.subscribeSim('portal.traversed', (ev) => {
      if (ev.entityKind !== 'player') return;
      for (let i = 0; i < this.enemies.enemies.length; i++) {
        const en = this.enemies.enemies[i];
        if (!en.alive || en.isTutorialDummy || en.archetype === 'boss') continue;
        if (en.awareness === 'Engaged' || en.awareness === 'Alerted') {
          en.portalBlindTimer = BALANCE.ai.portalReacquireDelay;
          en.awareness = 'Searching';
          en.awarenessTimer = BALANCE.ai.searchDuration;
          en.lastKnownPlayerPos.x = ev.entryPos.x;
          en.lastKnownPlayerPos.y = ev.entryPos.y;
          en.lastKnownPlayerPos.z = ev.entryPos.z;
          en.hasLastKnownPos = true;
          // Break Sniper lock cleanly if player teleports mid-telegraph
          if (en.archetype === 'sniper' && en.state === 'telegraph') {
            en.state = 'patrol';
            en.stateTimer = 0;
          }
        }
      }
    });
  }

  public reset(): void {
    this.snapshots.clear();
  }

  public getSnapshot(enemyId: number): PerceptionSnapshot {
    return (
      this.snapshots.get(enemyId) ?? {
        hasLos: false,
        dist: 999,
        playerAimingAtEnemy: false,
      }
    );
  }

  /** Step 12: Staggered 10 Hz perception updates across living enemies (120 Hz / 12 = 10 Hz). */
  public step(player: Readonly<PlayerState>, dt: number, tick: number): void {
    const playerTorso: Vec3 = {
      x: player.position.x,
      y: player.position.y + 1.15,
      z: player.position.z,
    };
    const playerEye: Vec3 = {
      x: player.position.x,
      y: player.position.y + player.eyeHeight,
      z: player.position.z,
    };
    getLookDirectionInto(player.yaw, player.pitch, _playerLook);

    for (let i = 0; i < this.enemies.enemies.length; i++) {
      const en = this.enemies.enemies[i];
      if (!en.alive || en.isTutorialDummy) continue;

      en.portalBlindTimer = Math.max(0, en.portalBlindTimer - dt);

      // Update awareness timers smoothly every step
      if (en.awareness === 'Alerted') {
        en.awarenessTimer -= dt;
        if (en.awarenessTimer <= 0) {
          en.awareness = 'Engaged';
        }
      } else if (en.awareness === 'Searching') {
        en.awarenessTimer -= dt;
        if (en.awarenessTimer <= 0) {
          en.awareness = 'Unaware';
          en.hasLastKnownPos = false;
        }
      }

      // Deterministic staggered round-robin perception update at ~10 Hz (or always on first tick)
      const needsRefresh =
        !this.snapshots.has(en.id) || (tick + en.id) % 12 === 0 || en.archetype === 'boss';
      if (!needsRefresh) continue;

      this.evaluateEnemy(en, playerEye, playerTorso, _playerLook);
    }
  }

  public evaluateEnemy(
    en: SimEnemy,
    playerEye: Readonly<Vec3>,
    playerTorso: Readonly<Vec3>,
    playerLook: Readonly<Vec3>,
  ): PerceptionSnapshot {
    const prof = BALANCE.archetypes[en.archetype];
    const eyeOrigin: Vec3 = {
      x: en.pos.x,
      y: en.pos.y + (en.archetype === 'sniper' ? 2.65 : en.archetype === 'aegis' ? 2.1 : 0.2),
      z: en.pos.z,
    };

    const dx = playerTorso.x - eyeOrigin.x;
    const dy = playerTorso.y - eyeOrigin.y;
    const dz = playerTorso.z - eyeOrigin.z;
    const dist = Math.hypot(dx, dy, dz) || 1;

    const canSee =
      en.portalBlindTimer <= 0 &&
      dist <= prof.detectRange &&
      this.spatial.hasLineOfSight(eyeOrigin, playerTorso);

    // Check if player is aiming directly at this enemy
    const toEnX = en.pos.x - playerEye.x;
    const toEnY = en.pos.y + prof.bodyCenterY - playerEye.y;
    const toEnZ = en.pos.z - playerEye.z;
    const toEnDist = Math.hypot(toEnX, toEnY, toEnZ) || 1;
    const aimDot =
      (toEnX / toEnDist) * playerLook.x +
      (toEnY / toEnDist) * playerLook.y +
      (toEnZ / toEnDist) * playerLook.z;
    const playerAimingAtEnemy = canSee && aimDot >= BALANCE.ai.viperAimConeCos;

    if (canSee) {
      en.lastKnownPlayerPos.x = playerTorso.x;
      en.lastKnownPlayerPos.y = playerTorso.y;
      en.lastKnownPlayerPos.z = playerTorso.z;
      en.hasLastKnownPos = true;

      if (en.awareness === 'Unaware') {
        en.awareness = 'Alerted';
        en.awarenessTimer = BALANCE.ai.alertDuration;
      } else if (en.awareness === 'Searching') {
        en.awareness = 'Engaged';
      }
    } else if (en.awareness === 'Engaged' || en.awareness === 'Alerted') {
      en.awareness = 'Searching';
      en.awarenessTimer = BALANCE.ai.searchDuration;
    }

    const snap: PerceptionSnapshot = { hasLos: canSee, dist, playerAimingAtEnemy };
    this.snapshots.set(en.id, snap);
    return snap;
  }

  public dispose(): void {
    this.unsubPortal?.();
    this.unsubPortal = null;
    this.snapshots.clear();
  }
}
