import { BODY, EYELET, MOVE, ROPE } from './config';
import { carryDir, carryPoint, findEntry } from './eyelets';
import { add, clamp, clone, copy, dist, dot, len, lookDir, pitchOf, sub, v3, yawOf } from './math';
import type { Spatial } from './spatial';
import type { Actor, EyeletPair, Intent, MapDef, SimEvent, Solid, V3 } from './types';

export interface MoveWorld { map: MapDef; spatial: Spatial; pairs: EyeletPair[]; emit: (e: SimEvent) => void }

export const heightOf = (a: Actor): number => (a.mode === 'slide' ? BODY.slide : BODY.stand);
export const eyeOf = (a: Actor): V3 => ({ x: a.pos.x, y: a.pos.y + (a.mode === 'slide' ? BODY.slideEye : BODY.eye), z: a.pos.z });
export const chestOf = (a: Actor): V3 => ({ x: a.pos.x, y: a.pos.y + heightOf(a) * 0.62, z: a.pos.z });

const scratch: Solid[] = [];

interface Contact { grounded: boolean; wallN: V3 | null; wallId: number }

/** Pushes an upright body out of the map, steps up small ledges, and reports floor and wall contact. */
export function collide(spatial: Spatial, p: V3, v: V3, h: number, out: Contact): void {
  const r = BODY.radius, pad = r + MOVE.wallProbe + 0.1;
  const near = spatial.queryAabb(p.x - pad, p.y - 0.4, p.z - pad, p.x + pad, p.y + h + 0.4, p.z + pad, scratch);
  out.grounded = false; out.wallN = null; out.wallId = -1;

  for (let pass = 0; pass < 2; pass++) {
    for (const b of near) {
      if (p.x + r <= b.minX || p.x - r >= b.maxX || p.z + r <= b.minZ || p.z - r >= b.maxZ) continue;
      if (p.y + h <= b.minY + 0.05 || p.y >= b.maxY - 0.01) continue;
      if (b.maxY - p.y <= BODY.step && v.y <= 3.5) continue;
      const x0 = p.x + r - b.minX, x1 = b.maxX - p.x + r, z0 = p.z + r - b.minZ, z1 = b.maxZ - p.z + r;
      const px = x0 < x1 ? -x0 : x1, pz = z0 < z1 ? -z0 : z1;
      const head = p.y + h - b.minY, feet = b.maxY - p.y;
      if (head < 0.45 && head < Math.min(Math.abs(px), Math.abs(pz)) && v.y > 0) continue; // ceiling pass deals with it
      if (feet < 0.35 && feet < Math.min(Math.abs(px), Math.abs(pz)) && v.y <= 0) continue; // floor pass deals with it
      const alongX = Math.abs(px) <= Math.abs(pz);
      const n = alongX ? v3(Math.sign(px)) : v3(0, 0, Math.sign(pz));
      p.x += alongX ? px : 0; p.z += alongX ? 0 : pz;
      const into = v.x * n.x + v.z * n.z;
      if (into < 0) { v.x -= n.x * into; v.z -= n.z * into; }
      if (b.maxY - b.minY >= 3) { out.wallN = n; out.wallId = b.id; }
    }
  }

  let floor = -Infinity;
  const f = r - 0.03;
  for (const b of near) {
    if (p.x + f <= b.minX || p.x - f >= b.maxX || p.z + f <= b.minZ || p.z - f >= b.maxZ) continue;
    if (v.y > 0 && p.y + h > b.minY && p.y < b.minY) { p.y = b.minY - h; v.y = 0; continue; }
    const top = b.maxY - p.y;
    if (v.y <= 1.2 && top <= BODY.step && top >= -0.14 && b.maxY > floor) floor = b.maxY;
  }
  if (floor > -Infinity) { p.y = floor; if (v.y < 0) v.y = 0; out.grounded = true; out.wallN = null; return; }

  if (out.wallN) return;
  const reach = r + MOVE.wallProbe, y = p.y + 0.9;
  for (const b of near) {
    if (b.maxY - b.minY < 3 || y < b.minY + 0.3 || y > b.maxY - 0.2) continue;
    let n: V3 | null = null;
    if (p.z + r > b.minZ && p.z - r < b.maxZ) {
      if (p.x <= b.minX && b.minX - p.x <= reach) n = v3(-1); else if (p.x >= b.maxX && p.x - b.maxX <= reach) n = v3(1);
    }
    if (!n && p.x + r > b.minX && p.x - r < b.maxX) {
      if (p.z <= b.minZ && b.minZ - p.z <= reach) n = v3(0, 0, -1); else if (p.z >= b.maxZ && p.z - b.maxZ <= reach) n = v3(0, 0, 1);
    }
    if (n) { out.wallN = n; out.wallId = b.id; return; }
  }
}

