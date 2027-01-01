import test from 'node:test';
import assert from 'node:assert/strict';
import { BALANCE } from '../../src/game/core/balance';
import { EventBus } from '../../src/game/core/EventBus';
import { HudBridge, INITIAL_HUD_SNAPSHOT } from '../../src/game/presentation/HudBridge';
import { computeUnifiedDamage } from '../../src/game/sim/combat/DamageSystem';
import { StyleSystem } from '../../src/game/sim/combat/StyleSystem';
import { AttackDirector } from '../../src/game/sim/enemies/AttackDirector';
import { createTestSimulation } from '../../src/game/sim/Simulation';

test('unified damage pipeline resolves modifiers in exact order and distinguishes weakpoint crits from style boost', () => {
  const base = BALANCE.weapon.baseDamage; // 28

  // 1. Aegis front shield deflection (x0.3)
  const shieldHit = computeUnifiedDamage({
    baseDamage: base,
    archetype: 'aegis',
    hitVolume: 'shield',
    isRecovering: false,
    bossPhase2: false,
    shotContext: null,
    portalPassed: false,
  });
  assert.equal(shieldHit.finalDamage, Math.round(28 * 0.3));
  assert.equal(shieldHit.deflected, true);
  assert.equal(shieldHit.weakpointCrit, false);

  // 2. Aegis rear weakpoint with Wallrun shot context (28 * 1.25 * 2.0 = 70)
  const weakpointHit = computeUnifiedDamage({
    baseDamage: base,
    archetype: 'aegis',
    hitVolume: 'weakpoint',
    isRecovering: false,
    bossPhase2: false,
    shotContext: {
      tier: 'WALLRUN',
      scoreMult: 1.8,
      damageMult: 1.25,
      label: 'WALLRUN',
      accent: 'cyan',
      speedAtFire: 18,
      chainAtFire: 2,
      airborne: true,
      swinging: false,
      wallRunning: true,
      sliding: false,
      postPortal: false,
      ropeThreaded: false,
    },
    portalPassed: false,
  });
  assert.equal(weakpointHit.finalDamage, 70);
  assert.equal(weakpointHit.weakpointCrit, true);
  assert.equal(weakpointHit.styleBoosted, true);

  // 3. Ordinary body shot with Airborne style boost: styleBoosted=true, weakpointCrit=false!
  const styleOnlyHit = computeUnifiedDamage({
    baseDamage: base,
    archetype: 'strider',
    hitVolume: 'body',
    isRecovering: false,
    bossPhase2: false,
    shotContext: {
      tier: 'AIRBORNE',
      scoreMult: 1.4,
      damageMult: 1.15,
      label: 'AIRBORNE',
      accent: 'white',
      speedAtFire: 14,
      chainAtFire: 1,
      airborne: true,
      swinging: false,
      wallRunning: false,
      sliding: false,
      postPortal: false,
      ropeThreaded: false,
    },
    portalPassed: false,
  });
  assert.equal(styleOnlyHit.finalDamage, Math.round(28 * 1.15));
  assert.equal(styleOnlyHit.weakpointCrit, false);
  assert.equal(styleOnlyHit.styleBoosted, true);

  // 4. Boss Phase 2 recovery vulnerability + phase 2 armor (28 * 1.0 * 1.0 * (1.35 * 0.9))
  const bossRecoverP2 = computeUnifiedDamage({
    baseDamage: base,
    archetype: 'boss',
    hitVolume: 'core',
    isRecovering: true,
    bossPhase2: true,
    shotContext: null,
    portalPassed: false,
  });
  assert.equal(bossRecoverP2.finalDamage, Math.round(28 * 1.35 * 0.9));
  assert.equal(bossRecoverP2.weakpointCrit, true);
});

