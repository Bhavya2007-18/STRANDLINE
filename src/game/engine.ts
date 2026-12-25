import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ARENA_SOLIDS,
  BOSS_SPAWN_POS,
  ENEMY_SPAWN_POINTS,
  INITIAL_BLUE_PORTAL,
  INITIAL_ORANGE_PORTAL,
  JUMP_PADS,
  PLAYER_SPAWN,
  PLAYER_SPAWN_YAW,
  SWING_ANCHORS,
  getZoneNameAt,
} from './arenaData';
import { SoundEngine } from './audio';
import {
  PHYSICS,
  TUTORIAL_STAGES,
  WAVE_DEFINITIONS,
  calculateKillScore,
  computePortalTeleport,
  computeStyleBonus,
  findBestSwingAnchor,
  getLookDirection,
  getMovementMode,
  isEnteringPortal,
  stepPlayerMovement,
  testSphereVsHumanoidHitbox,
  vecLength,
} from './physics';
import {
  type ArenaSceneObjects,
  type EnemyMeshRig,
  type PlayerBodyRig,
  type PortalMeshRig,
  type ViewModelRig,
  buildArenaScene,
  buildEnemyModel,
  buildPlayerHumanoid,
  buildPortalMesh,
  buildViewModel,
} from './sceneBuilder';
import { type ProceduralTextureSet, createProceduralTextures } from './textures';
import type {
  BossHudState,
  EnemyArchetype,
  GameOutcome,
  GamePhase,
  HudSnapshot,
  MinimapBlip,
  PlayerState,
  PortalState,
  RunSummary,
  StyleEvent,
  TutorialStageId,
  TutorialStatus,
  Vec3,
} from './types';

const BEST_SCORE_KEY = 'strandline_best_score_v2';

// Module-level pre-allocated scratch math helpers (zero GC in render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _quatA = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scaleVec = new THREE.Vector3();
const _color = new THREE.Color();

interface ParticleSlot {
  active: boolean;
  pos: Vec3;
  vel: Vec3;
  life: number;
  maxLife: number;
  size: number;
  colorHex: number;
}

interface ProjectileSlot {
  active: boolean;
  fromPlayer: boolean;
  isBossWave: boolean;
  pos: Vec3;
  vel: Vec3;
  life: number;
  damage: number;
  radius: number;
  styleMultiplier: number;
  styleLabel: string;
  styleAccent: StyleEvent['accent'];
  portalPassed: boolean;
  mesh: THREE.Mesh;
}

interface PortalFlightBeam {
  active: boolean;
  color: 'blue' | 'orange';
  start: Vec3;
  target: Vec3;
  normal: Vec3;
  progress: number;
  mesh: THREE.Mesh;
}

interface EnemyActor {
  id: number;
  archetype: EnemyArchetype;
  rig: EnemyMeshRig;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  dyingTimer: number;
  hitFlashTimer: number;
  state: 'patrol' | 'telegraph' | 'attack' | 'recover';
  stateTimer: number;
  cooldownTimer: number;
  orbitAngle: number;
  orbitDir: number;
  chargeDir: Vec3;
  hasAttackToken: boolean;
  isTutorialDummy: boolean;
  // Boss-specific anime state
  bossPhase2: boolean;
  bossAttackKind: 'flashstep' | 'slash' | 'barrage';
  bossAttackCallout: string;
  bossAnimTime: number;
  bossAuraTimer: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunEnd: (summary: RunSummary) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class StrandlineEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private arena: ArenaSceneObjects;
  private viewModel: ViewModelRig;
  private playerBody: PlayerBodyRig;
  private bluePortalRig: PortalMeshRig;
  private orangePortalRig: PortalMeshRig;
  private sound: SoundEngine;

  // Web-swing cable & anchor halo
  private webCableMesh: THREE.Mesh;
  private webAnchorHalo: THREE.Mesh;

  // Animated portal flight projectile beam + shockwave timers
  private portalBeam: PortalFlightBeam;
  private bluePortalShock = 0;
  private orangePortalShock = 0;
  private portalClawKick = 0;
  private lastPortalColor: 'blue' | 'orange' = 'blue';

  // Pooled zero-GC particles & projectiles
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  private projectiles: ProjectileSlot[] = [];
  private playerBulletGeo: THREE.BufferGeometry;
  private bossWaveGeo: THREE.BufferGeometry;
  private playerBulletMat: THREE.MeshBasicMaterial;
  private enemyBulletMat: THREE.MeshBasicMaterial;
  private bossWaveMat: THREE.MeshBasicMaterial;
  private hitFlashMat: THREE.MeshBasicMaterial;

  // Dynamic enemies & attack token pool
  private enemies: EnemyActor[] = [];
  private nextEnemyId = 1;
  private waveQueue: EnemyArchetype[] = [];
  private waveSpawnTimer = 0;
  private waveClearDelay = 0;
  private activeAttackTokens = 0;
  private readonly maxAttackTokens = 3;

  // Raycaster
  private raycaster = new THREE.Raycaster();
  private centerNdc = new THREE.Vector2(0, 0);

  // Game & player state
  private phase: GamePhase = 'title';
  private outcome: GameOutcome = null;
  private player: PlayerState;
  private bluePortal: PortalState;
  private orangePortal: PortalState;

  private score = 0;
  private bestScore = 0;
  private waveIndex = 0;
  private kills = 0;
  private peakSpeed = 0;
  private elapsedTime = 0;
  private titleOrbitTime = 0.58;
  private deathDelayTimer = 0;
  private bossDefeated = false;
  private mapOpen = false;

  // 7-Stage Interactive Tutorial state
  private tutorialActive = false;
  private tutorialStageIndex = 0;
  private tutMoveDist = 0;
  private tutSprinted = false;
  private tutSlid = false;
  private tutSwingTime = 0;
  private tutParkourDone = false;
  private tutBlueFired = false;
  private tutOrangeFired = false;
  private tutPortalWarped = false;
  private tutShootKills = 0;

  // 120Hz fixed-timestep accumulator + feel timers
  private physicsAccum = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private shootCooldown = 0;
  private recoilOffset = 0;
  private muzzleFlashTimer = 0;
  private hitMarkerTimer = 0;
  private hitCrit = false;
  private damageFlash = 0;
  private waveBanner = '';
  private waveBannerTimer = 0;
  private styleFeed: StyleEvent[] = [];
  private nextStyleId = 1;
  private grappleInRange = false;
  private hudSyncAccum = 0;
  private swayYawVel = 0;
  private swayPitchVel = 0;

  // Input hub
  private heldKeys = new Set<string>();
  private justPressedKeys = new Set<string>();
  private justReleasedKeys = new Set<string>();
  private mouseLeftHeld = false;
  private mouseRightHeld = false;
  private pointerLocked = false;
  private dragLookActive = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Lifecycle
  private frameId = 0;
  private lastTimestamp = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.sound = new SoundEngine();

    try {
      const saved = window.localStorage.getItem(BEST_SCORE_KEY);
      if (saved) this.bestScore = Math.max(0, parseInt(saved, 10) || 0);
    } catch {
      this.bestScore = 0;
    }

    // 1. Renderer setup with ACES Filmic & Software-WebGL safeguards
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene, Horizon Fog & Mandatory Studio RoomEnvironment
    this.scene = new THREE.Scene();
    const horizonColor = 0xb9d4e6;
    this.scene.background = new THREE.Color(horizonColor);
    this.scene.fog = new THREE.FogExp2(horizonColor, 0.0046);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 3. Camera
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(80, width / height, 0.1, 1200);
    this.renderer.setSize(width, height, false);
    this.scene.add(this.camera);

