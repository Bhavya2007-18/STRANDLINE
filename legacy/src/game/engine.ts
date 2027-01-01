import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SoundEngine } from './audio';
import { BALANCE } from './core/balance';
import {
  type EnemyMeshRig,
  type PlayerBodyRig,
  type ViewModelRig,
  buildEnemyModel,
  buildPlayerHumanoid,
  buildViewModel,
} from './entityBuilder';
import { InputManager } from './input';
import { AudioDirector } from './presentation/AudioDirector';
import { BodyAnimator } from './presentation/BodyAnimator';
import { CameraRig } from './presentation/CameraRig';
import { HudBridge } from './presentation/HudBridge';
import { PortalRenderer } from './presentation/PortalRenderer';
import { VfxDirector } from './presentation/VfxDirector';
import { ViewModelAnimator } from './presentation/ViewModelAnimator';
import { CinematicGradeShader } from './shaders';
import { Simulation } from './sim/Simulation';
import type { SimEnemy } from './sim/enemies/EnemyManager';
import {
  GRAPHICS_PRESETS,
  loadSaveData,
  persistSaveData,
  sanitizeSettings,
} from './storage';
import { type ProceduralTextureSet, createProceduralTextures } from './textures';
import type {
  DeepReadonly,
  GameSettings,
  HudSnapshot,
  InputContext,
  PerfStats,
  RunSummary,
  SaveData,
} from './types';
import { VfxSystem } from './vfxSystem';
import { type ArenaSceneObjects, buildArenaScene } from './worldBuilder';

const _vecC = new THREE.Vector3();
const _colorDayHorizon = new THREE.Color(0xd7c4ae);
const _colorStormHorizon = new THREE.Color(0x210d17);
const _colorDaySun = new THREE.Color(0xffdfa8);
const _colorStormSun = new THREE.Color(0xff4c4c);
const _colorDayHemiSky = new THREE.Color(0xb8d9f8);
const _colorStormHemiSky = new THREE.Color(0x6e2038);
const _scratchColor = new THREE.Color();

function bakeGoldenHourEnvironment(
  renderer: THREE.WebGLRenderer,
  sunDirection: THREE.Vector3,
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const iblScene = new THREE.Scene();

  const iblSky = new Sky();
  iblSky.scale.setScalar(120);
  iblSky.material.uniforms['rayleigh'].value = 2.2;
  iblSky.material.uniforms['mieCoefficient'].value = 0.032;
  iblSky.material.uniforms['mieDirectionalG'].value = 0.88;
  iblSky.material.uniforms['sunPosition'].value.copy(sunDirection);
  iblScene.add(iblSky);

  const bounceGeo = new THREE.SphereGeometry(55, 16, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
  const bounceMat = new THREE.MeshBasicMaterial({ color: 0x9b8270, side: THREE.BackSide });
  iblScene.add(new THREE.Mesh(bounceGeo, bounceMat));

  const sunDiscGeo = new THREE.SphereGeometry(5, 12, 12);
  const sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
  const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
  sunDisc.position.copy(sunDirection).multiplyScalar(50);
  iblScene.add(sunDisc);

  const envRT = pmrem.fromScene(iblScene, 0.025, 0.1, 300);

  iblSky.dispose();
  bounceGeo.dispose();
  bounceMat.dispose();
  sunDiscGeo.dispose();
  sunDiscMat.dispose();
  pmrem.dispose();

  return envRT;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: DeepReadonly<HudSnapshot>) => void;
  onRunEnd: (summary: RunSummary) => void;
  onSaveUpdate?: (save: SaveData) => void;
  onCloseModal?: () => void;
}

export function checkWebGl2Support(): { supported: boolean; isSoftwareGl: boolean; reason?: string } {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) {
      return {
        supported: false,
        isSoftwareGl: true,
        reason: 'WebGL2 is unavailable in this browser or hardware configuration.',
      };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch {
    return {
      supported: false,
      isSoftwareGl: true,
      reason: 'Unable to initialize WebGL2 graphics context.',
    };
  }
}

/**
 * Slim Presentation & Simulation Orchestrator.
 * - Simulation owns ALL gameplay state & runs deterministically at 120 Hz
 * - Presentation Directors (PortalRenderer, AudioDirector, VfxDirector, CameraRig,
 *   ViewModelAnimator, BodyAnimator, HudBridge) consume read-only Simulation state & EventBus events
 */
export class StrandlineEngine {
  public readonly sim: Simulation;

  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private saveData: SaveData;
  private uiModalOpen = false;

  // Core Three.js & Post-Processing
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly fog: THREE.FogExp2;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private gradePass: ShaderPass | null = null;
  private useComposer = false;

  // Presentation Subsystems
  private readonly textures: ProceduralTextureSet;
  private readonly arena: ArenaSceneObjects;
  private readonly viewModel: ViewModelRig;
  private readonly playerBody: PlayerBodyRig;
  private readonly vfx: VfxSystem;
  private readonly sound: SoundEngine;
  private readonly input: InputManager;

  private readonly portalRenderer: PortalRenderer;
  private readonly audioDirector: AudioDirector;
  private readonly vfxDirector: VfxDirector;
  private readonly cameraRig: CameraRig;
  private readonly viewModelAnimator: ViewModelAnimator;
  private readonly bodyAnimator: BodyAnimator;
  private readonly hudBridge: HudBridge;

