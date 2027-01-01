import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestSimulation } from '../../src/game/sim/Simulation';

test('Scenario C: Real threaded-rope Portal Swing triggers PORTAL_SWING (3.0x) and ShotStyleContext drives kill score', () => {
  const sim = createTestSimulation({ seed: 707, startMode: 'direct', recordEvents: true });
  sim.stepTicks(150); // Combat state
  sim.enemies.reset();

  // Place Blue portal on west wall (x=-10.4, +X normal) and Orange portal on east wall (x=+10.4, -X normal)
  sim.portals.placeImmediate('blue', { x: -10.32, y: 6.0, z: 30 }, { x: 1, y: 0, z: 0 }, 'south_portal_wall_l', true, sim.tick, false);
  sim.portals.placeImmediate('orange', { x: 10.32, y: 6.0, z: 30 }, { x: -1, y: 0, z: 0 }, 'south_portal_wall_r', true, sim.tick, false);

  // Attach grapple to an anchor positioned cleanly in front of Blue portal so the virtual anchor projects through Orange portal
  sim.player.position = { x: -9.5, y: 5.0, z: 30 };
  sim.player.prevPosition = { x: -9.0, y: 5.0, z: 30 };
  sim.player.velocity = { x: -18, y: 0, z: 0 };
  sim.player.grounded = false;
  sim.player.swinging = true;
  sim.player.swingAnchor = { x: -3.0, y: 7.0, z: 30 };
  sim.player.swingLength = 12;

  // Step through Blue portal while swinging
  sim.stepTicks(6);

  assert.equal(sim.player.swinging, true, 'Rope must stay attached via threaded virtual anchor');
  assert.equal(sim.player.ropeThreaded, true, 'D07 fix: ropeThreaded must be true after swinging through portal');
  assert.equal(sim.style.state.tier, 'PORTAL_SWING', 'Threaded rope swing must grant PORTAL_SWING tier');

  // Spawn low-HP enemy directly ahead of player and shoot while PORTAL_SWING is active
  const target = sim.enemies.spawn({
    archetype: 'viper',
    position: { x: 2, y: 6.5, z: 30 },
    hpScale: 1.0,
    isTutorialDummy: false,
    orbitAngle: 0,
    orbitDir: 1,
    initialCooldown: 99,
    tick: sim.tick,
  });
  target.hp = 15;

  // Aim straight -X at target
  sim.player.yaw = Math.PI / 2;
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

  // Immediately stop moving & land BEFORE bullet arrives to verify ShotStyleContext is captured at FIRE time (D12 fix!)
  sim.grapple.release(sim.player, 'input', sim.tick);
  sim.player.velocity = { x: 0, y: 0, z: 0 };
  sim.player.grounded = true;
  sim.stepTicks(20);

  assert.equal(target.alive, false, 'Target must be killed by aerial portal-swing shot');
  const killedEv = sim.events.getRecordedLog().find((e) => e.type === 'enemy.killed');
  assert.ok(killedEv && killedEv.type === 'enemy.killed');
  assert.equal(killedEv.shotContext?.tier, 'PORTAL_SWING', 'ShotStyleContext must preserve PORTAL_SWING from fire time');
  assert.equal(killedEv.shotContext?.scoreMult, 3.0);
  assert.ok(sim.score.highestStyleMultiplier >= 3.0, 'Confirmed Portal Swing hit updates highestStyleMultiplier to 3.0');
  sim.dispose();
});
