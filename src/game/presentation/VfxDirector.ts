import type { EventBus } from '../core/EventBus';
import type { VfxSystem } from '../vfxSystem';

/**
 * Presentation VFX Director (fixes D22):
 * Subscribes exclusively to EventBus presentation events and spawns pooled particles,
 * shockwaves, lightning arcs, smoke, and impact lights cleanly decoupled from simulation logic.
 */
export class VfxDirector {
  private readonly vfx: VfxSystem;
  private unsubs: Array<() => void> = [];

  constructor(vfx: VfxSystem, events: EventBus) {
    this.vfx = vfx;

    this.unsubs.push(
      events.subscribePresentation('player.wall_kicked', (ev) => {
        this.vfx.spawnParticles(ev.position, 8, 0xf97316, 6);
      }),
      events.subscribePresentation('player.mode_changed', (ev) => {
        if (ev.to === 'SLIDE' && ev.speed > 8) {
          // Subtle dust cue handled via camera/audio; particles spawned on impact/jump
        }
      }),
      events.subscribePresentation('player.landed', (ev) => {
        if (ev.impactSpeed > 4.5) {
          this.vfx.spawnParticles(ev.position, 6, 0xd6cfc0, 4, 0.5, 0.7);
        }
      }),
      events.subscribePresentation('traversal.jump_pad', (ev) => {
        const pos = { x: ev.position.x, y: ev.position.y + 0.3, z: ev.position.z };
        this.vfx.spawnParticles(pos, 16, 0x0ea5e9, 9);
        this.vfx.spawnShockwave(pos, 0x38bdf8, 4.2, 0.34, true);
      }),
      events.subscribePresentation('grapple.attached', (ev) => {
        this.vfx.spawnParticles(ev.anchorPos, 10, 0x38bdf8, 6);
      }),
      events.subscribePresentation('portal.placed', (ev) => {
        if (!ev.byPlayer) return;
        const hex = ev.color === 'blue' ? 0x0ea5e9 : 0xf97316;
        this.vfx.spawnParticles(ev.position, 18, hex, 8);
        this.vfx.spawnFlashLight(ev.position, hex, 5.5, 0.14);
      }),
      events.subscribePresentation('portal.traversed', (ev) => {
        const hex = ev.exitColor === 'blue' ? 0x0ea5e9 : 0xf97316;
        if (ev.entityKind === 'player') {
          this.vfx.spawnParticles(ev.exitPos, 22, hex, 11);
          this.vfx.spawnShockwave(ev.exitPos, hex, 4.5, 0.3);
          this.vfx.spawnFlashLight(ev.exitPos, hex, 6, 0.14);
        } else {
          this.vfx.spawnParticles(ev.exitPos, 10, hex, 7);
        }
      }),
      events.subscribePresentation('projectile.impact', (ev) => {
        if (ev.surface === 'solid') {
          this.vfx.spawnParticles(ev.position, 5, ev.fromPlayer ? 0x38bdf8 : 0xf43f5e, 6);
        }
      }),
      events.subscribePresentation('enemy.spawned', (ev) => {
        if (ev.archetype === 'boss') {
          this.vfx.spawnParticles(ev.position, 40, 0xff2e55, 16);
          this.vfx.spawnShockwave(ev.position, 0xff2e55, 11, 0.65);
          this.vfx.spawnFlashLight(ev.position, 0xff2e55, 4.2, 0.22);
        } else {
          this.vfx.spawnParticles(ev.position, 10, 0xf97316, 6);
        }
      }),
      events.subscribePresentation('enemy.deflected', (ev) => {
        this.vfx.spawnParticles(ev.hitPosition, 10, 0x38bdf8, 8);
      }),
      events.subscribePresentation('enemy.damaged', (ev) => {
        if (ev.hitVolume === 'shield') return;
        const crit = ev.weakpointCrit || ev.styleBoosted;
        this.vfx.spawnParticles(
          ev.hitPosition,
          crit ? 14 : 7,
          ev.weakpointCrit ? 0xfde047 : 0xf97316,
          crit ? 11 : 7,
        );
        this.vfx.spawnFlashLight(
          ev.hitPosition,
          ev.weakpointCrit ? 0xfde047 : 0x38bdf8,
          crit ? 3.0 : 1.8,
          0.1,
        );
        if (ev.weakpointCrit) {
          this.vfx.spawnLightningArc(
            ev.hitPosition,
            { x: ev.hitPosition.x, y: ev.hitPosition.y + 1.2, z: ev.hitPosition.z },
            0x38bdf8,
            0.7,
            0.12,
          );
        }
      }),
      events.subscribePresentation('enemy.killed', (ev) => {
        const isBoss = ev.archetype === 'boss';
        const burst = {
          x: ev.position.x,
          y: ev.position.y + (isBoss ? 2.6 : 0.4),
          z: ev.position.z,
        };
        this.vfx.spawnParticles(
          burst,
          isBoss ? 56 : 24,
          isBoss ? 0xff2e55 : 0xf97316,
          isBoss ? 20 : 13,
        );
        this.vfx.spawnSmoke(burst, isBoss ? 14 : 6);
        this.vfx.spawnShockwave(
          burst,
          isBoss ? 0xff2e55 : 0xf97316,
          isBoss ? 14 : 4.5,
          isBoss ? 0.7 : 0.32,
        );
        this.vfx.spawnFlashLight(burst, 0xf97316, isBoss ? 5.0 : 2.8, 0.18);
      }),
      events.subscribePresentation('enemy.telegraph_started', (ev) => {
        if (ev.archetype === 'boss' && ev.attack === 'skybeam') {
          this.vfx.spawnShockwave(ev.targetPos, 0xff2e55, 6.5, 0.9, true);
        }
      }),
      events.subscribePresentation('enemy.attack_executed', (ev) => {
        if (ev.archetype !== 'boss') return;
        if (ev.attack === 'flashstep') {
          const center = { x: ev.origin.x, y: ev.origin.y + 2.2, z: ev.origin.z };
          this.vfx.spawnShockwave(center, 0xfbbf24, 6.5, 0.4);
          this.vfx.spawnParticles(center, 22, 0xfbbf24, 10);
        } else if (ev.attack === 'skybeam') {
          const t = ev.targetPos;
          this.vfx.spawnShockwave(t, 0xff2e55, 9.5, 0.52, true);
          this.vfx.spawnParticles(t, 34, 0xff2e55, 16);
          for (let k = 0; k < 4; k++) {
            this.vfx.spawnLightningArc(
              { x: t.x, y: t.y + 42, z: t.z },
              { x: t.x + (k - 1.5) * 1.4, y: t.y, z: t.z + ((k % 2) - 0.5) * 1.4 },
              0xff2e55,
              2.2,
            );
          }
        }
      }),
      events.subscribePresentation('boss.phase_changed', (ev) => {
        const burst = { x: ev.position.x, y: ev.position.y + 2.6, z: ev.position.z };
        this.vfx.spawnParticles(burst, 44, 0xfbbf24, 18);
        this.vfx.spawnShockwave(burst, 0xff2e55, 14, 0.65);
        this.vfx.spawnFlashLight(burst, 0xff2e55, 4.8, 0.25);
      }),
    );
  }

  public dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
  }
}