  // Visual entity mirrors (strictly presentation, synced from Simulation)
  private readonly enemyRigs = new Map<number, EnemyMeshRig>();
  private readonly projectileMeshes: THREE.Mesh[] = [];
  private readonly playerBulletGeo: THREE.BufferGeometry;
  private readonly bossWaveGeo: THREE.BufferGeometry;
  private readonly playerBulletMat: THREE.MeshBasicMaterial;
  private readonly enemyBulletMat: THREE.MeshBasicMaterial;
  private readonly bossWaveMat: THREE.MeshBasicMaterial;
  private readonly hitFlashMat: THREE.MeshBasicMaterial;

  // Frame loop & telemetry
  private physicsAccum = 0;
  private stormBlend = 0;
  private worldElapsed = 0;
  private frameId = 0;
  private lastTimestamp = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver;
  private unsubs: Array<() => void> = [];

  private fpsAccumTime = 0;
  private fpsAccumFrames = 0;
  private simTimeAccumMs = 0;
  private simStepsAccum = 0;
  private readonly perfStats: PerfStats = {
    fps: 60,
    frameTimeMs: 16.6,
    simStepMs: 0.2,
    drawCalls: 0,
    triangles: 0,
    activeParticles: 0,
    activeEntities: 0,
    pixelRatio: 1,
  };

  constructor(
    container: HTMLElement,
    callbacks: EngineCallbacks,
    isSoftwareGlOverride?: boolean,
    seed?: number,
    recordEvents = false,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.saveData = loadSaveData();
    this.isSoftwareGl =
      typeof isSoftwareGlOverride === 'boolean'
        ? isSoftwareGlOverride
        : checkWebGl2Support().isSoftwareGl;

    // 1. Authoritative Headless Simulation
    this.sim = new Simulation({ seed, recordEvents, strictFsm: false });
    this.sim.encounter.setBestScore(this.saveData.bestScore);
    this.sim.weapon.setReducedMotion(this.saveData.settings.reducedMotion);

    // 2. Renderer & Scene
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    // Manual renderer.info resets so EffectComposer multi-pass frames report full draw-call/triangle totals (V3)
    this.renderer.info.autoReset = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.saveData.settings.exposure;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = _colorDayHorizon.clone();
    this.fog = new THREE.FogExp2(_colorDayHorizon.getHex(), 0.00068);
    this.scene.fog = this.fog;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(this.saveData.settings.fov, width / height, 0.1, 4800);
    this.scene.add(this.camera);

    // 3. Audio, PBR Textures, World, IBL & Lighting
    this.sound = new SoundEngine();
    this.sound.applySettings(this.saveData.settings);
    this.sound.setMusicIntensity('title');

    this.textures = createProceduralTextures(this.renderer);
    this.arena = buildArenaScene(this.scene, this.textures, !this.isSoftwareGl);
    this.envRenderTarget = bakeGoldenHourEnvironment(this.renderer, this.arena.sunDirection);
    this.scene.environment = this.envRenderTarget.texture;

    this.hemiLight = new THREE.HemisphereLight(_colorDayHemiSky.getHex(), 0x6b5c4d, 0.78);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(_colorDaySun.getHex(), 1.95);
    this.sunLight.position.copy(this.arena.sunDirection).multiplyScalar(220);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    const d = 96;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.42);
    this.rimLight.position.set(-120, 65, -140);
    this.scene.add(this.rimLight);

    // 4. Rigs & Presentation Directors
    this.viewModel = buildViewModel(this.textures);
    this.camera.add(this.viewModel.root);
    this.viewModel.root.visible = false;

    this.playerBody = buildPlayerHumanoid();
    this.playerBody.root.visible = false;
    this.scene.add(this.playerBody.root);

    this.vfx = new VfxSystem(this.scene);
    this.portalRenderer = new PortalRenderer(this.scene, this.textures, this.sim.events);
    this.audioDirector = new AudioDirector(this.sound, this.sim.events);
    this.vfxDirector = new VfxDirector(this.vfx, this.sim.events);
    this.cameraRig = new CameraRig(this.camera, this.saveData.settings, this.sim.events);
    this.viewModelAnimator = new ViewModelAnimator(
      this.scene,
      this.viewModel,
      this.saveData.settings,
      this.sim.events,
    );
    this.bodyAnimator = new BodyAnimator(this.playerBody);
    this.hudBridge = new HudBridge(this.sim.events);

    // 5. Projectile Visual Pool (1:1 mirror of Simulation.projectiles.pool)
    this.playerBulletMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    this.enemyBulletMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    this.bossWaveMat = new THREE.MeshBasicMaterial({
      color: 0xff2e55,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
    });
    this.hitFlashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    this.playerBulletGeo = new THREE.CapsuleGeometry(0.09, 0.85, 4, 6);
    this.playerBulletGeo.rotateX(Math.PI / 2);
    this.bossWaveGeo = new THREE.TorusGeometry(2.7, 0.26, 8, 24, Math.PI * 0.88);

