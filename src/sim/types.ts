export interface V3 { x: number; y: number; z: number }

export type Team = 0 | 1; // 0 = Madder (red), 1 = Woad (blue)
export type Fabric = 'denim' | 'quilt' | 'felt' | 'corduroy' | 'wood' | 'paper' | 'velvet' | 'canvas' | 'knit' | 'metal';
export type Shape = 'box' | 'spool' | 'button';

export interface Solid {
  id: number;
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  fabric: Fabric;
  color: number;
  shape: Shape;
}

export interface Pad { pos: V3; target: V3; vel: V3; time: number }
export interface Frame { pos: V3; n: V3; right: V3; up: V3 }
export interface Eyelet extends Frame { owner: number; slot: 0 | 1 }
export interface EyeletPair { owner: number; a: Eyelet | null; b: Eyelet | null }

export type PowerId = 'rush' | 'spring' | 'long' | 'feather' | 'thimble' | 'double' | 'fan' | 'moth';
export type PickupKind = PowerId | 'mend';
export interface PickupSpot { pos: V3; group: 'move' | 'fight' | 'mend' }
export interface Pickup { spot: PickupSpot; kind: PickupKind; readyAt: number }

export type WeaponId = 0 | 1 | 2;
export type ModeId = 'skirmish' | 'patch';
export type Difficulty = 'relaxed' | 'standard' | 'sharp';
export type MapId = 'loomworks' | 'denim' | 'isles' | 'pincushion' | 'cutting';

export interface Decor {
  kind: 'spool' | 'yarn' | 'button' | 'needle' | 'scissors' | 'thimble' | 'puff' | 'loom' | 'fold';
  x: number; y: number; z: number; s: number; color: number; rot: number;
}

export interface MapDef {
  id: MapId;
  name: string;
  blurb: string;
  trait: string;
  halfX: number;
  halfZ: number;
  killY: number;
  solids: Solid[];
  anchors: V3[];
  pads: Pad[];
  spawns: [V3[], V3[]];
  spots: PickupSpot[];
  patches: V3[];
  eyelets: { a: Frame; b: Frame }[];
  decor: Decor[];
  look: {
    skyTop: number; skyMid: number; skyLow: number; fog: number; fogNear: number; fogFar: number;
    sun: number; sunPower: number; sunDir: V3; fillSky: number; fillGround: number; fillPower: number;
    swatch: [number, number, number];
  };
}

export interface Intent {
  mx: number; mz: number; yaw: number; pitch: number;
  jump: boolean; slide: boolean; swing: boolean; fire: boolean; reload: boolean;
  eyeletA: boolean; eyeletB: boolean; weapon: WeaponId;
}

export interface Rope {
  anchor: V3; // pulls the fighter; a virtual point when threaded
  len: number;
  blocked: number;
  thread: { real: V3; entry: Eyelet; exit: Eyelet } | null;
}

export type MoveMode = 'ground' | 'air' | 'slide' | 'wall' | 'swing';

export interface Actor {
  id: number; team: Team; name: string; isBot: boolean;
  pos: V3; prev: V3; vel: V3; yaw: number; pitch: number;
  hp: number; shield: number; alive: boolean; respawnAt: number; safeUntil: number; lastHurt: number;
  mode: MoveMode; grounded: boolean; slideT: number; slideCd: number;
  wallN: V3 | null; wallId: number; wallT: number; wallBlockId: number; wallBlockT: number;
  airJumps: number; coyote: number; jumpBuf: number; padT: number; eyeletCd: number; eyeletT: number;
  rope: Rope | null; swingLock: boolean;
  weapon: WeaponId; ammo: [number, number, number]; reloadT: number; fireCd: number; heat: number;
  powers: Record<PowerId, number>; // seconds left
  held: { jump: boolean; slide: boolean; swing: boolean; fire: boolean; eyeletA: boolean; eyeletB: boolean };
  kos: number; downs: number; assists: number; patchTime: number; streak: number; bestStreak: number;
  damage: number; hurtBy: Map<number, number>;
}

export interface Shot {
  id: number; owner: number; team: Team; weapon: WeaponId;
  pos: V3; prev: V3; vel: V3; life: number; damage: number; flair: Flair; crossed: boolean; eyeletCd: number;
}

export type Flair = 'none' | 'wall' | 'swing' | 'eyelet' | 'threaded';
export type DownCause = WeaponId | 'fall';

export type SimEvent =
  | { t: 'shot'; id: number; weapon: WeaponId; flair: Flair }
  | { t: 'impact'; pos: V3; n: V3; weapon: WeaponId }
  | { t: 'hurt'; id: number; by: number; amount: number; head: boolean; pos: V3; shield: boolean; flair: Flair }
  | { t: 'down'; id: number; by: number; cause: DownCause; flair: Flair; head: boolean; pos: V3; assist: number }
  | { t: 'spawn'; id: number }
  | { t: 'jump'; id: number; kind: 'jump' | 'double' | 'kick' | 'launch' }
  | { t: 'land'; id: number; speed: number }
  | { t: 'slide'; id: number }
  | { t: 'attach'; id: number; pos: V3 }
  | { t: 'detach'; id: number }
  | { t: 'pad'; id: number }
  | { t: 'cross'; id: number; yaw: number; pitch: number; threaded: boolean; from: V3; to: V3 }
  | { t: 'eyelet'; id: number; slot: 0 | 1; ok: boolean; pos: V3 }
  | { t: 'pickup'; id: number; kind: PickupKind; pos: V3 }
  | { t: 'reload'; id: number }
  | { t: 'empty'; id: number }
  | { t: 'patch'; index: number }
  | { t: 'phase'; phase: Phase }
  | { t: 'lead'; team: Team };

export type Phase = 'countdown' | 'live' | 'over';
