import React, { useState } from 'react';
import { BALANCE } from '../game/core/balance';
import type { SaveData } from '../game/types';

interface TitleScreenProps {
  saveData: SaveData;
  muted: boolean;
  isFullscreen: boolean;
  onStartTutorial: () => void;
  onStartDirect: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
  onOpenCredits: () => void;
  onToggleFullscreen: () => void;
  onToggleMute: () => void;
}

type BriefingTab = 'waves' | 'arsenal' | 'record';

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const ARSENAL_ITEMS = [
  {
    key: 'RMB / E',
    name: 'PENDULUM WEB-SWING',
    mult: '2.0×',
    accent: 'text-[#fbbf24] border-[#f59e0b]/40 bg-[#f59e0b]/12',
    desc: 'Latch onto overhead cranes or skyscraper spires; press Space mid-arc to rocket launch.',
  },
  {
    key: 'Q / F',
    name: 'DUAL MOMENTUM PORTALS',
    mult: '3.0×',
    accent: 'text-[#38bdf8] border-[#0ea5e9]/45 bg-[#0ea5e9]/12',
    desc: 'Place linked Blue & Orange apertures. Swing or shoot through portals for 3.0× Portal Swing.',
  },
  {
    key: 'C + SPACE',
    name: 'POWER SLIDE & WALL-RUN',
    mult: '1.8×',
    accent: 'text-[#fb923c] border-[#f97316]/45 bg-[#f97316]/12',
    desc: 'Chain slide-hops and wall-kicks off orange chevron fins while preserving full momentum.',
  },
  {
    key: 'LMB / R',
    name: 'KINETIC CARBINE (24 RDS)',
    mult: '2.0× CRIT',
    accent: 'text-[#f4f1ea] border-[#f4f1ea]/30 bg-[#f4f1ea]/10',
    desc: 'High-velocity swept rounds that traverse portals and shatter Aegis rear weakpoints.',
  },
] as const;