/** The point a thread would catch on right now, or null. Pins with glass heads are preferred over bare cloth. */
export function threadTarget(w: MoveWorld, a: Actor): V3 | null {
  const eye = eyeOf(a), look = lookDir(a.yaw, a.pitch);
  const range = ROPE.range * (a.powers.long > 0 ? 1.45 : 1);
  let best: V3 | null = null, bestScore: number = ROPE.cone;
  for (const p of w.map.anchors) {
    const d = sub(p, eye), l = len(d);
    if (l > range || l < ROPE.minDist || p.y < eye.y + 0.5) continue;
    const score = dot(d, look) / l;
    if (score > bestScore && w.spatial.hasLineOfSight(eye, p)) { bestScore = score; best = p; }
  }
  if (best) return best;
  const hit = w.spatial.raycastSolids(eye, look, range);
  return hit.hit && hit.t > ROPE.minDist && hit.point.y > eye.y + 1.2 ? hit.point : null;
}

export function dropRope(w: MoveWorld, a: Actor): void {
  if (!a.rope) return;
  a.rope = null; a.swingLock = true;
  w.emit({ t: 'detach', id: a.id });
}

function jump(w: MoveWorld, a: Actor, look: V3): void {
  const boost = a.powers.spring > 0 ? 1.28 : 1;
  const refill = a.powers.spring > 0 ? 3 : 1;
  if (a.rope) {
    dropRope(w, a);
    a.vel.y = Math.max(a.vel.y + 3, ROPE.hopUp * boost);
    a.vel.x += look.x * ROPE.hopForward; a.vel.z += look.z * ROPE.hopForward;
    a.airJumps = refill;
    w.emit({ t: 'jump', id: a.id, kind: 'launch' });
  } else if (a.grounded || a.coyote > 0) {
    if (a.mode === 'slide') {
      const s = Math.hypot(a.vel.x, a.vel.z) || 1;
      a.vel.x += (a.vel.x / s) * MOVE.slideHop; a.vel.z += (a.vel.z / s) * MOVE.slideHop;
    }
    a.vel.y = MOVE.jump * boost; a.airJumps = refill;
    w.emit({ t: 'jump', id: a.id, kind: 'jump' });
  } else if (a.wallN) {
    a.vel.x = a.vel.x * 0.75 + a.wallN.x * MOVE.kickOut; a.vel.z = a.vel.z * 0.75 + a.wallN.z * MOVE.kickOut;
    a.vel.y = MOVE.kickUp * boost; a.airJumps = refill;
    a.wallBlockId = a.wallId; a.wallBlockT = 0.35;
    w.emit({ t: 'jump', id: a.id, kind: 'kick' });
  } else if (a.airJumps > 0) {
    a.airJumps--;
    a.vel.y = Math.max(a.vel.y, 0) * 0.2 + MOVE.doubleJump * boost;
    w.emit({ t: 'jump', id: a.id, kind: 'double' });
  } else return;
  a.jumpBuf = 0; a.coyote = 0; a.grounded = false; a.wallN = null; a.mode = 'air';
}

const contact: Contact = { grounded: false, wallN: null, wallId: -1 };

