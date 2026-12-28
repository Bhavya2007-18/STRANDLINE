import test from 'node:test';
import assert from 'node:assert/strict';
import { vecLength } from '../../src/game/core/math';
import { createTestSimulation } from '../../src/game/sim/Simulation';

test('Scenario B: Place Blue & Orange portals, traverse at speed without energy gain, and shoot enemy through portals', () => {
  const sim = createTestSimulation({ seed: 505, startMode: 'direct', recordEvents: true });
  // Advance past WaveIntro into Combat
  sim.stepTicks(150);
  sim.enemies.reset();

  // 1. Place Blue portal on south_portal_wall_l (+X face at x=-10.4) and Orange portal on south_portal_wall_r (-X face at x=+10.4)
  const blueRes = sim.portals.tryFirePortal(
    'blue',
    { x: 0, y: 6, z: 30 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 6, z: 30 },
    sim.tick,
    true,
  );
  const orangeRes = sim.portals.tryFirePortal(
    'orange',
    { x: 0, y: 6, z: 30 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 6, z: 30 },
    sim.tick,
    true,
  );
  assert.equal(blueRes.accepted, true);
  assert.equal(orangeRes.accepted, true);
  assert.equal(sim.portals.arePaired(), true);

  // Reject overlapping placement right on top of Orange portal
  const overlapRes = sim.portals.tryFirePortal(
    'blue',
    { x: 0, y: 6, z: 30 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 6, z: 30 },
    sim.tick,
    true,
  );
  assert.equal(overlapRes.accepted, false);
  assert.equal(overlapRes.reason, 'overlap');

  // 2. Enter Blue portal at 20 m/s moving -X -> exits Orange portal moving -X at exact 20 m/s (D08 fix: no x1.1 gain!)
  sim.player.position = { x: -9.8, y: 5.0, z: 30 };
  sim.player.prevPosition = { x: -9.5, y: 5.0, z: 30 };
  sim.player.velocity = { x: -20, y: 0, z: 0 };
  sim.player.grounded = false;

  sim.stepTicks(10);
  const playerTraversals = sim.events
    .getRecordedLog()
    .filter((e) => e.type === 'portal.traversed' && e.entityKind === 'player');
  assert.ok(playerTraversals.length >= 1, 'Player must traverse Blue -> Orange portal');
  const tEv = playerTraversals[0];
  if (tEv.type === 'portal.traversed') {
    assert.ok(
      Math.abs(tEv.speedOut - tEv.speedIn) < 0.8,
      `D08 fix: wall-to-wall portal must conserve speed (~${tEv.speedIn.toFixed(1)}), got ${tEv.speedOut.toFixed(1)}`,
    );
  }
  assert.ok(sim.player.position.x > 6.0, 'Player must emerge near Orange portal on +X wall');

  // 3. Spawn enemy in front of Orange portal (-X side at x=6, y=6, z=30) and fire carbine INTO Blue portal!
  const target = sim.enemies.spawn({
    archetype: 'strider',
    position: { x: 6, y: 6, z: 30 },
    hpScale: 1.0,
    isTutorialDummy: false,
    orbitAngle: 0,
    orbitDir: 1,
    initialCooldown: 99,
    tick: sim.tick,
  });
  const hpBefore = target.hp;

  // Position player facing -X straight into Blue portal
  sim.player.position = { x: -6, y: 4.34, z: 30 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.velocity = { x: 0, y: 0, z: 0 };
  sim.player.yaw = Math.PI / 2; // forward (-sin(pi/2), 0, -cos(pi/2)) = (-1, 0, 0)
  sim.player.pitch = 0;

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
  sim.stepTicks(25);

  const projTraversals = sim.events
    .getRecordedLog()
    .filter((e) => e.type === 'portal.traversed' && e.entityKind === 'projectile');
  assert.ok(projTraversals.length >= 1, 'Projectile must traverse linked Blue -> Orange portals');
  assert.ok(target.hp < hpBefore, 'Enemy behind Orange portal must take damage via unified DamageSystem');

  sim.dispose();
});

test('D02 fix: swept 122 m/s carbine projectile never tunnels through 1.2m wall-run fin', () => {
  const sim = createTestSimulation({ seed: 606, startMode: 'direct', recordEvents: true });
  sim.stepTicks(150); // enter Combat
  sim.enemies.reset();

  // wallrun_se sits at x in [14.9, 16.1], y in [3.5, 11.0], z in [11, 27]
  // Put an enemy strictly behind the fin at x=19, y=6.5, z=19 and fire from x=12 toward +X
  const behindWallEnemy = sim.enemies.spawn({
    archetype: 'strider',
    position: { x: 19, y: 6.5, z: 19 },
    hpScale: 1.0,
    isTutorialDummy: false,
    orbitAngle: 0,
    orbitDir: 1,
    initialCooldown: 99,
    tick: sim.tick,
  });
  const hpBefore = behindWallEnemy.hp;

  sim.projectiles.spawn({
    fromPlayer: true,
    isBossWave: false,
    pos: { x: 12.0, y: 6.5, z: 19.0 },
    vel: { x: 122, y: 0, z: 0 },
    damage: 28,
    radius: 0.35,
    tick: sim.tick,
  });

  sim.stepTicks(15);
  assert.equal(behindWallEnemy.hp, hpBefore, 'Projectile must impact 1.2m wall fin and never tunnel through');
  const solidImpacts = sim.events
    .getRecordedLog()
    .filter((e) => e.type === 'projectile.impact' && e.surface === 'solid');
  assert.ok(solidImpacts.length >= 1, 'Solid impact event must fire on wall hit');
  assert.ok(vecLength({ x: 122, y: 0, z: 0 }) > 100);
  sim.dispose();
});
