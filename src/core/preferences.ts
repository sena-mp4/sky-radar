/**
 * Typed non-sensitive UI, granular graphics/performance, camera, and audio preferences
 * with backward-compatible localStorage persistence. Zero Three.js or DOM imports.
 */

export type VisualPreset = 'dark-ascii-rpg' | 'tactical-radar' | 'subtle-glyphs';
export type QualityProfile = 'ultra' | 'high' | 'balanced' | 'lite';
export type BlackHoleStepPreset = 16 | 28 | 48 | 76;
export type MaxDprPreset = 1.0 | 1.5 | 2.0;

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
  zoomSensitivity: number;
  damping: number;
  invertY: boolean;
  autoTilt: boolean;
}

export interface AudioPreferences {
  enabled: boolean;
  ambientVolume: number;
  signatureVolume: number;
  uiVolume: number;
}

export interface QualityPresetPatch {
  renderScale: number;
  maxDpr: MaxDprPreset;
  blackHoleSteps: BlackHoleStepPreset;
  milkyWayDensity: number;
  bloomEnabled: boolean;
  bloomStrength: number;
  nebulaeEnabled: boolean;
  starFlaresEnabled: boolean;
  earthTilesEnabled: boolean;
  atmosphereEnabled: boolean;
  vfxEnabled: boolean;
  aurorasEnabled: boolean;
  viewConeCulling: boolean;
}

export interface AppPreferences {
  version: 1;
  visualPreset: VisualPreset;
  asciiIntensity: number; // 0..1
  asciiCellScale: number; // 0.7..1.5
  bloomStrength: number; // 0..1.8
  bloomEnabled: boolean;
  starBrightness: number; // 0.5..1.8
  quality: QualityProfile;
  renderScale: number; // 0.5..1.0
  maxDpr: MaxDprPreset;
  blackHoleSteps: BlackHoleStepPreset;
  milkyWayDensity: number; // 0.15..1.0
  nebulaeEnabled: boolean;
  starFlaresEnabled: boolean;
  earthTilesEnabled: boolean;
  atmosphereEnabled: boolean;
  vfxEnabled: boolean;
  aurorasEnabled: boolean;
  viewConeCulling: boolean;
  spaceWeatherEnabled: boolean;
  showFps: boolean;
  layers: LayerPreferences;
  camera: CameraPreferences;
  audio: AudioPreferences;
}

export const PREFERENCES_STORAGE_KEY = 'sky-radar.preferences.v1';

export const QUALITY_PRESET_PATCHES: Readonly<Record<QualityProfile, QualityPresetPatch>> = {
  ultra: {
    renderScale: 1.0,
    maxDpr: 2.0,
    blackHoleSteps: 76,
    milkyWayDensity: 1.0,
    bloomEnabled: true,
    bloomStrength: 0.78,
    nebulaeEnabled: true,
    starFlaresEnabled: true,
    earthTilesEnabled: true,
    atmosphereEnabled: true,
    vfxEnabled: true,
    aurorasEnabled: true,
    viewConeCulling: true,
  },
  high: {
    renderScale: 0.9,
    maxDpr: 1.5,
    blackHoleSteps: 48,
    milkyWayDensity: 0.75,
    bloomEnabled: true,
    bloomStrength: 0.65,
    nebulaeEnabled: true,
    starFlaresEnabled: true,
    earthTilesEnabled: true,
    atmosphereEnabled: true,
    vfxEnabled: true,
    aurorasEnabled: true,
    viewConeCulling: true,
  },
  balanced: {
    renderScale: 0.75,
    maxDpr: 1.0,
    blackHoleSteps: 28,
    milkyWayDensity: 0.45,
    bloomEnabled: true,
    bloomStrength: 0.42,
    nebulaeEnabled: true,
    starFlaresEnabled: false,
    earthTilesEnabled: true,
    atmosphereEnabled: true,
    vfxEnabled: false,
    aurorasEnabled: true,
    viewConeCulling: true,
  },
  lite: {
    renderScale: 0.6,
    maxDpr: 1.0,
    blackHoleSteps: 16,
    milkyWayDensity: 0.2,
    bloomEnabled: false,
    bloomStrength: 0.0,
    nebulaeEnabled: false,
    starFlaresEnabled: false,
    earthTilesEnabled: false,
    atmosphereEnabled: false,
    vfxEnabled: false,
    aurorasEnabled: false,
    viewConeCulling: true,
  },
};

