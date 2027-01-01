import type { SeededRng } from '../core/rng';
import { MOVE, PATCH, ROPE, SKILLS, WEAPONS, type BotSkill } from './config';
import { add, clamp, dist, flatDist, len, lookDir, pitchOf, sub, v3, wrap, yawOf } from './math';
import type { Match } from './match';
import { chestOf, eyeOf } from './movement';
import type { PathStep } from './nav';
import type { Actor, Difficulty, Intent, V3, WeaponId } from './types';

/** Plays one fighter through the same Intent a person's keyboard produces. */
export class BotBrain {
  private path: PathStep[] = [];
  private at = 0;
  private goal: V3 | null = null;
  private replanAt = 0; private thinkAt = 0;
  private target = -1; private seenAt = -9; private lockAt = 0; private lastSeen: V3 | null = null;
  private errYaw = 0; private errPitch = 0; private errT = 0;
  private strafe = 1; private strafeUntil = 0;
  private stuckPos: V3 = v3(); private stuckAt = 0; private nudge = 0;
  private burst = 0; private hopAt = 0; private ropeUntil = 0; private ropeTry = 0;
  private salt: number; private weapon: WeaponId;
  private readonly skill: BotSkill;
  readonly intent: Intent;

  constructor(readonly id: number, difficulty: Difficulty, private readonly rng: SeededRng) {
    this.skill = SKILLS[difficulty];
    this.salt = rng.int(1, 9999);
    this.weapon = ([0, 0, 1, 0, 2] as const)[id % 5];
    this.intent = { mx: 0, mz: 0, yaw: 0, pitch: 0, jump: false, slide: false, swing: false, fire: false, reload: false, eyeletA: false, eyeletB: false, weapon: this.weapon };
  }

  reset(m: Match, a: Actor): void {
    this.path = []; this.at = 0; this.goal = null; this.target = -1; this.lastSeen = null; this.replanAt = 0;
    this.intent.yaw = a.yaw; this.intent.pitch = 0; this.intent.swing = false; this.intent.jump = false;
    this.stuckAt = m.time; this.stuckPos = { ...a.pos }; this.ropeUntil = 0; this.ropeTry = m.time + 1;
    this.salt = this.rng.int(1, 9999);
  }

  step(m: Match, a: Actor, dt: number): Intent {
    const i = this.intent;
    if (!a.alive) return i;
    if (m.time >= this.thinkAt) { this.thinkAt = m.time + 0.1 + this.rng.next() * 0.05; this.look(m, a); }
    if (m.time >= this.replanAt || !this.goal) this.plan(m, a);
    const foe = this.target >= 0 ? m.actors[this.target] : null;
    const engaged = !!foe && foe.alive && m.time - this.seenAt < 0.35;

    const wish = this.travel(m, a, engaged ? foe : null);
    this.aim(m, a, engaged ? foe : null, wish, dt);

    // turn the world-space wish into stick input relative to where we look
    const s = Math.sin(i.yaw), c = Math.cos(i.yaw);
    i.mx = clamp(wish.x * c - wish.z * s, -1, 1);
    i.mz = clamp(-wish.x * s - wish.z * c, -1, 1);
    i.weapon = this.weapon;
    i.reload = !engaged && a.ammo[a.weapon] < WEAPONS[a.weapon].mag * 0.5;
    return i;
  }

