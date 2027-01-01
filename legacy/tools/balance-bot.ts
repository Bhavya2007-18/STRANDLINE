import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BALANCE } from '../src/game/core/balance';
import { clamp, wrapAngle } from '../src/game/core/math';
import { Simulation } from '../src/game/sim/Simulation';
import { NEUTRAL_INTENT, type InputIntent, type Vec3 } from '../src/game/types';

export type CombatBotKind = 'still' | 'strafe' | 'sprint' | 'hop' | 'swing';
export type BotKind = CombatBotKind | 'camper';

export interface CombatBotTrialResult {
  readonly bot: CombatBotKind;
  readonly wave: number;
  readonly seed: number;
  readonly durationSec: number;
  readonly attacksExecuted: number;
  readonly playerDamagedEvents: number;
  readonly hitsPerAttackPct: number;
  readonly totalDamage: number;
  readonly damagePerMin: number;
  readonly avgSpeed: number;
  readonly grappleAttachments: number;
}

export interface CombatBotAggregateRow {
  readonly bot: CombatBotKind;
  readonly wave: number;
  readonly seeds: number;
  readonly hitsPerAttackPct: number;
  readonly damagePerMin: number;
  readonly avgSpeed: number;
  readonly attacksPerMin: number;
}

export interface CamperWaveTrialResult {
  readonly wave: number;
  readonly seed: number;
  readonly maxDurationSec: number;
  readonly cleared: boolean;
  readonly elapsedSec: number;
  readonly kills: number;
  readonly rosterTotal: number;
  readonly firstSpawnsTotal: number;
  readonly firstSpawnsOutOfDetect: number;
  readonly firstSpawnsOutOfDetectPct: number;
  readonly idleNoTargetPct: number;
  readonly timeToFirstSightSec: number | null;
}

export interface CamperWaveAggregateRow {
  readonly wave: number;
  readonly seeds: number;
  readonly clearRatePct: number;
  readonly avgElapsedSec: number;
  readonly firstSpawnsOutOfDetectPct: number;
  readonly idleNoTargetPct: number;
  readonly avgTimeToFirstSightSec: number | null;
}

export interface BalanceSuiteReport {
  readonly seeds: readonly number[];
  readonly combatDurationSec: number;
  readonly camperMaxSec: number;
  readonly c1Waves: readonly number[];
  readonly c2Waves: readonly number[];
  readonly c1Rows: readonly CombatBotAggregateRow[];
  readonly c2Rows: readonly CamperWaveAggregateRow[];
}

export const DEFAULT_SEEDS = [101, 202, 303, 404, 505] as const;

interface BotRuntimeState {
  swingTicks: number;
  releaseCooldownTicks: number;
  lastReleasedAnchorId: string | null;
}

function aimDeltasToward(
  eye: Readonly<Vec3>,
  target: Readonly<Vec3>,
  currentYaw: number,
  currentPitch: number,
): { turnDeltaYaw: number; turnDeltaPitch: number; dist: number } {
  const dx = target.x - eye.x;
  const dy = target.y - eye.y;
  const dz = target.z - eye.z;
  const dist = Math.hypot(dx, dy, dz) || 1;
  const targetYaw = Math.atan2(-dx, -dz);
  const targetPitch = clamp(Math.asin(clamp(dy / dist, -1, 1)), -Math.PI * 0.46, Math.PI * 0.46);
  return {
    turnDeltaYaw: wrapAngle(targetYaw - currentYaw),
    turnDeltaPitch: targetPitch - currentPitch,
    dist,
  };
}

