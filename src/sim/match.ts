import { SeededRng } from '../core/rng';
import { BotBrain } from './bot';
import { BODY, BOT_NAMES, COUNTDOWN, DT, EYELET, FLAIR, LIFE, MODES, PATCH, PICKUP, POWERS, POWER_IDS, TEAM_SIZE, WEAPONS } from './config';
import { carryDir, carryPoint, crossing, fitEyelet } from './eyelets';
import { add, clone, copy, cross, dist, flatDist, lookDir, norm, sub, v3, yawOf } from './math';
import { dropRope, eyeOf, heightOf, stepMovement, threadTarget } from './movement';
import { navFor, type Nav } from './nav';
import type { Spatial } from './spatial';
import type { Actor, Difficulty, DownCause, EyeletPair, Flair, Intent, MapDef, ModeId, Phase, Pickup, PowerId, Shot, SimEvent, Team, V3 } from './types';

export interface MatchOptions { map: MapDef; mode: ModeId; difficulty: Difficulty; seed: number; playerName?: string; spectate?: boolean }

const noPowers = (): Record<PowerId, number> => Object.fromEntries(POWER_IDS.map((p) => [p, 0])) as Record<PowerId, number>;

export class Match {
  readonly map: MapDef; readonly mode: ModeId; readonly difficulty: Difficulty;
  readonly spatial: Spatial; readonly nav: Nav;
  readonly actors: Actor[] = [];
  readonly shots: Shot[] = [];
  readonly pickups: Pickup[];
  readonly pairs: EyeletPair[];
  readonly brains: (BotBrain | null)[] = [];
  readonly score: [number, number] = [0, 0];
  events: SimEvent[] = [];
  time = 0; tick = 0; phase: Phase = 'countdown'; phaseAt = 0; clock: number;
  overtime = false; patch = 0; patchUntil = 0; holder: Team | null = null; contested = false; winner: Team | null = null;
  private readonly rng: SeededRng; private readonly patchOrder: number[];
  private nextShot = 1; private leader: Team | null = null;
  readonly emit = (e: SimEvent): void => { this.events.push(e); };

  constructor(o: MatchOptions) {
    this.map = o.map; this.mode = o.mode; this.difficulty = o.difficulty;
    this.rng = new SeededRng(o.seed);
    ({ spatial: this.spatial, nav: this.nav } = navFor(o.map));
    this.clock = MODES[o.mode].seconds;
    // the centre comes first, then the side patches in a random order so neither house is always nearer next
    this.patchOrder = this.rng.chance(0.5) ? [0, 1, 2] : [0, 2, 1];
    for (let id = 0; id < TEAM_SIZE * 2; id++) {
      const team = (id < TEAM_SIZE ? 0 : 1) as Team, human = id === 0 && !o.spectate;
      this.actors.push({
        id, team, isBot: !human, name: human ? o.playerName ?? 'You' : BOT_NAMES[team][id % TEAM_SIZE],
        pos: v3(), prev: v3(), vel: v3(), yaw: 0, pitch: 0, hp: LIFE.hp, shield: 0, alive: false, respawnAt: 0, safeUntil: 0, lastHurt: -9,
        mode: 'ground', grounded: true, slideT: 0, slideCd: 0, wallN: null, wallId: -1, wallT: 0, wallBlockId: -1, wallBlockT: 0,
        airJumps: 1, coyote: 0, jumpBuf: 0, padT: 0, eyeletCd: 0, eyeletT: 0, rope: null, swingLock: false,
        weapon: 0, ammo: [WEAPONS[0].mag, WEAPONS[1].mag, WEAPONS[2].mag], reloadT: 0, fireCd: 0, heat: 0, powers: noPowers(),
        held: { jump: false, slide: false, swing: false, fire: false, eyeletA: false, eyeletB: false },
        kos: 0, downs: 0, assists: 0, patchTime: 0, streak: 0, bestStreak: 0, damage: 0, hurtBy: new Map(),
      });
      this.brains.push(human ? null : new BotBrain(id, o.difficulty, this.rng.fork(id + 11)));
    }
    this.pairs = o.map.eyelets.map((e, k) => ({ owner: -1 - k, a: { ...e.a, owner: -1 - k, slot: 0 }, b: { ...e.b, owner: -1 - k, slot: 1 } }));
    for (const a of this.actors) if (!a.isBot) this.pairs.push({ owner: a.id, a: null, b: null });
    this.pickups = o.map.spots.map((spot) => ({ spot, kind: 'mend', readyAt: 0 }));
    for (const p of this.pickups) this.roll(p);
    for (const a of this.actors) this.spawn(a, a.id % TEAM_SIZE);
  }

