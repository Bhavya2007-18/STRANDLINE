import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestSimulation } from '../../src/game/sim/Simulation';

test('Scenario H (headless): Pause, Map, Defeat flow, and clean Restart state equivalence', () => {
  const fresh = createTestSimulation({ seed: 4242, startMode: 'direct' });
  const sim = createTestSimulation({ seed: 4242, startMode: 'direct', recordEvents: true });

  // 1. Advance gameplay, accrue movement & combat state
  sim.stepTicks(180, () => ({ forward: 1, sprintHeld: true }));
  const posBeforePause = { ...sim.player.position };
  const tickBeforePause = sim.tick;

  // 2. Pause -> stepping produces ZERO simulation ticks & zero position drift
  sim.applyCommand({ type: 'pause' });
  assert.equal(sim.encounter.paused, true);
  assert.equal(sim.encounter.getGamePhase(), 'paused');
  sim.stepTicks(60, () => ({ forward: 1 }));
  assert.equal(sim.tick, tickBeforePause, 'Simulation must not advance while paused');
  assert.deepEqual(sim.player.position, posBeforePause);

  // 3. Resume -> opens Map -> stepping freezes cleanly while map open
  sim.applyCommand({ type: 'resume' });
  assert.equal(sim.encounter.getGamePhase(), 'playing');
  sim.applyCommand({ type: 'toggle_map' });
  assert.equal(sim.encounter.mapOpen, true);
  sim.stepTicks(30, () => ({ forward: 1 }));
  assert.equal(sim.tick, tickBeforePause, 'Simulation must not advance while tactical map is open');
  sim.applyCommand({ type: 'toggle_map' });
  assert.equal(sim.encounter.mapOpen, false);

  // 4. Player defeat flow triggers Defeat & run.finished strictly once
  sim.damage.enqueuePlayerDamage(999, 'energy', { x: 0, y: 4, z: 0 }, 'enemy', 1);
  sim.stepTicks(120);
  assert.equal(sim.encounter.state, 'Defeat');
  assert.equal(sim.encounter.outcome, 'defeat');
  const finished = sim.events.getRecordedLog().filter((e) => e.type === 'run.finished');
  assert.equal(finished.length, 1);

  // 5. Clean restart matches fresh simulation state completely!
  sim.resetRun(false, 4242);
  assert.equal(sim.tick, fresh.tick);
  assert.equal(sim.simTime, fresh.simTime);
  assert.equal(sim.score.score, fresh.score.score);
  assert.equal(sim.score.kills, fresh.score.kills);
  assert.equal(sim.player.hp, fresh.player.hp);
  assert.equal(sim.player.ammo, fresh.player.ammo);
  assert.deepEqual(sim.player.position, fresh.player.position);
  assert.equal(sim.encounter.state, fresh.encounter.state);
  assert.equal(sim.style.state.tier, fresh.style.state.tier);
  assert.equal(sim.attackDirector.getActiveStandardCount(), 0);

  sim.dispose();
  fresh.dispose();
});
