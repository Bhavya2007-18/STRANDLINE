import test from 'node:test';
import assert from 'node:assert/strict';
import { BALANCE } from '../../src/game/core/balance';
import { EventBus } from '../../src/game/core/EventBus';
import { vecLength } from '../../src/game/core/math';
import { SeededRng } from '../../src/game/core/rng';
import {
  getPlayerHumanoidHitbox,
  testSphereVsHumanoidHitbox,
} from '../../src/game/sim/collision';
import { computeKillScore } from '../../src/game/sim/combat/ScoreSystem';
import { StyleSystem } from '../../src/game/sim/combat/StyleSystem';
import { selectValidatedSpawnPoint } from '../../src/game/sim/EncounterDirector';
import {
  applyPendulumConstraint,
  findBestSwingAnchorWithLos,
} from '../../src/game/sim/player/GrappleSystem';
import { createTestSimulation } from '../../src/game/sim/Simulation';
import {
  computePortalTeleportRigid,
  isCrossingPortalSwept,
  validatePortalSeparation,
} from '../../src/game/sim/traversal/PortalSim';
import { NavigationGraph } from '../../src/game/sim/world/NavigationGraph';
import { SpatialIndex } from '../../src/game/sim/world/SpatialIndex';
import {
  PLAYER_SPAWN,
  SWING_ANCHORS,
  WORLD_DEFINITION,
} from '../../src/game/sim/world/WorldDefinition';
import {
  DEFAULT_SETTINGS,
  SAVE_STORAGE_KEY,
  loadSaveData,
  persistSaveData,
  sanitizeSettings,
} from '../../src/game/storage';
import type { PortalState } from '../../src/game/types';

const NEUTRAL_MOVE_INPUT = {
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
  const sim = createTestSimulation({ seed: 101, startMode: 'direct' });
  const p = sim.player;
  for (let i = 0; i < 180; i++) {
    sim.movement.step(
      p,
      { ...NEUTRAL_MOVE_INPUT, forward: 1, sprintHeld: true },
      BALANCE.sim.fixedDt,
      i + 1,
    );
    assert.equal(
      p.grounded,
      true,
      `Frame ${i}: player must remain stably grounded across seam (z=${p.position.z.toFixed(2)})`,
    );
  }
  assert.ok(p.position.z < 18, `Expected smooth crossing onto bridge (z < 18), got z=${p.position.z}`);
  sim.dispose();
});

test('coyote time and jump buffering allow reliable jumps right after leaving ledge or before landing', () => {
  const sim = createTestSimulation({ seed: 102, startMode: 'direct' });

  const coyotePlayer = sim.createInitialPlayer();
  coyotePlayer.grounded = false;
  coyotePlayer.coyoteTimer = 0.08;
  coyotePlayer.position = { x: 0, y: 2.5, z: 36 };
  coyotePlayer.prevPosition = { ...coyotePlayer.position };
  coyotePlayer.velocity = { x: 0, y: -1, z: -10 };

  const coyoteJump = sim.movement.step(
    coyotePlayer,
    { ...NEUTRAL_MOVE_INPUT, jumpPressed: true, jumpHeld: true },
    BALANCE.sim.fixedDt,
    1,
  );
  assert.equal(coyoteJump.jumped, true);
  assert.ok(coyotePlayer.velocity.y >= BALANCE.movement.jumpSpeed - 1);

  const bufferedPlayer = sim.createInitialPlayer();
  bufferedPlayer.grounded = false;
  bufferedPlayer.coyoteTimer = 0;
  bufferedPlayer.airJumpsLeft = 0;
  bufferedPlayer.position = { x: 0, y: 2.08, z: 36 };
  bufferedPlayer.prevPosition = { ...bufferedPlayer.position };
  bufferedPlayer.velocity = { x: 0, y: -8, z: 0 };

  // Press jump slightly before touching deck, then land on next tick
  sim.movement.step(
    bufferedPlayer,
    { ...NEUTRAL_MOVE_INPUT, jumpPressed: true, jumpHeld: true },
    BALANCE.sim.fixedDt,
    2,
  );
  const landedJump = sim.movement.step(
    bufferedPlayer,
    { ...NEUTRAL_MOVE_INPUT, jumpHeld: true },
    BALANCE.sim.fixedDt,
    3,
  );
  assert.equal(landedJump.jumped, true);
  assert.ok(bufferedPlayer.velocity.y > 9);
  sim.dispose();
});

