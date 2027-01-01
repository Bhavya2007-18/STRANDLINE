import type { Intent, WeaponId } from '../sim/types';
import type { Settings } from './settings';

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const GAME_KEYS = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** Turns keyboard, mouse and gamepad into the Intent a fighter understands. */
export class Input {
  yaw = 0; pitch = 0; weapon: WeaponId = 0; active = false; board = false; usingPad = false;
  onMenu: (cmd: 'next' | 'prev' | 'less' | 'more' | 'ok' | 'back') => void = () => {};
  onPause: () => void = () => {}; onLockLost: () => void = () => {};
  private readonly down = new Set<string>(); private readonly mouse = new Set<number>();
  private readonly tapped = new Set<string>(); private swingLatch = false; private padWas: boolean[] = []; private padMove = [0, 0]; private padBtn: Record<string, boolean> = {};
  private readonly off: (() => void)[] = [];

  constructor(private readonly el: HTMLElement, private readonly s: () => Settings) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions): void => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    on(window, 'keydown', (e) => {
      if (!this.active) return;
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (e.code === 'Tab') { this.board = true; return; }
      if (e.repeat) return;
      this.usingPad = false;
      if (e.code === 'Escape' || e.code === 'KeyP') { this.onPause(); return; }
      this.down.add(e.code); this.tapped.add(e.code);
      if (e.code === 'KeyE' && this.s().swingToggle) this.swingLatch = !this.swingLatch;
      const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code); if (n >= 0) this.weapon = n as WeaponId;
    });
    on(window, 'keyup', (e) => { if (e.code === 'Tab') this.board = false; this.down.delete(e.code); });
    on(el, 'mousedown', (e) => { if (!this.active) return; this.usingPad = false; if (!this.locked) this.lock(); this.mouse.add(e.button); this.tapped.add(`M${e.button}`); if (e.button === 2 && this.s().swingToggle) this.swingLatch = !this.swingLatch; });
    on(window, 'mouseup', (e) => { this.mouse.delete(e.button); });
    on(el, 'contextmenu', (e) => e.preventDefault());
    on(window, 'mousemove', (e) => { if (!this.active || (!this.locked && !this.mouse.size)) return; const k = 0.0021 * this.s().sensitivity; this.turn(-e.movementX * k, -e.movementY * k * (this.s().invertY ? -1 : 1)); });
    on(window, 'wheel', (e) => { if (this.active && e.deltaY) this.weapon = ((this.weapon + (e.deltaY > 0 ? 1 : 2)) % 3) as WeaponId; }, { passive: true });
    on(window, 'blur', () => this.clear());
    const lockChange = (): void => { if (this.locked && !this.active) document.exitPointerLock(); /* granted late, after a pause */ else if (!this.locked && this.active) this.onLockLost(); };
    document.addEventListener('pointerlockchange', lockChange); this.off.push(() => document.removeEventListener('pointerlockchange', lockChange));
  }
  get locked(): boolean { return document.pointerLockElement === this.el; }
  lock(): void { try { const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => { /* drag to look still works */ }); } catch { /* not available */ } }
  unlock(): void { if (this.locked) document.exitPointerLock(); }
  clear(): void { this.down.clear(); this.mouse.clear(); this.tapped.clear(); this.swingLatch = false; this.board = false; }
  private turn(dy: number, dp: number): void { this.yaw = wrap(this.yaw + dy); this.pitch = Math.max(-1.52, Math.min(1.52, this.pitch + dp)); }

  /** Called once per frame: gamepad and arrow-key looking. */
  frame(dt: number): void {
    if (!this.active) { this.padMenu(); return; }
    const k = (c: string): number => (this.down.has(c) ? 1 : 0);
    this.turn((k('ArrowLeft') - k('ArrowRight')) * 2.4 * dt, (k('ArrowUp') - k('ArrowDown')) * 1.8 * dt);
    const pad = navigator.getGamepads?.().find((p) => p && p.connected && p.mapping === 'standard');
    this.padMove = [0, 0]; this.padBtn = {};
    if (!pad) return;
    const dz = (v: number): number => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84), b = pad.buttons.map((x) => x.pressed), hit = (i: number): boolean => b[i] && !this.padWas[i];
    const [lx, ly, rx, ry] = pad.axes.map(dz); if (lx || ly || rx || ry || b.some(Boolean)) this.usingPad = true;
    this.padMove = [lx, -ly]; const s = this.s().sensitivity;
    this.turn(-Math.sign(rx) * rx * rx * 4.2 * s * dt, -Math.sign(ry) * ry * ry * 2.8 * s * dt * (this.s().invertY ? -1 : 1));
    this.padBtn = { jump: b[0], slide: b[1], reload: b[2], swing: b[6], fire: b[7], a: b[4], b: b[5] };
    if (hit(3)) this.weapon = ((this.weapon + 1) % 3) as WeaponId; if (hit(9)) this.onPause();
    if (b[8] !== this.padWas[8]) this.board = b[8];
    this.padWas = b;
  }
  /** While a menu is up the pad moves the focus instead of the fighter. */
  private padMenu(): void {
    const pad = navigator.getGamepads?.().find((p) => p && p.connected && p.mapping === 'standard'); if (!pad) return;
    const [x, y] = pad.axes, b = pad.buttons.map((q) => q.pressed); b[12] ||= y < -0.6; b[13] ||= y > 0.6; b[14] ||= x < -0.6; b[15] ||= x > 0.6;
    const was = this.padWas; this.padWas = b;
    for (const [i, cmd] of [[12, 'prev'], [13, 'next'], [14, 'less'], [15, 'more'], [0, 'ok'], [1, 'back'], [9, 'back']] as const) if (b[i] && !was[i]) { this.onMenu(cmd); return; }
  }
  /** One intent per simulation step. Taps shorter than a step still count once. */
  intent(): Intent {
    const h = (...c: string[]): boolean => c.some((x) => this.down.has(x) || this.tapped.has(x)), m = (i: number): boolean => this.mouse.has(i) || this.tapped.has(`M${i}`), p = this.padBtn;
    const clamp = (v: number): number => Math.max(-1, Math.min(1, v)), n = (c: string): number => (this.down.has(c) ? 1 : 0);
    const i: Intent = {
      mx: clamp(n('KeyD') - n('KeyA') + this.padMove[0]), mz: clamp(n('KeyW') - n('KeyS') + this.padMove[1]), yaw: this.yaw, pitch: this.pitch,
      jump: h('Space') || !!p.jump, slide: h('ShiftLeft', 'ShiftRight', 'KeyC') || !!p.slide, swing: (this.s().swingToggle ? this.swingLatch : h('KeyE') || m(2)) || !!p.swing,
      fire: m(0) || h('KeyJ') || !!p.fire, reload: h('KeyR') || !!p.reload, eyeletA: h('KeyQ') || !!p.a, eyeletB: h('KeyF') || !!p.b, weapon: this.weapon,
    };
    this.tapped.clear();
    return i;
  }
  ropeLost(): void { this.swingLatch = false; }
  dispose(): void { this.unlock(); for (const f of this.off) f(); }
}
