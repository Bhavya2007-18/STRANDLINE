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
import { ARENA_SOLIDS, ENEMY_SPAWN_POINTS, PLAYER_SPAWN, SWING_ANCHORS } from './arenaData';
import {
  hasLineOfSight,
  selectSafeSpawnPoint,
  shouldTriggerBossPhase2,
} from './enemyAI';
import { validatePortalPlacement } from './portalSystem';
import {
  DEFAULT_SETTINGS,
  SAVE_STORAGE_KEY,
  loadSaveData,
  persistSaveData,
  sanitizeSettings,
} from './storage';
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
    mode: 'GROUND',
    flags: {
      firing: false,
      reloading: false,
      jumpBuffered: false,
      coyoteActive: false,
      postPortalWindow: false,
      ropeThreaded: false,
      airDiving: false,
    },
    grounded: true,
    sprinting: false,
    stridePhase: 0,
    coyoteTimer: PHYSICS.coyoteDuration,
    jumpBufferTimer: 0,
    airJumpsLeft: 1,
    sliding: false,
    slideTimer: 0,
    slideReentryCooldown: 0,
    wallRunning: false,
    wallRunTimer: 0,
    wallNormal: { x: 0, y: 0, z: 0 },
    wallSide: 0,
    wallCoyoteTimer: 0,
    lastWallId: null,
    lastWallCooldown: 0,
    swinging: false,
    swingAnchor: null,
    swingAnchorId: null,
    swingLength: 15,
    ropeThreaded: false,
    threadedWorldAnchor: null,
    threadedEntryColor: null,
    threadedExitColor: null,
    portalCooldown: 0,
    lastExitedPortal: null,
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

const NEUTRAL_INPUT = {
  forward: 0,
  right: 0,
  sprintHeld: false,
  jumpPressed: false,
  jumpHeld: false,
  jumpJustReleased: false,
  slideHeld: false,
  slideJustPressed: false,
};

test('character stays stably grounded and walks across deck-to-bridge seams without sticking', () => {
  const p = makePlayer();
  for (let i = 0; i < 180; i++) {
    stepPlayerMovement(
      p,
      { ...NEUTRAL_INPUT, forward: 1, sprintHeld: true },
      ARENA_SOLIDS,
      PHYSICS.fixedDt,
    );
    assert.equal(
      p.grounded,
      true,
      `Frame ${i}: player must remain stably grounded across seam (z=${p.position.z.toFixed(2)})`,
    );
  }
  assert.ok(p.position.z < 18, `Expected smooth crossing onto bridge (z < 18), got z=${p.position.z}`);
});

test('coyote time and jump buffering allow reliable jumps right after leaving ledge or before landing', () => {
  const coyotePlayer = makePlayer({
    grounded: false,
    coyoteTimer: 0.08,
    position: { x: 0, y: 2.5, z: 36 },
    velocity: { x: 0, y: -1, z: -10 },
  });
  const coyoteJump = stepPlayerMovement(
    coyotePlayer,
    { ...NEUTRAL_INPUT, jumpPressed: true, jumpHeld: true },
    ARENA_SOLIDS,
    PHYSICS.fixedDt,
  );
  assert.equal(coyoteJump.jumped, true);
  assert.ok(coyotePlayer.velocity.y >= PHYSICS.jumpSpeed - 1);

  const bufferedPlayer = makePlayer({
    grounded: false,
    coyoteTimer: 0,
    airJumpsLeft: 0,
    position: { x: 0, y: 2.08, z: 36 },
    velocity: { x: 0, y: -8, z: 0 },
  });
  // Press jump slightly before touching deck, then land on next tick
  stepPlayerMovement(
    bufferedPlayer,
    { ...NEUTRAL_INPUT, jumpPressed: true, jumpHeld: true },
    ARENA_SOLIDS,
    PHYSICS.fixedDt,
  );
  const landedJump = stepPlayerMovement(
    bufferedPlayer,
    { ...NEUTRAL_INPUT, jumpHeld: true },
    ARENA_SOLIDS,
    PHYSICS.fixedDt,
  );
  assert.equal(landedJump.jumped, true);
  assert.ok(bufferedPlayer.velocity.y > 9);
});

