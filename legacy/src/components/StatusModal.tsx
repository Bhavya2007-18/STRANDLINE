import React from 'react';
import type { GamePhase, RunSummary } from '../game/types';

interface StatusModalProps {
  phase: GamePhase;
  summary: RunSummary | null;
  score: number;
  wave: number;
  maxWaves: number;
  isFullscreen: boolean;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
  onToggleFullscreen: () => void;
  onTitle: () => void;
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  phase,
  summary,
  score,
  wave,
  maxWaves,
  isFullscreen,
  onResume,
  onRestart,
  onOpenSettings,
  onOpenControls,
  onToggleFullscreen,
  onTitle,
}) => {
  if (phase !== 'paused' && phase !== 'gameover') return null;

  const isVictory = phase === 'gameover' && summary?.outcome === 'victory';
  const isDefeat = phase === 'gameover' && summary?.outcome === 'defeat';
  const combatWaveLabel = (w: number, maxW: number) =>
    w >= maxW ? `WAVE ${maxW}/${maxW} · OMEGA` : `WAVE ${w}/${maxW}`;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#091018]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={
        phase === 'paused' ? 'Game paused' : isVictory ? 'Citadel cleared' : 'Game over'
      }
    >
      <div className="hud-chamfer w-full max-w-lg bg-[#111a24] border border-[#f4f1ea]/22 p-6 sm:p-7 shadow-2xl max-h-[94vh] overflow-y-auto">
        <div className="flex gap-1.5 mb-5">
          <div className="h-1 flex-1 bg-[#0ea5e9]" />
          <div className="h-1 flex-1 bg-[#f97316]" />
        </div>

        <h2 className="font-display text-3xl font-bold tracking-wider text-[#f4f1ea] mb-1">
          {phase === 'paused'
            ? 'PAUSED'
            : isVictory
              ? summary?.bossDefeated
                ? 'KAZE-ZERO DEFEATED'
                : 'CITADEL CLEARED'
              : 'RUN TERMINATED'}
        </h2>
        <p className="text-sm text-[#94a3b8] mb-5">
          {phase === 'paused'
            ? 'Simulation suspended. Adjust settings or resume when ready.'
            : isVictory
              ? 'All ten escalating threat waves and Crimson Seraph KAZE-ZERO neutralized across the Sky-Foundry.'
              : 'Vitality depleted. Re-enter the Sky-Foundry and chain your momentum.'}
        </p>

        {/* Stat Grid */}
        {phase === 'paused' ? (
          <div className="grid grid-cols-2 gap-3 mb-5">
            <div className="bg-[#182433] px-4 py-3">
              <div className="text-[11px] font-semibold tracking-widest text-[#94a3b8]">SCORE</div>
              <div className="font-mono-hud text-2xl font-bold text-[#f4f1ea]">
                {score.toLocaleString()}
              </div>
            </div>
            <div className="bg-[#182433] px-4 py-3">
              <div className="text-[11px] font-semibold tracking-widest text-[#94a3b8]">STAGE</div>
              <div className="font-mono-hud text-2xl font-bold text-[#fb923c]">
                {combatWaveLabel(wave, maxWaves)}
              </div>
            </div>
          </div>
        ) : summary ? (
          <div className="grid grid-cols-3 gap-2.5 mb-6">
            <div className="bg-[#182433] px-3 py-2.5">
              <div className="text-[10px] font-semibold tracking-widest text-[#94a3b8]">SCORE</div>
              <div className="font-mono-hud text-xl font-bold text-[#f4f1ea]">
                {summary.score.toLocaleString()}
              </div>
              <div className="font-mono-hud text-[10px] text-[#38bdf8]">
                BEST {summary.bestScore.toLocaleString()}
              </div>
            </div>

            <div className="bg-[#182433] px-3 py-2.5">
              <div className="text-[10px] font-semibold tracking-widest text-[#94a3b8]">
                {isVictory ? 'CLEAR TIME' : 'STAGE'}
              </div>
              <div className="font-mono-hud text-xl font-bold text-[#fb923c]">
                {isVictory
                  ? formatSeconds(summary.elapsedTime)
                  : combatWaveLabel(summary.waveReached, summary.maxWaves)}
              </div>
              <div className="font-mono-hud text-[10px] text-[#94a3b8]">
                {summary.kills} HOSTILES
              </div>
            </div>

            <div className="bg-[#182433] px-3 py-2.5">
              <div className="text-[10px] font-semibold tracking-widest text-[#94a3b8]">
                ACCURACY
              </div>
              <div className="font-mono-hud text-xl font-bold text-[#f4f1ea]">
                {summary.accuracy}%
              </div>
              <div className="font-mono-hud text-[10px] text-[#94a3b8]">
                {summary.shotsHit}/{summary.shotsFired} HITS
              </div>
            </div>

            <div className="bg-[#182433] px-3 py-2.5">
              <div className="text-[10px] font-semibold tracking-widest text-[#94a3b8]">
                DAMAGE DEALT
              </div>
              <div className="font-mono-hud text-xl font-bold text-[#f4f1ea]">
                {summary.damageDealt.toLocaleString()}
              </div>
            </div>

            <div className="bg-[#182433] px-3 py-2.5">
              <div className="text-[10px] font-semibold tracking-widest text-[#94a3b8]">
                MAX STYLE
              </div>
              <div className="font-mono-hud text-xl font-bold text-[#fde047]">
                {summary.highestStyleMultiplier.toFixed(1)}×
              </div>
            </div>

            <div className="bg-[#182433] px-3 py-2.5">
              <div className="text-[10px] font-semibold tracking-widest text-[#94a3b8]">
                PEAK SPEED
              </div>
              <div className="font-mono-hud text-xl font-bold text-[#38bdf8]">
                {summary.peakSpeed}
                <span className="text-[10px] text-[#94a3b8] ml-1">M/S</span>
              </div>
            </div>
          </div>
        ) : null}

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          {phase === 'paused' ? (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onResume();
                }}
                className="hud-chamfer-sm w-full bg-[#f97316] hover:bg-[#fb923c] text-[#0d151e] font-display font-bold text-lg tracking-wider py-3 transition-colors cursor-pointer"
              >
                RESUME
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenSettings();
                  }}
                  className="hud-chamfer-sm bg-[#1d2b3b] hover:bg-[#27394d] text-[#f4f1ea] font-display font-semibold text-sm tracking-wider py-2.5 transition-colors cursor-pointer"
                >
                  SETTINGS
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenControls();
                  }}
                  className="hud-chamfer-sm bg-[#1d2b3b] hover:bg-[#27394d] text-[#f4f1ea] font-display font-semibold text-sm tracking-wider py-2.5 transition-colors cursor-pointer"
                >
                  CONTROLS
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onRestart();
                  }}
                  className="hud-chamfer-sm bg-[#182433] hover:bg-[#27394d] text-[#f4f1ea] font-display font-semibold text-xs tracking-wider py-2.5 transition-colors cursor-pointer"
                >
                  RESTART
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleFullscreen();
                  }}
                  className="hud-chamfer-sm bg-[#182433] hover:bg-[#27394d] text-[#38bdf8] font-display font-semibold text-xs tracking-wider py-2.5 transition-colors cursor-pointer"
                >
                  {isFullscreen ? 'EXIT FS' : 'FULLSCREEN'}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTitle();
                  }}
                  className="hud-chamfer-sm bg-[#182433] hover:bg-[#27394d] text-[#cbd5e1] font-display font-semibold text-xs tracking-wider py-2.5 transition-colors cursor-pointer"
                >
                  TITLE
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                data-start="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRestart();
                }}
                className="hud-chamfer-sm w-full bg-[#f97316] hover:bg-[#fb923c] text-[#0d151e] font-display font-bold text-lg tracking-wider py-3 transition-colors cursor-pointer"
              >
                {isDefeat ? 'TRY AGAIN' : 'PLAY AGAIN'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTitle();
                }}
                className="hud-chamfer-sm w-full bg-[#1d2b3b] hover:bg-[#27394d] text-[#cbd5e1] font-display font-semibold tracking-wider py-2.5 transition-colors cursor-pointer"
              >
                MAIN MENU
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
