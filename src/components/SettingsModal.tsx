import React, { useState } from 'react';
import { DEFAULT_SETTINGS } from '../game/storage';
import type { GameSettings, GraphicsPreset } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  isFullscreen: boolean;
  onChange: (partial: Partial<GameSettings>) => void;
  onToggleFullscreen: () => void;
  onClose: () => void;
}

type SettingsTab = 'graphics' | 'controls' | 'audio' | 'accessibility';

const PRESETS: { id: GraphicsPreset; label: string; desc: string }[] = [
  { id: 'low', label: 'LOW', desc: 'Max FPS · No shadows/bloom · Vortex portals' },
  { id: 'medium', label: 'MEDIUM', desc: '1024px shadows · Live portal views' },
  { id: 'high', label: 'HIGH', desc: '2048px shadows · HDR Bloom · Live portals' },
  { id: 'ultra', label: 'ULTRA', desc: 'Full DPR · Peak HDR Bloom · 512px portals' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  isFullscreen,
  onChange,
  onToggleFullscreen,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>('graphics');

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#080f17]/84 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Game Settings"
    >
      <div className="hud-chamfer w-full max-w-2xl bg-[#101924] border border-[#f4f1ea]/22 p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex gap-1.5 mb-4">
          <div className="h-1 flex-1 bg-[#0ea5e9]" />
          <div className="h-1 flex-1 bg-[#f97316]" />
        </div>

        <div className="flex items-center justify-between gap-4 pb-3 mb-4 border-b border-[#f4f1ea]/14">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wider text-[#f4f1ea]">
              SYSTEM CONFIGURATION
            </h2>
            <p className="text-xs text-[#94a3b8]">
              Changes apply live and save automatically to this browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="hud-chamfer-sm bg-[#1d2b3b] hover:bg-[#f97316] hover:text-[#0d151e] text-[#f4f1ea] font-display font-bold text-xs tracking-wider px-4 py-2 transition-colors cursor-pointer"
          >
            CLOSE
          </button>
        </div>

        {/* Category Tabs */}
        <div className="grid grid-cols-4 gap-1.5 mb-5">
          {(['graphics', 'controls', 'audio', 'accessibility'] as SettingsTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`font-display text-xs sm:text-sm font-bold tracking-wider py-2 border transition-colors cursor-pointer ${
                tab === t
                  ? 'bg-[#0ea5e9]/20 border-[#38bdf8] text-[#f4f1ea]'
                  : 'bg-[#152130] border-[#f4f1ea]/12 text-[#94a3b8] hover:text-[#f4f1ea]'
              }`}
            >
              {t.toUpperCase()}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="space-y-4">
          {tab === 'graphics' && (
            <>
              <div>
                <div className="text-xs font-display font-bold tracking-widest text-[#cbd5e1] mb-2">
                  GRAPHICS QUALITY PRESET
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onChange({ graphicsPreset: p.id })}
                      className={`p-2.5 text-left border transition-colors cursor-pointer ${
                        settings.graphicsPreset === p.id
                          ? 'bg-[#f97316]/18 border-[#f97316] text-[#f4f1ea]'
                          : 'bg-[#152130] border-[#f4f1ea]/12 text-[#94a3b8] hover:border-[#f4f1ea]/35'
                      }`}
                    >
                      <div className="font-display font-bold text-sm tracking-wider">{p.label}</div>
                      <div className="text-[10px] leading-tight text-[#cbd5e1]/80 mt-0.5">
                        {p.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <SliderRow
                label="RESOLUTION SCALE"
                valueText={`${Math.round(settings.resolutionScale * 100)}%`}
                min={0.5}
                max={1.0}
                step={0.05}
                value={settings.resolutionScale}
                onChange={(v) => onChange({ resolutionScale: v })}
              />

              <SliderRow
                label="LIGHTING EXPOSURE"
                valueText={`${settings.exposure.toFixed(2)}×`}
                min={0.6}
                max={1.35}
                step={0.05}
                value={settings.exposure}
                onChange={(v) => onChange({ exposure: v })}
              />

              <SliderRow
                label="BLOOM & GLARE INTENSITY"
                valueText={`${Math.round(settings.bloomIntensity * 100)}%`}
                min={0}
                max={1.0}
                step={0.05}
                value={settings.bloomIntensity}
                onChange={(v) => onChange({ bloomIntensity: v })}
              />

              <SliderRow
                label="BASE FIELD OF VIEW"
                valueText={`${Math.round(settings.fov)}°`}
                min={70}
                max={105}
                step={1}
                value={settings.fov}
                onChange={(v) => onChange({ fov: v })}
              />

              <ToggleRow
                label="LIVE RENDERED PORTAL VIEWS"
                desc="Renders real-time destination cameras inside Blue & Orange portals (Medium+ presets)."
                checked={settings.portalRenderViews}
                onChange={(v) => onChange({ portalRenderViews: v })}
              />

              <ToggleRow
                label="PERFORMANCE TELEMETRY HUD"
                desc="Displays live FPS, CPU frame time, draw calls, triangles, and active particle count."
                checked={settings.showPerfStats}
                onChange={(v) => onChange({ showPerfStats: v })}
              />

              <div className="flex items-center justify-between bg-[#14202e] border border-[#f4f1ea]/10 px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-display font-bold tracking-wider text-[#f4f1ea]">
                    DISPLAY MODE
                  </div>
                  <div className="text-[11px] text-[#94a3b8]">
                    Toggle borderless browser fullscreen.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="hud-chamfer-sm bg-[#1e2f42] hover:bg-[#0ea5e9] hover:text-[#0b131c] text-[#f4f1ea] font-display font-bold text-xs tracking-wider px-4 py-1.5 transition-colors cursor-pointer"
                >
                  {isFullscreen ? 'EXIT FULLSCREEN' : 'ENTER FULLSCREEN'}
                </button>
              </div>
            </>
          )}

          {tab === 'controls' && (
            <>
              <SliderRow
                label="MOUSE SENSITIVITY"
                valueText={`${settings.mouseSensitivity.toFixed(2)}×`}
                min={0.3}
                max={2.5}
                step={0.05}
                value={settings.mouseSensitivity}
                onChange={(v) => onChange({ mouseSensitivity: v })}
              />

              <ToggleRow
                label="INVERT LOOK Y-AXIS"
                desc="Inverts vertical pitch for both mouse and controller right stick."
                checked={settings.invertY}
                onChange={(v) => onChange({ invertY: v })}
              />

              <SliderRow
                label="GAMEPAD LOOK SENSITIVITY"
                valueText={`${settings.gamepadSensitivity.toFixed(2)}×`}
                min={0.5}
                max={3.0}
                step={0.1}
                value={settings.gamepadSensitivity}
                onChange={(v) => onChange({ gamepadSensitivity: v })}
              />

              <SliderRow
                label="GAMEPAD STICK DEADZONE"
                valueText={`${Math.round(settings.gamepadDeadzone * 100)}%`}
                min={0.05}
                max={0.35}
                step={0.01}
                value={settings.gamepadDeadzone}
                onChange={(v) => onChange({ gamepadDeadzone: v })}
              />
            </>
          )}

          {tab === 'audio' && (
            <>
              <SliderRow
                label="MASTER VOLUME"
                valueText={`${Math.round(settings.masterVolume * 100)}%`}
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(v) => onChange({ masterVolume: v })}
              />

              <SliderRow
                label="DYNAMIC SOUNDTRACK"
                valueText={`${Math.round(settings.musicVolume * 100)}%`}
                min={0}
                max={1}
                step={0.05}
                value={settings.musicVolume}
                onChange={(v) => onChange({ musicVolume: v })}
              />

              <SliderRow
                label="COMBAT & MOVEMENT SFX"
                valueText={`${Math.round(settings.sfxVolume * 100)}%`}
                min={0}
                max={1}
                step={0.05}
                value={settings.sfxVolume}
                onChange={(v) => onChange({ sfxVolume: v })}
              />

              <SliderRow
                label="CITADEL AMBIENCE (WIND & TURBINES)"
                valueText={`${Math.round(settings.ambientVolume * 100)}%`}
                min={0}
                max={1}
                step={0.05}
                value={settings.ambientVolume}
                onChange={(v) => onChange({ ambientVolume: v })}
              />
            </>
          )}

          {tab === 'accessibility' && (
            <>
              <SliderRow
                label="CAMERA SHAKE INTENSITY"
                valueText={`${Math.round(settings.cameraShake * 100)}%`}
                min={0}
                max={1}
                step={0.05}
                value={settings.cameraShake}
                onChange={(v) => onChange({ cameraShake: v })}
              />

              <ToggleRow
                label="REDUCED MOTION & FLASH DAMPING"
                desc="Dampens FOV surges, weapon bob, Dutch camera roll, recoil kick, and hit flashes."
                checked={settings.reducedMotion}
                onChange={(v) => onChange({ reducedMotion: v })}
              />
            </>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 pt-3 border-t border-[#f4f1ea]/12 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_SETTINGS })}
            className="text-xs font-display font-semibold tracking-wider text-[#94a3b8] hover:text-[#fb923c] transition-colors cursor-pointer"
          >
            RESET TO DEFAULTS
          </button>
          <button
            type="button"
            onClick={onClose}
            className="hud-chamfer-sm bg-[#f97316] hover:bg-[#fb923c] text-[#0d151e] font-display font-bold text-sm tracking-wider px-6 py-2 transition-colors cursor-pointer"
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );
};

interface SliderRowProps {
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
}) => (
  <div className="bg-[#14202e] border border-[#f4f1ea]/10 px-3.5 py-2.5">
    <div className="flex items-center justify-between mb-1.5">
      <span className="text-xs font-display font-bold tracking-wider text-[#f4f1ea]">{label}</span>
      <span className="font-mono-hud text-xs font-bold text-[#38bdf8]">{valueText}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full accent-[#f97316] cursor-pointer"
    />
  </div>
);

interface ToggleRowProps {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, desc, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4 bg-[#14202e] border border-[#f4f1ea]/10 px-3.5 py-2.5">
    <div>
      <div className="text-xs font-display font-bold tracking-wider text-[#f4f1ea]">{label}</div>
      <div className="text-[11px] text-[#94a3b8]">{desc}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`shrink-0 px-3.5 py-1 font-mono-hud text-xs font-bold border transition-colors cursor-pointer ${
        checked
          ? 'bg-[#0ea5e9]/25 border-[#38bdf8] text-[#38bdf8]'
          : 'bg-[#1b2837] border-[#f4f1ea]/18 text-[#94a3b8]'
      }`}
    >
      {checked ? 'ON' : 'OFF'}
    </button>
  </div>
);
