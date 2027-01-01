import { Audio } from './core/audio';
import { Input } from './core/input';
import { loadSave, storeSave, type Save, type Settings } from './core/settings';
import { Stage } from './render/stage';
import { BotBrain } from './sim/bot';
import { DT, FLAIR, LIFE, MODES, PICKUP, POWERS, POWER_IDS, WEAPONS } from './sim/config';
import { getMap, MAP_IDS } from './sim/maps/index';
import { Match } from './sim/match';
import { SeededRng } from './core/rng';
import type { Difficulty, DownCause, Flair, Intent, MapId, ModeId, Phase, PowerId, SimEvent, Team, V3, WeaponId } from './sim/types';

export type Screen = 'menu' | 'play' | 'paused' | 'over';
export interface FeedItem { key: number; by: string; byTeam: Team | -1; who: string; whoTeam: Team; cause: DownCause; head: boolean; flair: Flair; mine: boolean }
export interface Row { id: number; name: string; team: Team; kos: number; downs: number; assists: number; patch: number; damage: number; alive: boolean; you: boolean }
export interface Hud {
  phase: Phase; count: number; score: [number, number]; target: number; clock: number; overtime: boolean; mode: ModeId; holder: Team | null; contested: boolean; patchIn: number;
  hp: number; shield: number; alive: boolean; respawn: number; killer: string; killerTeam: Team | -1; cause: DownCause | null;
  weapon: WeaponId; ammo: number; mag: number; reload: number; speed: number; flair: Flair; eyelets: [boolean, boolean]; swinging: boolean;
  powers: { id: PowerId; left: number; total: number }[]; feed: FeedItem[]; toast: { key: number; title: string; note: string; tint: number } | null;
  rows: Row[]; board: boolean; tip: { text: string; keys: string } | null; fps: number; calls: number; locked: boolean; pad: boolean; streak: number;
}
export interface State { screen: Screen; map: MapId; mode: ModeId; difficulty: Difficulty; save: Save; hud: Hud | null; winner: Team | null; error: string | null; pulse: number }

const TIPS: { text: string; keys: string; pad: string; done: (g: Progress) => boolean }[] = [
  { text: 'Run across the floor', keys: 'W A S D', pad: 'Left stick', done: (g) => g.ran > 14 },
  { text: 'Jump, then jump again in the air', keys: 'Space, Space', pad: 'A, A', done: (g) => g.doubles > 0 },
  { text: 'Look up at a glowing pin and hold to swing', keys: 'Right mouse or E', pad: 'Left trigger', done: (g) => g.swings > 0 },
  { text: 'Press jump in mid-swing to launch', keys: 'Space', pad: 'A', done: (g) => g.launches > 0 },
  { text: 'Sew two eyelets, then step through', keys: 'Q and F', pad: 'LB and RB', done: (g) => g.crosses > 0 },
  { text: 'Swing through an eyelet to fight Threaded: +50% damage', keys: 'Hold swing and go through', pad: 'Hold swing and go through', done: (g) => g.threaded > 0 },
];
interface Progress { ran: number; doubles: number; swings: number; launches: number; crosses: number; threaded: number }

/** Owns the frame loop and joins simulation, drawing, sound and menus. */
export class Game {
  state: State; readonly stage: Stage; readonly input: Input; readonly audio: Audio;
  match: Match | null = null; readonly markers: Record<string, HTMLElement | null> = {};
  private readonly subs = new Set<() => void>(); private raf = 0; private last = 0; private acc = 0; private now = 0; private hudAt = 0; private alive = true;
  private feed: (FeedItem & { until: number })[] = []; private toast: (Hud['toast'] & { until: number }) | null = null; private serial = 1;
  private killer = -1; private cause: DownCause | null = null; private progress: Progress = { ran: 0, doubles: 0, swings: 0, launches: 0, crosses: 0, threaded: 0 }; private tip = 0; private tipAt = 0; private counted = 9; private heat = 0;
  private readonly intents = new Map<number, Intent>(); private pilot: BotBrain | null = null; private readonly ro: ResizeObserver; private seed: number | null = null;
  errors: string[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    const save = loadSave(), q = new URLSearchParams(location.search), ok = <T extends string>(v: string | null, all: readonly string[], d: string): T => (v && all.includes(v) ? v : all.includes(d) ? d : all[0]) as T;
    this.state = { screen: 'menu', map: ok(q.get('map'), MAP_IDS, save.last.map), mode: ok(q.get('mode'), ['skirmish', 'patch'], save.last.mode), difficulty: ok(q.get('difficulty'), ['standard', 'relaxed', 'sharp'], save.last.difficulty), save, hud: null, winner: null, error: null, pulse: 0 };
    if (q.has('seed')) this.seed = Number(q.get('seed')) || 1;
    const s = (): Settings => this.state.save.settings;
    this.stage = new Stage(canvas, s); this.audio = new Audio(s); this.input = new Input(canvas, s);
    this.input.onMenu = (c) => this.padMenu(c);
    this.input.onPause = () => this.pause(); this.input.onLockLost = () => this.pause();
    this.ro = new ResizeObserver(() => { const b = canvas.parentElement!.getBoundingClientRect(); this.stage.resize(b.width, b.height); }); this.ro.observe(canvas.parentElement!);
    document.addEventListener('visibilitychange', this.onHide); canvas.addEventListener('webglcontextlost', this.onLost);
    this.attract(); if (q.get('autostart') === '1') this.play();
    this.raf = requestAnimationFrame(this.loop);
  }
  private readonly onHide = (): void => { if (document.hidden) { this.pause(); this.audio.quiet(true); } else this.audio.quiet(false); };
  private readonly onLost = (e: Event): void => { e.preventDefault(); this.set({ error: 'The graphics driver restarted. Reload the page to carry on.' }); };