export function stepMovement(w: MoveWorld, a: Actor, i: Intent, dt: number): void {
  a.yaw = i.yaw; a.pitch = clamp(i.pitch, -1.54, 1.54);
  copy(a.prev, a.pos);
  for (const k of ['slideCd', 'wallBlockT', 'coyote', 'jumpBuf', 'padT', 'eyeletCd', 'eyeletT'] as const) a[k] = Math.max(0, a[k] - dt);

  const v = a.vel;
  const fast = a.powers.rush > 0 ? 1.35 : 1;
  const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
  let wx = i.mx * cy - i.mz * sy, wz = -i.mx * sy - i.mz * cy;
  const wl = Math.hypot(wx, wz);
  if (wl > 1) { wx /= wl; wz /= wl; }
  const look = lookDir(a.yaw, a.pitch);

  // jump
  if (i.jump && !a.held.jump) a.jumpBuf = MOVE.buffer;
  if (a.jumpBuf > 0) jump(w, a, look);

  // thread
  if (!i.swing) { a.swingLock = false; if (a.rope) { dropRope(w, a); a.swingLock = false; } }
  else if (!a.rope && !a.swingLock) {
    const t = threadTarget(w, a);
    if (t) {
      a.rope = { anchor: clone(t), len: Math.max(ROPE.minLen, dist(chestOf(a), t) * 0.94), blocked: 0, thread: null };
      a.airJumps = a.powers.spring > 0 ? 3 : 1; a.grounded = false; a.wallN = null; a.mode = 'swing';
      if (v.y < 1) v.y += 2;
      w.emit({ t: 'attach', id: a.id, pos: clone(t) });
    }
  }

  // slide
  let speed = Math.hypot(v.x, v.z);
  if (i.slide && a.grounded && a.mode !== 'slide' && a.slideCd <= 0 && speed > MOVE.slideMin) {
    a.mode = 'slide'; a.slideT = MOVE.slideTime;
    const to = Math.max(speed, Math.min(MOVE.slideMax * fast, speed + MOVE.slideBoost));
    v.x *= to / speed; v.z *= to / speed;
    w.emit({ t: 'slide', id: a.id });
  }
  if (a.mode === 'slide') {
    a.slideT -= dt;
    const roomy = w.spatial.queryAabb(a.pos.x - 0.35, a.pos.y + 1.05, a.pos.z - 0.35, a.pos.x + 0.35, a.pos.y + BODY.stand, a.pos.z + 0.35, scratch).length === 0;
    if (roomy && (!i.slide || a.slideT <= 0 || speed < 4 || !a.grounded)) { a.mode = a.grounded ? 'ground' : 'air'; a.slideCd = MOVE.slideCooldown; }
  }

  // steer
  speed = Math.hypot(v.x, v.z);
  if (a.rope) a.mode = 'swing';
  else if (a.mode === 'slide') {
    const k = Math.exp(-MOVE.slideDrag * dt); v.x = v.x * k + wx * 9 * dt; v.z = v.z * k + wz * 9 * dt;
  } else if (a.grounded) {
    a.mode = 'ground';
    const top = MOVE.run * fast;
    if (wl > 0.05) {
      if (speed > top * 1.03) {
        const k = Math.exp(-MOVE.overspeedDrag * dt), turn = 1 - Math.exp(-6 * dt), s = speed * k;
        v.x += (wx * s - v.x) * turn; v.z += (wz * s - v.z) * turn;
      } else { const k = 1 - Math.exp(-MOVE.groundAccel * dt); v.x += (wx * top - v.x) * k; v.z += (wz * top - v.z) * k; }
    } else { const k = Math.exp(-MOVE.stopDrag * dt); v.x *= k; v.z *= k; }
  } else {
    const wallOk = a.wallN && i.mz > 0.1 && speed > MOVE.wallMin && a.wallT < MOVE.wallTime && v.y < 9 && !(a.wallBlockT > 0 && a.wallBlockId === a.wallId);
    if (wallOk && a.wallN) {
      if (a.mode !== 'wall') { a.mode = 'wall'; v.y = clamp(v.y, -1, 4); a.airJumps = a.powers.spring > 0 ? 3 : 1; }
      a.wallT += dt;
      const tx = -a.wallN.z, tz = a.wallN.x, along = v.x * tx + v.z * tz, s = Math.sign(along) || 1;
      const goal = Math.max(Math.abs(along), MOVE.wallSpeed * fast); // only speed along the wall counts, or hugging it would add more
      v.x = tx * s * goal - a.wallN.x * 1.2; v.z = tz * s * goal - a.wallN.z * 1.2;
    } else {
      if (a.mode === 'wall') { a.wallBlockId = a.wallId; a.wallBlockT = 0.5; }
      a.mode = 'air';
      if (wl > 0.05) {
        const top = MOVE.airMax * fast, along = v.x * wx + v.z * wz;
        const acc = Math.min(MOVE.airAccel * (a.padT > 0 ? 0.2 : 1) * dt, Math.max(0, top - along));
        v.x += wx * acc; v.z += wz * acc;
        const now = Math.hypot(v.x, v.z), cap = Math.max(speed, top);
        if (now > cap) { v.x *= cap / now; v.z *= cap / now; }
      }
    }
  }

  // gravity
  if (!a.grounded || a.rope) v.y -= (a.mode === 'wall' ? MOVE.wallGravity : MOVE.gravity) * dt;
  else v.y = Math.min(v.y, 0) - 2 * dt;
  if (a.powers.feather > 0 && i.jump && !a.rope && v.y < -2.6) v.y = -2.6;
  v.y = Math.max(v.y, MOVE.fallCap);
  const total = len(v);
  if (total > MOVE.speedCap) { const k = MOVE.speedCap / total; v.x *= k; v.y *= k; v.z *= k; }

  const next = add(a.pos, v, dt);
  if (a.rope) swing(w, a, next, look, wl > 0.05 ? v3(wx, 0, wz) : null, i.mz, dt);

  // through an eyelet?
  const h = heightOf(a);
  const centre = v3(a.pos.x, a.pos.y + h / 2, a.pos.z);
  const hole = a.eyeletCd <= 0 ? findEntry(w.pairs, centre, v, h, dt) : null;
  if (hole) { passThrough(w, a, hole.entry, hole.exit, centre, h); return; }

  // move in short hops so nothing is skipped at speed
  const d = sub(next, a.pos), steps = Math.max(1, Math.ceil(len(d) / 0.38));
  const wasGrounded = a.grounded, fall = v.y;
  let wallN: V3 | null = null, wallId = -1, grounded = false;
  for (let s = 0; s < steps; s++) {
    a.pos.x += d.x / steps; a.pos.y += d.y / steps; a.pos.z += d.z / steps;
    const bx = v.x, by = v.y, bz = v.z;
    collide(w.spatial, a.pos, v, h, contact);
    if (v.x !== bx) d.x = v.x * dt; if (v.y !== by) d.y = v.y * dt; if (v.z !== bz) d.z = v.z * dt;
    grounded = contact.grounded; wallN = contact.wallN; wallId = contact.wallId;
  }
  const m = w.map, edge = BODY.radius;
  if (Math.abs(a.pos.x) > m.halfX - edge) { a.pos.x = clamp(a.pos.x, -m.halfX + edge, m.halfX - edge); if (v.x * a.pos.x > 0) v.x = 0; }
  if (Math.abs(a.pos.z) > m.halfZ - edge) { a.pos.z = clamp(a.pos.z, -m.halfZ + edge, m.halfZ - edge); if (v.z * a.pos.z > 0) v.z = 0; }

  a.grounded = grounded && !(a.rope && v.y > 0.5);
  if (wallId !== a.wallId && wallId >= 0) a.wallT = Math.min(a.wallT, 0.3);
  a.wallN = a.grounded ? null : wallN; if (wallId >= 0) a.wallId = wallId;
  if (a.grounded) {
    a.coyote = MOVE.coyote; a.wallT = 0; a.airJumps = a.powers.spring > 0 ? 3 : 1;
    if (!wasGrounded && fall < -6) w.emit({ t: 'land', id: a.id, speed: -fall });
    for (const p of m.pads) {
      if (a.padT <= 0 && Math.abs(p.pos.y - a.pos.y) < 0.9 && Math.hypot(p.pos.x - a.pos.x, p.pos.z - a.pos.z) < 1.5) {
        copy(v, p.vel); a.padT = p.time * 0.75; a.grounded = false; a.coyote = 0; a.mode = 'air';
        w.emit({ t: 'pad', id: a.id });
      }
    }
  }
}