    for (let i = 0; i < BALANCE.weapon.projectilePoolSize; i++) {
      const mesh = new THREE.Mesh(this.playerBulletGeo, this.playerBulletMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.projectileMeshes.push(mesh);
    }

    // 6. Save & Run-End Event Subscriptions
    this.unsubs.push(
      this.sim.events.subscribePresentation('tutorial.stage_advanced', (ev) => {
        if (ev.nextStage === 'done' && !this.saveData.trainingCompleted) {
          this.saveData.trainingCompleted = true;
          persistSaveData(this.saveData);
          this.callbacks.onSaveUpdate?.(this.getSaveData());
        }
      }),
      this.sim.events.subscribePresentation('enemy.killed', () => {
        const curScore = Math.round(this.sim.score.score);
        if (curScore > this.saveData.bestScore) {
          this.saveData.bestScore = curScore;
          this.sim.encounter.setBestScore(curScore);
          persistSaveData(this.saveData);
          this.callbacks.onSaveUpdate?.(this.getSaveData());
        }
      }),
      this.sim.events.subscribePresentation('run.finished', (ev) => {
        this.input.clearAll();
        this.input.exitPointerLock();
        this.viewModelAnimator.hideCables();
        if (ev.summary.score > this.saveData.bestScore) {
          this.saveData.bestScore = ev.summary.score;
          this.sim.encounter.setBestScore(ev.summary.score);
        }
        if (ev.outcome === 'victory') {
          this.saveData.victories += 1;
          if (
            this.saveData.bestClearTime === null ||
            (ev.summary.elapsedTime > 0 && ev.summary.elapsedTime < this.saveData.bestClearTime)
          ) {
            this.saveData.bestClearTime = ev.summary.elapsedTime;
          }
        }
        persistSaveData(this.saveData);
        this.callbacks.onSaveUpdate?.(this.getSaveData());
        this.syncBodyAttributes();
        this.emitHud(true);
        this.callbacks.onRunEnd(ev.summary);
      }),
    );

    // 7. Context-Aware Input Manager
    this.input = new InputManager(this.renderer.domElement, this.saveData.settings, {
      getContext: () => this.getInputContext(),
      onToggleMap: () => this.toggleMapOverlay(),
      onToggleMute: () => {
        this.toggleMute();
      },
      onPauseOrResume: () => {
        const phase = this.sim.encounter.getGamePhase();
        if (phase === 'playing') this.pauseGame();
        else if (phase === 'paused') this.resumeGame();
      },
      onCloseModal: () => this.callbacks.onCloseModal?.(),
      onSkipTutorialOrCinematic: () => {
        if (this.sim.encounter.isCinematicState()) {
          this.skipCinematic();
        } else if (this.sim.tutorial.active) {
          this.skipTutorial();
        }
      },
      onLookDelta: (yawDelta, pitchDelta) => {
        this.viewModelAnimator.addLookSway(yawDelta, pitchDelta);
      },
      onPointerLockChange: () => {
        this.hudBridge.markDirty();
        this.emitHud(true);
      },
      onTabHidden: () => {
        if (this.sim.encounter.getGamePhase() === 'playing') {
          this.pauseGame();
        }
      },
      onUserGesture: () => this.sound.unlock(),
      isSoftwareGl: () => this.isSoftwareGl,
    });

    this.applySettings(this.saveData.settings, false);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.syncEnemyRigs(0, 1);
    this.arena.syncTraffic(this.sim.traversal.vehicles);

    this.renderer.domElement.addEventListener('webglcontextlost', this.onWebGlContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onWebGlContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.syncBodyAttributes();
    this.emitHud(true);
    this.callbacks.onSaveUpdate?.(this.getSaveData());

    this.lastTimestamp = performance.now();
    this.scheduleNextTick();
  }

  public getInputContext(): InputContext {
    if (this.uiModalOpen) return 'Menu';
    const phase = this.sim.encounter.getGamePhase();
    if (phase === 'title' || phase === 'gameover') return 'Menu';
    if (phase === 'paused') return 'Paused';
    if (this.sim.encounter.isCinematicState()) return 'Cinematic';
    if (this.sim.encounter.mapOpen) return 'Map';
    return 'Gameplay';
  }

  /** Modal contract (fixes D32): while a React modal is open, gameplay inputs & resume are blocked. */
  public setUiModalOpen(open: boolean): void {
    this.uiModalOpen = open;
    if (open) {
      this.input.clearAll();
      this.input.exitPointerLock();
    }
  }

  // ==================== Settings & Graphics Pipeline ====================

  public getSaveData(): SaveData {
    return {
      ...this.saveData,
      settings: { ...this.saveData.settings },
    };
  }

  public applySettings(partial: Partial<GameSettings>, save = true): SaveData {
    const next = sanitizeSettings({ ...this.saveData.settings, ...partial });
    this.saveData.settings = next;
    this.input.updateSettings(next);
    this.sound.applySettings(next);
    this.cameraRig.updateSettings(next);
    this.viewModelAnimator.updateSettings(next);
    this.sim.weapon.setReducedMotion(next.reducedMotion);

    const profile = GRAPHICS_PRESETS[next.graphicsPreset];
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const dpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio) * next.resolutionScale;

    this.renderer.setPixelRatio(Math.max(0.5, dpr));
    this.renderer.setSize(width, height, false);
    this.renderer.toneMappingExposure = next.exposure;
    this.perfStats.pixelRatio = Number(Math.max(0.5, dpr).toFixed(2));

    const shadowsOn = !this.isSoftwareGl && profile.shadows;
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sunLight.castShadow = shadowsOn;
    if (shadowsOn && this.sunLight.shadow.mapSize.x !== profile.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.arena.setShadowsEnabled(shadowsOn);
    this.arena.lightShaftsGroup.visible = profile.lightShaftsVisible;
    this.arena.setFoliageDensity(profile.foliageDensity);
    this.vfx.configure(profile.particleBudget, profile.ambientDustVisible);

    const livePortals = !this.isSoftwareGl && profile.portalRenderViews && next.portalRenderViews;
    this.portalRenderer.configureRenderViews(livePortals, profile.portalTexSize);

    const effectiveBloom = profile.bloomStrength * next.bloomIntensity;
    this.configurePostProcessing(!this.isSoftwareGl && profile.bloom, effectiveBloom, width, height);

    if (save) {
      persistSaveData(this.saveData);
    }
    const copy = this.getSaveData();
    this.callbacks.onSaveUpdate?.(copy);
    this.emitHud(true);
    return copy;
  }

  private configurePostProcessing(
    enableBloom: boolean,
    bloomStrength: number,
    width: number,
    height: number,
  ): void {
    this.useComposer = enableBloom;
    if (!enableBloom) return;

    if (!this.composer) {
      const composerRT = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      this.composer = new EffectComposer(this.renderer, composerRT);
      this.renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(this.renderPass);
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        bloomStrength,
        0.5,
        1.18,
      );
      this.composer.addPass(this.bloomPass);
      this.outputPass = new OutputPass();
      this.composer.addPass(this.outputPass);
      this.gradePass = new ShaderPass(CinematicGradeShader);
      this.composer.addPass(this.gradePass);
    }

    if (this.bloomPass) this.bloomPass.strength = bloomStrength;
    if (this.gradePass) {
      const pr = this.renderer.getPixelRatio();
      this.gradePass.uniforms.uResolution.value.set(width * pr, height * pr);
      this.gradePass.uniforms.uReducedMotion.value = this.saveData.settings.reducedMotion ? 1.0 : 0.0;
    }
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
  }