  private roll(p: Pickup): void {
    if (p.spot.group === 'mend') { p.kind = 'mend'; return; }
    const taken = new Set(this.pickups.filter((q) => q !== p).map((q) => q.kind));
    const pool = POWER_IDS.filter((k) => POWERS[k].group === p.spot.group && k !== p.kind);
    const fresh = pool.filter((k) => !taken.has(k));
    p.kind = this.rng.pick(fresh.length ? fresh : pool);
  }

  private spawn(a: Actor, slot = -1): void {
    const own = this.map.spawns[a.team];
    let at = own[slot >= 0 ? slot % own.length : 0];
    if (slot < 0) {
      let best = -Infinity;
      for (const s of own) {
        let near = 60;
        for (const o of this.actors) if (o.alive && o !== a) near = Math.min(near, dist(o.pos, s) * (o.team === a.team ? 3 : 1));
        const score = near + this.rng.next() * 8;
        if (score > best) { best = score; at = s; }
      }
    }
    copy(a.pos, at); copy(a.prev, at); a.vel = v3(); a.yaw = yawOf(v3(-at.x * 0.4, 0, -at.z)); a.pitch = 0;
    a.hp = LIFE.hp; a.shield = 0; a.alive = true; a.safeUntil = this.time + LIFE.safe; a.powers = noPowers();
    a.ammo = [WEAPONS[0].mag, WEAPONS[1].mag, WEAPONS[2].mag]; a.reloadT = 0; a.fireCd = 0; a.heat = 0;
    a.mode = 'ground'; a.grounded = true; a.rope = null; a.wallN = null; a.hurtBy.clear(); a.eyeletT = 0; a.streak = 0; a.padT = 0;
    this.brains[a.id]?.reset(this, a);
    this.emit({ t: 'spawn', id: a.id });
  }

  flairOf(a: Actor): Flair {
    if (a.rope?.thread) return 'threaded';
    if (a.eyeletT > 0) return 'eyelet';
    if (a.rope) return 'swing';
    return a.mode === 'wall' ? 'wall' : 'none';
  }
  threadHint(a: Actor): V3 | null { return threadTarget(this, a); }

  /** Advances one fixed step. `inputs` holds the intents of human fighters by id. */
  step(inputs: ReadonlyMap<number, Intent>): void {
    this.events = [];
    this.time += DT; this.tick++;
    if (this.phase === 'countdown' && this.time >= COUNTDOWN) {
      this.phase = 'live'; this.phaseAt = this.time; this.patchUntil = this.time + PATCH.moveEvery;
      this.emit({ t: 'phase', phase: 'live' });
    }
    // take turns going first, so neither house gets a standing advantage
    for (let k = 0; k < this.actors.length; k++) {
      const a = this.actors[this.tick % 2 ? k : this.actors.length - 1 - k];
      if (!a.alive) { copy(a.prev, a.pos); if (this.time >= a.respawnAt && this.phase !== 'over') this.spawn(a); continue; }
      const want = this.brains[a.id]?.step(this, a, DT) ?? inputs.get(a.id);
      if (!want) continue;
      const i = this.phase === 'live' ? want : { ...want, mx: 0, mz: 0, jump: false, slide: false, swing: false, fire: false, eyeletA: false, eyeletB: false };
      this.status(a);
      stepMovement(this, a, i, DT);
      if (this.brains[a.id] && a.eyeletCd === EYELET.cooldown) { this.brains[a.id]!.intent.yaw = a.yaw; this.brains[a.id]!.intent.pitch = a.pitch; }
      this.arms(a, i);
      const h = a.held; h.jump = i.jump; h.slide = i.slide; h.swing = i.swing; h.fire = i.fire; h.eyeletA = i.eyeletA; h.eyeletB = i.eyeletB;
      if (a.pos.y < this.map.killY) this.fell(a);
      else this.collect(a);
    }
    this.pressApart();
    this.flyShots();
    for (const p of this.pickups) if (p.readyAt < 0 && this.time >= -p.readyAt) { this.roll(p); p.readyAt = 0; }
    if (this.phase === 'live') this.rules();
  }

