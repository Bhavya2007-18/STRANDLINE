/** Plays full 10-bot matches and prints pacing and fairness. Usage: tsx tools/bot-matches.ts [map] [seeds] [difficulty] */
import { DT } from '../src/sim/config';
import { getMap, MAP_IDS } from '../src/sim/maps/index';
import { Match } from '../src/sim/match';
import type { Difficulty, MapId, ModeId } from '../src/sim/types';

const [only, seeds = '2', difficulty = 'standard'] = process.argv.slice(2);
const none = new Map();
for (const id of only ? [only as MapId] : MAP_IDS) for (const mode of ['skirmish', 'patch'] as ModeId[]) for (let seed = 1; seed <= Number(seeds); seed++) {
  const m = new Match({ map: getMap(id), mode, difficulty: difficulty as Difficulty, seed: seed * 101, spectate: true });
  const n = { down: 0, fall: 0, attach: 0, cross: 0, pickup: 0, pad: 0, shot: 0, hurt: 0, threaded: 0 };
  let still = 0, alive = 0, speed = 0, swing = 0;
  const weapons = [0, 0, 0], t0 = performance.now();
  while (m.phase !== 'over' && m.time < 600) {
    m.step(none);
    for (const e of m.events) {
      if (e.t in n) (n as Record<string, number>)[e.t]++;
      if (e.t === 'down') { if (e.cause === 'fall') n.fall++; else weapons[e.cause]++; }
      if (e.t === 'hurt' && e.flair === 'threaded') n.threaded++;
    }
    if (m.phase === 'live') for (const a of m.actors) if (a.alive) { const s = Math.hypot(a.vel.x, a.vel.z); alive++; speed += s; if (s < 0.5) still++; if (a.rope) swing++; }
  }
  const ms = performance.now() - t0;
  console.log(`${id.padEnd(10)} ${mode.padEnd(8)} #${seed} ${m.score.map(Math.floor).join('-').padEnd(8)} ${m.time.toFixed(0)}s kos/min ${((n.down / m.time) * 60).toFixed(1)} falls ${n.fall} avg ${(speed / alive).toFixed(1)}m/s still ${((still / alive) * 100).toFixed(1)}% swinging ${((swing / alive) * 100).toFixed(0)}% ropes ${n.attach} eyelets ${n.cross} pads ${n.pad} pickups ${n.pickup} acc ${((n.hurt / n.shot) * 100).toFixed(0)}% by ${weapons.join('/')} | ${(ms / (m.time / DT)).toFixed(2)}ms/step`);
}