  // ==================== Public Command API ====================

  public startNewGame(requestLock = false, withTutorial = true): void {
    this.sound.unlock();
    this.input.clearAll();
    this.vfx.clearTransient();
    this.cameraRig.reset();
    this.viewModelAnimator.reset();
    this.hudBridge.reset();
    this.clearEnemyRigs();
    this.physicsAccum = 0;
    this.stormBlend = 0;

    this.sim.applyCommand({ type: withTutorial ? 'start_training' : 'start_direct' });
    this.sim.events.drainPresentation();

    this.viewModel.root.visible = !this.sim.encounter.isCinematicState();
    this.playerBody.root.visible = !this.sim.encounter.isCinematicState();

    this.saveData.totalRuns += 1;
    persistSaveData(this.saveData);
    this.callbacks.onSaveUpdate?.(this.getSaveData());

    this.syncBodyAttributes();
    this.emitHud(true);

    if (requestLock && !this.isSoftwareGl && !this.uiModalOpen) {
      this.input.requestPointerLock();
    }
  }

  public skipTutorial(): void {
    this.sim.applyCommand({ type: 'skip_tutorial' });
    this.sim.events.drainPresentation();
    this.syncBodyAttributes();
    this.emitHud(true);
  }

  public skipCinematic(): void {
    this.sim.applyCommand({ type: 'skip_cinematic' });
    this.sim.events.drainPresentation();
    this.viewModel.root.visible = true;
    this.playerBody.root.visible = true;
    this.syncBodyAttributes();
    this.emitHud(true);
  }

  public toggleMapOverlay(): void {
    this.sim.applyCommand({ type: 'toggle_map' });
    this.physicsAccum = 0;
    if (this.sim.encounter.mapOpen) {
      this.input.exitPointerLock();
    }
    this.hudBridge.markDirty();
    this.emitHud(true);
  }

  public pauseGame(): void {
    this.sim.applyCommand({ type: 'pause' });
    if (this.sim.encounter.getGamePhase() !== 'paused') return;
    this.sim.events.drainPresentation();
    this.physicsAccum = 0;
    this.viewModelAnimator.hideCables();
    this.input.clearAll();
    this.input.exitPointerLock();
    this.sound.setMusicIntensity('silent');
    this.syncBodyAttributes();
    this.emitHud(true);
  }

  public resumeGame(): void {
    if (this.uiModalOpen) return; // Refuse resume while React modal is open (fixes D32)
    if (this.sim.encounter.getGamePhase() !== 'paused') return;
    this.sound.unlock();
    this.input.clearAll();
    this.physicsAccum = 0; // Zero accumulator so focus return never causes catch-up burst
    this.lastTimestamp = performance.now();
    this.sim.applyCommand({ type: 'resume' });
    this.syncMusicToState();
    this.syncBodyAttributes();
    this.emitHud(true);
    if (!this.isSoftwareGl) {
      this.input.requestPointerLock();
    }
  }

  public returnToTitle(): void {
    this.input.clearAll();
    this.input.exitPointerLock();
    this.vfx.clearTransient();
    this.cameraRig.reset();
    this.viewModelAnimator.reset();
    this.hudBridge.reset();
    this.clearEnemyRigs();
    this.physicsAccum = 0;
    this.stormBlend = 0;

    this.sim.applyCommand({ type: 'return_title' });
    this.sim.events.drainPresentation();
    this.viewModel.root.visible = false;
    this.playerBody.root.visible = false;
    this.sound.setMusicIntensity('title');

    this.syncEnemyRigs(0, 1);
    this.syncBodyAttributes();
    this.emitHud(true);
  }

  public toggleMute(): boolean {
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    this.hudBridge.markDirty();
    this.emitHud(true);
    return next;
  }

  private syncMusicToState(): void {
    const s = this.sim.encounter.state;
    if (s === 'Title' || s === 'Training') this.sound.setMusicIntensity('title');
    else if (s === 'WaveIntro' || s === 'Combat' || s === 'WaveClear') this.sound.setMusicIntensity('combat');
    else if (s === 'BossIntro' || s === 'BossPhaseOne') this.sound.setMusicIntensity('boss1');
    else if (s === 'BossTransition' || s === 'BossPhaseTwo') this.sound.setMusicIntensity('boss2');
    else this.sound.setMusicIntensity('silent');
  }