  /** Fighters standing in the same spot lean away from each other. */
  private pressApart(): void {
    for (let i = 0; i < this.actors.length; i++) for (let j = i + 1; j < this.actors.length; j++) {
      const a = this.actors[i], b = this.actors[j];
      if (!a.alive || !b.alive || Math.abs(a.pos.y - b.pos.y) > 1.6) continue;
      let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z; const d = Math.hypot(dx, dz), room = BODY.radius * 2 + 0.25;
      if (d >= room) continue;
      if (d < 0.01) { dx = Math.cos(i * 2.4); dz = Math.sin(i * 2.4); } else { dx /= d; dz /= d; }
      const push = (1 - d / room) * 70 * DT;
      a.vel.x -= dx * push; a.vel.z -= dz * push; b.vel.x += dx * push; b.vel.z += dz * push;
    }
  }

  private status(a: Actor): void {
    for (const p of POWER_IDS) if (a.powers[p] > 0) { a.powers[p] = Math.max(0, a.powers[p] - DT); if (p === 'thimble' && a.powers[p] === 0) a.shield = 0; }
    if (this.time - a.lastHurt > LIFE.regenDelay && a.hp < LIFE.hp) a.hp = Math.min(LIFE.hp, a.hp + LIFE.regen * DT);
  }

  private arms(a: Actor, i: Intent): void {
    a.fireCd = Math.max(-DT, a.fireCd - DT); // keeps the remainder, so the rate of fire is exact a.heat = Math.max(0, a.heat - DT * 0.07);
    if (i.weapon !== a.weapon) { a.weapon = i.weapon; a.reloadT = 0; a.fireCd = Math.max(a.fireCd, 0.25); a.heat = 0; }
    const w = WEAPONS[a.weapon];
    if (a.reloadT > 0) { a.reloadT -= DT; if (a.reloadT <= 0) { a.reloadT = 0; a.ammo[a.weapon] = w.mag; } }
    else if ((i.reload && a.ammo[a.weapon] < w.mag) || (a.ammo[a.weapon] === 0 && a.fireCd <= 0)) { a.reloadT = w.reload; this.emit({ t: 'reload', id: a.id }); }
    if (i.fire && (w.auto || !a.held.fire) && a.fireCd <= 1e-6 && a.reloadT <= 0 && a.ammo[a.weapon] > 0) this.shoot(a);
    if (i.eyeletA && !a.held.eyeletA) this.placeEyelet(a, 0);
    if (i.eyeletB && !a.held.eyeletB) this.placeEyelet(a, 1);
  }

  private shoot(a: Actor): void {
    const w = WEAPONS[a.weapon], flair = this.flairOf(a), eye = eyeOf(a), d = lookDir(a.yaw, a.pitch);
    a.ammo[a.weapon]--; a.fireCd += w.interval; a.safeUntil = 0;
    const right = norm(cross(d, v3(0, 1, 0))), up = cross(right, d), fan = a.powers.fan > 0;
    for (const side of fan ? [-1, 0, 1] : [0]) for (let p = 0; p < w.pellets; p++) {
      const s = w.spread + a.heat, r = Math.sqrt(this.rng.next()) * s, t = this.rng.next() * 6.2832;
      const dir = norm(add(add(d, right, Math.cos(t) * r + side * 0.055), up, Math.sin(t) * r));
      this.shots.push({
        id: this.nextShot++, owner: a.id, team: a.team, weapon: a.weapon, pos: clone(eye), prev: clone(eye),
        vel: { x: dir.x * w.speed, y: dir.y * w.speed, z: dir.z * w.speed }, life: w.life, flair, crossed: false, eyeletCd: 0,
        damage: w.damage * FLAIR[flair].mult * (a.powers.double > 0 ? 2 : 1) * (fan ? 0.6 : 1),
      });
    }
    a.heat = Math.min(0.045, a.heat + w.heat);
    this.emit({ t: 'shot', id: a.id, weapon: a.weapon, flair });
  }

