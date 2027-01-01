import type { Difficulty, Flair, ModeId, PowerId, WeaponId } from './types';

export const DT = 1 / 60;
export const TEAM_SIZE = 5;

export const BODY = { radius: 0.42, stand: 1.8, slide: 1.0, eye: 1.62, slideEye: 0.8, step: 0.58 } as const;

export const MOVE = {
  gravity: 26, run: 12.5, groundAccel: 12, overspeedDrag: 1.1, stopDrag: 10,
  airAccel: 34, airMax: 13.5, jump: 10.6, doubleJump: 10,
  slideBoost: 4.5, slideMax: 21, slideTime: 0.85, slideDrag: 0.9, slideCooldown: 0.55, slideMin: 6, slideHop: 2.5,
  wallSpeed: 15, wallGravity: 4, wallTime: 1.5, wallMin: 5, wallProbe: 0.4, kickUp: 10.5, kickOut: 11,
  coyote: 0.12, buffer: 0.13, speedCap: 60, fallCap: -48,
} as const;

export const ROPE = {
  range: 58, minDist: 5, minLen: 4.5, cone: 0.72, reel: 6, pump: 24, pumpMax: 30, hopUp: 8.5, hopForward: 5,
} as const;

export const EYELET = { rx: 1.35, ry: 1.95, range: 90, cooldown: 0.18, floorExit: 13, flairTime: 2 } as const;

export const LIFE = { hp: 100, regenDelay: 4.5, regen: 16, respawn: 3.5, safe: 1.6, mend: 50, assistWindow: 6 } as const;

export interface WeaponSpec {
  name: string; note: string; damage: number; pellets: number; interval: number; mag: number; reload: number;
  speed: number; life: number; spread: number; heat: number; head: number; auto: boolean;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  0: { name: 'Pin Rifle', note: 'Steady automatic. Good at any range.', damage: 14, pellets: 1, interval: 0.1, mag: 30, reload: 1.25, speed: 170, life: 0.9, spread: 0.006, heat: 0.0035, head: 1.5, auto: true },
  1: { name: 'Button Scatter', note: 'Eight buttons at once. Best up close.', damage: 9, pellets: 8, interval: 0.72, mag: 6, reload: 1.5, speed: 120, life: 0.26, spread: 0.055, heat: 0, head: 1.2, auto: true },
  2: { name: 'Bodkin', note: 'One heavy needle. A head hit drops anyone.', damage: 68, pellets: 1, interval: 1.05, mag: 4, reload: 1.7, speed: 260, life: 0.8, spread: 0.0008, heat: 0, head: 1.6, auto: false },
};

/** Damage bonus for fighting in motion. Threaded = swinging on a rope that runs through an eyelet. */
export const FLAIR: Record<Flair, { label: string; mult: number }> = {
  none: { label: '', mult: 1 },
  wall: { label: 'Wall-run', mult: 1.1 },
  swing: { label: 'Swinging', mult: 1.15 },
  eyelet: { label: 'Through the eyelet', mult: 1.25 },
  threaded: { label: 'Threaded', mult: 1.5 },
};

export const POWERS: Record<PowerId, { name: string; note: string; time: number; group: 'move' | 'fight'; color: number }> = {
  rush: { name: 'Bobbin Rush', note: 'Run and slide 35% faster', time: 16, group: 'move', color: 0xff8a3c },
  spring: { name: 'Springheel', note: 'Higher jumps and two more in the air', time: 16, group: 'move', color: 0x6fd24a },
  long: { name: 'Long Thread', note: 'Swing further and faster', time: 18, group: 'move', color: 0xf2c230 },
  feather: { name: 'Down Feather', note: 'Hold jump to glide', time: 18, group: 'move', color: 0xbfe6ff },
  thimble: { name: 'Thimble', note: '75 points of armour', time: 30, group: 'fight', color: 0xb9c0cf },
  double: { name: 'Double Stitch', note: 'Deal double damage', time: 11, group: 'fight', color: 0xd250c8 },
  fan: { name: 'Pin Fan', note: 'Every shot becomes three', time: 12, group: 'fight', color: 0x25c7b0 },
  moth: { name: 'Moth Veil', note: 'Almost invisible until you are close', time: 13, group: 'fight', color: 0x9a86e8 },
};
export const POWER_IDS = Object.keys(POWERS) as PowerId[];
export const PICKUP = { radius: 1.7, powerRespawn: 20, mendRespawn: 14, thimble: 75 } as const;

export const MODES: Record<ModeId, { name: string; note: string; target: number; seconds: number }> = {
  skirmish: { name: 'Skirmish', note: 'First house to 40 knockouts wins.', target: 40, seconds: 360 },
  patch: { name: 'Hold the Patch', note: 'Stand on the marked patch to score. It moves every 40 seconds.', target: 100, seconds: 420 },
};
export const PATCH = { radius: 6, height: 5, moveEvery: 40 } as const;
export const COUNTDOWN = 4;

export interface BotSkill { react: number; turn: number; error: number; burst: number; sight: number; label: string; note: string }
export const SKILLS: Record<Difficulty, BotSkill> = {
  relaxed: { react: 0.6, turn: 4.5, error: 0.085, burst: 0.45, sight: 55, label: 'Relaxed', note: 'Slow to react, loose aim' },
  standard: { react: 0.36, turn: 7, error: 0.05, burst: 0.65, sight: 68, label: 'Standard', note: 'A fair fight' },
  sharp: { react: 0.2, turn: 11, error: 0.027, burst: 0.85, sight: 80, label: 'Sharp', note: 'Fast, accurate, unforgiving' },
};

export const TEAM_NAMES = ['Madder', 'Woad'] as const;
export const BOT_NAMES = [
  ['Tansy', 'Cochin', 'Selvedge', 'Russet', 'Gusset'],
  ['Indira', 'Twill', 'Hemlock', 'Bobbin', 'Chambray'],
] as const;
