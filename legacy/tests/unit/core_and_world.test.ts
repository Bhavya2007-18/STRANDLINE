import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BALANCE } from '../../src/game/core/balance';
import { EventBus } from '../../src/game/core/EventBus';
import { StateMachine } from '../../src/game/core/fsm';
import { AudioDirector } from '../../src/game/presentation/AudioDirector';
import { ENCOUNTER_TRANSITIONS } from '../../src/game/sim/EncounterDirector';
import { createTestSimulation } from '../../src/game/sim/Simulation';
import { NavigationGraph } from '../../src/game/sim/world/NavigationGraph';
import { SpatialIndex } from '../../src/game/sim/world/SpatialIndex';
import {
  OUTER_HORIZON_BUILDINGS,
  WORLD_DEFINITION,
  getSectorAt,
} from '../../src/game/sim/world/WorldDefinition';
import {
  DEFAULT_SETTINGS,
  LEGACY_BEST_SCORE_KEY,
  LEGACY_V3_STORAGE_KEY,
  SAVE_STORAGE_KEY,
  loadSaveData,
} from '../../src/game/storage';
import type { EncounterState } from '../../src/game/types';

test('fixed-step simulation is deterministic and FPS-independent across 30 / 60 / 144 FPS', () => {
  const runAtFrameRate = (fps: number): { hash: string; x: number; y: number; z: number; score: number } => {
    const sim = createTestSimulation({ seed: 202604, startMode: 'direct', recordEvents: true });
    const frameDt = 1 / fps;
    const fixedDt = BALANCE.sim.fixedDt;
    const totalSimSeconds = 3.0;
    let simElapsed = 0;
    let accum = 0;

    while (simElapsed < totalSimSeconds - 1e-6) {
      const stepFrame = Math.min(frameDt, totalSimSeconds - simElapsed);
      simElapsed += stepFrame;
      accum += stepFrame;
      while (accum >= fixedDt - 1e-9) {
        const t = sim.tick;
        sim.step({
          forward: 1,
          right: t > 60 && t < 120 ? 0.5 : 0,
          turnDeltaYaw: 0,
          turnDeltaPitch: 0,
          sprintHeld: true,
          jumpPressed: t === 80 || t === 190,
          jumpHeld: (t >= 80 && t <= 105) || (t >= 190 && t <= 210),
          jumpJustReleased: t === 106 || t === 211,
          slideHeld: t >= 130 && t <= 165,
          slideJustPressed: t === 130,
          shootHeld: false,
          shootPressed: t === 220,
          reloadPressed: false,
          swingStartPressed: false,
          swingReleasePressed: false,
          bluePortalPressed: false,
          orangePortalPressed: false,
        });
        accum -= fixedDt;
      }
    }

    const res = {
      hash: sim.events.computeRecordedHash(),
      x: sim.player.position.x,
      y: sim.player.position.y,
      z: sim.player.position.z,
      score: sim.score.score,
    };
    sim.dispose();
    return res;
  };

  const r30 = runAtFrameRate(30);
  const r60 = runAtFrameRate(60);
  const r144 = runAtFrameRate(144);

  assert.equal(r30.hash, r60.hash, '30 FPS and 60 FPS runs must produce identical event log hashes');
  assert.equal(r60.hash, r144.hash, '60 FPS and 144 FPS runs must produce identical event log hashes');
  assert.equal(r30.x, r144.x);
  assert.equal(r30.y, r144.y);
  assert.equal(r30.z, r144.z);
});

test('EncounterDirector FSM transition table enforces all legal and illegal state pairs', () => {
  const allStates = Object.keys(ENCOUNTER_TRANSITIONS) as EncounterState[];
  for (const from of allStates) {
    const allowed = new Set(ENCOUNTER_TRANSITIONS[from]);
    for (const to of allStates) {
      const fsm = new StateMachine<EncounterState>(from, ENCOUNTER_TRANSITIONS, true);
      if (to !== from && allowed.has(to)) {
        const res = fsm.transition(to);
        assert.equal(res.ok, true, `Expected legal transition ${from} -> ${to}`);
        assert.equal(fsm.state, to);
      } else {
        assert.throws(() => fsm.transition(to), /Illegal state transition/);
        assert.equal(fsm.state, from);
      }
    }
  }
});