  private look(m: Match, a: Actor): void {
    const eye = eyeOf(a), dir = lookDir(a.yaw, 0);
    let best = -1, bs = Infinity;
    for (const o of m.actors) {
      if (o.team === a.team || !o.alive || m.time < o.safeUntil) continue;
      const d = dist(a.pos, o.pos);
      if (d > (o.powers.moth > 0 ? 11 : this.skill.sight)) continue;
      const to = sub(chestOf(o), eye);
      const facing = (to.x * dir.x + to.z * dir.z) / (Math.hypot(to.x, to.z) || 1);
      const justHitMe = a.hurtBy.has(o.id) && m.time - a.hurtBy.get(o.id)! < 1.5;
      if (facing < -0.1 && !justHitMe && d > 9) continue;
      if (!m.spatial.hasLineOfSight(eye, chestOf(o)) && !m.spatial.hasLineOfSight(eye, eyeOf(o))) continue;
      const score = d * (o.id === this.target ? 0.7 : 1) * (justHitMe ? 0.6 : 1) * (0.6 + o.hp / 250);
      if (score < bs) { bs = score; best = o.id; }
    }
    if (best >= 0) {
      if (best !== this.target || m.time - this.seenAt > 1) this.lockAt = m.time + this.skill.react * (0.8 + this.rng.next() * 0.5);
      this.target = best; this.seenAt = m.time; this.lastSeen = { ...m.actors[best].pos };
    }
    const wanted = best >= 0 ? dist(a.pos, m.actors[best].pos) : 30;
    // swap to something better suited, but rarely mid-fight
    if (this.rng.chance(0.04)) this.weapon = wanted < 10 ? 1 : wanted > 42 && this.rng.chance(0.4) ? 2 : 0;
    if (a.ammo[this.weapon] === 0 && best >= 0) this.weapon = this.weapon === 0 ? 1 : 0;
  }

  private plan(m: Match, a: Actor): void {
    this.replanAt = m.time + 1.6 + this.rng.next() * 1.4;
    const options: { p: V3; s: number }[] = [];
    if (a.hp < 55) for (const k of m.pickups) if (k.kind === 'mend' && k.readyAt === 0) options.push({ p: k.spot.pos, s: 70 - dist(a.pos, k.spot.pos) + (55 - a.hp) });
    for (const k of m.pickups) if (k.kind !== 'mend' && (k.readyAt === 0 || -k.readyAt < m.time + 1.5)) options.push({ p: k.spot.pos, s: 44 - dist(a.pos, k.spot.pos) * 1.1 + ((this.salt + m.pickups.indexOf(k) * 7) % 11) });
    if (m.mode === 'patch') {
      const p = m.map.patches[m.patch], ang = (this.salt % 628) / 100, r = PATCH.radius * 0.55;
      const spot = v3(p.x + Math.cos(ang) * r, p.y, p.z + Math.sin(ang) * r);
      options.push({ p: m.nav.floorAt(spot.x, spot.y, spot.z) > -1e3 ? spot : p, s: 52 });
    }
    if (this.lastSeen && m.time - this.seenAt < 6) options.push({ p: this.lastSeen, s: 36 });
    let hunt: V3 | null = null, hd = Infinity;
    for (const o of m.actors) if (o.team !== a.team && o.alive) { const d = dist(o.pos, a.pos) + ((this.salt * ((o.id % 5) + 3)) % 40); if (d < hd) { hd = d; hunt = o.pos; } }
    if (hunt) options.push({ p: { ...hunt }, s: 22 });
    options.sort((x, y) => y.s - x.s);
    for (const o of options.slice(0, 3)) {
      const path = m.nav.path(a.pos, o.p, this.salt);
      if (path) { this.path = path; this.at = Math.min(1, path.length - 1); this.goal = o.p; return; }
    }
    this.path = []; this.goal = { ...a.pos };
  }