    // 4. Warm Golden-Hour Sun + Cool Sky Hemisphere Rig
    const hemiLight = new THREE.HemisphereLight(0xc2e2fb, 0x6b5c4f, 0.92);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffeed0, 2.15);
    sunLight.position.set(52, 68, 42);
    if (!this.isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 10;
      sunLight.shadow.camera.far = 190;
      const d = 64;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.02;
    }
    this.scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.6);
    rimLight.position.set(-48, 30, -52);
    this.scene.add(rimLight);

    // 5. Procedural Textures & Realistic Detailed Sky-Foundry Arena
    this.textures = createProceduralTextures(this.renderer);
    this.arena = buildArenaScene(this.scene, this.textures, !this.isSoftwareGl);

    // 6. Enhanced FPV Viewmodel (Carbine + Animated Tri-Claw Portal Gun) & Humanoid Lower Body
    this.viewModel = buildViewModel();
    this.camera.add(this.viewModel.root);
    this.viewModel.root.visible = false;

    this.playerBody = buildPlayerHumanoid();
    this.playerBody.root.visible = false;
    this.scene.add(this.playerBody.root);

    // 7. Sleek Tapered Web-Swing Strand & Anchor Halo
    const webGeo = new THREE.CylinderGeometry(0.032, 0.011, 1, 8);
    const webMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.9,
      roughness: 0.22,
    });
    this.webCableMesh = new THREE.Mesh(webGeo, webMat);
    this.webCableMesh.visible = false;
    this.scene.add(this.webCableMesh);

    this.webAnchorHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.88, 0.09, 8, 22),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    this.webAnchorHalo.visible = false;
    this.scene.add(this.webAnchorHalo);

    // 8. Animated Portal Energy Bolt in Flight
    const beamMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }),
    );
    beamMesh.visible = false;
    this.scene.add(beamMesh);
    this.portalBeam = {
      active: false,
      color: 'blue',
      start: { x: 0, y: 0, z: 0 },
      target: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      progress: 0,
      mesh: beamMesh,
    };

    // 9. Portal Gate Rigs
    this.bluePortalRig = buildPortalMesh('blue', this.textures);
    this.orangePortalRig = buildPortalMesh('orange', this.textures);
    this.scene.add(this.bluePortalRig.group);
    this.scene.add(this.orangePortalRig.group);

    // 10. Zero-GC Pooled Particle System (220 instances)
    const maxParticles = 220;
    const partGeo = new THREE.OctahedronGeometry(0.18, 0);
    const partMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, maxParticles);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({
        active: false,
        pos: { x: 0, y: -999, z: 0 },
        vel: { x: 0, y: 0, z: 0 },
        life: 0,
        maxLife: 1,
        size: 1,
        colorHex: 0xffffff,
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // 11. Pooled Projectiles + Anime Boss Crescent Waves
    this.playerBulletMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.enemyBulletMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    this.bossWaveMat = new THREE.MeshBasicMaterial({
      color: 0xff2e55,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    this.hitFlashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    this.playerBulletGeo = new THREE.CapsuleGeometry(0.09, 0.72, 4, 6);
    this.playerBulletGeo.rotateX(Math.PI / 2);
    this.bossWaveGeo = new THREE.TorusGeometry(2.6, 0.24, 8, 22, Math.PI * 0.85);

    for (let i = 0; i < 48; i++) {
      const mesh = new THREE.Mesh(this.playerBulletGeo, this.playerBulletMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.projectiles.push({
        active: false,
        fromPlayer: true,
        isBossWave: false,
        pos: { x: 0, y: -999, z: 0 },
        vel: { x: 0, y: 0, z: 0 },
        life: 0,
        damage: 28,
        radius: 0.35,
        styleMultiplier: 1,
        styleLabel: '',
        styleAccent: 'white',
        portalPassed: false,
        mesh,
      });
    }

    // 12. Player & Starter Showcase Portals
    this.player = this.createInitialPlayer();
    this.bluePortal = {
      color: 'blue',
      active: false,
      position: { ...INITIAL_BLUE_PORTAL.position },
      normal: { ...INITIAL_BLUE_PORTAL.normal },
      up: { ...INITIAL_BLUE_PORTAL.up },
      radius: PHYSICS.portalRadius,
    };
    this.orangePortal = {
      color: 'orange',
      active: false,
      position: { ...INITIAL_ORANGE_PORTAL.position },
      normal: { ...INITIAL_ORANGE_PORTAL.normal },
      up: { ...INITIAL_ORANGE_PORTAL.up },
      radius: PHYSICS.portalRadius,
    };
    this.placePortal('blue', INITIAL_BLUE_PORTAL.position, INITIAL_BLUE_PORTAL.normal, true);
    this.placePortal('orange', INITIAL_ORANGE_PORTAL.position, INITIAL_ORANGE_PORTAL.normal, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Spawn ambient patrols on Title Screen flyover
    this.spawnEnemy('strider', ENEMY_SPAWN_POINTS.air[0], false);
    this.spawnEnemy('viper', ENEMY_SPAWN_POINTS.air[1], false);

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.syncBodyAttributes();
    this.emitHud();

    this.lastTimestamp = performance.now();
    this.scheduleNextTick();
  }

  private createInitialPlayer(): PlayerState {
    return {
      position: { ...PLAYER_SPAWN },
      prevPosition: { ...PLAYER_SPAWN },
      velocity: { x: 0, y: 0, z: 0 },
      yaw: PLAYER_SPAWN_YAW,
      pitch: 0.04,
      roll: 0,
      eyeHeight: PHYSICS.standEye,
      grounded: true,
      sprinting: false,
      stridePhase: 0,
      coyoteTimer: PHYSICS.coyoteDuration,
      jumpBufferTimer: 0,
      airJumpsLeft: 1,
      sliding: false,
      slideTimer: 0,
      wallRunning: false,
      wallNormal: { x: 0, y: 0, z: 0 },
      wallSide: 0,
      wallCoyoteTimer: 0,
      swinging: false,
      swingAnchor: null,
      swingLength: 16,
      portalCooldown: 0,
      postPortalTimer: 0,
      hp: 100,
      maxHp: 100,
      ammo: 24,
      maxAmmo: 24,
      reloading: false,
      reloadTimer: 0,
      lastSafePos: { ...PLAYER_SPAWN },
    };
  }

  // ==================== Public Control API ====================

  public startNewGame(requestLock = false, withTutorial = true): void {
    this.sound.unlock();
    this.clearInputs();
    this.clearEnemies();
    this.clearProjectiles();

    this.player = this.createInitialPlayer();
    this.score = 0;
    this.kills = 0;
    this.peakSpeed = 0;
    this.elapsedTime = 0;
    this.waveIndex = 0;
    this.deathDelayTimer = 0;
    this.bossDefeated = false;
    this.mapOpen = false;
    this.outcome = null;
    this.hitstopTimer = 0;
    this.physicsAccum = 0;
    this.trauma = 0;
    this.damageFlash = 0;
    this.styleFeed = [];

    this.placePortal('blue', INITIAL_BLUE_PORTAL.position, INITIAL_BLUE_PORTAL.normal, true);
    this.placePortal('orange', INITIAL_ORANGE_PORTAL.position, INITIAL_ORANGE_PORTAL.normal, true);

    this.phase = 'playing';
    this.viewModel.root.visible = true;
    this.playerBody.root.visible = true;

    if (withTutorial) {
      this.startTutorial();
    } else {
      this.tutorialActive = false;
      this.tutorialStageIndex = TUTORIAL_STAGES.length;
      this.startWave(0);
    }

    this.syncBodyAttributes();
    this.emitHud();

    if (requestLock && !this.isSoftwareGl) {
      this.requestPointerLockSafe();
    }
  }

  public skipTutorial(): void {
    if (!this.tutorialActive || this.phase !== 'playing') return;
    this.tutorialActive = false;
    this.tutorialStageIndex = TUTORIAL_STAGES.length;
    this.clearEnemies();
    this.player.hp = this.player.maxHp;
    this.player.ammo = this.player.maxAmmo;
    this.startWave(0);
    this.syncBodyAttributes();
    this.emitHud();
  }

  public toggleMapOverlay(): void {
    if (this.phase !== 'playing') return;
    this.mapOpen = !this.mapOpen;
    if (this.mapOpen) {
      this.exitPointerLockSafe();
    }
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.mapOpen = false;
    this.clearInputs();
    this.exitPointerLockSafe();
    this.syncBodyAttributes();
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.sound.unlock();
    this.clearInputs();
    this.phase = 'playing';
    this.syncBodyAttributes();
    this.emitHud();
    if (!this.isSoftwareGl) {
      this.requestPointerLockSafe();
    }
  }

  public returnToTitle(): void {
    this.clearInputs();
    this.exitPointerLockSafe();
    this.clearEnemies();
    this.clearProjectiles();
    this.phase = 'title';
    this.mapOpen = false;
    this.tutorialActive = false;
    this.outcome = null;
    this.viewModel.root.visible = false;
    this.playerBody.root.visible = false;
    this.webCableMesh.visible = false;
    this.webAnchorHalo.visible = false;
    this.portalBeam.active = false;
    this.portalBeam.mesh.visible = false;
    this.placePortal('blue', INITIAL_BLUE_PORTAL.position, INITIAL_BLUE_PORTAL.normal, true);
    this.placePortal('orange', INITIAL_ORANGE_PORTAL.position, INITIAL_ORANGE_PORTAL.normal, true);
    this.spawnEnemy('strider', ENEMY_SPAWN_POINTS.air[0], false);
    this.spawnEnemy('viper', ENEMY_SPAWN_POINTS.air[1], false);
    this.syncBodyAttributes();
    this.emitHud();
  }

  public toggleMute(): boolean {
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    this.emitHud();
    return next;
  }

  private requestPointerLockSafe(): void {
    try {
      const el = this.renderer.domElement;
      if (document.pointerLockElement !== el && typeof el.requestPointerLock === 'function') {
        el.requestPointerLock();
      }
    } catch {
      // Ignore in sandboxed/headless environments
    }
  }

  private exitPointerLockSafe(): void {
    try {
      if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
        document.exitPointerLock();
      }
    } catch {
      // Ignore
    }
  }

  // ==================== Tutorial Logic (7 Guided Stages) ====================

  private startTutorial(): void {
    this.tutorialActive = true;
    this.tutorialStageIndex = 0;
    this.tutMoveDist = 0;
    this.tutSprinted = false;
    this.tutSlid = false;
    this.tutSwingTime = 0;
    this.tutParkourDone = false;
    this.tutBlueFired = false;
    this.tutOrangeFired = false;
    this.tutPortalWarped = false;
    this.tutShootKills = 0;
    this.waveBanner = 'TRAINING — 01 MOVEMENT';
    this.waveBannerTimer = 2.2;
  }

  private currentTutorialStageId(): TutorialStageId {
    if (!this.tutorialActive || this.tutorialStageIndex >= TUTORIAL_STAGES.length) return 'done';
    return TUTORIAL_STAGES[this.tutorialStageIndex].id;
  }

  private advanceTutorialStage(): void {
    this.sound.playTutorialComplete();
    this.tutorialStageIndex += 1;
    if (this.tutorialStageIndex >= TUTORIAL_STAGES.length) {
      this.tutorialActive = false;
      this.clearEnemies();
      this.waveBanner = 'TRAINING COMPLETE — WAVE 1 INCOMING';
      this.waveBannerTimer = 2.6;
      this.startWave(0);
      this.emitHud();
      return;
    }

    const next = TUTORIAL_STAGES[this.tutorialStageIndex];
    this.waveBanner = `TRAINING — ${next.title}`;
    this.waveBannerTimer = 2.2;

    // Spawn training drones cleanly when entering Stage 6 (Shooting) or Stage 7 (Combos)
    if (next.id === 'shoot') {
      this.tutShootKills = 0;
      this.spawnEnemy('strider', { x: -5, y: 6.5, z: 6 }, true);
      this.spawnEnemy('strider', { x: 5, y: 6.5, z: 6 }, true);
    } else if (next.id === 'combo') {
      this.spawnEnemy('viper', { x: 0, y: 9.5, z: 4 }, true);
    }

    this.emitHud();
  }

  private buildTutorialStatus(): TutorialStatus {
    if (!this.tutorialActive || this.tutorialStageIndex >= TUTORIAL_STAGES.length) {
      return {
        active: false,
        stageIndex: TUTORIAL_STAGES.length,
        totalStages: TUTORIAL_STAGES.length,
        stageId: 'done',
        title: '',
        instruction: '',
        hintKeys: '',
        progressText: '',
      };
    }
    const spec = TUTORIAL_STAGES[this.tutorialStageIndex];
    let progressText = '';
    switch (spec.id) {
      case 'move':
        progressText = `${Math.min(6, Math.round(this.tutMoveDist))} / 6 m`;
        break;
      case 'sprint':
        progressText = `${this.tutSprinted ? 'Sprint ✓' : 'Sprint'} · ${this.tutSlid ? 'Slide ✓' : 'Slide'}`;
        break;
      case 'swing':
        progressText = `${Math.min(100, Math.round((this.tutSwingTime / 0.55) * 100))}%`;
        break;
      case 'parkour':
        progressText = this.tutParkourDone ? 'Complete' : 'Wall-Run or Jump-Pad';
        break;
      case 'portal':
        progressText = `${this.tutBlueFired ? 'Blue ✓' : 'Blue [Q]'} · ${this.tutOrangeFired ? 'Orange ✓' : 'Orange [F]'} · ${this.tutPortalWarped ? 'Warp ✓' : 'Enter'}`;
        break;
      case 'shoot':
        progressText = `${this.tutShootKills} / 2 Drones`;
        break;
      case 'combo':
        progressText = '0 / 1 Styled Kill';
        break;
      default:
        break;
    }

    return {
      active: true,
      stageIndex: this.tutorialStageIndex + 1,
      totalStages: TUTORIAL_STAGES.length,
      stageId: spec.id,
      title: spec.title,
      instruction: spec.instruction,
      hintKeys: spec.hintKeys,
      progressText,
    };
  }

  // ==================== Event Listeners ====================

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'Space' ||
      code === 'Tab' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      if (this.phase === 'playing') {
        e.preventDefault();
      }
    }

    if (!this.heldKeys.has(code)) {
      this.justPressedKeys.add(code);
    }
    this.heldKeys.add(code);

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase === 'playing') {
      if (code === 'Tab') {
        this.toggleMapOverlay();
        return;
      }
      if (code === 'KeyP' || code === 'Escape') {
        if (this.mapOpen) {
          this.mapOpen = false;
          this.emitHud();
        } else {
          this.pauseGame();
        }
        return;
      }
      if (code === 'KeyT' && this.tutorialActive) {
        this.skipTutorial();
        return;
      }
      if (this.mapOpen) return;

      if (code === 'KeyQ') {
        this.firePortal('blue');
      } else if (code === 'KeyF') {
        this.firePortal('orange');
      } else if (code === 'KeyR') {
        this.startReload();
      } else if (code === 'KeyE') {
        this.tryStartSwing();
      } else if (code === 'KeyJ') {
        this.tryShootCarbine();
      }
    } else if (this.phase === 'paused') {
      if (code === 'KeyP' || code === 'Escape') {
        this.resumeGame();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.heldKeys.delete(code);
    this.justReleasedKeys.add(code);
    if (code === 'KeyE' && this.player.swinging) {
      this.releaseSwing();
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.mapOpen) return;
    if (e.target !== this.renderer.domElement) return;
    this.sound.unlock();

    if (e.button === 0) {
      this.mouseLeftHeld = true;
      if (!this.pointerLocked && !this.isSoftwareGl) {
        this.requestPointerLockSafe();
      }
      this.dragLookActive = !this.pointerLocked;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.tryShootCarbine();
    } else if (e.button === 2) {
      this.mouseRightHeld = true;
      this.tryStartSwing();
    } else if (e.button === 1) {
      e.preventDefault();
      this.firePortal('orange');
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeftHeld = false;
      this.dragLookActive = false;
    } else if (e.button === 2) {
      this.mouseRightHeld = false;
      if (this.player.swinging) {
        this.releaseSwing();
      }
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.mapOpen) return;
    const sens = 0.0022;
    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = e.movementX;
      dy = e.movementY;
    } else if (this.dragLookActive) {
      dx = (e.clientX - this.lastPointerX) * 1.25;
      dy = (e.clientY - this.lastPointerY) * 1.25;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else {
      return;
    }

    this.player.yaw -= dx * sens;
    this.player.pitch = THREE.MathUtils.clamp(
      this.player.pitch - dy * sens,
      -Math.PI * 0.47,
      Math.PI * 0.47,
    );
    // Feed smooth procedural weapon lag sway
    this.swayYawVel = THREE.MathUtils.clamp(this.swayYawVel - dx * 0.00055, -0.045, 0.045);
    this.swayPitchVel = THREE.MathUtils.clamp(this.swayPitchVel - dy * 0.00045, -0.035, 0.035);
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (e.target === this.renderer.domElement) {
      e.preventDefault();
    }
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private onWindowBlur = (): void => {
    this.clearInputs();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearInputs();
    }
  };

  private onWebGlContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private onWebGlContextRestored = (): void => {
    this.lastTimestamp = performance.now();
    this.scheduleNextTick();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onWebGlContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onWebGlContextRestored);
  }

  private clearInputs(): void {
    this.heldKeys.clear();
    this.justPressedKeys.clear();
    this.justReleasedKeys.clear();
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
    this.dragLookActive = false;
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  // ==================== Core Player Actions ====================

  private tryStartSwing(): void {
    if (this.player.swinging) return;
    const eyePos: Vec3 = {
      x: this.player.position.x,
      y: this.player.position.y + this.player.eyeHeight,
      z: this.player.position.z,
    };
    const look = getLookDirection(this.player.yaw, this.player.pitch);

    let anchorPos: Vec3 | null = null;
    const bestCrane = findBestSwingAnchor(eyePos, look, SWING_ANCHORS);
    if (bestCrane) {
      anchorPos = { x: bestCrane.x, y: bestCrane.y, z: bestCrane.z };
    } else {
      this.raycaster.setFromCamera(this.centerNdc, this.camera);
      this.raycaster.far = PHYSICS.swingMaxRange;
      const hits = this.raycaster.intersectObjects(this.arena.solidMeshes, false);
      if (hits.length > 0 && hits[0].point.y > eyePos.y + 1.5 && hits[0].distance >= 4.5) {
        anchorPos = { x: hits[0].point.x, y: hits[0].point.y, z: hits[0].point.z };
      }
    }

    if (!anchorPos) return;

    const dx = anchorPos.x - this.player.position.x;
    const dy = anchorPos.y - (this.player.position.y + 1.1);
    const dz = anchorPos.z - this.player.position.z;
    const dist = Math.hypot(dx, dy, dz);

    this.player.swinging = true;
    this.player.swingAnchor = anchorPos;
    this.player.swingLength = Math.max(PHYSICS.swingMinLength, Math.min(dist * 0.94, 34));
    this.player.grounded = false;
    this.player.sliding = false;
    this.player.wallRunning = false;
    this.player.airJumpsLeft = 1;

    if (this.player.velocity.y < 3.5) {
      this.player.velocity.y += 4.5;
    }

    this.sound.playWebThwip();
    this.spawnParticles(anchorPos, 10, 0x38bdf8, 6);
    this.addTrauma(0.12);
  }

  private releaseSwing(): void {
    if (!this.player.swinging) return;
    this.player.swinging = false;
    this.player.swingAnchor = null;
    if (vecLength(this.player.velocity) > 12) {
      this.player.velocity.y += 3.8;
    }
  }

  private firePortal(color: 'blue' | 'orange'): void {
    this.raycaster.setFromCamera(this.centerNdc, this.camera);
    this.raycaster.far = 105;
    const hits = this.raycaster.intersectObjects(this.arena.portalRayTargets, false);
    const hit = hits[0];
    if (!hit || !hit.face) return;

    const worldNormal = hit.face.normal
      .clone()
      .transformDirection(hit.object.matrixWorld)
      .normalize();

    const targetPos: Vec3 = {
      x: hit.point.x + worldNormal.x * 0.08,
      y: hit.point.y + worldNormal.y * 0.08,
      z: hit.point.z + worldNormal.z * 0.08,
    };
    const normal: Vec3 = { x: worldNormal.x, y: worldNormal.y, z: worldNormal.z };

    // Trigger Tri-Claw Portal Gun flare & kickback animation!
    this.portalClawKick = 1.0;
    this.lastPortalColor = color;
    const hex = color === 'blue' ? 0x0ea5e9 : 0xf97316;
    this.viewModel.portalCoreMat.color.setHex(hex);
    this.viewModel.portalCoreMat.emissive.setHex(hex);

    // Launch fast visible glowing portal bolt forward of the left Tri-Claw tips to the wall surface
    this.camera.updateMatrixWorld(true);
    this.viewModel.portalEmitterPoint.getWorldPosition(_vecA);
    _vecB.set(targetPos.x - _vecA.x, targetPos.y - _vecA.y, targetPos.z - _vecA.z);
    const dist = _vecB.length();
    if (dist > 0.6) {
      _vecB.normalize();
      _vecA.addScaledVector(_vecB, Math.min(0.65, dist * 0.25));
    }
    this.portalBeam.active = true;
    this.portalBeam.color = color;
    this.portalBeam.start = { x: _vecA.x, y: _vecA.y, z: _vecA.z };
    this.portalBeam.target = targetPos;
    this.portalBeam.normal = normal;
    this.portalBeam.progress = 0;
    (this.portalBeam.mesh.material as THREE.MeshBasicMaterial).color.setHex(hex);
    this.portalBeam.mesh.position.copy(_vecA);
    this.portalBeam.mesh.visible = true;

    this.sound.playPortalFire(color);
    this.addTrauma(0.11);

    if (this.currentTutorialStageId() === 'portal') {
      if (color === 'blue') this.tutBlueFired = true;
      else this.tutOrangeFired = true;
    }
    this.emitHud();
  }

  private placePortal(color: 'blue' | 'orange', pos: Vec3, normal: Vec3, silent: boolean): void {
    const portal = color === 'blue' ? this.bluePortal : this.orangePortal;
    const rig = color === 'blue' ? this.bluePortalRig : this.orangePortalRig;

    portal.active = true;
    portal.position = { ...pos };
    portal.normal = { ...normal };

    rig.group.visible = true;
    rig.group.position.set(pos.x, pos.y, pos.z);
    _vecA.set(pos.x + normal.x, pos.y + normal.y, pos.z + normal.z);
    if (Math.abs(normal.y) > 0.92) {
      rig.group.up.set(0, 0, -1);
    } else {
      rig.group.up.set(0, 1, 0);
    }
    rig.group.lookAt(_vecA);

    if (!silent) {
      rig.group.scale.setScalar(0.15);
      if (color === 'blue') this.bluePortalShock = 1.0;
      else this.orangePortalShock = 1.0;
      this.spawnParticles(pos, 16, color === 'blue' ? 0x0ea5e9 : 0xf97316, 8);
    } else {
      rig.group.scale.setScalar(1);
    }
  }

  private startReload(): void {
    if (this.player.reloading || this.player.ammo === this.player.maxAmmo) return;
    this.player.reloading = true;
    this.player.reloadTimer = 1.0;
    this.emitHud();
  }

  private tryShootCarbine(): void {
    if (this.shootCooldown > 0 || this.player.reloading) return;
    if (this.player.ammo <= 0) {
      this.startReload();
      return;
    }

    this.player.ammo -= 1;
    this.shootCooldown = 0.13;
    this.recoilOffset = Math.min(0.16, this.recoilOffset + 0.088);
    this.muzzleFlashTimer = 0.045;

    const style = computeStyleBonus(this.player);
    this.sound.playCarbineShot(style.multiplier > 1.2);
    this.addTrauma(0.075);

    this.raycaster.setFromCamera(this.centerNdc, this.camera);
    this.raycaster.far = 145;
    const solidHits = this.raycaster.intersectObjects(this.arena.solidMeshes, false);

    const enemyHitMeshes: THREE.Object3D[] = [];
    for (const en of this.enemies) {
      if (en.alive) enemyHitMeshes.push(...en.rig.hitMeshes);
    }
    const enemyHits = this.raycaster.intersectObjects(enemyHitMeshes, false);

    let aimPoint: THREE.Vector3;
    const nearestSolidDist = solidHits.length > 0 ? solidHits[0].distance : 145;
    if (enemyHits.length > 0 && enemyHits[0].distance <= nearestSolidDist) {
      aimPoint = enemyHits[0].point.clone();
    } else if (solidHits.length > 0) {
      aimPoint = solidHits[0].point.clone();
    } else {
      aimPoint = this.camera.position.clone().add(this.raycaster.ray.direction.clone().multiplyScalar(125));
    }

    this.viewModel.muzzlePoint.getWorldPosition(_vecA);
    _vecB.copy(aimPoint).sub(_vecA).normalize();

    const speed = 118;
    this.spawnProjectile({
      fromPlayer: true,
      isBossWave: false,
      pos: { x: _vecA.x, y: _vecA.y, z: _vecA.z },
      vel: { x: _vecB.x * speed, y: _vecB.y * speed, z: _vecB.z * speed },
      damage: Math.round(28 * style.damageScale),
      radius: 0.35,
      styleMultiplier: style.multiplier,
      styleLabel: style.label,
      styleAccent: style.accent,
    });

    if (this.player.ammo <= 0) {
      this.startReload();
    }
  }

  private spawnProjectile(opts: {
    fromPlayer: boolean;
    isBossWave: boolean;
    pos: Vec3;
    vel: Vec3;
    damage: number;
    radius: number;
    styleMultiplier: number;
    styleLabel: string;
    styleAccent: StyleEvent['accent'];
    rollAngle?: number;
  }): void {
    const slot = this.projectiles.find((p) => !p.active);
    if (!slot) return;
    slot.active = true;
    slot.fromPlayer = opts.fromPlayer;
    slot.isBossWave = opts.isBossWave;
    slot.pos = { ...opts.pos };
    slot.vel = { ...opts.vel };
    slot.life = opts.isBossWave ? 2.6 : opts.fromPlayer ? 1.8 : 3.2;
    slot.damage = opts.damage;
    slot.radius = opts.radius;
    slot.styleMultiplier = opts.styleMultiplier;
    slot.styleLabel = opts.styleLabel;
    slot.styleAccent = opts.styleAccent;
    slot.portalPassed = false;

    slot.mesh.geometry = opts.isBossWave ? this.bossWaveGeo : this.playerBulletGeo;
    slot.mesh.material = opts.isBossWave
      ? this.bossWaveMat
      : opts.fromPlayer
        ? this.playerBulletMat
        : this.enemyBulletMat;
    slot.mesh.scale.setScalar(1);
    slot.mesh.position.set(opts.pos.x, opts.pos.y, opts.pos.z);
    _vecC.set(opts.pos.x + opts.vel.x, opts.pos.y + opts.vel.y, opts.pos.z + opts.vel.z);
    slot.mesh.lookAt(_vecC);
    if (opts.isBossWave && opts.rollAngle !== undefined) {
      slot.mesh.rotateZ(opts.rollAngle);
    }
    slot.mesh.visible = true;
  }

  private clearProjectiles(): void {
    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  private spawnParticles(origin: Vec3, count: number, colorHex: number, speed = 8): void {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      slot.active = true;
      slot.pos.x = origin.x;
      slot.pos.y = origin.y;
      slot.pos.z = origin.z;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI - Math.PI * 0.5;
      const mag = speed * (0.45 + Math.random() * 0.75);
      slot.vel.x = Math.cos(theta) * Math.cos(phi) * mag;
      slot.vel.y = Math.sin(phi) * mag + 2.2;
      slot.vel.z = Math.sin(theta) * Math.cos(phi) * mag;
      slot.maxLife = 0.28 + Math.random() * 0.36;
      slot.life = slot.maxLife;
      slot.size = 0.65 + Math.random() * 0.85;
      slot.colorHex = colorHex;
    }
  }

  private pushStyleEvent(label: string, points: number, accent: StyleEvent['accent']): void {
    this.styleFeed.unshift({
      id: this.nextStyleId++,
      label,
      points,
      accent,
    });
    if (this.styleFeed.length > 4) {
      this.styleFeed.length = 4;
    }
  }

  private addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  // ==================== 3 Combat Waves + Wave 4 Final Boss ====================

  private startWave(index: number): void {
    this.waveIndex = index;
    const def = WAVE_DEFINITIONS[index];
    this.waveQueue = [...def.roster];
    this.waveSpawnTimer = def.isBossWave ? 1.0 : 1.3;
    this.waveBanner = def.isBossWave
      ? 'FINAL BOSS — KAZE-ZERO'
      : `WAVE ${def.wave} — ${def.title}`;
    this.waveBannerTimer = 2.8;
    if (index > 0) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 35);
      this.player.ammo = this.player.maxAmmo;
      this.player.reloading = false;
    }
    this.emitHud();
  }

  private spawnEnemy(
    archetype: EnemyArchetype,
    customPos?: Vec3,
    isTutorialDummy = false,
  ): void {
    const def = WAVE_DEFINITIONS[this.waveIndex] ?? WAVE_DEFINITIONS[0];
    let spawnPos: Vec3;
    if (customPos) {
      spawnPos = { ...customPos };
    } else if (archetype === 'boss') {
      spawnPos = { ...BOSS_SPAWN_POS };
    } else if (archetype === 'aegis') {
      const pool = ENEMY_SPAWN_POINTS.ground;
      spawnPos = { ...pool[this.nextEnemyId % pool.length] };
    } else if (archetype === 'sniper') {
      const pool = ENEMY_SPAWN_POINTS.sniper;
      spawnPos = { ...pool[this.nextEnemyId % pool.length] };
    } else {
      const pool = ENEMY_SPAWN_POINTS.air;
      spawnPos = { ...pool[this.nextEnemyId % pool.length] };
    }

    const baseHpMap: Record<EnemyArchetype, number> = {
      strider: isTutorialDummy ? 40 : 68,
      viper: isTutorialDummy ? 45 : 58,
      aegis: 140,
      sniper: 82,
      boss: 720,
    };
    const maxHp = Math.round(baseHpMap[archetype] * (archetype === 'boss' ? 1 : def.enemyHpScale));
    const rig = buildEnemyModel(archetype, this.textures, !this.isSoftwareGl);
    rig.group.position.set(spawnPos.x, spawnPos.y, spawnPos.z);
    this.scene.add(rig.group);

    this.enemies.push({
      id: this.nextEnemyId++,
      archetype,
      rig,
      pos: spawnPos,
      vel: { x: 0, y: 0, z: 0 },
      yaw: 0,
      hp: maxHp,
      maxHp,
      alive: true,
      dyingTimer: 0,
      hitFlashTimer: 0,
      state: 'patrol',
      stateTimer: 1.0,
      cooldownTimer: archetype === 'boss' ? 1.8 : 1.3 + Math.random() * 0.9,
      orbitAngle: Math.random() * Math.PI * 2,
      orbitDir: Math.random() < 0.5 ? 1 : -1,
      chargeDir: { x: 0, y: 0, z: 1 },
      hasAttackToken: false,
      isTutorialDummy,
      bossPhase2: false,
      bossAttackKind: 'slash',
      bossAttackCallout: '',
      bossAnimTime: 0,
      bossAuraTimer: archetype === 'boss' ? 1.0 : 0,
    });

    if (archetype === 'boss') {
      this.sound.playBossOverdrive();
      this.addTrauma(0.4);
      this.spawnParticles(spawnPos, 32, 0xff2e55, 14);
    } else {
      this.spawnParticles(spawnPos, 10, 0xf97316, 6);
    }
  }

  private clearEnemies(): void {
    for (const en of this.enemies) {
      this.scene.remove(en.rig.group);
    }
    this.enemies = [];
    this.activeAttackTokens = 0;
  }

  private damageEnemy(
    en: EnemyActor,
    rawDamage: number,
    hitPos: Vec3,
    proj: ProjectileSlot,
  ): void {
    if (!en.alive) return;

    let finalDamage = rawDamage;
    let crit = proj.styleMultiplier >= 1.8 || proj.portalPassed;
    if (en.archetype === 'aegis') {
      const enFwdX = Math.sin(en.yaw);
      const enFwdZ = Math.cos(en.yaw);
      const toHitX = hitPos.x - en.pos.x;
      const toHitZ = hitPos.z - en.pos.z;
      const len = Math.hypot(toHitX, toHitZ) || 1;
      const frontDot = (toHitX / len) * enFwdX + (toHitZ / len) * enFwdZ;
      if (frontDot > 0.35) {
        finalDamage = Math.max(6, Math.round(rawDamage * 0.3));
        this.spawnParticles(hitPos, 8, 0x38bdf8, 7);
      } else {
        finalDamage = Math.round(rawDamage * 2.0);
        crit = true;
      }
    }

    en.hp -= finalDamage;
    en.hitFlashTimer = 0.055;
    this.hitMarkerTimer = 0.14;
    this.hitCrit = crit;

    for (const m of en.rig.hitMeshes) {
      m.material = this.hitFlashMat;
    }
    this.spawnParticles(hitPos, crit ? 12 : 6, crit ? 0xfde047 : 0xf97316, crit ? 10 : 7);

    // Boss Phase 2 Anime Overdrive transformation at 50% HP!
    if (en.archetype === 'boss' && !en.bossPhase2 && en.hp > 0 && en.hp <= en.maxHp * 0.5) {
      en.bossPhase2 = true;
      en.bossAuraTimer = 1.1;
      en.bossAttackCallout = 'OVERDRIVE AWAKENING';
      this.waveBanner = 'KAZE-ZERO — OVERDRIVE PHASE II';
      this.waveBannerTimer = 2.4;
      this.hitstopTimer = 0.08;
      this.addTrauma(0.5);
      this.sound.playBossOverdrive();
      this.spawnParticles({ x: en.pos.x, y: en.pos.y + 2.5, z: en.pos.z }, 36, 0xfbbf24, 16);
      this.emitHud();
    }

    if (en.hp <= 0) {
      en.alive = false;
      en.dyingTimer = en.archetype === 'boss' ? 0.9 : 0.36;
      if (en.hasAttackToken) {
        en.hasAttackToken = false;
        this.activeAttackTokens = Math.max(0, this.activeAttackTokens - 1);
      }
      if (en.rig.telegraphBeam) en.rig.telegraphBeam.visible = false;

      en.vel = {
        x: proj.vel.x * 0.06,
        y: 6.5,
        z: proj.vel.z * 0.06,
      };

      // Handle Tutorial Stage 6 & Stage 7 progression!
      if (en.isTutorialDummy) {
        const stage = this.currentTutorialStageId();
        if (stage === 'shoot') {
          this.tutShootKills += 1;
          if (this.tutShootKills >= 2) {
            this.advanceTutorialStage();
          }
        } else if (stage === 'combo') {
          if (proj.styleMultiplier > 1.05 || proj.portalPassed) {
            this.advanceTutorialStage();
          } else {
            // Re-spawn combo drone & remind player to jump/swing/portal while shooting
            this.pushStyleEvent('TRY JUMP / SWING / PORTAL SHOT!', 0, 'amber');
            this.spawnEnemy('viper', { x: 0, y: 9.5, z: 4 }, true);
          }
        }
      }

      const basePts: Record<EnemyArchetype, number> = {
        strider: 120,
        viper: 150,
        aegis: 240,
        sniper: 190,
        boss: 1500,
      };
      const speed = vecLength(this.player.velocity);
      const mult = proj.portalPassed ? Math.max(2.5, proj.styleMultiplier) : proj.styleMultiplier;
      const gained = calculateKillScore(basePts[en.archetype], mult, speed);
      this.score += gained;
      this.kills += 1;
      if (en.archetype === 'boss') {
        this.bossDefeated = true;
      }
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        try {
          window.localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
        } catch {
          // Ignore storage error
        }
      }

      const feedLabel =
        en.archetype === 'boss'
          ? 'BOSS VANQUISHED'
          : proj.portalPassed
            ? 'PORTAL SHOT'
            : proj.styleLabel || (en.archetype === 'aegis' && crit ? 'SHIELD FLANK' : 'ELIMINATED');
      const feedAccent: StyleEvent['accent'] =
        en.archetype === 'boss' ? 'amber' : proj.portalPassed ? 'cyan' : proj.styleAccent;
      this.pushStyleEvent(feedLabel, gained, feedAccent);

      this.hitstopTimer = en.archetype === 'boss' ? 0.08 : 0.045;
      this.addTrauma(en.archetype === 'boss' ? 0.65 : 0.3);
      this.spawnParticles(
        { x: en.pos.x, y: en.pos.y + (en.archetype === 'boss' ? 2.5 : 0), z: en.pos.z },
        en.archetype === 'boss' ? 48 : 22,
        en.archetype === 'boss' ? 0xff2e55 : 0xf97316,
        en.archetype === 'boss' ? 18 : 13,
      );
      this.sound.playEnemyKill();
      this.emitHud();
    } else {
      this.sound.playHitMarker(crit);
    }
  }

  private damagePlayer(amount: number): void {
    if (this.phase !== 'playing' || this.deathDelayTimer > 0) return;
    // Keep player safe during interactive tutorial
    const applied = this.tutorialActive ? Math.min(amount, Math.max(0, this.player.hp - 25)) : amount;
    this.player.hp = Math.max(0, this.player.hp - applied);
    this.damageFlash = 0.48;
    this.addTrauma(0.42);
    this.sound.playPlayerHurt();
    this.emitHud();

    if (this.player.hp <= 0) {
      this.deathDelayTimer = 0.55;
      this.sound.playDefeat();
    }
  }

  // ==================== Simulation Loop (120Hz Fixed Substeps + Smooth Render) ====================

  private updateTitleCamera(dt: number): void {
    this.titleOrbitTime += dt * 0.2;
    const radius = 50;
    const camX = Math.sin(this.titleOrbitTime) * radius;
    const camZ = Math.cos(this.titleOrbitTime) * radius;
    const camY = 21 + Math.sin(this.titleOrbitTime * 1.4) * 3.5;
    this.camera.position.set(camX, camY, camZ);
    _vecA.set(-camZ, 0, camX).normalize();
    this.camera.lookAt(_vecA.x * 9.5, 12.5, -2 + _vecA.z * 9.5);

    for (const en of this.enemies) {
      en.orbitAngle += dt * 0.78;
      en.pos.x = Math.cos(en.orbitAngle) * 14;
      en.pos.z = Math.sin(en.orbitAngle) * 14 - 2;
      en.pos.y = 12.5 + Math.sin(en.orbitAngle * 2) * 1.5;
      en.rig.group.position.set(en.pos.x, en.pos.y, en.pos.z);
      en.rig.group.rotation.y = -en.orbitAngle;
    }
  }

  private stepPhysicsFixed(fixedDt: number): void {
    // 1. Keyboard fallback turning (ArrowLeft / ArrowRight)
    const turnSpeed = 2.2;
    if (this.heldKeys.has('ArrowLeft')) this.player.yaw += turnSpeed * fixedDt;
    if (this.heldKeys.has('ArrowRight')) this.player.yaw -= turnSpeed * fixedDt;

    // 2. Humanoid Parkour, Sprint, Slide & Web-Swing Kinematics
    const forward =
      (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
      (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0);
    const right =
      (this.heldKeys.has('KeyD') ? 1 : 0) - (this.heldKeys.has('KeyA') ? 1 : 0);

    const prevX = this.player.position.x;
    const prevZ = this.player.position.z;

    const moveRes = stepPlayerMovement(
      this.player,
      {
        forward,
        right,
        sprintHeld: this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight'),
        jumpPressed: this.justPressedKeys.has('Space'),
        jumpHeld: this.heldKeys.has('Space'),
        jumpJustReleased: this.justReleasedKeys.has('Space'),
        slideHeld:
          this.heldKeys.has('KeyC') ||
          this.heldKeys.has('ControlLeft') ||
          this.heldKeys.has('ControlRight'),
        slideJustPressed:
          this.justPressedKeys.has('KeyC') ||
          this.justPressedKeys.has('ControlLeft') ||
          this.justPressedKeys.has('ControlRight'),
      },
      ARENA_SOLIDS,
      fixedDt,
    );

    // Consume edge triggers after first physics substep so jumps never double-fire
    this.justPressedKeys.clear();
    this.justReleasedKeys.clear();

    if (moveRes.jumped) {
      this.sound.playJump(moveRes.wallKicked);
      if (moveRes.wallKicked) {
        this.spawnParticles(this.player.position, 8, 0xf97316, 6);
        if (this.currentTutorialStageId() === 'parkour') {
          this.tutParkourDone = true;
          this.advanceTutorialStage();
        }
      }
    }
    if (moveRes.slideStarted) {
      this.sound.playSlide();
      this.spawnParticles(this.player.position, 6, 0xfbbf24, 5);
      if (this.currentTutorialStageId() === 'sprint') {
        this.tutSlid = true;
      }
    }
    if (moveRes.landed) {
      this.addTrauma(0.06);
    }

    const speed = vecLength(this.player.velocity);
    if (speed > this.peakSpeed) this.peakSpeed = speed;

    // Track Tutorial Stage 1-4 live progress
    const tutStage = this.currentTutorialStageId();
    if (tutStage === 'move') {
      this.tutMoveDist += Math.hypot(this.player.position.x - prevX, this.player.position.z - prevZ);
      if (this.tutMoveDist >= 6.0) this.advanceTutorialStage();
    } else if (tutStage === 'sprint') {
      if (this.player.sprinting && speed >= 14.5) this.tutSprinted = true;
      if (this.tutSprinted && this.tutSlid) this.advanceTutorialStage();
    } else if (tutStage === 'swing') {
      if (this.player.swinging) {
        this.tutSwingTime += fixedDt;
        if (this.tutSwingTime >= 0.55) this.advanceTutorialStage();
      }
    } else if (tutStage === 'parkour') {
      if (this.player.wallRunning) {
        this.tutParkourDone = true;
        this.advanceTutorialStage();
      }
    }

    // 3. Kinetic Jump-Pads
    for (const jp of JUMP_PADS) {
      const dx = this.player.position.x - jp.x;
      const dz = this.player.position.z - jp.z;
      const dy = Math.abs(this.player.position.y - jp.y);
      if (dy < 1.25 && dx * dx + dz * dz <= jp.radius * jp.radius) {
        this.player.velocity.y = Math.max(this.player.velocity.y, jp.boostY);
        this.player.velocity.x += jp.boostDirX;
        this.player.velocity.z += jp.boostDirZ;
        this.player.grounded = false;
        this.player.airJumpsLeft = 1;
        this.sound.playJumpPad();
        this.spawnParticles({ x: jp.x, y: jp.y + 0.3, z: jp.z }, 14, 0x0ea5e9, 9);
        this.addTrauma(0.16);
        if (this.currentTutorialStageId() === 'parkour') {
          this.tutParkourDone = true;
          this.advanceTutorialStage();
        }
      }
    }

    // 4. Momentum-Preserving Portal Teleportation
    if (this.bluePortal.active && this.orangePortal.active && this.player.portalCooldown <= 0) {
      const torsoPos: Vec3 = {
        x: this.player.position.x,
        y: this.player.position.y + 1.0,
        z: this.player.position.z,
      };
      if (isEnteringPortal(torsoPos, this.player.velocity, this.bluePortal)) {
        this.teleportPlayerThrough(this.bluePortal, this.orangePortal);
      } else if (isEnteringPortal(torsoPos, this.player.velocity, this.orangePortal)) {
        this.teleportPlayerThrough(this.orangePortal, this.bluePortal);
      }
    }

    // 5. Abyss recovery
    if (this.player.position.y < -18) {
      this.player.swinging = false;
      this.player.swingAnchor = null;
      this.player.position = {
        x: this.player.lastSafePos.x,
        y: this.player.lastSafePos.y + 1.2,
        z: this.player.lastSafePos.z,
      };
      this.player.prevPosition = { ...this.player.position };
      this.player.velocity = { x: 0, y: 4, z: 0 };
      this.damagePlayer(18);
    }
  }

  private updatePlaying(dt: number): void {
    if (this.deathDelayTimer > 0) {
      this.deathDelayTimer -= dt;
      if (this.deathDelayTimer <= 0) {
        this.finishRun('defeat');
      }
      return;
    }

    if (this.mapOpen) return;

    this.elapsedTime += dt;

    // 1. Run 120Hz fixed-timestep accumulator (capped at 4 substeps) for ultra-smooth kinematics
    this.physicsAccum = Math.min(this.physicsAccum + dt, PHYSICS.fixedDt * 4);
    while (this.physicsAccum >= PHYSICS.fixedDt) {
      this.stepPhysicsFixed(PHYSICS.fixedDt);
      this.physicsAccum -= PHYSICS.fixedDt;
    }
    const alpha = this.physicsAccum / PHYSICS.fixedDt;

    // 2. Shooting & Reload
    this.shootCooldown = Math.max(0, this.shootCooldown - dt);
    if (this.mouseLeftHeld || this.heldKeys.has('KeyJ')) {
      this.tryShootCarbine();
    }
    if (this.player.reloading) {
      this.player.reloadTimer -= dt;
      if (this.player.reloadTimer <= 0) {
        this.player.reloading = false;
        this.player.ammo = this.player.maxAmmo;
        this.emitHud();
      }
    }

    // 3. Interpolated Camera Pose, Dynamic FOV & Trauma Shake
    const interpX = THREE.MathUtils.lerp(this.player.prevPosition.x, this.player.position.x, alpha);
    const interpY = THREE.MathUtils.lerp(this.player.prevPosition.y, this.player.position.y, alpha);
    const interpZ = THREE.MathUtils.lerp(this.player.prevPosition.z, this.player.position.z, alpha);

    const speed = vecLength(this.player.velocity);
    const targetFov = THREE.MathUtils.clamp(78 + (speed - 11) * 0.72, 78, 98);
    if (Math.abs(this.camera.fov - targetFov) > 0.04) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-10 * dt));
      this.camera.updateProjectionMatrix();
    }

    const shake = this.trauma * this.trauma;
    const shakeX = (Math.random() * 2 - 1) * shake * 0.11;
    const shakeY = (Math.random() * 2 - 1) * shake * 0.11;
    const shakeRoll = (Math.random() * 2 - 1) * shake * 0.036;

    this.camera.position.set(
      interpX + shakeX,
      interpY + this.player.eyeHeight + shakeY,
      interpZ,
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(
      this.player.pitch,
      this.player.yaw,
      this.player.roll + shakeRoll,
    );

    // 4. Animate Visible First-Person Humanoid Body (look down to see legs stride or kick forward on slide!)
    this.updateHumanoidBodyVisual(interpX, interpY, interpZ, dt);

    // 5. Check grapple-in-range indicator
    const eyePos: Vec3 = { x: interpX, y: interpY + this.player.eyeHeight, z: interpZ };
    const lookDir = getLookDirection(this.player.yaw, this.player.pitch);
    this.grappleInRange =
      this.player.swinging || findBestSwingAnchor(eyePos, lookDir, SWING_ANCHORS) !== null;

    // 6. Update Enhanced FPV Carbine + Animated Tri-Claw Portal Gun + Web Cable
    this.updateViewModelAndWeb(dt, speed);

    // 7. Update Portal Energy Bolt Flight
    this.updatePortalBeam(dt);

    // 8. Update Projectiles & Waves / Enemies / Anime Boss
    this.updateProjectiles(dt);
    this.updateWavesAndEnemies(dt);
  }

  private updateHumanoidBodyVisual(x: number, y: number, z: number, dt: number): void {
    this.playerBody.root.position.set(x, y, z);
    this.playerBody.root.rotation.y = this.player.yaw;

    const damp = 1 - Math.exp(-16 * dt);
    if (this.player.sliding) {
      // Classic Mirror's Edge / Titanfall slide pose: left boot kicks forward visibly!
      this.playerBody.torso.position.y += (0.55 - this.playerBody.torso.position.y) * damp;
      this.playerBody.torso.rotation.x += (-0.65 - this.playerBody.torso.rotation.x) * damp;
      this.playerBody.leftLeg.rotation.x += (1.35 - this.playerBody.leftLeg.rotation.x) * damp;
      this.playerBody.rightLeg.rotation.x += (0.65 - this.playerBody.rightLeg.rotation.x) * damp;
    } else if (!this.player.grounded) {
      // Airborne parkour tuck
      this.playerBody.torso.position.y += (1.05 - this.playerBody.torso.position.y) * damp;
      this.playerBody.torso.rotation.x += (0.12 - this.playerBody.torso.rotation.x) * damp;
      this.playerBody.leftLeg.rotation.x += (0.48 - this.playerBody.leftLeg.rotation.x) * damp;
      this.playerBody.rightLeg.rotation.x += (-0.32 - this.playerBody.rightLeg.rotation.x) * damp;
    } else {
      // Distance-synced smooth stride animation
      const strideAmp = Math.min(0.62, vecLength(this.player.velocity) * 0.042);
      const targetL = Math.sin(this.player.stridePhase) * strideAmp;
      const targetR = -targetL;
      this.playerBody.torso.position.y += (1.05 - this.playerBody.torso.position.y) * damp;
      this.playerBody.torso.rotation.x += (0 - this.playerBody.torso.rotation.x) * damp;
      this.playerBody.leftLeg.rotation.x += (targetL - this.playerBody.leftLeg.rotation.x) * damp;
      this.playerBody.rightLeg.rotation.x += (targetR - this.playerBody.rightLeg.rotation.x) * damp;
    }
  }

  private teleportPlayerThrough(entry: PortalState, exit: PortalState): void {
    const res = computePortalTeleport(
      this.player.position,
      this.player.velocity,
      this.player.yaw,
      entry,
      exit,
    );
    this.player.position = res.position;
    this.player.prevPosition = { ...res.position };
    this.player.velocity = res.velocity;
    this.player.yaw = res.yaw;
    this.player.portalCooldown = PHYSICS.portalCooldown;
    this.player.postPortalTimer = 3.2;
    this.player.swinging = false;
    this.player.swingAnchor = null;
    this.player.grounded = false;
    this.player.airJumpsLeft = 1;

    this.sound.playPortalWarp();
    this.addTrauma(0.24);
    this.spawnParticles(exit.position, 18, exit.color === 'blue' ? 0x0ea5e9 : 0xf97316, 10);
    if (res.flung) {
      this.pushStyleEvent('PORTAL FLING', 50, exit.color === 'blue' ? 'cyan' : 'orange');
      this.score += 50;
    }
    if (this.currentTutorialStageId() === 'portal') {
      this.tutPortalWarped = true;
      if (this.tutBlueFired || this.tutOrangeFired) {
        this.advanceTutorialStage();
      }
    }
    this.emitHud();
  }

  private updatePortalBeam(dt: number): void {
    if (!this.portalBeam.active) return;
    this.portalBeam.progress += dt * 7.8;
    const t = Math.min(1, this.portalBeam.progress);
    const x = THREE.MathUtils.lerp(this.portalBeam.start.x, this.portalBeam.target.x, t);
    const y = THREE.MathUtils.lerp(this.portalBeam.start.y, this.portalBeam.target.y, t);
    const z = THREE.MathUtils.lerp(this.portalBeam.start.z, this.portalBeam.target.z, t);
    this.portalBeam.mesh.position.set(x, y, z);
    this.portalBeam.mesh.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.65);

    if (t >= 1) {
      this.portalBeam.active = false;
      this.portalBeam.mesh.visible = false;
      this.placePortal(
        this.portalBeam.color,
        this.portalBeam.target,
        this.portalBeam.normal,
        false,
      );
      this.emitHud();
    }
  }

  private updateViewModelAndWeb(dt: number, speed: number): void {
    this.recoilOffset = Math.max(0, this.recoilOffset - dt * 0.78);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    this.portalClawKick = Math.max(0, this.portalClawKick - dt * 3.4);

    // Smooth sway decay
    const swayDecay = Math.exp(-12 * dt);
    this.swayYawVel *= swayDecay;
    this.swayPitchVel *= swayDecay;

    this.viewModel.muzzleFlash.visible = this.muzzleFlashTimer > 0;
    if (this.muzzleFlashTimer > 0) {
      this.viewModel.muzzleFlash.rotation.z += dt * 42;
    }

    // Distance-synced smooth weapon bob
    const bobAmp = this.player.grounded && !this.player.sliding ? Math.min(1, speed / 12) : 0;
    const bobX = Math.cos(this.player.stridePhase) * 0.011 * bobAmp;
    const bobY = Math.abs(Math.sin(this.player.stridePhase)) * 0.014 * bobAmp;
    const reloadDip = this.player.reloading ? -0.15 : 0;
    const sprintTilt = this.player.sprinting ? -0.14 : 0;

    this.viewModel.gunGroup.position.set(
      0.28 + bobX + this.swayYawVel * 0.55,
      -0.24 - bobY + reloadDip + this.swayPitchVel * 0.45,
      -0.46 + this.recoilOffset,
    );
    this.viewModel.gunGroup.rotation.set(
      this.recoilOffset * 1.4 - (this.player.reloading ? 0.52 : 0),
      this.swayYawVel * 0.8 + sprintTilt,
      this.player.sliding ? -0.18 : 0,
    );
    // Animated recoil bolt carrier snapping back
    this.viewModel.boltCarrier.position.z = 0.02 + this.recoilOffset * 0.85;

    // Portal coils glow cleanly when active
    this.viewModel.blueCoilMat.emissiveIntensity = this.bluePortal.active ? 1.85 : 0.25;
    this.viewModel.orangeCoilMat.emissiveIntensity = this.orangePortal.active ? 1.85 : 0.25;

    // ========== LEFT-ARM TRI-CLAW PORTAL GUN + WEB GAUNTLET ANIMATION ==========
    const kick = this.portalClawKick;
    const clawFlare = Math.sin(kick * Math.PI) * 0.52;
    this.viewModel.portalCore.rotation.z += dt * (2.6 + kick * 16);
    this.viewModel.portalCore.rotation.x += dt * (1.8 + kick * 10);
    this.viewModel.portalCore.scale.setScalar(1 + Math.sin(kick * Math.PI) * 0.45);

    for (let i = 0; i < this.viewModel.portalClaws.length; i++) {
      const claw = this.viewModel.portalClaws[i];
      claw.rotation.y = -clawFlare;
    }

    const leftActive = this.player.swinging || kick > 0.02;
    const targetLeftY = leftActive ? -0.22 : -0.31;
    const targetLeftZ = -0.44 + Math.sin(kick * Math.PI) * 0.095;
    const armDamp = 1 - Math.exp(-16 * dt);
    this.viewModel.leftArmGroup.position.x = -0.32 - bobX * 0.8 + this.swayYawVel * 0.45;
    this.viewModel.leftArmGroup.position.y +=
      (targetLeftY - bobY * 0.7 - this.viewModel.leftArmGroup.position.y) * armDamp;
    this.viewModel.leftArmGroup.position.z +=
      (targetLeftZ - this.viewModel.leftArmGroup.position.z) * armDamp;
    this.viewModel.leftArmGroup.rotation.x = Math.sin(kick * Math.PI) * 0.24;
    this.viewModel.portalCoreMat.emissiveIntensity =
      this.lastPortalColor === 'blue' || this.lastPortalColor === 'orange'
        ? 1.2 + kick * 2.4
        : 1.0;

    // Update taut sleek 3D web cable from left emitter to swing anchor
    if (this.player.swinging && this.player.swingAnchor) {
      this.camera.updateMatrixWorld(true);
      this.viewModel.portalEmitterPoint.getWorldPosition(_vecA);
      _vecB.set(
        this.player.swingAnchor.x,
        this.player.swingAnchor.y,
        this.player.swingAnchor.z,
      );
      const dist = _vecA.distanceTo(_vecB);
      this.webCableMesh.position.copy(_vecA).lerp(_vecB, 0.5);
      this.webCableMesh.scale.set(1, dist, 1);
      _vecC.copy(_vecB).sub(_vecA).normalize();
      _quatA.setFromUnitVectors(_upVec, _vecC);
      this.webCableMesh.quaternion.copy(_quatA);
      this.webCableMesh.visible = true;

      this.webAnchorHalo.position.copy(_vecB);
      this.webAnchorHalo.lookAt(this.camera.position);
      this.webAnchorHalo.visible = true;
    } else {
      this.webCableMesh.visible = false;
      this.webAnchorHalo.visible = false;
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      const nextX = p.pos.x + p.vel.x * dt;
      const nextY = p.pos.y + p.vel.y * dt;
      const nextZ = p.pos.z + p.vel.z * dt;

      // Player shots pass through Blue <-> Orange portals!
      if (p.fromPlayer && !p.portalPassed && this.bluePortal.active && this.orangePortal.active) {
        if (isEnteringPortal(p.pos, p.vel, this.bluePortal, 1.55)) {
          const out = computePortalTeleport(p.pos, p.vel, 0, this.bluePortal, this.orangePortal, 98);
          p.pos = out.position;
          p.vel = out.velocity;
          p.portalPassed = true;
          this.spawnParticles(out.position, 8, 0xf97316, 6);
          continue;
        } else if (isEnteringPortal(p.pos, p.vel, this.orangePortal, 1.55)) {
          const out = computePortalTeleport(p.pos, p.vel, 0, this.orangePortal, this.bluePortal, 98);
          p.pos = out.position;
          p.vel = out.velocity;
          p.portalPassed = true;
          this.spawnParticles(out.position, 8, 0x0ea5e9, 6);
          continue;
        }
      }

      p.pos.x = nextX;
      p.pos.y = nextY;
      p.pos.z = nextZ;
      p.mesh.position.set(p.pos.x, p.pos.y, p.pos.z);
      if (p.isBossWave) {
        p.mesh.scale.addScalar(dt * 0.45);
      }

      // Check solid AABB hits (Boss anime crescent waves slice through small cover, stopped by thick walls)
      if (!p.isBossWave) {
        let hitSolid = false;
        for (let i = 0; i < ARENA_SOLIDS.length; i++) {
          const b = ARENA_SOLIDS[i];
          if (
            p.pos.x >= b.minX &&
            p.pos.x <= b.maxX &&
            p.pos.y >= b.minY &&
            p.pos.y <= b.maxY &&
            p.pos.z >= b.minZ &&
            p.pos.z <= b.maxZ
          ) {
            hitSolid = true;
            break;
          }
        }
        if (hitSolid) {
          this.spawnParticles(p.pos, 4, p.fromPlayer ? 0x38bdf8 : 0xf43f5e, 5);
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
      }

      if (p.fromPlayer) {
        for (const en of this.enemies) {
          if (!en.alive) continue;
          const cy =
            en.archetype === 'boss'
              ? en.pos.y + 2.6
              : en.archetype === 'aegis' || en.archetype === 'sniper'
                ? en.pos.y + 1.5
                : en.pos.y;
          const hitRadius =
            en.archetype === 'boss' ? 2.45 : en.archetype === 'aegis' ? 1.85 : 1.45;
          const dx = p.pos.x - en.pos.x;
          const dy = p.pos.y - cy;
          const dz = p.pos.z - en.pos.z;
          if (dx * dx + dy * dy + dz * dz <= hitRadius * hitRadius) {
            this.damageEnemy(en, p.damage, p.pos, p);
            p.active = false;
            p.mesh.visible = false;
            break;
          }
        }
      } else {
        // Test against exact Humanoid Capsule Hitbox (sliding ducks under high bolts!)
        if (testSphereVsHumanoidHitbox(p.pos, p.radius, this.player)) {
          this.damagePlayer(p.damage);
          p.active = false;
          p.mesh.visible = false;
        }
      }
    }
  }

  private updateWavesAndEnemies(dt: number): void {
    const def = WAVE_DEFINITIONS[this.waveIndex];
    const aliveCount = this.enemies.filter((e) => e.alive).length;

    // Only advance combat waves when Tutorial is complete
    if (!this.tutorialActive) {
      if (this.waveQueue.length > 0) {
        this.waveSpawnTimer -= dt;
        if (this.waveSpawnTimer <= 0 && aliveCount < def.maxConcurrent) {
          const nextType = this.waveQueue.shift()!;
          this.spawnEnemy(nextType);
          this.waveSpawnTimer = 1.6;
          this.emitHud();
        }
      } else if (aliveCount === 0) {
        if (this.waveClearDelay <= 0) {
          this.waveClearDelay = 2.3;
          this.sound.playWaveClear();
          this.waveBanner =
            this.waveIndex + 1 >= WAVE_DEFINITIONS.length
              ? 'KAZE-ZERO DEFEATED — CITADEL LIBERATED'
              : `WAVE ${def.wave} CLEARED`;
          this.waveBannerTimer = 2.1;
          this.emitHud();
        } else {
          this.waveClearDelay -= dt;
          if (this.waveClearDelay <= 0) {
            if (this.waveIndex + 1 >= WAVE_DEFINITIONS.length) {
              this.finishRun('victory');
              return;
            }
            this.startWave(this.waveIndex + 1);
          }
        }
      }
    }

    const playerTorso: Vec3 = {
      x: this.player.position.x,
      y: this.player.position.y + 1.15,
      z: this.player.position.z,
    };

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];

      if (en.hitFlashTimer > 0) {
        en.hitFlashTimer -= dt;
        if (en.hitFlashTimer <= 0) {
          for (const m of en.rig.hitMeshes) {
            const orig = en.rig.baseMaterials.get(m);
            if (orig) m.material = orig;
          }
        }
      }

      if (!en.alive) {
        en.dyingTimer -= dt;
        en.vel.y -= 18 * dt;
        en.pos.x += en.vel.x * dt;
        en.pos.y += en.vel.y * dt;
        en.pos.z += en.vel.z * dt;
        en.rig.group.position.set(en.pos.x, en.pos.y, en.pos.z);
        en.rig.group.rotation.x += dt * 5;
        en.rig.group.rotation.z += dt * 4;
        const sc = Math.max(0.01, en.dyingTimer / (en.archetype === 'boss' ? 0.9 : 0.36));
        en.rig.group.scale.setScalar(sc);
        if (en.dyingTimer <= 0) {
          this.scene.remove(en.rig.group);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // Tutorial drones hover gently without attacking aggressively
      if (en.isTutorialDummy) {
        en.orbitAngle += dt * 1.4;
        en.rig.group.position.set(
          en.pos.x + Math.sin(en.orbitAngle) * 1.4,
          en.pos.y + Math.cos(en.orbitAngle * 1.5) * 0.45,
          en.pos.z,
        );
        en.rig.group.rotation.y = Math.atan2(playerTorso.x - en.pos.x, playerTorso.z - en.pos.z);
        continue;
      }

      const toPlayerX = playerTorso.x - en.pos.x;
      const toPlayerY = playerTorso.y - en.pos.y;
      const toPlayerZ = playerTorso.z - en.pos.z;
      const dist = Math.hypot(toPlayerX, toPlayerY, toPlayerZ) || 1;
      const targetYaw = Math.atan2(toPlayerX, toPlayerZ);

      en.cooldownTimer = Math.max(0, en.cooldownTimer - dt);

      if (en.archetype === 'boss') {
        this.updateBossAnimeAI(en, playerTorso, toPlayerX, toPlayerY, toPlayerZ, dist, targetYaw, dt);
        continue;
      }

      if (en.archetype === 'strider') {
        en.orbitAngle += en.orbitDir * dt * 0.72;
        const desiredX = playerTorso.x + Math.cos(en.orbitAngle) * 20;
        const desiredZ = playerTorso.z + Math.sin(en.orbitAngle) * 20;
        const desiredY = THREE.MathUtils.clamp(playerTorso.y + 4.5 + Math.sin(en.orbitAngle * 2) * 2.2, 6, 26);
        en.pos.x += (desiredX - en.pos.x) * (1 - Math.exp(-2.1 * dt));
        en.pos.y += (desiredY - en.pos.y) * (1 - Math.exp(-2.2 * dt));
        en.pos.z += (desiredZ - en.pos.z) * (1 - Math.exp(-2.1 * dt));
        en.yaw = targetYaw;

        this.stepEnemyAttackCycle(en, 0.52, 2.2 / def.enemyFireRateScale, dt, () => {
          const spd = 34;
          this.spawnProjectile({
            fromPlayer: false,
            isBossWave: false,
            pos: { ...en.pos },
            vel: {
              x: (toPlayerX / dist) * spd,
              y: (toPlayerY / dist) * spd,
              z: (toPlayerZ / dist) * spd,
            },
            damage: 12,
            radius: 0.4,
            styleMultiplier: 1,
            styleLabel: '',
            styleAccent: 'white',
          });
        });
      } else if (en.archetype === 'aegis') {
        let diff = targetYaw - en.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        en.yaw += THREE.MathUtils.clamp(diff, -1.25 * dt, 1.25 * dt);

        this.stepEnemyAttackCycle(en, 0.68, 2.8 / def.enemyFireRateScale, dt, () => {
          const spd = 28;
          for (const spread of [-0.12, 0, 0.12]) {
            const ang = Math.atan2(toPlayerX, toPlayerZ) + spread;
            this.spawnProjectile({
              fromPlayer: false,
              isBossWave: false,
              pos: { x: en.pos.x, y: en.pos.y + 2.1, z: en.pos.z },
              vel: {
                x: Math.sin(ang) * spd,
                y: (toPlayerY / dist) * spd * 0.85,
                z: Math.cos(ang) * spd,
              },
              damage: 16,
              radius: 0.45,
              styleMultiplier: 1,
              styleLabel: '',
              styleAccent: 'white',
            });
          }
        });
      } else if (en.archetype === 'viper') {
        en.yaw = targetYaw;
        if (en.state === 'patrol') {
          en.orbitAngle += dt * 1.4;
          const hoverX = playerTorso.x + Math.cos(en.orbitAngle) * 16;
          const hoverZ = playerTorso.z + Math.sin(en.orbitAngle) * 16;
          const hoverY = THREE.MathUtils.clamp(playerTorso.y + 2.5, 5, 22);
          en.pos.x += (hoverX - en.pos.x) * (1 - Math.exp(-1.9 * dt));
          en.pos.y += (hoverY - en.pos.y) * (1 - Math.exp(-2.4 * dt));
          en.pos.z += (hoverZ - en.pos.z) * (1 - Math.exp(-1.9 * dt));

          if (en.cooldownTimer <= 0 && this.activeAttackTokens < this.maxAttackTokens) {
            en.state = 'telegraph';
            en.stateTimer = 0.55;
            en.hasAttackToken = true;
            this.activeAttackTokens += 1;
            en.chargeDir = { x: toPlayerX / dist, y: toPlayerY / dist, z: toPlayerZ / dist };
            this.sound.playTelegraph();
          }
        } else if (en.state === 'telegraph') {
          en.stateTimer -= dt;
          en.rig.coreMesh.scale.setScalar(1.45);
          if (en.stateTimer <= 0) {
            en.state = 'attack';
            en.stateTimer = 0.55;
            en.rig.coreMesh.scale.setScalar(1);
          }
        } else if (en.state === 'attack') {
          en.stateTimer -= dt;
          const dashSpd = 29;
          en.pos.x += en.chargeDir.x * dashSpd * dt;
          en.pos.y = Math.max(3.2, en.pos.y + en.chargeDir.y * dashSpd * dt);
          en.pos.z += en.chargeDir.z * dashSpd * dt;
          if (testSphereVsHumanoidHitbox(en.pos, 1.3, this.player)) {
            this.damagePlayer(18);
            en.stateTimer = 0;
          }
          if (en.stateTimer <= 0) {
            en.state = 'patrol';
            en.cooldownTimer = 2.4 / def.enemyFireRateScale;
            if (en.hasAttackToken) {
              en.hasAttackToken = false;
              this.activeAttackTokens = Math.max(0, this.activeAttackTokens - 1);
            }
          }
        }
      } else {
        // Sniper Spire
        en.yaw = targetYaw;
        this.stepEnemyAttackCycle(en, 0.78, 3.1 / def.enemyFireRateScale, dt, () => {
          const spd = 62;
          this.spawnProjectile({
            fromPlayer: false,
            isBossWave: false,
            pos: { x: en.pos.x, y: en.pos.y + 2.65, z: en.pos.z },
            vel: {
              x: (toPlayerX / dist) * spd,
              y: ((playerTorso.y - (en.pos.y + 2.65)) / dist) * spd,
              z: (toPlayerZ / dist) * spd,
            },
            damage: 20,
            radius: 0.35,
            styleMultiplier: 1,
            styleLabel: '',
            styleAccent: 'white',
          });
        });

        if (en.rig.telegraphBeam) {
          en.rig.telegraphBeam.visible = en.state === 'telegraph';
          if (en.state === 'telegraph') {
            const posAttr = en.rig.telegraphBeam.geometry.attributes.position as THREE.BufferAttribute;
            const localDist = Math.min(dist, 75);
            posAttr.setXYZ(1, 0, 2.65 + ((playerTorso.y - (en.pos.y + 2.65)) / dist) * localDist, localDist);
            posAttr.needsUpdate = true;
          }
        }
      }

      en.rig.group.position.set(en.pos.x, en.pos.y, en.pos.z);
      en.rig.group.rotation.y = en.yaw;
    }
  }

  /**
   * Choreographed Anime-Style Boss Combat AI (KAZE-ZERO):
   * - Shunpo Flash-Step Blink + Shockwave
   * - Zantetsuken Crescent Blade Wave (double X-Cross in Phase 2)
   * - Seraph Funnel Wing Barrage
   */
  private updateBossAnimeAI(
    boss: EnemyActor,
    playerTorso: Vec3,
    toPlayerX: number,
    toPlayerY: number,
    toPlayerZ: number,
    dist: number,
    targetYaw: number,
    dt: number,
  ): void {
    boss.bossAnimTime += dt;
    boss.yaw = targetYaw;

    // Smoothly animate articulated anime wing-blades & hover breathing
    const wings = boss.rig.bossWings ?? [];
    const wingSpread = boss.state === 'telegraph' || boss.bossPhase2 ? 0.55 : 0.22;
    for (let i = 0; i < wings.length; i++) {
      const side = i < 3 ? -1 : 1;
      const idx = i % 3;
      const targetZ =
        side * (0.42 + idx * 0.36 + wingSpread + Math.sin(boss.bossAnimTime * 4 + idx) * 0.08);
      wings[i].rotation.z += (targetZ - wings[i].rotation.z) * (1 - Math.exp(-8 * dt));
    }

    // Expanding shockwave aura ring on Phase 2 / Flash-Step
    if (boss.rig.bossAuraRing) {
      if (boss.bossAuraTimer > 0) {
        boss.bossAuraTimer = Math.max(0, boss.bossAuraTimer - dt * 1.4);
        const s = 1 + (1 - boss.bossAuraTimer) * 4.5;
        boss.rig.bossAuraRing.scale.setScalar(s);
        boss.rig.bossAuraRing.lookAt(this.camera.position);
        (boss.rig.bossAuraRing.material as THREE.MeshBasicMaterial).opacity = boss.bossAuraTimer * 0.85;
      } else {
        (boss.rig.bossAuraRing.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    }

    const swordArm = boss.rig.bossSwordArm;
    const torso = boss.rig.bossTorso;
    const damp = 1 - Math.exp(-12 * dt);

    if (boss.state === 'patrol') {
      boss.bossAttackCallout = '';
      boss.orbitAngle += dt * (boss.bossPhase2 ? 0.92 : 0.62);
      const desiredX = Math.cos(boss.orbitAngle) * 19;
      const desiredZ = Math.sin(boss.orbitAngle) * 19 - 2;
      const desiredY = 12 + Math.sin(boss.bossAnimTime * 2.2) * 2.5;
      boss.pos.x += (desiredX - boss.pos.x) * (1 - Math.exp(-2.2 * dt));
      boss.pos.y += (desiredY - boss.pos.y) * (1 - Math.exp(-2.2 * dt));
      boss.pos.z += (desiredZ - boss.pos.z) * (1 - Math.exp(-2.2 * dt));

      if (swordArm) swordArm.rotation.x += (-0.15 - swordArm.rotation.x) * damp;
      if (torso) torso.position.y += (Math.sin(boss.bossAnimTime * 3) * 0.3 - torso.position.y) * damp;

      if (boss.cooldownTimer <= 0) {
        // Cycle cleanly across all 3 signature anime moves
        const kinds: ('slash' | 'flashstep' | 'barrage')[] = ['slash', 'flashstep', 'barrage'];
        const nextIdx = (kinds.indexOf(boss.bossAttackKind) + 1) % kinds.length;
        boss.bossAttackKind = kinds[nextIdx];
        boss.state = 'telegraph';
        boss.stateTimer = boss.bossAttackKind === 'flashstep' ? 0.52 : 0.78;
        boss.bossAttackCallout =
          boss.bossAttackKind === 'slash'
            ? boss.bossPhase2
              ? 'X-CROSS ZANTETSUKEN'
              : 'ZANTETSUKEN SLASH'
            : boss.bossAttackKind === 'flashstep'
              ? 'SHUNPO FLASH-STEP'
              : 'SERAPH FUNNEL BARRAGE';
        this.sound.playTelegraph();
        this.emitHud();
      }
    } else if (boss.state === 'telegraph') {
      boss.stateTimer -= dt;
      boss.rig.coreMesh.scale.setScalar(1.35 + Math.sin(boss.stateTimer * 28) * 0.25);

      if (boss.bossAttackKind === 'slash' && swordArm) {
        // Dramatic overhead katana raise anticipation pose!
        swordArm.rotation.x += (-2.35 - swordArm.rotation.x) * damp;
      } else if (boss.bossAttackKind === 'flashstep' && torso) {
        // Anime crouch-compression anticipation!
        torso.position.y += (-0.85 - torso.position.y) * damp;
      } else if (boss.bossAttackKind === 'barrage') {
        // Ascend majestically above the Spire
        boss.pos.y += (21 - boss.pos.y) * (1 - Math.exp(-3.5 * dt));
      }

      if (boss.stateTimer <= 0) {
        boss.rig.coreMesh.scale.setScalar(1);
        boss.state = 'attack';
        boss.stateTimer = 0.42;

        if (boss.bossAttackKind === 'slash') {
          // Sweep Odachi & unleash massive glowing Crescent Blade Wave(s)!
          this.sound.playAnimeSlash();
          const spd = boss.bossPhase2 ? 42 : 35;
          const dirX = toPlayerX / dist;
          const dirY = (playerTorso.y - (boss.pos.y + 2.4)) / dist;
          const dirZ = toPlayerZ / dist;
          const rolls = boss.bossPhase2 ? [-0.55, 0.55] : [0.22];
          for (const roll of rolls) {
            this.spawnProjectile({
              fromPlayer: false,
              isBossWave: true,
              pos: { x: boss.pos.x, y: boss.pos.y + 2.4, z: boss.pos.z },
              vel: { x: dirX * spd, y: dirY * spd, z: dirZ * spd },
              damage: 22,
              radius: 1.9,
              styleMultiplier: 1,
              styleLabel: '',
              styleAccent: 'white',
              rollAngle: roll,
            });
          }
          if (boss.rig.bossSlashArc) {
            boss.rig.bossSlashArc.visible = true;
            boss.rig.bossSlashArc.position.set(0, 2.5, 2.4);
          }
        } else if (boss.bossAttackKind === 'flashstep') {
          // Leave glowing crimson afterimage particles, teleport to flank player & fire snap-wave!
          this.spawnParticles({ x: boss.pos.x, y: boss.pos.y + 2.2, z: boss.pos.z }, 24, 0xff2e55, 11);
          const flankAng = Math.atan2(playerTorso.x, playerTorso.z) + (Math.random() < 0.5 ? 1.15 : -1.15);
          boss.pos.x = THREE.MathUtils.clamp(playerTorso.x + Math.sin(flankAng) * 14, -34, 34);
          boss.pos.z = THREE.MathUtils.clamp(playerTorso.z + Math.cos(flankAng) * 14, -34, 34);
          boss.pos.y = THREE.MathUtils.clamp(playerTorso.y + 3.5, 6, 20);
          boss.bossAuraTimer = 0.9;
          this.sound.playAnimeFlashStep();
          this.spawnParticles({ x: boss.pos.x, y: boss.pos.y + 2.2, z: boss.pos.z }, 20, 0xfbbf24, 10);

          const ndx = playerTorso.x - boss.pos.x;
          const ndy = playerTorso.y - (boss.pos.y + 2.2);
          const ndz = playerTorso.z - boss.pos.z;
          const nd = Math.hypot(ndx, ndy, ndz) || 1;
          this.spawnProjectile({
            fromPlayer: false,
            isBossWave: true,
            pos: { x: boss.pos.x, y: boss.pos.y + 2.2, z: boss.pos.z },
            vel: { x: (ndx / nd) * 38, y: (ndy / nd) * 38, z: (ndz / nd) * 38 },
            damage: 18,
            radius: 1.7,
            styleMultiplier: 1,
            styleLabel: '',
            styleAccent: 'white',
            rollAngle: 0,
          });
        } else {
          // Seraph Funnel Wing Barrage: spiral fan of 7 glowing crimson energy orbs!
          this.sound.playAnimeSlash();
          const count = boss.bossPhase2 ? 9 : 6;
          for (let k = 0; k < count; k++) {
            const spread = ((k - (count - 1) * 0.5) / count) * 0.52;
            const ang = Math.atan2(toPlayerX, toPlayerZ) + spread;
            const spd = 30 + (k % 2) * 5;
            this.spawnProjectile({
              fromPlayer: false,
              isBossWave: false,
              pos: { x: boss.pos.x + Math.cos(ang) * 2, y: boss.pos.y + 3.2, z: boss.pos.z },
              vel: {
                x: Math.sin(ang) * spd,
                y: ((playerTorso.y - (boss.pos.y + 3.2)) / dist) * spd,
                z: Math.cos(ang) * spd,
              },
              damage: 14,
              radius: 0.45,
              styleMultiplier: 1,
              styleLabel: '',
              styleAccent: 'white',
            });
          }
        }
      }
    } else if (boss.state === 'attack') {
      boss.stateTimer -= dt;
      if (swordArm) swordArm.rotation.x += (1.15 - swordArm.rotation.x) * (1 - Math.exp(-18 * dt));
      if (boss.stateTimer <= 0) {
        if (boss.rig.bossSlashArc) boss.rig.bossSlashArc.visible = false;
        boss.state = 'patrol';
        boss.cooldownTimer = boss.bossPhase2 ? 1.55 : 2.35;
      }
    }

    boss.rig.group.position.set(boss.pos.x, boss.pos.y, boss.pos.z);
    boss.rig.group.rotation.y = boss.yaw;
  }

  private stepEnemyAttackCycle(
    en: EnemyActor,
    telegraphDuration: number,
    cooldownDuration: number,
    dt: number,
    onFire: () => void,
  ): void {
    if (en.state === 'patrol') {
      en.rig.coreMesh.scale.setScalar(1);
      if (en.cooldownTimer <= 0 && this.activeAttackTokens < this.maxAttackTokens) {
        en.state = 'telegraph';
        en.stateTimer = telegraphDuration;
        en.hasAttackToken = true;
        this.activeAttackTokens += 1;
        this.sound.playTelegraph();
      }
    } else if (en.state === 'telegraph') {
      en.stateTimer -= dt;
      const pulse = 1.2 + Math.sin(en.stateTimer * 26) * 0.25;
      en.rig.coreMesh.scale.setScalar(pulse);
      if (en.stateTimer <= 0) {
        onFire();
        en.state = 'patrol';
        en.cooldownTimer = cooldownDuration;
        en.rig.coreMesh.scale.setScalar(1);
        if (en.hasAttackToken) {
          en.hasAttackToken = false;
          this.activeAttackTokens = Math.max(0, this.activeAttackTokens - 1);
        }
      }
    }
  }

  private updateAmbientVisuals(dt: number): void {
    for (const r of this.arena.anchorRings) r.rotation.z += dt * 1.4;
    for (const r of this.arena.jumpPadRings) r.rotation.z -= dt * 2.2;
    for (const rotor of this.arena.turbineRotors) rotor.rotation.x += dt * 2.4;

    if (this.bluePortal.active) {
      this.bluePortalRig.vortex.rotation.z += dt * 2.8;
      const s = this.bluePortalRig.group.scale.x;
      if (s < 0.999) {
        this.bluePortalRig.group.scale.setScalar(s + (1 - s) * (1 - Math.exp(-18 * dt)));
      }
      if (this.bluePortalShock > 0) {
        this.bluePortalShock = Math.max(0, this.bluePortalShock - dt * 3.0);
        const sc = 1 + (1 - this.bluePortalShock) * 0.9;
        this.bluePortalRig.shockRing.scale.set(0.88 * sc, 1.24 * sc, 1);
        (this.bluePortalRig.shockRing.material as THREE.MeshBasicMaterial).opacity =
          this.bluePortalShock * 0.85;
      }
    }
    if (this.orangePortal.active) {
      this.orangePortalRig.vortex.rotation.z -= dt * 2.8;
      const s = this.orangePortalRig.group.scale.x;
      if (s < 0.999) {
        this.orangePortalRig.group.scale.setScalar(s + (1 - s) * (1 - Math.exp(-18 * dt)));
      }
      if (this.orangePortalShock > 0) {
        this.orangePortalShock = Math.max(0, this.orangePortalShock - dt * 3.0);
        const sc = 1 + (1 - this.orangePortalShock) * 0.9;
        this.orangePortalRig.shockRing.scale.set(0.88 * sc, 1.24 * sc, 1);
        (this.orangePortalRig.shockRing.material as THREE.MeshBasicMaterial).opacity =
          this.orangePortalShock * 0.85;
      }
    }

    let anyParticleUpdated = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyParticleUpdated = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vel.y -= 14 * dt;
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      p.pos.z += p.vel.z * dt;
      const ratio = p.life / p.maxLife;
      const s = p.size * ratio;
      _vecA.set(p.pos.x, p.pos.y, p.pos.z);
      _scaleVec.set(s, s, s);
      _quatA.identity();
      _mat4.compose(_vecA, _quatA, _scaleVec);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setHex(p.colorHex));
    }
    if (anyParticleUpdated) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8);
    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer = Math.max(0, this.waveBannerTimer - dt);
      if (this.waveBannerTimer <= 0) {
        this.waveBanner = '';
      }
    }
  }

  private finishRun(outcome: 'victory' | 'defeat'): void {
    this.phase = 'gameover';
    this.outcome = outcome;
    this.mapOpen = false;
    this.clearInputs();
    this.exitPointerLockSafe();
    this.webCableMesh.visible = false;
    this.webAnchorHalo.visible = false;
    this.syncBodyAttributes();
    this.emitHud();

    this.callbacks.onRunEnd({
      outcome,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      waveReached: this.waveIndex + 1,
      maxWaves: WAVE_DEFINITIONS.length,
      kills: this.kills,
      peakSpeed: Math.round(this.peakSpeed),
      elapsedTime: Math.round(this.elapsedTime),
      bossDefeated: this.bossDefeated,
    });
  }

  private syncBodyAttributes(): void {
    document.body.dataset.state = this.phase;
    document.body.dataset.wave = String(this.waveIndex + 1);
    document.body.dataset.tutorial = this.tutorialActive ? this.currentTutorialStageId() : 'off';
    document.body.dataset.kills = String(this.kills);
    document.body.dataset.hp = String(Math.round(this.player.hp));
    document.body.dataset.ammo = String(this.player.ammo);
    document.body.dataset.speed = String(Math.round(vecLength(this.player.velocity)));
    document.body.dataset.grounded = this.player.grounded ? '1' : '0';
    document.body.dataset.swinging = this.player.swinging ? '1' : '0';
    document.body.dataset.portals = `${this.bluePortal.active ? 'B' : '-'}${this.orangePortal.active ? 'O' : '-'}`;
  }

  private buildBossHudState(): BossHudState {
    const boss = this.enemies.find((e) => e.archetype === 'boss' && e.alive);
    if (!boss) {
      return {
        active: false,
        name: 'KAZE-ZERO',
        subtitle: 'CRIMSON SERAPH',
        hp: 0,
        maxHp: 720,
        phase2: false,
        attackCallout: '',
      };
    }
    return {
      active: true,
      name: 'KAZE-ZERO',
      subtitle: boss.bossPhase2 ? 'OVERDRIVE SERAPH' : 'CRIMSON SERAPH',
      hp: Math.max(0, Math.round(boss.hp)),
      maxHp: boss.maxHp,
      phase2: boss.bossPhase2,
      attackCallout: boss.bossAttackCallout,
    };
  }

  private buildMinimapBlips(): MinimapBlip[] {
    const blips: MinimapBlip[] = [];
    if (this.bluePortal.active) {
      blips.push({ x: this.bluePortal.position.x, z: this.bluePortal.position.z, kind: 'bluePortal' });
    }
    if (this.orangePortal.active) {
      blips.push({ x: this.orangePortal.position.x, z: this.orangePortal.position.z, kind: 'orangePortal' });
    }
    for (const en of this.enemies) {
      if (!en.alive) continue;
      blips.push({
        x: en.pos.x,
        z: en.pos.z,
        kind: en.archetype === 'boss' ? 'boss' : 'enemy',
      });
    }
    return blips;
  }

  private emitHud(): void {
    const alive = this.enemies.filter((e) => e.alive).length;
    const style = computeStyleBonus(this.player);
    this.callbacks.onHudUpdate({
      phase: this.phase,
      outcome: this.outcome,
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      ammo: this.player.ammo,
      maxAmmo: this.player.maxAmmo,
      reloading: this.player.reloading,
      speed: Math.round(vecLength(this.player.velocity)),
      peakSpeed: Math.round(this.peakSpeed),
      movementMode: getMovementMode(this.player),
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      wave: this.waveIndex + 1,
      maxWaves: WAVE_DEFINITIONS.length,
      enemiesRemaining: this.tutorialActive ? alive : alive + this.waveQueue.length,
      kills: this.kills,
      styleMultiplier: style.multiplier,
      styleLabel: style.label,
      bluePortalActive: this.bluePortal.active,
      orangePortalActive: this.orangePortal.active,
      grappleInRange: this.grappleInRange,
      swinging: this.player.swinging,
      hitMarkerTimer: this.hitMarkerTimer,
      hitCrit: this.hitCrit,
      damageFlash: this.damageFlash,
      waveBanner: this.waveBanner,
      pointerLocked: this.pointerLocked,
      muted: this.sound.isMuted(),
      elapsedTime: Math.round(this.elapsedTime),
      styleFeed: [...this.styleFeed],
      tutorial: this.buildTutorialStatus(),
      boss: this.buildBossHudState(),
      playerX: this.player.position.x,
      playerZ: this.player.position.z,
      playerYaw: this.player.yaw,
      currentZoneName: getZoneNameAt(this.player.position.x, this.player.position.z),
      minimapBlips: this.buildMinimapBlips(),
      mapOpen: this.mapOpen,
    });
  }

  // ==================== Frame Scheduler ====================

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, 0.05);

    if (this.phase === 'title') {
      this.updateTitleCamera(dt);
      this.updateAmbientVisuals(dt);
    } else if (this.phase === 'playing') {
      this.updateAmbientVisuals(dt);
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.updatePlaying(dt);
      }
      this.hudSyncAccum += dt;
      if (this.hudSyncAccum >= 0.09) {
        this.hudSyncAccum = 0;
        this.syncBodyAttributes();
        this.emitHud();
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onWebGlContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onWebGlContextRestored);

    this.clearEnemies();
    this.textures.dispose();
    for (const g of this.arena.geometries) g.dispose();
    for (const m of this.arena.materials) m.dispose();
    this.playerBulletGeo.dispose();
    this.bossWaveGeo.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
