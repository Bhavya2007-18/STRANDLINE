import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { DEFAULTS, readSave } from '../src/core/settings';
import { ICONS } from '../src/core/icons';
import { POWER_IDS } from '../src/sim/config';
import { getMap } from '../src/sim/maps/index';
import { Match } from '../src/sim/match';

test('the same seed always plays the same match', () => {
  const play = (seed: number): string => { const m = new Match({ map: getMap('denim'), mode: 'skirmish', difficulty: 'sharp', seed, spectate: true }); for (let i = 0; i < 2400; i++) m.step(new Map()); return JSON.stringify([m.score, m.actors.map((a) => [a.pos, a.hp, a.kos])]); };
  assert.equal(play(5), play(5)); assert.notEqual(play(5), play(6));
});
test('the simulation never touches rendering, the page, clocks or chance', () => {
  const files = fs.readdirSync('src/sim', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')); assert.ok(files.length > 9);
  for (const f of files) { const t = fs.readFileSync(`src/sim/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''); assert.doesNotMatch(t, /from 'three'|from 'react'|\bdocument\b|\bwindow\b|Math\.random|Date\.now|performance\.|\.\.\/render|\.\.\/ui/, f); }
});
test('damaged or hostile saves fall back safely', () => {
  assert.deepEqual(readSave(null), DEFAULTS); assert.deepEqual(readSave('{oops'), DEFAULTS); assert.deepEqual(readSave('[]'), DEFAULTS);
  const s = readSave(JSON.stringify({ settings: { fov: 9999, sensitivity: 'fast', quality: 'ultra', music: 0.2, extra: 1 }, career: { wins: -4, kos: 12.7 } })); assert.equal(s.settings.fov, 120); assert.equal(s.settings.sensitivity, 1); assert.equal(s.settings.quality, 'auto'); assert.equal(s.settings.music, 0.2); assert.equal(s.career.wins, 0); assert.equal(s.career.kos, 12); assert.ok(!('extra' in s.settings));
});
test('every powerup has an icon', () => { for (const p of [...POWER_IDS, 'mend'] as const) assert.ok(ICONS[p].length > 10); });