  /** Follows the path, jumping, swinging and dodging on the way. Returns a horizontal wish direction. */
  private travel(m: Match, a: Actor, foe: Actor | null): V3 {
    const i = this.intent, { rng } = this;
    i.slide = false;
    let jump = false;

    // stuck?
    if (m.time - this.stuckAt > 1.1) {
      if (dist(a.pos, this.stuckPos) < 1.3 && !(foe && this.path.length < 3) && m.phase === 'live') {
        jump = true; this.nudge = m.time + 0.35; this.salt = rng.int(1, 9999); this.replanAt = m.time + 0.3;
      }
      this.stuckAt = m.time; this.stuckPos = { ...a.pos };
    }

    const reach = (s: PathStep): boolean => flatDist(a.pos, s.pos) < (s.kind === 'jump' ? 1.1 : 1.3) && Math.abs(a.pos.y - s.pos.y) < 1.5 && (a.grounded || s.kind === 'walk');
    while (this.at < this.path.length && reach(this.path[this.at])) this.at++;
    // an eyelet step is finished the moment we come out the other side
    if (this.path[this.at]?.kind === 'eyelet' && a.eyeletT > 1.5) this.at++;
    // cut corners over open floor
    while (a.grounded && this.at + 1 < this.path.length && this.path[this.at].kind === 'walk' && this.path[this.at + 1].kind === 'walk' && flatDist(a.pos, this.path[this.at + 1].pos) < 10 && m.nav.walkable(a.pos, this.path[this.at + 1].pos)) this.at++;

    const step = this.path[this.at];
    let wish = v3();
    if (step) {
      const to = sub(step.pos, a.pos), d = Math.hypot(to.x, to.z) || 1;
      wish = v3(to.x / d, 0, to.z / d);
      if (step.kind === 'jump') {
        const prev = this.path[this.at - 1];
        if (a.grounded) {
          const edge = m.nav.floorAt(a.pos.x + wish.x * 0.9, a.pos.y, a.pos.z + wish.z * 0.9) === -Infinity;
          const near = !prev || flatDist(a.pos, prev.pos) < 1.4;
          if (step.pos.y > a.pos.y - 1.2 ? edge || (near && step.pos.y > a.pos.y + 0.5) || d < 5 : edge && d > 3.5) jump = true;
        } else if (!a.rope && a.vel.y < 0.5 && a.airJumps > 0 && (d > 2.6 || a.pos.y < step.pos.y) && a.pos.y < step.pos.y + 1.6) jump = true;
        if (!a.grounded && !a.rope) {
          // brake so we come down on the spot rather than past it
          const fall = Math.max(0.15, (a.vel.y + Math.sqrt(Math.max(0, a.vel.y ** 2 + 2 * MOVE.gravity * Math.max(0, a.pos.y - step.pos.y)))) / MOVE.gravity);
          const need = v3(to.x / fall - a.vel.x, 0, to.z / fall - a.vel.z), nl = Math.hypot(need.x, need.z);
          if (nl > 1) wish = v3(need.x / nl, 0, need.z / nl);
        }
      } else if (step.kind === 'eyelet') {
        const e = m.map.eyelets.flatMap((p) => [p.a, p.b]).sort((x, y) => dist(x.pos, a.pos) - dist(y.pos, a.pos))[0];
        const q = sub(e.pos, a.pos), l = Math.hypot(q.x, q.z) || 1;
        if (l < 5) wish = v3(q.x / l, 0, q.z / l);
      } else if (step.kind === 'pad' && a.padT > 0) { /* ride it out towards the landing */ }
    }
    if (m.time < this.nudge) { const t = this.nudge * 7; wish = v3(wish.z * Math.sign(Math.sin(t)), 0, -wish.x * Math.sign(Math.sin(t))); }

    // swing down open lanes
    const left = this.goal ? flatDist(a.pos, this.goal) : 0;
    if (a.rope) {
      const speed = len(a.vel), past = a.rope.anchor.x * wish.x + a.rope.anchor.z * wish.z < a.pos.x * wish.x + a.pos.z * wish.z;
      const done = m.time > this.ropeUntil || (past && a.vel.y > 2) || left < 9;
      const look = lookDir(i.yaw, i.pitch), leap = v3(a.vel.x + look.x * ROPE.hopForward, Math.max(a.vel.y + 3, ROPE.hopUp), a.vel.z + look.z * ROPE.hopForward);
      const drop = done && this.landsSafely(m, a), launch = done && (drop ? speed > 9 && left > 16 : true) && this.landsSafely(m, a, leap);
      if (drop || launch) { jump = launch; i.swing = false; this.ropeTry = m.time + 1.2 + rng.next() * 2; this.replanAt = Math.min(this.replanAt, m.time + 0.9); }
      else if (m.time > this.ropeUntil + (m.map.killY > -60 ? 7 : 2.5)) i.swing = false;
      else if (done && m.map.killY > -60) wish = this.nearestLanding(m, a, true) ?? wish; // hang on and work back towards an island
    } else if (i.swing) { i.swing = false; this.ropeTry = m.time + 1; }
    else if (m.time > this.ropeTry && left > 20 && (!step || step.kind === 'walk') && m.phase === 'live') {
      this.ropeTry = m.time + 0.5;
      for (const p of m.map.anchors) {
        const q = sub(p, a.pos), fd = Math.hypot(q.x, q.z);
        if (fd < 9 || fd > 34 || q.y < 7 || (q.x * wish.x + q.z * wish.z) / fd < 0.86) continue;
        if (m.map.killY > -60 && len(q) - q.y > 9) continue; // that arc would dip below the islands
        if (!m.spatial.hasLineOfSight(eyeOf(a), p) || m.nav.floorAt(p.x + wish.x * 8, a.pos.y + 1, p.z + wish.z * 8, 14) === -Infinity) continue;
        // hooking needs the eyes on the pin for a moment
        i.yaw = yawOf(q); i.pitch = pitchOf(sub(p, eyeOf(a))); i.swing = true; jump = a.grounded; this.ropeUntil = m.time + 1.5 + rng.next(); break;
      }
    }

    // fighting footwork
    if (foe && a.grounded && (!step || step.kind === 'walk')) {
      if (m.time > this.strafeUntil) { this.strafe = rng.chance(0.5) ? 1 : -1; this.strafeUntil = m.time + 0.35 + rng.next() * 0.7; }
      const q = sub(foe.pos, a.pos), l = Math.hypot(q.x, q.z) || 1;
      const ideal = this.weapon === 1 ? 7 : this.weapon === 2 ? 34 : 18, close = clamp((l - ideal) / 10, -0.8, 0.8);
      const side = v3((-q.z / l) * this.strafe, 0, (q.x / l) * this.strafe);
      const mix = m.mode === 'patch' && flatDist(a.pos, m.map.patches[m.patch]) < 14 ? 0.3 : 0.55;
      const fx = (q.x / l) * close + side.x, fz = (q.z / l) * close + side.z;
      const w = v3(wish.x * (1 - mix) + fx * mix, 0, wish.z * (1 - mix) + fz * mix), wl = Math.hypot(w.x, w.z) || 1;
      const t = v3(w.x / wl, 0, w.z / wl);
      if (m.nav.floorAt(a.pos.x + t.x * 1.6, a.pos.y, a.pos.z + t.z * 1.6, 2.5) > -Infinity) wish = t;
      if (m.time > this.hopAt) {
        this.hopAt = m.time + 1 + rng.next() * 2.4;
        if (rng.chance(0.45) && m.nav.floorAt(a.pos.x + wish.x * 7, a.pos.y, a.pos.z + wish.z * 7, 3) > -Infinity) { if (rng.chance(0.5)) jump = true; else i.slide = true; }
      }
    } else if (!foe && a.grounded && left > 14 && step?.kind === 'walk' && flatDist(step.pos, a.pos) > 6 && rng.chance(0.012)) i.slide = true;

    // never run off the edge of the world by accident
    if (a.grounded && !jump && m.map.killY > -60 && (!step || step.kind === 'walk')) {
      if (m.nav.floorAt(a.pos.x + wish.x * 1.2, a.pos.y, a.pos.z + wish.z * 1.2, 20) === -Infinity) {
        const back = this.path[Math.max(0, this.at - 1)]?.pos ?? a.pos, q = sub(back, a.pos), l = Math.hypot(q.x, q.z);
        wish = l > 0.4 ? v3(q.x / l, 0, q.z / l) : v3();
        this.replanAt = Math.min(this.replanAt, m.time + 0.15);
      }
    }
    // over the void: steer for an island we can still reach, then double jump, then hook a pin
    if (m.map.killY > -60 && !a.grounded && !a.rope && a.padT <= 0 && step?.kind !== 'jump' && !this.landsSafely(m, a)) {
      const to = this.nearestLanding(m, a);
      if (to) wish = to;
      if (a.vel.y < -3) {
        if (a.airJumps > 0) jump = true;
        else if (!i.swing) {
          let best: V3 | null = null, bd = 50;
          for (const p of m.map.anchors) { const d = dist(p, a.pos); if (d < bd && p.y > a.pos.y + 4 && m.spatial.hasLineOfSight(eyeOf(a), p)) { bd = d; best = p; } }
          if (best) { const q = sub(best, eyeOf(a)); i.yaw = yawOf(q); i.pitch = pitchOf(q); i.swing = true; this.ropeUntil = m.time + 1.2; }
        }
      }
    }
    i.jump = jump && !a.held.jump;
    return wish;
  }