  subscribe = (f: () => void): (() => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = (): State => this.state;
  set(p: Partial<State>): void { this.state = { ...this.state, ...p }; for (const f of this.subs) f(); }

  choose(p: Partial<Pick<State, 'map' | 'mode' | 'difficulty'>>): void {
    const moved = p.map && p.map !== this.state.map; this.set(p); const { map, mode, difficulty, save } = this.state;
    save.last = { map, mode, difficulty }; storeSave(save); this.audio.play('ui'); if (moved) this.attract();
  }
  settings(p: Partial<Settings>): void {
    const save = { ...this.state.save, settings: { ...this.state.save.settings, ...p } }; storeSave(save); this.set({ save });
    this.audio.apply(); if (p.quality) this.stage.applyQuality(); if (p.tips) { this.tip = 0; this.tipAt = 0; this.progress = { ran: 0, doubles: 0, swings: 0, launches: 0, crosses: 0, threaded: 0 }; }
  }
  /** A bot match played behind the menu, on whichever map is selected. */
  private attract(): void {
    const m = new Match({ map: getMap(this.state.map), mode: 'skirmish', difficulty: 'standard', seed: 7, spectate: true }); for (let i = 0; i < 420; i++) m.step(this.intents);
    this.match = m; this.stage.load(m); this.audio.setMap(this.state.map);
  }
  play(): void {
    const { map, mode, difficulty } = this.state, m = new Match({ map: getMap(map), mode, difficulty, seed: this.seed ?? (Date.now() & 0xffffff) });
    this.match = m; this.stage.load(m); this.audio.start(); this.audio.setMap(map); this.feed = []; this.toast = null; this.killer = -1; this.cause = null; this.acc = 0; this.tip = 0; this.tipAt = 0; this.counted = 9; this.pilot = null;
    this.progress = { ran: 0, doubles: 0, swings: 0, launches: 0, crosses: 0, threaded: 0 };
    this.input.clear(); this.input.yaw = m.actors[0].yaw; this.input.pitch = 0; this.input.weapon = 0; this.input.active = true; this.input.lock();
    this.set({ screen: 'play', winner: null, hud: this.hud() });
  }
  pause(): void { if (this.state.screen !== 'play' || !this.match || this.match.phase === 'over') return; this.input.active = false; this.input.clear(); this.input.unlock(); this.set({ screen: 'paused' }); }
  resume(): void { if (this.state.screen !== 'paused') return; this.input.active = true; this.input.lock(); this.audio.start(); this.last = performance.now(); this.set({ screen: 'play' }); }
  quit(): void { this.input.active = false; this.input.clear(); this.input.unlock(); this.set({ screen: 'menu', hud: null }); this.attract(); }
  /** Lets a gamepad work the menus by moving the page's own focus. */
  private padMenu(cmd: 'next' | 'prev' | 'less' | 'more' | 'ok' | 'back'): void {
    const root: ParentNode = document.querySelector('[role=dialog]') ?? document, all = [...root.querySelectorAll<HTMLElement>('button, input')].filter((e) => e.offsetParent), el = document.activeElement as HTMLElement | null, at = el ? all.indexOf(el) : -1;
    if (cmd === 'back') { if (this.state.screen === 'paused') el?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return; }
    if (at < 0) { (root.querySelector<HTMLElement>('[data-first], [data-testid=play]') ?? all[0])?.focus(); return; }
    if (cmd === 'ok') { this.audio.start(); el!.click(); return; }
    if (el instanceof HTMLInputElement && el.type === 'range' && (cmd === 'less' || cmd === 'more')) { if (cmd === 'more') el.stepUp(2); else el.stepDown(2); el.dispatchEvent(new Event('input', { bubbles: true })); return; }
    all[(at + (cmd === 'next' || cmd === 'more' ? 1 : -1) + all.length) % all.length].focus();
  }
  /** Test and demo aid: lets a bot hold the controls while the player's view stays on. */
  autopilot(on: boolean): void { this.pilot = on && this.match ? new BotBrain(0, 'standard', new SeededRng(5)) : null; if (this.pilot && this.match) this.pilot.reset(this.match, this.match.actors[0]); }

  private readonly loop = (t: number): void => {
    if (!this.alive) return; this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, Math.max(0, (t - (this.last || t)) / 1000)); this.last = t;
    try { this.tick(dt); } catch (e) { this.alive = false; cancelAnimationFrame(this.raf); this.input.unlock(); const msg = e instanceof Error ? e.message : String(e); this.errors.push(msg); console.error(e); this.set({ error: `Something came apart: ${msg}` }); }
  };

