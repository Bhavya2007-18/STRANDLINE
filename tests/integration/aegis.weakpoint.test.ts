import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestSimulation } from '../../src/game/sim/Simulation';

test('Scenario D: Aegis front shield deflects (x0.3) while rear weakpoint crits (x2.0) and kills score exactly once', () => {
  const sim = createTestSimulation({ seed: 808, startMode: 'direct', recordEvents: true });
  sim.stepTicks(150); // Combat
  sim.enemies.reset();

  // Spawn Aegis facing +Z (yaw = 0) at (0, 2.05, 16)
  const aegis = sim.enemies.spawn({
    archetype: 'aegis',
    position: { x: 0, y: 2.05, z: 16 },
    hpScale: 1.0,
    isTutorialDummy: false,
    orbitAngle: 0,
    orbitDir: 1,
    initialCooldown: 99,
    tick: sim.tick,
  });
  aegis.yaw = 0; // shield faces +Z, rear weakpoint faces -Z

  // 1. Fire from front (+Z at z=24 facing -Z into shield)
  sim.player.position = { x: 0, y: 2.0, z: 24 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.yaw = 0;
  sim.player.pitch = 0;

  const hpStart = aegis.hp;
  sim.step({
    forward: 0,
    right: 0,
    turnDeltaYaw: 0,
    turnDeltaPitch: 0,
    sprintHeld: false,
    jumpPressed: false,
    jumpHeld: false,
    jumpJustReleased: false,
    slideHeld: false,
    slideJustPressed: false,
    shootHeld: false,
    shootPressed: true,
    reloadPressed: false,
    swingStartPressed: false,
    swingReleasePressed: false,
    bluePortalPressed: false,
    orangePortalPressed: false,
  });
  sim.stepTicks(15);

  const shieldDmg = hpStart - aegis.hp;
  assert.equal(shieldDmg, Math.round(28 * 0.3), 'Front shield hit must apply x0.3 mitigation');
  const deflected = sim.events.getRecordedLog().filter((e) => e.type === 'enemy.deflected');
  assert.ok(deflected.length >= 1, 'Shield hit must emit enemy.deflected');

  // 2. Flank behind Aegis (-Z at z=10 facing +Z at rear core) while Airborne
  aegis.yaw = 0;
  sim.player.position = { x: 0, y: 2.4, z: 10 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.velocity = { x: 0, y: 2, z: 12 };
  sim.player.grounded = false;
  sim.player.yaw = Math.PI; // forward = (0, 0, +1)
  sim.player.pitch = 0;
  sim.style.step(sim.player, 0.05, sim.tick);

  const hpBeforeRear = aegis.hp;
  sim.step({
    forward: 0,
    right: 0,
    turnDeltaYaw: 0,
    turnDeltaPitch: 0,
    sprintHeld: false,
    jumpPressed: false,
    jumpHeld: false,
    jumpJustReleased: false,
    slideHeld: false,
    slideJustPressed: false,
    shootHeld: false,
    shootPressed: true,
    reloadPressed: false,
    swingStartPressed: false,
    swingReleasePressed: false,
    bluePortalPressed: false,
    orangePortalPressed: false,
  });
  sim.stepTicks(15);

  const rearDmg = hpBeforeRear - aegis.hp;
  assert.ok(rearDmg >= 56, `Rear weakpoint hit must deal >= 2.0x damage, got ${rearDmg}`);
  const wpEvents = sim.events.getRecordedLog().filter((e) => e.type === 'enemy.weakpoint_hit');
  assert.ok(wpEvents.length >= 1, 'Rear core hit must emit enemy.weakpoint_hit');

  // 3. Finish Aegis and verify kill & score happen strictly ONCE (even if extra damage queued)
  sim.damage.enqueue({
    sourceKind: 'player',
    sourceId: 0,
    targetKind: 'enemy',
    targetId: aegis.id,
    baseDamage: 500,
    damageType: 'kinetic',
    hitPosition: { ...aegis.pos },
    hitVolume: 'weakpoint',
    shotContext: null,
    portalPassed: false,
    projectileId: null,
  });
  sim.damage.enqueue({
    sourceKind: 'player',
    sourceId: 0,
    targetKind: 'enemy',
    targetId: aegis.id,
    baseDamage: 500,
    damageType: 'kinetic',
    hitPosition: { ...aegis.pos },
    hitVolume: 'weakpoint',
    shotContext: null,
    portalPassed: false,
    projectileId: null,
  });
  sim.stepTicks(3);

  assert.equal(aegis.alive, false);
  assert.equal(sim.score.kills, 1, 'Double-reward guard: enemy must only count as 1 kill');
  const kills = sim.events.getRecordedLog().filter((e) => e.type === 'enemy.killed');
  assert.equal(kills.length, 1);

  sim.dispose();
});
