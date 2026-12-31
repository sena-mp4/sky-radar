/**
 * Typed non-sensitive UI preferences state with graceful localStorage persistence
 * (used by Slices 2–6: ASCII shader presets, Bloom, layers, camera, audio, quality).
 */

export type VisualPreset = 'dark-ascii-rpg' | 'tactical-radar' | 'subtle-glyphs';
export type QualityProfile = 'ultra' | 'high' | 'balanced';

export interface LayerPreferences {
  stars: boolean;
  milkyWay: boolean;
  orbits: boolean;
  asteroids: boolean;
  labels: boolean;
  satellites: boolean;
  atmosphere: boolean;
  grid: boolean;
}

export interface CameraPreferences {
  sensitivity: number;
  invertY: boolean;
  autoTilt: boolean;
}

export interface AudioPreferences {
  master: number;
  ambient: number;
  sfx: number;
}

export interface AppPreferences {
  version: 1;
  visualPreset: VisualPreset;
  asciiIntensity: number; // 0..1
  bloomStrength: number; // 0..2
  quality: QualityProfile;
  layers: LayerPreferences;
  camera: CameraPreferences;
  audio: AudioPreferences;
}

export const PREFERENCES_STORAGE_KEY = 'sky-radar.preferences.v1';

export const DEFAULT_PREFERENCES: AppPreferences = {
  version: 1,
  visualPreset: 'dark-ascii-rpg',
  asciiIntensity: 0.72,
  bloomStrength: 0.65,
  quality: 'high',
  layers: {
    stars: true,
    milkyWay: true,
    orbits: true,
    asteroids: true,
    labels: true,
    satellites: true,
    atmosphere: true,
    grid: false,
  },
  camera: {
    sensitivity: 1.0,
    invertY: false,
    autoTilt: true,
  },
  audio: {
    master: 0.6,
    ambient: 0.4,
    sfx: 0.5,
  },
};

export interface KeyValueStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function clampUnit(value: unknown, fallback: number, max = 1): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(max, n));
}

function resolveStorage(override?: KeyValueStorageLike | null): KeyValueStorageLike | null {
  if (override !== undefined) return override;
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function sanitizePreferences(raw: unknown): AppPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return structuredClone(DEFAULT_PREFERENCES);
  }
  const r = raw as Record<string, unknown>;
  const layersRaw = (r.layers && typeof r.layers === 'object' ? r.layers : {}) as Record<string, unknown>;
  const cameraRaw = (r.camera && typeof r.camera === 'object' ? r.camera : {}) as Record<string, unknown>;
  const audioRaw = (r.audio && typeof r.audio === 'object' ? r.audio : {}) as Record<string, unknown>;

  const visualPreset: VisualPreset =
    r.visualPreset === 'tactical-radar' || r.visualPreset === 'subtle-glyphs'
      ? r.visualPreset
      : 'dark-ascii-rpg';

  const quality: QualityProfile =
    r.quality === 'ultra' || r.quality === 'balanced' ? r.quality : 'high';

  const sens = Number(cameraRaw.sensitivity);
  return {
    version: 1,
    visualPreset,
    asciiIntensity: clampUnit(r.asciiIntensity, DEFAULT_PREFERENCES.asciiIntensity, 1),
    bloomStrength: clampUnit(r.bloomStrength, DEFAULT_PREFERENCES.bloomStrength, 2),
    quality,
    layers: {
      stars: typeof layersRaw.stars === 'boolean' ? layersRaw.stars : DEFAULT_PREFERENCES.layers.stars,
      milkyWay: typeof layersRaw.milkyWay === 'boolean' ? layersRaw.milkyWay : DEFAULT_PREFERENCES.layers.milkyWay,
      orbits: typeof layersRaw.orbits === 'boolean' ? layersRaw.orbits : DEFAULT_PREFERENCES.layers.orbits,
      asteroids: typeof layersRaw.asteroids === 'boolean' ? layersRaw.asteroids : DEFAULT_PREFERENCES.layers.asteroids,
      labels: typeof layersRaw.labels === 'boolean' ? layersRaw.labels : DEFAULT_PREFERENCES.layers.labels,
      satellites: typeof layersRaw.satellites === 'boolean' ? layersRaw.satellites : DEFAULT_PREFERENCES.layers.satellites,
      atmosphere: typeof layersRaw.atmosphere === 'boolean' ? layersRaw.atmosphere : DEFAULT_PREFERENCES.layers.atmosphere,
      grid: typeof layersRaw.grid === 'boolean' ? layersRaw.grid : DEFAULT_PREFERENCES.layers.grid,
    },
    camera: {
      sensitivity: Number.isFinite(sens) ? Math.max(0.2, Math.min(3.0, sens)) : DEFAULT_PREFERENCES.camera.sensitivity,
      invertY: typeof cameraRaw.invertY === 'boolean' ? cameraRaw.invertY : DEFAULT_PREFERENCES.camera.invertY,
      autoTilt: typeof cameraRaw.autoTilt === 'boolean' ? cameraRaw.autoTilt : DEFAULT_PREFERENCES.camera.autoTilt,
    },
    audio: {
      master: clampUnit(audioRaw.master, DEFAULT_PREFERENCES.audio.master, 1),
      ambient: clampUnit(audioRaw.ambient, DEFAULT_PREFERENCES.audio.ambient, 1),
      sfx: clampUnit(audioRaw.sfx, DEFAULT_PREFERENCES.audio.sfx, 1),
    },
  };
}

export function loadPreferences(storage?: KeyValueStorageLike | null): AppPreferences {
  const store = resolveStorage(storage);
  if (!store) return structuredClone(DEFAULT_PREFERENCES);
  try {
    const raw = store.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_PREFERENCES);
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_PREFERENCES);
  }
}

export function savePreferences(
  prefs: AppPreferences,
  storage?: KeyValueStorageLike | null,
): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(sanitizePreferences(prefs)));
    return true;
  } catch {
    return false;
  }
}
