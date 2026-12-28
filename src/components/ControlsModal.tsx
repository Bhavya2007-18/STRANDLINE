import React, { useState } from 'react';

interface ControlsModalProps {
  initialTab?: 'controls' | 'credits';
  onClose: () => void;
}

const KB_ROWS: [string, string][] = [
  ['Move / Strafe', 'W A S D  or  ↑ / ↓'],
  ['Aim / Look', 'Mouse (Pointer Lock / Drag)  or  ← / →'],
  ['Sprint', 'Shift'],
  ['Power Slide / Air Dive', 'C  or  Ctrl'],
  ['Jump / Double Jump / Wall-Kick / Swing Launch', 'Space'],
  ['Web-Swing Grapple (hold)', 'Right-Click  or  E'],
  ['Fire Kinetic Carbine', 'Left-Click  or  J'],
  ['Reload (24-Round Mag)', 'R'],
  ['Blue Portal / Orange Portal', 'Q (Blue)  ·  F or Middle-Click (Orange)'],
  ['Tactical Map Blueprint', 'Tab'],
  ['Skip Training / Cinematic', 'T  (or Space during cinematic)'],
  ['Pause / Mute Audio', 'P or Esc  ·  M'],
];

const GP_ROWS: [string, string][] = [
  ['Move / Look', 'Left Stick  /  Right Stick'],
  ['Sprint Toggle', 'L3 (Press Left Stick)'],
  ['Jump / Wall-Kick / Launch', 'A'],
  ['Power Slide / Air Dive', 'B'],
  ['Reload Carbine', 'X'],
  ['Skip Training / Cinematic', 'Y'],
  ['Blue Portal / Orange Portal', 'LB  /  RB'],
  ['Web-Swing (hold)', 'LT'],
  ['Fire Kinetic Carbine', 'RT'],
  ['Tactical Map / Pause', 'View (Back)  /  Menu (Start)'],
];

export const ControlsModal: React.FC<ControlsModalProps> = ({
  initialTab = 'controls',
  onClose,
}) => {
  const [tab, setTab] = useState<'controls' | 'credits'>(initialTab);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#080f17]/84 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Controls and Credits"
    >
      <div className="hud-chamfer w-full max-w-3xl bg-[#101924] border border-[#f4f1ea]/22 p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex gap-1.5 mb-4">
          <div className="h-1 flex-1 bg-[#0ea5e9]" />
          <div className="h-1 flex-1 bg-[#f97316]" />
        </div>

        <div className="flex items-center justify-between gap-4 pb-3 mb-4 border-b border-[#f4f1ea]/14">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('controls')}
              className={`font-display text-sm font-bold tracking-wider px-4 py-1.5 border cursor-pointer ${
                tab === 'controls'
                  ? 'bg-[#0ea5e9]/20 border-[#38bdf8] text-[#f4f1ea]'
                  : 'bg-[#152130] border-[#f4f1ea]/12 text-[#94a3b8]'
              }`}
            >
              CONTROLS
            </button>
            <button
              type="button"
              onClick={() => setTab('credits')}
              className={`font-display text-sm font-bold tracking-wider px-4 py-1.5 border cursor-pointer ${
                tab === 'credits'
                  ? 'bg-[#f97316]/20 border-[#f97316] text-[#f4f1ea]'
                  : 'bg-[#152130] border-[#f4f1ea]/12 text-[#94a3b8]'
              }`}
            >
              CREDITS & TECH
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="hud-chamfer-sm bg-[#1d2b3b] hover:bg-[#f97316] hover:text-[#0d151e] text-[#f4f1ea] font-display font-bold text-xs tracking-wider px-4 py-2 transition-colors cursor-pointer"
          >
            CLOSE
          </button>
        </div>

        {tab === 'controls' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#131e2b] border border-[#f4f1ea]/10 p-3.5">
              <h3 className="font-display text-sm font-bold tracking-widest text-[#38bdf8] mb-2.5">
                KEYBOARD & MOUSE
              </h3>
              <div className="space-y-1.5">
                {KB_ROWS.map(([action, bind]) => (
                  <div
                    key={action}
                    className="flex items-baseline justify-between gap-2 text-xs border-b border-[#f4f1ea]/6 pb-1"
                  >
                    <span className="text-[#cbd5e1]">{action}</span>
                    <span className="font-mono-hud text-[11px] font-bold text-[#fb923c] text-right">
                      {bind}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#131e2b] border border-[#f4f1ea]/10 p-3.5">
              <h3 className="font-display text-sm font-bold tracking-widest text-[#fb923c] mb-2.5">
                XBOX-COMPATIBLE GAMEPAD
              </h3>
              <div className="space-y-1.5">
                {GP_ROWS.map(([action, bind]) => (
                  <div
                    key={action}
                    className="flex items-baseline justify-between gap-2 text-xs border-b border-[#f4f1ea]/6 pb-1"
                  >
                    <span className="text-[#cbd5e1]">{action}</span>
                    <span className="font-mono-hud text-[11px] font-bold text-[#38bdf8] text-right">
                      {bind}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-[#94a3b8] leading-snug">
                Connect any standard XInput/Gamepad controller and press a button to activate.
                Adjust stick sensitivity and deadzone in Settings.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-sm text-[#cbd5e1]">
            <div className="bg-[#131e2b] border border-[#f4f1ea]/10 p-4">
              <h3 className="font-display text-lg font-bold tracking-wider text-[#f4f1ea] mb-1">
                STRANDLINE — KINETIC GRAPPLE & PORTAL ARENA
              </h3>
              <p className="text-xs text-[#94a3b8] leading-relaxed">
                A standalone browser-native 3D first-person kinetic parkour shooter. All 3D
                architecture, PBR normal/roughness textures, live rendered portal views, enemy &
                boss models, VFX, ambient soundscapes, and adaptive music are generated locally
                in-browser with zero backend dependencies.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="bg-[#131e2b] border border-[#f4f1ea]/10 p-3.5">
                <div className="font-display font-bold tracking-widest text-[#38bdf8] mb-1.5">
                  CORE ENGINE & GRAPHICS
                </div>
                <ul className="space-y-1 text-[#cbd5e1]">
                  <li>· Three.js WebGL2 PBR + ACES Filmic</li>
                  <li>· Selective HDR UnrealBloom + MSAA</li>
                  <li>· Live Dual-Portal RenderTarget Views</li>
                  <li>· 120 Hz Deterministic Fixed-Timestep Physics</li>
                </ul>
              </div>
              <div className="bg-[#131e2b] border border-[#f4f1ea]/10 p-3.5">
                <div className="font-display font-bold tracking-widest text-[#fb923c] mb-1.5">
                  AUDIO & INTERFACE
                </div>
                <ul className="space-y-1 text-[#cbd5e1]">
                  <li>· Procedural Web Audio SFX & Wind/Turbine Ambience</li>
                  <li>· 4-State Adaptive Synthesized Soundtrack</li>
                  <li>· React 19 + TypeScript + Tailwind CSS v4</li>
                  <li>· Original procedural assets (see ASSET_LICENSES.md)</li>
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
