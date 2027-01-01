import { DT } from '../src/sim/config';
import { getMap } from '../src/sim/maps/index';
import { Match, type MatchOptions } from '../src/sim/match';
import type { Actor, Intent, SimEvent, V3 } from '../src/sim/types';

export const idle = (p: Partial<Intent> = {}): Intent => ({ mx: 0, mz: 0, yaw: 0, pitch: 0, jump: false, slide: false, swing: false, fire: false, reload: false, eyeletA: false, eyeletB: false, weapon: 0, ...p });

/** A live match with the bots switched off, so one fighter can be tested alone. */
export function solo(o: Partial<MatchOptions> = {}): { m: Match; me: Actor; run: (secs: number, i?: Partial<Intent> | ((t: number) => Partial<Intent>)) => SimEvent[] } {
  const m = new Match({ map: getMap('loomworks'), mode: 'skirmish', difficulty: 'standard', seed: 1, ...o });
  m.brains.fill(null); m.phase = 'live'; m.patchUntil = 1e9;
  for (const a of m.actors) a.safeUntil = 0;
  m.actors.slice(1).forEach((a, i) => place(a, { x: -20 + i * 5, y: 30, z: a.team ? -58 : 58 })); // out of the way
  const run = (secs: number, i: Partial<Intent> | ((t: number) => Partial<Intent>) = {}): SimEvent[] => {
    const all: SimEvent[] = [];
    for (let t = 0; t < secs - 1e-9; t += DT) { m.step(new Map([[0, idle(typeof i === 'function' ? i(t) : i)]])); all.push(...m.events); }
    return all;
  };
  return { m, me: m.actors[0], run };
}
export function place(a: Actor, p: V3, v: V3 = { x: 0, y: 0, z: 0 }): void { a.pos = { ...p }; a.prev = { ...p }; a.vel = { ...v }; a.rope = null; a.wallN = null; a.mode = 'air'; a.grounded = false; }
export const flat = (a: Actor): number => Math.hypot(a.vel.x, a.vel.z);
