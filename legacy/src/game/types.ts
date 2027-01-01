export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type GameOutcome = 'victory' | 'defeat' | null;

export type EncounterState =
  | 'Initializing'
  | 'Title'
  | 'Training'
  | 'WaveIntro'
  | 'Combat'
  | 'WaveClear'
  | 'BossIntro'
  | 'BossPhaseOne'
  | 'BossTransition'
  | 'BossPhaseTwo'
  | 'Victory'
  | 'Defeat';

export type BossPhase = 'none' | 'intro' | 'phase1' | 'transition' | 'phase2' | 'defeated';

export type MovementMode =
  | 'GROUND'
  | 'SPRINT'
  | 'AIR'
  | 'SWING'
  | 'WALLRUN'
  | 'SLIDE'
  | 'PORTAL_TRANSIT'
  | 'STUNNED'
  | 'DEAD';

export type StyleTier =
  | 'NONE'
  | 'AIRBORNE'
  | 'POWER_SLIDE'
  | 'WALLRUN'
  | 'WEB_SWING'
  | 'PORTAL_FLING'
  | 'PORTAL_SWING';

export type HitVolumeKind = 'body' | 'core' | 'shield' | 'weakpoint';

export type InputContext = 'Menu' | 'Gameplay' | 'Map' | 'Cinematic' | 'Paused';

export type EnemyArchetype = 'strider' | 'aegis' | 'viper' | 'sniper' | 'boss';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

export type TutorialStageId =
  | 'move'
  | 'sprint'
  | 'swing'
  | 'parkour'
  | 'portal'
  | 'shoot'
  | 'combo'
  | 'done';

export type SectorId =
  | 'south_launch'
  | 'central_spire'
  | 'west_foundry'
  | 'east_turbine'
  | 'north_rampart';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AabbBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface HumanoidHitbox {
  feetY: number;
  headY: number;
  centerY: number;
  radius: number;
  height: number;
}

export interface AabbSolid extends AabbBounds {
  id: string;
  portalable: boolean;
  wallRunnable: boolean;
  material: 'concrete' | 'steel' | 'wallrun' | 'portalPanel' | 'trim' | 'road' | 'skyscraper';
  sectorId?: SectorId;
}

export interface SwingAnchor {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  sectorId?: SectorId;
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
  sectorId?: SectorId;
}

export interface MapZoneInfo {
  id: SectorId;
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
  hostSolidId?: string | null;
}

export interface ShotStyleContext {
  readonly tier: StyleTier;
  readonly scoreMult: number;
  readonly damageMult: number;
  readonly label: string;
  readonly accent: StyleEvent['accent'];
  readonly speedAtFire: number;
  readonly chainAtFire: number;
  readonly airborne: boolean;
  readonly swinging: boolean;
  readonly wallRunning: boolean;
  readonly sliding: boolean;
  readonly postPortal: boolean;
  readonly ropeThreaded: boolean;
}

export interface PlayerSecondaryFlags {
  firing: boolean;
  reloading: boolean;
  jumpBuffered: boolean;
  coyoteActive: boolean;
  postPortalWindow: boolean;
  ropeThreaded: boolean;
  airDiving: boolean;
}

export interface PlayerState {
  position: Vec3; // feet position
  prevPosition: Vec3; // previous physics tick position for 120fps render interpolation
  velocity: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  eyeHeight: number;
  mode: MovementMode;
  flags: PlayerSecondaryFlags;
  grounded: boolean;
  sprinting: boolean;
  stridePhase: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
  airJumpsLeft: number;
  sliding: boolean;
  slideTimer: number;
  slideReentryCooldown: number;
  wallRunning: boolean;
  wallRunTimer: number;
  wallNormal: Vec3;
  wallSide: -1 | 0 | 1; // -1 left wall, +1 right wall
  wallCoyoteTimer: number;
  lastWallId: string | null;
  lastWallCooldown: number;
  swinging: boolean;
  swingAnchor: Vec3 | null;
  swingAnchorId: string | null;
  swingLength: number;
  ropeThreaded: boolean;
  threadedWorldAnchor: Vec3 | null;
  threadedEntryColor: 'blue' | 'orange' | null;
  threadedExitColor: 'blue' | 'orange' | null;
  portalCooldown: number;
  lastExitedPortal: 'blue' | 'orange' | null;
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
  bossPhase: BossPhase;
  attackCallout: string;
  vulnerable: boolean;
}

export interface ThreatIndicator {
  id: number;
  angleRad: number; // relative to player forward (0 = ahead, +PI/2 = right, PI = behind)
  kind: 'telegraph' | 'damage' | 'boss';
  urgency: number; // 0..1
}

