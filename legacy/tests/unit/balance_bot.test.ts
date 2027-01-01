import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBaselineMarkdown,
  runCamperWaveTrial,
  runCombatBotTrial,
  runFullBalanceSuite,
  type CombatBotKind,
} from '../../tools/balance-bot';

test('tools/balance-bot executes all 6 bots deterministically and produces valid C1 & C2 metrics', () => {
  const bots: readonly CombatBotKind[] = ['still', 'strafe', 'sprint', 'hop', 'swing'];

  for (const bot of bots) {
    const a = runCombatBotTrial(bot, 1, 101, 2);
    const b = runCombatBotTrial(bot, 1, 101, 2);
    assert.deepEqual(a, b, `Combat bot '${bot}' must be 100% deterministic for the same seed`);
    assert.ok(Number.isFinite(a.hitsPerAttackPct) && a.hitsPerAttackPct >= 0);
    assert.ok(Number.isFinite(a.damagePerMin) && a.damagePerMin >= 0);
    assert.ok(Number.isFinite(a.avgSpeed) && a.avgSpeed >= 0);
  }

  // Verify movement bots actually move faster than still bot
  const still = runCombatBotTrial('still', 1, 101, 2);
  const sprint = runCombatBotTrial('sprint', 1, 101, 2);
  const hop = runCombatBotTrial('hop', 1, 101, 2);
  assert.ok(still.avgSpeed < 0.5);
  assert.ok(sprint.avgSpeed > 8, `Expected sprint avg speed > 8 m/s, got ${sprint.avgSpeed.toFixed(1)}`);
  assert.ok(hop.avgSpeed > 8, `Expected hop avg speed > 8 m/s, got ${hop.avgSpeed.toFixed(1)}`);

  // Verify camper C2 trial produces bounded percentages
  const camper = runCamperWaveTrial(1, 101, 3);
  assert.ok(camper.idleNoTargetPct >= 0 && camper.idleNoTargetPct <= 100);
  assert.ok(camper.firstSpawnsOutOfDetectPct >= 0 && camper.firstSpawnsOutOfDetectPct <= 100);

  // Verify markdown report formatter runs cleanly on a mini suite
  const mini = runFullBalanceSuite({
    seeds: [101],
    combatDurationSec: 1,
    camperMaxSec: 1,
    c1Waves: [1],
    c2Waves: [1],
  });
  const md = formatBaselineMarkdown(mini);
  assert.ok(md.includes('## C1') && md.includes('## C2'));
  assert.ok(md.includes('`still`') && md.includes('`swing`'));
});