  // ==================== Presentation Synchronization ====================

  private restoreEnemyBaseMaterials(rig: EnemyMeshRig): void {
    for (const m of rig.hitMeshes) {
      const orig = rig.baseMaterials.get(m);
      if (orig) m.material = orig;
    }
  }

  private clearEnemyRigs(): void {
    for (const rig of this.enemyRigs.values()) {
      this.restoreEnemyBaseMaterials(rig);
      this.scene.remove(rig.group);
      rig.dispose();
    }
    this.enemyRigs.clear();
  }

  private syncEnemyRigs(dt: number, alpha: number): void {
    const activeIds = new Set<number>();
    const shadowsOn =
      !this.isSoftwareGl && GRAPHICS_PRESETS[this.saveData.settings.graphicsPreset].shadows;
    const p = this.sim.player;
    const playerTorsoY = p.position.y + 1.15;

    for (let i = 0; i < this.sim.enemies.enemies.length; i++) {
      const en = this.sim.enemies.enemies[i];
      activeIds.add(en.id);

      let rig = this.enemyRigs.get(en.id);
      if (!rig) {
        rig = buildEnemyModel(en.archetype, this.textures, shadowsOn);
        this.scene.add(rig.group);
        this.enemyRigs.set(en.id, rig);
      }

      const ix = THREE.MathUtils.lerp(en.prevPos.x, en.pos.x, alpha);
      const iy = THREE.MathUtils.lerp(en.prevPos.y, en.pos.y, alpha);
      const iz = THREE.MathUtils.lerp(en.prevPos.z, en.pos.z, alpha);
      rig.group.position.set(ix, iy, iz);
      rig.group.rotation.y = en.yaw;

      // Hit-flash swap (protects shared hitFlashMat)
      if (en.hitFlashTimer > 0) {
        for (const m of rig.hitMeshes) m.material = this.hitFlashMat;
      } else {
        this.restoreEnemyBaseMaterials(rig);
      }

      if (!en.alive && en.dying) {
        rig.group.rotation.x += dt * 5;
        rig.group.rotation.z += dt * 4;
        const maxDur =
          en.archetype === 'boss'
            ? BALANCE.ai.dyingDurationBoss
            : BALANCE.ai.dyingDurationStandard;
        rig.group.scale.setScalar(Math.max(0.01, en.dyingTimer / maxDur));
        if (rig.telegraphBeam) rig.telegraphBeam.visible = false;
        if (rig.bossSkyBeam) rig.bossSkyBeam.visible = false;
        continue;
      }

      rig.group.rotation.x = 0;
      rig.group.rotation.z = 0;
      rig.group.scale.setScalar(1);

      // Telegraph core pulse
      if (en.state === 'telegraph') {
        const pulse =
          (en.archetype === 'viper' ? 1.45 : en.archetype === 'boss' ? 1.38 : 1.2) +
          Math.sin(en.stateTimer * 28) * 0.25;
        rig.coreMesh.scale.setScalar(pulse);
      } else if (en.state === 'recover') {
        rig.coreMesh.scale.setScalar(0.85);
      } else {
        rig.coreMesh.scale.setScalar(1);
      }

      // Aegis shield opacity
      if (en.archetype === 'aegis' && rig.shieldMesh) {
        const shieldMat = rig.baseMaterials.get(rig.shieldMesh) as
          | THREE.MeshStandardMaterial
          | undefined;
        if (shieldMat) {
          shieldMat.opacity = en.state === 'recover' ? 0.14 : 0.52;
        }
      }

      // Sniper laser beam telegraph
      if (en.archetype === 'sniper' && rig.telegraphBeam) {
        const snap = this.sim.perception.getSnapshot(en.id);
        rig.telegraphBeam.visible = en.state === 'telegraph' && snap.hasLos;
        if (rig.telegraphBeam.visible) {
          const dist = Math.min(snap.dist, 85);
          const posAttr = rig.telegraphBeam.geometry.attributes.position as THREE.BufferAttribute;
          posAttr.setXYZ(
            1,
            0,
            2.68 + ((playerTorsoY - (en.pos.y + 2.68)) / Math.max(1, snap.dist)) * dist,
            dist,
          );
          posAttr.needsUpdate = true;
        }
      }

      // Boss articulated visuals
      if (en.archetype === 'boss') {
        this.animateBossRig(en, rig, dt);
      }
    }

    // Dispose removed enemy rigs cleanly
    for (const [id, rig] of this.enemyRigs) {
      if (!activeIds.has(id)) {
        this.restoreEnemyBaseMaterials(rig);
        this.scene.remove(rig.group);
        rig.dispose();
        this.enemyRigs.delete(id);
      }
    }
  }

