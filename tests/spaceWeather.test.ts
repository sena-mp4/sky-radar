import { describe, expect, it } from 'vitest';
import {
  FALLBACK_SPACE_WEATHER,
  buildSpaceWeatherState,
  flareClassToActivity,
  kpToAuroraIntensity,
  kpToGeomagneticScale,
  parseNoaaFlareJson,
  parseNoaaKpJson,
} from '../src/core/spaceWeather';

describe('spaceWeather NOAA SWPC parsers', () => {
  it('parses tabular NOAA planetary K-index JSON arrays', () => {
    const sample = [
      ['time_tag', 'Kp', 'a_running', 'station_count'],
      ['2026-12-30 21:00:00.000', '3.67', '22', '8'],
      ['2026-12-31 00:00:00.000', '6.33', '94', '8'],
    ];
    const parsed = parseNoaaKpJson(sample);
    expect(parsed?.kpIndex).toBeCloseTo(6.33, 2);
    expect(kpToGeomagneticScale(6.33)).toBe('G2');
    expect(kpToAuroraIntensity(6.33)).toBeGreaterThan(0.7);
  });

  it('parses object-form planetary_k_index_1m JSON arrays and GOES flares', () => {
    const kp1m = [{ time_tag: '2026-12-31T01:00:00', kp_index: 5, estimated_kp: 5.2 }];
    const flares = [{ begin_class: 'C1.0', max_class: 'M4.5' }];

    expect(parseNoaaKpJson(kp1m)?.kpIndex).toBe(5);
    expect(parseNoaaFlareJson(flares)).toBe('M4.5');
    expect(flareClassToActivity('M4.5')).toBeGreaterThan(0.6);
    expect(flareClassToActivity('X2.1')).toBeGreaterThan(0.84);

    const state = buildSpaceWeatherState(kp1m, flares);
    expect(state.source).toBe('live');
    expect(state.geomagneticScale).toBe('G1');
    expect(state.flareClass).toBe('M4.5');
  });

  it('falls back cleanly when feeds are empty or malformed', () => {
    expect(parseNoaaKpJson(null)).toBeNull();
    expect(parseNoaaKpJson([{ bogus: 'x' }])).toBeNull();
    expect(parseNoaaFlareJson({ broken: true })).toBeNull();

    const fallback = buildSpaceWeatherState('bad', []);
    expect(fallback).toEqual(FALLBACK_SPACE_WEATHER);
    expect(fallback.source).toBe('fallback');
  });
});
