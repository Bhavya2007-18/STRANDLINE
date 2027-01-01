import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestSimulation } from '../../src/game/sim/Simulation';

test('Scenario E: Multi-archetype wave respects attack-token cap, portal disorientation, and strict wave completion', () => {
  const sim = createTestSimulation({ seed: 909, startMode: 'direct', recordEvents: true });

  // Advance past WaveIntro (1.15s) + spawn cycle
  sim.stepTicks(600);
  assert.equal(sim.encounter.state, 'Combat');
  assert.ok(sim.enemies.countAlive(true) > 0, 'Wave 1 enemies must spawn in Combat');

  // Step 4 seconds of active combat and verify token cap is NEVER exceeded
  const maxCap = sim.attackDirector.getMaxTokens();
  for (let i = 0; i < 480; i++) {
    sim.step();
    assert.ok(
      sim.attackDirector.getActiveStandardCount() <= maxCap,
      `Active tokens (${sim.attackDirector.getActiveStandardCount()}) exceeded cap ${maxCap}`,
    );
  }

  // Test portal disorientation: mark an enemy Engaged, emit player portal.traversed -> switches to Searching
  const aliveEnemy = sim.enemies.enemies.find((e) => e.alive);
  assert.ok(aliveEnemy);
  aliveEnemy.awareness = 'Engaged';
  sim.events.emit({
    type: 'portal.traversed',
    tick: sim.tick,
    entityKind: 'player',
    entryColor: 'blue',
    exitColor: 'orange',
    entryPos: { x: 0, y: 6, z: 0 },
    exitPos: { x: 0, y: 10, z: -38 },
    speedIn: 18,
    speedOut: 18,
    flung: true,
    ropeThreaded: false,
  });
  sim.events.flushSim();
  assert.equal(aliveEnemy.awareness, 'Searching', 'Portal traversal must disorient engaged enemies');
  assert.ok(aliveEnemy.portalBlindTimer > 0);

  // Eliminate all Wave 1 enemies as they spawn and verify wave completes cleanly ONLY when queue + alive + dying == 0
  let safety = 0;
  while (sim.encounter.state === 'Combat' && safety++ < 2500) {
    for (const en of sim.enemies.enemies) {
      if (en.alive) {
        sim.damage.enqueue({
          sourceKind: 'player',
          sourceId: 0,
          targetKind: 'enemy',
          targetId: en.id,
          baseDamage: 500,
          damageType: 'kinetic',
          hitPosition: { ...en.pos },
          hitVolume: 'body',
          shotContext: null,
          portalPassed: false,
          projectileId: null,
        });
      }
    }
    sim.step();
  }

  assert.equal(sim.encounter.state, 'WaveClear', 'Wave 1 must transition to WaveClear after all enemies & corpses clear');
  const waveClearEvents = sim.events.getRecordedLog().filter((e) => e.type === 'wave.completed');
  assert.equal(waveClearEvents.length, 1);
  assert.equal(sim.enemies.countAlive(true), 0);
  assert.equal(sim.enemies.countDying(true), 0);

  sim.dispose();
});