function pickSwingAnchorForBot(
  sim: Simulation,
  eye: Readonly<Vec3>,
  avoidId: string | null,
): { id: string; pos: Vec3 } | null {
  let best: { id: string; pos: Vec3 } | null = null;
  let bestScore = -Infinity;
  const anchors = sim.world.anchors;

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (avoidId && a.id === avoidId) continue;
    const dx = a.x - eye.x;
    const dy = a.y - eye.y;
    const dz = a.z - eye.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 10 || dist > BALANCE.swing.maxRange - 4) continue;
    if (dy < 3.5) continue;

    // Score prefers 20-48m elevated anchors visible from the player's eye
    const distScore = 1 - Math.abs(dist - 30) / 70;
    const heightScore = Math.min(dy / 26, 1) * 0.4;
    const score = distScore + heightScore;
    if (score <= bestScore) continue;

    if (!sim.spatial.hasLineOfSight(eye, a)) continue;
    bestScore = score;
    best = { id: a.id, pos: { x: a.x, y: a.y, z: a.z } };
  }
  return best;
}

function findBestVisibleEnemy(
  sim: Simulation,
  eye: Readonly<Vec3>,
): { targetPos: Vec3; dist: number } | null {
  let bestPos: Vec3 | null = null;
  let bestDist = Infinity;

  for (let i = 0; i < sim.enemies.enemies.length; i++) {
    const en = sim.enemies.enemies[i];
    if (!en.alive || en.isTutorialDummy) continue;
    const prof = BALANCE.archetypes[en.archetype];
    const center: Vec3 = {
      x: en.pos.x,
      y: en.pos.y + prof.bodyCenterY,
      z: en.pos.z,
    };
    const dist = Math.hypot(center.x - eye.x, center.y - eye.y, center.z - eye.z);
    if (dist > BALANCE.weapon.maxAimRange || dist >= bestDist) continue;
    if (!sim.spatial.hasLineOfSight(eye, center)) continue;
    bestDist = dist;
    bestPos = center;
  }

  return bestPos ? { targetPos: bestPos, dist: bestDist } : null;
}

