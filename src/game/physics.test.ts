import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PHYSICS,
  TUTORIAL_STAGES,
  WAVE_DEFINITIONS,
  applyWebSwingConstraint,
  calculateKillScore,
  computePortalTeleport,
  computeStyleBonus,
  findBestSwingAnchor,
  getPlayerHumanoidHitbox,
  isEnteringPortal,
  stepPlayerMovement,
  testSphereVsHumanoidHitbox,
  vecLength,
} from './physics';
import { ARENA_SOLIDS, PLAYER_SPAWN, SWING_ANCHORS } from './arenaData';
import type { PlayerState, PortalState } from './types';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    position: { ...PLAYER_SPAWN },
    prevPosition: { ...PLAYER_SPAWN },
    velocity: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    roll: 0,
    eyeHeight: PHYSICS.standEye,
    grounded: true,
    sprinting: false,
    stridePhase: 0,
    coyoteTimer: PHYSICS.coyoteDuration,
    jumpBufferTimer: 0,
    airJumpsLeft: 1,
    sliding: false,
    slideTimer: 0,
    wallRunning: false,
    wallNormal: { x: 0, y: 0, z: 0 },
    wallSide: 0,
    wallCoyoteTimer: 0,
    swinging: false,
    swingAnchor: null,
    swingLength: 15,
    portalCooldown: 0,
    postPortalTimer: 0,
    hp: 100,
    maxHp: 100,
    ammo: 24,
    maxAmmo: 24,
    reloading: false,
    reloadTimer: 0,
    lastSafePos: { ...PLAYER_SPAWN },
    ...overrides,
  };
}

test('character stays stably grounded and walks across deck-to-bridge seams without sticking', () => {
  const p = makePlayer();
  // Step 120 frames forward at 120Hz from South Deck (z=36) across the seam onto South Bridge (z=25..12)
  for (let i = 0; i < 180; i++) {
    stepPlayerMovement(
      p,
      {
        forward: 1,
        right: 0,
        sprintHeld: true,
        jumpPressed: false,
        jumpHeld: false,
        jumpJustReleased: false,
        slideHeld: false,
        slideJustPressed: false,
      },
      ARENA_SOLIDS,
      PHYSICS.fixedDt,
    );
    assert.equal(p.grounded, true, `Frame ${i}: player must remain stably grounded across seam (z=${p.position.z.toFixed(2)})`);
  }
  // Should have travelled smoothly well past the z=25 deck-to-bridge seam!
  assert.ok(p.position.z < 18, `Expected smooth crossing onto bridge (z < 18), got z=${p.position.z}`);
});

test('humanoid capsule hitbox responds accurately to standing vs sliding height', () => {
  const standing = makePlayer();
  const hbStand = getPlayerHumanoidHitbox(standing);
  assert.equal(hbStand.height, PHYSICS.standHeight);
  assert.equal(testSphereVsHumanoidHitbox({ x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y + 1.55, z: PLAYER_SPAWN.z }, 0.25, standing), true);

  const sliding = makePlayer({ sliding: true });
  const hbSlide = getPlayerHumanoidHitbox(sliding);
  assert.equal(hbSlide.height, PHYSICS.slideHeight);
  // High shot passes cleanly over sliding humanoid's head!
  assert.equal(testSphereVsHumanoidHitbox({ x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y + 1.65, z: PLAYER_SPAWN.z }, 0.2, sliding), false);
});

test('pendulum web-swing constraint clamps distance and redirects downward velocity tangentially', () => {
  const anchor = { x: 0, y: 24, z: 0 };
  const ropeLength = 14;
  const pos = { x: 0, y: 7, z: 6 };
  const vel = { x: 0, y: -12, z: -4 };

  const result = applyWebSwingConstraint(pos, vel, anchor, ropeLength, { x: 0, y: 0, z: -1 }, 0.016);
  const torsoDist = Math.hypot(
    result.position.x - anchor.x,
    result.position.y + 1.1 - anchor.y,
    result.position.z - anchor.z,
  );
  assert.ok(torsoDist <= ropeLength + 0.05);
  assert.ok(result.velocity.z < -4);
  assert.ok(result.tension > 0);
});

