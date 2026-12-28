import type { GameSettings, GraphicsPreset, SaveData } from './types';

export const SAVE_STORAGE_KEY = 'strandline_save_v4';
export const LEGACY_V3_STORAGE_KEY = 'strandline_save_v3';
export const LEGACY_BEST_SCORE_KEY = 'strandline_best_score_v2';

export interface GraphicsPresetProfile {
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  bloomStrength: number;
  portalRenderViews: boolean;
  portalTexSize: number;
  particleBudget: number;
  ambientDustVisible: boolean;
  lightShaftsVisible: boolean;
  foliageDensity: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsPreset, GraphicsPresetProfile> = {
  low: {
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 512,
    bloom: false,
    bloomStrength: 0,
    portalRenderViews: false,
    portalTexSize: 128,
    particleBudget: 120,
    ambientDustVisible: false,
    lightShaftsVisible: false,
    foliageDensity: 0.45,
  },
  medium: {
    maxPixelRatio: 1.35,
    shadows: true,
    shadowMapSize: 1024,
    bloom: false,
    bloomStrength: 0,
    portalRenderViews: true,
    portalTexSize: 256,
    particleBudget: 240,
    ambientDustVisible: true,
    lightShaftsVisible: true,
    foliageDensity: 0.75,
  },
  high: {
    maxPixelRatio: 1.75,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    bloomStrength: 0.22,
    portalRenderViews: true,
    portalTexSize: 384,
    particleBudget: 340,
    ambientDustVisible: true,
    lightShaftsVisible: true,
    foliageDensity: 1.0,
  },
  ultra: {
    maxPixelRatio: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    bloomStrength: 0.28,
    portalRenderViews: true,
    portalTexSize: 512,
    particleBudget: 420,
    ambientDustVisible: true,
    lightShaftsVisible: true,
    foliageDensity: 1.0,
  },
};

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsPreset: 'high',
  resolutionScale: 1.0,
  exposure: 0.94,
  bloomIntensity: 0.65,
  fov: 82,
  mouseSensitivity: 1.0,
  invertY: false,
  gamepadSensitivity: 1.4,
  gamepadDeadzone: 0.14,
  masterVolume: 0.85,
  musicVolume: 0.55,
  sfxVolume: 0.9,
  ambientVolume: 0.65,
  cameraShake: 1.0,
  reducedMotion: false,
  showPerfStats: false,
  portalRenderViews: true,
};

export const DEFAULT_SAVE_DATA: SaveData = {
  version: 4,
  bestScore: 0,
  bestClearTime: null,
  trainingCompleted: false,
  totalRuns: 0,
  victories: 0,
  settings: { ...DEFAULT_SETTINGS },
};

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function sanitizePreset(v: unknown): GraphicsPreset {
  if (v === 'low' || v === 'medium' || v === 'high' || v === 'ultra') return v;
  return DEFAULT_SETTINGS.graphicsPreset;
}

export function sanitizeSettings(raw: Partial<GameSettings> | null | undefined): GameSettings {
  const r = raw ?? {};
  return {
    graphicsPreset: sanitizePreset(r.graphicsPreset),
    resolutionScale: clampNum(r.resolutionScale, 0.5, 1.0, DEFAULT_SETTINGS.resolutionScale),
    exposure: clampNum(r.exposure, 0.6, 1.35, DEFAULT_SETTINGS.exposure),
    bloomIntensity: clampNum(r.bloomIntensity, 0, 1.0, DEFAULT_SETTINGS.bloomIntensity),
    fov: clampNum(r.fov, 70, 105, DEFAULT_SETTINGS.fov),
    mouseSensitivity: clampNum(r.mouseSensitivity, 0.3, 2.5, DEFAULT_SETTINGS.mouseSensitivity),
    invertY: typeof r.invertY === 'boolean' ? r.invertY : DEFAULT_SETTINGS.invertY,
    gamepadSensitivity: clampNum(r.gamepadSensitivity, 0.5, 3.0, DEFAULT_SETTINGS.gamepadSensitivity),
    gamepadDeadzone: clampNum(r.gamepadDeadzone, 0.05, 0.35, DEFAULT_SETTINGS.gamepadDeadzone),
    masterVolume: clampNum(r.masterVolume, 0, 1, DEFAULT_SETTINGS.masterVolume),
    musicVolume: clampNum(r.musicVolume, 0, 1, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: clampNum(r.sfxVolume, 0, 1, DEFAULT_SETTINGS.sfxVolume),
    ambientVolume: clampNum(r.ambientVolume, 0, 1, DEFAULT_SETTINGS.ambientVolume),
    cameraShake: clampNum(r.cameraShake, 0, 1, DEFAULT_SETTINGS.cameraShake),
    reducedMotion: typeof r.reducedMotion === 'boolean' ? r.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
    showPerfStats: typeof r.showPerfStats === 'boolean' ? r.showPerfStats : DEFAULT_SETTINGS.showPerfStats,
    portalRenderViews:
      typeof r.portalRenderViews === 'boolean'
        ? r.portalRenderViews
        : DEFAULT_SETTINGS.portalRenderViews,
  };
}

/**
 * Loads SaveData (v4) with seamless migration from v3 and legacy v2 best-score keys,
 * handling missing or corrupted storage gracefully.
 */
export function loadSaveData(storage?: Pick<Storage, 'getItem'> | null): SaveData {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) {
    return { ...DEFAULT_SAVE_DATA, settings: { ...DEFAULT_SETTINGS } };
  }

  let legacyBest = 0;
  try {
    const legacy = store.getItem(LEGACY_BEST_SCORE_KEY);
    if (legacy) legacyBest = Math.max(0, parseInt(legacy, 10) || 0);
  } catch {
    legacyBest = 0;
  }

  const readJson = (key: string): Partial<SaveData> | null => {
    try {
      const raw = store.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Partial<SaveData>) : null;
    } catch {
      return null;
    }
  };

  // Prefer v4; gracefully migrate from v3 if v4 is absent or corrupted
  const parsed = readJson(SAVE_STORAGE_KEY) ?? readJson(LEGACY_V3_STORAGE_KEY);
  if (!parsed) {
    return {
      ...DEFAULT_SAVE_DATA,
      bestScore: legacyBest,
      settings: { ...DEFAULT_SETTINGS },
    };
  }

  const bestScore = Math.max(legacyBest, clampNum(parsed.bestScore, 0, 99_999_999, 0));
  const bestClearTime =
    typeof parsed.bestClearTime === 'number' &&
    Number.isFinite(parsed.bestClearTime) &&
    parsed.bestClearTime > 0
      ? Math.round(parsed.bestClearTime)
      : null;

  return {
    version: 4,
    bestScore: Math.round(bestScore),
    bestClearTime,
    trainingCompleted: Boolean(parsed.trainingCompleted),
    totalRuns: Math.round(clampNum(parsed.totalRuns, 0, 1_000_000, 0)),
    victories: Math.round(clampNum(parsed.victories, 0, 1_000_000, 0)),
    settings: sanitizeSettings(parsed.settings),
  };
}

export function persistSaveData(
  data: SaveData,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return;
  try {
    const payload: SaveData = { ...data, version: 4 };
    store.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
    store.setItem(LEGACY_BEST_SCORE_KEY, String(payload.bestScore));
  } catch {
    // Ignore storage quota or private-browsing errors cleanly
  }
}