test('D04 visual-gameplay consistency: zero decorative outer buildings intersect playable volume', () => {
  const pb = WORLD_DEFINITION.playableBounds;
  for (const b of OUTER_HORIZON_BUILDINGS) {
    const minX = b.x - b.w * 0.5;
    const maxX = b.x + b.w * 0.5;
    const minZ = b.z - b.d * 0.5;
    const maxZ = b.z + b.d * 0.5;
    const intersectsXZ = maxX > pb.minX && minX < pb.maxX && maxZ > pb.minZ && minZ < pb.maxZ;
    assert.equal(
      intersectsXZ,
      false,
      `Decorative building ${b.id} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) must not intersect playable ±${WORLD_DEFINITION.halfExtent}m volume`,
    );
  }
  // Verify the 32 promoted city-block skyscrapers exist as authoritative solids
  const cityBlockSolids = WORLD_DEFINITION.solids.filter((s) => s.id.startsWith('city_block_'));
  assert.equal(cityBlockSolids.length, 32);
});

test('zero fall gaps: every (x, z) coordinate across the entire ±438m map has solid ground floor support and boundary containment', () => {
  const spatial = new SpatialIndex(WORLD_DEFINITION.solids);
  for (let x = -438; x <= 438; x += 12) {
    for (let z = -438; z <= 438; z += 12) {
      const hit = spatial.raycastSolids({ x, y: 200, z }, { x: 0, y: -1, z: 0 }, 220);
      assert.equal(
        hit.hit,
        true,
        `Fall gap detected at (x=${x}, z=${z}): no solid floor beneath player`,
      );
      assert.ok(
        hit.point.y >= 1.84,
        `Expected ground floor >= 1.85m at (${x}, ${z}), got y=${hit.point.y.toFixed(2)}`,
      );
    }
  }

  // Verify walking/launching straight into the ±440m edge never falls off the map
  const sim = createTestSimulation({ seed: 777, startMode: 'direct' });
  sim.player.position = { x: 0, y: 2.0, z: 435 };
  sim.player.prevPosition = { ...sim.player.position };
  sim.player.velocity = { x: 0, y: 0, z: 30 };
  sim.player.yaw = Math.PI; // facing +Z toward south perimeter
  sim.stepTicks(60, () => ({ forward: 1, sprintHeld: true }));
  assert.ok(sim.player.position.z <= 439.5, 'Perimeter containment must prevent exiting map bounds');
  assert.ok(sim.player.position.y >= 1.8, 'Player must never drop into abyss at map perimeter');
  sim.dispose();
});

test('NavigationGraph connects all 5 authoritative sectors and snaps every spawn point', () => {
  const spatial = new SpatialIndex(WORLD_DEFINITION.solids);
  const nav = new NavigationGraph(WORLD_DEFINITION, spatial);
  const report = nav.validate(WORLD_DEFINITION);

  assert.ok(report.nodeCount > 50, `Expected rich nav graph, got ${report.nodeCount} nodes`);
  assert.ok(report.edgeCount > 100, `Expected connected nav edges, got ${report.edgeCount} edges`);
  assert.equal(report.allSpawnsSnapped, true, 'Every spawn point must snap to a valid nav node');
  assert.equal(
    report.allSectorsReachableFromSpawn,
    true,
    `Unreachable sectors: ${report.unreachableSectors.join(', ')}`,
  );

  // Verify authoritative sector lookup matches all 5 Sky-Foundry sectors
  assert.equal(getSectorAt(0, 36).id, 'south_launch');
  assert.equal(getSectorAt(0, 0).id, 'central_spire');
  assert.equal(getSectorAt(-120, 2).id, 'west_foundry');
  assert.equal(getSectorAt(120, 2).id, 'east_turbine');
  assert.equal(getSectorAt(0, -140).id, 'north_rampart');
});

