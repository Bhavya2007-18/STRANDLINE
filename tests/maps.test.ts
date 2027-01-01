import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEAM_SIZE } from '../src/sim/config';
import { getMap, MAP_IDS } from '../src/sim/maps/index';
import { navFor } from '../src/sim/nav';
import { place, solo } from './helpers';

for (const id of MAP_IDS) {
  const map = getMap(id), { nav, spatial } = navFor(map);
  test(`${id}: both houses get the same map, turned half a circle`, () => {
    const key = (s: (typeof map.solids)[number], f: number): string => [Math.min(s.minX * f, s.maxX * f), Math.max(s.minX * f, s.maxX * f), s.minY, s.maxY, Math.min(s.minZ * f, s.maxZ * f), Math.max(s.minZ * f, s.maxZ * f)].map((v) => (v + 0).toFixed(2).replace('-0.00', '0.00')).join();
    const all = new Set(map.solids.map((s) => key(s, 1))); for (const s of map.solids) assert.ok(all.has(key(s, -1)), `solid ${s.id} has no twin`);
    assert.equal(map.spawns[0].length, map.spawns[1].length); assert.ok(map.spawns[0].length >= TEAM_SIZE);
  });
  test(`${id}: every spawn, pickup, patch and pad can be reached and left on foot`, () => {
    const centre = new Set(map.patches); // a patch may have a prop in the middle; its ring must still be reachable
    const points = [...map.spots.map((s) => s.pos), ...map.patches, ...map.pads.map((p) => p.pos), ...map.pads.map((p) => p.target), ...map.spawns.flat()];
    for (const p of points) for (const s of [map.spawns[0][0], map.spawns[1][0]]) {
      const there = nav.path(s, p); assert.ok(there, `no way to ${JSON.stringify(p)}`); const end = there[there.length - 1].pos;
      assert.ok(Math.hypot(end.x - p.x, end.z - p.z) < (centre.has(p) ? 5 : 3) && Math.abs(end.y - p.y) < 1, `path to ${JSON.stringify(p)} ends at ${JSON.stringify(end)}`); assert.ok(nav.path(p, s), 'no way back');
    }
  });
  test(`${id}: pins hang free and eyelets sit on clear wall`, () => {
    for (const a of map.anchors) assert.ok(!spatial.isPointInsideSolid(a, 0.5));
    for (const { a, b } of map.eyelets) for (const f of [a, b]) { const q = (d: number) => ({ x: f.pos.x + f.n.x * d, y: f.pos.y + f.n.y * d, z: f.pos.z + f.n.z * d }); assert.ok(!spatial.isPointInsideSolid(q(0.5))); assert.ok(spatial.isPointInsideSolid(q(-0.2))); }
  });
  test(`${id}: every launch pad lands where it points`, () => {
    for (const p of map.pads) {
      const { me, run } = solo({ map }); place(me, { ...p.pos, y: p.pos.y + 0.05 }); let landed = false;
      for (let t = 0; t < 4 && !landed; t += 0.05) { run(0.05); landed = t > 0.4 && me.grounded; }
      assert.ok(Math.hypot(me.pos.x - p.target.x, me.pos.z - p.target.z) < 2.5 && Math.abs(me.pos.y - p.target.y) < 0.7, `pad at ${JSON.stringify(p.pos)} landed at ${JSON.stringify(me.pos)}, wanted ${JSON.stringify(p.target)}`);
    }
  });
  test(`${id}: no one can fall through or get wedged, wherever they are dropped`, () => {
    const { me, run } = solo({ map });
    for (let x = -map.halfX + 3; x < map.halfX; x += 9) for (let z = -map.halfZ + 3; z < map.halfZ; z += 9) {
      place(me, { x, y: 24, z }, { x: 0, y: -40, z: 0 }); me.alive = true; me.hp = 100; run(1.6);
      assert.ok(!spatial.isPointInsideSolid({ x: me.pos.x, y: me.pos.y + 0.9, z: me.pos.z }), `stuck at ${x},${z}`);
      if (map.killY < -25) assert.ok(me.pos.y > -0.5, `fell through at ${x},${z}`);
    }
  });
}