  private tick(dt: number): void {
    const m = this.match; if (!m) return; const scr = this.state.screen, moving = scr === 'play' || scr === 'menu' || scr === 'over';
    this.input.frame(dt);
    if (moving) {
      this.now += dt; const over = m.phase === 'over' && scr === 'play', rate = over ? 0.3 : 1; this.acc = Math.min(this.acc + dt * rate, DT * 6);
      while (this.acc >= DT) {
        this.acc -= DT;
        if (scr === 'play') this.intents.set(0, this.pilot ? { ...this.pilot.step(m, m.actors[0], DT) } : this.input.intent());
        m.step(this.intents); for (const e of m.events) this.onEvent(m, e);
        if (this.pilot) { this.input.yaw = this.pilot.intent.yaw; this.input.pitch = this.pilot.intent.pitch; }
      }
      if (scr === 'menu' && m.phase === 'over' && m.time - m.phaseAt > 2) this.attract();
      if (over && m.time - m.phaseAt > 1) this.finish(m);
    }
    const me = m.actors[0], eyes = scr === 'play' || scr === 'paused';
    const r = this.stage.frame(moving ? this.acc / DT : 1, moving ? dt : 0, this.now, { mode: eyes ? 'eyes' : 'orbit', yaw: this.input.yaw, pitch: this.input.pitch, killer: this.killer });
    if (r.step) this.audio.play('step');
    if (eyes) { this.audio.listen(me.pos.x, me.pos.y, me.pos.z, this.input.yaw); this.heat *= Math.exp(-dt * 0.22); this.audio.heat = m.phase === 'live' ? Math.min(1, 0.3 + this.heat) : 0.1; this.place(m); } else this.audio.heat = 0;
    if (scr === 'play') {
      if (me.mode === 'ground') this.progress.ran += Math.hypot(me.vel.x, me.vel.z) * dt;
      if (!me.rope && this.state.save.settings.swingToggle && me.swingLock) this.input.ropeLost();
      const c = Math.ceil(4 - m.time); if (m.phase === 'countdown' && c < this.counted && c > 0 && c < 4) { this.counted = c; this.audio.play('tick'); }
      this.hudAt -= dt; if (this.hudAt <= 0) { this.hudAt = 0.06; this.set({ hud: this.hud() }); }
    }
  }

  private finish(m: Match): void {
    const me = m.actors[0], c = this.state.save.career, save: Save = { ...this.state.save, career: { matches: c.matches + 1, wins: c.wins + (m.winner === me.team ? 1 : 0), kos: c.kos + me.kos, downs: c.downs + me.downs, bestKos: Math.max(c.bestKos, me.kos), threaded: c.threaded + this.progress.threaded } };
    storeSave(save); this.input.active = false; this.input.clear(); this.input.unlock(); this.audio.play(m.winner === me.team ? 'win' : 'lose'); this.set({ screen: 'over', winner: m.winner, hud: this.hud(), save });
  }