export function buildBotIntent(
  bot: BotKind,
  sim: Simulation,
  tickOffset: number,
  state: BotRuntimeState,
): { intent: InputIntent; sawEnemy: boolean } {
  const p = sim.player;
  const eye: Vec3 = { x: p.position.x, y: p.position.y + p.eyeHeight, z: p.position.z };

  if (bot === 'still') {
    return { intent: NEUTRAL_INTENT, sawEnemy: false };
  }

  if (bot === 'strafe') {
    // Switch A/D every 0.75 s (90 ticks at 120 Hz)
    const dir = Math.floor(tickOffset / 90) % 2 === 0 ? 1 : -1;
    return {
      intent: { ...NEUTRAL_INTENT, right: dir },
      sawEnemy: false,
    };
  }

  if (bot === 'sprint') {
    // W + Shift + constant yaw turn (+0.006 rad/tick)
    return {
      intent: {
        ...NEUTRAL_INTENT,
        forward: 1,
        sprintHeld: true,
        turnDeltaYaw: 0.006,
      },
      sawEnemy: false,
    };
  }

  if (bot === 'hop') {
    // Sprint circle + jump every 0.5 s (60 ticks at 120 Hz)
    const phase = tickOffset % 60;
    return {
      intent: {
        ...NEUTRAL_INTENT,
        forward: 1,
        sprintHeld: true,
        turnDeltaYaw: 0.006,
        jumpPressed: phase === 0,
        jumpHeld: phase < 18,
        jumpJustReleased: phase === 18,
      },
      sawEnemy: false,
    };
  }

  if (bot === 'swing') {
    if (state.releaseCooldownTicks > 0) state.releaseCooldownTicks -= 1;
    if (p.swinging) {
      state.swingTicks += 1;
      const shouldLaunch =
        state.swingTicks >= 115 || (state.swingTicks >= 68 && p.velocity.y > 0.8);
      if (shouldLaunch) {
        state.lastReleasedAnchorId = p.swingAnchorId;
        state.releaseCooldownTicks = 60;
        state.swingTicks = 0;
        return {
          intent: {
            ...NEUTRAL_INTENT,
            forward: 1,
            jumpPressed: true,
            jumpHeld: true,
            turnDeltaYaw: 0.004,
          },
          sawEnemy: false,
        };
      }
      return {
        intent: {
          ...NEUTRAL_INTENT,
          forward: 1,
          right: 0.35,
          turnDeltaYaw: 0.004,
        },
        sawEnemy: false,
      };
    }

    state.swingTicks = 0;
    const avoid = state.releaseCooldownTicks > 0 ? state.lastReleasedAnchorId : null;
    const anchor = pickSwingAnchorForBot(sim, eye, avoid) ?? pickSwingAnchorForBot(sim, eye, null);
    if (anchor) {
      const aim = aimDeltasToward(eye, anchor.pos, p.yaw, p.pitch);
      return {
        intent: {
          ...NEUTRAL_INTENT,
          forward: 1,
          sprintHeld: true,
          turnDeltaYaw: aim.turnDeltaYaw,
          turnDeltaPitch: aim.turnDeltaPitch,
          jumpPressed: p.grounded && tickOffset % 30 === 0,
          jumpHeld: !p.grounded && p.velocity.y > 0,
          swingStartPressed: state.releaseCooldownTicks <= 30,
        },
        sawEnemy: false,
      };
    }

    // Fallback sprint-hop until a crane comes into view
    const phase = tickOffset % 60;
    return {
      intent: {
        ...NEUTRAL_INTENT,
        forward: 1,
        sprintHeld: true,
        turnDeltaYaw: 0.012,
        jumpPressed: phase === 0,
        jumpHeld: phase < 18,
      },
      sawEnemy: false,
    };
  }

  // camper: stationary, perfect aim on nearest visible enemy
  const target = findBestVisibleEnemy(sim, eye);
  if (!target) {
    return {
      intent: {
        ...NEUTRAL_INTENT,
        reloadPressed: p.ammo < p.maxAmmo && !p.reloading,
      },
      sawEnemy: false,
    };
  }

  const aim = aimDeltasToward(eye, target.targetPos, p.yaw, p.pitch);
  return {
    intent: {
      ...NEUTRAL_INTENT,
      turnDeltaYaw: aim.turnDeltaYaw,
      turnDeltaPitch: aim.turnDeltaPitch,
      shootHeld: true,
      shootPressed: true,
      reloadPressed: p.ammo === 0 && !p.reloading,
    },
    sawEnemy: true,
  };
}

function bootWaveForTrial(sim: Simulation, waveNumber: number): void {
  const waveIdx = clamp(waveNumber - 1, 0, BALANCE.waves.length - 1);
  sim.applyCommand({ type: 'start_direct' });
  if (waveIdx > 0) {
    sim.enemies.reset();
    sim.encounter.fsm.forceReset('WaveClear');
    sim.encounter.beginWave(waveIdx, sim.tick, sim.player);
    sim.events.flushSim();
  }
  // Advance cleanly through WaveIntro / BossIntro into active combat
  let guard = 0;
  while (
    (sim.encounter.state === 'WaveIntro' || sim.encounter.state === 'BossIntro') &&
    guard++ < 600
  ) {
    if (sim.encounter.state === 'BossIntro') {
      sim.applyCommand({ type: 'skip_cinematic' });
      break;
    }
    sim.step(NEUTRAL_INTENT);
  }
}

/**
 * Runs a single C1 survival/evasion trial for one bot, wave, and seed.
 * Resets HP to 100 every tick while accumulating damage and counting hits per attack.
 */
