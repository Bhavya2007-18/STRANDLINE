import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIFE, MODES, PICKUP, POWER_IDS, POWERS, WEAPONS } from '../src/sim/config';
import type { PowerId, WeaponId } from '../src/sim/types';
import { place, solo } from './helpers';

const duel = (gap = 8) => { const s = solo(); place(s.me, { x: -30, y: 0, z: 40 }); const foe = s.m.actors[6]; place(foe, { x: -30, y: 0, z: 40 - gap }); foe.grounded = true; s.run(0.1); return { ...s, foe }; };
const first = (w: WeaponId, pitch: number, set?: (d: ReturnType<typeof duel>) => void, gap = 8) => { const d = duel(gap); set?.(d); d.run(0.35, { weapon: w }); const ev = d.run(0.1, { weapon: w, fire: true, pitch }); const more = d.run(0.2, { weapon: w }); return { ...d, hits: [...ev, ...more].filter((e) => e.t === 'hurt') as Extract<(typeof ev)[number], { t: 'hurt' }>[] }; };

test('body and head hits deal the listed damage', () => {
  const body = first(0, -0.06); assert.ok(body.hits.length >= 1); assert.ok(Math.abs(body.hits[0].amount - WEAPONS[0].damage) < 0.01); assert.equal(body.hits[0].head, false);
  const head = first(2, 0); assert.equal(head.hits[0].head, true); assert.equal(head.foe.alive, false, 'a Bodkin head hit must drop a full-health fighter');
});
test('the Button Scatter hits hard up close and runs out at range', () => { assert.ok(first(1, -0.06, undefined, 4).hits.length >= 6); assert.equal(first(1, -0.03, undefined, 36).hits.length, 0); });
test('team-mates and freshly returned fighters cannot be hurt', () => {
  const d = duel(); place(d.m.actors[1], { x: -30, y: 0, z: 35 }); assert.ok(d.run(0.3, { fire: true, pitch: -0.05 }).every((e) => e.t !== 'hurt' || e.id !== 1)); const e = duel(); e.foe.safeUntil = 1e9; assert.ok(!e.run(0.3, { fire: true, pitch: -0.05 }).some((x) => x.t === 'hurt'));
});
test('combat powerups do what they say', () => {
  assert.equal(first(0, -0.06, (d) => { d.me.powers.double = 9; }).hits[0].amount, WEAPONS[0].damage * 2);
  const t = first(0, -0.06, (d) => { d.foe.powers.thimble = 9; d.foe.shield = PICKUP.thimble; }); assert.equal(t.foe.hp, 100); assert.ok(t.foe.shield < PICKUP.thimble);
  const d = duel(); d.me.powers.fan = 9; d.m.step(new Map([[0, { mx: 0, mz: 0, yaw: 0, pitch: 0, jump: false, slide: false, swing: false, fire: true, reload: false, eyeletA: false, eyeletB: false, weapon: 0 }]])); assert.equal(d.m.shots.length, 3);
});
test('magazines empty, reload on their own, and refill', () => { const d = duel(30); const ev = d.run(3.2, { fire: true, pitch: 1 }); assert.equal(ev.filter((e) => e.t === 'shot').length, 30); assert.ok(ev.some((e) => e.t === 'reload')); d.run(1.5); assert.equal(d.me.ammo[0], 30); });
test('pickups grant their power, wear off, and come back', () => {
  for (const id of POWER_IDS) { const { m, me, run } = solo(), p = m.pickups.find((q) => q.spot.group === POWERS[id].group)!; p.kind = id; place(me, { ...p.spot.pos }); assert.ok(run(0.1).some((e) => e.t === 'pickup' && e.kind === id)); assert.ok(me.powers[id as PowerId] > 0); assert.notEqual(p.readyAt, 0); place(me, { x: -30, y: 0, z: 45 }); run(POWERS[id].time + 0.2); assert.equal(me.powers[id], 0); run(Math.max(0, PICKUP.powerRespawn - POWERS[id].time + 0.5)); assert.equal(p.readyAt, 0); }
});
test('a mending patch heals, but is not wasted at full health', () => { const { m, me, run } = solo(), p = m.pickups.find((q) => q.kind === 'mend')!; place(me, { ...p.spot.pos }); run(0.1); assert.equal(p.readyAt, 0); me.hp = 20; me.lastHurt = m.time; run(0.1); assert.ok(me.hp >= 20 + LIFE.mend); });
test('knockouts score once, give assists, and the fallen return', () => {
  const { m, me, foe, run } = duel(); foe.hp = 1; foe.hurtBy.set(2, m.time); run(0.3, { fire: true, pitch: -0.05 }); assert.deepEqual(m.score, [1, 0]); assert.equal(me.kos, 1); assert.equal(m.actors[2].assists, 1); assert.equal(foe.alive, false); run(LIFE.respawn + 0.1); assert.equal(foe.alive, true); assert.equal(foe.hp, 100);
});
test('falling credits whoever hit you last', () => { const { m, me, run } = duel(); me.hurtBy.set(6, m.time); place(me, { x: 0, y: -40, z: 0 }); run(0.1); assert.equal(me.alive, false); assert.equal(m.actors[6].kos, 1); assert.deepEqual(m.score, [0, 1]); });
test('holding the patch scores a point a second, and a contested patch scores nothing', () => {
  const { m, me, run } = solo({ mode: 'patch' }), c = m.map.patches[0]; place(me, { ...c }); me.pos.x += 3; run(3.05); assert.ok(m.score[0] > 2.8 && m.score[0] < 3.2); place(m.actors[6], { ...c, x: c.x - 3 }); run(0.1); const s = m.score[0]; run(1); assert.equal(m.score[0], s); assert.equal(m.contested, true);
});
test('a match ends at its target, and ties go to sudden death', () => {
  const a = duel(); a.m.score[0] = MODES.skirmish.target - 1; a.foe.hp = 1; a.run(0.3, { fire: true, pitch: -0.05 }); assert.equal(a.m.phase, 'over'); assert.equal(a.m.winner, 0);
  const b = duel(); b.m.clock = 0.05; b.run(0.2); assert.equal(b.m.overtime, true); assert.equal(b.m.phase, 'live'); b.foe.hp = 1; b.run(0.3, { fire: true, pitch: -0.05 }); assert.equal(b.m.phase, 'over'); assert.equal(b.m.winner, 0);
});