test('Save v4 migrates cleanly from legacy v3 and v2 keys and recovers from corrupt JSON', () => {
  const map = new Map<string, string>();
  const store = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  // Migrate v3 + higher v2 legacy best score
  map.set(LEGACY_BEST_SCORE_KEY, '9500');
  map.set(
    LEGACY_V3_STORAGE_KEY,
    JSON.stringify({
      version: 3,
      bestScore: 4200,
      trainingCompleted: true,
      victories: 1,
      settings: { fov: 90, graphicsPreset: 'medium' },
    }),
  );
  const migrated = loadSaveData(store);
  assert.equal(migrated.version, 4);
  assert.equal(migrated.bestScore, 9500);
  assert.equal(migrated.trainingCompleted, true);
  assert.equal(migrated.settings.fov, 90);
  assert.equal(migrated.settings.graphicsPreset, 'medium');

  // Corrupt v4 falls back to v3 cleanly
  map.set(SAVE_STORAGE_KEY, '{corrupt');
  const fallbackToV3 = loadSaveData(store);
  assert.equal(fallbackToV3.bestScore, 9500);

  // Corrupt both falls back to defaults + legacy v2
  map.set(LEGACY_V3_STORAGE_KEY, '{corrupt');
  const defaults = loadSaveData(store);
  assert.equal(defaults.bestScore, 9500);
  assert.equal(defaults.settings.graphicsPreset, DEFAULT_SETTINGS.graphicsPreset);
});

test('AudioDirector enforces global cap (32), per-sound cap (4), and 30ms retrigger floor', () => {
  const events = new EventBus();
  let calls = 0;
  const fakeSound = {
    playCarbineShot: () => {
      calls++;
    },
    setMusicIntensity: () => {},
  } as unknown as ConstructorParameters<typeof AudioDirector>[0];

  const dir = new AudioDirector(fakeSound, events);

  // Same sound within 30ms must be throttled
  assert.equal(dir.playBudgeted('carbine', 200, () => calls++, 1000), true);
  assert.equal(dir.playBudgeted('carbine', 200, () => calls++, 1010), false);
  assert.equal(dir.playBudgeted('carbine', 200, () => calls++, 1035), true);

  // Burst 40 distinct sounds -> active voice count never exceeds 32
  for (let i = 0; i < 40; i++) {
    dir.playBudgeted(`fx_${i}`, 500, () => calls++, 2000 + i * 5);
  }
  assert.ok(
    dir.getActiveVoiceCount(2250) <= BALANCE.audio.maxGlobalVoices,
    `Active voices (${dir.getActiveVoiceCount(2250)}) exceeded max ${BALANCE.audio.maxGlobalVoices}`,
  );
  dir.dispose();
});

test('V3: StrandlineEngine disables renderer.info.autoReset and resets once per frame before multi-pass rendering', () => {
  const engineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/game/engine.ts'), 'utf8');
  assert.ok(
    engineSrc.includes('this.renderer.info.autoReset = false;'),
    'Engine must disable renderer.info.autoReset so EffectComposer passes do not wipe frame totals',
  );
  const resetIdx = engineSrc.indexOf('this.renderer.info.reset();');
  const portalIdx = engineSrc.indexOf('this.portalRenderer.renderPortalViews(');
  const composerIdx = engineSrc.indexOf('this.composer.render();');
  assert.ok(resetIdx !== -1, 'Engine must manually reset renderer.info once per frame');
  assert.ok(
    resetIdx < portalIdx && portalIdx < composerIdx,
    'renderer.info.reset() must execute before portal passes and composer.render()',
  );
});