test('power slide boosts speed and slide-hop preserves extra forward momentum', () => {
  const sim = createTestSimulation({ seed: 103, startMode: 'direct' });
  const p = sim.player;
  p.velocity = { x: 0, y: 0, z: -14 };

  const slideRes = sim.movement.step(
    p,
    { ...NEUTRAL_MOVE_INPUT, forward: 1, slideHeld: true, slideJustPressed: true },
    BALANCE.sim.fixedDt,
    1,
  );
  assert.equal(slideRes.slideStarted, true);
  assert.equal(p.sliding, true);
  const slideSpeed = vecLength(p.velocity);
  assert.ok(slideSpeed >= BALANCE.movement.slideMinEntrySpeed - 1);

  const hopRes = sim.movement.step(
    p,
    { ...NEUTRAL_MOVE_INPUT, forward: 1, slideHeld: true, jumpPressed: true, jumpHeld: true },
    BALANCE.sim.fixedDt,
    2,
  );
  assert.equal(hopRes.jumped, true);
  assert.ok(Math.hypot(p.velocity.x, p.velocity.z) > slideSpeed);
  sim.dispose();
});

test('humanoid capsule hitbox responds accurately to standing vs sliding height', () => {
  const sim = createTestSimulation({ seed: 104, startMode: 'direct' });
  const standing = sim.createInitialPlayer();
  const hbStand = getPlayerHumanoidHitbox(standing);
  assert.equal(hbStand.height, BALANCE.player.standHeight);
  assert.equal(
    testSphereVsHumanoidHitbox(
      { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y + 1.55, z: PLAYER_SPAWN.z },
      0.25,
      standing,
    ),
    true,
  );

  const sliding = sim.createInitialPlayer();
  sliding.sliding = true;
  const hbSlide = getPlayerHumanoidHitbox(sliding);
  assert.equal(hbSlide.height, BALANCE.player.slideHeight);
  assert.equal(
    testSphereVsHumanoidHitbox(
      { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y + 1.65, z: PLAYER_SPAWN.z },
      0.2,
      sliding,
    ),
    false,
  );
  sim.dispose();
});

test('pendulum web-swing constraint clamps distance and redirects downward velocity tangentially', () => {
  const anchor = { x: 0, y: 24, z: 0 };
  const ropeLength = 14;
  const pos = { x: 0, y: 7, z: 6 };
  const vel = { x: 0, y: -12, z: -4 };

  const result = applyPendulumConstraint(pos, vel, anchor, ropeLength, { x: 0, y: 0, z: -1 }, 0.016);
  const torsoDist = Math.hypot(
    result.position.x - anchor.x,
    result.position.y + 1.1 - anchor.y,
    result.position.z - anchor.z,
  );
  assert.ok(torsoDist <= ropeLength + 0.05);
  assert.ok(result.velocity.z < -4);
  assert.ok(result.tension > 0);
});

test('findBestSwingAnchorWithLos locates elevated anchor in forward view cone', () => {
  const spatial = new SpatialIndex(WORLD_DEFINITION.solids);
  const eye = { x: 0, y: 4, z: 36 };
  const lookForwardUp = { x: 0, y: 0.45, z: -0.89 };
  const anchor = findBestSwingAnchorWithLos(eye, lookForwardUp, SWING_ANCHORS, spatial);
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
    radius: BALANCE.portal.radius,
  };
  const wallPortal: PortalState = {
    color: 'orange',
    active: true,
    position: { x: 0, y: 12, z: -20 },
    normal: { x: 0, y: 0, z: 1 },
    up: { x: 0, y: 1, z: 0 },
    radius: BALANCE.portal.radius,
  };

  assert.equal(
    isCrossingPortalSwept(
      { x: 0, y: 2.3, z: 10 },
      { x: 0, y: 2.3, z: 10 },
      { x: 0, y: -24, z: 0 },
      floorPortal,
    ).crossing,
    true,
  );
  const out = computePortalTeleportRigid(
    { x: 0, y: 2, z: 10 },
    { x: 0, y: -24, z: 0 },
    0,
    floorPortal,
    wallPortal,
  );
  assert.ok(vecLength(out.velocity) >= 24);
  assert.ok(out.velocity.z > 18);
  assert.equal(out.flung, true);

  // Reverse traversal (entering wall portal moving -Z exits floor portal upward +Y)
  assert.equal(
    isCrossingPortalSwept(
      { x: 0, y: 12, z: -19.5 },
      { x: 0, y: 12, z: -19.5 },
      { x: 0, y: 0, z: -20 },
      wallPortal,
    ).crossing,
    true,
  );
  const rev = computePortalTeleportRigid(
    { x: 0, y: 12, z: -19.5 },
    { x: 0, y: 0, z: -20 },
    0,
    wallPortal,
    floorPortal,
  );
  assert.ok(rev.velocity.y > 16);

  // Portal overlap validation rejects placing right on top of the other portal
  assert.equal(validatePortalSeparation({ x: 0.5, y: 2, z: 10 }, floorPortal), false);
  assert.equal(validatePortalSeparation({ x: 6, y: 2, z: 10 }, floorPortal), true);
});

