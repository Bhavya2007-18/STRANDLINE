import React from 'react';
import { WORLD_DEFINITION } from '../game/arenaData';
import type { DeepReadonly, HudSnapshot } from '../game/types';

interface MapOverlayProps {
  hud: DeepReadonly<HudSnapshot>;
  onClose: () => void;
}

const SVG_SCALE = 170 / WORLD_DEFINITION.halfExtent;

function toSvgX(worldX: number): number {
  return 180 + worldX * SVG_SCALE;
}

function toSvgY(worldZ: number): number {
  return 180 + worldZ * SVG_SCALE;
}

export const MapOverlay: React.FC<MapOverlayProps> = ({ hud, onClose }) => {
  const playerSvgX = toSvgX(hud.playerX);
  const playerSvgY = toSvgY(hud.playerZ);
  const headingDeg = (-hud.playerYaw * 180) / Math.PI;
  const activeSector = WORLD_DEFINITION.sectors.find((s) => s.id === hud.sectorId);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#091018]/86 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Sky-Foundry Citadel Tactical Map"
    >
      <div className="hud-chamfer w-full max-w-5xl bg-[#101924] border border-[#f4f1ea]/22 p-4 sm:p-5 shadow-2xl max-h-[94vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-3 mb-4 border-b border-[#f4f1ea]/14">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 bg-[#0ea5e9]" />
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wider text-[#f4f1ea]">
                SKY-FOUNDRY CITADEL · TACTICAL MAP
              </h2>
            </div>
            <p className="text-xs text-[#94a3b8] mt-0.5">
              Sector:{' '}
              <span className="font-display font-bold tracking-wider text-[#38bdf8]">
                {activeSector?.name.toUpperCase() ?? hud.sectorId}
              </span>{' '}
              · District:{' '}
              <span className="font-display font-bold tracking-wider text-[#fb923c]">
                {hud.currentZoneName}
              </span>{' '}
              · Objective:{' '}
              <span className="font-mono-hud text-[#f4f1ea]">{hud.objective}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            className="hud-chamfer-sm shrink-0 bg-[#1d2b3b] hover:bg-[#f97316] hover:text-[#0d151e] text-[#f4f1ea] font-display font-bold text-sm tracking-wider px-4 py-2 transition-colors cursor-pointer"
          >
            CLOSE [TAB]
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 flex flex-col gap-3">
            <div className="relative bg-[#0b131c] border border-[#f4f1ea]/16 p-3">
              <svg
                viewBox="0 0 360 360"
                className="w-full h-auto block"
                role="img"
                aria-label="Top-down architectural map of Sky-Foundry Citadel"
              >
                <g stroke="#1e2d3d" strokeWidth="0.7">
                  {[60, 120, 180, 240, 300].map((p) => (
                    <React.Fragment key={p}>
                      <line x1={p} y1="10" x2={p} y2="350" />
                      <line x1="10" y1={p} x2="350" y2={p} />
                    </React.Fragment>
                  ))}
                </g>

                <text x="180" y="18" textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace">
                  NORTH OVERLOOK RAMPART (-Z)
                </text>
                <text x="180" y="352" textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace">
                  SOUTH LAUNCH DECK (+Z)
                </text>

                {/* Authoritative WorldDefinition Solids */}
                {WORLD_DEFINITION.solids
                  .filter((b) => !b.id.startsWith('city_ground_'))
                  .map((b) => {
                  const x = toSvgX(b.minX);
                  const y = toSvgY(b.minZ);
                  const w = Math.max(1.8, (b.maxX - b.minX) * SVG_SCALE);
                  const h = Math.max(1.8, (b.maxZ - b.minZ) * SVG_SCALE);

                  let fill = '#223346';
                  let stroke = '#475569';
                  let opacity = 0.92;

                  if (b.material === 'concrete') {
                    fill = '#33465a';
                    stroke = '#64748b';
                  } else if (b.material === 'road') {
                    fill = '#182230';
                    stroke = '#94a3b8';
                  } else if (b.material === 'skyscraper') {
                    fill = '#1d4ed8';
                    stroke = '#7dd3fc';
                  } else if (b.material === 'portalPanel') {
                    fill = '#e2e8f0';
                    stroke = '#38bdf8';
                  } else if (b.material === 'wallrun') {
                    fill = '#f97316';
                    stroke = '#fde047';
                  }

                  if (b.maxY > 14) opacity = 0.72;

                  return (
                    <rect
                      key={b.id}
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      fill={fill}
                      fillOpacity={opacity}
                      stroke={stroke}
                      strokeWidth="0.9"
                    />
                  );
                })}

                {/* Kinetic Jump Pads */}
                {WORLD_DEFINITION.jumpPads.map((jp) => (
                  <circle
                    key={jp.id}
                    cx={toSvgX(jp.x)}
                    cy={toSvgY(jp.z)}
                    r="4.2"
                    fill="#0ea5e9"
                    fillOpacity="0.45"
                    stroke="#38bdf8"
                    strokeWidth="1.2"
                  />
                ))}

                {/* Overhead Web-Swing Crane Anchors */}
                {WORLD_DEFINITION.anchors.map((a) => (
                  <g key={a.id} transform={`translate(${toSvgX(a.x)}, ${toSvgY(a.z)})`}>
                    <polygon points="0,-4 4,0 0,4 -4,0" fill="#f59e0b" stroke="#0b131c" strokeWidth="0.8" />
                  </g>
                ))}

                {/* Live Portals & Hostiles */}
                {hud.minimapBlips.map((blip, idx) => {
                  const bx = toSvgX(blip.x);
                  const by = toSvgY(blip.z);
                  if (blip.kind === 'bluePortal') {
                    return (
                      <circle
                        key={`bp-${idx}`}
                        cx={bx}
                        cy={by}
                        r="5.5"
                        fill="#0ea5e9"
                        stroke="#e0f2fe"
                        strokeWidth="1.6"
                      />
                    );
                  }
                  if (blip.kind === 'orangePortal') {
                    return (
                      <circle
                        key={`op-${idx}`}
                        cx={bx}
                        cy={by}
                        r="5.5"
                        fill="#f97316"
                        stroke="#ffedd5"
                        strokeWidth="1.6"
                      />
                    );
                  }
                  if (blip.kind === 'boss') {
                    return (
                      <g key={`boss-${idx}`} transform={`translate(${bx}, ${by})`}>
                        <circle r="8" fill="#ef4444" fillOpacity="0.35" stroke="#fde047" strokeWidth="1.8" />
                        <polygon points="0,-5.5 5.5,0 0,5.5 -5.5,0" fill="#ef4444" />
                      </g>
                    );
                  }
                  return (
                    <circle
                      key={`en-${idx}`}
                      cx={bx}
                      cy={by}
                      r="3.8"
                      fill="#f43f5e"
                      stroke="#0b131c"
                      strokeWidth="1"
                    />
                  );
                })}

                {/* Live Player Marker & Facing Cone */}
                <g transform={`translate(${playerSvgX}, ${playerSvgY}) rotate(${headingDeg})`}>
                  <path d="M 0 -20 L -11 -2 L 11 -2 Z" fill="#38bdf8" fillOpacity="0.22" />
                  <polygon points="0,-8 5.5,6 0,3 -5.5,6" fill="#f4f1ea" stroke="#0ea5e9" strokeWidth="1.4" />
                </g>
              </svg>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px] font-medium text-[#cbd5e1]">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-[#f4f1ea] border border-[#0ea5e9]" />
                <span>You</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-[#f59e0b] rotate-45" />
                <span>Crane</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-[#f97316]" />
                <span>Wall-Run</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-[#e2e8f0] border border-[#38bdf8]" />
                <span>Portal Wall</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#0ea5e9]" />
                <span>Jump Pad</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#f43f5e]" />
                <span>Hostile</span>
              </div>
            </div>
          </div>

          {/* Right: 5 Authoritative Sectors highlighted strictly by hud.sectorId (fixes D21) */}
          <div className="lg:col-span-6 flex flex-col gap-2">
            {WORLD_DEFINITION.sectors.map((sector) => {
              const isCurrent = hud.sectorId === sector.id;
              return (
                <div
                  key={sector.id}
                  className={`px-3.5 py-2.5 border transition-colors ${
                    isCurrent
                      ? 'bg-[#172637] border-[#0ea5e9]'
                      : 'bg-[#141f2d] border-[#f4f1ea]/12'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 mb-0.5">
                    <h3 className="font-display text-sm font-bold tracking-wider text-[#f4f1ea]">
                      {sector.name.toUpperCase()}
                      {isCurrent && (
                        <span className="ml-2 text-[10px] font-mono-hud text-[#38bdf8]">
                          [ACTIVE SECTOR]
                        </span>
                      )}
                    </h3>
                    <span className="font-mono-hud text-[11px] font-semibold text-[#fb923c]">
                      {sector.elevation}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#cbd5e1] leading-snug mb-1">{sector.summary}</p>
                  <p className="text-[11px] text-[#38bdf8] leading-snug">
                    <strong className="font-semibold text-[#7dd3fc]">Tactic:</strong> {sector.tactics}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