export function runCombatBotTrial(
  bot: CombatBotKind,
  waveNumber: number,
  seed: number,
  durationSec = 60,
): CombatBotTrialResult {
  const sim = new Simulation({ seed, recordEvents: false, strictFsm: false });
  let attacksExecuted = 0;
  let playerDamagedEvents = 0;
  let totalDamage = 0;
  let grappleAttachments = 0;

  bootWaveForTrial(sim, waveNumber);

  const unsubAttack = sim.events.subscribeSim('enemy.attack_executed', () => {
    attacksExecuted += 1;
  });
  const unsubDmg = sim.events.subscribeSim('player.damaged', (ev) => {
    playerDamagedEvents += 1;
    totalDamage += ev.amount;
  });
  const unsubGrapple = sim.events.subscribeSim('grapple.attached', () => {
    grappleAttachments += 1;
  });

  const totalTicks = Math.max(1, Math.round(durationSec / BALANCE.sim.fixedDt));
  const botState: BotRuntimeState = {
    swingTicks: 0,
    releaseCooldownTicks: 0,
    lastReleasedAnchorId: null,
  };
  let speedSum = 0;

  for (let t = 0; t < totalTicks; t++) {
    // Keep bot alive at 100 HP every tick while accumulating all incoming damage
    sim.player.hp = BALANCE.player.maxHp;
    const { intent } = buildBotIntent(bot, sim, t, botState);
    sim.step(intent);
    sim.player.hp = BALANCE.player.maxHp;
    speedSum += Math.hypot(sim.player.velocity.x, sim.player.velocity.y, sim.player.velocity.z);
  }

  unsubAttack();
  unsubDmg();
  unsubGrapple();
  sim.dispose();

  const hitsPerAttackPct = attacksExecuted > 0 ? (playerDamagedEvents / attacksExecuted) * 100 : 0;
  const damagePerMin = durationSec > 0 ? (totalDamage * 60) / durationSec : 0;

  return {
    bot,
    wave: waveNumber,
    seed,
    durationSec,
    attacksExecuted,
    playerDamagedEvents,
    hitsPerAttackPct,
    totalDamage,
    damagePerMin,
    avgSpeed: speedSum / totalTicks,
    grappleAttachments,
  };
}

/**
 * Runs a single C2 wave-pacing trial with the stationary perfect-aim `camper` bot.
 */
export function runCamperWaveTrial(
  waveNumber: number,
  seed: number,
  maxDurationSec = 240,
): CamperWaveTrialResult {
  const sim = new Simulation({ seed, recordEvents: false, strictFsm: false });
  const waveSpec = BALANCE.waves[clamp(waveNumber - 1, 0, BALANCE.waves.length - 1)];

  let firstSpawnsTotal = 0;
  let firstSpawnsOutOfDetect = 0;
  const initialBatchLimit = waveSpec.maxConcurrent;

  const unsubSpawn = sim.events.subscribeSim('enemy.spawned', (ev) => {
    if (ev.isTutorialDummy) return;
    if (firstSpawnsTotal >= initialBatchLimit) return;
    firstSpawnsTotal += 1;
    const prof = BALANCE.archetypes[ev.archetype];
    const p = sim.player.position;
    const dist = Math.hypot(
      ev.position.x - p.x,
      ev.position.y - (p.y + 1.15),
      ev.position.z - p.z,
    );
    if (dist > prof.detectRange) {
      firstSpawnsOutOfDetect += 1;
    }
  });

  bootWaveForTrial(sim, waveNumber);

  const maxTicks = Math.max(1, Math.round(maxDurationSec / BALANCE.sim.fixedDt));
  const botState: BotRuntimeState = {
    swingTicks: 0,
    releaseCooldownTicks: 0,
    lastReleasedAnchorId: null,
  };

  let ticksRun = 0;
  let idleNoTargetTicks = 0;
  let firstSightTick: number | null = null;
  let cleared = false;

  for (let t = 0; t < maxTicks; t++) {
    if (sim.encounter.state === 'WaveClear' || sim.encounter.state === 'Victory') {
      cleared = true;
      break;
    }
    sim.player.hp = BALANCE.player.maxHp;
    const { intent, sawEnemy } = buildBotIntent('camper', sim, t, botState);
    if (sawEnemy) {
      if (firstSightTick === null) firstSightTick = t;
    } else {
      idleNoTargetTicks += 1;
    }
    sim.step(intent);
    sim.player.hp = BALANCE.player.maxHp;
    ticksRun += 1;
  }

  const kills = sim.score.kills;
  unsubSpawn();
  sim.dispose();

  return {
    wave: waveNumber,
    seed,
    maxDurationSec,
    cleared,
    elapsedSec: ticksRun * BALANCE.sim.fixedDt,
    kills,
    rosterTotal: waveSpec.roster.length,
    firstSpawnsTotal,
    firstSpawnsOutOfDetect,
    firstSpawnsOutOfDetectPct:
      firstSpawnsTotal > 0 ? (firstSpawnsOutOfDetect / firstSpawnsTotal) * 100 : 0,
    idleNoTargetPct: ticksRun > 0 ? (idleNoTargetTicks / ticksRun) * 100 : 100,
    timeToFirstSightSec: firstSightTick !== null ? firstSightTick * BALANCE.sim.fixedDt : null,
  };
}

