import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  QUALITY_PRESET_PATCHES,
  applyQualityPreset,
  loadPreferences,
  sanitizePreferences,
  savePreferences,
  type KeyValueStorageLike,
  type QualityProfile,
} from '../src/core/preferences';

function createMemoryStorage(): KeyValueStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('preferences & granular performance presets', () => {
  it('saves and loads typed preferences cleanly including granular controls', () => {
    const store = createMemoryStorage();
    const next = {
      ...applyQualityPreset(DEFAULT_PREFERENCES, 'balanced'),
      visualPreset: 'tactical-radar' as const,
      asciiIntensity: 0.4,
      showFps: true,
      blackHoleSteps: 28 as const,
    };
    expect(savePreferences(next, store)).toBe(true);
    const loaded = loadPreferences(store);
    expect(loaded.visualPreset).toBe('tactical-radar');
    expect(loaded.asciiIntensity).toBeCloseTo(0.4, 3);
    expect(loaded.quality).toBe('balanced');
    expect(loaded.showFps).toBe(true);
    expect(loaded.blackHoleSteps).toBe(28);
    expect(loaded.starFlaresEnabled).toBe(false);
    expect(loaded.vfxEnabled).toBe(false);
  });

  it('applies all four quality profiles monotonically from ultra down to lite', () => {
    const profiles: QualityProfile[] = ['ultra', 'high', 'balanced', 'lite'];
    const applied = profiles.map((q) => applyQualityPreset(DEFAULT_PREFERENCES, q));

    expect(applied[0].blackHoleSteps).toBe(76);
    expect(applied[1].blackHoleSteps).toBe(48);
    expect(applied[2].blackHoleSteps).toBe(28);
    expect(applied[3].blackHoleSteps).toBe(16);

    expect(applied[0].milkyWayDensity).toBe(1.0);
    expect(applied[3].milkyWayDensity).toBe(0.2);

    expect(applied[0].bloomEnabled).toBe(true);
    expect(applied[3].bloomEnabled).toBe(false);
    expect(applied[3].nebulaeEnabled).toBe(false);
    expect(applied[3].earthTilesEnabled).toBe(false);
    expect(applied[3].atmosphereEnabled).toBe(false);
    expect(applied[3].layers.atmosphere).toBe(false);
    expect(applied[3].vfxEnabled).toBe(false);
    expect(applied[3].aurorasEnabled).toBe(false);
    expect(applied[0].viewConeCulling).toBe(true);
    expect(applied[3].viewConeCulling).toBe(true);

    for (let i = 0; i < profiles.length; i++) {
      expect(applied[i].renderScale).toBe(QUALITY_PRESET_PATCHES[profiles[i]].renderScale);
    }
  });

  it('migrates legacy v1 blobs and clamps out-of-range values gracefully', () => {
    const sanitized = sanitizePreferences({
      visualPreset: 'bogus',
      asciiIntensity: 99,
      bloomStrength: -5,
      renderScale: 0.01,
      milkyWayDensity: 9,
      blackHoleSteps: 19,
      maxDpr: 4.5,
      layers: { atmosphere: false, orbits: false },
      camera: { sensitivity: 50, zoomSensitivity: 0.01, damping: 99, invertY: true, autoTilt: false },
      audio: { master: 0.8, ambient: 0.7, sfx: 0.2 },
    });
    expect(sanitized.visualPreset).toBe('dark-ascii-rpg');
    expect(sanitized.asciiIntensity).toBe(1);
    expect(sanitized.bloomStrength).toBe(0);
    expect(sanitized.renderScale).toBe(0.5);
    expect(sanitized.milkyWayDensity).toBe(1.0);
    expect(sanitized.blackHoleSteps).toBe(16);
    expect(sanitized.maxDpr).toBe(2.0);
    expect(sanitized.atmosphereEnabled).toBe(false);
    expect(sanitized.viewConeCulling).toBe(true);
    expect(sanitized.layers.orbits).toBe(false);
    expect(sanitized.camera.sensitivity).toBe(3.0);
    expect(sanitized.camera.zoomSensitivity).toBe(0.2);
    expect(sanitized.camera.damping).toBe(2.0);
    expect(sanitized.camera.invertY).toBe(true);
    expect(sanitized.camera.autoTilt).toBe(false);
    expect(sanitized.audio.enabled).toBe(false);
    expect(sanitized.audio.ambientVolume).toBeCloseTo(0.7, 3);
    expect(sanitized.audio.uiVolume).toBeCloseTo(0.2, 3);

    expect(loadPreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(savePreferences(DEFAULT_PREFERENCES, null)).toBe(false);
  });
});
