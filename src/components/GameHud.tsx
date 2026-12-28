import React, { useEffect, useState } from 'react';
import { ARENA_SOLIDS } from '../game/arenaData';
import type {
  AbilityTipPopup,
  BossHudState,
  DeepReadonly,
  HudSnapshot,
  MinimapBlip,
  PerfStats,
  StyleEvent,
  ThreatIndicator,
  TutorialStatus,
} from '../game/types';

interface GameHudProps {
  hud: DeepReadonly<HudSnapshot>;
  showPerfStats: boolean;
  onPause: () => void;
  onToggleMute: () => void;
  onToggleMap: () => void;
  onSkipTutorial: () => void;
  onSkipCinematic: () => void;
}

const MINI_SCALE = 54 / 120;

function toMiniX(worldX: number, centerX: number): number {
  return 54 + (worldX - centerX) * MINI_SCALE;
}

function toMiniY(worldZ: number, centerZ: number): number {
  return 54 + (worldZ - centerZ) * MINI_SCALE;
}

const ReticlePanel = React.memo(function ReticlePanel(props: {
  bluePortalActive: boolean;
  orangePortalActive: boolean;
  portalInvalidFlash: number;
  portalRejectReason: string;
  grappleInRange: boolean;
  swinging: boolean;
  ropeThreaded: boolean;
  reloading: boolean;
  reloadProgress: number;
  hitMarkerTimer: number;
  hitCrit: boolean;
  threatIndicators: readonly DeepReadonly<ThreatIndicator>[];
}) {
  return (
    <div
      className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
      aria-hidden="true"
    >
      <svg viewBox="0 0 80 80" className="h-16 w-16 overflow-visible">
        {/* Directional Threat Arcs for off-screen telegraphs & incoming damage */}
        {props.threatIndicators.map((th) => {
          const deg = (th.angleRad * 180) / Math.PI;
          const color =
            th.kind === 'boss' ? '#fde047' : th.kind === 'damage' ? '#ef4444' : '#f97316';
          return (
            <g key={th.id} transform={`rotate(${deg} 40 40)`} opacity={Math.min(1, th.urgency * 1.1)}>
              <path
                d="M 33 6 A 34 34 0 0 1 47 6"
                fill="none"
                stroke={color}
                strokeWidth="3"
                strokeLinecap="round"
              />
            </g>
          );
        })}

        {props.portalInvalidFlash > 0.02 && (
          <circle
            cx="40"
            cy="40"
            r="24"
            fill="none"
            stroke="#ef4444"
            strokeWidth="2.4"
            strokeDasharray="6 4"
            opacity={Math.min(1, props.portalInvalidFlash * 2.5)}
          />
        )}

        <path
          d="M 22 25 A 20 20 0 0 0 22 55"
          fill="none"
          stroke={props.bluePortalActive ? '#0ea5e9' : 'rgba(244,241,234,0.28)'}
          strokeWidth={props.bluePortalActive ? '3' : '1.6'}
          strokeLinecap="round"
        />
        <path
          d="M 58 25 A 20 20 0 0 1 58 55"
          fill="none"
          stroke={props.orangePortalActive ? '#f97316' : 'rgba(244,241,234,0.28)'}
          strokeWidth={props.orangePortalActive ? '3' : '1.6'}
          strokeLinecap="round"
        />

        {props.grappleInRange && (
          <path
            d="M 33 17 L 40 10 L 47 17"
            fill="none"
            stroke={props.ropeThreaded ? '#fde047' : props.swinging ? '#38bdf8' : '#f97316'}
            strokeWidth="2.8"
            strokeLinecap="square"
          />
        )}

        {props.reloading && (
          <circle
            cx="40"
            cy="40"
            r="14"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="2.2"
            strokeDasharray={`${Math.round(props.reloadProgress * 88)} 88`}
            transform="rotate(-90 40 40)"
          />
        )}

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

        {props.hitMarkerTimer > 0 && (
          <g
            stroke={props.hitCrit ? '#fde047' : '#f97316'}
            strokeWidth={props.hitCrit ? '2.8' : '2.2'}
            strokeLinecap="square"
          >
            <line x1="30" y1="30" x2="35" y2="35" />
            <line x1="50" y1="30" x2="45" y2="35" />
            <line x1="30" y1="50" x2="35" y2="45" />
            <line x1="50" y1="50" x2="45" y2="45" />
          </g>
        )}
      </svg>

      {props.portalInvalidFlash > 0.02 && props.portalRejectReason && (
        <div className="mt-1 font-mono-hud text-[10px] font-bold tracking-widest text-[#fca5a5] hud-stroke">
          {props.portalRejectReason}
        </div>
      )}
    </div>
  );
});

