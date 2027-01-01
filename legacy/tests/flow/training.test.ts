import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestSimulation } from '../../src/game/sim/Simulation';

test('Scenario G: Complete 7-stage training requires genuine gameplay actions and rejects invalid shortcuts', () => {
  const sim = createTestSimulation({ seed: 1212, startMode: 'training', recordEvents: true });
  assert.equal(sim.encounter.state, 'Training');
  assert.equal(sim.tutorial.currentStageId(), 'move');

  // Stage 1 (move): standing still does NOT advance
  sim.stepTicks(60);
  assert.equal(sim.tutorial.currentStageId(), 'move');

  // Walk forward >= 6m -> advances to sprint
  sim.stepTicks(100, () => ({ forward: 1 }));
  assert.equal(sim.tutorial.currentStageId(), 'sprint');

  // Stage 2 (sprint): Sprint at >= 14.5 m/s for >= 0.3s, then Slide
  sim.stepTicks(65, () => ({ forward: 1, sprintHeld: true }));
  assert.equal(sim.tutorial.currentStageId(), 'sprint', 'Sprinting alone without slide must not advance');
  sim.stepTicks(10, () => ({ forward: 1, slideHeld: true, slideJustPressed: true }));
  assert.equal(sim.tutorial.currentStageId(), 'swing');

  // Stage 3 (swing): brief <0.55s swing does NOT advance
  sim.player.position = { x: 0, y: 6, z: 32 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.velocity = { x: 0, y: 0, z: -14 };
  sim.player.yaw = 0;
  sim.player.pitch = 0.72;
  sim.stepTicks(1, () => ({ swingStartPressed: true }));
  sim.stepTicks(10, () => ({ forward: 1 }));
  sim.stepTicks(1, () => ({ swingReleasePressed: true }));
  assert.equal(sim.tutorial.currentStageId(), 'swing', 'Too-short swing must not advance Stage 3');

  // Sustained swing >= 0.55s + >= 4m displacement advances to parkour
  sim.player.position = { x: 0, y: 6, z: 32 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.velocity = { x: 0, y: 0, z: -14 };
  sim.player.yaw = 0;
  sim.player.pitch = 0.72;
  sim.stepTicks(1, () => ({ swingStartPressed: true }));
  sim.stepTicks(90, () => ({ forward: 1 }));
  assert.equal(sim.tutorial.currentStageId(), 'parkour');
  sim.stepTicks(1, () => ({ swingReleasePressed: true }));

  // Stage 4 (parkour): standing in checkpoint without wall-run does NOT advance
  sim.player.position = { x: 0, y: 2.0, z: 4 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.velocity = { x: 0, y: 0, z: 0 };
  sim.stepTicks(10);
  assert.equal(sim.tutorial.currentStageId(), 'parkour', 'Entering checkpoint without parkour must not advance');

  // Wall-run alongside wallrun_se for >= 0.4s, then reach parkour checkpoint
  sim.player.position = { x: 14.3, y: 5.5, z: 24 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.velocity = { x: 0, y: 0.5, z: -16 };
  sim.player.yaw = 0;
  sim.player.grounded = false;
  sim.stepTicks(60, () => ({ forward: 1 }));
  // Enter parkour checkpoint after qualifying wall-run
  sim.player.position = { x: 0, y: 2.0, z: 4 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.stepTicks(3);
  assert.equal(sim.tutorial.currentStageId(), 'portal');

  // Stage 5 (portal): pre-placed portals MUST have been cleared on stage entry (D20 fix!)
  assert.equal(sim.portals.blue.active, false, 'Pre-placed Blue portal must be cleared for Stage 5');
  assert.equal(sim.portals.orange.active, false, 'Pre-placed Orange portal must be cleared for Stage 5');

  // Place Blue & Orange portals by player and traverse through Blue -> advances to shoot
  sim.portals.tryFirePortal('blue', { x: 0, y: 6, z: 30 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 6, z: 30 }, sim.tick, true);
  sim.portals.tryFirePortal('orange', { x: 0, y: 6, z: 30 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 6, z: 30 }, sim.tick, true);
  sim.events.flushSim();
  assert.equal(sim.tutorial.currentStageId(), 'portal', 'Placing portals without traversing must not advance');

  sim.player.position = { x: -9.8, y: 5.0, z: 30 };
  sim.player.prevPosition = { x: -9.5, y: 5.0, z: 30 };
  sim.player.velocity = { x: -16, y: 0, z: 0 };
  sim.stepTicks(6);
  assert.equal(sim.tutorial.currentStageId(), 'shoot');

  // Stage 6 (shoot): fire weapon + eliminate both training drones
  assert.equal(sim.enemies.countAlive(false), 2, 'Stage 6 must spawn 2 training drones');
  sim.stepTicks(1, () => ({ shootPressed: true }));
  for (const en of sim.enemies.enemies) {
    sim.damage.enqueue({
      sourceKind: 'player',
      sourceId: 0,
      targetKind: 'enemy',
      targetId: en.id,
      baseDamage: 200,
      damageType: 'kinetic',
      hitPosition: { ...en.pos },
      hitVolume: 'body',
      shotContext: null,
      portalPassed: false,
      projectileId: null,
    });
  }
  sim.stepTicks(15);
  assert.equal(sim.tutorial.currentStageId(), 'combo');

  // Stage 7 (combo): unstyled grounded kill must NOT advance and must respawn combo drone!
  const unstyledDrone = sim.enemies.enemies.find((e) => e.alive && e.isTutorialDummy);
  assert.ok(unstyledDrone);
  sim.damage.enqueue({
    sourceKind: 'player',
    sourceId: 0,
    targetKind: 'enemy',
    targetId: unstyledDrone.id,
    baseDamage: 200,
    damageType: 'kinetic',
    hitPosition: { ...unstyledDrone.pos },
    hitVolume: 'body',
    shotContext: {
      tier: 'NONE',
      scoreMult: 1.0,
      damageMult: 1.0,
      label: '',
      accent: 'white',
      speedAtFire: 0,
      chainAtFire: 0,
      airborne: false,
      swinging: false,
      wallRunning: false,
      sliding: false,
      postPortal: false,
      ropeThreaded: false,
    },
    portalPassed: false,
    projectileId: null,
  });
  sim.stepTicks(15);
  assert.equal(sim.tutorial.currentStageId(), 'combo', 'Unstyled kill must not complete Stage 7');

  // Styled Airborne kill completes training and begins Wave 1!
  const styledDrone = sim.enemies.enemies.find((e) => e.alive && e.isTutorialDummy);
  assert.ok(styledDrone);
  sim.damage.enqueue({
    sourceKind: 'player',
    sourceId: 0,
    targetKind: 'enemy',
    targetId: styledDrone.id,
    baseDamage: 200,
    damageType: 'kinetic',
    hitPosition: { ...styledDrone.pos },
    hitVolume: 'body',
    shotContext: {
      tier: 'AIRBORNE',
      scoreMult: 1.4,
      damageMult: 1.15,
      label: 'AIRBORNE',
      accent: 'white',
      speedAtFire: 15,
      chainAtFire: 1,
      airborne: true,
      swinging: false,
      wallRunning: false,
      sliding: false,
      postPortal: false,
      ropeThreaded: false,
    },
    portalPassed: false,
    projectileId: null,
  });
  sim.stepTicks(15);

  assert.equal(sim.tutorial.active, false);
  assert.equal(sim.tutorial.completed, true);
  assert.equal(sim.encounter.state, 'WaveIntro', 'Completing Stage 7 must launch Wave 1');

  // Skip & restart check
  sim.resetRun(true);
  assert.equal(sim.tutorial.currentStageId(), 'move', 'Restarting training resets stage cleanly');
  sim.applyCommand({ type: 'skip_tutorial' });
  assert.equal(sim.tutorial.active, false);
  assert.equal(sim.encounter.state, 'WaveIntro', 'Skipping training jumps straight to Wave 1');

  sim.dispose();
});