export function runFullBalanceSuite(options?: {
  seeds?: readonly number[];
  combatDurationSec?: number;
  camperMaxSec?: number;
  c1Waves?: readonly number[];
  c2Waves?: readonly number[];
}): BalanceSuiteReport {
  const seeds = options?.seeds ?? DEFAULT_SEEDS;
  const combatDurationSec = options?.combatDurationSec ?? 60;
  const camperMaxSec = options?.camperMaxSec ?? 240;
  const c1Waves = options?.c1Waves ?? [1, 5, 9];
  const c2Waves = options?.c2Waves ?? [1, 3, 6, 9];
  const combatBots: readonly CombatBotKind[] = ['still', 'strafe', 'sprint', 'hop', 'swing'];

  const c1Rows: CombatBotAggregateRow[] = [];
  for (const bot of combatBots) {
    for (const wave of c1Waves) {
      let sumHits = 0;
      let sumDpm = 0;
      let sumSpeed = 0;
      let sumAtkMin = 0;
      for (const seed of seeds) {
        const res = runCombatBotTrial(bot, wave, seed, combatDurationSec);
        sumHits += res.hitsPerAttackPct;
        sumDpm += res.damagePerMin;
        sumSpeed += res.avgSpeed;
        sumAtkMin += (res.attacksExecuted * 60) / combatDurationSec;
      }
      const n = seeds.length;
      c1Rows.push({
        bot,
        wave,
        seeds: n,
        hitsPerAttackPct: sumHits / n,
        damagePerMin: sumDpm / n,
        avgSpeed: sumSpeed / n,
        attacksPerMin: sumAtkMin / n,
      });
    }
  }

  const c2Rows: CamperWaveAggregateRow[] = [];
  for (const wave of c2Waves) {
    let clears = 0;
    let sumElapsed = 0;
    let sumOutDetect = 0;
    let sumIdle = 0;
    let sumFirstSight = 0;
    let sightCount = 0;
    for (const seed of seeds) {
      const res = runCamperWaveTrial(wave, seed, camperMaxSec);
      if (res.cleared) clears += 1;
      sumElapsed += res.elapsedSec;
      sumOutDetect += res.firstSpawnsOutOfDetectPct;
      sumIdle += res.idleNoTargetPct;
      if (res.timeToFirstSightSec !== null) {
        sumFirstSight += res.timeToFirstSightSec;
        sightCount += 1;
      }
    }
    const n = seeds.length;
    c2Rows.push({
      wave,
      seeds: n,
      clearRatePct: (clears / n) * 100,
      avgElapsedSec: sumElapsed / n,
      firstSpawnsOutOfDetectPct: sumOutDetect / n,
      idleNoTargetPct: sumIdle / n,
      avgTimeToFirstSightSec: sightCount > 0 ? sumFirstSight / sightCount : null,
    });
  }

  return {
    seeds,
    combatDurationSec,
    camperMaxSec,
    c1Waves,
    c2Waves,
    c1Rows,
    c2Rows,
  };
}