  private animateBossRig(boss: SimEnemy, rig: EnemyMeshRig, dt: number): void {
    const wings = rig.bossWings ?? [];
    const wingSpread =
      boss.state === 'recover'
        ? -0.1
        : boss.state === 'telegraph' || boss.bossPhase2
          ? 0.62
          : 0.24;
    for (let i = 0; i < wings.length; i++) {
      const side = i < 3 ? -1 : 1;
      const idx = i % 3;
      const targetZ =
        side *
        (0.42 +
          idx * 0.36 +
          wingSpread +
          Math.sin(boss.bossAnimTime * (boss.bossPhase2 ? 6 : 3.8) + idx) * 0.09);
      wings[i].rotation.z += (targetZ - wings[i].rotation.z) * (1 - Math.exp(-8 * dt));
    }

    if (rig.bossCoreMat) {
      rig.bossCoreMat.emissiveIntensity = boss.bossPhase2
        ? 3.2 + Math.sin(boss.bossAnimTime * 10) * 0.6
        : 2.2;
    }

    if (boss.bossPhase2 && Math.random() < dt * 1.6) {
      const a1 = Math.random() * Math.PI * 2;
      const a2 = a1 + 1.8;
      this.vfx.spawnLightningArc(
        {
          x: boss.pos.x + Math.cos(a1) * 2.2,
          y: boss.pos.y + 1.2 + Math.random() * 3.0,
          z: boss.pos.z + Math.sin(a1) * 2.2,
        },
        {
          x: boss.pos.x + Math.cos(a2) * 2.8,
          y: boss.pos.y + 0.5 + Math.random() * 3.5,
          z: boss.pos.z + Math.sin(a2) * 2.8,
        },
        0xff2e55,
        1.1,
      );
    }

    if (rig.bossAuraRing) {
      if (boss.bossAuraTimer > 0) {
        const s = 1 + (1 - boss.bossAuraTimer) * 4.8;
        rig.bossAuraRing.scale.setScalar(s);
        rig.bossAuraRing.lookAt(this.camera.position);
        (rig.bossAuraRing.material as THREE.MeshBasicMaterial).opacity = boss.bossAuraTimer * 0.88;
      } else {
        (rig.bossAuraRing.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    }

    if (rig.bossSkyBeam) {
      if (boss.bossSkyBeamTimer > 0) {
        rig.bossSkyBeam.visible = true;
        if (boss.bossAttackKind === 'skybeam' && (boss.state === 'attack' || boss.state === 'recover')) {
          const dx = boss.bossTargetPos.x - boss.pos.x;
          const dz = boss.bossTargetPos.z - boss.pos.z;
          const cosY = Math.cos(-boss.yaw);
          const sinY = Math.sin(-boss.yaw);
          rig.bossSkyBeam.position.set(
            dx * cosY + dz * sinY,
            boss.bossTargetPos.y - boss.pos.y + 47.5,
            -dx * sinY + dz * cosY,
          );
        } else {
          rig.bossSkyBeam.position.set(0, 70, 0);
        }
        if (rig.bossSkyBeamMat) {
          rig.bossSkyBeamMat.uniforms.uTime.value = boss.bossAnimTime;
          rig.bossSkyBeamMat.uniforms.uOpacity.value = Math.min(1.0, boss.bossSkyBeamTimer * 1.45);
        }
        const pulse = 1.0 + Math.sin(boss.bossAnimTime * 28) * 0.22;
        rig.bossSkyBeam.scale.set(pulse, 1, pulse);
      } else {
        rig.bossSkyBeam.visible = false;
        if (rig.bossSkyBeamMat) rig.bossSkyBeamMat.uniforms.uOpacity.value = 0;
      }
    }

    const damp = 1 - Math.exp(-12 * dt);
    if (rig.bossSwordArm) {
      const targetRotX =
        boss.state === 'telegraph' && boss.bossAttackKind === 'slash'
          ? -2.4
          : boss.state === 'attack'
            ? 1.15
            : -0.15;
      rig.bossSwordArm.rotation.x += (targetRotX - rig.bossSwordArm.rotation.x) * damp;
    }
    if (rig.bossTorso) {
      const targetY =
        boss.state === 'telegraph' && boss.bossAttackKind === 'flashstep'
          ? -0.85
          : boss.state === 'recover'
            ? -0.45
            : Math.sin(boss.bossAnimTime * 3) * 0.3;
      rig.bossTorso.position.y += (targetY - rig.bossTorso.position.y) * damp;
    }
    if (rig.bossSlashArc) {
      rig.bossSlashArc.visible = boss.state === 'attack' && boss.bossAttackKind === 'slash';
      if (rig.bossSlashArc.visible) rig.bossSlashArc.position.set(0, 2.5, 2.5);
    }
  }

  private syncProjectileMeshes(alpha: number): void {
    const pool = this.sim.projectiles.pool;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      const mesh = this.projectileMeshes[i];
      if (!p.active) {
        mesh.visible = false;
        continue;
      }
      const x = THREE.MathUtils.lerp(p.prevPos.x, p.pos.x, alpha);
      const y = THREE.MathUtils.lerp(p.prevPos.y, p.pos.y, alpha);
      const z = THREE.MathUtils.lerp(p.prevPos.z, p.pos.z, alpha);

      const targetGeo = p.isBossWave ? this.bossWaveGeo : this.playerBulletGeo;
      const targetMat = p.isBossWave
        ? this.bossWaveMat
        : p.fromPlayer
          ? this.playerBulletMat
          : this.enemyBulletMat;
      if (mesh.geometry !== targetGeo) mesh.geometry = targetGeo;
      if (mesh.material !== targetMat) mesh.material = targetMat;

      mesh.position.set(x, y, z);
      _vecC.set(x + p.vel.x, y + p.vel.y, z + p.vel.z);
      mesh.lookAt(_vecC);
      if (p.isBossWave) {
        mesh.rotateZ(p.rollAngle);
        const age = BALANCE.weapon.bossWaveLifetime - p.life;
        mesh.scale.setScalar(1 + age * 0.48);
      } else {
        mesh.scale.setScalar(1);
      }
      mesh.visible = true;
    }
  }

  private updateAmbientAndLighting(dt: number): void {
    this.worldElapsed += dt;
    const boss = this.sim.enemies.getBoss();
    const bossOverdrive = Boolean(boss?.alive && boss.bossPhase2);

    const targetStorm = bossOverdrive ? 1 : 0;
    this.stormBlend += (targetStorm - this.stormBlend) * (1 - Math.exp(-1.6 * dt));

    _scratchColor.copy(_colorDayHorizon).lerp(_colorStormHorizon, this.stormBlend);
    this.fog.color.copy(_scratchColor);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(_scratchColor);
    }
    this.sunLight.color.copy(_colorDaySun).lerp(_colorStormSun, this.stormBlend);
    this.hemiLight.color.copy(_colorDayHemiSky).lerp(_colorStormHemiSky, this.stormBlend);

    const sunOffX = this.arena.sunDirection.x * 220;
    const sunOffY = Math.max(85, this.arena.sunDirection.y * 220);
    const sunOffZ = this.arena.sunDirection.z * 220;
    if (this.sim.encounter.getGamePhase() === 'playing') {
      const snapX = Math.round(this.sim.player.position.x * 0.5) * 2;
      const snapY = Math.round(this.sim.player.position.y * 0.5) * 2;
      const snapZ = Math.round(this.sim.player.position.z * 0.5) * 2;
      this.sunLight.target.position.set(snapX, snapY, snapZ);
      this.sunLight.position.set(snapX + sunOffX, snapY + sunOffY, snapZ + sunOffZ);
    } else {
      this.sunLight.target.position.set(0, 28, 0);
      this.sunLight.position.set(sunOffX, 28 + sunOffY, sunOffZ);
    }

    if (this.gradePass) {
      this.gradePass.uniforms.uStormBlend.value = this.stormBlend;
      this.gradePass.uniforms.uTime.value = this.worldElapsed;
    }

    this.arena.syncTraffic(this.sim.traversal.vehicles);
    this.arena.update(dt, this.worldElapsed, bossOverdrive, this.stormBlend);
    this.vfx.update(dt, this.worldElapsed, this.camera.position, bossOverdrive);
  }