export const VISUAL_PRESET_PATCHES: Readonly<
  Record<VisualPreset, { asciiIntensity: number; bloomStrength: number }>
> = {
  'dark-ascii-rpg': { asciiIntensity: 0.72, bloomStrength: 0.65 },
  'tactical-radar': { asciiIntensity: 0.88, bloomStrength: 0.55 },
  'subtle-glyphs': { asciiIntensity: 0.42, bloomStrength: 0.48 },
};

export const DEFAULT_PREFERENCES: AppPreferences = {
  version: 1,
  visualPreset: 'dark-ascii-rpg',
  asciiIntensity: 0.72,
  asciiCellScale: 1.0,
  bloomStrength: 0.65,
  bloomEnabled: true,
  starBrightness: 1.0,
  quality: 'high',
  renderScale: 0.9,
  maxDpr: 1.5,
  blackHoleSteps: 48,
  milkyWayDensity: 0.75,
  nebulaeEnabled: true,
  starFlaresEnabled: true,
  earthTilesEnabled: true,
  atmosphereEnabled: true,
  vfxEnabled: true,
  aurorasEnabled: true,
  viewConeCulling: true,
  spaceWeatherEnabled: true,
  showFps: false,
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
    zoomSensitivity: 1.0,
    damping: 1.0,
    invertY: false,
    autoTilt: true,
  },
  audio: {
    enabled: false,
    ambientVolume: 0.45,
    signatureVolume: 0.45,
    uiVolume: 0.35,
  },
};

export interface KeyValueStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function clampRange(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function snapBlackHoleSteps(value: unknown, fallback: BlackHoleStepPreset): BlackHoleStepPreset {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n <= 22) return 16;
  if (n <= 38) return 28;
  if (n <= 62) return 48;
  return 76;
}

function snapMaxDpr(value: unknown, fallback: MaxDprPreset): MaxDprPreset {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n <= 1.25) return 1.0;
  if (n <= 1.75) return 1.5;
  return 2.0;
}