export function formatBaselineMarkdown(report: BalanceSuiteReport): string {
  const bots: readonly CombatBotKind[] = ['still', 'strafe', 'sprint', 'hop', 'swing'];
  const headerWaves = report.c1Waves
    .map((w) => `Wave ${w} (hits/atk · dmg/min)`)
    .join(' | ');
  const sepWaves = report.c1Waves.map(() => '---:').join(' | ');

  const lines: string[] = [
    '# STRANDLINE — Headless Balance Bot Baseline',
    '',
    `Seeds: \`[${report.seeds.join(', ')}]\` | C1 window: \`${report.combatDurationSec}s\` | C2 camper cap: \`${report.camperMaxSec}s\``,
    '',
    '## C1 — Enemy Accuracy & Pressure by Player Movement',
    '',
    `| Bot | ${headerWaves} | Avg Speed |`,
    `| --- | ${sepWaves} | ---: |`,
  ];

  for (const bot of bots) {
    const cells = report.c1Waves.map((w) => {
      const row = report.c1Rows.find((r) => r.bot === bot && r.wave === w);
      if (!row) return '—';
      return `${row.hitsPerAttackPct.toFixed(1)}% / ${Math.round(row.damagePerMin)}`;
    });
    const speedRows = report.c1Rows.filter((r) => r.bot === bot);
    const avgSpd =
      speedRows.reduce((acc, r) => acc + r.avgSpeed, 0) / Math.max(1, speedRows.length);
    lines.push(`| \`${bot}\` | ${cells.join(' | ')} | ${avgSpd.toFixed(1)} m/s |`);
  }

  lines.push(
    '',
    '## C2 — Spawn Detection & Wave Pacing (`camper`, Stationary Perfect Aim)',
    '',
    '| Wave | Cleared | Avg Time | 1st Spawns Out of Detect Range | Nothing-to-Shoot Time | Time to 1st Sight |',
    '| ---: | ---: | ---: | ---: | ---: | ---: |',
  );

  for (const row of report.c2Rows) {
    const sight =
      row.avgTimeToFirstSightSec !== null ? `${row.avgTimeToFirstSightSec.toFixed(1)} s` : 'never';
    lines.push(
      `| ${row.wave} | ${row.clearRatePct.toFixed(0)}% | ${row.avgElapsedSec.toFixed(1)} s | ${row.firstSpawnsOutOfDetectPct.toFixed(1)}% | ${row.idleNoTargetPct.toFixed(1)}% | ${sight} |`,
    );
  }

  lines.push('');
  return lines.join('\n');
}

function parseArgInt(args: string[], prefix: string, fallback: number): number {
  const found = args.find((a) => a.startsWith(prefix));
  if (!found) return fallback;
  const parsed = Number.parseInt(found.slice(prefix.length), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function runCli(): void {
  const args = process.argv.slice(2);
  const seedCount = parseArgInt(args, '--seeds=', DEFAULT_SEEDS.length);
  const combatDurationSec = parseArgInt(args, '--duration=', 60);
  const camperMaxSec = parseArgInt(args, '--camper-seconds=', 240);
  const asJson = args.includes('--json');
  const writeBaseline = args.includes('--write-baseline');

  const seeds = Array.from({ length: seedCount }, (_, i) => (i + 1) * 101);
  const report = runFullBalanceSuite({ seeds, combatDurationSec, camperMaxSec });

  if (writeBaseline) {
    const outPath = path.resolve(process.cwd(), 'docs/BALANCE_BASELINE.md');
    fs.writeFileSync(outPath, formatBaselineMarkdown(report), 'utf8');
  }

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatBaselineMarkdown(report));
  }
}

const isMain =
  typeof process !== 'undefined' &&
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runCli();
}