function swing(w: MoveWorld, a: Actor, next: V3, look: V3, wish: V3 | null, forward: number, dt: number): void {
  const rope = a.rope!, v = a.vel, strong = a.powers.long > 0 ? 1.4 : 1;
  const chest = add(next, v3(0, 1.1, 0));
  // the thread must stay clear: as far as the pin, or as far as the eyelet it runs through
  const exit = rope.thread?.exit, end = exit ? add(exit.pos, exit.n, 0.15) : rope.anchor;
  if (exit && dot(sub(chest, exit.pos), exit.n) < -0.2) { dropRope(w, a); return; }
  rope.blocked = w.spatial.segmentcastSolids(chest, end, undefined, undefined, 0.03, 0.93).hit ? rope.blocked + 1 : 0;
  if (rope.blocked > 8) { dropRope(w, a); return; }
  const r = sub(chest, rope.anchor), l = len(r);
  if (l < 1e-3) return;
  const n = { x: r.x / l, y: r.y / l, z: r.z / l };
  const pumpMax = ROPE.pumpMax * strong, s = len(v);
  if (wish && s < pumpMax) {
    const push = forward > 0.1 ? { x: wish.x + look.x * 0.4, y: look.y * 0.4, z: wish.z + look.z * 0.4 } : wish;
    const along = dot(push, n), t = sub(push, { x: n.x * along, y: n.y * along, z: n.z * along }), tl = len(t);
    if (tl > 1e-3) { const dv = Math.min(pumpMax - s, ROPE.pump * strong * dt) / tl; v.x += t.x * dv; v.y += t.y * dv; v.z += t.z * dv; }
  }
  if (forward > 0.1) rope.len = Math.max(ROPE.minLen, rope.len - ROPE.reel * strong * dt);
  if (l > rope.len) {
    const ex = Math.min(l - rope.len, 0.5);
    next.x -= n.x * ex; next.y -= n.y * ex; next.z -= n.z * ex;
    const out = dot(v, n);
    if (out > 0) { v.x -= n.x * out; v.y -= n.y * out; v.z -= n.z * out; }
  }
}