  private onEvent(m: Match, e: SimEvent): void {
    this.stage.onEvent(e); if (this.state.screen !== 'play') return;
    const a = this.audio, mine = 'id' in e && e.id === 0, at = 'id' in e && !mine ? m.actors[e.id].pos : undefined;
    if (e.t === 'shot') a.play(`shot${e.weapon}`, at, mine ? 0.7 : 0.85);
    else if (e.t === 'impact') a.play('impact', e.pos, 0.5);
    else if (e.t === 'hurt') {
      if (e.by === 0) { a.play(e.head ? 'head' : 'hit'); this.flash('hit', e.head ? 'head' : 'body'); this.heat = Math.min(0.7, this.heat + 0.05); }
      if (mine) { a.play('hurt'); this.heat = Math.min(0.7, this.heat + 0.1); this.bearing(m.actors[e.by].pos); }
    } else if (e.t === 'down') {
      const v = m.actors[e.id], by = e.by >= 0 ? m.actors[e.by] : null;
      this.feed.unshift({ key: this.serial++, by: by?.name ?? '', byTeam: by?.team ?? -1, who: v.name, whoTeam: v.team, cause: e.cause, head: e.head, flair: e.flair, mine: e.by === 0 || mine, until: m.time + 6 }); this.feed.length = Math.min(5, this.feed.length);
      a.play('down', at); if (e.by === 0) { a.play('ko'); this.flash('hit', 'ko'); this.say(e.flair === 'threaded' ? 'Threaded knockout' : `${v.name} unravelled`, by!.streak > 2 ? `${by!.streak} in a row` : e.cause === 'fall' ? 'Dropped off the map' : e.head ? 'Head hit' : FLAIR[e.flair].label, 0xffc62e, 1.6, m); }
      if (mine) { this.killer = e.by; this.cause = e.cause; this.input.ropeLost(); }
    } else if (e.t === 'spawn') { if (mine) { this.input.yaw = m.actors[0].yaw; this.input.pitch = 0; this.killer = -1; this.pilot?.reset(m, m.actors[0]); } }
    else if (e.t === 'jump') { if (mine) { if (e.kind === 'double') this.progress.doubles++; if (e.kind === 'launch') this.progress.launches++; a.play(e.kind === 'kick' ? 'double' : e.kind); } else if (e.kind !== 'jump') a.play('jump', at, 0.6); }
    else if (e.t === 'land') { if (mine || e.speed > 14) a.play('land', at, Math.min(1, e.speed / 22)); }
    else if (e.t === 'slide') a.play('slide', at);
    else if (e.t === 'attach') { if (mine) this.progress.swings++; a.play('attach', at); }
    else if (e.t === 'detach') { if (mine) a.play('detach'); }
    else if (e.t === 'pad') a.play('pad', at);
    else if (e.t === 'cross') { a.play('cross', at); if (mine) { this.input.yaw = e.yaw; this.input.pitch = e.pitch; this.progress.crosses++; if (e.threaded) { this.progress.threaded++; this.say('Threaded', 'Your hits do 50% more while you swing', 0xffc62e, 2, m); } } }
    else if (e.t === 'eyelet') { if (mine) { a.play(e.ok ? 'eyelet' : 'refuse'); if (!e.ok) this.say('No room for an eyelet', 'Needs flat cloth, clear of steel and corners', 0xffffff, 1.5, m); } }
    else if (e.t === 'pickup') { if (mine) { a.play(e.kind === 'mend' ? 'mend' : 'power'); if (e.kind === 'mend') this.say('Mended', `+${LIFE.mend} health`, 0xff6b5e, 1.6, m); else this.say(POWERS[e.kind].name, e.kind === 'thimble' ? `${PICKUP.thimble} points of armour` : POWERS[e.kind].note, POWERS[e.kind].color, 2.6, m); } }
    else if (e.t === 'reload') { if (mine) a.play('reload'); }
    else if (e.t === 'patch') { a.play('patch'); this.say('The patch has moved', 'Follow the marker', 0xffffff, 2.4, m); }
    else if (e.t === 'phase') { if (e.phase === 'live') a.play('go'); }
    else if (e.t === 'lead' && m.time > 20) { const us = e.team === m.actors[0].team; this.say(us ? 'Your house leads' : 'Woad leads', '', us ? 0xe5423b : 0x2f74ea, 1.6, m); }
  }
  private say(title: string, note: string, tint: number, secs: number, m: Match): void { this.toast = { key: this.serial++, title, note, tint, until: m.time + secs }; }
  private flash(id: string, kind: string): void { const el = this.markers[id]; if (!el) return; el.className = `hit ${kind}`; void el.offsetWidth; el.classList.add('on'); }
  private bearing(from: V3): void { const el = this.markers.bearing, me = this.match!.actors[0]; if (!el) return; const a = Math.atan2(from.x - me.pos.x, -(from.z - me.pos.z)) + this.input.yaw; el.style.setProperty('--a', `${a}rad`); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }

