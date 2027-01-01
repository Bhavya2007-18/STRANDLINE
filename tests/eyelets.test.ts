import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLAIR, WEAPONS } from '../src/sim/config';
import { carryDir, makeFrame } from '../src/sim/eyelets';
import { getMap } from '../src/sim/maps/index';
import { len, v3 } from '../src/sim/math';
import { place, solo } from './helpers';

test('carrying a direction keeps its length and points it out of the far side', () => {
  const faces = [v3(1), v3(-1), v3(0, 0, 1), v3(0, 0, -1), v3(0, 1), v3(0, -1)].map((n) => makeFrame(v3(), n));
  for (const a of faces) for (const b of faces) { const d = v3(-a.n.x * 9 + 1, -a.n.y * 9 + 2, -a.n.z * 9 + 3), o = carryDir(d, a, b); assert.ok(Math.abs(len(o) - len(d)) < 1e-9); assert.ok(Math.abs(o.x * b.n.x + o.y * b.n.y + o.z * b.n.z + (d.x * a.n.x + d.y * a.n.y + d.z * a.n.z)) < 1e-9); }
});
test('walking into an eyelet comes out of its partner with speed kept', () => {
  const { m, me, run } = solo(), { a, b } = m.map.eyelets[0]; place(me, { x: a.pos.x + a.n.x * 2, y: 1, z: a.pos.z }, { x: -a.n.x * 20, y: 0, z: 0 });
  const ev = run(0.13); assert.ok(ev.some((e) => e.t === 'cross')); assert.ok(Math.hypot(me.pos.x - b.pos.x, me.pos.z - b.pos.z) < 5); assert.ok(me.vel.x * b.n.x > 17, `speed ${me.vel.x}`); assert.equal(m.flairOf(me), 'eyelet');
});
test('every built-in eyelet works both ways on every map', () => {
  for (const id of ['loomworks', 'denim', 'isles', 'pincushion', 'cutting'] as const) { const { m, me, run } = solo({ map: getMap(id) }); for (const p of m.map.eyelets) for (const [s, d] of [[p.a, p.b], [p.b, p.a]]) {
    place(me, { x: s.pos.x + s.n.x * 1.6, y: s.pos.y - 0.9, z: s.pos.z + s.n.z * 1.6 }, { x: -s.n.x * 14, y: 0, z: -s.n.z * 14 }); me.eyeletCd = 0; const ev = run(0.16); assert.ok(ev.some((e) => e.t === 'cross'), `${id}: did not enter`); run(0.1);
    assert.ok(Math.hypot(me.pos.x - d.pos.x, me.pos.z - d.pos.z) < 6 && !m.spatial.isPointInsideSolid({ ...me.pos, y: me.pos.y + 0.9 }), `${id}: bad exit`); run(0.3);
  } }
});
test('swinging through keeps the thread: Threaded lasts and hits hardest', () => {
  const { m, me, run } = solo(); place(me, { x: 41, y: 0.5, z: 50 }, { x: 16, y: 0, z: 0 }); me.rope = { anchor: { x: 42, y: 17, z: 50 }, len: 17, blocked: 0, thread: null }; me.mode = 'swing';
  const ev = run(0.4, { swing: true, yaw: -Math.PI / 2 }); const c = ev.find((e) => e.t === 'cross'); assert.ok(c && c.t === 'cross' && c.threaded); let held = 0;
  for (let i = 0; i < 20 && me.rope?.thread; i++) { assert.equal(m.flairOf(me), 'threaded'); run(0.05, { swing: true, yaw: me.yaw, mz: 1 }); held += 0.05; }
  assert.ok(held > 0.6, `held for ${held.toFixed(2)} s`); assert.ok(FLAIR.threaded.mult > FLAIR.eyelet.mult && FLAIR.eyelet.mult > FLAIR.swing.mult);
});
test('a player can sew a pair, but not on steel or in a cramped spot', () => {
  const { m, me, run } = solo({ map: getMap('cutting') }); place(me, { x: -36, y: 0, z: 40 }); run(0.3);
  assert.ok(run(0.05, { eyeletA: true, yaw: Math.PI / 2, pitch: 0.1 }).some((e) => e.t === 'eyelet' && e.ok), 'paper wall'); run(0.05); assert.ok(run(0.05, { eyeletB: true, pitch: -0.9 }).some((e) => e.t === 'eyelet' && e.ok), 'floor');
  const mine = m.pairs.find((p) => p.owner === 0)!; assert.ok(mine.a && mine.b && mine.b.n.y > 0.9); place(me, { x: 0, y: 7, z: -8 }); run(0.3); const no = run(0.05, { eyeletA: true, pitch: -1.2 }).find((e) => e.t === 'eyelet'); assert.ok(no && no.t === 'eyelet' && !no.ok, 'steel must refuse');
});
test('shots fly through eyelets and count as an eyelet hit', () => {
  const { m, me, run } = solo(), { a, b } = m.map.eyelets[0], foe = m.actors[7]; place(me, { x: a.pos.x - 5, y: 0.6, z: a.pos.z }); place(foe, { x: b.pos.x + 4, y: b.pos.y - 2.05, z: b.pos.z }); me.pos.y = 0;
  const ev = run(0.3, { fire: true, yaw: -Math.PI / 2, pitch: 0.02 }); const h = ev.find((e) => e.t === 'hurt'); assert.ok(h && h.t === 'hurt' && h.id === 7 && h.flair === 'eyelet', 'no hit through the eyelet'); assert.ok(h.amount >= WEAPONS[0].damage * 1.25 - 0.01);
});
