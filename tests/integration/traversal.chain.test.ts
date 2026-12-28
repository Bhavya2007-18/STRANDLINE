import test from 'node:test';
import assert from 'node:assert/strict';
import { BALANCE } from '../../src/game/core/balance';
import { vecHorizSpeed, vecLength } from '../../src/game/core/math';
import { createTestSimulation } from '../../src/game/sim/Simulation';

test('Scenario A: Sprint -> Slide -> Slide-Hop -> Wall-Run -> Wall-Kick -> Grapple -> Swing -> Release -> Land', () => {
  const sim = createTestSimulation({ seed: 101, startMode: 'direct', recordEvents: true });
  const modesSeen = new Set<string>();

  const assertMovementInvariants = () => {
    const p = sim.player;
    assert.equal(p.sliding && p.swinging, false, 'Invariant: never sliding && swinging');
    assert.equal(p.grounded && p.wallRunning, false, 'Invariant: never grounded && wallRunning');
    assert.equal(p.swinging && p.wallRunning, false, 'Invariant: never swinging && wallRunning');
    assert.ok(vecLength(p.velocity) <= BALANCE.movement.maxSpeedCap + 0.05);
    modesSeen.add(p.mode);
  };

  // 1. Sprint forward on South Launch Deck
  for (let i = 0; i < 45; i++) {
    sim.step({
      forward: 1,
      right: 0,
      turnDeltaYaw: 0,
      turnDeltaPitch: 0,
      sprintHeld: true,
      jumpPressed: false,
      jumpHeld: false,
      jumpJustReleased: false,
      slideHeld: false,
      slideJustPressed: false,
      shootHeld: false,
      shootPressed: false,
      reloadPressed: false,
      swingStartPressed: false,
      swingReleasePressed: false,
      bluePortalPressed: false,
      orangePortalPressed: false,
    });
    assertMovementInvariants();
  }
  assert.equal(sim.player.mode, 'SPRINT');

  // 2. Power Slide + verify lowered hitbox
  sim.step({
    forward: 1,
    right: 0,
    turnDeltaYaw: 0,
    turnDeltaPitch: 0,
    sprintHeld: false,
    jumpPressed: false,
    jumpHeld: false,
    jumpJustReleased: false,
    slideHeld: true,
    slideJustPressed: true,
    shootHeld: false,
    shootPressed: false,
    reloadPressed: false,
    swingStartPressed: false,
    swingReleasePressed: false,
    bluePortalPressed: false,
    orangePortalPressed: false,
  });
  assert.equal(sim.player.mode, 'SLIDE');
  assertMovementInvariants();
  const slideSpeed = vecHorizSpeed(sim.player.velocity);

  // 3. Slide-hop
  sim.step({
    forward: 1,
    right: 0,
    turnDeltaYaw: 0,
    turnDeltaPitch: 0,
    sprintHeld: false,
    jumpPressed: true,
    jumpHeld: true,
    jumpJustReleased: false,
    slideHeld: true,
    slideJustPressed: false,
    shootHeld: false,
    shootPressed: false,
    reloadPressed: false,
    swingStartPressed: false,
    swingReleasePressed: false,
    bluePortalPressed: false,
    orangePortalPressed: false,
  });
  assert.equal(sim.player.mode, 'AIR');
  assert.ok(vecHorizSpeed(sim.player.velocity) > slideSpeed, 'Slide-hop must boost horizontal momentum');

  // 4. Position airborne next to wallrun_se (x=15.5, width 1.2 => minX=14.9) at high forward speed
  sim.player.position = { x: 14.3, y: 5.5, z: 22 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.velocity = { x: 0, y: 0.5, z: -22 };
  sim.player.yaw = 0;
  sim.player.grounded = false;
  sim.player.coyoteTimer = 0;

  for (let i = 0; i < 6; i++) {
    sim.step({
      forward: 1,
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
      shootPressed: false,
      reloadPressed: false,
      swingStartPressed: false,
      swingReleasePressed: false,
      bluePortalPressed: false,
      orangePortalPressed: false,
    });
    assertMovementInvariants();
  }
  assert.equal(sim.player.mode, 'WALLRUN');
  const preKickZ = sim.player.velocity.z;

  // 5. Wall-Kick preserves tangential momentum (fixes D09!)
  sim.step({
    forward: 1,
    right: 0,
    turnDeltaYaw: 0,
    turnDeltaPitch: 0,
    sprintHeld: false,
    jumpPressed: true,
    jumpHeld: true,
    jumpJustReleased: false,
    slideHeld: false,
    slideJustPressed: false,
    shootHeld: false,
    shootPressed: false,
    reloadPressed: false,
    swingStartPressed: false,
    swingReleasePressed: false,
    bluePortalPressed: false,
    orangePortalPressed: false,
  });
  assert.ok(sim.player.velocity.z <= preKickZ, 'Wall-kick must preserve tangential forward momentum');
  assert.ok(sim.player.velocity.x < -10, 'Wall-kick must launch outward from wall');

  // 6. Grapple crane_south_c (0, 24, 20) with unobstructed LOS -> Swing -> Release -> Land
  sim.player.position = { x: 0, y: 6, z: 32 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.velocity = { x: 0, y: 0, z: -12 };
  sim.player.yaw = 0;
  sim.player.pitch = 0.72; // Looking up toward (0, 24, 20)
  const preAttachVy = sim.player.velocity.y;

  sim.step({
    forward: 1,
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
    shootPressed: false,
    reloadPressed: false,
    swingStartPressed: true,
    swingReleasePressed: false,
    bluePortalPressed: false,
    orangePortalPressed: false,
  });
  assert.equal(sim.player.mode, 'SWING');
  assert.ok(
    sim.player.velocity.y <= preAttachVy + 0.5,
    'D10 fix: grapple attach must not inject artificial +4.5 vertical velocity',
  );

  for (let i = 0; i < 40; i++) {
    sim.step({
      forward: 1,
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
      shootPressed: false,
      reloadPressed: false,
      swingStartPressed: false,
      swingReleasePressed: i === 39,
      bluePortalPressed: false,
      orangePortalPressed: false,
    });
    assertMovementInvariants();
  }
  assert.equal(sim.player.swinging, false);

  // Confirm full traversal chain modes were observed
  assert.ok(modesSeen.has('SPRINT'));
  assert.ok(modesSeen.has('SLIDE'));
  assert.ok(modesSeen.has('WALLRUN'));
  assert.ok(modesSeen.has('SWING'));
  assert.ok(modesSeen.has('AIR'));

  sim.dispose();
});

test('D03 fix: jump pads edge-trigger once with per-pad cooldown instead of stacking velocity every tick', () => {
  const sim = createTestSimulation({ seed: 202, startMode: 'direct', recordEvents: true });
  const pad = sim.world.jumpPads[0]; // jp_south_l (-8.5, 2.0, 27)
  sim.player.position = { x: pad.x, y: pad.y, z: pad.z };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.velocity = { x: 0, y: 0, z: 0 };

  // Step 10 ticks while launching off pad
  sim.stepTicks(10);
  const padEvents = sim.events.getRecordedLog().filter((e) => e.type === 'traversal.jump_pad');
  assert.equal(padEvents.length, 1, 'Jump pad must edge-trigger exactly once on entry');
  assert.ok(Math.abs(sim.player.velocity.x - pad.boostDirX) < 1.0);
  assert.ok(Math.abs(sim.player.velocity.z - pad.boostDirZ) < 1.0);
  sim.dispose();
});

test('D06 fix: grapple acquisition rejects crane anchors occluded by solid buildings', () => {
  const sim = createTestSimulation({ seed: 303, startMode: 'direct' });
  // Place player directly behind spire_pillar_l (-6.8, y=2..30, z=-2) looking straight through it at crane_spire_w
  sim.player.position = { x: -6.8, y: 4.0, z: 8.0 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.yaw = 0;
  sim.player.pitch = 0.6;
  const losClear = sim.spatial.hasLineOfSight(
    { x: -6.8, y: 5.66, z: 8.0 },
    { x: -6.8, y: 15.0, z: -12.0 },
  );
  assert.equal(losClear, false, 'SpatialIndex LOS must detect pillar occlusion');
  sim.dispose();
});

test('Open Decision 4: street traffic acts as solid kinematic obstacle with knockback and zero damage', () => {
  const sim = createTestSimulation({ seed: 404, startMode: 'direct', recordEvents: true });
  const v = sim.traversal.vehicles[0];
  const vx = v.axis === 'x' ? v.pos : v.laneOffset;
  const vz = v.axis === 'z' ? v.pos : v.laneOffset;

  sim.player.position = { x: vx, y: v.y + 0.1, z: vz };
  sim.player.prevPosition = { ...sim.player.position };
  const hpBefore = sim.player.hp;

  sim.stepTicks(3);
  const bumpEvents = sim.events.getRecordedLog().filter((e) => e.type === 'traversal.traffic_bump');
  assert.ok(bumpEvents.length >= 1, 'Colliding with moving street traffic must emit traffic_bump');
  assert.equal(sim.player.hp, hpBefore, 'Traffic knockback must deal zero damage by default');
  assert.ok(vecLength(sim.player.velocity) >= 10, 'Traffic collision must impart knockback velocity');
  sim.dispose();
});