test('power slide boosts speed and slide-hop preserves extra forward momentum', () => {
  const p = makePlayer({
    velocity: { x: 0, y: 0, z: -14 },
  });
  const slideRes = stepPlayerMovement(
    p,
    { ...NEUTRAL_INPUT, forward: 1, slideHeld: true, slideJustPressed: true },
    ARENA_SOLIDS,
    PHYSICS.fixedDt,
  );
  assert.equal(slideRes.slideStarted, true);
  assert.equal(p.sliding, true);
  const slideSpeed = vecLength(p.velocity);
  assert.ok(slideSpeed >= PHYSICS.slideBoost - 1);

  const hopRes = stepPlayerMovement(
    p,
    { ...NEUTRAL_INPUT, forward: 1, slideHeld: true, jumpPressed: true, jumpHeld: true },
    ARENA_SOLIDS,
    PHYSICS.fixedDt,
  );
  assert.equal(hopRes.jumped, true);
  assert.ok(Math.hypot(p.velocity.x, p.velocity.z) > slideSpeed);
});

test('humanoid capsule hitbox responds accurately to standing vs sliding height', () => {
  const standing = makePlayer();
  const hbStand = getPlayerHumanoidHitbox(standing);
  assert.equal(hbStand.height, PHYSICS.standHeight);
  assert.equal(
    testSphereVsHumanoidHitbox({ x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y + 1.55, z: PLAYER_SPAWN.z }, 0.25, standing),
    true,
  );

  const sliding = makePlayer({ sliding: true });
  const hbSlide = getPlayerHumanoidHitbox(sliding);
  assert.equal(hbSlide.height, PHYSICS.slideHeight);
  assert.equal(
    testSphereVsHumanoidHitbox({ x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y + 1.65, z: PLAYER_SPAWN.z }, 0.2, sliding),
    false,
  );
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

test('portal teleportation conserves momentum, supports reverse traversal, and validates separation', () => {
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

  // Reverse traversal (entering wall portal moving -Z exits floor portal upward +Y)
  assert.equal(isEnteringPortal({ x: 0, y: 12, z: -19.5 }, { x: 0, y: 0, z: -20 }, wallPortal), true);
  const rev = computePortalTeleport({ x: 0, y: 12, z: -19.5 }, { x: 0, y: 0, z: -20 }, 0, wallPortal, floorPortal);
  assert.ok(rev.velocity.y > 16);

  // Portal overlap validation rejects placing right on top of the other portal
  assert.equal(validatePortalPlacement({ x: 0.5, y: 2, z: 10 }, floorPortal), false);
  assert.equal(validatePortalPlacement({ x: 6, y: 2, z: 10 }, floorPortal), true);
});

test('wall-run engages next to chevron billboard and wall-kick launches diagonally', () => {
  const p = makePlayer({
    position: { x: 14.2, y: 5.5, z: 22 },
    velocity: { x: 0, y: 0.5, z: -12 },
    grounded: false,
    coyoteTimer: 0,
  });

  stepPlayerMovement(p, { ...NEUTRAL_INPUT, forward: 1 }, ARENA_SOLIDS, 0.016);
  assert.equal(p.wallRunning, true);
  assert.equal(p.wallNormal.x, -1);

  const kick = stepPlayerMovement(
    p,
    { ...NEUTRAL_INPUT, forward: 1, jumpPressed: true, jumpHeld: true },
    ARENA_SOLIDS,
    0.016,
  );
  assert.equal(kick.wallKicked, true);
  assert.ok(p.velocity.x < -8);
  assert.ok(p.velocity.y > 10);
});

test('high-speed motion is clamped safely to PHYSICS.maxSpeedCap', () => {
  const p = makePlayer({
    grounded: false,
    velocity: { x: 60, y: 40, z: -60 },
  });
  stepPlayerMovement(p, NEUTRAL_INPUT, ARENA_SOLIDS, PHYSICS.fixedDt);
  assert.ok(vecLength(p.velocity) <= PHYSICS.maxSpeedCap + 0.01);
});

test('enemy line-of-sight, safe spawn selection, and boss Phase 2 trigger work deterministically', () => {
  // Unobstructed LOS across South Bridge
  assert.equal(
    hasLineOfSight({ x: 0, y: 5, z: 32 }, { x: 0, y: 5, z: 6 }, ARENA_SOLIDS),
    true,
  );
  // Blocked LOS through left Central Spire Pillar (cx=-6.8, y=2..30, z=-2)
  assert.equal(
    hasLineOfSight({ x: -6.8, y: 10, z: 12 }, { x: -6.8, y: 10, z: -16 }, ARENA_SOLIDS),
    false,
  );

  // Safe spawn never picks a point directly on top of the player
  const playerAtFirstGround = ENEMY_SPAWN_POINTS.ground[0];
  const chosen = selectSafeSpawnPoint(ENEMY_SPAWN_POINTS.ground, playerAtFirstGround, 0, 18);
  const dist = Math.hypot(chosen.x - playerAtFirstGround.x, chosen.z - playerAtFirstGround.z);
  assert.ok(dist >= 18);

  // Boss Phase 2 triggers at <= 50% HP and never re-triggers once active
  assert.equal(shouldTriggerBossPhase2('boss', false, 361, 720), false);
  assert.equal(shouldTriggerBossPhase2('boss', false, 360, 720), true);
  assert.equal(shouldTriggerBossPhase2('boss', true, 300, 720), false);
  assert.equal(shouldTriggerBossPhase2('boss', false, 0, 720), false);
  assert.equal(shouldTriggerBossPhase2('strider', false, 20, 68), false);
});

test('save & settings persistence sanitizes values and recovers gracefully from corrupt storage', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  // Corrupted JSON falls back safely to defaults
  map.set(SAVE_STORAGE_KEY, '{not valid json!!!');
  const recovered = loadSaveData(mockStorage);
  assert.equal(recovered.bestScore, 0);
  assert.equal(recovered.settings.graphicsPreset, DEFAULT_SETTINGS.graphicsPreset);

  // Out-of-range settings are clamped safely
  const clamped = sanitizeSettings({
    fov: 999,
    mouseSensitivity: -5,
    resolutionScale: 0.1,
    masterVolume: 4.0,
  });
  assert.equal(clamped.fov, 105);
  assert.equal(clamped.mouseSensitivity, 0.3);
  assert.equal(clamped.resolutionScale, 0.5);
  assert.equal(clamped.masterVolume, 1.0);

  // Round-trip persistence preserves scores, training flag, and settings
  persistSaveData(
    {
      ...recovered,
      bestScore: 14250,
      trainingCompleted: true,
      victories: 2,
      bestClearTime: 184,
      settings: { ...DEFAULT_SETTINGS, graphicsPreset: 'ultra', invertY: true },
    },
    mockStorage,
  );
  const reloaded = loadSaveData(mockStorage);
  assert.equal(reloaded.bestScore, 14250);
  assert.equal(reloaded.trainingCompleted, true);
  assert.equal(reloaded.victories, 2);
  assert.equal(reloaded.bestClearTime, 184);
  assert.equal(reloaded.settings.graphicsPreset, 'ultra');
  assert.equal(reloaded.settings.invertY, true);
});

test('wave structure has 10 escalating combat waves culminating in Wave 10 Omega Boss + escorts and 7 tutorial stages', () => {
  assert.equal(WAVE_DEFINITIONS.length, 10);
  assert.equal(WAVE_DEFINITIONS[9].isBossWave, true);
  assert.equal(WAVE_DEFINITIONS[9].roster[0], 'boss');
  assert.ok(WAVE_DEFINITIONS[9].roster.length > 1, 'Wave 10 must include elite escorts alongside KAZE-ZERO');
  assert.equal(TUTORIAL_STAGES.length, 7);

  for (let i = 1; i < WAVE_DEFINITIONS.length; i++) {
    assert.ok(
      WAVE_DEFINITIONS[i].enemyHpScale > WAVE_DEFINITIONS[i - 1].enemyHpScale,
      `Wave ${i + 1} HP scale must strictly exceed Wave ${i}`,
    );
    assert.ok(
      WAVE_DEFINITIONS[i].enemyDamageScale > WAVE_DEFINITIONS[i - 1].enemyDamageScale,
      `Wave ${i + 1} damage scale must strictly exceed Wave ${i}`,
    );
    assert.ok(
      WAVE_DEFINITIONS[i].enemyFireRateScale > WAVE_DEFINITIONS[i - 1].enemyFireRateScale,
      `Wave ${i + 1} fire rate scale must strictly exceed Wave ${i}`,
    );
  }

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