const TopCenterPanel = React.memo(function TopCenterPanel(props: {
  boss: DeepReadonly<BossHudState>;
  tutorial: DeepReadonly<TutorialStatus>;
  waveBanner: string;
  pointerLocked: boolean;
  gamepadConnected: boolean;
  onSkipTutorial: () => void;
}) {
  if (props.boss.active) {
    const bossHpPct =
      props.boss.maxHp > 0
        ? Math.max(0, Math.min(100, (props.boss.hp / props.boss.maxHp) * 100))
        : 0;
    return (
      <div className="fixed top-5 left-1/2 -translate-x-1/2 w-[360px] sm:w-[460px] pointer-events-none">
        <div className="hud-chamfer bg-[#121620]/90 border border-[#ef4444]/65 px-4 py-2.5">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-base sm:text-lg font-bold tracking-[0.16em] text-[#f4f1ea]">
                {props.boss.name}
              </span>
              <span
                className={`text-[10px] font-display font-bold tracking-[0.18em] ${
                  props.boss.phase2 ? 'text-[#fde047]' : 'text-[#f87171]'
                }`}
              >
                {props.boss.subtitle}
              </span>
            </div>
            <span className="font-mono-hud text-xs font-bold text-[#f4f1ea]">
              {props.boss.hp}/{props.boss.maxHp}
            </span>
          </div>

          <div className="relative h-2.5 w-full bg-[#1f2430] overflow-hidden">
            <div
              className="h-full transition-all duration-100"
              style={{
                width: `${bossHpPct}%`,
                background: props.boss.phase2
                  ? 'linear-gradient(90deg, #dc2626 0%, #f97316 55%, #fde047 100%)'
                  : 'linear-gradient(90deg, #b91c1c 0%, #ef4444 65%, #fb7185 100%)',
              }}
            />
            <div className="absolute top-0 bottom-0 left-1/2 w-[2px] bg-[#0b1018]/90" />
          </div>

          {props.boss.attackCallout && (
            <div
              className={`mt-1.5 text-center font-display text-xs font-bold tracking-[0.22em] ${
                props.boss.vulnerable ? 'text-[#38bdf8]' : 'text-[#fde047]'
              }`}
            >
              {props.boss.vulnerable ? '◆ ' : '⚡ '}
              {props.boss.attackCallout}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (props.tutorial.active) {
    return (
      <div className="fixed top-5 left-1/2 -translate-x-1/2 w-[360px] sm:w-[460px] pointer-events-auto">
        <div className="hud-chamfer bg-[#101820]/90 border border-[#0ea5e9]/65 px-4 py-2.5">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-2">
              <span className="font-mono-hud text-[11px] font-bold text-[#38bdf8]">
                STAGE {Math.max(1, props.tutorial.stageIndex)}/{props.tutorial.totalStages}
              </span>
              <span className="font-display text-sm font-bold tracking-wider text-[#f4f1ea]">
                {props.tutorial.title}
              </span>
            </div>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                props.onSkipTutorial();
              }}
              className="bg-[#1b2938] hover:bg-[#f97316] hover:text-[#0d151e] text-[#cbd5e1] font-mono-hud text-[10px] font-bold tracking-wider px-2 py-0.5 transition-colors cursor-pointer"
            >
              SKIP [T]
            </button>
          </div>
          <p className="text-xs text-[#e2e8f0] leading-snug mb-1.5">
            {props.tutorial.instruction}
          </p>
          <div className="flex items-center justify-between text-[11px] font-mono-hud">
            <span className="text-[#fb923c] font-semibold">{props.tutorial.hintKeys}</span>
            <span className="text-[#38bdf8] font-bold">{props.tutorial.progressText}</span>
          </div>
        </div>
      </div>
    );
  }

  if (props.waveBanner) {
    return (
      <div className="fixed top-7 left-1/2 -translate-x-1/2 pointer-events-none text-center">
        <div className="hud-chamfer-sm bg-[#101820]/88 border border-[#f97316]/60 px-6 py-2">
          <span className="font-display text-lg sm:text-xl font-bold tracking-[0.18em] text-[#f4f1ea]">
            {props.waveBanner}
          </span>
        </div>
      </div>
    );
  }

  if (!props.pointerLocked && !props.gamepadConnected) {
    return (
      <div className="fixed top-5 left-1/2 -translate-x-1/2 pointer-events-none">
        <span className="text-xs font-medium tracking-wide text-[#f4f1ea]/85 hud-stroke">
          Click viewport to lock aim · Arrow keys & Gamepad supported
        </span>
      </div>
    );
  }

  return null;
});

const ScoreFeedPanel = React.memo(function ScoreFeedPanel(props: {
  score: number;
  styleMultiplier: number;
  styleLabel: string;
  styleChain: number;
  styleFeed: readonly DeepReadonly<StyleEvent>[];
  showPerfStats: boolean;
  perf: DeepReadonly<PerfStats>;
  gamepadConnected: boolean;
}) {
  return (
    <div className="fixed top-5 left-6 flex flex-col items-start gap-2">
      <div className="hud-chamfer-sm bg-[#101820]/86 border border-[#f4f1ea]/18 px-4 py-2 flex items-baseline gap-3">
        <span className="font-mono-hud text-2xl sm:text-3xl font-bold text-[#f4f1ea] leading-none">
          {props.score.toLocaleString()}
        </span>
        <span className="text-[10px] font-semibold tracking-[0.16em] text-[#94a3b8]">SCORE</span>
        {props.styleMultiplier > 1.05 && (
          <span className="font-display text-sm sm:text-base font-bold text-[#fb923c] pl-1 border-l border-[#f4f1ea]/15">
            {props.styleMultiplier.toFixed(1)}× {props.styleLabel}
            {props.styleChain > 1 ? ` · CHAIN ${props.styleChain}` : ''}
          </span>
        )}
      </div>

      {props.showPerfStats && (
        <div className="bg-[#0b121a]/86 border border-[#38bdf8]/30 px-2.5 py-1 font-mono-hud text-[10px] text-[#7dd3fc] flex flex-wrap gap-2.5">
          <span>{props.perf.fps} FPS</span>
          <span>{props.perf.frameTimeMs}ms</span>
          <span>SIM {props.perf.simStepMs}ms</span>
          <span>{props.perf.drawCalls} DRAW</span>
          <span>{(props.perf.triangles / 1000).toFixed(1)}K TRI</span>
          <span>{props.perf.activeParticles} FX</span>
          <span>DPR {props.perf.pixelRatio}</span>
        </div>
      )}

      {props.gamepadConnected && (
        <div className="bg-[#101820]/80 border border-[#f4f1ea]/15 px-2 py-0.5 font-mono-hud text-[10px] text-[#38bdf8]">
          GAMEPAD ACTIVE
        </div>
      )}

      {props.styleFeed.length > 0 && (
        <div className="flex flex-col gap-0.5 pt-0.5">
          {props.styleFeed.slice(0, 3).map((ev) => (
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
              {ev.points > 0 && <span className="font-mono-hud text-[#f4f1ea]/90">+{ev.points}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

const RadarAndControlsPanel = React.memo(function RadarAndControlsPanel(props: {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  currentZoneName: string;
  minimapBlips: readonly DeepReadonly<MinimapBlip>[];
  muted: boolean;
  onToggleMap: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}) {
  const headingDeg = (-props.playerYaw * 180) / Math.PI;
  return (
    <div className="fixed top-5 right-6 flex flex-col items-end gap-2">
      <div className="flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            props.onToggleMap();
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
            props.onToggleMute();
          }}
          aria-label={props.muted ? 'Unmute audio' : 'Mute audio'}
          title="Mute [M]"
          className="hud-chamfer-sm flex h-10 w-10 items-center justify-center bg-[#101820]/86 border border-[#f4f1ea]/20 text-[#f4f1ea] hover:border-[#0ea5e9] transition-colors cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor" fillOpacity="0.2" />
            {props.muted ? (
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
            props.onPause();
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

      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          props.onToggleMap();
        }}
        aria-label="Open full citadel map"
        title="Open Tactical Map Guide [Tab]"
        className="pointer-events-auto hud-chamfer-sm bg-[#0d1620]/86 border border-[#f4f1ea]/20 hover:border-[#38bdf8] p-1.5 flex flex-col items-center gap-1 transition-colors cursor-pointer"
      >
        <svg viewBox="0 0 108 108" className="h-[92px] w-[92px] block overflow-hidden">
          <rect x="0" y="0" width="108" height="108" fill="#091119" />
          {ARENA_SOLIDS.filter((b) => !b.id.startsWith('city_ground_')).map((b) => (
            <rect
              key={b.id}
              x={toMiniX(b.minX, props.playerX)}
              y={toMiniY(b.minZ, props.playerZ)}
              width={Math.max(1.2, (b.maxX - b.minX) * MINI_SCALE)}
              height={Math.max(1.2, (b.maxZ - b.minZ) * MINI_SCALE)}
              fill={
                b.material === 'wallrun'
                  ? '#f97316'
                  : b.material === 'portalPanel'
                    ? '#cbd5e1'
                    : b.material === 'skyscraper'
                      ? '#2563eb'
                      : b.material === 'road'
                        ? '#16202c'
                        : '#26394d'
              }
              fillOpacity="0.88"
            />
          ))}
          {props.minimapBlips.map((blip, i) => {
            const bx = Math.max(4, Math.min(104, toMiniX(blip.x, props.playerX)));
            const by = Math.max(4, Math.min(104, toMiniY(blip.z, props.playerZ)));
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
          <g transform={`translate(54, 54) rotate(${headingDeg})`}>
            <polygon points="0,-4.5 3,3.2 0,1.5 -3,3.2" fill="#f4f1ea" />
          </g>
        </svg>
        <span className="font-mono-hud text-[9px] font-bold tracking-wider text-[#94a3b8] max-w-[96px] truncate">
          {props.currentZoneName}
        </span>
      </button>
    </div>
  );
});

const AbilityTipPanel = React.memo(function AbilityTipPanel(props: {
  tip: DeepReadonly<AbilityTipPopup> | null;
}) {
  if (!props.tip) return null;
  const accentColors: Record<AbilityTipPopup['accent'], { border: string; badge: string; bar: string; title: string }> = {
    cyan: {
      border: 'border-[#38bdf8]/65',
      badge: 'bg-[#0ea5e9]/22 text-[#7dd3fc] border-[#38bdf8]/45',
      bar: 'bg-[#38bdf8]',
      title: 'text-[#7dd3fc]',
    },
    orange: {
      border: 'border-[#f97316]/65',
      badge: 'bg-[#f97316]/22 text-[#fdba74] border-[#fb923c]/45',
      bar: 'bg-[#f97316]',
      title: 'text-[#fb923c]',
    },
    amber: {
      border: 'border-[#f59e0b]/65',
      badge: 'bg-[#f59e0b]/22 text-[#fde68a] border-[#fbbf24]/45',
      bar: 'bg-[#fbbf24]',
      title: 'text-[#fde047]',
    },
    crimson: {
      border: 'border-[#ef4444]/75',
      badge: 'bg-[#ef4444]/25 text-[#fca5a5] border-[#f87171]/55',
      bar: 'bg-[#ef4444]',
      title: 'text-[#fca5a5]',
    },
  };
  const style = accentColors[props.tip.accent];

  return (
    <div
      key={props.tip.id}
      className="fixed bottom-28 left-1/2 -translate-x-1/2 w-[340px] sm:w-[430px] pointer-events-none animate-tip-pop"
      role="status"
      aria-live="polite"
    >
      <div className={`hud-chamfer bg-[#0c141d]/92 border ${style.border} px-4 py-2.5 shadow-xl`}>
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className={`font-display text-xs font-bold tracking-[0.16em] ${style.title}`}>
            ◆ {props.tip.title}
          </span>
          <span
            className={`font-mono-hud text-[10px] font-bold tracking-wider px-2 py-0.5 border ${style.badge}`}
          >
            {props.tip.keyBadge}
          </span>
        </div>
        <p className="text-[11px] sm:text-xs text-[#e2e8f0] leading-snug mb-1.5">
          {props.tip.body}
        </p>
        <div className="h-[2px] w-full bg-[#1e293b] overflow-hidden">
          <div
            className={`h-full transition-all duration-100 ${style.bar}`}
            style={{ width: `${Math.round(props.tip.progress * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
});

const VitalsPanel = React.memo(function VitalsPanel(props: {
  hp: number;
  maxHp: number;
  waveBadge: string;
  waveDifficultyLabel: string;
  tutorialActive: boolean;
  enemiesRemaining: number;
}) {
  const [ghostHp, setGhostHp] = useState(props.hp);

  useEffect(() => {
    if (props.hp >= ghostHp) {
      setGhostHp(props.hp);
      return;
    }
    const timer = window.setTimeout(() => setGhostHp(props.hp), 340);
    return () => window.clearTimeout(timer);
  }, [props.hp, ghostHp]);

  const hpPct = Math.max(0, Math.min(100, (props.hp / props.maxHp) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (ghostHp / props.maxHp) * 100));
  const lowHp = props.hp <= 30;

  return (
    <div className="fixed bottom-5 left-6 w-68 sm:w-80">
      <div className="hud-chamfer bg-[#101820]/88 border border-[#f4f1ea]/18 px-4 py-3">
        <div className="flex items-baseline justify-between mb-1">
          <div className="flex items-baseline gap-2">
            <span className="font-mono-hud text-3xl font-bold text-[#f4f1ea] leading-none">
              {props.hp}
            </span>
            <span className="text-[10px] font-semibold tracking-[0.16em] text-[#94a3b8]">HP</span>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono-hud text-[#cbd5e1]">
            <span>{props.waveBadge}</span>
            {!props.tutorialActive && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#fb923c] font-bold">{props.enemiesRemaining} BOTS</span>
              </>
            )}
          </div>
        </div>

        {!props.tutorialActive && (
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-mono-hud tracking-widest text-[#94a3b8]">
            <span>{props.waveDifficultyLabel}</span>
          </div>
        )}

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
  );
});

const MobilityWeaponPanel = React.memo(function MobilityWeaponPanel(props: {
  speed: number;
  movementMode: string;
  bluePortalActive: boolean;
  orangePortalActive: boolean;
  swinging: boolean;
  ropeThreaded: boolean;
  grappleInRange: boolean;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadProgress: number;
}) {
  const highSpeed = props.speed >= 20;
  const ammoPct = Math.max(0, Math.min(100, (props.ammo / props.maxAmmo) * 100));

  return (
    <div className="fixed bottom-5 right-6 w-72 sm:w-80">
      <div className="hud-chamfer bg-[#101820]/88 border border-[#f4f1ea]/18 px-4 py-3 flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between">
          <div className="flex items-baseline gap-1.5">
            <span
              className={`font-mono-hud text-3xl font-bold leading-none ${
                highSpeed ? 'text-[#38bdf8]' : 'text-[#f4f1ea]'
              }`}
            >
              {props.speed}
            </span>
            <span className="text-[11px] font-semibold tracking-wider text-[#94a3b8]">M/S</span>
          </div>
          <span className="font-display text-xs font-bold tracking-[0.16em] text-[#fb923c]">
            {props.ropeThreaded ? 'PORTAL SWING' : props.movementMode}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#f4f1ea]/12">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1" title="Blue Portal [Q]">
              <svg viewBox="0 0 24 24" className="h-5 w-5">
                <ellipse
                  cx="12"
                  cy="12"
                  rx="7"
                  ry="9.5"
                  fill={props.bluePortalActive ? '#0ea5e9' : 'none'}
                  fillOpacity={props.bluePortalActive ? '0.32' : '0'}
                  stroke={props.bluePortalActive ? '#38bdf8' : '#64748b'}
                  strokeWidth="2.4"
                />
              </svg>
              <span className="font-mono-hud text-[11px] font-bold text-[#cbd5e1]">Q</span>
            </div>

            <div className="flex items-center gap-1" title="Orange Portal [F]">
              <svg viewBox="0 0 24 24" className="h-5 w-5">
                <ellipse
                  cx="12"
                  cy="12"
                  rx="7"
                  ry="9.5"
                  fill={props.orangePortalActive ? '#f97316' : 'none'}
                  fillOpacity={props.orangePortalActive ? '0.32' : '0'}
                  stroke={props.orangePortalActive ? '#fb923c' : '#64748b'}
                  strokeWidth="2.4"
                />
              </svg>
              <span className="font-mono-hud text-[11px] font-bold text-[#cbd5e1]">F</span>
            </div>

            <div className="flex items-center gap-1" title="Web-Swing [Right-Click or E]">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
                <circle
                  cx="16"
                  cy="7"
                  r="3.2"
                  stroke={
                    props.ropeThreaded
                      ? '#fde047'
                      : props.swinging
                        ? '#38bdf8'
                        : props.grappleInRange
                          ? '#f97316'
                          : '#64748b'
                  }
                  strokeWidth="2.2"
                />
                <line
                  x1="5"
                  y1="19"
                  x2="13.8"
                  y2="9.4"
                  stroke={
                    props.ropeThreaded
                      ? '#fde047'
                      : props.swinging
                        ? '#38bdf8'
                        : props.grappleInRange
                          ? '#f4f1ea'
                          : '#64748b'
                  }
                  strokeWidth="2.2"
                />
              </svg>
              <span className="font-mono-hud text-[11px] font-bold text-[#cbd5e1]">E</span>
            </div>
          </div>

          <div className="flex flex-col items-end min-w-[84px]">
            <div className="flex items-baseline gap-1">
              <span className="font-mono-hud text-xl font-bold text-[#f4f1ea] leading-none">
                {props.reloading ? 'RLD' : props.ammo}
              </span>
              {!props.reloading && (
                <span className="font-mono-hud text-xs text-[#94a3b8]">/{props.maxAmmo}</span>
              )}
            </div>
            <div className="mt-1 h-1.5 w-20 bg-[#1e293b] overflow-hidden">
              <div
                className="h-full bg-[#38bdf8] transition-all duration-75"
                style={{
                  width: `${props.reloading ? Math.round(props.reloadProgress * 100) : ammoPct}%`,
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  showPerfStats,
  onPause,
  onToggleMute,
  onToggleMap,
  onSkipTutorial,
  onSkipCinematic,
}) => {
  if (hud.cinematic.active) {
    return (
      <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
        <div className="h-14 sm:h-16 w-full bg-[#070b11]/95 border-b border-[#ef4444]/40 flex items-center justify-between px-6">
          <span className="font-mono-hud text-xs tracking-[0.22em] text-[#f87171]">
            TACTICAL ALERT // CITADEL INTERCEPT
          </span>
          <button
            type="button"
            onClick={onSkipCinematic}
            className="pointer-events-auto hud-chamfer-sm bg-[#1c2432] hover:bg-[#ef4444] text-[#f4f1ea] font-mono-hud text-xs font-bold tracking-widest px-3.5 py-1.5 transition-colors cursor-pointer"
          >
            SKIP [SPACE]
          </button>
        </div>

        <div className="text-center px-4">
          <div className="font-mono-hud text-xs sm:text-sm tracking-[0.34em] text-[#fbbf24] mb-1 hud-stroke">
            {hud.cinematic.subtitle}
          </div>
          <h2 className="font-display text-4xl sm:text-6xl font-bold tracking-[0.2em] text-[#f4f1ea] hud-stroke">
            {hud.cinematic.title}
          </h2>
        </div>

        <div className="h-14 sm:h-16 w-full bg-[#070b11]/95 border-t border-[#ef4444]/40 flex items-center justify-center px-6">
          <div className="w-64 h-1 bg-[#1e2633] overflow-hidden">
            <div
              className="h-full bg-[#ef4444] transition-all duration-100"
              style={{ width: `${Math.min(100, Math.round(hud.cinematic.progress * 100))}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  const lowHp = hud.hp <= 30;
  const highSpeed = hud.speed >= 20;
  const waveBadge = hud.tutorial.active
    ? `TRAINING ${Math.max(1, hud.tutorial.stageIndex)}/${hud.tutorial.totalStages}`
    : hud.wave >= hud.maxWaves
      ? `WAVE ${hud.wave}/${hud.maxWaves} · OMEGA`
      : `WAVE ${hud.wave}/${hud.maxWaves}`;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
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

      {highSpeed && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 72px rgba(14, 165, 233, 0.22)',
          }}
        />
      )}

      <ReticlePanel
        bluePortalActive={hud.bluePortalActive}
        orangePortalActive={hud.orangePortalActive}
        portalInvalidFlash={hud.portalInvalidFlash}
        portalRejectReason={hud.portalRejectReason}
        grappleInRange={hud.grappleInRange}
        swinging={hud.swinging}
        ropeThreaded={hud.ropeThreaded}
        reloading={hud.reloading}
        reloadProgress={hud.reloadProgress}
        hitMarkerTimer={hud.hitMarkerTimer}
        hitCrit={hud.hitCrit}
        threatIndicators={hud.threatIndicators}
      />

      <TopCenterPanel
        boss={hud.boss}
        tutorial={hud.tutorial}
        waveBanner={hud.waveBanner}
        pointerLocked={hud.pointerLocked}
        gamepadConnected={hud.gamepadConnected}
        onSkipTutorial={onSkipTutorial}
      />

      <ScoreFeedPanel
        score={hud.score}
        styleMultiplier={hud.styleMultiplier}
        styleLabel={hud.styleLabel}
        styleChain={hud.styleChain}
        styleFeed={hud.styleFeed}
        showPerfStats={showPerfStats}
        perf={hud.perf}
        gamepadConnected={hud.gamepadConnected}
      />

      <RadarAndControlsPanel
        playerX={hud.playerX}
        playerZ={hud.playerZ}
        playerYaw={hud.playerYaw}
        currentZoneName={hud.currentZoneName}
        minimapBlips={hud.minimapBlips}
        muted={hud.muted}
        onToggleMap={onToggleMap}
        onToggleMute={onToggleMute}
        onPause={onPause}
      />

      <AbilityTipPanel tip={hud.abilityTip} />

      <VitalsPanel
        hp={hud.hp}
        maxHp={hud.maxHp}
        waveBadge={waveBadge}
        waveDifficultyLabel={hud.waveDifficultyLabel}
        tutorialActive={hud.tutorial.active}
        enemiesRemaining={hud.enemiesRemaining}
      />

      <MobilityWeaponPanel
        speed={hud.speed}
        movementMode={hud.movementMode}
        bluePortalActive={hud.bluePortalActive}
        orangePortalActive={hud.orangePortalActive}
        swinging={hud.swinging}
        ropeThreaded={hud.ropeThreaded}
        grappleInRange={hud.grappleInRange}
        ammo={hud.ammo}
        maxAmmo={hud.maxAmmo}
        reloading={hud.reloading}
        reloadProgress={hud.reloadProgress}
      />
    </div>
  );
};