export const TitleScreen: React.FC<TitleScreenProps> = ({
  saveData,
  muted,
  isFullscreen,
  onStartTutorial,
  onStartDirect,
  onOpenSettings,
  onOpenControls,
  onOpenCredits,
  onToggleFullscreen,
  onToggleMute,
}) => {
  const [activeTab, setActiveTab] = useState<BriefingTab>('waves');

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none overflow-hidden">
      {/* Layered Cinematic Framing Scrims — keeps the sunlit 3D Metropolis Citadel shining center-stage */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 64% 44%, rgba(10, 16, 24, 0) 0%, rgba(10, 16, 24, 0.28) 54%, rgba(7, 12, 19, 0.88) 100%)',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(96deg, rgba(8, 13, 21, 0.92) 0%, rgba(9, 15, 24, 0.68) 34%, rgba(10, 16, 24, 0.08) 62%, rgba(8, 13, 21, 0.52) 100%)',
        }}
      />
      <div className="absolute inset-0 title-grid-overlay opacity-45 pointer-events-none" />
      <div
        className="absolute inset-x-0 bottom-0 h-24 pointer-events-none"
        style={{
          background: 'linear-gradient(0deg, rgba(7, 12, 19, 0.92) 0%, rgba(7, 12, 19, 0) 100%)',
        }}
      />

      {/* Precision Corner Reticle Brackets */}
      <div className="pointer-events-none absolute top-4 left-4 h-5 w-5 border-t-2 border-l-2 border-[#38bdf8]/50" />
      <div className="pointer-events-none absolute top-4 right-4 h-5 w-5 border-t-2 border-r-2 border-[#f97316]/50" />
      <div className="pointer-events-none absolute bottom-4 left-4 h-5 w-5 border-b-2 border-l-2 border-[#f97316]/50" />
      <div className="pointer-events-none absolute bottom-4 right-4 h-5 w-5 border-b-2 border-r-2 border-[#38bdf8]/50" />

      {/* Top Telemetry & Utility Header */}
      <header className="relative z-10 flex items-center justify-between px-7 sm:px-12 pt-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="hud-chamfer-sm flex items-center gap-2.5 bg-[#0c141f]/86 border border-[#38bdf8]/35 px-3 py-1.5 backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-[#38bdf8] animate-pulse-soft" />
            <span className="font-mono-hud text-[10px] sm:text-[11px] font-bold tracking-[0.2em] text-[#e2e8f0]">
              SKY-FOUNDRY CITADEL · 880M METROPOLIS
            </span>
          </div>
          <div className="hidden md:flex items-center gap-2 bg-[#160f16]/80 border border-[#ef4444]/40 px-2.5 py-1.5 font-mono-hud text-[10px] font-bold tracking-[0.18em] text-[#fca5a5]">
            <span>10-WAVE ESCALATION</span>
            <span className="text-[#ef4444]">●</span>
            <span>OMEGA PROTOCOL</span>
          </div>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullscreen();
            }}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            className="hud-chamfer-sm flex h-10 px-3.5 items-center gap-2 bg-[#0e1722]/90 border border-[#f4f1ea]/22 text-[#f4f1ea] hover:bg-[#19283a] hover:border-[#38bdf8] font-mono-hud text-[11px] font-bold tracking-wider transition-colors cursor-pointer backdrop-blur-sm"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
            </svg>
            <span className="hidden sm:inline">{isFullscreen ? 'EXIT FS' : 'FULLSCREEN'}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Toggle Audio [M]"
            className="hud-chamfer-sm flex h-10 w-10 items-center justify-center bg-[#0e1722]/90 border border-[#f4f1ea]/22 text-[#f4f1ea] hover:bg-[#19283a] hover:border-[#0ea5e9] transition-colors cursor-pointer backdrop-blur-sm"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor" fillOpacity="0.2" />
              {muted ? (
                <path d="M16 9l5 6M21 9l-5 6" stroke="#f97316" strokeLinecap="round" />
              ) : (
                <>
                  <path d="M15.5 8.5a5 5 0 010 7" strokeLinecap="round" />
                  <path d="M18.5 5.5a9 9 0 010 13" strokeLinecap="round" strokeOpacity="0.6" />
                </>
              )}
            </svg>
          </button>
        </div>
      </header>

      {/* Main Split Stage: Hero Left Lockup + Interactive Right Tactical Briefing Dock */}
      <main className="relative z-10 flex flex-1 items-center justify-between gap-8 px-7 sm:px-12 py-4 min-h-0">
        {/* Left Column: Kinetic Emblem, Subtitle, Primary CTAs & System Buttons */}
        <section className="flex flex-col items-start max-w-[560px]">
          <div className="mb-3 inline-flex items-center gap-2 font-mono-hud text-[11px] font-semibold tracking-[0.26em] text-[#38bdf8]">
            <span>KINETIC FIRST-PERSON PARKOUR SHOOTER</span>
            <span className="h-[1px] w-10 bg-gradient-to-r from-[#38bdf8] to-transparent" />
          </div>

          <svg
            viewBox="0 0 540 148"
            className="w-full max-w-[520px] h-auto mb-4 overflow-visible drop-shadow-[0_10px_28px_rgba(0,0,0,0.65)]"
            role="img"
            aria-label="STRANDLINE"
          >
            <defs>
              <linearGradient id="slTitleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="65%" stopColor="#f4f1ea" />
                <stop offset="100%" stopColor="#cbd5e1" />
              </linearGradient>
            </defs>

            {/* Animated Orbital Portal Emblem */}
            <g className="animate-orbit-slow">
              <circle
                cx="56"
                cy="74"
                r="52"
                fill="none"
                stroke="#38bdf8"
                strokeOpacity="0.22"
                strokeWidth="1.4"
                strokeDasharray="6 8"
              />
            </g>
            <path
              d="M 24 114 A 42 52 0 1 1 68 30"
              fill="none"
              stroke="#0ea5e9"
              strokeWidth="6.5"
              strokeLinecap="square"
            />
            <path
              d="M 88 32 A 42 52 0 1 1 44 118"
              fill="none"
              stroke="#f97316"
              strokeWidth="6.5"
              strokeLinecap="square"
            />
            <line x1="12" y1="132" x2="108" y2="18" stroke="#f4f1ea" strokeWidth="3.5" />
            <polygon points="108,18 96,21 104,29" fill="#f4f1ea" />
            <circle cx="56" cy="74" r="6.5" fill="#0d151e" stroke="#f4f1ea" strokeWidth="2.5" />

            <text
              x="128"
              y="82"
              fill="url(#slTitleGrad)"
              fontFamily="'Chakra Petch', sans-serif"
              fontWeight="700"
              fontSize="66"
              letterSpacing="4"
            >
              STRANDLINE
            </text>
            <line x1="130" y1="98" x2="404" y2="98" stroke="#0ea5e9" strokeWidth="3.2" />
            <line x1="412" y1="98" x2="526" y2="98" stroke="#f97316" strokeWidth="3.2" />
            <text
              x="130"
              y="126"
              fill="#cbd5e1"
              fontFamily="'Plus Jakarta Sans', sans-serif"
              fontWeight="600"
              fontSize="15"
              letterSpacing="3.3"
            >
              GRAPPLE · DUAL PORTALS · 10-WAVE GAUNTLET
            </text>
          </svg>

          <p className="text-sm sm:text-[15px] text-[#cbd5e1]/90 leading-relaxed max-w-lg mb-6 hud-stroke">
            Chain high-speed wall-runs, power-slides, and pendulum swings straight through live
            portals to survive 10 relentlessly escalating AI combat waves culminating in{' '}
            <span className="text-[#fca5a5] font-semibold">KAZE-ZERO · Omega Singularity</span>.
          </p>

          {/* Primary Launch Actions */}
          <div className="flex flex-wrap items-center gap-3.5 pointer-events-auto">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onStartDirect();
              }}
              className="btn-sheen hud-chamfer group flex items-center gap-3 bg-gradient-to-r from-[#ea580c] via-[#f97316] to-[#fb923c] hover:brightness-110 active:translate-y-[1px] text-[#091018] font-display font-bold text-lg sm:text-xl tracking-wider px-7 py-3.5 shadow-[0_0_28px_rgba(249,115,22,0.35)] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38bdf8]"
            >
              <span>ARENA DIRECT</span>
              <span className="font-mono-hud text-[10px] font-bold bg-[#091018]/20 px-1.5 py-0.5 tracking-widest">
                10 WAVES
              </span>
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 transition-transform group-hover:translate-x-1"
                fill="currentColor"
              >
                <path d="M7 5l12 7-12 7V5z" />
              </svg>
            </button>

            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onStartTutorial();
              }}
              className="hud-chamfer group flex items-center gap-2.5 bg-[#0e1b29]/92 hover:bg-[#16293d] border border-[#38bdf8]/50 hover:border-[#38bdf8] text-[#f4f1ea] font-display font-bold text-base sm:text-lg tracking-wider px-6 py-3.5 transition-colors cursor-pointer backdrop-blur-sm"
            >
              <span>PLAY TRAINING</span>
              <span className="font-mono-hud text-[10px] text-[#38bdf8] bg-[#38bdf8]/15 border border-[#38bdf8]/35 px-1.5 py-0.5">
                {saveData.trainingCompleted ? 'CERTIFIED' : '7 STAGES'}
              </span>
            </button>
          </div>

          {/* Secondary Menu Dock */}
          <div className="mt-4 flex flex-wrap items-center gap-2.5 pointer-events-auto">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenSettings();
              }}
              className="hud-chamfer-sm flex items-center gap-2 bg-[#0d1621]/90 hover:bg-[#19283a] border border-[#f4f1ea]/18 hover:border-[#38bdf8] text-[#e2e8f0] font-display font-semibold text-xs tracking-widest px-4 py-2 transition-colors cursor-pointer backdrop-blur-sm"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-[#38bdf8]" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
              <span>SETTINGS</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenControls();
              }}
              className="hud-chamfer-sm flex items-center gap-2 bg-[#0d1621]/90 hover:bg-[#19283a] border border-[#f4f1ea]/18 hover:border-[#38bdf8] text-[#e2e8f0] font-display font-semibold text-xs tracking-widest px-4 py-2 transition-colors cursor-pointer backdrop-blur-sm"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-[#fb923c]" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="6" width="20" height="12" rx="2" />
                <path d="M6 12h4m-2-2v4m7-1h.01M18 11h.01" />
              </svg>
              <span>CONTROLS</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenCredits();
              }}
              className="hud-chamfer-sm bg-[#0d1621]/90 hover:bg-[#19283a] border border-[#f4f1ea]/18 hover:border-[#fb923c] text-[#cbd5e1] font-display font-semibold text-xs tracking-widest px-4 py-2 transition-colors cursor-pointer backdrop-blur-sm"
            >
              CREDITS
            </button>
          </div>
        </section>

        {/* Right Column: Interactive Obsidian-Glass Tactical Briefing Dock (lg+ screens) */}
        <aside className="hidden lg:flex flex-col w-[380px] xl:w-[410px] pointer-events-auto hud-chamfer bg-[#0b131d]/84 border border-[#f4f1ea]/18 backdrop-blur-md shadow-2xl overflow-hidden">
          {/* Tab Bar */}
          <div className="grid grid-cols-3 border-b border-[#f4f1ea]/12 bg-[#080f17]/80">
            {(
              [
                ['waves', '10 WAVES'],
                ['arsenal', 'ARSENAL'],
                ['record', 'RECORD'],
              ] as const
            ).map(([tabId, label]) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className={`py-2.5 font-mono-hud text-[11px] font-bold tracking-[0.16em] transition-colors cursor-pointer border-b-2 ${
                    active
                      ? 'text-[#f4f1ea] border-[#f97316] bg-[#132030]/75'
                      : 'text-[#94a3b8] border-transparent hover:text-[#e2e8f0]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Tab Content */}
          <div className="p-4">
            {activeTab === 'waves' && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono-hud tracking-widest text-[#94a3b8] mb-1">
                  <span>ESCALATING BOT GAUNTLET</span>
                  <span className="text-[#fca5a5]">W10: NEAR IMPOSSIBLE</span>
                </div>
                <div className="flex flex-col gap-1 max-h-[296px] overflow-y-auto pr-1">
                  {BALANCE.waves.map((w) => {
                    const ratio = w.wave / BALANCE.waves.length;
                    const barColor =
                      w.wave === 10
                        ? 'bg-gradient-to-r from-[#dc2626] via-[#f97316] to-[#fde047]'
                        : w.wave >= 7
                          ? 'bg-[#ef4444]'
                          : w.wave >= 4
                            ? 'bg-[#f97316]'
                            : 'bg-[#38bdf8]';
                    return (
                      <div
                        key={w.wave}
                        className={`px-2.5 py-1.5 border ${
                          w.isBossWave
                            ? 'bg-[#220f17]/90 border-[#ef4444]/60'
                            : 'bg-[#0f1a27]/78 border-[#f4f1ea]/10'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-display font-bold tracking-wider text-[#f4f1ea] truncate">
                            <span className="font-mono-hud text-[#94a3b8] mr-1.5">
                              W{String(w.wave).padStart(2, '0')}
                            </span>
                            {w.title}
                          </span>
                          <span className="font-mono-hud text-[10px] shrink-0 text-[#cbd5e1]">
                            {w.roster.length} BOTS · {w.enemyHpScale.toFixed(1)}× HP
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="h-1 flex-1 bg-[#1b2736] overflow-hidden">
                            <div
                              className={`h-full ${barColor}`}
                              style={{ width: `${Math.round(ratio * 100)}%` }}
                            />
                          </div>
                          <span
                            className={`font-mono-hud text-[9px] font-bold tracking-wider ${
                              w.wave >= 9
                                ? 'text-[#fca5a5]'
                                : w.wave >= 6
                                  ? 'text-[#fb923c]'
                                  : 'text-[#7dd3fc]'
                            }`}
                          >
                            {w.enemyDamageScale.toFixed(1)}× DMG
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'arsenal' && (
              <div className="flex flex-col gap-2">
                {ARSENAL_ITEMS.map((item) => (
                  <div
                    key={item.name}
                    className="bg-[#0f1a27]/80 border border-[#f4f1ea]/12 px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-display text-xs font-bold tracking-wider text-[#f4f1ea]">
                        {item.name}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-hud text-[10px] font-bold text-[#fde047]">
                          {item.mult}
                        </span>
                        <span
                          className={`font-mono-hud text-[9px] font-bold px-1.5 py-0.5 border ${item.accent}`}
                        >
                          {item.key}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#cbd5e1] leading-snug">{item.desc}</p>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'record' && (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-[#0f1a27]/85 border border-[#f4f1ea]/12 p-3">
                  <div className="font-mono-hud text-[10px] tracking-widest text-[#94a3b8]">
                    BEST SCORE
                  </div>
                  <div className="font-mono-hud text-2xl font-bold text-[#f4f1ea] mt-0.5">
                    {saveData.bestScore.toLocaleString()}
                  </div>
                </div>
                <div className="bg-[#0f1a27]/85 border border-[#f4f1ea]/12 p-3">
                  <div className="font-mono-hud text-[10px] tracking-widest text-[#94a3b8]">
                    BEST CLEAR
                  </div>
                  <div className="font-mono-hud text-2xl font-bold text-[#38bdf8] mt-0.5">
                    {saveData.bestClearTime !== null ? formatTime(saveData.bestClearTime) : '--:--'}
                  </div>
                </div>
                <div className="bg-[#0f1a27]/85 border border-[#f4f1ea]/12 p-3">
                  <div className="font-mono-hud text-[10px] tracking-widest text-[#94a3b8]">
                    OMEGA CLEARS
                  </div>
                  <div className="font-mono-hud text-2xl font-bold text-[#fb923c] mt-0.5">
                    {saveData.victories}
                  </div>
                </div>
                <div className="bg-[#0f1a27]/85 border border-[#f4f1ea]/12 p-3">
                  <div className="font-mono-hud text-[10px] tracking-widest text-[#94a3b8]">
                    TOTAL RUNS
                  </div>
                  <div className="font-mono-hud text-2xl font-bold text-[#e2e8f0] mt-0.5">
                    {saveData.totalRuns}
                  </div>
                </div>
                <div className="col-span-2 bg-[#0f1a27]/85 border border-[#38bdf8]/25 px-3 py-2 flex items-center justify-between">
                  <span className="font-mono-hud text-[10px] tracking-widest text-[#94a3b8]">
                    TRAINING CERTIFICATION
                  </span>
                  <span
                    className={`font-mono-hud text-xs font-bold tracking-wider ${
                      saveData.trainingCompleted ? 'text-[#38bdf8]' : 'text-[#fbbf24]'
                    }`}
                  >
                    {saveData.trainingCompleted ? 'CERTIFIED' : 'PENDING'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* Bottom Keycap Control Strip */}
      <footer className="relative z-10 px-7 sm:px-12 pb-5 pt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-[#cbd5e1]/90">
          {[
            ['WASD', 'Move'],
            ['SHIFT', 'Sprint'],
            ['C', 'Slide'],
            ['SPACE', 'Jump / Wall-Kick'],
            ['RMB / E', 'Web-Swing'],
            ['Q / F', 'Portals'],
            ['LMB', 'Carbine'],
            ['TAB', 'Map'],
            ['P', 'Pause'],
          ].map(([key, action]) => (
            <span key={key} className="inline-flex items-center gap-1.5">
              <kbd className="font-mono-hud text-[10px] font-bold px-1.5 py-0.5 bg-[#121e2b]/90 border border-[#f4f1ea]/22 text-[#f4f1ea]">
                {key}
              </kbd>
              <span className="text-[#94a3b8]">{action}</span>
            </span>
          ))}
        </div>
        <span className="font-mono-hud text-[10px] tracking-widest text-[#64748b] hidden sm:inline">
          PRESS ENTER TO DEPLOY · GAMEPAD READY
        </span>
      </footer>
    </div>
  );
};
