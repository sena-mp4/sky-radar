import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  sanitizePreferences,
  savePreferences,
  type KeyValueStorageLike,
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

describe('preferences', () => {
  it('saves and loads typed preferences cleanly', () => {
    const store = createMemoryStorage();
    const next = {
      ...DEFAULT_PREFERENCES,
      visualPreset: 'tactical-radar' as const,
      asciiIntensity: 0.4,
      quality: 'balanced' as const,
    };
    expect(savePreferences(next, store)).toBe(true);
    const loaded = loadPreferences(store);
    expect(loaded.visualPreset).toBe('tactical-radar');
    expect(loaded.asciiIntensity).toBeCloseTo(0.4, 3);
    expect(loaded.quality).toBe('balanced');
  });

  it('clamps out-of-range values and falls back gracefully without storage', () => {
    const sanitized = sanitizePreferences({
      visualPreset: 'bogus',
      asciiIntensity: 99,
      bloomStrength: -5,
      camera: { sensitivity: 50, invertY: true, autoTilt: false },
    });
    expect(sanitized.visualPreset).toBe('dark-ascii-rpg');
    expect(sanitized.asciiIntensity).toBe(1);
    expect(sanitized.bloomStrength).toBe(0);
    expect(sanitized.camera.sensitivity).toBe(3.0);
    expect(sanitized.camera.invertY).toBe(true);
    expect(sanitized.camera.autoTilt).toBe(false);

    expect(loadPreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(savePreferences(DEFAULT_PREFERENCES, null)).toBe(false);
  });
});
