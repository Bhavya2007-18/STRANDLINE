import React, { useEffect, useState } from 'react';
import { ARENA_SOLIDS } from '../game/arenaData';
import type { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onPause: () => void;
  onToggleMute: () => void;
  onToggleMap: () => void;
  onSkipTutorial: () => void;
}

function toMiniX(worldX: number): number {
  return 54 + worldX * 1.08;
}

function toMiniY(worldZ: number): number {
  return 54 + worldZ * 1.08;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  onPause,
  onToggleMute,
  onToggleMap,
  onSkipTutorial,
}) => {
  // Trailing delayed damage ghost bar for Vitality
  const [ghostHp, setGhostHp] = useState(hud.hp);

  useEffect(() => {
    if (hud.hp >= ghostHp) {
      setGhostHp(hud.hp);
      return;
    }
    const timer = window.setTimeout(() => {
      setGhostHp(hud.hp);
    }, 340);
    return () => window.clearTimeout(timer);
  }, [hud.hp, ghostHp]);

  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (ghostHp / hud.maxHp) * 100));
  const ammoPct = Math.max(0, Math.min(100, (hud.ammo / hud.maxAmmo) * 100));
  const lowHp = hud.hp <= 30;
  const highSpeed = hud.speed >= 20;

  const bossHpPct = hud.boss.maxHp > 0 ? Math.max(0, Math.min(100, (hud.boss.hp / hud.boss.maxHp) * 100)) : 0;
  const headingDeg = (-hud.playerYaw * 180) / Math.PI;

  const waveBadge = hud.tutorial.active
    ? `TRAINING ${Math.max(1, hud.tutorial.stageIndex)}/${hud.tutorial.totalStages}`
    : hud.wave >= hud.maxWaves
      ? 'FINAL BOSS'
      : `WAVE ${hud.wave}/${hud.maxWaves - 1}`;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
      {/* Subtle damage / low-HP peripheral vignette (no backdrop-filter) */}
      {(hud.damageFlash > 0.02 || lowHp) && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-100"
          style={{
            boxShadow: `inset 0 0 ${lowHp ? '110px' : '85px'} rgba(225, 29, 72, ${Math.min(
              0.68,
              hud.damageFlash * 0.9 + (lowHp ? 0.25 : 0),
            )})`,
          }}
        />
      )}

      {/* High-speed peripheral cobalt wind tint */}
      {highSpeed && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 72px rgba(14, 165, 233, 0.22)',
          }}
        />
      )}

      {/* Exact (0, 0) Center Dynamic Reticle (Portal Arcs + Grapple Lock + Hitmarker) */}
      <div
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      >
        <svg viewBox="0 0 80 80" className="h-16 w-16 overflow-visible">
          {/* Left Cobalt Blue Portal Indicator Arc */}
          <path
            d="M 22 25 A 20 20 0 0 0 22 55"
            fill="none"
            stroke={hud.bluePortalActive ? '#0ea5e9' : 'rgba(244,241,234,0.28)'}
            strokeWidth={hud.bluePortalActive ? '3' : '1.6'}
            strokeLinecap="round"
          />
          {/* Right Solar Orange Portal Indicator Arc */}
          <path
            d="M 58 25 A 20 20 0 0 1 58 55"
            fill="none"
            stroke={hud.orangePortalActive ? '#f97316' : 'rgba(244,241,234,0.28)'}
            strokeWidth={hud.orangePortalActive ? '3' : '1.6'}
            strokeLinecap="round"
          />

          {/* Top Grapple Anchor Lock-On Chevron */}
          {hud.grappleInRange && (
            <path
              d="M 33 17 L 40 10 L 47 17"
              fill="none"
              stroke={hud.swinging ? '#38bdf8' : '#f97316'}
              strokeWidth="2.8"
              strokeLinecap="square"
            />
          )}

          {/* Crisp Center Aim Cross with Dark Backing Silhouette */}
          <g stroke="#0a1018" strokeWidth="3.2" strokeLinecap="square">
            <line x1="40" y1="31" x2="40" y2="35" />
            <line x1="40" y1="45" x2="40" y2="49" />
            <line x1="31" y1="40" x2="35" y2="40" />
            <line x1="45" y1="40" x2="49" y2="40" />
          </g>
          <g stroke="#f4f1ea" strokeWidth="1.6" strokeLinecap="square">
            <line x1="40" y1="31" x2="40" y2="35" />
            <line x1="40" y1="45" x2="40" y2="49" />
            <line x1="31" y1="40" x2="35" y2="40" />
            <line x1="45" y1="40" x2="49" y2="40" />
          </g>
          <circle cx="40" cy="40" r="1.7" fill="#f4f1ea" stroke="#0a1018" strokeWidth="0.8" />

          {/* Diagonal Hitmarker X */}
          {hud.hitMarkerTimer > 0 && (
            <g
              stroke={hud.hitCrit ? '#fde047' : '#f97316'}
              strokeWidth={hud.hitCrit ? '2.8' : '2.2'}
              strokeLinecap="square"
            >
              <line x1="30" y1="30" x2="35" y2="35" />
              <line x1="50" y1="30" x2="45" y2="35" />
              <line x1="30" y1="50" x2="35" y2="45" />
              <line x1="50" y1="50" x2="45" y2="45" />
            </g>
          )}
        </svg>
      </div>

      {/* TOP-CENTER SLOT: Boss Health Bar OR 7-Stage Tutorial Strip OR Wave Announcement */}
      {hud.boss.active ? (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 w-[360px] sm:w-[460px] pointer-events-none">
          <div className="hud-chamfer bg-[#121620]/90 border border-[#ef4444]/65 px-4 py-2.5">
            <div className="flex items-baseline justify-between gap-2 mb-1">
              <div className="flex items-baseline gap-2">
                <span className="font-display text-base sm:text-lg font-bold tracking-[0.16em] text-[#f4f1ea]">
                  {hud.boss.name}
                </span>
                <span
                  className={`text-[10px] font-display font-bold tracking-[0.18em] ${
                    hud.boss.phase2 ? 'text-[#fde047]' : 'text-[#f87171]'
                  }`}
                >
                  {hud.boss.subtitle}
                </span>
              </div>
              <span className="font-mono-hud text-xs font-bold text-[#f4f1ea]">
                {hud.boss.hp}/{hud.boss.maxHp}
              </span>
            </div>

            <div className="relative h-2.5 w-full bg-[#1f2430] overflow-hidden">
              <div
                className="h-full transition-all duration-100"
                style={{
                  width: `${bossHpPct}%`,
                  background: hud.boss.phase2
                    ? 'linear-gradient(90deg, #dc2626 0%, #f97316 55%, #fde047 100%)'
                    : 'linear-gradient(90deg, #b91c1c 0%, #ef4444 65%, #fb7185 100%)',
                }}
              />
              {/* 50% Phase 2 Overdrive Threshold Marker */}
              <div className="absolute top-0 bottom-0 left-1/2 w-[2px] bg-[#0b1018]/90" />
            </div>

            {hud.boss.attackCallout && (
              <div className="mt-1.5 text-center font-display text-xs font-bold tracking-[0.22em] text-[#fde047]">
                ⚡ {hud.boss.attackCallout}
              </div>
            )}
          </div>
        </div>
      ) : hud.tutorial.active ? (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 w-[360px] sm:w-[460px] pointer-events-auto">
          <div className="hud-chamfer bg-[#101820]/90 border border-[#0ea5e9]/65 px-4 py-2.5">
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2">
                <span className="font-mono-hud text-[11px] font-bold text-[#38bdf8]">
                  STAGE {Math.max(1, hud.tutorial.stageIndex)}/{hud.tutorial.totalStages}
                </span>
                <span className="font-display text-sm font-bold tracking-wider text-[#f4f1ea]">
                  {hud.tutorial.title}
                </span>
              </div>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSkipTutorial();
                }}
                className="bg-[#1b2938] hover:bg-[#f97316] hover:text-[#0d151e] text-[#cbd5e1] font-mono-hud text-[10px] font-bold tracking-wider px-2 py-0.5 transition-colors cursor-pointer"
              >
                SKIP [T]
              </button>
            </div>
            <p className="text-xs text-[#e2e8f0] leading-snug mb-1.5">
              {hud.tutorial.instruction}
            </p>
            <div className="flex items-center justify-between text-[11px] font-mono-hud">
              <span className="text-[#fb923c] font-semibold">{hud.tutorial.hintKeys}</span>
              <span className="text-[#38bdf8] font-bold">{hud.tutorial.progressText}</span>
            </div>
          </div>
        </div>
      ) : hud.waveBanner ? (
        <div className="fixed top-7 left-1/2 -translate-x-1/2 pointer-events-none text-center">
          <div className="hud-chamfer-sm bg-[#101820]/88 border border-[#f97316]/60 px-6 py-2">
            <span className="font-display text-lg sm:text-xl font-bold tracking-[0.18em] text-[#f4f1ea]">
              {hud.waveBanner}
            </span>
          </div>
        </div>
      ) : !hud.pointerLocked ? (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 pointer-events-none">
          <span className="text-xs font-medium tracking-wide text-[#f4f1ea]/85 hud-stroke">
            Click viewport to lock aim · Arrow keys also turn
          </span>
        </div>
      ) : null}

      {/* TOP-LEFT: Score + Live Style Multiplier & Kinetic Feed */}
      <div className="fixed top-5 left-6 flex flex-col items-start gap-2">
        <div className="hud-chamfer-sm bg-[#101820]/86 border border-[#f4f1ea]/18 px-4 py-2 flex items-baseline gap-3">
          <span className="font-mono-hud text-2xl sm:text-3xl font-bold text-[#f4f1ea] leading-none">
            {hud.score.toLocaleString()}
          </span>
          <span className="text-[10px] font-semibold tracking-[0.16em] text-[#94a3b8]">SCORE</span>
          {hud.styleMultiplier > 1.05 && (
            <span className="font-display text-sm sm:text-base font-bold text-[#fb923c] pl-1 border-l border-[#f4f1ea]/15">
              {hud.styleMultiplier.toFixed(1)}× {hud.styleLabel}
            </span>
          )}
        </div>

        {/* Clean Unboxed Style Feed */}
        {hud.styleFeed.length > 0 && (
          <div className="flex flex-col gap-0.5 pt-0.5">
            {hud.styleFeed.slice(0, 3).map((ev) => (
              <div
                key={ev.id}
                className="flex items-center gap-2 text-xs font-display font-semibold tracking-wider hud-stroke"
              >
                <span
                  className={
                    ev.accent === 'cyan'
                      ? 'text-[#38bdf8]'
                      : ev.accent === 'orange'
                        ? 'text-[#fb923c]'
                        : ev.accent === 'amber'
                          ? 'text-[#fde047]'
                          : 'text-[#f4f1ea]'
                  }
                >
                  {ev.label}
                </span>
                <span className="font-mono-hud text-[#f4f1ea]/90">+{ev.points}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Utility Controls (Map [Tab], Mute [M], Pause [P]) + Compact Live Minimap */}
      <div className="fixed top-5 right-6 flex flex-col items-end gap-2">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMap();
            }}
            aria-label="Open tactical map guide"
            title="Tactical Map [Tab]"
            className="hud-chamfer-sm flex h-10 w-10 items-center justify-center bg-[#101820]/86 border border-[#f4f1ea]/20 text-[#f4f1ea] hover:border-[#38bdf8] transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
              <path d="M9 4L3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4z" />
              <line x1="9" y1="4" x2="9" y2="17" />
              <line x1="15" y1="6.5" x2="15" y2="19.5" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute [M]"
            className="hud-chamfer-sm flex h-10 w-10 items-center justify-center bg-[#101820]/86 border border-[#f4f1ea]/20 text-[#f4f1ea] hover:border-[#0ea5e9] transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor" fillOpacity="0.2" />
              {hud.muted ? (
                <path d="M16 9l5 6M21 9l-5 6" stroke="#f97316" strokeLinecap="round" />
              ) : (
                <path d="M15.5 8.5a5 5 0 010 7" strokeLinecap="round" />
              )}
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            title="Pause [P]"
            className="hud-chamfer-sm flex h-10 w-10 items-center justify-center bg-[#101820]/86 border border-[#f4f1ea]/20 text-[#f4f1ea] hover:border-[#f97316] transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" />
              <rect x="14" y="5" width="4" height="14" />
            </svg>
          </button>
        </div>

        {/* Compact Live Radar Minimap (click to open full Map Guide) */}
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMap();
          }}
          aria-label="Open full citadel map"
          title="Open Tactical Map Guide [Tab]"
          className="pointer-events-auto hud-chamfer-sm bg-[#0d1620]/86 border border-[#f4f1ea]/20 hover:border-[#38bdf8] p-1.5 flex flex-col items-center gap-1 transition-colors cursor-pointer"
        >
          <svg viewBox="0 0 108 108" className="h-[92px] w-[92px] block">
            <rect x="0" y="0" width="108" height="108" fill="#091119" />
            {ARENA_SOLIDS.map((b) => (
              <rect
                key={b.id}
                x={toMiniX(b.minX)}
                y={toMiniY(b.minZ)}
                width={Math.max(1.4, (b.maxX - b.minX) * 1.08)}
                height={Math.max(1.4, (b.maxZ - b.minZ) * 1.08)}
                fill={
                  b.material === 'wallrun'
                    ? '#f97316'
                    : b.material === 'portalPanel'
                      ? '#cbd5e1'
                      : '#26394d'
                }
                fillOpacity="0.88"
              />
            ))}
            {hud.minimapBlips.map((blip, i) => {
              const bx = toMiniX(blip.x);
              const by = toMiniY(blip.z);
              if (blip.kind === 'bluePortal') {
                return <circle key={`mb-${i}`} cx={bx} cy={by} r="2.6" fill="#38bdf8" />;
              }
              if (blip.kind === 'orangePortal') {
                return <circle key={`mo-${i}`} cx={bx} cy={by} r="2.6" fill="#fb923c" />;
              }
              if (blip.kind === 'boss') {
                return (
                  <circle
                    key={`mboss-${i}`}
                    cx={bx}
                    cy={by}
                    r="3.8"
                    fill="#ef4444"
                    stroke="#fde047"
                    strokeWidth="1.2"
                  />
                );
              }
              return <circle key={`me-${i}`} cx={bx} cy={by} r="2.1" fill="#f43f5e" />;
            })}
            <g transform={`translate(${toMiniX(hud.playerX)}, ${toMiniY(hud.playerZ)}) rotate(${headingDeg})`}>
              <polygon points="0,-4.5 3,3.2 0,1.5 -3,3.2" fill="#f4f1ea" />
            </g>
          </svg>
          <span className="font-mono-hud text-[9px] font-bold tracking-wider text-[#94a3b8] max-w-[96px] truncate">
            {hud.currentZoneName}
          </span>
        </button>
      </div>

      {/* BOTTOM-LEFT: Vitality Bar (with Trailing Damage Ghost) & Wave Progress */}
      <div className="fixed bottom-5 left-6 w-64 sm:w-72">
        <div className="hud-chamfer bg-[#101820]/88 border border-[#f4f1ea]/18 px-4 py-3">
          <div className="flex items-baseline justify-between mb-1.5">
            <div className="flex items-baseline gap-2">
              <span className="font-mono-hud text-3xl font-bold text-[#f4f1ea] leading-none">
                {hud.hp}
              </span>
              <span className="text-[10px] font-semibold tracking-[0.16em] text-[#94a3b8]">HP</span>
            </div>

            <div className="flex items-center gap-2 text-xs font-mono-hud text-[#cbd5e1]">
              <span>{waveBadge}</span>
              {!hud.tutorial.active && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#fb923c] font-bold">{hud.enemiesRemaining} HOSTILES</span>
                </>
              )}
            </div>
          </div>

          {/* Continuous Vitality Bar with Delayed Damage Ghost */}
          <div className="relative h-2.5 w-full bg-[#1e293b] overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-[#f43f5e] transition-all duration-300"
              style={{ width: `${ghostPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 transition-all duration-100"
              style={{
                width: `${hpPct}%`,
                backgroundColor: lowHp ? '#ef4444' : '#f4f1ea',
              }}
            />
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT: Speedometer, Portal/Swing Sockets & Carbine Charge */}
      <div className="fixed bottom-5 right-6 w-72 sm:w-80">
        <div className="hud-chamfer bg-[#101820]/88 border border-[#f4f1ea]/18 px-4 py-3 flex flex-col gap-2.5">
          {/* Speedometer & Movement Mode */}
          <div className="flex items-baseline justify-between">
            <div className="flex items-baseline gap-1.5">
              <span
                className={`font-mono-hud text-3xl font-bold leading-none ${
                  highSpeed ? 'text-[#38bdf8]' : 'text-[#f4f1ea]'
                }`}
              >
                {hud.speed}
              </span>
              <span className="text-[11px] font-semibold tracking-wider text-[#94a3b8]">M/S</span>
            </div>
            <span className="font-display text-xs font-bold tracking-[0.16em] text-[#fb923c]">
              {hud.movementMode}
            </span>
          </div>

          {/* Live Portal A [Q], Portal B [F], Grapple [E/RMB], and Carbine Ammo */}
          <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#f4f1ea]/12">
            {/* Ability Sockets with Live State & Key Binding */}
            <div className="flex items-center gap-2.5">
              {/* Blue Portal [Q] */}
              <div className="flex items-center gap-1" title="Blue Portal [Q]">
                <svg viewBox="0 0 24 24" className="h-5 w-5">
                  <ellipse
                    cx="12"
                    cy="12"
                    rx="7"
                    ry="9.5"
                    fill={hud.bluePortalActive ? '#0ea5e9' : 'none'}
                    fillOpacity={hud.bluePortalActive ? '0.32' : '0'}
                    stroke={hud.bluePortalActive ? '#38bdf8' : '#64748b'}
                    strokeWidth="2.4"
                  />
                </svg>
                <span className="font-mono-hud text-[11px] font-bold text-[#cbd5e1]">Q</span>
              </div>

              {/* Orange Portal [F] */}
              <div className="flex items-center gap-1" title="Orange Portal [F]">
                <svg viewBox="0 0 24 24" className="h-5 w-5">
                  <ellipse
                    cx="12"
                    cy="12"
                    rx="7"
                    ry="9.5"
                    fill={hud.orangePortalActive ? '#f97316' : 'none'}
                    fillOpacity={hud.orangePortalActive ? '0.32' : '0'}
                    stroke={hud.orangePortalActive ? '#fb923c' : '#64748b'}
                    strokeWidth="2.4"
                  />
                </svg>
                <span className="font-mono-hud text-[11px] font-bold text-[#cbd5e1]">F</span>
              </div>

              {/* Web-Swing Grapple [E / RMB] */}
              <div className="flex items-center gap-1" title="Web-Swing [Right-Click or E]">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
                  <circle
                    cx="16"
                    cy="7"
                    r="3.2"
                    stroke={hud.swinging ? '#38bdf8' : hud.grappleInRange ? '#f97316' : '#64748b'}
                    strokeWidth="2.2"
                  />
                  <line
                    x1="5"
                    y1="19"
                    x2="13.8"
                    y2="9.4"
                    stroke={hud.swinging ? '#38bdf8' : hud.grappleInRange ? '#f4f1ea' : '#64748b'}
                    strokeWidth="2.2"
                  />
                </svg>
                <span className="font-mono-hud text-[11px] font-bold text-[#cbd5e1]">E</span>
              </div>
            </div>

            {/* Carbine Ammo Readout */}
            <div className="flex flex-col items-end min-w-[84px]">
              <div className="flex items-baseline gap-1">
                <span className="font-mono-hud text-xl font-bold text-[#f4f1ea] leading-none">
                  {hud.reloading ? 'RLD' : hud.ammo}
                </span>
                {!hud.reloading && (
                  <span className="font-mono-hud text-xs text-[#94a3b8]">/{hud.maxAmmo}</span>
                )}
              </div>
              <div className="mt-1 h-1.5 w-20 bg-[#1e293b] overflow-hidden">
                <div
                  className="h-full bg-[#38bdf8] transition-all duration-75"
                  style={{
                    width: `${hud.reloading ? 100 : ammoPct}%`,
                    opacity: hud.reloading ? 0.45 : 1,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
