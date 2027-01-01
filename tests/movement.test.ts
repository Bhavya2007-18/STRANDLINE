import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOVE, ROPE } from '../src/sim/config';
import { dist } from '../src/sim/math';
import { chestOf } from '../src/sim/movement';
import { flat, place, solo } from './helpers';

const OPEN = { x: 0, y: 0, z: 36 }; // clear floor on Loomworks, facing -Z

test('running reaches full speed and stops cleanly', () => {
  const { me, run } = solo(); place(me, { x: -30, y: 0, z: 45 }); run(0.55, { mz: 1 }); assert.ok(Math.abs(flat(me) - MOVE.run) < 0.3); assert.ok(me.vel.z < 0); run(0.6); assert.ok(flat(me) < 0.2);
});
test('jump and double jump reach their heights, and there is no third jump', () => {
  const { me, run } = solo(); place(me, OPEN); run(0.2); let top = 0; const watch = (i: Parameters<typeof run>[1], s: number): void => { for (let t = 0; t < s; t += 0.05) { run(0.05, i); top = Math.max(top, me.pos.y); } };
  run(0.05, { jump: true }); watch({}, 0.35); assert.ok(top > 1.9 && top < 2.4, `single ${top}`);
  run(0.05, { jump: true }); watch({}, 0.5); assert.ok(top > 3.6 && top < 4.6, `double ${top}`); const v = me.vel.y; run(0.05, { jump: true }); assert.ok(me.vel.y < v);
});
test('a slide is faster than a run and lowers the body', () => {
  const { me, run } = solo(); place(me, { x: -30, y: 0, z: 46 }); run(0.7, { mz: 1 }); const before = flat(me); run(0.1, { mz: 1, slide: true }); assert.equal(me.mode, 'slide'); assert.ok(flat(me) > before + 3); run(1.4, { mz: 1, slide: true }); assert.notEqual(me.mode, 'slide');
});
test('stairs are walked, not jumped', () => {
  const { me, run } = solo(); place(me, { x: 0, y: 0, z: 14 }); run(0.8, { mz: 1 }); assert.ok(Math.abs(me.pos.y - 2) < 0.05, `height ${me.pos.y}`);
});
test('wall-run holds height, then a wall-kick leaps away', () => {
  const { me, run } = solo(); place(me, { x: -45.5, y: 3, z: 44 }, { x: -2, y: 2, z: -12 }); run(0.7, { mz: 1 }); assert.equal(me.mode, 'wall'); assert.ok(me.pos.y > 2.6); assert.ok(flat(me) > 13 && flat(me) < MOVE.wallSpeed + 1, `speed ${flat(me)}`);
  run(0.05, { mz: 1, jump: true }); assert.ok(me.vel.x > 7 && me.vel.y > 7);
});
test('a swing stays on its thread, gains no free energy, and launches on jump', () => {
  const { m, me, run } = solo(); place(me, { x: 0, y: 8, z: 38 }, { x: 0, y: 0, z: -8 }); const ev = run(0.05, { swing: true, pitch: 0.75 }); assert.ok(ev.some((e) => e.t === 'attach')); assert.ok(me.rope);
  const energy = (): number => 0.5 * (me.vel.x ** 2 + me.vel.y ** 2 + me.vel.z ** 2) + MOVE.gravity * me.pos.y, e0 = energy();
  for (let i = 0; i < 20 && me.rope; i++) { run(0.05, { swing: true }); if (me.rope) { assert.ok(dist(chestOf(me), me.rope.anchor) < me.rope.len + 0.9); assert.ok(energy() < e0 * 1.06, 'energy from nowhere'); } }
  place(me, { x: 0, y: 8, z: 38 }, { x: 0, y: 0, z: -8 }); run(0.02); run(0.2, { swing: true, pitch: 0.75, mz: 1 }); assert.ok(me.rope); run(0.05, { swing: true, jump: true }); assert.equal(me.rope, null); assert.ok(me.vel.y >= ROPE.hopUp - 2); assert.ok(m.time > 0);
});
test('nothing is fast enough to pass through a wall', () => {
  const { me, run } = solo(); for (const [vx, vz] of [[60, 0], [-60, 0], [0, 60], [42, 42], [-42, 42]]) { place(me, { x: 30, y: 9, z: 20 }, { x: vx, y: 0, z: vz }); run(1.2); assert.ok(Math.abs(me.pos.x) < 46 && Math.abs(me.pos.z) < 62 && me.pos.y > -0.1); }
});
test('movement powerups change movement', () => {
  const { me, run } = solo(); const go = (): number => { place(me, { x: -30, y: 0, z: 46 }); run(0.7, { mz: 1 }); return flat(me); }; const plain = go(); me.powers.rush = 9; assert.ok(Math.abs(go() / plain - 1.35) < 0.04); me.powers.rush = 0;
  place(me, { x: 0, y: 12, z: 36 }); me.powers.feather = 9; me.airJumps = 0; run(1, { jump: true }); assert.ok(me.vel.y > -3, 'glides'); me.powers.feather = 0;
  place(me, OPEN); me.powers.spring = 9; run(0.1); run(0.05, { jump: true }); let jumps = 0; for (let i = 0; i < 6; i++) { run(0.05); jumps += run(0.05, { jump: true }).filter((e) => e.t === 'jump' && e.kind === 'double').length; } assert.equal(jumps, 3);
});
test('fighters do not stand inside one another', () => {
  const { m, me, run } = solo(); place(me, OPEN); place(m.actors[1], { ...OPEN, x: 0.05 }); const other = m.actors[1]; m.brains.fill(null); for (let i = 0; i < 90; i++) m.step(new Map([[0, { mx: 0, mz: 0, yaw: 0, pitch: 0, jump: false, slide: false, swing: false, fire: false, reload: false, eyeletA: false, eyeletB: false, weapon: 0 }], [1, { mx: 0, mz: 0, yaw: 0, pitch: 0, jump: false, slide: false, swing: false, fire: false, reload: false, eyeletA: false, eyeletB: false, weapon: 0 }]])); run(0);
  assert.ok(Math.hypot(me.pos.x - other.pos.x, me.pos.z - other.pos.z) > 0.7);
});