test('findBestSwingAnchor locates elevated anchor in forward view cone', () => {
  const eye = { x: 0, y: 4, z: 36 };
  const lookForwardUp = { x: 0, y: 0.45, z: -0.89 };
  const anchor = findBestSwingAnchor(eye, lookForwardUp, SWING_ANCHORS);
  assert.ok(anchor !== null);
  assert.equal(anchor.id, 'crane_south_c');
});

test('portal teleportation conserves momentum and redirects floor fall out of a wall portal', () => {
  const floorPortal: PortalState = {
    color: 'blue',
    active: true,
    position: { x: 0, y: 2, z: 10 },
    normal: { x: 0, y: 1, z: 0 },
    up: { x: 0, y: 0, z: -1 },
    radius: PHYSICS.portalRadius,
  };
  const wallPortal: PortalState = {
    color: 'orange',
    active: true,
    position: { x: 0, y: 12, z: -20 },
    normal: { x: 0, y: 0, z: 1 },
    up: { x: 0, y: 1, z: 0 },
    radius: PHYSICS.portalRadius,
  };

  assert.equal(isEnteringPortal({ x: 0, y: 2.3, z: 10 }, { x: 0, y: -24, z: 0 }, floorPortal), true);
  const out = computePortalTeleport({ x: 0, y: 2, z: 10 }, { x: 0, y: -24, z: 0 }, 0, floorPortal, wallPortal);
  assert.ok(vecLength(out.velocity) >= 24);
  assert.ok(out.velocity.z > 18);
  assert.equal(out.flung, true);
});

test('wall-run engages next to chevron billboard and wall-kick launches diagonally', () => {
  const p = makePlayer({
    position: { x: 14.2, y: 5.5, z: 22 },
    velocity: { x: 0, y: 0.5, z: -12 },
    grounded: false,
    coyoteTimer: 0,
  });

  stepPlayerMovement(
    p,
    {
      forward: 1,
      right: 0,
      sprintHeld: false,
      jumpPressed: false,
      jumpHeld: false,
      jumpJustReleased: false,
      slideHeld: false,
      slideJustPressed: false,
    },
    ARENA_SOLIDS,
    0.016,
  );
  assert.equal(p.wallRunning, true);
  assert.equal(p.wallNormal.x, -1);

  const kick = stepPlayerMovement(
    p,
    {
      forward: 1,
      right: 0,
      sprintHeld: false,
      jumpPressed: true,
      jumpHeld: true,
      jumpJustReleased: false,
      slideHeld: false,
      slideJustPressed: false,
    },
    ARENA_SOLIDS,
    0.016,
  );
  assert.equal(kick.wallKicked, true);
  assert.ok(p.velocity.x < -8);
  assert.ok(p.velocity.y > 10);
});

test('wave structure has 3 combat waves + final boss wave and 7 tutorial stages', () => {
  assert.equal(WAVE_DEFINITIONS.length, 4);
  assert.equal(WAVE_DEFINITIONS[3].isBossWave, true);
  assert.deepEqual(WAVE_DEFINITIONS[3].roster, ['boss']);
  assert.equal(TUTORIAL_STAGES.length, 7);

  const swingPortalPlayer = makePlayer({
    grounded: false,
    swinging: true,
    postPortalTimer: 2.0,
    velocity: { x: 0, y: 5, z: -24 },
  });
  const bonus = computeStyleBonus(swingPortalPlayer);
  assert.equal(bonus.multiplier, 3.0);
  assert.equal(calculateKillScore(100, bonus.multiplier, 24), Math.round((100 + 72) * 3.0));
});
