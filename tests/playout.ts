import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MODES } from '../src/sim/config';
import { getMap, MAP_IDS } from '../src/sim/maps/index';
import { Match } from '../src/sim/match';
import type { ModeId } from '../src/sim/types';

/** Plays a whole ten-bot match on every map and checks that it was a real game. */
export function playsOut(mode: ModeId): void {
  for (const id of MAP_IDS) test(`${id}, ${mode}: a full match finishes and everyone takes part`, () => {
    const m = new Match({ map: getMap(id), mode, difficulty: 'standard', seed: 77, spectate: true }), still = new Array(10).fill(0); let worst = 0, falls = 0;
    while (m.phase !== 'over') {
      m.step(new Map()); assert.ok(m.time < MODES[mode].seconds + 120, 'never ended');
      falls += m.events.filter((e) => e.t === 'down' && e.cause === 'fall').length;
      for (const a of m.actors) { assert.ok(Number.isFinite(a.pos.x + a.pos.y + a.pos.z + a.vel.x + a.vel.y + a.vel.z), 'lost a fighter'); still[a.id] = a.alive && m.phase === 'live' && Math.hypot(a.vel.x, a.vel.z) < 0.5 ? still[a.id] + 1 : 0; worst = Math.max(worst, still[a.id]); }
    }
    assert.ok(worst < 60 * 8, `a bot stood still for ${(worst / 60).toFixed(1)} s`); const downs = m.actors.reduce((n, a) => n + a.downs, 0); assert.ok(downs > 20, `only ${downs} knockouts`);
    assert.ok(falls < 10, `bots fell off the map ${falls} times`);
    for (const a of m.actors) assert.ok(a.damage > 0, `${a.name} never landed a hit`); assert.ok(Math.min(...m.score) > MODES[mode].target * 0.15, `one-sided: ${m.score}`);
  });
}
