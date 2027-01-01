import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BALANCE } from '../../src/game/core/balance';

function collectTextFiles(dir: string, exts: readonly string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTextFiles(full, exts));
    } else if (entry.isFile() && exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

test('B6: Wave table and Boss HP in docs match authoritative BALANCE values', () => {
  const encounterDoc = fs.readFileSync(
    path.resolve(process.cwd(), 'docs/ENEMY_AI_AND_ENCOUNTERS.md'),
    'utf8',
  );
  const combatDoc = fs.readFileSync(
    path.resolve(process.cwd(), 'docs/COMBAT_AND_DAMAGE.md'),
    'utf8',
  );

  // Verify every single wave row (1..10) in docs/ENEMY_AI_AND_ENCOUNTERS.md matches BALANCE.waves
  for (const w of BALANCE.waves) {
    const rowPattern = new RegExp(
      `\\|\\s*${w.wave}\\s*\\|\\s*${w.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\|\\s*${w.roster.length}\\s*\\|\\s*${w.maxConcurrent}\\s*\\|\\s*${w.enemyHpScale.toFixed(2)}×\\s*\\|\\s*${w.enemyFireRateScale.toFixed(2)}×\\s*\\|\\s*${w.enemyDamageScale.toFixed(2)}×\\s*\\|\\s*${w.maxAttackTokens}\\s*\\|`,
    );
    assert.ok(
      rowPattern.test(encounterDoc),
      `docs/ENEMY_AI_AND_ENCOUNTERS.md is out of sync with BALANCE.waves[${w.wave - 1}] (${w.title})`,
    );
  }

  // Verify Boss effective HP & 50% Phase 2 threshold match BALANCE
  const wave10 = BALANCE.waves[BALANCE.waves.length - 1];
  const bossEffectiveHp = Math.round(BALANCE.archetypes.boss.baseHp * (wave10.bossHpScale ?? 1));
  const bossPhase2Hp = Math.round(bossEffectiveHp * BALANCE.ai.bossPhase2Threshold);

  assert.ok(
    encounterDoc.includes(`${bossEffectiveHp} HP`) && encounterDoc.includes(`${bossPhase2Hp} HP`),
    `docs/ENEMY_AI_AND_ENCOUNTERS.md must document Wave 10 Boss ${bossEffectiveHp} HP -> ${bossPhase2Hp} HP`,
  );
  assert.ok(
    combatDoc.includes(`${bossEffectiveHp}`) && combatDoc.includes(`${bossPhase2Hp}/${bossEffectiveHp}`),
    `docs/COMBAT_AND_DAMAGE.md must document Wave 10 Boss ${bossEffectiveHp} HP and ${bossPhase2Hp}/${bossEffectiveHp} clamp`,
  );
});

test('O1: Original boss attack names only — no franchise-tied attack names remain in src, docs, or README', () => {
  const banned = [/\bzantetsuken\b/i, /\bshunpo\b/i];
  const files = [
    ...collectTextFiles(path.resolve(process.cwd(), 'src'), ['.ts', '.tsx']),
    ...collectTextFiles(path.resolve(process.cwd(), 'docs'), ['.md']),
    path.resolve(process.cwd(), 'README.md'),
  ];

  const hits: string[] = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
    for (const rx of banned) {
      if (rx.test(text)) {
        hits.push(`${rel} matches ${rx}`);
      }
    }
  }

  assert.deepEqual(hits, [], `Found banned franchise-tied names:\n${hits.join('\n')}`);
});
