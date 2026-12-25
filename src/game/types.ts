export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type GameOutcome = 'victory' | 'defeat' | null;

export type MovementMode =
  | 'GROUND'
  | 'SPRINT'
  | 'AIR'
  | 'SWING'
  | 'WALLRUN'
  | 'SLIDE';

export type EnemyArchetype = 'strider' | 'aegis' | 'viper' | 'sniper' | 'boss';

export type TutorialStageId =
  | 'move'
  | 'sprint'
  | 'swing'
  | 'parkour'
  | 'portal'
  | 'shoot'
  | 'combo'
  | 'done';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface HumanoidHitbox {
  feetY: number;
  headY: number;
  centerY: number;
  radius: number;
  height: number;
}

export interface AabbSolid {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  portalable: boolean;
  wallRunnable: boolean;
  material: 'concrete' | 'steel' | 'wallrun' | 'portalPanel' | 'trim';
}

export interface SwingAnchor {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface JumpPad {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  boostY: number;
  boostDirX: number;
  boostDirZ: number;
}

export interface MapZoneInfo {
  id: string;
  name: string;
  x: number;
  z: number;
  elevation: string;
  summary: string;
  tactics: string;
}

export interface PortalState {
  color: 'blue' | 'orange';
  active: boolean;
  position: Vec3;
  normal: Vec3;
  up: Vec3;
  radius: number;
}

export interface PlayerState {
  position: Vec3; // feet position
  prevPosition: Vec3; // previous physics tick position for 120fps render interpolation
  velocity: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  eyeHeight: number;
  grounded: boolean;
  sprinting: boolean;
  stridePhase: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
  airJumpsLeft: number;
  sliding: boolean;
  slideTimer: number;
  wallRunning: boolean;
  wallNormal: Vec3;
  wallSide: -1 | 0 | 1; // -1 left wall, +1 right wall
  wallCoyoteTimer: number;
  swinging: boolean;
  swingAnchor: Vec3 | null;
  swingLength: number;
  portalCooldown: number;
  postPortalTimer: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadTimer: number;
  lastSafePos: Vec3;
}

export interface StyleEvent {
  id: number;
  label: string;
  points: number;
  accent: 'cyan' | 'orange' | 'amber' | 'white';
}

export interface TutorialStatus {
  active: boolean;
  stageIndex: number;
  totalStages: number;
  stageId: TutorialStageId;
  title: string;
  instruction: string;
  hintKeys: string;
  progressText: string;
}

export interface BossHudState {
  active: boolean;
  name: string;
  subtitle: string;
  hp: number;
  maxHp: number;
  phase2: boolean;
  attackCallout: string;
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind: 'enemy' | 'boss' | 'bluePortal' | 'orangePortal' | 'anchor';
}

export interface HudSnapshot {
  phase: GamePhase;
  outcome: GameOutcome;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  speed: number;
  peakSpeed: number;
  movementMode: MovementMode;
  score: number;
  bestScore: number;
  wave: number;
  maxWaves: number;
  enemiesRemaining: number;
  kills: number;
  styleMultiplier: number;
  styleLabel: string;
  bluePortalActive: boolean;
  orangePortalActive: boolean;
  grappleInRange: boolean;
  swinging: boolean;
  hitMarkerTimer: number;
  hitCrit: boolean;
  damageFlash: number;
  waveBanner: string;
  pointerLocked: boolean;
  muted: boolean;
  elapsedTime: number;
  styleFeed: StyleEvent[];
  tutorial: TutorialStatus;
  boss: BossHudState;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  currentZoneName: string;
  minimapBlips: MinimapBlip[];
  mapOpen: boolean;
}

export interface RunSummary {
  outcome: 'victory' | 'defeat';
  score: number;
  bestScore: number;
  waveReached: number;
  maxWaves: number;
  kills: number;
  peakSpeed: number;
  elapsedTime: number;
  bossDefeated: boolean;
}