  private syncBodyAttributes(): void {
    const p = this.sim.player;
    const enc = this.sim.encounter;
    document.body.dataset.state = enc.getGamePhase();
    document.body.dataset.encounter = enc.state;
    document.body.dataset.wave = String(enc.waveIndex + 1);
    document.body.dataset.tutorial = this.sim.tutorial.active
      ? this.sim.tutorial.currentStageId()
      : 'off';
    document.body.dataset.kills = String(this.sim.score.kills);
    document.body.dataset.hp = String(Math.round(p.hp));
    document.body.dataset.ammo = String(p.ammo);
    document.body.dataset.speed = String(Math.round(Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z)));
    document.body.dataset.grounded = p.grounded ? '1' : '0';
    document.body.dataset.swinging = p.swinging ? '1' : '0';
    document.body.dataset.portals = `${this.sim.portals.blue.active ? 'B' : '-'}${this.sim.portals.orange.active ? 'O' : '-'}`;
  }

  private emitHud(force = false): void {
    this.hudBridge.buildAndEmitIfChanged(
      this.sim,
      {
        bestScore: this.saveData.bestScore,
        pointerLocked: this.input.isPointerLocked(),
        gamepadConnected: this.input.isGamepadConnected(),
        muted: this.sound.isMuted(),
        perf: this.perfStats,
      },
      this.callbacks.onHudUpdate,
      force,
    );
  }

  // ==================== Resize, WebGL Context & Main Loop ====================

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.composer) this.composer.setSize(width, height);
    if (this.gradePass) {
      const pr = this.renderer.getPixelRatio();
      this.gradePass.uniforms.uResolution.value.set(width * pr, height * pr);
    }
  }

  private onWebGlContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.physicsAccum = 0;
    if (this.sim.encounter.getGamePhase() === 'playing') {
      this.pauseGame();
    }
  };

  private onWebGlContextRestored = (): void => {
    this.portalRenderer.recreateRenderTargets();
    this.physicsAccum = 0;
    this.lastTimestamp = performance.now();
    // Stay paused if a run was active (fixes D33)
    this.scheduleNextTick();
  };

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
    const frameStart = performance.now();
    const rawDt = Math.max(0.001, (frameStart - this.lastTimestamp) / 1000);
    this.lastTimestamp = frameStart;
    const dt = Math.min(rawDt, BALANCE.sim.maxFrameDt);

    const phase = this.sim.encounter.getGamePhase();

    if (phase === 'title') {
      this.cameraRig.updateTitleOrbit(dt);
      // Gentle ambient drone orbit on title screen
      for (const en of this.sim.enemies.enemies) {
        en.prevPos.x = en.pos.x;
        en.prevPos.y = en.pos.y;
        en.prevPos.z = en.pos.z;
        en.orbitAngle += dt * 0.72;
        en.pos.x = Math.cos(en.orbitAngle) * 15;
        en.pos.z = Math.sin(en.orbitAngle) * 15 - 2;
        en.pos.y = 13 + Math.sin(en.orbitAngle * 2) * 1.6;
        en.yaw = -en.orbitAngle;
      }
      this.syncEnemyRigs(dt, 1);
      this.portalRenderer.update(this.sim.portals, dt);
      this.updateAmbientAndLighting(dt);
    } else if (phase === 'paused' || phase === 'gameover') {
      this.physicsAccum = 0;
      this.input.pollMenuButtons();
    } else if (phase === 'playing') {
      const ctx = this.getInputContext();
      if (ctx !== 'Gameplay') {
        this.input.pollMenuButtons();
      }

      if (!this.sim.encounter.mapOpen) {
        // Fixed 120 Hz simulation accumulator (capped at 4 substeps)
        const fixedDt = BALANCE.sim.fixedDt;
        this.physicsAccum = Math.min(this.physicsAccum + dt, fixedDt * BALANCE.sim.maxSubsteps);
        while (this.physicsAccum >= fixedDt) {
          const stepStart = performance.now();
          const intent = this.input.pollIntent(fixedDt);
          this.sim.step(intent);
          this.simTimeAccumMs += performance.now() - stepStart;
          this.simStepsAccum += 1;
          this.physicsAccum -= fixedDt;
        }
      } else {
        this.physicsAccum = 0;
      }

      const alpha = this.physicsAccum / BALANCE.sim.fixedDt;

      // 1. Drain Presentation EventBus once per render frame
      this.sim.events.drainPresentation();

      // If run.finished transitioned out of 'playing' this frame, skip FPV/cable updates
      if (this.sim.encounter.getGamePhase() === 'playing') {
        // 2. Camera, Body, Viewmodel, Enemies, Projectiles, Portals, Environment
        const isCin = this.sim.encounter.isCinematicState();
        this.viewModel.root.visible = !isCin;
        this.playerBody.root.visible = !isCin;

        if (isCin) {
          const boss = this.sim.enemies.getBoss();
          this.cameraRig.updateCinematic(this.sim.encounter.cinematic, boss ? boss.pos : null);
        } else {
          const interp = this.cameraRig.updateFirstPerson(this.sim.player, alpha, dt);
          this.bodyAnimator.update(this.sim.player, interp.x, interp.y, interp.z, dt);
          const hints = this.viewModelAnimator.update(
            this.sim.player,
            this.sim.portals,
            this.camera,
            this.cameraRig.landDipOffset,
            dt,
          );
          this.sim.weapon.setMuzzleHint(hints.muzzleWorld);
          this.sim.setPortalEmitterHint(hints.portalEmitterWorld);
        }

        this.syncEnemyRigs(dt, alpha);
        this.syncProjectileMeshes(alpha);
        this.portalRenderer.update(this.sim.portals, dt);
        this.updateAmbientAndLighting(dt);

        // 3. Diff-gated HUD update
        this.hudBridge.tickVisualTimers(dt, this.sim);
        if (this.hudBridge.shouldEmit(false)) {
          this.syncBodyAttributes();
          this.emitHud(false);
        }
      }
    }

    // Reset WebGL render stats once per frame before all passes (portals + shadows + scene + composer) (V3)
    this.renderer.info.reset();

    // Portal render-target pass (when enabled) + Main render pass
    if (phase === 'playing' || phase === 'title') {
      this.portalRenderer.renderPortalViews(
        this.renderer,
        this.camera,
        this.viewModel.root,
        this.sim.portals,
      );
    }

    if (this.useComposer && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    const frameDrawCalls = this.renderer.info.render.calls;
    const frameTriangles = this.renderer.info.render.triangles;

    // Rolling Performance Telemetry
    const cpuMs = performance.now() - frameStart;
    this.fpsAccumTime += rawDt;
    this.fpsAccumFrames += 1;
    if (this.fpsAccumTime >= 0.45) {
      this.perfStats.fps = Math.round(this.fpsAccumFrames / this.fpsAccumTime);
      this.perfStats.frameTimeMs = Number(cpuMs.toFixed(1));
      this.perfStats.simStepMs =
        this.simStepsAccum > 0
          ? Number((this.simTimeAccumMs / this.simStepsAccum).toFixed(2))
          : 0;
      this.perfStats.drawCalls = frameDrawCalls;
      this.perfStats.triangles = frameTriangles;
      this.perfStats.activeParticles = this.vfx.getActiveParticleCount();
      this.perfStats.activeEntities = this.sim.enemies.enemies.length;
      this.fpsAccumTime = 0;
      this.fpsAccumFrames = 0;
      this.simTimeAccumMs = 0;
      this.simStepsAccum = 0;
    }

    this.scheduleNextTick();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.input.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onWebGlContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onWebGlContextRestored);

    for (const u of this.unsubs) u();
    this.unsubs.length = 0;

    this.clearEnemyRigs();
    this.hudBridge.dispose();
    this.viewModelAnimator.dispose();
    this.cameraRig.dispose();
    this.vfxDirector.dispose();
    this.audioDirector.dispose();
    this.portalRenderer.dispose();
    this.vfx.dispose();
    this.arena.dispose();
    this.viewModel.dispose();
    this.playerBody.dispose();
    this.textures.dispose();
    this.envRenderTarget.dispose();

    for (const mesh of this.projectileMeshes) this.scene.remove(mesh);
    this.playerBulletGeo.dispose();
    this.bossWaveGeo.dispose();
    this.playerBulletMat.dispose();
    this.enemyBulletMat.dispose();
    this.bossWaveMat.dispose();
    this.hitFlashMat.dispose();

    this.renderPass?.dispose();
    this.bloomPass?.dispose();
    this.outputPass?.dispose();
    this.gradePass?.dispose();
    this.composer?.dispose();
    this.sound.dispose();
    this.sim.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
