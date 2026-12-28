import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlsModal } from './components/ControlsModal';
import { GameHud } from './components/GameHud';
import { MapOverlay } from './components/MapOverlay';
import { SettingsModal } from './components/SettingsModal';
import { StatusModal } from './components/StatusModal';
import { TitleScreen } from './components/TitleScreen';
import { GameApplication } from './game/platform/GameApplication';
import { INITIAL_HUD_SNAPSHOT } from './game/presentation/HudBridge';
import { DEFAULT_SAVE_DATA, loadSaveData } from './game/storage';
import type { DeepReadonly, GameSettings, HudSnapshot, RunSummary, SaveData } from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<GameApplication | null>(null);

  const [hud, setHud] = useState<DeepReadonly<HudSnapshot>>(INITIAL_HUD_SNAPSHOT);
  const [saveData, setSaveData] = useState<SaveData>(() =>
    typeof window !== 'undefined' ? loadSaveData() : DEFAULT_SAVE_DATA,
  );
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [controlsModalTab, setControlsModalTab] = useState<'controls' | 'credits' | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const closeAllModals = useCallback(() => {
    setSettingsOpen(false);
    setControlsModalTab(null);
  }, []);

  const handleStartTutorial = useCallback(() => {
    setRunSummary(null);
    closeAllModals();
    appRef.current?.startNewGame(true, true);
  }, [closeAllModals]);

  const handleStartDirect = useCallback(() => {
    setRunSummary(null);
    closeAllModals();
    appRef.current?.startNewGame(true, false);
  }, [closeAllModals]);

  const handleSkipTutorial = useCallback(() => {
    appRef.current?.skipTutorial();
  }, []);

  const handleSkipCinematic = useCallback(() => {
    appRef.current?.skipCinematic();
  }, []);

  const handleToggleMap = useCallback(() => {
    appRef.current?.toggleMapOverlay();
  }, []);

  const handlePause = useCallback(() => {
    appRef.current?.pauseGame();
  }, []);

  const handleResume = useCallback(() => {
    closeAllModals();
    appRef.current?.setUiModalOpen(false);
    appRef.current?.resumeGame();
  }, [closeAllModals]);

  const handleTitle = useCallback(() => {
    setRunSummary(null);
    closeAllModals();
    appRef.current?.returnToTitle();
  }, [closeAllModals]);

  const handleToggleMute = useCallback(() => {
    appRef.current?.toggleMute();
  }, []);

  const handleSettingsChange = useCallback((partial: Partial<GameSettings>) => {
    const updated = appRef.current?.applySettings(partial, true);
    if (updated) setSaveData(updated);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    GameApplication.toggleFullscreen();
  }, []);

  // Synchronize React modal visibility with engine InputContext contract (fixes D32)
  useEffect(() => {
    appRef.current?.setUiModalOpen(settingsOpen || controlsModalTab !== null);
  }, [settingsOpen, controlsModalTab]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (hud.phase === 'playing') {
      closeAllModals();
    }
  }, [hud.phase, closeAllModals]);

  // Mount GameApplication exactly once (never torn down by React HUD updates)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const { app, error } = GameApplication.mount(container, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onRunEnd: (summary) => setRunSummary(summary),
      onSaveUpdate: (save) => setSaveData(save),
      onCloseModal: () => {
        setSettingsOpen(false);
        setControlsModalTab(null);
      },
    });

    if (error || !app) {
      setWebglError(error ?? 'WebGL2 is required to run STRANDLINE.');
      return;
    }

    appRef.current = app;
    return () => {
      app.dispose();
      appRef.current = null;
    };
  }, []);

  // Bind Enter / Space on Title screen when no modal is open
  useEffect(() => {
    if (hud.phase !== 'title' || settingsOpen || controlsModalTab !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleStartTutorial();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase, settingsOpen, controlsModalTab, handleStartTutorial]);

  if (webglError) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#0d151e] p-6 text-[#f4f1ea]">
        <div className="hud-chamfer max-w-md bg-[#121e2b] border border-[#ef4444]/60 p-7">
          <h1 className="font-display text-2xl font-bold tracking-wider text-[#f4f1ea] mb-2">
            WEBGL2 REQUIRED
          </h1>
          <p className="text-sm text-[#cbd5e1] mb-4">{webglError}</p>
          <p className="text-xs text-[#94a3b8]">
            Enable hardware acceleration in a modern desktop browser (Chrome, Edge, Firefox, or
            Safari) and reload to enter the Sky-Foundry Citadel.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#101820]">
      <div
        ref={mountRef}
        data-testid="game-viewport"
        className="fixed inset-0 h-full w-full"
      />

      {hud.phase === 'title' && (
        <TitleScreen
          saveData={saveData}
          muted={hud.muted}
          isFullscreen={isFullscreen}
          onStartTutorial={handleStartTutorial}
          onStartDirect={handleStartDirect}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenControls={() => setControlsModalTab('controls')}
          onOpenCredits={() => setControlsModalTab('credits')}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleMute={handleToggleMute}
        />
      )}

      {hud.phase === 'playing' && (
        <GameHud
          hud={hud}
          showPerfStats={saveData.settings.showPerfStats}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
          onToggleMap={handleToggleMap}
          onSkipTutorial={handleSkipTutorial}
          onSkipCinematic={handleSkipCinematic}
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
          isFullscreen={isFullscreen}
          onResume={handleResume}
          onRestart={handleStartDirect}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenControls={() => setControlsModalTab('controls')}
          onToggleFullscreen={handleToggleFullscreen}
          onTitle={handleTitle}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={saveData.settings}
          isFullscreen={isFullscreen}
          onChange={handleSettingsChange}
          onToggleFullscreen={handleToggleFullscreen}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {controlsModalTab !== null && (
        <ControlsModal
          initialTab={controlsModalTab}
          onClose={() => setControlsModalTab(null)}
        />
      )}
    </div>
  );
}