function resolveStorage(override?: KeyValueStorageLike | null): KeyValueStorageLike | null {
  if (override !== undefined) return override;
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function applyQualityPreset(prefs: AppPreferences, quality: QualityProfile): AppPreferences {
  const patch = QUALITY_PRESET_PATCHES[quality];
  return {
    ...prefs,
    quality,
    ...patch,
    layers: {
      ...prefs.layers,
      atmosphere: patch.atmosphereEnabled,
    },
  };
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
    r.quality === 'ultra' || r.quality === 'balanced' || r.quality === 'lite'
      ? r.quality
      : 'high';
  const qPatch = QUALITY_PRESET_PATCHES[quality];

  const atmosphereEnabled =
    typeof r.atmosphereEnabled === 'boolean'
      ? r.atmosphereEnabled
      : typeof layersRaw.atmosphere === 'boolean'
        ? layersRaw.atmosphere
        : qPatch.atmosphereEnabled;

  const sens = clampRange(cameraRaw.sensitivity, DEFAULT_PREFERENCES.camera.sensitivity, 0.2, 3.0);

  // Backward-compatible migration from older audio `{ master, ambient, sfx }` blobs
  const legacyAmbient =
    audioRaw.ambientVolume === undefined && audioRaw.ambient !== undefined
      ? audioRaw.ambient
      : audioRaw.ambientVolume;
  const legacyUi =
    audioRaw.uiVolume === undefined && audioRaw.sfx !== undefined
      ? audioRaw.sfx
      : audioRaw.uiVolume;

  return {
    version: 1,
    visualPreset,
    asciiIntensity: clampRange(r.asciiIntensity, DEFAULT_PREFERENCES.asciiIntensity, 0, 1),
    asciiCellScale: clampRange(r.asciiCellScale, DEFAULT_PREFERENCES.asciiCellScale, 0.7, 1.5),
    bloomStrength: clampRange(r.bloomStrength, qPatch.bloomStrength, 0, 1.8),
    bloomEnabled: typeof r.bloomEnabled === 'boolean' ? r.bloomEnabled : qPatch.bloomEnabled,
    starBrightness: clampRange(r.starBrightness, DEFAULT_PREFERENCES.starBrightness, 0.5, 1.8),
    quality,
    renderScale: clampRange(r.renderScale, qPatch.renderScale, 0.5, 1.0),
    maxDpr: snapMaxDpr(r.maxDpr, qPatch.maxDpr),
    blackHoleSteps: snapBlackHoleSteps(r.blackHoleSteps, qPatch.blackHoleSteps),
    milkyWayDensity: clampRange(r.milkyWayDensity, qPatch.milkyWayDensity, 0.15, 1.0),
    nebulaeEnabled: typeof r.nebulaeEnabled === 'boolean' ? r.nebulaeEnabled : qPatch.nebulaeEnabled,
    starFlaresEnabled:
      typeof r.starFlaresEnabled === 'boolean' ? r.starFlaresEnabled : qPatch.starFlaresEnabled,
    earthTilesEnabled:
      typeof r.earthTilesEnabled === 'boolean' ? r.earthTilesEnabled : qPatch.earthTilesEnabled,
    atmosphereEnabled,
    vfxEnabled: typeof r.vfxEnabled === 'boolean' ? r.vfxEnabled : qPatch.vfxEnabled,
    aurorasEnabled: typeof r.aurorasEnabled === 'boolean' ? r.aurorasEnabled : qPatch.aurorasEnabled,
    viewConeCulling:
      typeof r.viewConeCulling === 'boolean' ? r.viewConeCulling : qPatch.viewConeCulling,
    spaceWeatherEnabled:
      typeof r.spaceWeatherEnabled === 'boolean'
        ? r.spaceWeatherEnabled
        : DEFAULT_PREFERENCES.spaceWeatherEnabled,
    showFps: typeof r.showFps === 'boolean' ? r.showFps : DEFAULT_PREFERENCES.showFps,
    layers: {
      stars: typeof layersRaw.stars === 'boolean' ? layersRaw.stars : DEFAULT_PREFERENCES.layers.stars,
      milkyWay:
        typeof layersRaw.milkyWay === 'boolean'
          ? layersRaw.milkyWay
          : DEFAULT_PREFERENCES.layers.milkyWay,
      orbits: typeof layersRaw.orbits === 'boolean' ? layersRaw.orbits : DEFAULT_PREFERENCES.layers.orbits,
      asteroids:
        typeof layersRaw.asteroids === 'boolean'
          ? layersRaw.asteroids
          : DEFAULT_PREFERENCES.layers.asteroids,
      labels: typeof layersRaw.labels === 'boolean' ? layersRaw.labels : DEFAULT_PREFERENCES.layers.labels,
      satellites:
        typeof layersRaw.satellites === 'boolean'
          ? layersRaw.satellites
          : DEFAULT_PREFERENCES.layers.satellites,
      atmosphere: atmosphereEnabled,
      grid: typeof layersRaw.grid === 'boolean' ? layersRaw.grid : DEFAULT_PREFERENCES.layers.grid,
    },
    camera: {
      sensitivity: sens,
      zoomSensitivity: clampRange(
        cameraRaw.zoomSensitivity,
        DEFAULT_PREFERENCES.camera.zoomSensitivity,
        0.2,
        3.0,
      ),
      damping: clampRange(cameraRaw.damping, DEFAULT_PREFERENCES.camera.damping, 0.25, 2.0),
      invertY:
        typeof cameraRaw.invertY === 'boolean'
          ? cameraRaw.invertY
          : DEFAULT_PREFERENCES.camera.invertY,
      autoTilt:
        typeof cameraRaw.autoTilt === 'boolean'
          ? cameraRaw.autoTilt
          : DEFAULT_PREFERENCES.camera.autoTilt,
    },
    audio: {
      enabled: typeof audioRaw.enabled === 'boolean' ? audioRaw.enabled : false,
      ambientVolume: clampRange(legacyAmbient, DEFAULT_PREFERENCES.audio.ambientVolume, 0, 1),
      signatureVolume: clampRange(
        audioRaw.signatureVolume,
        DEFAULT_PREFERENCES.audio.signatureVolume,
        0,
        1,
      ),
      uiVolume: clampRange(legacyUi, DEFAULT_PREFERENCES.audio.uiVolume, 0, 1),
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