  /** Follows the arc we are on and says whether it ends on top of something. */
  private landsSafely(m: Match, a: Actor, vel: V3 = a.vel): boolean {
    if (m.map.killY < -60) return true;
    let from = v3(a.pos.x, a.pos.y + 0.3, a.pos.z);
    for (let t = 0.12; t < 2.8; t += 0.12) {
      const p = v3(a.pos.x + vel.x * t, a.pos.y + 0.3 + vel.y * t - 0.5 * MOVE.gravity * t * t, a.pos.z + vel.z * t);
      if (Math.abs(p.x) > m.map.halfX || Math.abs(p.z) > m.map.halfZ || p.y < m.map.killY) return false;
      const h = m.spatial.segmentcastSolids(from, p);
      if (h.hit) return h.normal.y > 0.5;
      from = p;
    }
    return false;
  }

  /** The direction of the closest ground we could still drift onto, counting the speed we already carry. */
  private nearestLanding(m: Match, a: Actor, hanging = false): V3 | null {
    let best: V3 | null = null, bd = Infinity;
    for (const n of m.nav.near(a.pos, 30)) {
      if (hanging) { const x = n.x - a.pos.x, z = n.z - a.pos.z, d = Math.hypot(x, z); if (d < bd) { bd = d; best = v3(x / (d || 1), 0, z / (d || 1)); } continue; }
      const drop = a.pos.y - n.y + (a.airJumps > 0 ? 1.8 : 0);
      if (drop < 0.3) continue;
      const t = (Math.max(a.vel.y, a.airJumps > 0 ? 0 : -99) + Math.sqrt(Math.max(0, a.vel.y ** 2 + 2 * MOVE.gravity * drop))) / MOVE.gravity;
      const x = n.x - a.pos.x - a.vel.x * t, z = n.z - a.pos.z - a.vel.z * t, d = Math.hypot(x, z) / Math.max(0.15, t);
      if (d < bd) { bd = d; const l = Math.hypot(x, z) || 1; best = v3(x / l, 0, z / l); }
    }
    return best;
  }