  private placeEyelet(a: Actor, slot: 0 | 1): void {
    const pair = this.pairs.find((p) => p.owner === a.id);
    if (!pair) return;
    const hit = this.spatial.raycastSolids(eyeOf(a), lookDir(a.yaw, a.pitch), EYELET.range);
    const f = hit.hit && hit.solid ? fitEyelet(this.spatial, hit.solid, hit.point, hit.normal, this.pairs, a.id, slot) : null;
    this.emit({ t: 'eyelet', id: a.id, slot, ok: !!f, pos: clone(f?.pos ?? hit.point) });
    if (!f) return;
    for (const o of this.actors) { const t = o.rope?.thread; if (t && (t.entry.owner === a.id || t.exit.owner === a.id)) dropRope(this, o); }
    pair[slot ? 'b' : 'a'] = { ...f, owner: a.id, slot };
  }

  private flyShots(): void {
    for (let k = this.shots.length - 1; k >= 0; k--) {
      const s = this.shots[k];
      s.life -= DT; s.eyeletCd -= DT; copy(s.prev, s.pos);
      let left = DT, dead = s.life <= 0;
      for (let hop = 0; hop < 3 && !dead && left > 1e-5; hop++) {
        const from = clone(s.pos), to = add(from, s.vel, left);
        const wall = this.spatial.segmentcastSolids(from, to);
        let t = wall.hit ? wall.t : 2, victim: Actor | null = null, head = false;
        for (const a of this.actors) {
          if (!a.alive || a.team === s.team) continue;
          const h = segmentVsBody(from, to, a);
          if (h && h.t < t) { t = h.t; victim = a; head = h.head; }
        }
        let hole: { t: number; e: EyeletPair; back: boolean } | null = null;
        for (const e of this.pairs) if (e.a && e.b) for (const back of [false, true]) {
          const c = crossing(from, to, back ? e.b : e.a);
          if (c >= 0 && c <= t + 0.03 && (!hole || c < hole.t)) hole = { t: c, e, back };
        }
        if (hole && !(victim && t < hole.t)) {
          const a = hole.back ? hole.e.b! : hole.e.a!, b = hole.back ? hole.e.a! : hole.e.b!;
          s.pos = add(carryPoint(add(from, sub(to, from), hole.t), a, b), b.n, 0.06); s.vel = carryDir(s.vel, a, b); copy(s.prev, s.pos);
          s.crossed = true; left *= 1 - hole.t;
          continue;
        }
        if (t <= 1) {
          s.pos = add(from, sub(to, from), t); dead = true;
          if (victim) this.hurt(victim, this.actors[s.owner], s, head);
          else this.emit({ t: 'impact', pos: clone(s.pos), n: wall.normal, weapon: s.weapon });
        } else s.pos = to;
        left = 0;
      }
      if (dead) this.shots.splice(k, 1);
    }
  }

  private hurt(v: Actor, by: Actor, s: Shot, head: boolean): void {
    if (this.time < v.safeUntil || this.phase !== 'live') return;
    const flair: Flair = s.flair === 'none' && s.crossed ? 'eyelet' : s.flair;
    let n = s.damage * (flair !== s.flair ? FLAIR.eyelet.mult : 1) * (head ? WEAPONS[s.weapon].head : 1);
    const shielded = v.shield > 0, soak = Math.min(v.shield, n);
    v.shield -= soak; n -= soak;
    if (shielded && v.shield <= 0) v.powers.thimble = 0;
    by.damage += Math.min(v.hp, n) + soak;
    v.hp -= n; v.lastHurt = this.time; v.hurtBy.set(by.id, this.time);
    this.emit({ t: 'hurt', id: v.id, by: by.id, amount: n + soak, head, pos: clone(s.pos), shield: shielded, flair });
    if (v.hp <= 0) this.down(v, by, s.weapon, flair, head);
  }

  private fell(a: Actor): void {
    let by: Actor | null = null, at = this.time - LIFE.assistWindow;
    for (const [id, t] of a.hurtBy) if (t > at) { at = t; by = this.actors[id]; }
    this.down(a, by, 'fall', 'none', false);
  }

  private down(v: Actor, by: Actor | null, cause: DownCause, flair: Flair, head: boolean): void {
    if (v.rope) { v.rope = null; this.emit({ t: 'detach', id: v.id }); }
    v.alive = false; v.hp = 0; v.downs++; v.respawnAt = this.time + LIFE.respawn; v.streak = 0;
    let assist = -1, at = this.time - LIFE.assistWindow;
    for (const [id, t] of v.hurtBy) if (id !== by?.id && t > at) { at = t; assist = id; }
    if (assist >= 0) this.actors[assist].assists++;
    if (by) { by.kos++; by.streak++; by.bestStreak = Math.max(by.bestStreak, by.streak); }
    if (this.mode === 'skirmish' && this.phase === 'live') this.score[by ? by.team : ((1 - v.team) as Team)]++;
    this.emit({ t: 'down', id: v.id, by: by?.id ?? -1, cause, flair, head, pos: clone(v.pos), assist });
  }