test('StyleSystem expires Airborne cleanly after landing + grace and increments chain only on distinct actions', () => {
  const sim = createTestSimulation({ seed: 42, startMode: 'direct' });
  const events = new EventBus();
  const style = new StyleSystem(events);
  const p = sim.player;

  // Airborne at speed 15 -> AIRBORNE tier
  p.grounded = false;
  p.velocity = { x: 0, y: 4, z: -15 };
  style.step(p, 0.05, 1);
  assert.equal(style.state.tier, 'AIRBORNE');

  // Land at low speed: holds briefly during 0.35s grace, then drops cleanly to NONE
  p.grounded = true;
  p.velocity = { x: 0, y: 0, z: 0 };
  style.step(p, 0.2, 2);
  assert.equal(style.state.tier, 'AIRBORNE', 'Grace should still hold at 0.20s');
  style.step(p, 0.2, 3);
  assert.equal(style.state.tier, 'NONE', 'Airborne must expire cleanly after landing + 0.35s grace');

  // Repeated identical action does NOT farm chain; distinct actions DO increment chain
  events.emit({ type: 'player.mode_changed', tick: 4, from: 'SPRINT', to: 'SLIDE', speed: 18 });
  events.flushSim();
  assert.equal(style.state.chain, 1);

  events.emit({ type: 'player.mode_changed', tick: 5, from: 'SPRINT', to: 'SLIDE', speed: 18 });
  events.flushSim();
  assert.equal(style.state.chain, 1, 'Repeating same action must not increment chain');

  events.emit({ type: 'player.mode_changed', tick: 6, from: 'AIR', to: 'WALLRUN', speed: 18 });
  events.flushSim();
  assert.equal(style.state.chain, 2, 'Distinct traversal action within 1.5s increments chain');

  // Prolonged grounded non-sprint (>= 0.6s) resets chain cleanly
  style.step(p, 0.65, 7);
  assert.equal(style.state.chain, 0);

  style.dispose();
  sim.dispose();
});

test('AttackDirector enforces simultaneous token cap, auto-expires stale tokens, and isolates boss budget', () => {
  const dir = new AttackDirector();
  dir.setMaxTokens(2);

  assert.ok(dir.tryAcquire(1, 'bolt', 0.5, 1.0, false) !== null);
  assert.ok(dir.tryAcquire(2, 'dash', 0.5, 1.0, false) !== null);
  assert.equal(dir.tryAcquire(3, 'rail', 0.5, 1.0, false), null, '3rd standard enemy must be blocked at cap 2');

  // Boss has dedicated budget and is never starved by standard enemies
  assert.ok(dir.tryAcquire(99, 'boss_slash', 0.8, 1.0, true) !== null);
  assert.equal(dir.getActiveStandardCount(), 2);

  // Stale tokens auto-expire after duration + extra TTL (0.5 + 0.5 = 1.0s => t = 2.0)
  const expired = dir.step(2.05);
  assert.ok(expired.includes(1) && expired.includes(2));
  assert.equal(dir.getActiveStandardCount(), 0);
  assert.ok(dir.tryAcquire(3, 'rail', 0.5, 2.1, false) !== null);
});

test('all four enemy archetypes and boss satisfy minimum telegraph and recovery fairness standards', () => {
  assert.ok(BALANCE.archetypes.strider.minTelegraph >= 0.5);
  assert.ok(BALANCE.archetypes.strider.recoveryDuration >= 0.35);
  assert.ok(BALANCE.archetypes.aegis.minTelegraph >= 0.65);
  assert.ok(BALANCE.archetypes.aegis.recoveryDuration >= 0.85);
  assert.ok(BALANCE.archetypes.viper.minTelegraph >= 0.5);
  assert.ok(BALANCE.archetypes.viper.recoveryDuration >= 0.5);
  assert.ok(BALANCE.archetypes.sniper.minTelegraph >= 0.8);
  assert.ok(BALANCE.archetypes.sniper.recoveryDuration >= 0.8);
  assert.ok(BALANCE.ai.bossTelegraphSlash >= 0.75);
  assert.ok(BALANCE.ai.bossTelegraphSkyBeam >= 0.9);
  assert.ok(BALANCE.ai.bossRecoverPhase2 >= 0.85);
});

