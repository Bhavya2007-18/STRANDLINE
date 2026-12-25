import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { MapOverlay } from './components/MapOverlay';
import { StatusModal } from './components/StatusModal';
import { TitleScreen } from './components/TitleScreen';
import { StrandlineEngine } from './game/engine';
import type { HudSnapshot, RunSummary } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  outcome: null,
  hp: 100,
  maxHp: 100,
  ammo: 24,
  maxAmmo: 24,
  reloading: false,
  speed: 0,
  peakSpeed: 0,
  movementMode: 'GROUND',
  score: 0,
  bestScore: 0,
  wave: 1,
  maxWaves: 4,
  enemiesRemaining: 0,
  kills: 0,
  styleMultiplier: 1,
  styleLabel: '',
  bluePortalActive: true,
  orangePortalActive: true,
  grappleInRange: false,
  swinging: false,
  hitMarkerTimer: 0,
  hitCrit: false,
  damageFlash: 0,
  waveBanner: '',
  pointerLocked: false,
  muted: false,
  elapsedTime: 0,
  styleFeed: [],
  tutorial: {
    active: false,
    stageIndex: 0,
    totalStages: 7,
    stageId: 'done',
    title: '',
    instruction: '',
    hintKeys: '',
    progressText: '',
  },
  boss: {
    active: false,
    name: 'KAZE-ZERO',
    subtitle: 'CRIMSON SERAPH',
    hp: 0,
    maxHp: 720,
    phase2: false,
    attackCallout: '',
  },
  playerX: 0,
  playerZ: 36,
  playerYaw: 0,
  currentZoneName: 'SOUTH LAUNCH DECK',
  minimapBlips: [],
  mapOpen: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StrandlineEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);

  const handleStartTutorial = useCallback(() => {
    setRunSummary(null);
    engineRef.current?.startNewGame(true, true);
  }, []);

  const handleStartDirect = useCallback(() => {
    setRunSummary(null);
    engineRef.current?.startNewGame(true, false);
  }, []);

  const handleSkipTutorial = useCallback(() => {
    engineRef.current?.skipTutorial();
  }, []);

  const handleToggleMap = useCallback(() => {
    engineRef.current?.toggleMapOverlay();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handleTitle = useCallback(() => {
    setRunSummary(null);
    engineRef.current?.returnToTitle();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  // Mount WebGLRenderer & 3D scene exactly once (never torn down by React HUD updates)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new StrandlineEngine(container, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onRunEnd: (summary) => {
        setRunSummary(summary);
      },
    });
    engineRef.current = engine;

    // Support ?autostart=1 (direct Wave 1 combat) and ?tutorial=1 (direct 7-stage training)
    const params = new URLSearchParams(window.location.search);
    if (params.get('tutorial') === '1') {
      engine.startNewGame(false, true);
    } else if (params.get('autostart') === '1') {
      engine.startNewGame(false, false);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Bind Enter / Space on Title screen to trigger the guided Start handshake
  useEffect(() => {
    if (hud.phase !== 'title') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleStartTutorial();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase, handleStartTutorial]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#101820]">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={mountRef}
        data-testid="game-viewport"
        className="fixed inset-0 h-full w-full"
      />

      {hud.phase === 'title' && (
        <TitleScreen
          bestScore={hud.bestScore}
          muted={hud.muted}
          onStartTutorial={handleStartTutorial}
          onStartDirect={handleStartDirect}
          onToggleMute={handleToggleMute}
        />
      )}

      {hud.phase === 'playing' && (
        <GameHud
          hud={hud}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
          onToggleMap={handleToggleMap}
          onSkipTutorial={handleSkipTutorial}
        />
      )}

      {hud.phase === 'playing' && hud.mapOpen && (
        <MapOverlay hud={hud} onClose={handleToggleMap} />
      )}

      {(hud.phase === 'paused' || hud.phase === 'gameover') && (
        <StatusModal
          phase={hud.phase}
          summary={runSummary}
          score={hud.score}
          wave={hud.wave}
          maxWaves={hud.maxWaves}
          onResume={handleResume}
          onRestart={handleStartDirect}
          onTitle={handleTitle}
        />
      )}
    </div>
  );
}