  /** Moves screen markers every frame without going through React. */
  private place(m: Match): void {
    const me = m.actors[0], pin = this.markers.pin, goal = this.markers.goal, W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (pin) { const t = me.alive && !me.rope && m.phase === 'live' ? m.threadHint(me) : null, p = t && this.stage.project(t); pin.style.opacity = p && !p.behind ? '1' : '0'; if (p) pin.style.transform = `translate(${p.x}px,${p.y}px)`; }
    if (goal) {
      const on = m.mode === 'patch' && m.phase !== 'over'; goal.style.display = on ? '' : 'none'; if (!on) return;
      const c = m.map.patches[m.patch], d = Math.hypot(c.x - me.pos.x, c.y - me.pos.y, c.z - me.pos.z), p = this.stage.project({ x: c.x, y: c.y + 3, z: c.z }); let { x, y } = p;
      if (p.behind) { x = W - x; y = H * 0.82; } const px = 60, top = 110, bottom = 150; if (p.behind && x > W * 0.15 && x < W * 0.85) x = x < W / 2 ? px : W - px;
      x = Math.max(px, Math.min(W - px, x)); y = Math.max(top, Math.min(H - bottom, y)); goal.style.transform = `translate(${x}px,${y}px)`; goal.style.opacity = d < 7 ? '0' : '1'; const n = goal.querySelector('b'); if (n) n.textContent = `${Math.round(d)} m`;
    }
  }

  private hud(): Hud {
    const m = this.match!, a = m.actors[0], w = WEAPONS[a.weapon], k = this.killer >= 0 ? m.actors[this.killer] : null, mine = m.pairs.find((p) => p.owner === 0);
    this.feed = this.feed.filter((f) => f.until > m.time); if (this.toast && this.toast.until < m.time) this.toast = null;
    let tip: Hud['tip'] = null;
    if (this.state.save.settings.tips && m.phase === 'live' && this.state.screen === 'play') {
      if (this.tip < TIPS.length && TIPS[this.tip].done(this.progress)) { this.tip++; this.tipAt = m.time + 0.8; if (this.tip === TIPS.length) queueMicrotask(() => this.settings({ tips: false })); }
      const t = TIPS[this.tip]; if (t && m.time > this.tipAt) tip = { text: t.text, keys: this.input.usingPad ? t.pad : t.keys };
    }
    return {
      phase: m.phase, count: Math.ceil(4 - m.time), score: [Math.floor(m.score[0]), Math.floor(m.score[1])], target: MODES[m.mode].target, clock: m.clock, overtime: m.overtime, mode: m.mode, holder: m.holder, contested: m.contested, patchIn: m.patchUntil - m.time,
      hp: Math.ceil(a.hp), shield: Math.ceil(a.shield), alive: a.alive, respawn: Math.max(0, a.respawnAt - m.time), killer: k?.name ?? '', killerTeam: k?.team ?? -1, cause: this.cause,
      weapon: a.weapon, ammo: a.ammo[a.weapon], mag: w.mag, reload: a.reloadT > 0 ? 1 - a.reloadT / w.reload : 0, speed: Math.hypot(a.vel.x, a.vel.z), flair: a.alive ? m.flairOf(a) : 'none', eyelets: [!!mine?.a, !!mine?.b], swinging: !!a.rope,
      powers: POWER_IDS.filter((p) => a.powers[p] > 0).map((id) => ({ id, left: a.powers[id], total: POWERS[id].time })), feed: this.feed, toast: this.toast,
      rows: m.actors.map((o) => ({ id: o.id, name: o.name, team: o.team, kos: o.kos, downs: o.downs, assists: o.assists, patch: Math.floor(o.patchTime), damage: Math.round(o.damage), alive: o.alive, you: o.id === 0 })).sort((x, y) => (m.mode === 'patch' ? y.patch + y.kos * 3 - x.patch - x.kos * 3 : y.kos - x.kos) || y.damage - x.damage),
      board: this.input.board, tip, fps: Math.round(this.stage.fps), calls: this.stage.drawCalls, locked: this.input.locked, pad: this.input.usingPad, streak: a.streak,
    };
  }
  dispose(): void { this.alive = false; cancelAnimationFrame(this.raf); this.ro.disconnect(); document.removeEventListener('visibilitychange', this.onHide); this.canvas.removeEventListener('webglcontextlost', this.onLost); this.input.dispose(); this.audio.dispose(); this.stage.dispose(); }
}