test('10-wave AI bot escalation ramps monotonically to near-impossible Wave 10 Omega Singularity', () => {
  assert.equal(BALANCE.waves.length, 10);

  for (let i = 1; i < BALANCE.waves.length; i++) {
    const prev = BALANCE.waves[i - 1];
    const curr = BALANCE.waves[i];
    assert.ok(curr.enemyHpScale > prev.enemyHpScale, `W${i + 1} HP scale must exceed W${i}`);
    assert.ok(curr.enemyDamageScale > prev.enemyDamageScale, `W${i + 1} damage scale must exceed W${i}`);
    assert.ok(curr.enemyFireRateScale > prev.enemyFireRateScale, `W${i + 1} fire rate scale must exceed W${i}`);
    assert.ok(curr.maxAttackTokens >= prev.maxAttackTokens, `W${i + 1} attack tokens must not drop`);
  }

  const wave10 = BALANCE.waves[9];
  assert.equal(wave10.isBossWave, true);
  assert.equal(wave10.roster[0], 'boss');
  assert.ok(wave10.roster.length >= 10, 'Wave 10 must include elite escort swarm alongside KAZE-ZERO');
  assert.ok(wave10.enemyHpScale >= 3.0);
  assert.ok(wave10.enemyDamageScale >= 2.2);
  assert.ok(wave10.maxAttackTokens >= 8);
  assert.equal(wave10.bossHpScale, 1.5);
});

test('HudBridge emits contextual tactical ability pop-ups, auto-dismisses on ability use, and suppresses in tutorial', () => {
  const sim = createTestSimulation({ seed: 2026, startMode: 'direct' });
  const bridge = new HudBridge(sim.events);
  const meta = {
    bestScore: 0,
    pointerLocked: true,
    gamepadConnected: false,
    muted: false,
    mapOpen: false,
    perf: INITIAL_HUD_SNAPSHOT.perf,
  };

  // Advance past Wave 1 intro banner into active Combat
  sim.stepTicks(360);
  bridge.tickVisualTimers(3.0, sim);

  // 1. Aegis shield deflect -> triggers Portal/Flank pop-up
  sim.events.emit({
    type: 'enemy.deflected',
    tick: sim.tick,
    enemyId: 1,
    archetype: 'aegis',
    reason: 'shield',
    hitPosition: { x: 0, y: 2, z: 0 },
  });
  sim.events.flushSim();
  sim.events.drainPresentation();
  const snapAegis = bridge.buildSnapshot(sim, meta);
  assert.ok(snapAegis.abilityTip !== null, 'Aegis shield deflection must trigger a tactical pop-up');
  assert.equal(snapAegis.abilityTip?.abilityKey, 'aegis_flank');

  // Placing a portal dismisses the Aegis flank pop-up immediately
  sim.events.emit({
    type: 'portal.placed',
    tick: sim.tick,
    color: 'blue',
    position: { x: 0, y: 3, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    byPlayer: true,
  });
  sim.events.flushSim();
  sim.events.drainPresentation();
  assert.equal(bridge.buildSnapshot(sim, meta).abilityTip, null, 'Using portal must auto-dismiss aegis_flank tip');

  // 2. Sniper laser telegraph -> triggers Sniper Break pop-up, dismissed on SLIDE
  sim.events.emit({
    type: 'enemy.telegraph_started',
    tick: sim.tick,
    enemyId: 2,
    archetype: 'sniper',
    attack: 'rail',
    origin: { x: 0, y: 4, z: -20 },
    targetPos: { x: 0, y: 2, z: 0 },
  });
  sim.events.flushSim();
  sim.events.drainPresentation();
  const snapSniper = bridge.buildSnapshot(sim, meta);
  assert.equal(snapSniper.abilityTip?.abilityKey, 'sniper_break');

  sim.events.emit({
    type: 'player.mode_changed',
    tick: sim.tick,
    from: 'SPRINT',
    to: 'SLIDE',
    speed: 19,
  });
  sim.events.flushSim();
  sim.events.drainPresentation();
  assert.equal(bridge.buildSnapshot(sim, meta).abilityTip, null, 'Entering SLIDE must auto-dismiss sniper_break tip');

  // 3. Tutorial mode suppresses ability pop-ups cleanly
  const tutSim = createTestSimulation({ seed: 2027, startMode: 'training' });
  const tutBridge = new HudBridge(tutSim.events);
  tutSim.events.emit({
    type: 'enemy.deflected',
    tick: tutSim.tick,
    enemyId: 3,
    archetype: 'aegis',
    reason: 'shield',
    hitPosition: { x: 0, y: 2, z: 0 },
  });
  tutSim.events.flushSim();
  tutSim.events.drainPresentation();
  assert.equal(tutBridge.buildSnapshot(tutSim, meta).abilityTip, null, 'Tutorial must suppress combat ability pop-ups');

  tutBridge.dispose();
  tutSim.dispose();
  bridge.dispose();
  sim.dispose();
});
