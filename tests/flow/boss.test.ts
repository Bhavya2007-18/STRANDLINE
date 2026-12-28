import test from 'node:test';
import assert from 'node:assert/strict';
import { BALANCE } from '../../src/game/core/balance';
import { createTestSimulation } from '../../src/game/sim/Simulation';

test('Scenario F: Wave 10 Omega -> BossIntro -> Phase 1 -> 50% Clamp & Invulnerable Transition (Once) -> Phase 2 + Escorts -> Victory (Once)', () => {
  const sim = createTestSimulation({ seed: 1111, startMode: 'direct', recordEvents: true });

  // Jump cleanly to Wave 10 (OMEGA SINGULARITY — KAZE-ZERO + elite escorts) via encounter director
  const wave10Index = BALANCE.waves.length - 1;
  const wave10Spec = BALANCE.waves[wave10Index];
  const expectedBossHp = Math.round(
    BALANCE.archetypes.boss.baseHp * (wave10Spec.bossHpScale ?? 1),
  );
  const expectedHalfHp = Math.round(expectedBossHp * BALANCE.ai.bossPhase2Threshold);

  sim.encounter.beginWave(wave10Index, sim.tick, sim.player);
  sim.events.flushSim();

  assert.equal(sim.encounter.state, 'BossIntro');
  const boss = sim.enemies.getBoss();
  assert.ok(boss && boss.alive, 'KAZE-ZERO must spawn and register with EnemyManager');
  assert.equal(boss.hp, expectedBossHp);
  assert.ok(sim.encounter.getPendingSpawnCount() > 0, 'Wave 10 must queue elite escort bots');

  // Damage during BossIntro is blocked (invulnerable)
  sim.damage.enqueue({
    sourceKind: 'player',
    sourceId: 0,
    targetKind: 'enemy',
    targetId: boss.id,
    baseDamage: 500,
    damageType: 'kinetic',
    hitPosition: { ...boss.pos },
    hitVolume: 'core',
    shotContext: null,
    portalPassed: false,
    projectileId: null,
  });
  sim.stepTicks(2);
  assert.equal(boss.hp, expectedBossHp, 'Boss must be invulnerable during BossIntro');

  // Skip intro -> BossPhaseOne
  sim.applyCommand({ type: 'skip_cinematic' });
  assert.equal(sim.encounter.state, 'BossPhaseOne');

  // Massive hit in Phase 1 MUST clamp cleanly at 50% and trigger Overdrive transition ONCE!
  sim.damage.enqueue({
    sourceKind: 'player',
    sourceId: 0,
    targetKind: 'enemy',
    targetId: boss.id,
    baseDamage: 9999,
    damageType: 'kinetic',
    hitPosition: { ...boss.pos },
    hitVolume: 'core',
    shotContext: null,
    portalPassed: false,
    projectileId: null,
  });
  sim.stepTicks(15); // step past hitstop ticks + flush

  assert.equal(
    boss.hp,
    expectedHalfHp,
    `D18 fix: boss HP must clamp at 50% (${expectedHalfHp}) on transition hit`,
  );
  assert.equal(boss.bossPhase2, true);
  assert.equal(sim.encounter.state, 'BossTransition');

  const phaseEvents = sim.events.getRecordedLog().filter((e) => e.type === 'boss.phase_changed');
  assert.equal(phaseEvents.length, 1, 'boss.phase_changed must trigger exactly once');

  // Queued damage during BossTransition MUST be rejected (invulnerability gate!)
  sim.damage.enqueue({
    sourceKind: 'player',
    sourceId: 0,
    targetKind: 'enemy',
    targetId: boss.id,
    baseDamage: 9999,
    damageType: 'kinetic',
    hitPosition: { ...boss.pos },
    hitVolume: 'core',
    shotContext: null,
    portalPassed: false,
    projectileId: null,
  });
  sim.stepTicks(5);
  assert.equal(boss.hp, expectedHalfHp, 'Boss must remain invulnerable during BossTransition');

  // Skip transition -> BossPhaseTwo
  sim.applyCommand({ type: 'skip_cinematic' });
  assert.equal(sim.encounter.state, 'BossPhaseTwo');

  // Step Phase 2 combat briefly to confirm boss attacks activate & escorts reinforce
  sim.stepTicks(300);
  const bossAttacks = sim.events
    .getRecordedLog()
    .filter((e) => e.type === 'enemy.telegraph_started' && e.archetype === 'boss');
  assert.ok(bossAttacks.length >= 1, 'Phase 2 boss must telegraph and execute attacks');

  // Defeat KAZE-ZERO and all Wave 10 elite escorts through unified DamageSystem
  let safetyLoops = 0;
  while (sim.encounter.state !== 'Victory' && safetyLoops < 45) {
    safetyLoops++;
    for (const enemy of sim.enemies.enemies) {
      if (!enemy.alive) continue;
      sim.damage.enqueue({
        sourceKind: 'player',
        sourceId: 0,
        targetKind: 'enemy',
        targetId: enemy.id,
        baseDamage: 5000,
        damageType: 'kinetic',
        hitPosition: { ...enemy.pos },
        hitVolume: enemy.archetype === 'boss' ? 'core' : 'weakpoint',
        shotContext: null,
        portalPassed: false,
        projectileId: null,
      });
    }
    sim.stepTicks(120);
  }

  assert.equal(sim.encounter.state, 'Victory', 'Defeating KAZE-ZERO and all Wave 10 escorts must finalize Victory');
  assert.equal(sim.score.bossDefeated, true);

  const finishedEvents = sim.events.getRecordedLog().filter((e) => e.type === 'run.finished');
  assert.equal(finishedEvents.length, 1, 'run.finished must fire strictly once');
  if (finishedEvents[0].type === 'run.finished') {
    assert.equal(finishedEvents[0].outcome, 'victory');
    assert.equal(finishedEvents[0].summary.bossDefeated, true);
    assert.ok(finishedEvents[0].summary.score >= 3500);
  }

  // Verify phase_changed never fired a second time
  assert.equal(
    sim.events.getRecordedLog().filter((e) => e.type === 'boss.phase_changed').length,
    1,
  );

  sim.dispose();
});