function passThrough(w: MoveWorld, a: Actor, entry: Parameters<typeof carryDir>[1] & { owner: number; slot: 0 | 1 }, exit: typeof entry, centre: V3, h: number): void {
  const from = clone(a.pos);
  const ext = Math.abs(exit.n.y) > 0.7 ? h / 2 : BODY.radius;
  const out = carryPoint(centre, entry, exit);
  const depth = dot(sub(out, exit.pos), exit.n);
  copy(a.pos, add(out, exit.n, ext + 0.08 - depth)); a.pos.y -= h / 2;
  copy(a.vel, carryDir(a.vel, entry, exit));
  const along = dot(a.vel, exit.n), least = exit.n.y > 0.7 ? EYELET.floorExit : 5;
  if (along < least) copy(a.vel, add(a.vel, exit.n, least - along));
  if (Math.abs(exit.n.y) < 0.7) {
    const top = add(exit.pos, exit.n, 0.6);
    const down = w.spatial.raycastSolids(top, v3(0, -1, 0), EYELET.ry + 1);
    if (down.hit) a.pos.y = Math.max(a.pos.y, down.point.y);
  }
  const look = carryDir(lookDir(a.yaw, a.pitch), entry, exit);
  a.yaw = yawOf(look); a.pitch = pitchOf(look);

  let threaded = false;
  if (a.rope) {
    const t = a.rope.thread;
    if (t && t.exit === entry) { a.rope.anchor = clone(t.real); a.rope.thread = null; } // stepped back out
    else if (t) dropRope(w, a);
    else {
      a.rope.thread = { real: clone(a.rope.anchor), entry, exit };
      a.rope.anchor = carryPoint(a.rope.anchor, entry, exit);
      threaded = true;
    }
  }
  a.eyeletCd = EYELET.cooldown; a.eyeletT = EYELET.flairTime; a.grounded = false; a.wallN = null; a.coyote = 0;
  if (a.mode !== 'slide') a.mode = a.rope ? 'swing' : 'air';
  copy(a.prev, a.pos);
  w.emit({ t: 'cross', id: a.id, yaw: a.yaw, pitch: a.pitch, threaded, from, to: clone(a.pos) });
}