export interface AbilityTipPopup {
  id: number;
  abilityKey: string;
  keyBadge: string;
  title: string;
  body: string;
  accent: 'cyan' | 'orange' | 'amber' | 'crimson';
  progress: number; // 1 -> 0 remaining display fraction
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind: 'enemy' | 'boss' | 'bluePortal' | 'orangePortal' | 'anchor' | 'objective';
}

export interface GameSettings {
  graphicsPreset: GraphicsPreset;
  resolutionScale: number; // 0.5 .. 1.0
  exposure: number; // 0.6 .. 1.35
  bloomIntensity: number; // 0 .. 1.0
  fov: number; // 70 .. 105
  mouseSensitivity: number; // 0.3 .. 2.5
  invertY: boolean;
  gamepadSensitivity: number; // 0.5 .. 3.0
  gamepadDeadzone: number; // 0.05 .. 0.35
  masterVolume: number; // 0 .. 1
  musicVolume: number; // 0 .. 1
  sfxVolume: number; // 0 .. 1
  ambientVolume: number; // 0 .. 1
  cameraShake: number; // 0 .. 1
  reducedMotion: boolean;
  showPerfStats: boolean;
  portalRenderViews: boolean;
}

export interface SaveData {
  version: number;
  bestScore: number;
  bestClearTime: number | null;
  trainingCompleted: boolean;
  totalRuns: number;
  victories: number;
  settings: GameSettings;
}

export interface PerfStats {
  fps: number;
  frameTimeMs: number;
  simStepMs: number;
  drawCalls: number;
  triangles: number;
  activeParticles: number;
  activeEntities: number;
  pixelRatio: number;
}

export interface CinematicState {
  active: boolean;
  kind: 'boss_intro' | 'boss_phase2' | null;
  title: string;
  subtitle: string;
  progress: number;
}

export type DeepReadonly<T> = {
  readonly [K in keyof T]: T[K] extends (...args: never[]) => unknown
    ? T[K]
    : T[K] extends object
      ? DeepReadonly<T[K]>
      : T[K];
};

export interface HudSnapshot {
  phase: GamePhase;
  encounterState: EncounterState;
  outcome: GameOutcome;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  speed: number;
  peakSpeed: number;
  movementMode: MovementMode;
  score: number;
  bestScore: number;
  wave: number;
  maxWaves: number;
  waveDifficultyLabel: string;
  enemiesRemaining: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  damageDealt: number;
  highestStyleMultiplier: number;
  styleMultiplier: number;
  styleLabel: string;
  styleChain: number;
  bluePortalActive: boolean;
  orangePortalActive: boolean;
  portalInvalidFlash: number;
  portalRejectReason: string;
  grappleInRange: boolean;
  swinging: boolean;
  ropeThreaded: boolean;
  hitMarkerTimer: number;
  hitCrit: boolean;
  damageFlash: number;
  waveBanner: string;
  objective: string;
  pointerLocked: boolean;
  gamepadConnected: boolean;
  muted: boolean;
  elapsedTime: number;
  styleFeed: readonly StyleEvent[];
  tutorial: TutorialStatus;
  boss: BossHudState;
  cinematic: CinematicState;
  perf: PerfStats;
  threatIndicators: readonly ThreatIndicator[];
  abilityTip: AbilityTipPopup | null;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  sectorId: SectorId;
  subZoneId: string;
  currentZoneName: string;
  minimapBlips: readonly MinimapBlip[];
  mapOpen: boolean;
}

export interface RunSummary {
  outcome: 'victory' | 'defeat';
  score: number;
  bestScore: number;
  waveReached: number;
  maxWaves: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  damageDealt: number;
  highestStyleMultiplier: number;
  peakSpeed: number;
  elapsedTime: number;
  bossDefeated: boolean;
}

export interface InputIntent {
  forward: number; // -1..1
  right: number; // -1..1
  turnDeltaYaw: number;
  turnDeltaPitch: number;
  sprintHeld: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  jumpJustReleased: boolean;
  slideHeld: boolean;
  slideJustPressed: boolean;
  shootHeld: boolean;
  shootPressed: boolean;
  reloadPressed: boolean;
  swingStartPressed: boolean;
  swingReleasePressed: boolean;
  bluePortalPressed: boolean;
  orangePortalPressed: boolean;
}

export const NEUTRAL_INTENT: Readonly<InputIntent> = {
  forward: 0,
  right: 0,
  turnDeltaYaw: 0,
  turnDeltaPitch: 0,
  sprintHeld: false,
  jumpPressed: false,
  jumpHeld: false,
  jumpJustReleased: false,
  slideHeld: false,
  slideJustPressed: false,
  shootHeld: false,
  shootPressed: false,
  reloadPressed: false,
  swingStartPressed: false,
  swingReleasePressed: false,
  bluePortalPressed: false,
  orangePortalPressed: false,
};