  private aim(m: Match, a: Actor, foe: Actor | null, wish: V3, dt: number): void {
    const i = this.intent, { rng, skill } = this;
    i.fire = false;
    let yaw = i.yaw, pitch = 0, turn = 6;
    if (foe) {
      const spec = WEAPONS[a.weapon], eye = eyeOf(a), head = a.weapon === 2 || rng.chance(0.002);
      const mark = head ? eyeOf(foe) : chestOf(foe);
      const t = dist(eye, mark) / spec.speed;
      const aimAt = add(mark, foe.vel, t), d = sub(aimAt, eye), range = len(d);
      // error drifts, and grows when either side is moving fast across the view
      if (m.time > this.errT) {
        this.errT = m.time + 0.16 + rng.next() * 0.22;
        const rel = sub(foe.vel, a.vel), across = Math.hypot(rel.x * d.z - rel.z * d.x, rel.y * range) / (range * range);
        const e = skill.error * (1 + clamp(across * 1.1, 0, 1.6)) * (foe.powers.moth > 0 ? 2 : 1);
        this.errYaw = (rng.next() + rng.next() - 1) * e; this.errPitch = (rng.next() + rng.next() - 1) * e * 0.8;
      }
      yaw = yawOf(d) + this.errYaw; pitch = pitchOf(d) + this.errPitch; turn = skill.turn;
      const off = Math.hypot(wrap(yaw - i.yaw), pitch - i.pitch);
      if (m.time >= this.lockAt && off < 0.09 + 0.9 / range && range < spec.speed * spec.life * 0.95) {
        this.burst -= dt;
        if (this.burst < -(1 - skill.burst) * 0.7) this.burst = 0.3 + rng.next() * 0.6;
        i.fire = this.burst > 0 && (spec.auto || !a.held.fire);
      }
    } else if (a.rope) { yaw = yawOf(m.time > this.ropeUntil && m.map.killY > -60 ? wish : a.vel); pitch = 0.1; }
    else if (Math.hypot(wish.x, wish.z) > 0.1) { yaw = yawOf(wish); pitch = 0; }
    const k = 1 - Math.exp(-turn * dt);
    i.yaw = wrap(i.yaw + clamp(wrap(yaw - i.yaw) * k, -skill.turn * 1.6 * dt, skill.turn * 1.6 * dt));
    i.pitch += (clamp(pitch, -1.3, 1.3) - i.pitch) * k;
  }
}