test('wall-run engages next to chevron billboard and wall-kick launches diagonally', () => {
  const sim = createTestSimulation({ seed: 105, startMode: 'direct' });
  const p = sim.player;
  p.position = { x: 14.2, y: 5.5, z: 22 };
  p.prevPosition = { ...p.position };
  p.velocity = { x: 0, y: 0.5, z: -12 };
  p.grounded = false;
  p.coyoteTimer = 0;

  sim.movement.step(p, { ...NEUTRAL_MOVE_INPUT, forward: 1 }, 0.016, 1);
  assert.equal(p.wallRunning, true);
  assert.equal(p.wallNormal.x, -1);

  const kick = sim.movement.step(
    p,
    { ...NEUTRAL_MOVE_INPUT, forward: 1, jumpPressed: true, jumpHeld: true },
    0.016,
    2,
  );
  assert.equal(kick.wallKicked, true);
  assert.ok(p.velocity.x < -8);
  assert.ok(p.velocity.y > 10);
  sim.dispose();
});

test('high-speed motion is clamped safely to BALANCE.movement.maxSpeedCap', () => {
  const sim = createTestSimulation({ seed: 106, startMode: 'direct' });
  const p = sim.player;
  p.grounded = false;
  p.velocity = { x: 60, y: 40, z: -60 };
  sim.movement.step(p, NEUTRAL_MOVE_INPUT, BALANCE.sim.fixedDt, 1);
  assert.ok(vecLength(p.velocity) <= BALANCE.movement.maxSpeedCap + 0.01);
  sim.dispose();
});

test('SpatialIndex line-of-sight and selectValidatedSpawnPoint work deterministically', () => {
  const spatial = new SpatialIndex(WORLD_DEFINITION.solids);
  const nav = new NavigationGraph(WORLD_DEFINITION, spatial);
  const rng = new SeededRng(4242);

  // Unobstructed LOS across South Bridge
  assert.equal(
    spatial.hasLineOfSight({ x: 0, y: 5, z: 32 }, { x: 0, y: 5, z: 6 }),
    true,
  );
  // Blocked LOS through left Central Spire Pillar (cx=-6.8, y=2..30, z=-2)
  assert.equal(
    spatial.hasLineOfSight({ x: -6.8, y: 10, z: 12 }, { x: -6.8, y: 10, z: -16 }),
    false,
  );

  // Validated spawn never places an enemy directly on top of the player
  const groundSpawns = WORLD_DEFINITION.spawnPoints.filter((s) => s.kind === 'ground');
  const playerPos = groundSpawns[0].position;
  const chosen = selectValidatedSpawnPoint('ground', playerPos, WORLD_DEFINITION, spatial, nav, rng);
  const dist = Math.hypot(chosen.x - playerPos.x, chosen.z - playerPos.z);
  assert.ok(dist >= BALANCE.ai.spawnMinSafeDist);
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
  assert.equal(BALANCE.waves.length, 10);
  assert.equal(BALANCE.waves[9].isBossWave, true);
  assert.equal(BALANCE.waves[9].roster[0], 'boss');
  assert.ok(BALANCE.waves[9].roster.length > 1, 'Wave 10 must include elite escorts alongside KAZE-ZERO');
  assert.equal(BALANCE.tutorial.stages.length, 7);

  for (let i = 1; i < BALANCE.waves.length; i++) {
    assert.ok(
      BALANCE.waves[i].enemyHpScale > BALANCE.waves[i - 1].enemyHpScale,
      `Wave ${i + 1} HP scale must strictly exceed Wave ${i}`,
    );
    assert.ok(
      BALANCE.waves[i].enemyDamageScale > BALANCE.waves[i - 1].enemyDamageScale,
      `Wave ${i + 1} damage scale must strictly exceed Wave ${i}`,
    );
    assert.ok(
      BALANCE.waves[i].enemyFireRateScale > BALANCE.waves[i - 1].enemyFireRateScale,
      `Wave ${i + 1} fire rate scale must strictly exceed Wave ${i}`,
    );
  }

  // Verify live StyleSystem + ScoreSystem Portal Swing tier & scoring
  const sim = createTestSimulation({ seed: 107, startMode: 'direct' });
  const events = new EventBus();
  const style = new StyleSystem(events);
  const p = sim.player;
  p.grounded = false;
  p.swinging = true;
  p.postPortalTimer = 2.0;
  p.velocity = { x: 0, y: 5, z: -24 };
  style.step(p, 0.05, 1);

  const spec = style.getActiveSpec();
  assert.equal(spec.label, 'PORTAL SWING');
  assert.equal(spec.scoreMult, 3.0);
  assert.equal(spec.damageMult, 1.5);

  const shotCtx = style.captureShotContext(p);
  const baseKill = computeKillScore({
    archetype: 'strider',
    shotContext: null,
    portalAssisted: false,
    weakpointKill: false,
  });
  const styledKill = computeKillScore({
    archetype: 'strider',
    shotContext: shotCtx,
    portalAssisted: false,
    weakpointKill: false,
  });
  assert.ok(styledKill > baseKill * 2.5);

  style.dispose();
  sim.dispose();
});
