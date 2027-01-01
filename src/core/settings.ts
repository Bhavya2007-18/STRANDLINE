export type Quality = 'auto' | 'low' | 'medium' | 'high';
export interface Settings {
  sensitivity: number; fov: number; invertY: boolean; swingToggle: boolean; quality: Quality;
  master: number; music: number; effects: number; reducedMotion: boolean; showFps: boolean; tips: boolean;
}
export interface Career { matches: number; wins: number; kos: number; downs: number; bestKos: number; threaded: number }
export interface Save { settings: Settings; career: Career; last: { map: string; mode: string; difficulty: string } }

const KEY = 'strandline_5v5_v1';
export const DEFAULTS: Save = {
  settings: { sensitivity: 1, fov: 95, invertY: false, swingToggle: false, quality: 'auto', master: 0.8, music: 0.5, effects: 0.9, reducedMotion: false, showFps: false, tips: true },
  career: { matches: 0, wins: 0, kos: 0, downs: 0, bestKos: 0, threaded: 0 },
  last: { map: 'loomworks', mode: 'skirmish', difficulty: 'standard' },
};
const LIMITS: Partial<Record<keyof Settings, [number, number]>> = { sensitivity: [0.1, 4], fov: [70, 120], master: [0, 1], music: [0, 1], effects: [0, 1] };

/** Accepts only known keys of the right type and range, so a damaged save can never break the game. */
export function readSave(raw: string | null): Save {
  const out: Save = structuredClone(DEFAULTS);
  let data: unknown;
  try { data = JSON.parse(raw ?? 'null'); } catch { return out; }
  if (!data || typeof data !== 'object') return out;
  for (const part of ['settings', 'career', 'last'] as const) {
    const from = (data as Record<string, unknown>)[part]; if (!from || typeof from !== 'object') continue;
    const to = out[part] as unknown as Record<string, unknown>;
    for (const k of Object.keys(to)) {
      const v = (from as Record<string, unknown>)[k]; if (typeof v !== typeof to[k] || (typeof v === 'number' && !Number.isFinite(v))) continue;
      const lim = part === 'settings' ? LIMITS[k as keyof Settings] : undefined;
      to[k] = lim ? Math.min(lim[1], Math.max(lim[0], v as number)) : part === 'career' ? Math.max(0, Math.floor(v as number)) : v;
    }
  }
  if (!['auto', 'low', 'medium', 'high'].includes(out.settings.quality)) out.settings.quality = 'auto';
  return out;
}
export function loadSave(): Save { try { return readSave(localStorage.getItem(KEY)); } catch { return structuredClone(DEFAULTS); } }
export function storeSave(s: Save): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private browsing: play on without saving */ } }