  private collect(a: Actor): void {
    for (const p of this.pickups) {
      if (p.readyAt !== 0 || Math.abs(p.spot.pos.y - a.pos.y) > 2 || flatDist(p.spot.pos, a.pos) > PICKUP.radius) continue;
      if (p.kind === 'mend') { if (a.hp >= LIFE.hp) continue; a.hp = Math.min(LIFE.hp, a.hp + LIFE.mend); }
      else { a.powers[p.kind] = POWERS[p.kind].time; if (p.kind === 'thimble') a.shield = PICKUP.thimble; if (p.kind === 'spring') a.airJumps = 3; }
      p.readyAt = -(this.time + (p.kind === 'mend' ? PICKUP.mendRespawn : PICKUP.powerRespawn));
      this.emit({ t: 'pickup', id: a.id, kind: p.kind, pos: clone(p.spot.pos) });
    }
  }

  private rules(): void {
    this.clock = Math.max(0, this.clock - DT);
    if (this.mode === 'patch') {
      if (this.time >= this.patchUntil) { this.patch = this.patchOrder[(this.patchOrder.indexOf(this.patch) + 1) % this.patchOrder.length]; this.patchUntil = this.time + PATCH.moveEvery; this.emit({ t: 'patch', index: this.patch }); }
      const c = this.map.patches[this.patch], on = [0, 0];
      for (const a of this.actors) if (a.alive && flatDist(a.pos, c) <= PATCH.radius && a.pos.y > c.y - 1.2 && a.pos.y < c.y + PATCH.height) { on[a.team]++; a.patchTime += DT; }
      this.contested = on[0] > 0 && on[1] > 0;
      this.holder = this.contested ? null : on[0] ? 0 : on[1] ? 1 : null;
      if (this.holder !== null) this.score[this.holder] += DT;
    }
    const [x, y] = this.score.map(Math.floor), lead: Team | null = x > y ? 0 : y > x ? 1 : this.leader;
    if (lead !== this.leader && lead !== null) { this.leader = lead; this.emit({ t: 'lead', team: lead }); }
    const target = MODES[this.mode].target;
    if (x >= target || y >= target) this.finish();
    else if (this.clock <= 0) { if (x !== y || this.overtime) this.finish(); else { this.overtime = true; this.clock = 45; } }
    else if (this.overtime && x !== y) this.finish();
  }

  private finish(): void {
    const [x, y] = this.score.map(Math.floor);
    this.winner = x === y ? null : x > y ? 0 : 1;
    this.phase = 'over'; this.phaseAt = this.time; this.shots.length = 0;
    this.emit({ t: 'phase', phase: 'over' });
  }
}

/** Two-part body test: a head sphere and an upright capsule. */
export function segmentVsBody(from: V3, to: V3, a: Actor): { t: number; head: boolean } | null {
  const h = heightOf(a), d = sub(to, from), r = BODY.radius + 0.06;
  const sphere = (cx: number, cy: number, cz: number, rad: number): number => {
    const fx = from.x - cx, fy = from.y - cy, fz = from.z - cz;
    const A = d.x * d.x + d.y * d.y + d.z * d.z, B = fx * d.x + fy * d.y + fz * d.z, C = fx * fx + fy * fy + fz * fz - rad * rad;
    if (C <= 0) return 0;
    const q = B * B - A * C;
    if (A < 1e-9 || q < 0) return -1;
    const t = (-B - Math.sqrt(q)) / A;
    return t >= 0 && t <= 1 ? t : -1;
  };
  const head = sphere(a.pos.x, a.pos.y + h - 0.2, a.pos.z, 0.3);
  let body = -1;
  const lo = a.pos.y + r, hi = a.pos.y + h - 0.55;
  for (let k = 0; k < 4; k++) {
    const t = sphere(a.pos.x, lo + ((Math.max(hi, lo) - lo) * k) / 3, a.pos.z, r);
    if (t >= 0 && (body < 0 || t < body)) body = t;
  }
  if (head >= 0 && (body < 0 || head <= body + 0.002)) return { t: head, head: true };
  return body >= 0 ? { t: body, head: false } : null;
}
